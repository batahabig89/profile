/* Robot Lab · Mecanum / omni base simulation. Loaded by robot.js the first time its tab is opened. */
(function () {
    'use strict';
    const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const deg = a => Math.round(((a * R2D) % 360 + 360) % 360);

    const LIMITS = {width: [20, 100], wheel: [5, 20], field: [2, 10], time: [1, 600], max: {bridge: 2, pillar: 20, wall: 10, wp: 5, round: 5}};
    const MOTOR = {maxRpm: 250, maxAlpha: 25};                         // wheel rpm, wheel rad/s²
    const BRIDGE = {len: 4, width: 1, ramp: 1, height: 0.4};           // 1 m up, 2 m flat, 1 m down, 1 m wide, 40 cm high
    const PILLAR_R = 0.15, WALL_LEN = 2, WALL_T = 0.1, OBST_H = 0.5, ROUND_R = 0.25, ROUND_H = 0.4;   // round object: Ø50 cm, 40 cm high
    const SENS = {lidarH: 0.2, lidarRays: 120, lidarMax: 8, usH: 0.15, usMax: 4, usCone: 15 * D2R, irH: 0.1, irMax: 0.8, tofH: 0.7};
    const ROUTE = {accel: 0.8, lookahead: 0.35, dwell: 0.6, brake: 1.5, margin: 0.05, wMax: 2.0, near: 0.4};
    const TOF_FLAT = SENS.tofH / Math.SQRT1_2;                         // 0.99 m on a flat floor

    // ---------- Robot geometry & kinematics ----------
    const rect2 = (hx, hy) => [[hx, hy], [-hx, hy], [-hx, -hy], [hx, -hy]];
    function inv3(m) {
        const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
        const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
        return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
    }
    // width = distance between the wheels (cm), wheel = wheel diameter (cm).
    function robotGeom(type, widthCm, wheelCm) {
        const track = clamp(+widthCm || 50, ...LIMITS.width) / 100, r = clamp(+wheelCm || 10, ...LIMITS.wheel) / 200;
        let g;
        if (type === 'triangle') {   // equilateral base, three omni wheels at the corners (kiwi drive)
            const R = track / Math.sqrt(3), body = R + 0.07;
            g = {type, R, lever: R, body, bodyR: body + 0.01, front: body - 0.02, face: body / 2,
                poly: [0, 120, 240].map(a => [body * Math.cos(a * D2R), body * Math.sin(a * D2R)]),
                wheels: [0, 120, 240].map((a, i) => { const p = a * D2R; return {name: ['F', 'BL', 'BR'][i], x: R * Math.cos(p), y: R * Math.sin(p), dir: p + Math.PI / 2, row: [-Math.sin(p), Math.cos(p), R]}; })};
        } else {                     // square base, four mecanum wheels in X configuration
            const l = track / 2, L = 2 * l, side = track + 0.08;
            g = {type: 'square', lever: L, side, bodyR: side / Math.SQRT2, front: side / 2, face: side / 2,
                poly: [[side / 2, side / 2], [-side / 2, side / 2], [-side / 2, -side / 2], [side / 2, -side / 2]],
                wheels: [{name: 'FL', x: l, y: l, row: [1, -1, -L], roller: 1}, {name: 'FR', x: l, y: -l, row: [1, 1, L], roller: -1},
                    {name: 'RL', x: -l, y: l, row: [1, 1, -L], roller: -1}, {name: 'RR', x: -l, y: -l, row: [1, -1, L], roller: 1}]};
        }
        const J = g.wheels.map(w => w.row), JT = [0, 1, 2].map(k => J.map(row => row[k]));
        const M = inv3(JT.map(a => JT.map(b => a.reduce((s, v, i) => s + v * b[i], 0))));
        g.pinv = M.map(row => J.map((_, i) => row.reduce((s, v, k) => s + v * JT[k][i], 0)));
        g.wheelW = Math.max(0.03, 0.9 * r);                                      // tread ≈ 0.45 × diameter
        if (g.type === 'square') { const l = track / 2; g.chassis = rect2(l + 0.03, Math.max(0.03, l - g.wheelW / 2 - 0.012)); g.mastX = l; }
        else { const cr = Math.max(0.05, g.R - g.wheelW / 2 - 0.012); g.chassis = [0, 120, 240].map(a => [cr * Math.cos(a * D2R), cr * Math.sin(a * D2R)]); g.mastX = cr * 0.55; }
        g.track = track; g.r = r; g.wMax = MOTOR.maxRpm * TAU / 60; g.vWheel = g.wMax * r;
        g.vMax = 0.6 * g.vWheel; g.omegaMax = Math.min(ROUTE.wMax, 0.5 * g.vWheel / g.lever);
        return g;
    }
    // body velocity (vx forward, vy left, w CCW) → wheel angular speeds (rad/s)
    const inverseKinematics = (g, vx, vy, w) => g.wheels.map(wh => (wh.row[0] * vx + wh.row[1] * vy + wh.row[2] * w) / g.r);
    // wheel angular speeds → body velocity (least squares, i.e. odometry from encoders)
    const forwardKinematics = (g, ws) => g.pinv.map(row => row.reduce((s, v, i) => s + v * ws[i] * g.r, 0));

    // ---------- World ----------
    // Default scene: up the ramp, along the deck and down, past the white wall with the Mona Lisa,
    // then exactly one 360° loop round the Ø50 cm object (⭕ on) and on to the goal.
    function defaultWorld() {
        return {w: 8, h: 7, objects: [
            {type: 'bridge', x: 4, y: 3, rot: 0},
            {type: 'pillar', x: 1.7, y: 1.8}, {type: 'pillar', x: 2.0, y: 4.8}, {type: 'pillar', x: 6.9, y: 1.2},
            {type: 'wall', x: 3.2, y: 1.1, rot: 0}, {type: 'wall', x: 7.3, y: 3.0, rot: Math.PI / 2, art: 'mona-lisa', artSide: 1},
            {type: 'round', x: 4.6, y: 5.25, orbit: 0},
            {type: 'wp', n: 1, x: 1.4, y: 3.0, heading: 0}, {type: 'wp', n: 2, x: 6.4, y: 3.6, heading: Math.PI / 2}, {type: 'wp', n: 3, x: 3.0, y: 6.3, heading: Math.PI}],
            route: [[0.7, 0.7], [0.7, 3.0], [1.4, 3.0], [6.5, 3.0], [6.4, 4.3], [5.8, 6.3], [3.0, 6.3], [1.6, 6.0]].map(([x, y]) => ({x, y}))};
    }
    // ---------- 🖼 Paintings on walls ----------
    // A portrait hangs on one face of a wall (artSide +1 = the wall's local +y face). Its name shows while the robot passes in front.
    const ARTS = {'mona-lisa': {title: '«Мона Лиза»', by: 'Леонардо да Винчи · 1503–1519', short: 'Мона Лиза'}};
    const ART = {w: 0.3, h: 0.42, z0: 0.045, near: 1.4, leave: 1.8};   // 30 × 42 cm in its frame; name within 1.4 m, in front
    const artCache = {};
    function artImage(key) {
        if (artCache[key] !== undefined) return artCache[key];
        if (typeof document === 'undefined' || key !== 'mona-lisa') return (artCache[key] = null);
        const W = 150, H = 210, c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d'), E = (cx, cy, rx, ry, a = 0) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, a, 0, TAU); };
        // gilded frame
        let g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#e6c35c'); g.addColorStop(0.5, '#9a6b1c'); g.addColorStop(1, '#d9b04a');
        x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = '#3b2708'; x.fillRect(9, 9, W - 18, H - 18);
        x.save(); x.beginPath(); x.rect(11, 11, W - 22, H - 22); x.clip();
        // hazy landscape: the left horizon sits higher than the right
        g = x.createLinearGradient(0, 11, 0, H); g.addColorStop(0, '#b8c2a0'); g.addColorStop(0.35, '#8f9c74'); g.addColorStop(0.6, '#5f6a44'); g.addColorStop(1, '#3a3a22');
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.fillStyle = 'rgba(70,96,92,.75)'; x.beginPath(); x.moveTo(11, 64); x.bezierCurveTo(30, 50, 44, 70, 56, 62); x.lineTo(56, 120); x.lineTo(11, 120); x.fill();
        x.beginPath(); x.moveTo(96, 74); x.bezierCurveTo(110, 66, 124, 80, 139, 70); x.lineTo(139, 124); x.lineTo(96, 124); x.fill();
        x.strokeStyle = 'rgba(196,160,96,.75)'; x.lineWidth = 2; x.beginPath(); x.moveTo(20, 112); x.bezierCurveTo(32, 100, 22, 92, 38, 84); x.stroke();
        x.beginPath(); x.arc(120, 104, 6, Math.PI, 0); x.stroke();                                        // the little bridge
        // dress, sleeves and crossed hands
        x.fillStyle = '#241b10'; x.beginPath(); x.moveTo(40, 126); x.quadraticCurveTo(75, 108, 110, 126); x.lineTo(142, 210); x.lineTo(8, 210); x.closePath(); x.fill();
        x.fillStyle = '#6a4a1c'; E(52, 182, 24, 13, 0.25); x.fill(); E(100, 180, 26, 13, -0.15); x.fill();
        x.fillStyle = '#c99858'; E(66, 186, 15, 8, 0.2); x.fill(); E(88, 183, 16, 8, -0.1); x.fill();
        x.fillStyle = '#d4a865'; x.beginPath(); x.moveTo(54, 124); x.quadraticCurveTo(75, 150, 96, 124); x.quadraticCurveTo(75, 116, 54, 124); x.fill();   // neckline
        // hair and veil
        x.fillStyle = '#20140a'; x.beginPath(); x.moveTo(50, 70); x.bezierCurveTo(46, 30, 104, 30, 100, 70); x.bezierCurveTo(104, 100, 108, 118, 112, 130); x.lineTo(98, 128); x.lineTo(75, 70); x.lineTo(52, 128); x.lineTo(38, 130); x.bezierCurveTo(44, 116, 46, 100, 50, 70); x.fill();
        x.fillStyle = '#c79a58'; x.fillRect(70, 96, 10, 18);                                               // neck
        g = x.createRadialGradient(70, 64, 4, 75, 72, 26); g.addColorStop(0, '#eac78a'); g.addColorStop(1, '#b58548');
        x.fillStyle = g; E(75, 74, 17, 23); x.fill();                                                    // face
        x.fillStyle = 'rgba(20,12,6,.35)'; x.beginPath(); x.moveTo(55, 52); x.bezierCurveTo(62, 40, 88, 40, 95, 52); x.lineTo(95, 50); x.bezierCurveTo(86, 36, 64, 36, 55, 50); x.fill();
        x.fillStyle = '#3a2410'; E(68, 71, 3.2, 1.6); x.fill(); E(82, 71, 3.2, 1.6); x.fill();               // eyes
        x.strokeStyle = 'rgba(110,70,34,.7)'; x.lineWidth = 1; x.beginPath(); x.moveTo(75, 74); x.lineTo(74, 82); x.lineTo(77, 83); x.stroke();
        x.strokeStyle = '#8a4f2c'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(69, 88); x.quadraticCurveTo(75, 91, 82, 87.5); x.stroke();   // the smile
        // varnish and vignette
        x.fillStyle = 'rgba(150,110,30,.16)'; x.fillRect(0, 0, W, H);
        g = x.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 130); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,12,0,.55)');
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.restore();
        return (artCache[key] = c);
    }
    function artNear(world, x, y, range = ART.near) {
        let best = null;
        for (const o of world.objects) {
            if (o.type !== 'wall' || !ARTS[o.art]) continue;
            const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dy = y - o.y, along = dx * c + dy * s, out = (-dx * s + dy * c) * (o.artSide || 1);
            const d = Math.hypot(along, out - WALL_T / 2);
            if (out > WALL_T / 2 && d < range && (!best || d < best.d)) best = {o, d, art: ARTS[o.art]};
        }
        return best;
    }
    function boxDist(px, py, cx, cy, rot, hx, hy) {
        const c = Math.cos(rot), s = Math.sin(rot), dx = px - cx, dy = py - cy, qx = Math.abs(dx * c + dy * s) - hx, qy = Math.abs(-dx * s + dy * c) - hy;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
    }
    function segDist(px, py, ax, ay, bx, by) {
        const vx = bx - ax, vy = by - ay, t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
        return Math.hypot(px - ax - vx * t, py - ay - vy * t);
    }
    const bridgeLocal = (b, x, y) => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dy = y - b.y; return {s: dx * c + dy * s, l: -dx * s + dy * c}; };
    const bridgeH = s => { const a = Math.abs(s), half = BRIDGE.len / 2; return a >= half ? 0 : a <= half - BRIDGE.ramp ? BRIDGE.height : BRIDGE.height * (half - a) / BRIDGE.ramp; };
    const EDGE_HALF = BRIDGE.len / 2 - BRIDGE.ramp * 0.05 / BRIDGE.height;   // deck sides are a drop where the deck is > 5 cm high
    function bridgeSides(b) {
        const c = Math.cos(b.rot), s = Math.sin(b.rot), pt = (sl, l) => [b.x + c * sl - s * l, b.y + s * sl + c * l];
        return [-1, 1].map(side => [...pt(-EDGE_HALF, side * BRIDGE.width / 2), ...pt(EDGE_HALF, side * BRIDGE.width / 2)]);
    }
    // Clearance between the robot's footprint circle (radius rb) and every obstacle / drop edge, one entry each.
    function itemDists(world, x, y, rb) {
        const out = [{d: x - rb, kind: 'border'}, {d: world.w - x - rb, kind: 'border'}, {d: y - rb, kind: 'border'}, {d: world.h - y - rb, kind: 'border'}];
        for (const o of world.objects) {
            if (o.type === 'pillar') out.push({d: Math.hypot(x - o.x, y - o.y) - PILLAR_R - rb, kind: 'pillar', obj: o});
            else if (o.type === 'round') out.push({d: Math.hypot(x - o.x, y - o.y) - ROUND_R - rb, kind: 'round', obj: o});
            else if (o.type === 'wall') out.push({d: boxDist(x, y, o.x, o.y, o.rot, WALL_LEN / 2, WALL_T / 2) - rb, kind: 'wall', obj: o});
            else if (o.type === 'bridge') for (const sg of bridgeSides(o)) out.push({d: segDist(x, y, ...sg) - rb, kind: 'edge', obj: o});
        }
        return out;
    }
    function clearance(world, x, y, rb) {
        let best = null;
        for (const it of itemDists(world, x, y, rb)) if (!best || it.d < best.d) best = it;
        return best;
    }
    // Obstacles within reach, each with its outward normal (numeric gradient of its own distance).
    function nearItems(world, x, y, rb, range) {
        const e = 1e-3, c = itemDists(world, x, y, rb), px = itemDists(world, x + e, y, rb), mx = itemDists(world, x - e, y, rb), py = itemDists(world, x, y + e, rb), my = itemDists(world, x, y - e, rb);
        return c.map((it, i) => { const gx = px[i].d - mx[i].d, gy = py[i].d - my[i].d, n = Math.hypot(gx, gy) || 1; return {...it, nx: gx / n, ny: gy / n}; }).filter(it => it.d < range);
    }
    function deckAt(world, x, y) {
        let z = 0, on = null;
        for (const o of world.objects) if (o.type === 'bridge') { const f = bridgeLocal(o, x, y); if (Math.abs(f.s) <= BRIDGE.len / 2 && Math.abs(f.l) <= BRIDGE.width / 2 && bridgeH(f.s) >= z) { z = bridgeH(f.s); on = o; } }
        return {z, on};
    }
    const onStrip = (world, x, y) => world.objects.some(o => { if (o.type !== 'bridge') return false; const f = bridgeLocal(o, x, y); return Math.abs(f.s) < EDGE_HALF && Math.abs(f.l) < BRIDGE.width / 2; });
    function surfaceTop(world, x, y) {
        if (x < 0 || y < 0 || x > world.w || y > world.h) return 0.3;
        for (const o of world.objects) {
            if (o.type === 'pillar' && Math.hypot(x - o.x, y - o.y) <= PILLAR_R) return OBST_H;
            if (o.type === 'round' && Math.hypot(x - o.x, y - o.y) <= ROUND_R) return ROUND_H;
            if (o.type === 'wall' && boxDist(x, y, o.x, o.y, o.rot, WALL_LEN / 2, WALL_T / 2) <= 0) return OBST_H;
        }
        return deckAt(world, x, y).z;
    }

    // ---------- Sensors ----------
    function solidDist(world, x, y, h, skip) {   // distance to anything solid at height h (for horizontal rays)
        let d = Math.min(x, world.w - x, y, world.h - y);
        for (const o of world.objects) {
            if (o === skip) continue;
            if (o.type === 'pillar' && h < OBST_H) d = Math.min(d, Math.hypot(x - o.x, y - o.y) - PILLAR_R);
            else if (o.type === 'round' && h < ROUND_H) d = Math.min(d, Math.hypot(x - o.x, y - o.y) - ROUND_R);
            else if (o.type === 'wall' && h < OBST_H) d = Math.min(d, boxDist(x, y, o.x, o.y, o.rot, WALL_LEN / 2, WALL_T / 2));
            else if (o.type === 'bridge' && h < BRIDGE.height) d = Math.min(d, boxDist(x, y, o.x, o.y, o.rot, BRIDGE.len / 2 - BRIDGE.ramp * h / BRIDGE.height, BRIDGE.width / 2));
        }
        return d;
    }
    function castRay(world, x, y, h, ang, max, skip) {
        const dx = Math.cos(ang), dy = Math.sin(ang);
        for (let t = 0; t < max;) { const d = solidDist(world, x + dx * t, y + dy * t, h, skip); if (d < 0.004) return t; t += Math.max(0.008, d); }
        return max;
    }
    function senseAll(world, g, st) {
        // sensors are fixed to the body, which tilts with the ramp it stands on: rays ignore that bridge's own surface
        const deck = deckAt(world, st.x, st.y), skip = deck.z > 0.005 ? deck.on : null;
        const lidar = new Float32Array(SENS.lidarRays), hl = st.z + SENS.lidarH;
        for (let i = 0; i < SENS.lidarRays; i++) lidar[i] = castRay(world, st.x, st.y, hl, st.th + i * TAU / SENS.lidarRays, SENS.lidarMax, skip);
        const from = (a, off) => [st.x + Math.cos(st.th + a) * off, st.y + Math.sin(st.th + a) * off];
        const ir = {}, us = {};
        for (const [k, a] of [['F', 0], ['L', Math.PI / 2], ['B', Math.PI], ['R', -Math.PI / 2]]) { const [ox, oy] = from(a, g.face); ir[k] = castRay(world, ox, oy, st.z + SENS.irH, st.th + a, SENS.irMax, skip); }
        for (const [k, a] of [['F', 0], ['B', Math.PI]]) {
            const [ox, oy] = from(a, g.face);
            us[k] = Math.min(...[-1, -.5, 0, .5, 1].map(f => castRay(world, ox, oy, st.z + SENS.usH, st.th + a + f * SENS.usCone, SENS.usMax, skip)));
        }
        // ToF on a mast 70 cm above the base, at the front, pointing forward and 45° down at the floor
        const k = Math.SQRT1_2, [tx, ty] = from(0, g.front), oz = st.z + SENS.tofH, c = Math.cos(st.th), s = Math.sin(st.th);
        let tof = {range: 2.5, x: tx + c * 2.5 * k, y: ty + s * 2.5 * k, surf: -1};
        for (let t = 0.02; t < 2.5; t += 0.01) {
            const px = tx + c * t * k, py = ty + s * t * k, surf = surfaceTop(world, px, py);
            if (oz - t * k <= surf) { tof = {range: t, x: px, y: py, surf}; break; }
        }
        tof.drop = st.z - tof.surf;
        return {lidar, ir, us, tof};
    }
    // A sudden jump in the ToF range (the floor point slid over a step) marks an edge; ramps change it smoothly.
    function tofEdge(prev, now) {
        if (!prev) return null;
        const jump = now.range - prev.range;
        return jump > 0.18 && now.drop > 0.05 ? {x: prev.x, y: prev.y, drop: Math.min(now.drop, BRIDGE.height), jump} : null;
    }

    // ---------- Motion ----------
    function createState(g, x, y, th) {
        const n = g.wheels.length;
        return {x, y, th, z: 0, pitch: 0, roll: 0, vx: 0, vy: 0, w: 0, wheel: new Float64Array(n), alpha: new Float64Array(n), spin: new Float64Array(n), t: 0, fallen: false, limited: null, event: null, cliffUntil: -1};
    }
    // One physics step: safety filter → wheel targets (rpm & acceleration limits) → actual motion from the wheels.
    function step(world, g, st, cmd, dt, safety = true) {
        st.event = null; st.limited = null;
        if (st.fallen) cmd = {vx: 0, vy: 0, w: 0};
        const c = Math.cos(st.th), s = Math.sin(st.th);
        let vwx = c * cmd.vx - s * cmd.vy, vwy = s * cmd.vx + c * cmd.vy;
        const w = clamp(cmd.w, -g.omegaMax, g.omegaMax), before = clearance(world, st.x, st.y, g.bodyR);
        if (safety) {
            // every obstacle in reach limits the speed towards it to what the wheels can still brake (acceleration-limited)
            const brake = Math.min(ROUTE.brake, 0.6 * MOTOR.maxAlpha * g.r), near = nearItems(world, st.x, st.y, g.bodyR, 2.5);
            for (let pass = 0; pass < 3; pass++) for (const it of near) {
                const approach = -(vwx * it.nx + vwy * it.ny), allowed = Math.sqrt(2 * brake * Math.max(0, it.d - ROUTE.margin));
                if (approach > allowed + 1e-9) { const k = approach - allowed; vwx += k * it.nx; vwy += k * it.ny; if (!st.limited || it.d < st.limited.d) st.limited = {kind: it.kind, d: it.d}; }
            }
            if (st.cliffUntil > st.t) { const f = c * vwx + s * vwy; if (f > 0) { vwx -= f * c; vwy -= f * s; st.limited = {kind: 'cliff', d: 0}; } }
            const nc = clearance(world, st.x + vwx * dt, st.y + vwy * dt, g.bodyR);
            if (nc.d < ROUTE.margin && nc.d < before.d) { vwx = 0; vwy = 0; st.limited = {kind: nc.kind, d: nc.d}; }
        }
        const target = inverseKinematics(g, c * vwx + s * vwy, -s * vwx + c * vwy, w);
        const peak = Math.max(...target.map(Math.abs));
        if (peak > g.wMax) for (let i = 0; i < target.length; i++) target[i] *= g.wMax / peak;
        for (let i = 0; i < target.length; i++) {
            const prev = st.wheel[i], next = prev + clamp(target[i] - prev, -MOTOR.maxAlpha * dt, MOTOR.maxAlpha * dt);
            st.alpha[i] = (next - prev) / dt; st.wheel[i] = next;
        }
        [st.vx, st.vy, st.w] = forwardKinematics(g, st.wheel);
        const wx = c * st.vx - s * st.vy, wy = s * st.vx + c * st.vy, wasOn = onStrip(world, st.x, st.y);
        let nx = st.x + wx * dt, ny = st.y + wy * dt;
        const after = clearance(world, nx, ny, g.bodyR);
        if (!safety && wasOn && !onStrip(world, nx, ny) && deckAt(world, st.x, st.y).z > 0.05 && deckAt(world, nx, ny).z < 0.05 && after.kind === 'edge') {
            st.fallen = true; st.event = 'fall';
        } else if (after.d < 0 && after.d < before.d && !(after.kind === 'edge' && wasOn && !safety)) {
            nx = st.x; ny = st.y; st.wheel.fill(0); st.vx = st.vy = 0; st.event = 'contact'; st.limited = {kind: after.kind, d: after.d};
        }
        for (let i = 0; i < st.wheel.length; i++) st.spin[i] = (st.spin[i] + st.wheel[i] * dt) % TAU;
        st.x = nx; st.y = ny; st.th = wrap(st.th + st.w * dt); st.t += dt;
        if (st.fallen) { st.z = 0; st.pitch = 0; st.roll = 0; }
        else Object.assign(st, supportPose(world, g, st.x, st.y, st.th));
        return st;
    }
    // The chassis rests on its wheels: a plane through the ground height under every wheel (least squares, exact for
    // 3 wheels and for a ramp kink between the axles), lifted so no wheel sinks in. Gives centre height, pitch and roll.
    function supportPose(world, g, x, y, th) {
        const c = Math.cos(th), s = Math.sin(th);
        let z0 = 0, a = 0, b = 0;
        for (let it = 0; it < 2; it++) {   // second pass: wheel positions shortened by the tilt (horizontal projection)
            const ca = 1 / Math.sqrt(1 + a * a), cb = 1 / Math.sqrt(1 + b * b);
            const P = g.wheels.map(wh => { const lx = wh.x * ca, ly = wh.y * cb; return {lx, ly, h: deckAt(world, x + c * lx - s * ly, y + s * lx + c * ly).z}; });
            // normal equations for h = z0 + a·lx + b·ly
            let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sh = 0, sxh = 0, syh = 0;
            for (const p of P) { n++; sx += p.lx; sy += p.ly; sxx += p.lx * p.lx; syy += p.ly * p.ly; sxy += p.lx * p.ly; sh += p.h; sxh += p.lx * p.h; syh += p.ly * p.h; }
            const M = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], v = [sh, sxh, syh];
            const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
            const D = det(M);
            if (Math.abs(D) < 1e-12) { z0 = sh / n; a = b = 0; }
            else { const col = k => M.map((r, i) => r.map((e, j) => j === k ? v[i] : e)); z0 = det(col(0)) / D; a = det(col(1)) / D; b = det(col(2)) / D; }
            let lift = 0;
            for (const p of P) lift = Math.max(lift, p.h - (z0 + a * p.lx + b * p.ly));
            z0 += lift;
            // a wheel over a drop (deck side) carries nothing: level the chassis on the wheels that do
            const hang = P.filter(p => p.h < z0 + a * p.lx + b * p.ly - 0.05);
            if (hang.length && hang.length < P.length) { const on = P.filter(p => !hang.includes(p)), top = Math.max(...on.map(p => p.h)); if (on.every(p => Math.abs(p.h - top) < 1e-9)) { z0 = top; a = b = 0; } }
        }
        return {z: z0, pitch: Math.atan(a), roll: Math.atan(b)};
    }

    // ---------- Route: timing, waypoints and pure-pursuit following ----------
    const legTime = (L, v, a) => L <= v * v / a ? 2 * Math.sqrt(Math.max(L, 0) / a) : L / v + v / a;
    // ---------- ⭕ Orbit: exactly one 360° loop round a circle ----------
    const entryAngle = (c, R, P, dir) => { const d = Math.hypot(P.x - c.x, P.y - c.y); return Math.atan2(P.y - c.y, P.x - c.x) + dir * (d > R ? Math.acos(R / d) : 0); };
    function loopPts(c, R, aIn, dir) {   // tangent entry point → 360° → back at the same point
        const n = Math.max(24, Math.ceil(TAU * R / 0.1)), pts = [];
        for (let i = 0; i <= n; i++) { const a = aIn + dir * TAU * i / n; pts.push({x: c.x + R * Math.cos(a), y: c.y + R * Math.sin(a)}); }
        return pts;
    }
    const clearChord = (c, R, A, B) => segDist(c.x, c.y, A.x, A.y, B.x, B.y) >= R - 0.1;   // straight line keeps clear of the object
    function detour(c, R, aIn, to, dir) {   // only if the way out is behind the object: a wider arc until `to` is in sight
        const R2 = R + 0.45, pts = [];
        for (let k = 1; k <= 72; k++) { const a = aIn + dir * k * TAU / 72, q = {x: c.x + R2 * Math.cos(a), y: c.y + R2 * Math.sin(a)}; pts.push(q); if (clearChord(c, R, q, to)) break; }
        return pts;
    }
    const pathLen = pts => pts.reduce((t, q, i) => i ? t + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : 0, 0);
    // from → tangent onto the circle → 360° → straight out to `to`. dir +1 CCW, −1 CW, 0 = whichever leaves more directly.
    function orbitRoute(c, R, from, to, dir = 0) {
        if (!dir) { const a = orbitRoute(c, R, from, to, 1), b = orbitRoute(c, R, from, to, -1); return a.cost <= b.cost ? a : b; }
        const aIn = entryAngle(c, R, from, dir), loop = loopPts(c, R, aIn, dir), A = loop[loop.length - 1];
        const exit = clearChord(c, R, A, to) ? [] : detour(c, R, aIn, to, dir);
        const pts = [{x: from.x, y: from.y}, ...loop, ...exit, {x: to.x, y: to.y}];
        return {pts, sweep: dir * TAU, dir, i0: 1, i1: loop.length, cost: pathLen([A, ...exit, to])};
    }
    // Splice the loop into a drawn route where it passes closest to the object, and rejoin the route afterwards
    // at the first point that can be reached in a straight line once the 360° are done.
    function spliceOrbit(route, c, R, dir = 0) {
        const dense = [route[0]];
        for (let i = 1; i < route.length; i++) { const a = route[i - 1], b = route[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1)); for (let k = 1; k <= n; k++) dense.push(k === n ? b : {x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n}); }
        const dist = q => Math.hypot(q.x - c.x, q.y - c.y);
        let k = 0;
        dense.forEach((q, i) => { if (dist(q) < dist(dense[k])) k = i; });
        let i0 = k; while (i0 > 0 && dist(dense[i0]) < R + 0.5) i0--;
        const build = d => {
            const aIn = entryAngle(c, R, dense[i0], d), loop = loopPts(c, R, aIn, d), A = loop[loop.length - 1];
            let j = -1;
            for (let t = Math.max(i0 + 1, k); t < dense.length; t++) if (dist(dense[t]) >= R - 0.1 && clearChord(c, R, A, dense[t])) { j = t; break; }   // R − 0.1 = object + robot + 5 cm
            let exit = [];
            if (j < 0) { j = dense.length - 1; exit = detour(c, R, aIn, dense[j], d); }
            const pts = [...dense.slice(0, i0 + 1), ...loop, ...exit, ...dense.slice(j)];
            return {pts, sweep: d * TAU, dir: d, i0: i0 + 1, i1: i0 + loop.length, cost: (j - k) * 0.1 + pathLen([A, ...exit, dense[j]])};
        };
        if (dir) return build(dir);
        const a = build(1), b = build(-1);
        return a.cost <= b.cost ? a : b;
    }
    // The drawn route stays a short, editable polyline; ⭕ is a per-object switch (o.orbit = null off, 0 auto, ±1 direction)
    // and the loops are spliced in on demand — so editing the route or moving the object keeps the loop.
    function effectiveRoute(world, g) {
        let pts = world.route ? world.route.slice() : [];
        if (pts.length < 2) return {pts, orbits: []};
        const marks = [], m = g.bodyR + 0.05;
        for (const o of world.objects) {
            if (o.type !== 'round' || o.orbit == null) continue;
            const r = spliceOrbit(pts, o, ROUND_R + g.bodyR + 0.15, o.orbit);
            for (let i = r.i0; i <= r.i1; i++) { const q = r.pts[i]; q.x = clamp(q.x, m, world.w - m); q.y = clamp(q.y, m, world.h - m); }   // loop points are fresh objects
            marks.push({c: o, a: r.pts[r.i0], b: r.pts[r.i1], dir: r.dir});
            pts = r.pts;
        }
        return {pts, orbits: marks.map(k => ({c: k.c, i0: pts.indexOf(k.a), i1: pts.indexOf(k.b), dir: k.dir})).filter(k => k.i0 >= 0 && k.i1 > k.i0)};
    }
    function prepareRoute(world, g, pts, opts) {
        pts = pts.map(p => ({x: p.x, y: p.y}));
        const ob = world.routeOrbit, orbs = opts.orbits || (ob && ob.obj && world.objects.includes(ob.obj) ? [{c: ob.obj, i0: ob.i0, i1: ob.i1}] : []);
        const orbitRefs = orbs.filter(o => o.i1 < pts.length).map(o => ({c: o.c, a: pts[o.i0], b: pts[o.i1]}));
        const measure = () => { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)); return cum; };
        const route = {pts, cum: measure(), stops: [], checkpoints: [], skipped: [], bridges: world.objects.filter(o => o.type === 'bridge'), orbit: null};
        route.total = route.cum[route.cum.length - 1];
        // ⚑ checkpoints: the route is bent to pass exactly through each one (in number order); the robot drives through without stopping
        let lastS = 0, lastSeg = 0;
        for (const wp of world.objects.filter(o => o.type === 'wp').sort((a, b) => a.n - b.n)) {
            if (clearance(world, wp.x, wp.y, g.bodyR).d < ROUTE.margin) { route.skipped.push(wp.n); route.blockedWp = (route.blockedWp || []).concat(wp.n); continue; }   // the robot doesn't fit there
            const p = projectFrom(route, wp.x, wp.y, lastSeg, pts.length);
            if (p.d > ROUTE.near || p.s <= lastS + 0.05 || p.s >= route.total - 0.05) { route.skipped.push(wp.n); continue; }
            const q = {x: wp.x, y: wp.y};
            if (p.d > 0.01) { pts.splice(p.seg + 1, 0, q); route.cum = measure(); route.total = route.cum[route.cum.length - 1]; }
            const at = projectFrom(route, wp.x, wp.y, p.seg, pts.length);
            route.checkpoints.push({n: wp.n, s: at.s, x: wp.x, y: wp.y});
            lastS = at.s; lastSeg = at.seg;
        }
        // an orbit segment (from ⭕): the robot keeps its front towards the object while going round
        route.orbits = orbitRefs.map(o => ({c: o.c, i0: pts.indexOf(o.a), i1: pts.indexOf(o.b)})).filter(o => o.i0 >= 0 && o.i1 > o.i0).map(o => ({c: o.c, s0: route.cum[o.i0], s1: route.cum[o.i1]}));
        route.orbit = route.orbits[0] || null;
        const end = pts[pts.length - 1];
        route.stops.push({kind: 'goal', s: route.total, x: end.x, y: end.y, heading: opts.h1});
        const total = v => legTime(route.total, v, ROUTE.accel) + 0.45;   // one run to the goal + settling there
        route.minTime = total(g.vMax); route.T = opts.T;
        route.timeFor = v => total(v);
        if (route.minTime >= opts.T) { route.v = g.vMax; route.feasible = false; }
        else { let lo = 0.03, hi = g.vMax; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (total(mid) > opts.T) lo = mid; else hi = mid; } route.v = hi; route.feasible = total(0.03) >= opts.T; }
        route.planned = total(route.v);
        return route;
    }
    function projectFrom(route, x, y, from = 0, to = from + 40) {
        let best = {d: Infinity, s: 0, seg: from};
        for (let i = Math.max(0, from); i < Math.min(route.pts.length - 1, to); i++) {
            const a = route.pts[i], b = route.pts[i + 1], vx = b.x - a.x, vy = b.y - a.y, len2 = vx * vx + vy * vy || 1;
            const t = clamp(((x - a.x) * vx + (y - a.y) * vy) / len2, 0, 1), d = Math.hypot(x - a.x - vx * t, y - a.y - vy * t);
            if (d < best.d) best = {d, s: route.cum[i] + t * Math.sqrt(len2), seg: i};
        }
        return best;
    }
    function pointAt(route, s) {
        const {pts, cum} = route;
        for (let i = 1; i < pts.length; i++) if (cum[i] >= s) { const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return {x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t}; }
        return pts[pts.length - 1];
    }
    // Which way the robot should face at arc length s (position p):
    //  last 0.6 m before a stop → the stop's heading; on an orbit → towards the object;
    //  on / at a bridge → along the bridge axis (forward, never crosswise); otherwise → the direction of travel.
    const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    function headingAt(route, stop, s, p, ms) {
        const base = travelHeading(route, s, p), toStop = smooth((0.6 - (stop.s - s)) / 0.6), fromPrev = ms ? smooth((s - ms.prevS) / 0.4) : 1;
        let h = base;
        if (ms && ms.k > 0 && fromPrev < 1) h = ms.prevH + wrap(base - ms.prevH) * fromPrev;     // leave the last stop smoothly
        return toStop > 0 ? h + wrap(stop.heading - h) * toStop : h;                             // settle into the stop's heading
    }
    function travelHeading(route, s, p) {
        const a = pointAt(route, Math.max(0, s - 0.05)), b = pointAt(route, Math.min(route.total, s + 0.15));
        let h = Math.atan2(b.y - a.y, b.x - a.x);
        for (const br of route.bridges) {
            const f = bridgeLocal(br, p.x, p.y);
            if (Math.abs(f.s) <= BRIDGE.len / 2 + 0.3 && Math.abs(f.l) <= BRIDGE.width / 2 + 0.15) { h = Math.abs(wrap(h - br.rot)) <= Math.PI / 2 ? br.rot : wrap(br.rot + Math.PI); break; }
        }
        for (const o of route.orbits || []) {   // turn to face the object 0.6 m before the circle, keep facing it all the way round, turn back over 0.5 m after
            const k = s < o.s0 ? smooth((s - (o.s0 - 0.6)) / 0.6) : s <= o.s1 ? 1 : 1 - smooth((s - o.s1) / 0.5);
            if (k > 0) { h += wrap(Math.atan2(o.c.y - p.y, o.c.x - p.x) - h) * k; break; }
        }
        return h;
    }
    const createMission = (route, h0) => ({cp: 0, k: 0, phase: 'move', sRobot: 0, seg: 0, prevS: 0, prevH: h0, dwell: 0, stalled: 0, done: false, blocked: false, events: [], target: null});
    function missionCmd(g, st, route, ms, dt) {
        ms.events.length = 0;
        if (ms.done) return {vx: 0, vy: 0, w: 0};
        const stop = route.stops[ms.k];
        const p = projectFrom(route, st.x, st.y, ms.seg, ms.seg + 6);
        if (p.d < 0.6) { ms.seg = p.seg; ms.sRobot = clamp(Math.max(ms.sRobot, p.s), 0, stop.s); }
        let vwx = 0, vwy = 0, w = 0;
        if (ms.phase === 'move') {
            const distStop = Math.hypot(stop.x - st.x, stop.y - st.y), remain = Math.max(stop.s - ms.sRobot, distStop);
            const cp = route.checkpoints[ms.cp];
            if (cp && (Math.hypot(cp.x - st.x, cp.y - st.y) < 0.08 || ms.sRobot > cp.s + 0.05)) { ms.events.push({type: 'checkpoint', cp, d: Math.hypot(cp.x - st.x, cp.y - st.y)}); ms.cp++; }
            const next = route.checkpoints[ms.cp];
            const onOrbit = (route.orbits || []).some(o => ms.sRobot >= o.s0 - 0.2 && ms.sRobot <= o.s1 + 0.1), L = onOrbit ? 0.18 : ROUTE.lookahead;   // tighter on the loop so it really goes all the way round
            const tgt = ms.sRobot + L >= stop.s ? stop : next && next.s <= ms.sRobot + L ? next : pointAt(route, ms.sRobot + L);
            ms.target = tgt;
            const v = Math.min(route.v, Math.sqrt(2 * ROUTE.accel * remain) + 0.02, 3 * distStop + 0.01);
            const dx = tgt.x - st.x, dy = tgt.y - st.y, dn = Math.hypot(dx, dy) || 1;
            vwx = dx / dn * v; vwy = dy / dn * v;
            // heading target + feed-forward of how fast it turns along the path (keeps the front on the object while orbiting)
            const sN = Math.min(ms.sRobot + 0.05, stop.s), hNow = headingAt(route, stop, ms.sRobot, st, ms), hNext = headingAt(route, stop, sN, pointAt(route, sN), ms);
            ms.headingGoal = hNow;
            w = clamp(wrap(hNext - hNow) / 0.05 * v + 3 * wrap(hNow - st.th), -g.omegaMax, g.omegaMax);
            if (distStop < 0.02 && stop.s - ms.sRobot < 0.06) { vwx = vwy = 0; ms.phase = 'turn'; }
            ms.stalled = st.limited && Math.hypot(st.vx, st.vy) < 0.01 ? ms.stalled + dt : 0;
            if (ms.stalled > 3) { ms.done = true; ms.blocked = true; ms.events.push({type: 'blocked', stop}); }
        }
        if (ms.phase === 'turn' || ms.phase === 'dwell') {   // hold the stop point while turning / waiting (wheels can't stop instantly)
            const hx = stop.x - st.x, hy = stop.y - st.y, hn = Math.hypot(hx, hy), hv = Math.min(0.25, 2.5 * hn);
            if (hn > 1e-4) { vwx = hx / hn * hv; vwy = hy / hn * hv; }
        }
        if (ms.phase === 'move') { /* handled above */ } else if (ms.phase === 'turn') {
            const e = wrap(stop.heading - st.th);
            w = clamp(3 * e, -g.omegaMax, g.omegaMax);
            if (Math.abs(e) < D2R && Math.abs(st.w) < 0.05 && Math.hypot(stop.x - st.x, stop.y - st.y) < 0.03 && Math.hypot(st.vx, st.vy) < 0.03) {
                ms.events.push({type: 'reached', stop});
                if (stop.kind === 'goal') { ms.done = true; w = 0; } else { ms.phase = 'dwell'; ms.dwell = 0; }
            }
        } else if (ms.phase === 'dwell') {
            ms.dwell += dt;
            if (ms.dwell >= ROUTE.dwell) { ms.prevS = stop.s; ms.prevH = stop.heading; ms.k++; ms.phase = 'move'; ms.events.push({type: 'leave', stop: route.stops[ms.k]}); }
        }
        const c = Math.cos(st.th), s = Math.sin(st.th);
        return {vx: c * vwx + s * vwy, vy: -s * vwx + c * vwy, w};
    }

    // ---------- Mapping: occupancy grid from the lidar + edges from the ToF ----------
    function createMap(world, res = 0.1) {
        const nx = Math.ceil(world.w / res), ny = Math.ceil(world.h / res);
        return {res, nx, ny, odds: new Int8Array(nx * ny), cliff: new Uint8Array(nx * ny)};
    }
    function mapUpdate(map, st, lidar) {
        const {res, nx, ny, odds} = map, cell = (x, y) => { const i = Math.floor(x / res), j = Math.floor(y / res); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
        for (let i = 0; i < lidar.length; i++) {
            const a = st.th + i * TAU / lidar.length, ca = Math.cos(a), sa = Math.sin(a), len = lidar[i];
            for (let t = 0; t < len - res * 0.5; t += res * 0.5) { const k = cell(st.x + ca * t, st.y + sa * t); if (k >= 0 && odds[k] > -20) odds[k]--; }
            if (len < SENS.lidarMax - 0.01) { const k = cell(st.x + ca * (len + 0.02), st.y + sa * (len + 0.02)); if (k >= 0) odds[k] = Math.min(60, odds[k] + 6); }
        }
    }
    function markCliff(map, x, y) { const i = Math.floor(x / map.res), j = Math.floor(y / map.res); if (i >= 0 && j >= 0 && i < map.nx && j < map.ny) map.cliff[j * map.nx + i] = 1; }

    // ---------- STM32 firmware (copyable) ----------
    const FIRMWARE = [
        {file: 'robot.h', about: 'Тохиргоо: роботын төрөл, хэмжээ, мотор/мэдрэгчийн тогтмол, модулиудын функц.', code: String.raw`/* robot.h — holonomic base: 4 mecanum (square) or 3 omni (triangle), STM32F407 + HAL */
#ifndef ROBOT_H
#define ROBOT_H
#include "stm32f4xx_hal.h"
#include <stdint.h>
#include <stdbool.h>

#define ROBOT_TRIANGLE   0          /* 0 = square, 4 mecanum (X) · 1 = triangle, 3 omni (kiwi) */
#define TRACK_M          0.50f      /* distance between the wheels (the simulator's "width")  */
#define WHEEL_D_M        0.10f      /* wheel diameter, 0.05 … 0.20 m                           */
#define N_WHEELS         (ROBOT_TRIANGLE ? 3 : 4)
#define MAX_RPM          250.0f
#define MAX_ALPHA        25.0f      /* wheel rad/s² — acceleration limit                       */
#define CTRL_HZ          100        /* TIM6 control loop                                       */
#define SAFE_MARGIN_M    0.05f
#define BRAKE_MS2        1.5f

typedef struct { float vx, vy, w; } Twist;            /* m/s forward, m/s left, rad/s CCW */
typedef struct { float x, y, th; } Pose;
typedef struct { float lidar_min, lidar_min_deg; float ir[4]; float us_front, us_back; float tof; bool edge; } Sensors;

/* motors.c   */ void Motors_Init(void); void Motors_SetWheelSpeeds(const float *w_target, float dt);
                 void Motors_ReadWheels(float *w_meas, float dt);
/* kinematics.c */ void Kin_Inverse(Twist t, float *w); Twist Kin_Forward(const float *w);
                 void Odom_Update(Pose *p, Twist t, float gyro_z, float dt);
/* sensors.c  */ void Sensors_Init(void); void Sensors_Update(Sensors *s);
/* lidar.c    */ void Lidar_Init(void); float Lidar_Range(int deg); bool Lidar_ScanReady(void);
/* joystick.c */ void Joy_Init(void); Twist Joy_Read(void); bool Joy_RouteMode(void);
/* safety.c   */ Twist Safety_Filter(Twist cmd, const Sensors *s, float dt);
/* path.c     */ void Path_Start(float total_time_s); Twist Path_Follow(const Pose *p, float dt); bool Path_Done(void);
#endif`},
        {file: 'main.c', about: 'Үндсэн давталт 100 Гц: joystick эсвэл маршрут → хамгаалалт → IK → 4 мотор, телеметр UART-аар.', code: String.raw`/* main.c — 100 Hz loop: command (joystick or route) → safety → inverse kinematics → motors */
#include "robot.h"
#include <stdio.h>

extern UART_HandleTypeDef huart2;
extern TIM_HandleTypeDef htim6;
int _write(int fd, char *p, int n) { HAL_UART_Transmit(&huart2, (uint8_t *)p, n, 10); return n; }

static volatile bool tick;                       /* set by TIM6 every 10 ms */
void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *h) { if (h->Instance == TIM6) tick = true; }

int main(void) {
    HAL_Init();
    SystemClock_Config();                         /* 168 MHz (CubeMX) */
    MX_GPIO_Init(); MX_DMA_Init(); MX_TIM1_Init(); MX_TIM2_Init(); MX_TIM3_Init(); MX_TIM4_Init();
    MX_TIM5_Init(); MX_TIM6_Init(); MX_TIM8_Init(); MX_ADC1_Init(); MX_I2C1_Init(); MX_USART1_UART_Init(); MX_USART2_UART_Init();

    Motors_Init(); Sensors_Init(); Lidar_Init(); Joy_Init();
    HAL_TIM_Base_Start_IT(&htim6);

    Pose pose = { 0 };
    Sensors sens;
    float w_target[4], w_meas[4];
    uint32_t n = 0;
    const float dt = 1.0f / CTRL_HZ;

    for (;;) {
        while (!tick) __WFI();
        tick = false;

        Sensors_Update(&sens);                    /* IR, ultrasonic, ToF edge, nearest lidar point */
        Motors_ReadWheels(w_meas, dt);            /* encoders → rad/s */
        Odom_Update(&pose, Kin_Forward(w_meas), 0.0f, dt);

        Twist cmd;
        if (Joy_RouteMode()) cmd = Path_Follow(&pose, dt);   /* drawn route with stops and a time budget */
        else                 cmd = Joy_Read();               /* test mode: joystick + 6 buttons          */
        cmd = Safety_Filter(cmd, &sens, dt);                 /* brake / slide along obstacles, stop at edges */

        Kin_Inverse(cmd, w_target);
        Motors_SetWheelSpeeds(w_target, dt);                 /* rpm + acceleration limited PID */

        if (++n % 10 == 0)                                   /* 10 Hz telemetry, like the simulator log */
            printf("t=%lu x=%.2f y=%.2f th=%.0f v=(%.2f,%.2f) w=%.2f | %.0f %.0f %.0f %.0f rpm | lidar %.2f@%.0f tof %.2f%s\r\n",
                   HAL_GetTick(), pose.x, pose.y, pose.th * 57.3f, cmd.vx, cmd.vy, cmd.w,
                   w_meas[0] * 9.549f, w_meas[1] * 9.549f, w_meas[2] * 9.549f, N_WHEELS > 3 ? w_meas[3] * 9.549f : 0.0f,
                   sens.lidar_min, sens.lidar_min_deg, sens.tof, sens.edge ? " EDGE" : "");
    }
}`},
        {file: 'motors.c', about: '4 мотор: TIM1 CH1–CH4 PWM, TIM2/3/4/5 encoder, дугуй тус бүрийн PID, rpm ба хурдатгалын хязгаар.', code: String.raw`/* motors.c — 4 DC gear motors: PWM on TIM1 CH1–CH4 (20 kHz), encoders on TIM2/3/4/5, PID per wheel */
#include "robot.h"
extern TIM_HandleTypeDef htim1, htim2, htim3, htim4, htim5;

#define PWM_MAX   4199.0f                            /* TIM1 ARR at 168 MHz / 2 / 4200 = 20 kHz */
#define CPR       (11 * 4 * 30)                      /* 11 PPR × x4 decoding × 30:1 gearbox      */
static TIM_HandleTypeDef *const ENC[4] = { &htim2, &htim3, &htim4, &htim5 };
static const uint32_t PWM_CH[4] = { TIM_CHANNEL_1, TIM_CHANNEL_2, TIM_CHANNEL_3, TIM_CHANNEL_4 };
static GPIO_TypeDef *const DIR_PORT[4] = { DIR0_GPIO_Port, DIR1_GPIO_Port, DIR2_GPIO_Port, DIR3_GPIO_Port };
static const uint16_t DIR_PIN[4] = { DIR0_Pin, DIR1_Pin, DIR2_Pin, DIR3_Pin };

static float w_cmd[4], integ[4], prev_err[4], w_meas_last[4];
static int32_t last_cnt[4];
static const float KP = 0.08f, KI = 0.6f, KD = 0.0005f;

void Motors_Init(void) {
    for (int i = 0; i < N_WHEELS; i++) {
        HAL_TIM_PWM_Start(&htim1, PWM_CH[i]);
        HAL_TIM_Encoder_Start(ENC[i], TIM_CHANNEL_ALL);
    }
}

/* encoder counts → wheel angular speed (rad/s) */
void Motors_ReadWheels(float *w, float dt) {
    for (int i = 0; i < N_WHEELS; i++) {
        int32_t cnt = (int32_t)__HAL_TIM_GET_COUNTER(ENC[i]);
        int16_t d = (int16_t)(cnt - last_cnt[i]);
        last_cnt[i] = cnt;
        w[i] = w_meas_last[i] = d * 6.2831853f / CPR / dt;
    }
}

/* target speeds are clipped to MAX_RPM (keeping the direction) and slewed by MAX_ALPHA */
void Motors_SetWheelSpeeds(const float *w_target, float dt) {
    const float w_max = MAX_RPM * 6.2831853f / 60.0f;
    float peak = 0;
    for (int i = 0; i < N_WHEELS; i++) peak = fmaxf(peak, fabsf(w_target[i]));
    float scale = peak > w_max ? w_max / peak : 1.0f;
    for (int i = 0; i < N_WHEELS; i++) {
        float tgt = w_target[i] * scale, step = MAX_ALPHA * dt;
        w_cmd[i] += fmaxf(-step, fminf(step, tgt - w_cmd[i]));           /* acceleration limit */
        float err = w_cmd[i] - w_meas_last[i];
        integ[i] += err * dt;
        float duty = KP * err + KI * integ[i] + KD * (err - prev_err[i]) / dt + w_cmd[i] / w_max;   /* + feed-forward */
        prev_err[i] = err;
        duty = fmaxf(-1.0f, fminf(1.0f, duty));
        HAL_GPIO_WritePin(DIR_PORT[i], DIR_PIN[i], duty >= 0 ? GPIO_PIN_SET : GPIO_PIN_RESET);
        __HAL_TIM_SET_COMPARE(&htim1, PWM_CH[i], (uint32_t)(fabsf(duty) * PWM_MAX));
    }
}`},
        {file: 'kinematics.c', about: 'Mecanum (X) ба omni (гурвалжин) урвуу/шулуун кинематик, одометр.', code: String.raw`/* kinematics.c — mecanum X / kiwi omni inverse & forward kinematics, odometry */
#include "robot.h"
#include <math.h>

#define R_W  (WHEEL_D_M / 2.0f)

#if !ROBOT_TRIANGLE
/* square: wheels FL, FR, RL, RR at (±l, ±l), l = TRACK/2, L = lx + ly */
#define L_SUM (TRACK_M)
void Kin_Inverse(Twist t, float *w) {
    w[0] = (t.vx - t.vy - L_SUM * t.w) / R_W;   /* FL */
    w[1] = (t.vx + t.vy + L_SUM * t.w) / R_W;   /* FR */
    w[2] = (t.vx + t.vy - L_SUM * t.w) / R_W;   /* RL */
    w[3] = (t.vx - t.vy + L_SUM * t.w) / R_W;   /* RR */
}
Twist Kin_Forward(const float *w) {               /* least-squares inverse of the matrix above */
    Twist t;
    t.vx = R_W * ( w[0] + w[1] + w[2] + w[3]) / 4.0f;
    t.vy = R_W * (-w[0] + w[1] + w[2] - w[3]) / 4.0f;
    t.w  = R_W * (-w[0] + w[1] - w[2] + w[3]) / (4.0f * L_SUM);
    return t;
}
#else
/* triangle: omni wheels at 0°, 120°, 240°, distance R = TRACK/√3 from the centre */
#define R_C (TRACK_M / 1.7320508f)
static const float PHI[3] = { 0.0f, 2.0943951f, 4.1887902f };
void Kin_Inverse(Twist t, float *w) {
    for (int i = 0; i < 3; i++) w[i] = (-sinf(PHI[i]) * t.vx + cosf(PHI[i]) * t.vy + R_C * t.w) / R_W;
}
Twist Kin_Forward(const float *w) {
    Twist t = { 0 };
    for (int i = 0; i < 3; i++) {
        float v = w[i] * R_W;
        t.vx += -2.0f / 3.0f * sinf(PHI[i]) * v;
        t.vy +=  2.0f / 3.0f * cosf(PHI[i]) * v;
        t.w  +=  v / (3.0f * R_C);
    }
    return t;
}
#endif

/* integrate the body twist in the world frame; blend the gyro yaw rate when available */
void Odom_Update(Pose *p, Twist t, float gyro_z, float dt) {
    float w = gyro_z != 0.0f ? 0.7f * gyro_z + 0.3f * t.w : t.w;
    float c = cosf(p->th), s = sinf(p->th);
    p->x += (c * t.vx - s * t.vy) * dt;
    p->y += (s * t.vx + c * t.vy) * dt;
    p->th += w * dt;
}`},
        {file: 'sensors.c', about: 'Мэдрэгч: 4 IR (ADC+DMA), 2 ultrasonic (TIM8 input capture), ToF VL53L1X 70 см өндөрт 45° доош (ирмэг).', code: String.raw`/* sensors.c — 4× IR (ADC1 DMA), 2× HC-SR04 ultrasonic (TIM8 input capture), VL53L1X ToF edge sensor */
#include "robot.h"
#include "VL53L1X_api.h"                           /* ST ultra-lite driver */
extern ADC_HandleTypeDef hadc1;
extern TIM_HandleTypeDef htim8;

#define TOF_ADDR    0x52
#define TOF_FLAT_M  0.99f        /* 0.70 m mast, 45° down → 0.70 / sin 45° on a flat floor */
static uint16_t ir_raw[4];
static volatile uint32_t echo_us[2];
static float tof_prev = TOF_FLAT_M;

void Sensors_Init(void) {
    HAL_ADC_Start_DMA(&hadc1, (uint32_t *)ir_raw, 4);
    HAL_TIM_IC_Start_IT(&htim8, TIM_CHANNEL_1);   /* front echo */
    HAL_TIM_IC_Start_IT(&htim8, TIM_CHANNEL_2);   /* back echo  */
    VL53L1X_SensorInit(TOF_ADDR);
    VL53L1X_SetDistanceMode(TOF_ADDR, 1);         /* short mode, up to 1.3 m */
    VL53L1X_SetTimingBudgetInMs(TOF_ADDR, 20);
    VL53L1X_StartRanging(TOF_ADDR);
}

/* HC-SR04 echo width: rising edge stores the start, falling edge the length (1 tick = 1 µs) */
void HAL_TIM_IC_CaptureCallback(TIM_HandleTypeDef *h) {
    static uint32_t rise[2];
    int ch = h->Channel == HAL_TIM_ACTIVE_CHANNEL_1 ? 0 : 1;
    uint32_t v = HAL_TIM_ReadCapturedValue(h, ch ? TIM_CHANNEL_2 : TIM_CHANNEL_1);
    if (HAL_GPIO_ReadPin(ch ? ECHO1_GPIO_Port : ECHO0_GPIO_Port, ch ? ECHO1_Pin : ECHO0_Pin)) rise[ch] = v;
    else echo_us[ch] = v - rise[ch];
}

static float ir_to_m(uint16_t raw) {              /* Sharp GP2Y0A21-style curve, 0.1 … 0.8 m */
    float v = raw * 3.3f / 4095.0f;
    return v < 0.4f ? 0.8f : fminf(0.8f, 0.27f / (v - 0.1f));
}

void Sensors_Update(Sensors *s) {
    for (int i = 0; i < 4; i++) s->ir[i] = ir_to_m(ir_raw[i]);   /* F, L, B, R */
    s->us_front = fminf(4.0f, echo_us[0] * 0.000343f / 2.0f);
    s->us_back  = fminf(4.0f, echo_us[1] * 0.000343f / 2.0f);

    uint8_t ready = 0; uint16_t mm;
    VL53L1X_CheckForDataReady(TOF_ADDR, &ready);
    if (ready) {
        VL53L1X_GetDistance(TOF_ADDR, &mm);
        VL53L1X_ClearInterrupt(TOF_ADDR);
        s->tof = mm / 1000.0f;
        /* a ramp changes the range smoothly; a step (deck edge, stairs) makes it jump */
        s->edge = (s->tof - tof_prev) > 0.18f || s->tof > TOF_FLAT_M + 0.6f;
        tof_prev = s->tof;
    }
    s->lidar_min = 99.0f;
    for (int a = 0; a < 360; a++) {
        float r = Lidar_Range(a);
        if (r > 0.12f && r < s->lidar_min) { s->lidar_min = r; s->lidar_min_deg = (float)a; }
    }
}`},
        {file: 'lidar.c', about: 'Lidar: RPLIDAR A1 (USART1 + DMA), 360° скан, өнцөг тус бүрийн зай.', code: String.raw`/* lidar.c — RPLIDAR A1 on USART1 (115200) with circular DMA: 360° scan, one range per degree */
#include "robot.h"
extern UART_HandleTypeDef huart1;

static uint8_t rx[512];
static float range_m[360];
static volatile bool scan_ready;
static uint16_t rd;

void Lidar_Init(void) {
    static const uint8_t start_scan[2] = { 0xA5, 0x20 };
    HAL_UART_Transmit(&huart1, (uint8_t *)start_scan, 2, 10);
    HAL_Delay(10);
    HAL_UART_Receive_DMA(&huart1, rx, sizeof rx);
    rd = 7;                                          /* skip the 7-byte response descriptor */
}

/* each node: 5 bytes — S/!S flags + quality, angle (q6), distance (q2, mm) */
static void parse(void) {
    uint16_t wr = sizeof rx - __HAL_DMA_GET_COUNTER(huart1.hdmarx);
    while ((uint16_t)((wr - rd + sizeof rx) % sizeof rx) >= 5) {
        uint8_t b[5];
        for (int i = 0; i < 5; i++) b[i] = rx[(rd + i) % sizeof rx];
        bool s = b[0] & 1, ns = (b[0] >> 1) & 1, check = b[1] & 1;
        if (s == ns || !check) { rd = (rd + 1) % sizeof rx; continue; }   /* resync */
        float angle = ((b[1] >> 1) | (b[2] << 7)) / 64.0f;
        float dist  = (b[3] | (b[4] << 8)) / 4.0f / 1000.0f;
        if (s) scan_ready = true;                    /* a new revolution started */
        int a = ((int)(angle + 0.5f)) % 360;
        if (dist > 0) range_m[a] = dist;
        rd = (rd + 5) % sizeof rx;
    }
}

float Lidar_Range(int deg) { parse(); return range_m[(deg % 360 + 360) % 360]; }
bool  Lidar_ScanReady(void) { parse(); bool r = scan_ready; scan_ready = false; return r; }`},
        {file: 'joystick.c', about: 'Гар удирдлага: 2 тэнхлэгийн joystick (ADC) + 6 товч (урагш/хойш, хажуу, дороо эргэх), горим солих.', code: String.raw`/* joystick.c — 2-axis analog joystick on ADC2 + 6 push buttons + mode switch */
#include "robot.h"
#include <math.h>
extern ADC_HandleTypeDef hadc2;

#define V_MAX     (0.6f * MAX_RPM * 6.2831853f / 60.0f * WHEEL_D_M / 2.0f)
#define W_MAX     1.5f
#define DEADZONE  0.08f
static uint16_t raw[2];

void Joy_Init(void) { HAL_ADC_Start_DMA(&hadc2, (uint32_t *)raw, 2); }

static float axis(uint16_t v) {                    /* 0…4095 → −1…+1 with a dead zone */
    float a = (v - 2048.0f) / 2048.0f;
    return fabsf(a) < DEADZONE ? 0.0f : a;
}
static bool btn(GPIO_TypeDef *port, uint16_t pin) { return HAL_GPIO_ReadPin(port, pin) == GPIO_PIN_RESET; }   /* active low */

/* stick: up = forward, right = strafe right; buttons override: F/B, strafe L/R, rotate L/R in place */
Twist Joy_Read(void) {
    Twist t = { axis(raw[1]) * V_MAX, -axis(raw[0]) * V_MAX, 0 };
    if (btn(BTN_FWD_GPIO_Port,   BTN_FWD_Pin))   t.vx =  V_MAX;
    if (btn(BTN_BACK_GPIO_Port,  BTN_BACK_Pin))  t.vx = -V_MAX;
    if (btn(BTN_LEFT_GPIO_Port,  BTN_LEFT_Pin))  t.vy =  V_MAX;   /* strafe left  */
    if (btn(BTN_RIGHT_GPIO_Port, BTN_RIGHT_Pin)) t.vy = -V_MAX;   /* strafe right */
    if (btn(BTN_ROTL_GPIO_Port,  BTN_ROTL_Pin))  t.w  =  W_MAX;   /* rotate CCW in place */
    if (btn(BTN_ROTR_GPIO_Port,  BTN_ROTR_Pin))  t.w  = -W_MAX;
    return t;
}

bool Joy_RouteMode(void) { return HAL_GPIO_ReadPin(MODE_GPIO_Port, MODE_Pin) == GPIO_PIN_SET; }`},
        {file: 'safety.c', about: 'Хамгаалалт: саад руу ойртох хурдыг тоормосны зайгаар хязгаарлаж хажуу тийш гулсуулах, ирмэгт урагш явахгүй.', code: String.raw`/* safety.c — never hit obstacles or drive off edges: brake within the stopping distance, slide along */
#include "robot.h"
#include <math.h>

Twist Safety_Filter(Twist cmd, const Sensors *s, float dt) {
    (void)dt;
    /* nearest obstacle from the lidar (360°) and the short-range IR / ultrasonic sensors */
    float d = s->lidar_min, ang = s->lidar_min_deg * 0.0174533f;
    const float ir_ang[4] = { 0.0f, 1.5708f, 3.1416f, -1.5708f };
    for (int i = 0; i < 4; i++) if (s->ir[i] < d) { d = s->ir[i]; ang = ir_ang[i]; }
    if (s->us_front < d) { d = s->us_front; ang = 0.0f; }
    if (s->us_back  < d) { d = s->us_back;  ang = 3.1416f; }

    /* unit vector towards the obstacle (robot frame) and the approach speed along it */
    float ox = cosf(ang), oy = sinf(ang);
    float approach = cmd.vx * ox + cmd.vy * oy;
    float allowed = sqrtf(2.0f * BRAKE_MS2 * fmaxf(0.0f, d - SAFE_MARGIN_M));
    if (approach > allowed) {                      /* remove only the part that would close in too fast */
        cmd.vx -= (approach - allowed) * ox;
        cmd.vy -= (approach - allowed) * oy;
    }
    /* ToF edge ahead: no forward motion (strafing and reversing still allowed) */
    if (s->edge && cmd.vx > 0.0f) cmd.vx = 0.0f;
    return cmd;
}`},
        {file: 'path.c', about: 'Маршрут: pure pursuit, 1–5 цэгт зогсож заасан чиглэл рүү эргэх, нийт хугацаанд таарах хурд.', code: String.raw`/* path.c — follow the drawn route: pure pursuit, stop & face at waypoints 1–5, finish within the time budget */
#include "robot.h"
#include <math.h>

typedef struct { float x, y; } Pt;
typedef struct { int idx; float heading; bool waypoint; } Stop;

#define MAX_PTS   512
#define LOOKAHEAD 0.35f
#define ACCEL     0.8f
#define DWELL_S   0.6f
static Pt route[MAX_PTS]; static float cum[MAX_PTS]; static int n_pts;   /* filled over UART from the planner */
static Stop stops[6]; static int n_stops, k;
static float v_cruise, dwell, prev_heading;
static int seg;
static bool done;

static float wrap(float a) { while (a > 3.14159f) a -= 6.28318f; while (a < -3.14159f) a += 6.28318f; return a; }
static int orbit_i0 = -1, orbit_i1 = -1; static float orbit_cx, orbit_cy;   /* set when the route is an orbit */
static bool orbit_active(int seg) { return orbit_i0 >= 0 && seg >= orbit_i0 && seg <= orbit_i1; }

static float leg_time(float L, float v) { return L <= v * v / ACCEL ? 2.0f * sqrtf(L / ACCEL) : L / v + v / ACCEL; }

/* pick the cruise speed so the whole route (legs + waypoint dwells) takes total_time_s */
void Path_Start(float total_time_s) {
    float lo = 0.03f, hi = 0.6f * MAX_RPM * 0.10472f * WHEEL_D_M / 2.0f;
    for (int it = 0; it < 40; it++) {
        float v = 0.5f * (lo + hi), t = (n_stops - 1) * DWELL_S, s0 = 0;
        for (int i = 0; i < n_stops; i++) { t += leg_time(cum[stops[i].idx] - s0, v); s0 = cum[stops[i].idx]; }
        if (t > total_time_s) lo = v; else hi = v;
    }
    v_cruise = hi; k = 0; seg = 0; done = false; dwell = 0;
}

Twist Path_Follow(const Pose *p, float dt) {
    Twist t = { 0 };
    if (done || k >= n_stops) return t;
    Stop *st = &stops[k];
    Pt goal = route[st->idx];
    while (seg < st->idx && hypotf(route[seg + 1].x - p->x, route[seg + 1].y - p->y) < hypotf(route[seg].x - p->x, route[seg].y - p->y)) seg++;
    float remain = cum[st->idx] - cum[seg] + hypotf(route[seg].x - p->x, route[seg].y - p->y);
    if (remain > 0.02f) {
        int j = seg;                                   /* lookahead point along the route */
        while (j < st->idx && cum[j] - cum[seg] < LOOKAHEAD) j++;
        float dx = route[j].x - p->x, dy = route[j].y - p->y, dn = hypotf(dx, dy) + 1e-6f;
        float v = fminf(v_cruise, sqrtf(2.0f * ACCEL * remain) + 0.02f);
        float c = cosf(p->th), s = sinf(p->th), wx = dx / dn * v, wy = dy / dn * v;
        t.vx = c * wx + s * wy;                        /* world → robot frame (holonomic) */
        t.vy = -s * wx + c * wy;
        /* face the direction of travel (forward along a bridge); the stop's heading for the last 0.6 m */
        float th_t = remain < 0.6f ? st->heading : atan2f(route[j].y - route[seg].y, route[j].x - route[seg].x);
        if (orbit_active(seg)) th_t = atan2f(orbit_cy - p->y, orbit_cx - p->x);   /* keep the front on the object */
        t.w = 3.0f * wrap(th_t - p->th);               /* turn while driving */
    } else {
        float e = wrap(st->heading - p->th);
        t.w = 3.0f * e;
        if (fabsf(e) < 0.0175f) {                      /* facing the requested direction */
            dwell += dt;
            if (!st->waypoint || dwell > DWELL_S) { prev_heading = st->heading; dwell = 0; if (++k >= n_stops) done = true; }
        }
    }
    (void)goal;
    return t;
}

bool Path_Done(void) { return done; }`}
    ];

    const CODE = {
        route: ['function followRoute(route, T):            // зурсан маршрут', '  route ← ⚑1…⚑5 checkpoint-оор дайруулна       // зогсохгүй', '  v ← solveCruise(length, T, a, v_max)          // амжихгүй бол T-г сунгана', '  while dist(pos, зорилт) > 2 см:', '    p  ← lookahead(route, pos, 35 см)  (ойрын ⚑ байвал яг түүн рүү)', '    vₛ ← min(v, √(2·a·зорилт хүртэл))           // зөвхөн зорилтын өмнө удаашрах', '    θ* ← тойрох: биет рүү · гүүр: тэнхлэгээр урагш · бусад: явах зүг', '    cmd ← world→robot(p − pos, vₛ, θ*)', '    ⚑ давбал → лог, дараагийн checkpoint', '  rotate(θ_зорилт)                             // сүүлийн 0.6 м-т', '⭕ тойрох: маршрут биетэд ойртох газар → шүргэгчээр орж', '   R = 25 см + робот + 15 см, яг 360° биет рүү харж → шулуунаар маршрут руу'],
        safety: ['function safety(cmd, sensors):', '  d, n ← nearest(lidar, IR, ultrasonic)      // шон, хана, гүүрний ирмэг', '  edge ← ToF зай огцом ↑ (0.99 м → …)        // 70 см өндөр, 45° доош', '  s ← саад руу ойртох хурд = −v·n', '  if s > √(2·a_тоормос·(d − 5 см)):         // a_тоормос ≤ 0.6·α_max·r (дугуй гүйцэх)', '    v ← v + (s − allowed)·n                   // тоормос + хажуу тийш гулсах', '  if edge and v_урагш > 0: v_урагш ← 0', '  return cmd'],
        kin: ['mecanum IK (X хэлбэр), r = D/2, L = lx + ly:', '  ω_FL = (vx − vy − L·ω)/r     ω_FR = (vx + vy + L·ω)/r', '  ω_RL = (vx + vy − L·ω)/r     ω_RR = (vx − vy + L·ω)/r', 'omni (гурвалжин, φ = 0°,120°,240°, R = өргөн/√3):', '  ω_i = (−sin φᵢ·vx + cos φᵢ·vy + R·ω)/r', 'хязгаар: |ω_i| ≤ 250 rpm, |dω_i/dt| ≤ 25 рад/с²', 'FK (одометр): v = (JᵀJ)⁻¹Jᵀ·(r·ω_дугуй)'],
        map: ['every 100 ms:                               // mapping', '  for ray in lidar(120 цацраг, 20 см өндөр):', '    ray дээрх нүд → free (log-odds −1)', '    тусгалын нүд → occupied (+6)', '  ToF ирмэг → cliff нүд', '  pose ← odometry(FK)'],
        joy: ['loop 100 Hz:                                // туршилтын горим', '  (jx, jy) ← joystick; товч ← урагш/хойш/хажуу/эргэх', '  vx ← jy·v_max;  vy ← −jx·v_max;  ω ← (⟲ − ⟳)·ω_max', '  cmd ← safety(vx, vy, ω)', '  wheels ← IK(cmd)']
    };

    // ---------- UI ----------
    function mount(pane, api) {
        const highlightC = api.highlightC, num = (v, a, b, d) => clamp(Number.isFinite(+v) && v !== '' ? +v : d, a, b);
        const ico = (attrs, icon, title, cls = '') => `<button type="button" class="mc-ico${cls ? ' ' + cls : ''}" ${attrs} data-tip="${title}" aria-label="${title}">${icon}</button>`;
        // robot-type pictograms: a square base with 4 mecanum wheels, a triangle base with 3 omni wheels
        const SQ_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" opacity=".85"/><g fill="currentColor"><rect x="2.5" y="3" width="3.5" height="7" rx="1"/><rect x="18" y="3" width="3.5" height="7" rx="1"/><rect x="2.5" y="14" width="3.5" height="7" rx="1"/><rect x="18" y="14" width="3.5" height="7" rx="1"/></g><path d="M3 5l2.5-1.5M3 8l2.5-1.5M18.5 5L21 6.5M18.5 8L21 9.5M3 16l2.5 1.5M3 19l2.5 1.5M18.5 17.5L21 16M18.5 20.5L21 19" stroke="#0b1220" stroke-width=".9"/><path d="M12 9v5M10 11l2-2 2 2" stroke="#0b1220" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>';
        const TRI_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5L19 17H5z" fill="currentColor" opacity=".85"/><g fill="currentColor"><rect x="9.5" y="1.2" width="5" height="3.2" rx="1"/><rect x="1.2" y="16.2" width="5" height="3.2" rx="1" transform="rotate(-60 3.7 17.8)"/><rect x="17.8" y="16.2" width="5" height="3.2" rx="1" transform="rotate(60 20.3 17.8)"/></g><path d="M12 9v5M10 11l2-2 2 2" stroke="#0b1220" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>';
        pane.innerHTML = `<div class="mc">
          <div class="mc-tools">
            <div class="mc-grp" role="group" aria-label="Робот">
              <div class="mc-seg mc-seg-ico" role="radiogroup" aria-label="Роботын төрөл"><button type="button" role="radio" data-mc-type="square" aria-checked="true" data-tip="Квадрат суурь · 4 mecanum дугуй" aria-label="Квадрат · 4 mecanum дугуй">${SQ_ICON}</button><button type="button" role="radio" data-mc-type="triangle" aria-checked="false" data-tip="Гурвалжин суурь · 3 omni дугуй" aria-label="Гурвалжин · 3 omni дугуй">${TRI_ICON}</button></div>
              <select data-mc="type" hidden><option value="square">Квадрат</option><option value="triangle">Гурвалжин</option></select>
              <label class="mc-field" data-tip="Тэнхлэгийн өргөн — дугуй хоорондын зай (20–100 см)"><span class="mc-i">↔</span><input type="range" min="20" max="100" step="1" value="50" data-mc-range="width" aria-label="Тэнхлэгийн өргөн, см"><input type="number" data-mc="width" min="20" max="100" value="50" aria-label="Тэнхлэгийн өргөн, см (20–100)"><small>см</small></label>
              <label class="mc-field" data-tip="Дугуйн диаметр (5–20 см)"><span class="mc-i">⌀</span><input type="range" min="5" max="20" step="0.5" value="10" data-mc-range="wheel" aria-label="Дугуйн диаметр, см"><input type="number" data-mc="wheel" min="5" max="20" step="0.5" value="10" aria-label="Дугуйн диаметр, см (5–20)"><small>см</small></label>
            </div>
            <div class="mc-grp" role="group" aria-label="Талбай ба даалгавар">
              <label class="mc-field" data-tip="Талбайн хэмжээ, м (2–10)"><span class="mc-i">▭</span><input type="number" data-mc="fw" min="2" max="10" step="0.5" value="8" aria-label="Талбайн өргөн, м"><small>×</small><input type="number" data-mc="fh" min="2" max="10" step="0.5" value="7" aria-label="Талбайн өндөр, м"><small>м</small></label>
              <label class="mc-field" data-tip="Маршрутын нийт хугацаа, секунд"><span class="mc-i">⏱</span><input type="number" data-mc="time" min="1" max="600" value="42" aria-label="Маршрутын нийт хугацаа, с"><small>с</small></label>
              <label class="mc-field" data-tip="Эхлэх чиглэл, градус"><span class="mc-i">🟢</span><input type="number" data-mc="h0" min="0" max="359" value="90" aria-label="Эхлэх чиглэл, градус"><small>°</small></label>
              <label class="mc-field" data-tip="Зорилтод харах чиглэл, градус"><span class="mc-i">🏁</span><input type="number" data-mc="h1" min="0" max="359" value="270" aria-label="Зорилтод харах чиглэл, градус"><small>°</small></label>
            </div>
          </div>
          <div class="mc-tools">
            <div class="mc-grp" role="group" aria-label="Удирдлага">
              ${ico('data-mc-act="draw"', '✏️', 'Маршрут зурах')}
              <button type="button" class="mc-ico mc-go" data-mc-act="run" data-tip="Маршрутаар явах" aria-label="Маршрутаар явах">▶</button>
              ${ico('data-mc-act="test" aria-pressed="false"', '🎮', 'Туршилт: joystick, W A S D · Q E')}
              ${ico('data-mc-act="stop"', '⏹', 'Зогсоох')}
              ${ico('data-mc-act="orbit"', '⭕', '⭕ Сонгосон тойрог биетийг 360° тойрох — асаах / унтраах')}
            </div>
            <div class="mc-grp" role="group" aria-label="Объект нэмэх">
              ${ico('data-mc-add="bridge"', '🌉', 'Гүүр нэмэх (4×1 м, 40 см)')}${ico('data-mc-add="pillar"', '⬤', 'Шон нэмэх (Ø30 см)')}${ico('data-mc-add="wall"', '▬', 'Хана нэмэх (2 м)')}${ico('data-mc-add="round"', '◯', 'Тойрог биет нэмэх (Ø50 см)')}${ico('data-mc-add="wp"', '⚑', 'Checkpoint нэмэх ⚑1–5 (зогсохгүй дайрч өнгөрнө)')}
            </div>
            <div class="mc-grp" role="group" aria-label="Сонголт">
              <label class="mc-ico mc-tog" data-tip="Хамгаалалт: саад, ирмэгээс сэргийлэх"><input type="checkbox" data-mc="safety" checked aria-label="Хамгаалалт">🛡</label>
              <label class="mc-ico mc-tog" data-tip="Мэдрэгчийн цацраг харуулах"><input type="checkbox" data-mc="rays" checked aria-label="Мэдрэгч харуулах">📡</label>
              <label class="mc-field" data-tip="Симуляцын хурд"><span class="mc-i">⏩</span><select data-mc="speed" aria-label="Симуляцын хурд"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
            </div>
          </div>
          <div class="rb-board mc-board">
            <div class="rb-hud mc-hud">
              <div class="rb-timer"><span>ХУГАЦАА / ЗОРИЛТ</span><strong data-mc-read="timer">0.00</strong><small data-mc-read="plan">—</small></div>
              <p class="rb-status" data-mc-read="status">Засварлах горим</p>
              <dl class="rb-watch mc-watch"><div><dt>x, y</dt><dd data-mc-read="pos">—</dd></div><div><dt>θ</dt><dd data-mc-read="th">—</dd></div><div><dt>z · налуу</dt><dd data-mc-read="z">—</dd></div><div><dt>v · ω</dt><dd data-mc-read="vel">—</dd></div></dl>
              <table class="mc-wheels"><thead><tr><th>Дугуй</th><th>rpm</th><th>α</th></tr></thead><tbody data-mc-read="wheels"></tbody></table>
              <dl class="rb-watch mc-sens"><div><dt>Lidar min</dt><dd data-mc-read="lidar">—</dd></div><div><dt>Ultrasonic F/B</dt><dd data-mc-read="us">—</dd></div><div><dt>IR F L B R</dt><dd data-mc-read="ir">—</dd></div><div><dt>ToF 45°</dt><dd data-mc-read="tof">—</dd></div></dl>
              <div class="mc-inspect" data-mc-read="inspect"></div>
            </div>
            <div class="rb-canvas-wrap mc-wrap">
              <div class="mc-view mc-float" role="toolbar" aria-label="Харагдац">${ico('data-mc-act="plan-open"', '🗺', 'Mapping · 2D план том цонхонд засах', 'mc-plan-btn')}<span class="mc-sep"></span><button type="button" class="mc-ico" data-mc-view="3d" aria-pressed="true" data-tip="Зөвхөн 3D" aria-label="Зөвхөн 3D">3D</button><button type="button" class="mc-ico" data-mc-view="split" aria-pressed="false" data-tip="3D + План зэрэгцээ" aria-label="3D ба план зэрэгцээ">◫</button><span class="mc-sep"></span>${ico('data-mc-act="follow" aria-pressed="false"', '⌖', 'Камер роботыг дагах')}${ico('data-mc-act="zin"', '＋', 'Ойртуулах')}${ico('data-mc-act="zout"', '－', 'Холдуулах')}${ico('data-mc-act="vreset"', '⟲', 'Анхны харагдац')}</div>
              <div class="mc-views" data-layout="3d">
                <div class="mc-vp" data-vp="3d"><canvas class="mc-canvas" data-vp="3d" tabindex="0" aria-label="3D харагдац: хоосон газар чирвэл камер эргэнэ, объектуудыг чирж зөөнө"></canvas><span class="mc-vp-label">3D · чирж эргүүлнэ</span></div>
                <div class="mc-vp" data-vp="2d"><canvas class="mc-canvas" data-vp="2d" tabindex="0" aria-label="2D план: маршрут зурах, цэгүүдийг зөөх, өнцөг тохируулах"></canvas><span class="mc-vp-label">План · маршрут, өнцөг тохируулна</span>
                  <div class="mc-plan-head"><b>🗺 Mapping · План</b><span class="mc-plan-acts">${ico('data-mc-act="draw"', '✏️', 'Маршрут зурах')}${ico('data-mc-add="wp"', '⚑', 'Цэг нэмэх')}${ico('data-mc-add="pillar"', '⬤', 'Шон нэмэх')}${ico('data-mc-add="wall"', '▬', 'Хана нэмэх')}${ico('data-mc-add="bridge"', '🌉', 'Гүүр нэмэх')}${ico('data-mc-act="delete"', '🗑', 'Сонгосныг устгах')}</span><span class="mc-plan-tip">Чирж зөөнө · ● бариулаар өнцөг · ✏ маршрут зурна · wheel zoom · хоосон газар чирж гүйлгэнэ</span><label class="rb-check"><input type="checkbox" data-mc-opt="grid" checked> Lidar газрын зураг</label><button type="button" data-mc-act="plan-close">✕ Хаах</button></div>
                  <div class="mc-vp-tools"><button type="button" data-mc-act="pz-in" data-tip="Планыг ойртуулах (wheel)">＋</button><button type="button" data-mc-act="pz-out" data-tip="Планыг холдуулах">－</button><button type="button" data-mc-act="pz-fit" data-tip="Талбайг бүтэн харуулах">⤢ Бүтэн</button></div></div>
              </div>
              <div class="mc-joy" hidden>
                <div class="mc-stick" aria-label="Joystick: урагш/хойш, хажуу тийш"><span class="mc-knob"></span></div>
                <div class="mc-btns"><button type="button" data-mc-hold="rotl" data-tip="Дороо зүүн эргэх (Q)">⟲</button><button type="button" data-mc-hold="fwd" data-tip="Урагш (W)">▲</button><button type="button" data-mc-hold="rotr" data-tip="Дороо баруун эргэх (E)">⟳</button>
                  <button type="button" data-mc-hold="left" data-tip="Зүүн тийш шулуун (A)">◀</button><button type="button" data-mc-hold="back" data-tip="Хойш (S)">▼</button><button type="button" data-mc-hold="right" data-tip="Баруун тийш шулуун (D)">▶</button></div>
              </div>
            </div>
            <div class="rb-backdrop" data-mc-act="collapse" hidden></div>
            <div class="rb-backdrop mc-plan-backdrop" data-mc-act="plan-close" hidden></div>
            <aside class="rb-console mc-console" aria-label="Роботын лог">
              <div class="rb-tabs" role="tablist"><button type="button" role="tab" data-mc-tab="log" aria-selected="true">Лог</button><button type="button" role="tab" data-mc-tab="code" aria-selected="false">Pseudo-code</button><button type="button" role="tab" data-mc-tab="map" aria-selected="false">Mapping</button><button type="button" role="tab" data-mc-tab="stm32" aria-selected="false">STM32 · C</button><button type="button" class="rb-expand" data-mc-act="expand" aria-pressed="false" data-tip="Консолыг томруулах">⤢</button></div>
              <div class="rb-pane" data-mc-pane="log"><ol class="rb-log mc-log"></ol></div>
              <div class="rb-pane" data-mc-pane="code" hidden>${Object.entries({route: 'Маршрут дагах', safety: 'Хамгаалалт · мэдрэгч', kin: 'Кинематик · моторууд', map: 'Mapping', joy: 'Туршилтын горим · joystick'}).map(([k, t]) => `<p class="rb-code-title">${t}</p><ol class="rb-code" data-mc-code="${k}">${CODE[k].map((l, i) => `<li data-line="${i + 1}">${esc(l)}</li>`).join('')}</ol>`).join('')}</div>
              <div class="rb-pane" data-mc-pane="map" hidden><canvas class="mc-map"></canvas><p class="mc-map-note" data-mc-read="mapnote"></p></div>
              <div class="rb-pane rb-ide-pane" data-mc-pane="stm32" hidden>
                <div class="rb-ide-bar"><div class="rb-files">${FIRMWARE.map((f, i) => `<button type="button" data-mc-file="${i}" aria-selected="${i === 0}">${esc(f.file)}</button>`).join('')}</div>
                  <div class="rb-ide-actions"><button type="button" data-mc-act="copy">⧉ Хуулах</button><button type="button" data-mc-act="copy-all">⧉ Бүгд</button></div></div>
                <p class="rb-ide-about" data-mc-read="about"></p>
                <div class="rb-ide-code"><pre class="rb-gutter" aria-hidden="true"></pre><pre class="rb-src"><code></code></pre></div>
                <p class="rb-ide-foot">STM32F407 · HAL · 4× DC + encoder · RPLIDAR A1 · VL53L1X · HC-SR04 · Sharp IR · <span data-mc-read="copied"></span></p>
              </div>
            </aside>
          </div></div>`;

        let dockBox = null, wheelDock = null;
        const $ = s => pane.querySelector(s) || (typeof dockBox !== 'undefined' && dockBox ? dockBox.querySelector(s) : null), reads = Object.fromEntries([...pane.querySelectorAll('[data-mc-read]')].map(e => [e.dataset.mcRead, e]));
        let canvas = $('.mc-canvas[data-vp="3d"]'), ctx = canvas.getContext('2d');
        const mapCanvas = $('.mc-map'), mctx = mapCanvas.getContext('2d');
        const events = new AbortController(), on = (el, n, fn, o = {}) => el.addEventListener(n, fn, {...o, signal: events.signal});
        const input = k => $(`[data-mc="${k}"]`);
        let world = defaultWorld(), geom, st, map, route = null, mission = null, mode = 'edit', sensors = null, prevTof = null;
        let eff = {pts: [], orbits: []};
        let selected = null, drag = null, drawing = null, paused = false, hidden = false, disposed = false, frame, last = 0, acc = 0, lidarClock = 0, sensClock = 0, logClock = 0;
        const trail = [], holds = new Set(), stick = {x: 0, y: 0};
        let lastLimitLog = -9, lastEdgeLog = -9, runStart = 0, onDeckLogged = false, artSeen = null;

        // --- log ---
        const logEl = $('.mc-log');
        function log(text, tone = 'note') {
            const li = document.createElement('li'); li.className = 'rb-' + tone;
            const t = document.createElement('time'); t.textContent = st ? st.t.toFixed(2) : '0.00';
            li.append(t, document.createTextNode(text)); logEl.append(li);
            while (logEl.childElementCount > 500) logEl.firstElementChild.remove();
            logEl.parentElement.scrollTop = logEl.parentElement.scrollHeight;
        }
        function codeOn(block, lines) { for (const li of pane.querySelectorAll(`[data-mc-code="${block}"] li`)) li.classList.toggle('on', lines.includes(+li.dataset.line)); }

        // --- configuration ---
        function readConfig() {
            const wEl = input('width'), dEl = input('wheel'), fw = input('fw'), fh = input('fh');
            const width = num(wEl.value, ...LIMITS.width, 50), wheel = num(dEl.value, ...LIMITS.wheel, 10);
            const W = Math.round(num(fw.value, ...LIMITS.field, 8) * 2) / 2, H = Math.round(num(fh.value, ...LIMITS.field, 7) * 2) / 2;
            wEl.value = width; dEl.value = wheel; fw.value = W; fh.value = H;
            $('[data-mc-range="width"]').value = width; $('[data-mc-range="wheel"]').value = wheel;
            for (const b of pane.querySelectorAll('[data-mc-type]')) b.setAttribute('aria-checked', String(b.dataset.mcType === input('type').value));
            return {type: input('type').value, width, wheel, W, H};
        }
        function rebuild(reason) {
            const cfg = readConfig();
            geom = robotGeom(cfg.type, cfg.width, cfg.wheel);
            if (world.w !== cfg.W || world.h !== cfg.H) {
                world.w = cfg.W; world.h = cfg.H;
                for (const o of world.objects) { o.x = clamp(o.x, 0.2, world.w - 0.2); o.y = clamp(o.y, 0.2, world.h - 0.2); }
                if (world.route) world.route = world.route.map(p => ({x: clamp(p.x, 0.05, world.w - 0.05), y: clamp(p.y, 0.05, world.h - 0.05)}));
            }
            const start = world.route && world.route.length ? world.route[0] : {x: 0.7, y: 0.7};
            st = createState(geom, start.x, start.y, num(input('h0').value, 0, 359, 90) * D2R);
            map = createMap(world); trail.length = 0; mission = null; route = null; prevTof = null;
            if (reason) log(`${reason}: ${cfg.type === 'square' ? 'квадрат, 4 mecanum (X)' : 'гурвалжин, 3 omni (kiwi)'} · дугуй хоорондын зай ${cfg.width} см · D ${cfg.wheel} см · v_max ${geom.vMax.toFixed(2)} м/с · ω_max ${geom.omegaMax.toFixed(2)} рад/с · талбай ${world.w}×${world.h} м`, 'head');
            layout();
        }
        for (const k of ['type', 'width', 'wheel', 'fw', 'fh']) on(input(k), 'change', () => { setMode('edit'); rebuild('Тохиргоо'); });
        // sliders mirror the number boxes: live while dragging, rebuild on release
        for (const rg of pane.querySelectorAll('[data-mc-range]')) {
            const box = input(rg.dataset.mcRange);
            on(rg, 'input', () => { box.value = rg.value; const g2 = robotGeom(input('type').value, input('width').value, input('wheel').value); geom = g2; st.wheel = new Float64Array(g2.wheels.length); st.alpha = new Float64Array(g2.wheels.length); st.spin = new Float64Array(g2.wheels.length); });
            on(rg, 'change', () => box.dispatchEvent(new Event('change')));
        }
        on(pane, 'click', e => { const t = e.target.closest('[data-mc-type]'); if (t && input('type').value !== t.dataset.mcType) { input('type').value = t.dataset.mcType; input('type').dispatchEvent(new Event('change')); } });
        on(input('h0'), 'change', () => { input('h0').value = num(input('h0').value, 0, 359, 90); if (mode === 'edit') st.th = +input('h0').value * D2R; });
        on(input('h1'), 'change', () => { input('h1').value = num(input('h1').value, 0, 359, 270); });
        on(input('time'), 'change', () => { input('time').value = num(input('time').value, ...LIMITS.time, 30); });
        on(input('speed'), 'change', () => {});

        // --- modes ---
        function setMode(m) {
            mode = m; holds.clear(); stick.x = stick.y = 0;
            $('.mc-joy').hidden = m !== 'test';
            $('[data-mc-act="test"]').setAttribute('aria-pressed', String(m === 'test'));
            for (const b of pane.querySelectorAll('[data-mc-act="draw"]')) b.classList.toggle('mc-on', m === 'draw');
            canvas.style.cursor = m === 'draw' ? 'crosshair' : 'default';
            reads.status.textContent = {edit: 'Засварлах горим: объектуудыг чирж зөөнө', draw: 'Маршрут зурах: эхлэлээс зорилт хүртэл чирж зурна', run: 'Маршрутаар явж байна', test: 'Туршилт: joystick / W A S D · Q E'}[m];
        }
        function startRun() {
            if (!world.route || world.route.length < 2) { log('Маршрут алга — эхлээд ✏ Маршрут зурах', 'note'); return; }
            const T = num(input('time').value, ...LIMITS.time, 30), h0 = num(input('h0').value, 0, 359, 90) * D2R, h1 = num(input('h1').value, 0, 359, 270) * D2R;
            st = createState(geom, world.route[0].x, world.route[0].y, h0); trail.length = 0; prevTof = null;
            eff = effectiveRoute(world, geom);
            route = prepareRoute(world, geom, eff.pts, {T, h1, orbits: eff.orbits});
            let extended = 0;
            if (route.feasible === false || route.v > 0.85 * geom.vMax) {   // no rush: stretch the time so it runs at a comfortable 70 % of v_max
                extended = Math.ceil(route.timeFor(0.7 * geom.vMax));
                input('time').value = extended;
                route = prepareRoute(world, geom, eff.pts, {T: extended, h1, orbits: eff.orbits});
            }
            mission = createMission(route, h0); runStart = st.t; onDeckLogged = false;
            setMode('run');
            log(`▶ Маршрут: ${route.total.toFixed(2)} м${route.orbits.length ? ` · ⭕ тойрог ${route.orbits.length}` : ''} · ⚑ checkpoint ${route.checkpoints.length} (зогсохгүй дайрч өнгөрнө) · хугацаа ${route.T} с`, 'head');
            if (extended) log(`⏱ ${T} с-д амжуулах шаардлагагүй — хугацааг ${extended} с болгож сунгав (хурд ${route.v.toFixed(2)} м/с)`, 'note');
            else log(`Хурд ${route.v.toFixed(2)} м/с, хурдатгал ${ROUTE.accel} м/с² → тооцоолсон ${route.planned.toFixed(1)} с`, 'path');
            if (route.skipped.length) log(`⚑ ${route.skipped.join(', ')} алгасав: ${route.blockedWp ? `${route.blockedWp.join(', ')} саадад хэт ойр (робот багтахгүй)` : ''}${route.blockedWp && route.blockedWp.length < route.skipped.length ? ' · ' : ''}${route.blockedWp && route.blockedWp.length === route.skipped.length ? '' : `маршрутаас ${ROUTE.near * 100} см-ээс хол эсвэл дараалал буруу`}`, 'verify');
            codeOn('route', [1, 2, 3]);
        }
        function stopAll(msg) { if (mode === 'run' || mode === 'test') { setMode('edit'); if (msg) log(msg, 'note'); } st.wheel.fill(0); st.vx = st.vy = st.w = 0; }

        // --- objects ---
        function addObject(type) {
            const count = world.objects.filter(o => o.type === type).length;
            if (count >= LIMITS.max[type]) { log(`${{bridge: 'Гүүр', pillar: 'Шон', wall: 'Хана', wp: 'Цэг', round: 'Тойрог биет'}[type]} хамгийн ихдээ ${LIMITS.max[type]}`, 'verify'); return; }
            // drop it on the free spot nearest the field centre (not on top of the bridge or another object)
            const need = {round: ROUND_R + 0.6, pillar: PILLAR_R + 0.4, wp: 0.3, wall: 1.1, bridge: 2.1}[type];
            let spot = {x: world.w / 2, y: world.h / 2}, best = Infinity;
            for (let y = 0.5; y < world.h; y += 0.25) for (let x = 0.5; x < world.w; x += 0.25) {
                const d = Math.hypot(x - world.w / 2, y - world.h / 2);
                if (d < best && clearance(world, x, y, need).d > 0 && Math.hypot(x - st.x, y - st.y) > need + geom.bodyR) { best = d; spot = {x, y}; }
            }
            const o = {type, x: spot.x, y: spot.y, rot: 0};
            if (type === 'wp') { const used = world.objects.filter(q => q.type === 'wp').map(q => q.n); o.n = [1, 2, 3, 4, 5].find(n => !used.includes(n)); o.heading = 0; }
            world.objects.push(o); selected = o; setMode('edit'); inspect();
            log(`+ ${{bridge: 'Гүүр 4×1 м (1 м өгсүүр 40 см, 2 м тэгш, 1 м уруудах)', pillar: 'Шон Ø30 см', wall: 'Хана 2 м × 10 см', round: 'Тойрог биет Ø50 см · ⭕ дарж тойрох маршрут үүсгэнэ', wp: `⚑ Checkpoint ${o.n} (зогсохгүй дайрч өнгөрөх цэг)`}[type]} — чирж байрлуулна, давхар дарж эргүүлнэ`, 'note');
        }
        const goalPt = () => (world.route && world.route.length > 1 ? world.route[world.route.length - 1] : null);
        const goalHeading = () => num(input('h1').value, 0, 359, 270) * D2R;
        function inspect() {
            const el = reads.inspect, o = selected;
            if (!o) { el.innerHTML = '<p class="mc-hint">Объект дээр дарж сонгоод чирж зөөнө. Сонгосон объектын ● бариулыг тойруулж чирвэл чиглэл нь эргэнэ (15°, Shift = 1°). 3D: хоосон газар чирвэл камер эргэнэ. План: wheel / ＋－ zoom, хоосон газар чирвэл гүйлгэнэ.</p>'; return; }
            if (o.robot) { el.innerHTML = `<b>Робот</b><label>Эхлэх чиглэл <input type="number" min="0" max="359" data-mc-insp="h0" value="${deg(st.th)}">°</label><p class="mc-hint">● бариулаар эргүүлнэ</p>`; return; }
            if (o.vertex != null) { const v = world.route[o.vertex]; el.innerHTML = `<b>${o.vertex ? 'Маршрутын цэг #' + o.vertex : 'Эхлэл'}</b> <small>(${v.x.toFixed(2)}, ${v.y.toFixed(2)}) м</small><p class="mc-hint">Чирж маршрутыг засна${o.vertex ? ' · давхар дарж устгана' : ''}</p>`; return; }
            if (o.goal) { const g = goalPt(); el.innerHTML = `<b>Зорилт</b> <small>(${g.x.toFixed(2)}, ${g.y.toFixed(2)}) м</small><label>Харах чиглэл <input type="number" min="0" max="359" data-mc-insp="h1" value="${deg(goalHeading())}">°</label>`; return; }
            const name = {bridge: 'Гүүр', pillar: 'Шон Ø30 см', wall: 'Хана 2 м', round: 'Тойрог биет Ø50 см', wp: `⚑ Checkpoint ${o.n}`}[o.type];
            el.innerHTML = `<b>${name}</b> <small>(${o.x.toFixed(2)}, ${o.y.toFixed(2)}) м</small>`
                + (o.type === 'wp' ? `<p class="mc-hint">Checkpoint: маршрут үүгээр дамжина, робот зогсолгүй дайрч өнгөрнө (дугаарын дарааллаар)</p>` : '')
                + (o.type === 'round' ? `<p class="mc-hint">⭕ ${o.orbit == null ? 'унтраалттай — маршрут шулуун' : `асаалттай: ${o.orbit === 1 ? '⟲' : o.orbit === -1 ? '⟳' : 'богино талаар'} 360°`}</p><div class="mc-orbit">${o.orbit == null ? '<button type="button" data-mc-act="orbit" data-dir="0">⭕ Тойрох</button>' : '<button type="button" data-mc-act="orbit-off">✕ Тойрог унтраах</button>'}<button type="button" data-mc-act="orbit" data-dir="1" title="Цагийн зүүний эсрэг" aria-pressed="${o.orbit === 1}">⟲</button><button type="button" data-mc-act="orbit" data-dir="-1" title="Цагийн зүүний дагуу" aria-pressed="${o.orbit === -1}">⟳</button></div>` : '')
                + (o.type === 'wall' ? `<label class="rb-check"><input type="checkbox" data-mc-art ${o.art ? 'checked' : ''}> 🖼 Мона Лиза хөрөг</label>${o.art ? '<button type="button" data-mc-act="art-flip">⇄ Зургийг нөгөө талд</button>' : ''}` : '')
                + (o.type === 'wall' || o.type === 'bridge' ? `<label>Эргэлт <input type="number" min="0" max="359" step="15" data-mc-insp="rot" value="${deg(o.rot)}">°</label>` : '')
                + `<button type="button" data-mc-act="delete">🗑 Устгах</button>`;
        }
        on(pane, 'change', e => {
            if (e.target.matches('[data-mc-art]') && selected && selected.type === 'wall') { if (e.target.checked) { selected.art = 'mona-lisa'; selected.artSide = selected.artSide || 1; } else delete selected.art; inspect(); return; }
            const k = e.target.dataset.mcInsp; if (!k || !selected) return;
            const v = num(e.target.value, 0, 359, 0) * D2R;
            if (k === 'h0') { st.th = v; input('h0').value = deg(v); }
            else if (k === 'h1') input('h1').value = deg(v);
            else selected[k] = v;
        });

        // --- views: 2D plan or 3D perspective (drag to orbit, wheel / +− to zoom, follow the robot) ---
        let view = {mode: '3d', yaw: -Math.PI / 2 - 0.45, pitch: 50 * D2R, zoom: 1, follow: false};
        let avail = {w: 400, h: 400}, gm = {m: 28, sc: 50, cw: 400, ch: 300}, ratio = 1, cam = null;
        // Two viewports share every drawing / picking function: the active one is swapped in before use.
        const vps = ['3d', '2d'].map(k => { const c = pane.querySelector(`.mc-canvas[data-vp="${k}"]`); return {key: k, canvas: c, ctx: c.getContext('2d'), box: c.parentElement, view: k === '3d' ? view : {mode: '2d', zoom: 1, center: null}, gm: {...gm}, cam: null, ratio: 1, avail: {...avail}}; });
        const v3 = vps[0].view;
        let vp = vps[0], layoutMode = 'split';
        function useVP(v) {
            if (vp) { vp.gm = gm; vp.cam = cam; vp.ratio = ratio; vp.avail = avail; }
            vp = v; canvas = v.canvas; ctx = v.ctx; view = v.view; gm = v.gm; cam = v.cam; ratio = v.ratio; avail = v.avail;
            if (view.mode === '2d') xform2D();
        }
        const onCanvas = (type, fn, opt) => { for (const v of vps) on(v.canvas, type, e => { useVP(v); fn(e); }, opt); };
        // Plan transform: fit the field, then the viewer's zoom around a chosen centre (pan).
        function xform2D() {
            const fit = Math.max(8, Math.min((gm.cw - 80) / world.w, (gm.ch - 80) / world.h)), sc = fit * (view.zoom || 1);
            const c = view.center || {x: world.w / 2, y: world.h / 2};
            gm.sc = sc; gm.mx = gm.cw / 2 - c.x * sc; gm.my = gm.ch / 2 - (world.h - c.y) * sc;
        }
        function zoom2D(f, sx = gm.cw / 2, sy = gm.ch / 2) {
            const before = unproject(sx, sy);
            view.zoom = clamp(view.zoom * f, 0.6, 10); xform2D();
            const after = unproject(sx, sy), c = view.center || {x: world.w / 2, y: world.h / 2};
            view.center = {x: clamp(c.x + before.x - after.x, 0, world.w), y: clamp(c.y + before.y - after.y, 0, world.h)}; xform2D();
        }
        function layout() {
            if (view.mode === '3d') gm = {m: 0, sc: 1, cw: Math.round(avail.w), ch: Math.round(avail.h)};
            else { gm = {m: 0, sc: 1, mx: 0, my: 0, cw: Math.round(avail.w), ch: Math.round(avail.h)}; xform2D(); }
            ratio = Math.min(window.devicePixelRatio || 1, 2);
            canvas.style.width = gm.cw + 'px'; canvas.style.height = gm.ch + 'px';
            canvas.width = Math.round(gm.cw * ratio); canvas.height = Math.round(gm.ch * ratio);
        }
        const resize = () => {
            for (const v of vps) {
                if (v.box.hidden) continue;
                useVP(v);
                const head = planBig && v.key === '2d' ? (v.box.querySelector('.mc-plan-head')?.offsetHeight || 0) : 0;
                v.box.style.setProperty('--head', head + 'px');
                avail = {w: Math.max(180, v.box.clientWidth), h: Math.max(160, (v.box.clientHeight || v.box.clientWidth) - head)};
                if (geom) layout();
            }
        };
        const observer = new ResizeObserver(resize); for (const v of vps) observer.observe(v.box);
        const norm3 = v => { const n = Math.hypot(v.x, v.y, v.z) || 1; return {x: v.x / n, y: v.y / n, z: v.z / n}; };
        function camera() {
            const t = view.follow ? {x: st.x, y: st.y, z: st.z} : {x: world.w / 2, y: world.h * 0.44, z: 0};
            const dist = Math.max(world.w, world.h) * 1.12 / view.zoom, cp = Math.cos(view.pitch);
            const c = {x: t.x + dist * cp * Math.cos(view.yaw), y: t.y + dist * cp * Math.sin(view.yaw), z: t.z + dist * Math.sin(view.pitch)};
            const f = norm3({x: t.x - c.x, y: t.y - c.y, z: t.z - c.z}), r = norm3({x: f.y, y: -f.x, z: 0});
            const u = {x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x};
            cam = {c, f, r, u, focal: Math.min(gm.cw, gm.ch * 1.45) * 0.92, cx: gm.cw / 2, cy: gm.ch / 2};
        }
        function project3(x, y, z) {
            const dx = x - cam.c.x, dy = y - cam.c.y, dz = z - cam.c.z, zc = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z;
            return {x: cam.cx + cam.focal * (dx * cam.r.x + dy * cam.r.y + dz * cam.r.z) / zc, y: cam.cy - cam.focal * (dx * cam.u.x + dy * cam.u.y + dz * cam.u.z) / zc, z: zc};
        }
        // world → screen for the current view (2D ignores height)
        const P = (x, y, z = 0) => view.mode === '3d' ? project3(x, y, z) : {x: gm.mx + x * gm.sc, y: gm.my + (world.h - y) * gm.sc, z: 1};
        function unproject(sx, sy, h = 0) {
            if (view.mode !== '3d') return {x: (sx - gm.mx) / gm.sc, y: world.h - (sy - gm.my) / gm.sc};
            const a = (sx - cam.cx) / cam.focal, b = -(sy - cam.cy) / cam.focal;
            const d = {x: cam.f.x + cam.r.x * a + cam.u.x * b, y: cam.f.y + cam.r.y * a + cam.u.y * b, z: cam.f.z + cam.r.z * a + cam.u.z * b};
            if (Math.abs(d.z) < 1e-6) return null;
            const t = (h - cam.c.z) / d.z;
            return t > 0 ? {x: cam.c.x + d.x * t, y: cam.c.y + d.y * t} : null;
        }
        const screenPt = e => { const r = canvas.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
        const toWorld = e => { const s = screenPt(e); return unproject(s.x, s.y); };

        // --- rotation handles: a ring around the selected item with a knob in its heading ---
        function handleOf(sel) {
            if (!sel || mode !== 'edit') return null;
            if (sel.robot) return {kind: 'robot', x: st.x, y: st.y, z: st.z, R: geom.bodyR + 0.3, a: st.th};
            if (sel.goal) { const g = goalPt(); return g && {kind: 'goal', x: g.x, y: g.y, z: deckAt(world, g.x, g.y).z, R: 0.55, a: goalHeading()}; }

            if (sel.type === 'wall') return {kind: 'rot', o: sel, x: sel.x, y: sel.y, z: 0, R: WALL_LEN / 2 + 0.3, a: sel.rot};
            if (sel.type === 'bridge') return {kind: 'rot', o: sel, x: sel.x, y: sel.y, z: 0, R: BRIDGE.len / 2 + 0.35, a: sel.rot};
            return null;
        }
        const knobPos = h => P(h.x + Math.cos(h.a) * h.R, h.y + Math.sin(h.a) * h.R, h.z + 0.01);
        function setHandleAngle(h, a) {
            if (h.kind === 'robot') { st.th = a; input('h0').value = deg(a); }
            else if (h.kind === 'goal') input('h1').value = deg(a);
            else if (h.kind === 'wp') h.o.heading = a;
            else h.o.rot = a;
        }
        const onKnob = (e, h) => { if (!h) return false; const s = screenPt(e), k = knobPos(h); return Math.hypot(s.x - k.x, s.y - k.y) < 16; };
        // hit test in screen pixels, so small things stay easy to grab at any zoom
        function hitTest(e) {
            const s = screenPt(e), p = toWorld(e);
            const near = (x, y, z, rW, minPx) => { const q = P(x, y, z), e2 = P(x + rW, y, z); return Math.hypot(s.x - q.x, s.y - q.y) <= Math.max(minPx, Math.hypot(e2.x - q.x, e2.y - q.y)); };
            const g = goalPt();
            if (g && near(g.x, g.y, deckAt(world, g.x, g.y).z, 0.12, 14)) return {goal: true};
            if (world.route && mode === 'edit') {
                for (let i = 0; i < world.route.length - 1; i++) { const v = world.route[i]; if (near(v.x, v.y, deckAt(world, v.x, v.y).z, 0.06, 10)) return {vertex: i}; }
                for (let i = 0; i < world.route.length - 1; i++) {   // grab the line itself → a new bend point there
                    const a = world.route[i], b = world.route[i + 1], A = P(a.x, a.y, deckAt(world, a.x, a.y).z), B = P(b.x, b.y, deckAt(world, b.x, b.y).z);
                    if (A.z > 0.05 && B.z > 0.05 && segDist(s.x, s.y, A.x, A.y, B.x, B.y) < 7 && p) return {segment: i, x: p.x, y: p.y};
                }
            }
            for (const o of world.objects) if (o.type === 'wp' && (near(o.x, o.y, 0, 0.15, 16) || near(o.x, o.y, 0.55, 0.1, 12))) return o;
            if (near(st.x, st.y, st.z + 0.12, geom.bodyR, 14)) return {robot: true};
            for (const o of world.objects) if (o.type === 'round' && (near(o.x, o.y, 0.2, ROUND_R, 14) || near(o.x, o.y, ROUND_H, ROUND_R, 14))) return o;
            for (const o of world.objects) if (o.type === 'pillar' && (near(o.x, o.y, 0.25, PILLAR_R, 12) || near(o.x, o.y, 0.5, PILLAR_R, 12))) return o;
            if (!p) return null;
            for (const o of world.objects) if (o.type === 'wall' && boxDist(p.x, p.y, o.x, o.y, o.rot, WALL_LEN / 2, WALL_T / 2) < 0.15) return o;
            for (const o of world.objects) if (o.type === 'bridge' && boxDist(p.x, p.y, o.x, o.y, o.rot, BRIDGE.len / 2, BRIDGE.width / 2) < 0.05) return o;
            return null;
        }
        const centerOf = o => o.robot ? st : o.goal ? goalPt() : o.vertex != null ? world.route[o.vertex] : o;

        // --- pointer: drag objects, rotate with the knob, draw the route, orbit the 3D camera ---
        let rotating = null, orbit = null, hover = null, pointerAt = null;
        onCanvas('pointerdown', e => {
            canvas.focus({preventScroll: true});
            const p = toWorld(e);
            if (mode === 'draw') {
                if (!p) return;
                const q = {x: clamp(p.x, 0.05, world.w - 0.05), y: clamp(p.y, 0.05, world.h - 0.05)};
                drawing = [q]; st.x = q.x; st.y = q.y; canvas.setPointerCapture?.(e.pointerId); return;
            }
            if (mode === 'edit') {
                const h = handleOf(selected);
                if (onKnob(e, h)) { rotating = h; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; return; }
                const hit = hitTest(e);
                selected = hit; inspect();
                if (hit && hit.segment != null) { world.route.splice(hit.segment + 1, 0, {x: hit.x, y: hit.y}); selected = {vertex: hit.segment + 1}; inspect(); drag = {o: selected, dx: 0, dy: 0, moved: false}; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; return; }
                if (hit && p) { const c = centerOf(hit); drag = {o: hit, dx: p.x - c.x, dy: p.y - c.y, moved: false}; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; return; }
            }
            if (view.mode === '2d') { const c = view.center || {x: world.w / 2, y: world.h / 2}; orbit = {pan: true, x: e.clientX, y: e.clientY, c}; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; return; }
            if (view.mode === '3d') { orbit = {x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch}; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; }
        });
        onCanvas('pointermove', e => {
            const p = toWorld(e);
            pointerAt = screenPt(e);
            if (drawing) { if (!p) return; const q = {x: clamp(p.x, 0.05, world.w - 0.05), y: clamp(p.y, 0.05, world.h - 0.05)}, l = drawing[drawing.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) > 0.05) drawing.push(q); return; }
            if (rotating) {
                if (!p) return;
                const step = e.shiftKey ? D2R : 15 * D2R, a = wrap(Math.round(Math.atan2(p.y - rotating.y, p.x - rotating.x) / step) * step);
                setHandleAngle(rotating, a); rotating.a = a; return;
            }
            if (drag) {
                if (!p) return;
                const x = clamp(p.x - drag.dx, 0.1, world.w - 0.1), y = clamp(p.y - drag.dy, 0.1, world.h - 0.1);
                if (drag.o.robot) { st.x = x; st.y = y; } else if (drag.o.goal) world.route[world.route.length - 1] = {x, y}; else if (drag.o.vertex != null) { world.route[drag.o.vertex] = {x, y}; if (drag.o.vertex === 0) { st.x = x; st.y = y; } } else { drag.o.x = x; drag.o.y = y; }
                drag.moved = true; return;
            }
            if (orbit && orbit.pan) { view.center = {x: clamp(orbit.c.x - (e.clientX - orbit.x) / gm.sc, 0, world.w), y: clamp(orbit.c.y + (e.clientY - orbit.y) / gm.sc, 0, world.h)}; xform2D(); return; }
            if (orbit) { view.yaw = orbit.yaw - (e.clientX - orbit.x) * 0.008; view.pitch = clamp(orbit.pitch + (e.clientY - orbit.y) * 0.006, 12 * D2R, 89 * D2R); return; }
            if (mode === 'edit') {
                hover = onKnob(e, handleOf(selected)) ? 'knob' : hitTest(e);
                canvas.style.cursor = hover === 'knob' ? 'grab' : hover && hover.segment != null ? 'copy' : hover ? 'move' : view.mode === '3d' ? 'grab' : 'default';
            } else { hover = null; canvas.style.cursor = mode === 'draw' ? 'crosshair' : view.mode === '3d' ? 'grab' : 'default'; }
        });
        onCanvas('pointerleave', () => { pointerAt = null; if (!drag && !rotating) hover = null; });
        const endPointer = () => {
            if (drawing) {
                const len = drawing.reduce((s, q, i) => i ? s + Math.hypot(q.x - drawing[i - 1].x, q.y - drawing[i - 1].y) : 0, 0);
                if (len >= 0.3) { world.route = simplify(drawing, 0.08); st.x = world.route[0].x; st.y = world.route[0].y; log(`✏ Маршрут зурлаа: ${len.toFixed(2)} м, ${world.route.length} цэг · эхлэл (${world.route[0].x.toFixed(2)}, ${world.route[0].y.toFixed(2)})`, 'path'); }
                drawing = null; setMode('edit');
            }
            if (rotating) { const r = rotating; rotating = null; log(`↻ ${r.kind === 'robot' ? 'Робот (эхлэх чиглэл)' : r.kind === 'goal' ? 'Зорилтын чиглэл' : r.kind === 'wp' ? 'Цэг ' + r.o.n + ' харах чиглэл' : 'Эргэлт'}: ${deg(r.a)}°`, 'note'); inspect(); }
            if (drag) { if (drag.moved) inspect(); drag = null; }
            orbit = null;
            canvas.style.cursor = view.mode === '3d' ? 'grab' : 'default';
        };
        onCanvas('pointerup', endPointer); onCanvas('pointercancel', endPointer);
        onCanvas('dblclick', e => {
            if (mode !== 'edit') return;
            const o = hitTest(e);
            if (!o) return;
            if (o.vertex) { if (world.route.length > 2) { world.route.splice(o.vertex, 1); selected = null; inspect(); log(`✂ Маршрутын цэг #${o.vertex} устгав`, 'note'); } return; }
            if (o.vertex === 0) return;
            if (o.robot) { st.th = wrap(st.th + Math.PI / 4); input('h0').value = deg(st.th); }
            else if (o.goal) input('h1').value = deg(goalHeading() + Math.PI / 4);
            else if (o.type === 'wall' || o.type === 'bridge') o.rot = wrap(o.rot + Math.PI / 4);
            selected = o; inspect();
        });
        onCanvas('wheel', e => {
            e.preventDefault();
            const f = Math.exp(-clamp(e.deltaY, -120, 120) * 0.0015);
            if (view.mode === '2d') { const sp = screenPt(e); zoom2D(f, sp.x, sp.y); } else view.zoom = clamp(view.zoom * f, 0.5, 12);
        }, {passive: false});
        // Big plan editor ("Mapping"): the 2D viewport is lifted into a near-full-screen window.
        let planBig = false;
        function openPlan() {
            planBig = true; const box = vps[1].box;
            box.classList.add('mc-plan-big'); box.hidden = false; $('.mc-plan-backdrop').hidden = false;
            useVP(vps[1]); view.zoom = 1; view.center = null;
            resize(); vps[1].canvas.focus({preventScroll: true});
        }
        function closePlan() {
            if (!planBig) return;
            planBig = false; const box = vps[1].box;
            box.classList.remove('mc-plan-big'); box.hidden = !docked && layoutMode === '3d'; $('.mc-plan-backdrop').hidden = true;
            useVP(vps[1]); view.zoom = 1; view.center = null;
            resize();
        }
        function setLayout(m) {   // 'split' = 3D and plan side by side, or one of them
            layoutMode = m;
            for (const b of pane.querySelectorAll('[data-mc-view]')) b.setAttribute('aria-pressed', String(b.dataset.mcView === m));
            if (docked && m !== '3d') m = layoutMode = '3d';   // the plan lives in the profile column's dock
            vps[0].box.hidden = m === '2d'; vps[1].box.hidden = !docked && m === '3d' && !planBig;
            $('.mc-views').dataset.layout = m;
            resize();
        }
        function simplify(pts, tol) {   // Douglas–Peucker: keep only the bend points that shape the drawn line
            if (pts.length < 3) return pts.slice();
            let worst = 0, at = 0;
            const a = pts[0], b = pts[pts.length - 1];
            for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y); if (d > worst) { worst = d; at = i; } }
            if (worst <= tol) return [a, b];
            return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
        }

        // --- keyboard & joystick ---
        const keyMap = {KeyW: 'fwd', KeyS: 'back', KeyA: 'left', KeyD: 'right', KeyQ: 'rotl', KeyE: 'rotr'};
        on(window, 'keydown', e => {
            if (hidden || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
            if (e.key === 'Escape' && $('.mc-console').classList.contains('rb-ide-wide')) setWide(false);
            if (e.key === 'Escape' && planBig && !drawing) closePlan();
            if (!pane.contains(document.activeElement)) return;
            if (mode === 'test' && keyMap[e.code]) { holds.add(keyMap[e.code]); e.preventDefault(); }
            if (mode === 'edit' && selected && !selected.robot && (e.key === 'Delete' || e.key === 'Backspace')) { world.objects = world.objects.filter(o => o !== selected); selected = null; inspect(); e.preventDefault(); }
            if (mode === 'edit' && selected && !selected.robot && e.code === 'KeyR' && (selected.type === 'wall' || selected.type === 'bridge')) { selected.rot = wrap(selected.rot + Math.PI / 4); inspect(); }
        });
        on(window, 'keyup', e => { if (keyMap[e.code]) holds.delete(keyMap[e.code]); });
        on(window, 'blur', () => { holds.clear(); stick.x = stick.y = 0; });
        for (const b of pane.querySelectorAll('[data-mc-hold]')) {
            on(b, 'pointerdown', e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); holds.add(b.dataset.mcHold); });
            for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, t, () => holds.delete(b.dataset.mcHold));
        }
        const stickEl = $('.mc-stick'), knob = $('.mc-knob');
        let stickId = null;
        const moveStick = e => { const r = stickEl.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (r.top + R - e.clientY) / R; const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * R * 0.6}px, ${-y * R * 0.6}px)`; };
        on(stickEl, 'pointerdown', e => { stickId = e.pointerId; stickEl.setPointerCapture?.(e.pointerId); moveStick(e); });
        on(stickEl, 'pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
        for (const t of ['pointerup', 'pointercancel']) on(stickEl, t, () => { stickId = null; stick.x = stick.y = 0; knob.style.transform = ''; });
        function joyCmd() {
            let vx = stick.y, vy = -stick.x, w = 0;
            if (holds.has('fwd')) vx = 1; if (holds.has('back')) vx = -1; if (holds.has('left')) vy = 1; if (holds.has('right')) vy = -1;
            if (holds.has('rotl')) w = 1; if (holds.has('rotr')) w = -1;
            return {vx: vx * geom.vMax, vy: vy * geom.vMax, w: w * geom.omegaMax};
        }

        // --- buttons / tabs ---
        let fileIdx = 0;
        function showFile(i) {
            fileIdx = i; const f = FIRMWARE[i];
            for (const b of pane.querySelectorAll('[data-mc-file]')) b.setAttribute('aria-selected', String(+b.dataset.mcFile === i));
            $('.mc-console .rb-src code').innerHTML = highlightC(f.code);
            $('.mc-console .rb-gutter').textContent = f.code.split('\n').map((_, n) => n + 1).join('\n');
            reads.about.textContent = f.about; reads.copied.textContent = `${f.code.split('\n').length} мөр`;
        }
        function setWide(w) {
            const b = $('.mc-console .rb-expand');
            $('.mc-console').classList.toggle('rb-ide-wide', w); $('[data-mc-act="collapse"]').hidden = !w;
            b.textContent = w ? '✕ Жижигрүүлэх' : '⤢'; b.setAttribute('aria-pressed', String(w));
        }
        const onPaneClick = e => {
            const act = e.target.closest('[data-mc-act]')?.dataset.mcAct, add = e.target.closest('[data-mc-add]')?.dataset.mcAdd;
            const tab = e.target.closest('[data-mc-tab]')?.dataset.mcTab, file = e.target.closest('[data-mc-file]')?.dataset.mcFile;
            if (act === 'draw') { stopAll(); setMode(mode === 'draw' ? 'edit' : 'draw'); }
            if (act === 'run') startRun();
            if (act === 'test') { if (mode === 'test') stopAll('⏹ Туршилт дууслаа'); else { stopAll(); setMode('test'); log('🎮 Туршилтын горим: joystick, товч эсвэл W/S урагш-хойш, A/D хажуу тийш, Q/E дороо эргэх', 'head'); vps[0].canvas.focus({preventScroll: true}); codeOn('joy', [1, 2, 3, 4, 5]); } }
            if (act === 'stop') stopAll('⏹ Зогсоов');
            if (act === 'orbit' || act === 'orbit-off') {
                const btn = e.target.closest('[data-mc-act]'), dir = btn.dataset.dir != null ? +btn.dataset.dir : null;
                const target = selected && selected.type === 'round' ? selected : world.objects.find(o => o.type === 'round');
                if (!target) log('◯ Тойрог биет алга — эхлээд ◯ дарж нэмээд байрлуулна уу', 'verify');
                else {
                    stopAll();
                    if (!world.route || world.route.length < 2) world.route = [{x: st.x, y: st.y}, {x: world.w - 0.7, y: world.h - 0.7}];   // nothing drawn yet: a straight line to edit later
                    if (act === 'orbit-off' || (dir == null && target.orbit != null)) target.orbit = null;    // ⭕ again = back to the straight route
                    else target.orbit = dir == null ? 0 : dir;
                    selected = target; inspect();
                    eff = effectiveRoute(world, geom);
                    const o = eff.orbits.find(k => k.c === target);
                    if (target.orbit == null) log('⭕ Тойрог унтарлаа — маршрут шулуун хэвээрээ (таны зурсан цэгүүд)', 'note');
                    else if (o) {
                        const tight = eff.pts.slice(o.i0, o.i1 + 1).filter(q => clearance({...world, objects: world.objects.filter(x => x !== target)}, q.x, q.y, geom.bodyR).d < 0.05).length;
                        log(`⭕ Тойрог асав: Ø50 см биетийг ${o.dir > 0 ? 'цагийн зүүний эсрэг ⟲' : 'цагийн зүүний дагуу ⟳'}${target.orbit ? '' : ' (богино талаар)'} яг 360° тойрно (R ${(ROUND_R + geom.bodyR + 0.15).toFixed(2)} м, нүүрээрээ биет рүү), дараа нь маршрутаараа үргэлжилнэ. Биет эсвэл маршрутыг зөөхөд тойрог дагаж өөрчлөгдөнө${tight ? ` · ⚠ тойргийн замд ${tight} цэг өөр саадад хэт ойр` : ''}`, tight ? 'verify' : 'path');
                    }
                }
            }
            const vbtn = e.target.closest('[data-mc-view]')?.dataset.mcView;
            if (vbtn) setLayout(vbtn);
            if (act === 'follow') { v3.follow = !v3.follow; if (layoutMode === '2d') setLayout('split'); if (v3.follow) v3.zoom = Math.max(v3.zoom, 2); e.target.closest('[data-mc-act]').setAttribute('aria-pressed', String(v3.follow)); }
            if (act === 'zin' || act === 'zout') { if (layoutMode === '2d') setLayout('split'); v3.zoom = clamp(v3.zoom * (act === 'zin' ? 1.25 : 0.8), 0.5, 12); }
            if (act === 'pz-in' || act === 'pz-out' || act === 'pz-fit') {
                useVP(vps[1]);
                if (act === 'pz-fit') { view.zoom = 1; view.center = null; xform2D(); } else zoom2D(act === 'pz-in' ? 1.3 : 1 / 1.3);
            }
            if (act === 'vreset') { v3.yaw = -Math.PI / 2 - 0.45; v3.pitch = 50 * D2R; v3.zoom = 1; v3.follow = false; $('[data-mc-act="follow"]').setAttribute('aria-pressed', 'false'); }
            if (act === 'art-flip' && selected && selected.type === 'wall') { selected.artSide = -(selected.artSide || 1); inspect(); }
            if (act === 'delete' && selected && !selected.robot) { world.objects = world.objects.filter(o => o !== selected); selected = null; inspect(); }
            if (add) addObject(add);
            if (act === 'expand') setWide(!$('.mc-console').classList.contains('rb-ide-wide'));
            if (act === 'collapse') setWide(false);
            if (act === 'copy') api.copyText(FIRMWARE[fileIdx].code).then(() => { reads.copied.textContent = `${FIRMWARE[fileIdx].file} хуулагдлаа ✓`; });
            if (act === 'copy-all') api.copyText(FIRMWARE.map(f => `/* ===== ${f.file} ===== */\n${f.code}\n`).join('\n')).then(() => { reads.copied.textContent = `${FIRMWARE.length} файл хуулагдлаа ✓`; });
            if (act === 'plan-open') openPlan();
            if (act === 'plan-close') closePlan();
            if (tab === 'map') openPlan();
            if (tab) for (const t of pane.querySelectorAll('[data-mc-tab]')) { const sel = t.dataset.mcTab === tab; t.setAttribute('aria-selected', String(sel)); $(`[data-mc-pane="${t.dataset.mcTab}"]`).hidden = !sel; }
            if (file != null) showFile(+file);
        };
        on(pane, 'click', onPaneClick);
        // Robot Lab: the 2D plan goes to the profile column (dock, can be minimised); its buttons keep working there
        // wheel close-up panel (top view of the wheels turning) — its own collapsible panel in the profile column
        if (api.dock) {
            const wv = document.createElement('div'); wv.className = 'mc-wheelvp'; wv.innerHTML = '<canvas aria-label="Дугуйнуудын хөдөлгөөн дээрээс: дугуй бүрийн эргэлт, роликийн түлхэлт, роботын нийлбэр хөдөлгөөн"></canvas>';
            if (api.dock.attach(wv, 'Mecanum · дугуйнуудын хөдөлгөөн (дээрээс)', 'wheels')) wheelDock = {box: wv, canvas: wv.querySelector('canvas')};
        }
        const docked = !!(api.dock && api.dock.attach(vps[1].box, 'Mecanum · 2D план — маршрут, цэг, өнцөг'));
        if (docked) { dockBox = vps[1].box; on(dockBox, 'click', onPaneClick); for (const b of pane.querySelectorAll('[data-mc-view]')) b.style.display = 'none'; }

        // --- simulation loop ---
        function physics(dt) {
            const safety = input('safety').checked;
            let cmd = {vx: 0, vy: 0, w: 0};
            if (mode === 'run' && mission) {
                cmd = missionCmd(geom, st, route, mission, dt);
                for (const ev of mission.events) {
                    const s = ev.stop;
                    if (ev.type === 'checkpoint') { log(`⚑ Checkpoint ${ev.cp.n} давлаа (${ev.cp.x.toFixed(2)}, ${ev.cp.y.toFixed(2)}) · зай ${(ev.d * 100).toFixed(0)} см · ${(st.t - runStart).toFixed(2)} с · зогсолгүй үргэлжилнэ`, 'goal'); codeOn('route', [9]); }
                    if (ev.type === 'reached' && s.kind === 'goal') { const t = st.t - runStart; mission.endT = t; log(`🎯 Зорилт (${s.x.toFixed(2)}, ${s.y.toFixed(2)}), ${deg(s.heading)}° · ${t.toFixed(2)} с (зорилт ${route.T} с, зөрүү ${(t - route.T >= 0 ? '+' : '') + (t - route.T).toFixed(2)} с)`, 'goal'); setMode('edit'); }
                    if (ev.type === 'blocked') { log(`⚠ Маршрут саадаар хаагдсан (зорилт руу) — хамгаалалт зогсоов. Маршрутыг саадаас холдуулж зурна уу`, 'verify'); setMode('edit'); }
                }
                if (mission.phase === 'move') codeOn('route', route.orbit && mission.sRobot >= route.orbit.s0 && mission.sRobot <= route.orbit.s1 ? [11, 12] : [4, 5, 6, 7, 8]); else if (mission.phase === 'turn') codeOn('route', [10]);
            } else if (mode === 'test') cmd = joyCmd();
            step(world, geom, st, cmd, dt, safety);
            if (st.event === 'fall') log('💥 Робот гүүрний ирмэгээс унав! (Хамгаалалт унтраалттай байсан) — ⏹ дарж дахин эхлүүлнэ', 'verify');
            if (st.event === 'contact' && st.t - lastLimitLog > 1) { lastLimitLog = st.t; log(`💥 Мөргөлдөв: ${kindName(st.limited.kind)} — хамгаалалт ${safety ? 'асаалттай' : 'унтраалттай'}`, 'verify'); }
            if (st.limited && st.event !== 'contact' && st.t - lastLimitLog > 1.5 && (mode === 'run' || mode === 'test')) {
                lastLimitLog = st.t; log(`🛡 ${kindName(st.limited.kind)} ${st.limited.kind === 'cliff' ? '' : (Math.max(0, st.limited.d) * 100).toFixed(0) + ' см'} — саад руу ойртох хурдыг хязгаарлав (тоормос/гулсах)`, 'verify'); codeOn('safety', [2, 4, 5, 6]);
            }
            if (st.z > 0.02 && !onDeckLogged) { onDeckLogged = true; log(`↗ Гүүр рүү өгсөв: налуу ${(Math.atan(BRIDGE.height / BRIDGE.ramp) * R2D).toFixed(1)}°, өндөр 40 см`, 'note'); }
            if (st.z < 0.005 && onDeckLogged && Math.hypot(st.vx, st.vy) > 0.01) { onDeckLogged = false; log('↘ Гүүрнээс буув', 'note'); }
            const near = artNear(world, st.x, st.y);
            if (near && artSeen !== near.o && (mode === 'run' || mode === 'test')) { artSeen = near.o; log(`🖼 ${near.art.title} — ${near.art.by} · хананы хажуугаар өнгөрч байна (${(near.d * 100).toFixed(0)} см)`, 'note'); }
            else if (artSeen && !artNear(world, st.x, st.y, ART.leave)) artSeen = null;
            sensClock += dt; lidarClock += dt; logClock += dt;
            if (sensClock >= 0.05) {
                sensClock = 0; sensors = senseAll(world, geom, st);
                const edge = Math.hypot(st.vx, st.vy) > 0.02 || Math.abs(st.w) > 0.05 ? tofEdge(prevTof, sensors.tof) : null;   // moving or turning
                prevTof = sensors.tof;
                if (edge) { markCliff(map, edge.x, edge.y); st.cliffUntil = st.t + 0.6; if (st.t - lastEdgeLog > 1) { lastEdgeLog = st.t; log(`⚠ ToF: ирмэг илрэв — зай огцом +${(edge.jump * 100).toFixed(0)} см (уналт ≈ ${(edge.drop * 100).toFixed(0)} см) · урагш хөдөлгөөнийг зогсоов`, 'verify'); codeOn('safety', [3, 7]); } }
            }
            if (lidarClock >= 0.1) { lidarClock = 0; if (sensors) mapUpdate(map, st, sensors.lidar); }
            if (logClock >= 0.5 && (mode === 'run' || mode === 'test') && (Math.hypot(st.vx, st.vy) > 0.01 || Math.abs(st.w) > 0.01)) {
                logClock = 0;
                log(`x ${st.x.toFixed(2)} y ${st.y.toFixed(2)} θ ${deg(st.th)}°${st.z > 0.005 ? ` z ${(st.z * 100).toFixed(0)}см` : ''} | v (${st.vx.toFixed(2)}, ${st.vy.toFixed(2)}) м/с ω ${st.w.toFixed(2)} | ${geom.wheels.map((w, i) => `${w.name} ${(st.wheel[i] * 60 / TAU).toFixed(0)}rpm α${st.alpha[i].toFixed(1)}`).join(' ')}`, 'move');
                codeOn('kin', [geom.wheels.length === 3 ? 5 : 2, geom.wheels.length === 3 ? 6 : 3, 6, 7]); codeOn('map', [2, 3, 4, 6]);
            }
            if ((mode === 'run' || mode === 'test') && (trail.length === 0 || Math.hypot(trail[trail.length - 1].x - st.x, trail[trail.length - 1].y - st.y) > 0.03)) { trail.push({x: st.x, y: st.y}); if (trail.length > 4000) trail.shift(); }
        }
        const kindName = k => ({round: 'Тойрог биет', pillar: 'Шон', wall: 'Хана', edge: 'Гүүрний ирмэг', border: 'Талбайн хил', cliff: 'ToF ирмэг'}[k] || k);

        // --- drawing ---
        function draw() {
            if (view.mode === '3d') { camera(); draw3D(); } else draw2D();
            drawDims(); drawOverlay();
        }
        // ---------- 3D: perspective, painter's algorithm, simple directional shading ----------
        const COL = {wood: [147, 197, 253], ramp: [125, 175, 230], side: [71, 110, 160], wall: [226, 232, 240], pillar: [148, 163, 184], body: [56, 189, 248], deck: [186, 230, 253], wheel: [51, 65, 85], dark: [30, 41, 59], wp: [56, 189, 248], goal: [125, 211, 252], start: [52, 211, 153], mast: [148, 163, 184], tof: [186, 230, 253], border: [71, 85, 105]};
        const LIGHT = norm3({x: -0.45, y: -0.55, z: 0.75});
        let polys = [];
        function poly3(pts, rgb, alpha = 1, flat = false) {
            const pr = pts.map(p => project3(p.x, p.y, p.z));
            if (pr.some(q => q.z < 0.05)) return;
            let k = 1;
            if (!flat) {
                const a = pts[0], b = pts[1], c = pts[pts.length - 1];
                const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
                const n = norm3({x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx});
                k = 0.45 + 0.55 * Math.abs(n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z);
            }
            polys.push({pr, fill: `rgba(${Math.round(rgb[0] * k)},${Math.round(rgb[1] * k)},${Math.round(rgb[2] * k)},${alpha})`, depth: pr.reduce((s, q) => s + q.z, 0) / pr.length});
        }
        const frameOf = (cx, cy, cz, rot) => { const c = Math.cos(rot), s = Math.sin(rot); return (lx, ly, lz) => ({x: cx + lx * c - ly * s, y: cy + lx * s + ly * c, z: cz + lz}); };
        const circ = (r, n, ox = 0, oy = 0) => Array.from({length: n}, (_, i) => [ox + r * Math.cos(i / n * TAU), oy + r * Math.sin(i / n * TAU)]);
        const rect = (hx, hy, ox = 0, oy = 0) => [[ox + hx, oy + hy], [ox - hx, oy + hy], [ox - hx, oy - hy], [ox + hx, oy - hy]];
        function prism(base, z0, z1, T, rgb, alpha = 1) {
            const top = base.map(([x, y]) => T(x, y, z1)), bot = base.map(([x, y]) => T(x, y, z0));
            for (let i = 0; i < base.length; i++) { const j = (i + 1) % base.length; poly3([bot[i], bot[j], top[j], top[i]], rgb, alpha); }
            poly3(top, rgb, alpha);
        }
        // A painting: a grid of projected points (perspective-correct enough), textured by affine triangles, sorted with the rest.
        function painting3D(o) {
            const img = artImage(o.art); if (!img) return;
            const sd = o.artSide || 1, T = frameOf(o.x, o.y, 0, o.rot), off = sd * (WALL_T / 2 + 0.004), hw = ART.w / 2, nx = 4, ny = 6;
            const at = (u, v) => T(sd * hw - sd * 2 * hw * u, off, ART.z0 + ART.h * (1 - v));   // u → right as seen from the front, v → down
            const grid = [];
            for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const q = at(i / nx, j / ny), pr = project3(q.x, q.y, q.z); if (pr.z < 0.05) return; grid.push(pr); }
            const tl = grid[0], tr = grid[nx], br = grid[grid.length - 1];
            if ((tr.x - tl.x) * (br.y - tl.y) - (tr.y - tl.y) * (br.x - tl.x) <= 0) return;   // seen from behind the wall
            polys.push({grid, nx, ny, img, depth: grid.reduce((t, q) => t + q.z, 0) / grid.length - 0.03});
        }
        function texTri(img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2) {
            const d = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1); if (!d) return;
            ctx.save(); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath(); ctx.clip();
            ctx.transform((x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / d, (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / d,
                (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / d, (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / d,
                (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / d, (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / d);
            ctx.drawImage(img, 0, 0); ctx.restore();
        }
        function drawPainting(p) {
            const {grid, nx, ny, img} = p, W = img.width, H = img.height, g = (i, j) => grid[j * (nx + 1) + i];
            ctx.fillStyle = '#5b3d12'; ctx.beginPath(); [g(0, 0), g(nx, 0), g(nx, ny), g(0, ny)].forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fill();   // backing: no hairline seams
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
                const a = g(i, j), b = g(i + 1, j), c = g(i + 1, j + 1), d = g(i, j + 1), u0 = i / nx * W, u1 = (i + 1) / nx * W, v0 = j / ny * H, v1 = (j + 1) / ny * H;
                texTri(img, a.x, a.y, b.x, b.y, c.x, c.y, u0, v0, u1, v0, u1, v1);
                texTri(img, a.x, a.y, c.x, c.y, d.x, d.y, u0, v0, u1, v1, u0, v1);
            }
        }
        // the name plate while the robot passes in front of the painting
        function artLabel(p, near, lines) {
            const q = project3(p.x, p.y, p.z); if (q.z < 0.05) return;
            const a = clamp((ART.near - near.d) / 0.35, 0, 1); if (a <= 0) return;
            ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.font = '700 13px system-ui,sans-serif'; const w1 = ctx.measureText(lines[0]).width; ctx.font = '11px system-ui,sans-serif'; const w2 = ctx.measureText(lines[1]).width;
            const w = Math.max(w1, w2) + 22, h = 40, x = q.x - w / 2, y = q.y - h - 8;
            ctx.fillStyle = 'rgba(12,18,32,.82)'; ctx.strokeStyle = 'rgba(253,230,138,.55)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 10) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(q.x - 6, y + h); ctx.lineTo(q.x, q.y - 2); ctx.lineTo(q.x + 6, y + h); ctx.fill();
            ctx.fillStyle = '#fde68a'; ctx.font = '700 13px system-ui,sans-serif'; ctx.fillText(lines[0], q.x, y + 14);
            ctx.fillStyle = '#cbd5e1'; ctx.font = '11px system-ui,sans-serif'; ctx.fillText(lines[1], q.x, y + 29);
            ctx.restore();
        }
        const ARROW = [[0.12, -0.025], [0.34, -0.025], [0.34, -0.075], [0.5, 0], [0.34, 0.075], [0.34, 0.025], [0.12, 0.025]];
        function line3(a, b, color, width = 1, dash) {
            const p = project3(a.x, a.y, a.z), q = project3(b.x, b.y, b.z);
            if (p.z < 0.05 || q.z < 0.05) return;
            ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
        }
        function path3(pts, color, width, dash, lift = 0.012) {   // a line on the floor that climbs over the bridge
            const dense = [];
            for (let i = 0; i < pts.length; i++) {
                if (i) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1); for (let k = 1; k < n; k++) dense.push({x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n}); }
                dense.push(pts[i]);
            }
            ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath();
            let pen = false;
            for (const p of dense) { const q = project3(p.x, p.y, deckAt(world, p.x, p.y).z + lift); if (q.z < 0.05) { pen = false; continue; } if (pen) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); pen = true; } }
            ctx.stroke(); ctx.setLineDash([]);
        }
        // A wheel as a real cylinder: tread made of rollers (mecanum: 45° diagonal, omni: across), hub caps, spinning.
        function wheel3D(T, wh, i) {
            const r = geom.r, w = geom.wheelW, d = wh.dir || 0, dc = Math.cos(d), ds = Math.sin(d), n = 16;
            const P = (phi, a, rad = r) => T(wh.x + dc * rad * Math.cos(phi) - ds * a, wh.y + ds * rad * Math.cos(phi) + dc * a, r + rad * Math.sin(phi));
            const spin = -st.spin[i], mec = geom.type === 'square', shear = mec ? (wh.roller || 1) * 0.85 * w / r : 0, active = Math.abs(st.wheel[i]) > 0.5;
            const roller = active ? [96, 165, 200] : [100, 116, 139], gap = [30, 41, 59];
            for (let k = 0; k < n; k++) {
                const a0 = spin + k / n * TAU, a1 = a0 + TAU / n * 0.72, a2 = a0 + TAU / n;
                poly3([P(a0, -w / 2), P(a1, -w / 2), P(a1 + shear, w / 2), P(a0 + shear, w / 2)], roller);                       // roller
                poly3([P(a1, -w / 2, r * 0.93), P(a2, -w / 2, r * 0.93), P(a2 + shear, w / 2, r * 0.93), P(a1 + shear, w / 2, r * 0.93)], gap);   // gap between rollers
            }
            for (const side of [-1, 1]) {
                poly3(Array.from({length: 16}, (_, k) => P(k / 16 * TAU, side * w * 0.52, r * 0.9)), [51, 65, 85]);          // side plate
                poly3(Array.from({length: 10}, (_, k) => P(k / 10 * TAU, side * w * 0.56, r * 0.38)), [203, 213, 225]);       // hub
            }
        }
        function robot3D() {
            const c = Math.cos(st.th), s = Math.sin(st.th), cp = Math.cos(st.pitch), sp = Math.sin(st.pitch), cr = Math.cos(st.roll || 0), sr = Math.sin(st.roll || 0);
            // body → world: roll about the body x axis, pitch about y, then heading — the chassis lies on its wheels
            const T = (lx, ly, lz) => { const y1 = ly * cr - lz * sr, zr = ly * sr + lz * cr, x1 = lx * cp - zr * sp, z1 = lx * sp + zr * cp; return {x: st.x + x1 * c - y1 * s, y: st.y + x1 * s + y1 * c, z: st.z + z1}; };
            const r = geom.r, z0 = r * 1.1, z1 = z0 + 0.08;
            if (st.z > 0.01 || st.fallen) poly3(circ(geom.bodyR * 0.9, 16).map(([x, y]) => ({x: st.x + x, y: st.y + y, z: st.fallen ? 0.003 : deckAt(world, st.x, st.y).z + 0.003})), [0, 0, 0], 0.35, true);
            geom.wheels.forEach((wh, i) => wheel3D(T, wh, i));
            prism(geom.chassis, z0, z1, T, st.fallen ? [127, 29, 29] : COL.body);
            prism(geom.chassis.map(([x, y]) => [x * 0.84, y * 0.84]), z1, z1 + 0.012, T, COL.deck);
            prism(circ(0.065, 16), z1 + 0.012, Math.max(z1 + 0.06, SENS.lidarH), T, COL.dark);                 // lidar puck (20 cm)
            prism(rect(0.012, 0.012, geom.mastX - 0.02, 0), z1, SENS.tofH - 0.03, T, COL.mast);              // ToF mast (70 cm)
            prism(rect(0.035, 0.03, geom.mastX - 0.01, 0), SENS.tofH - 0.04, SENS.tofH + 0.01, T, COL.tof);
            const ax = geom.chassis.reduce((m, [x]) => Math.max(m, x), 0);
            poly3([T(ax * 0.8, 0, z1 + 0.016), T(ax * 0.15, 0.08, z1 + 0.016), T(ax * 0.15, -0.08, z1 + 0.016)], [255, 255, 255], 0.95, true);
            return T;
        }
        function draw3D() {
            polys = [];
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            const sky = ctx.createLinearGradient(0, 0, 0, gm.ch); sky.addColorStop(0, '#0b1526'); sky.addColorStop(1, '#070d18');
            ctx.fillStyle = sky; ctx.fillRect(0, 0, gm.cw, gm.ch);
            // floor and 1 m grid
            const fl = [[0, 0], [world.w, 0], [world.w, world.h], [0, world.h]].map(([x, y]) => project3(x, y, 0));
            if (fl.every(q => q.z > 0.05)) { ctx.fillStyle = '#0f1e31'; ctx.beginPath(); fl.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fill(); }
            for (let i = 0; i <= world.w; i++) line3({x: i, y: 0, z: 0}, {x: i, y: world.h, z: 0}, i % 5 ? '#1b2e47' : '#28405f');
            for (let j = 0; j <= world.h; j++) line3({x: 0, y: j, z: 0}, {x: world.w, y: j, z: 0}, j % 5 ? '#1b2e47' : '#28405f');
            // mapped ToF edges
            for (let k = 0; k < map.cliff.length; k++) if (map.cliff[k]) { const q = project3((k % map.nx + .5) * map.res, (Math.floor(k / map.nx) + .5) * map.res, 0.42); if (q.z > 0.05) { ctx.fillStyle = '#ef4444'; ctx.fillRect(q.x - 2, q.y - 2, 4, 4); } }
            // route & trail on the floor (they climb over the bridge)
            const pts = drawing || eff.pts;
            if (pts && pts.length > 1) path3(pts, 'rgba(34,211,238,.9)', 2, [8, 6]);
            if (trail.length > 1) path3(trail, 'rgba(56,189,248,.75)', 2, null, 0.02);
            // border: a low rim around the field
            for (const [x0, y0, x1, y1] of [[0, 0, world.w, 0], [world.w, 0, world.w, world.h], [world.w, world.h, 0, world.h], [0, world.h, 0, 0]]) {
                const a = {x: x0, y: y0, z: 0}, b = {x: x1, y: y1, z: 0};
                poly3([a, b, {...b, z: 0.08}, {...a, z: 0.08}], COL.border, 0.9);
            }
            for (const o of world.objects) {
                if (o.type === 'bridge') {
                    const T = frameOf(o.x, o.y, 0, o.rot), H = BRIDGE.height, hl = BRIDGE.len / 2, f = hl - BRIDGE.ramp, w = BRIDGE.width / 2;
                    poly3([T(-hl, -w, 0), T(-f, -w, H), T(-f, w, H), T(-hl, w, 0)], COL.ramp);
                    poly3([T(-f, -w, H), T(f, -w, H), T(f, w, H), T(-f, w, H)], COL.wood);
                    poly3([T(f, -w, H), T(hl, -w, 0), T(hl, w, 0), T(f, w, H)], COL.ramp);
                    for (const l of [-w, w]) poly3([T(-hl, l, 0), T(-f, l, H), T(f, l, H), T(hl, l, 0)], COL.side);
                }
                if (o.type === 'wall') { prism(rect(WALL_LEN / 2, WALL_T / 2), 0, OBST_H, frameOf(o.x, o.y, 0, o.rot), COL.wall); if (ARTS[o.art]) painting3D(o); }
                if (o.type === 'pillar') prism(circ(PILLAR_R, 18), 0, OBST_H, frameOf(o.x, o.y, 0, 0), COL.pillar);
                if (o.type === 'round') { prism(circ(ROUND_R, 28), 0, ROUND_H, frameOf(o.x, o.y, 0, 0), [45, 212, 191]); prism(circ(ROUND_R * 0.55, 20), ROUND_H, ROUND_H + 0.005, frameOf(o.x, o.y, 0, 0), [204, 251, 241]); }
                if (o.type === 'wp') {
                    poly3(circ(0.13, 18).map(([x, y]) => ({x: o.x + x, y: o.y + y, z: 0.004})), COL.wp, 0.9, true);

                    prism(circ(0.018, 6), 0, 0.6, frameOf(o.x, o.y, 0, 0), COL.mast);
                    const F = frameOf(o.x, o.y, 0, o.heading); poly3([F(0, 0, 0.6), F(0.22, 0, 0.53), F(0, 0, 0.46)], COL.wp, 1, true);
                }
            }
            const g = goalPt(), a0 = world.route && world.route[0];
            if (a0) poly3(circ(0.12, 16).map(([x, y]) => ({x: a0.x + x, y: a0.y + y, z: deckAt(world, a0.x, a0.y).z + 0.004})), COL.start, 0.9, true);
            if (g) {
                const gz = deckAt(world, g.x, g.y).z, A = frameOf(g.x, g.y, gz + 0.006, goalHeading());
                poly3(circ(0.15, 18).map(([x, y]) => ({x: g.x + x, y: g.y + y, z: gz + 0.004})), COL.goal, 0.85, true);
                poly3(ARROW.map(([x, y]) => A(x, y, 0)), [224, 242, 254], 1, true);
                prism(circ(0.02, 6), gz, gz + 0.8, frameOf(g.x, g.y, 0, 0), COL.mast);
                const F = frameOf(g.x, g.y, gz, goalHeading()); poly3([F(0, 0, 0.8), F(0.28, 0, 0.71), F(0, 0, 0.62)], COL.goal, 1, true);
            }
            const T = robot3D();
            polys.sort((p, q) => q.depth - p.depth);
            for (const p of polys) { if (p.img) { drawPainting(p); continue; } ctx.fillStyle = p.fill; ctx.beginPath(); p.pr.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fill(); }
            // bridge drop edges, labels
            for (const o of world.objects) if (o.type === 'bridge') {
                const B = frameOf(o.x, o.y, 0, o.rot);
                for (const l of [-0.5, 0.5]) { const pts2 = []; for (let sl = -EDGE_HALF; sl <= EDGE_HALF + 1e-9; sl += 0.25) pts2.push(B(sl, l, bridgeH(sl) + 0.005)); for (let i = 1; i < pts2.length; i++) line3(pts2[i - 1], pts2[i], '#f87171', 2, [5, 4]); }
                label3(B(0, 0, BRIDGE.height + 0.02), 'гүүр · 40 см', '#bae6fd');
            }
            for (const o of world.objects) if (o.type === 'wp') label3({x: o.x, y: o.y, z: 0.68}, String(o.n), '#7dd3fc', 13);
            const artHere = st && artNear(world, st.x, st.y);
            if (artHere) { const o = artHere.o, F = frameOf(o.x, o.y, 0, o.rot); artLabel(F(0, (o.artSide || 1) * (WALL_T / 2 + 0.02), ART.z0 + ART.h + 0.06), artHere, [artHere.art.title, artHere.art.by]); }
            if (g) label3({x: g.x, y: g.y, z: deckAt(world, g.x, g.y).z + 0.9}, 'ЗОРИЛТ', '#bae6fd', 11);
            // sensors
            if (input('rays').checked && sensors) {
                const hz = st.z + SENS.lidarH, o = {x: st.x, y: st.y, z: hz};
                for (let i = 0; i < sensors.lidar.length; i += 3) { const a = st.th + i * TAU / sensors.lidar.length, L = sensors.lidar[i]; line3(o, {x: st.x + Math.cos(a) * L, y: st.y + Math.sin(a) * L, z: hz}, 'rgba(248,113,113,.22)'); }
                ctx.fillStyle = '#f87171';
                for (let i = 0; i < sensors.lidar.length; i++) if (sensors.lidar[i] < SENS.lidarMax - 0.01) { const a = st.th + i * TAU / sensors.lidar.length, L = sensors.lidar[i], q = project3(st.x + Math.cos(a) * L, st.y + Math.sin(a) * L, hz); if (q.z > 0.05) ctx.fillRect(q.x - 1.5, q.y - 1.5, 3, 3); }
                for (const [k, a] of [['F', 0], ['L', Math.PI / 2], ['B', Math.PI], ['R', -Math.PI / 2]]) {
                    const ox = st.x + Math.cos(st.th + a) * geom.face, oy = st.y + Math.sin(st.th + a) * geom.face, L = sensors.ir[k], z = st.z + SENS.irH;
                    line3({x: ox, y: oy, z}, {x: ox + Math.cos(st.th + a) * L, y: oy + Math.sin(st.th + a) * L, z}, 'rgba(74,222,128,.9)', 2);
                }
                const t = sensors.tof, cliff = st.cliffUntil > st.t, head = T(geom.front - 0.04, 0, SENS.tofH - 0.015);
                line3(head, {x: t.x, y: t.y, z: Math.max(0, t.surf)}, cliff ? '#ef4444' : '#7dd3fc', 2, [4, 3]);
                const q = project3(t.x, t.y, Math.max(0, t.surf) + 0.005); if (q.z > 0.05) { ctx.fillStyle = cliff ? '#ef4444' : '#7dd3fc'; ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, TAU); ctx.fill(); }
            }
            if (mission && mode === 'run' && mission.target) { const q = project3(mission.target.x, mission.target.y, deckAt(world, mission.target.x, mission.target.y).z + 0.02); if (q.z > 0.05) { ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, TAU); ctx.stroke(); } }
            if (!wheelDock) wheelInset();
        }
        // Close-up in the top-right corner: the robot from above (front = up), every wheel's turning direction and speed,
        // the push its rollers give, and the motion that adds up from them — how a Mecanum / omni base moves in any direction.
        // (drawn into the dock panel when Robot Lab provides one, else in the corner of the 3D view)
        function wheelInset(c = ctx, box = null) {
            let W, H, X0, Y0;
            if (box) { W = box.w; H = box.h; X0 = 0; Y0 = 0; }
            else { W = Math.round(clamp(Math.min(gm.cw * 0.36, gm.ch * 0.62), 150, 250)); H = Math.round(W * 1.3); X0 = gm.cw - W - 8; Y0 = 8; if (gm.cw < 330) return; }
            const ctx = c;
            ctx.save();
            ctx.fillStyle = box ? '#0a1220' : 'rgba(8,15,28,.9)'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1;
            if (box) ctx.fillRect(0, 0, W, H); else { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(X0, Y0, W, H, 10) : ctx.rect(X0, Y0, W, H); ctx.fill(); ctx.stroke(); }
            ctx.beginPath(); ctx.rect(X0, Y0, W, H); ctx.clip();
            const span = geom.wheels.reduce((m, wh) => Math.max(m, Math.abs(wh.x) + geom.r, Math.abs(wh.y) + geom.wheelW), 0.1);
            const D = Math.min(W, H / 1.3), k = (D * 0.33) / span, cx = X0 + W / 2, cy = Y0 + 26 + D * 0.46;
            const P = (lx, ly) => [cx - ly * k, cy - lx * k];   // body frame → inset: forward = up, left = left
            ctx.font = '700 10px ui-monospace,monospace'; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.fillStyle = '#7dd3fc';
            if (!box) ctx.fillText(geom.type === 'square' ? 'МЕКАНУМ ДУГУЙ · ДЭЭРЭЭС' : 'ОМНИ ДУГУЙ · ДЭЭРЭЭС', X0 + 8, Y0 + 7);
            // chassis
            ctx.fillStyle = '#1e3a5f'; ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.2; ctx.beginPath();
            geom.chassis.forEach(([x, y], i) => { const [u, v] = P(x, y); i ? ctx.lineTo(u, v) : ctx.moveTo(u, v); }); ctx.closePath(); ctx.fill(); ctx.stroke();
            const [fx, fy] = P(span * 0.55, 0); ctx.fillStyle = '#e0f2fe'; ctx.textAlign = 'center'; ctx.fillText('▲ урд', fx, fy - 16);
            const arrow = (x0, y0, dx, dy, color, w = 2.5) => {
                const L = Math.hypot(dx, dy); if (L < 3) return;
                const ux = dx / L, uy = dy / L, x1 = x0 + dx, y1 = y0 + dy;
                ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * 5, y1 - uy * 5); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * 8 - uy * 4.5, y1 - uy * 8 + ux * 4.5); ctx.lineTo(x1 - ux * 8 + uy * 4.5, y1 - uy * 8 - ux * 4.5); ctx.closePath(); ctx.fill();
            };
            const vScale = (D * 0.22) / Math.max(0.2, geom.vMax);
            geom.wheels.forEach((wh, i) => {
                const d = wh.dir || 0, dx = Math.cos(d), dy = Math.sin(d);           // rolling direction in the body frame
                const len = Math.max(26, geom.r * 2 * k * 1.5), wid = Math.max(12, geom.wheelW * k * 1.6), [u, v] = P(wh.x, wh.y);   // drawn larger than scale so the rollers read
                const ru = -dy, rv = -dx;                                            // rolling direction on screen
                ctx.save(); ctx.translate(u, v); ctx.rotate(Math.atan2(rv, ru));
                ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1; ctx.fillRect(-len / 2, -wid / 2, len, wid); ctx.strokeRect(-len / 2, -wid / 2, len, wid);
                // rollers: diagonal for Mecanum (±45°), across the wheel for omni — they slide past as the wheel turns
                ctx.beginPath(); ctx.rect(-len / 2, -wid / 2, len, wid); ctx.clip();
                const gap = 7, off = ((st.spin[i] * geom.r * k) % gap + gap) % gap, slant = geom.type === 'square' ? (wh.roller || 1) * wid : 0;
                ctx.strokeStyle = Math.abs(st.wheel[i]) > 0.5 ? '#7dd3fc' : '#64748b'; ctx.lineWidth = 2;
                for (let a = -len / 2 - wid - gap + off; a < len / 2 + wid; a += gap) { ctx.beginPath(); ctx.moveTo(a - slant / 2, -wid / 2); ctx.lineTo(a + slant / 2, wid / 2); ctx.stroke(); }
                ctx.restore();
                // the wheel's own turning: green forward, red backward, length = surface speed
                const sv = st.wheel[i] * geom.r, col = sv >= 0 ? '#4ade80' : '#f87171';
                arrow(u, v, ru * sv * vScale, rv * sv * vScale, col, 3);
                // what the rollers turn it into: Mecanum pushes along ±45°, omni along the wheel
                const fxb = wh.row[0], fyb = wh.row[1], fn = Math.hypot(fxb, fyb) || 1, along = sv / fn;
                if (geom.type === 'square') arrow(u, v, -(fyb / fn) * along * vScale * 0.75, -(fxb / fn) * along * vScale * 0.75, 'rgba(56,189,248,.75)', 1.6);
                const rpm = st.wheel[i] * 60 / TAU;
                ctx.font = '700 9px ui-monospace,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = col;
                ctx.fillText(`${wh.name} ${rpm >= 0 ? '+' : ''}${rpm.toFixed(0)}`, u + (wh.y > 0.01 ? -1 : wh.y < -0.01 ? 1 : 0) * (wid / 2 + 26), v + (Math.abs(wh.y) <= 0.01 ? wid / 2 + 10 : 0));
            });
            // resulting motion of the robot: arrow from the centre + turning arc
            arrow(cx, cy, -st.vy * vScale * 1.3, -st.vx * vScale * 1.3, '#e0f2fe', 3.5);
            if (Math.abs(st.w) > 0.05) { const R = span * k * 0.42, a0 = -Math.PI / 2, a1 = a0 - clamp(st.w / geom.omegaMax, -1, 1) * Math.PI * 0.9; ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke(); const ex = cx + R * Math.cos(a1), ey = cy + R * Math.sin(a1); ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.arc(ex, ey, 3.5, 0, TAU); ctx.fill(); }
            // in plain words
            const sp = Math.hypot(st.vx, st.vy), ang = Math.atan2(st.vy, st.vx) * R2D;
            let what = 'Зогсож байна';
            if (Math.abs(st.w) > 0.3 && sp < 0.06) what = st.w > 0 ? '⟲ Байрандаа зүүн тийш эргэнэ' : '⟳ Байрандаа баруун тийш эргэнэ';
            else if (sp >= 0.03) {
                const a = Math.abs(ang);
                what = a < 20 ? '↑ Урагш' : a > 160 ? '↓ Хойш' : Math.abs(a - 90) < 20 ? (ang > 0 ? '← Хажуу тийш зүүн' : '→ Хажуу тийш баруун') : `Диагональ ${ang > 0 ? 'зүүн' : 'баруун'}-${a < 90 ? 'урагш' : 'хойш'}`;
                if (Math.abs(st.w) > 0.3) what += ' + эргэлт';
            }
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = '700 12px system-ui,sans-serif'; ctx.fillStyle = '#e0f2fe';
            ctx.fillText(what, X0 + 8, Y0 + H - 44);
            ctx.font = '10px system-ui,sans-serif';
            const legend = [['#4ade80', '■'], ['#f87171', '■']];
            ctx.fillStyle = legend[0][0]; ctx.fillText('■', X0 + 8, Y0 + H - 30); ctx.fillStyle = legend[1][0]; ctx.fillText('■', X0 + 17, Y0 + H - 30);
            ctx.fillStyle = '#94a3b8'; ctx.fillText('дугуй урагш / хойш эргэнэ', X0 + 28, Y0 + H - 30);
            if (geom.type === 'square') { ctx.fillStyle = '#38bdf8'; ctx.fillText('■', X0 + 8, Y0 + H - 18); ctx.fillStyle = '#94a3b8'; ctx.fillText('ролик 45°-аар түлхэнэ', X0 + 28, Y0 + H - 18); }
            ctx.fillStyle = '#e0f2fe'; ctx.fillText('■', X0 + 8, Y0 + H - 6); ctx.fillStyle = '#94a3b8'; ctx.fillText('нийлбэр: робот хаашаа явна', X0 + 28, Y0 + H - 6);
            ctx.restore();
        }
        function label3(p, text, color, size = 11) {
            const q = project3(p.x, p.y, p.z); if (q.z < 0.05) return;
            ctx.font = `700 ${size}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
            ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(7,13,24,.85)'; ctx.strokeText(text, q.x, q.y); ctx.fillStyle = color; ctx.fillText(text, q.x, q.y);
        }
        // Field size: metre ticks along two edges and the overall size (both views).
        function drawDims() {
            const tick = (x, y, text, align) => { const q = P(x, y, 0); if (q.z < 0.05) return; ctx.font = '10px ui-monospace,monospace'; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = '#7b93b3'; ctx.fillText(text, q.x, q.y); };
            const off = view.mode === '3d' ? 0.28 : 12 / gm.sc;
            for (let i = 0; i <= world.w; i++) tick(i, -off, String(i), 'center');
            for (let j = 1; j <= world.h; j++) tick(-off, j, String(j), 'center');
            const a = P(0, -off * 2.2, 0), b = P(world.w, -off * 2.2, 0), c = P(-off * 2.4, 0, 0), d = P(-off * 2.4, world.h, 0);
            ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1;
            if (a.z > 0.05 && b.z > 0.05) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); const m = P(world.w / 2, -off * 2.2, 0); ctx.fillStyle = '#cbd5e1'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(`${world.w} м`, m.x, m.y + 9); }
            if (c.z > 0.05 && d.z > 0.05) { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); const m = P(-off * 2.4, world.h / 2, 0); ctx.fillStyle = '#cbd5e1'; ctx.font = '700 11px system-ui'; ctx.textBaseline = 'middle';
                if (view.mode === '2d') { ctx.save(); ctx.translate(m.x - 8, m.y); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(`${world.h} м`, 0, 0); ctx.restore(); } else { ctx.textAlign = 'right'; ctx.fillText(`${world.h} м`, m.x - 4, m.y); } }
        }
        // Selection ring, rotation knob, hover outline and drag read-outs (both views).
        function ring(x, y, z, R, color, width, dash) {
            ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath();
            for (let i = 0; i <= 48; i++) { const q = P(x + Math.cos(i / 48 * TAU) * R, y + Math.sin(i / 48 * TAU) * R, z); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }
            ctx.stroke(); ctx.setLineDash([]);
        }
        function itemRing(o) {
            if (!o || o === 'knob') return null;
            if (o.robot) return [st.x, st.y, st.z + 0.01, geom.bodyR + 0.05];
            if (o.goal) { const g = goalPt(); return g && [g.x, g.y, deckAt(world, g.x, g.y).z + 0.01, 0.22]; }
            if (o.vertex != null) { const v = world.route[o.vertex]; return v && [v.x, v.y, deckAt(world, v.x, v.y).z + 0.01, 0.12]; }
            return [o.x, o.y, 0.01, o.type === 'bridge' ? 2.15 : o.type === 'wall' ? 1.1 : o.type === 'pillar' ? 0.25 : o.type === 'round' ? 0.36 : 0.22];
        }
        function drawOverlay() {
            if (mode === 'edit' && world.route && !drawing) for (let i = 0; i < world.route.length - 1; i++) {   // editable route vertices

                const v = world.route[i], q = P(v.x, v.y, deckAt(world, v.x, v.y).z + 0.012); if (q.z < 0.05) continue;
                ctx.fillStyle = i ? '#0e7490' : '#34d399'; ctx.strokeStyle = '#a5f3fc'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.rect(q.x - 4, q.y - 4, 8, 8); ctx.fill(); ctx.stroke();
            }
            if (hover && hover !== 'knob' && hover !== selected && mode === 'edit') { const r = itemRing(hover); if (r) ring(...r, 'rgba(56,189,248,.6)', 1.5, [3, 4]); }
            const sel = selected && !drag && !rotating ? itemRing(selected) : null;
            if (sel && !handleOf(selected)) ring(...sel, '#38bdf8', 2, [5, 4]);
            const h = rotating || handleOf(selected);
            if (h) {
                ring(h.x, h.y, h.z + 0.01, h.R, 'rgba(56,189,248,.55)', 2, [2, 5]);
                const c = P(h.x, h.y, h.z + 0.01), k = knobPos(h);
                ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(k.x, k.y); ctx.stroke();
                ctx.fillStyle = rotating ? '#7dd3fc' : '#38bdf8'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(k.x, k.y, hover === 'knob' || rotating ? 10 : 8, 0, TAU); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#111827'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↻', k.x, k.y + 0.5);
                tag(k.x + 14, k.y - 14, `${deg(h.a)}°`);
            }
            if (drag && drag.moved) { const c = centerOf(drag.o), q = P(c.x, c.y, 0); tag(q.x + 12, q.y + 18, `(${c.x.toFixed(2)}, ${c.y.toFixed(2)}) м`); }
        }
        function tag(x, y, text) {
            ctx.font = '700 11px ui-monospace,monospace'; const w = ctx.measureText(text).width + 10;
            ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1; ctx.beginPath(); ctx.rect(x, y - 9, w, 18); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#bae6fd'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + 5, y);
        }
        // ---------- 2D plan view ----------
        function draw2D() {
            const sc = gm.sc, X = x => gm.mx + x * sc, Y = y => gm.my + (world.h - y) * sc;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.fillStyle = '#0a1220'; ctx.fillRect(0, 0, gm.cw, gm.ch);
            ctx.fillStyle = '#0d1a2b'; ctx.fillRect(X(0), Y(world.h), world.w * sc, world.h * sc);
            ctx.strokeStyle = '#17283e'; ctx.lineWidth = 1;
            for (let i = 0; i <= world.w; i++) { ctx.beginPath(); ctx.moveTo(X(i), Y(0)); ctx.lineTo(X(i), Y(world.h)); ctx.stroke(); }
            for (let j = 0; j <= world.h; j++) { ctx.beginPath(); ctx.moveTo(X(0), Y(j)); ctx.lineTo(X(world.w), Y(j)); ctx.stroke(); }
            if ($('[data-mc-opt="grid"]').checked && planBig) {   // lidar occupancy grid + ToF edges under the plan
                const cs = map.res * sc;
                for (let k = 0; k < map.odds.length; k++) {
                    const v = map.odds[k], cl = map.cliff[k]; if (!v && !cl) continue;
                    ctx.fillStyle = cl ? 'rgba(239,68,68,.75)' : v > 4 ? 'rgba(226,232,240,.5)' : 'rgba(56,189,248,.09)';
                    ctx.fillRect(X((k % map.nx) * map.res), Y((Math.floor(k / map.nx) + 1) * map.res), cs + 0.5, cs + 0.5);
                }
            }
            ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.strokeRect(X(0), Y(world.h), world.w * sc, world.h * sc);
            const rot = (o, fn) => { ctx.save(); ctx.translate(X(o.x), Y(o.y)); ctx.rotate(-(o.rot || 0)); fn(); ctx.restore(); };
            for (const o of world.objects) {
                if (o.type === 'bridge') rot(o, () => {
                    const L = BRIDGE.len * sc, Wd = BRIDGE.width * sc, rp = BRIDGE.ramp * sc;
                    const g1 = ctx.createLinearGradient(-L / 2, 0, -L / 2 + rp, 0); g1.addColorStop(0, '#14304f'); g1.addColorStop(1, '#3f7fbf');
                    const g2 = ctx.createLinearGradient(L / 2 - rp, 0, L / 2, 0); g2.addColorStop(0, '#3f7fbf'); g2.addColorStop(1, '#14304f');
                    ctx.fillStyle = g1; ctx.fillRect(-L / 2, -Wd / 2, rp, Wd); ctx.fillStyle = '#5b9bd5'; ctx.fillRect(-L / 2 + rp, -Wd / 2, L - 2 * rp, Wd); ctx.fillStyle = g2; ctx.fillRect(L / 2 - rp, -Wd / 2, rp, Wd);
                    ctx.strokeStyle = '#f87171'; ctx.setLineDash([5, 4]); ctx.lineWidth = 2; const e = EDGE_HALF * sc;
                    ctx.beginPath(); ctx.moveTo(-e, -Wd / 2); ctx.lineTo(e, -Wd / 2); ctx.moveTo(-e, Wd / 2); ctx.lineTo(e, Wd / 2); ctx.stroke(); ctx.setLineDash([]);
                    ctx.fillStyle = '#bae6fd'; ctx.font = `${Math.max(9, sc * 0.16)}px ui-monospace,monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText('↗ 40 см', -L / 2 + rp / 2, 0); ctx.fillText('гүүр 2 м · 40 см', 0, 0); ctx.fillText('↘', L / 2 - rp / 2, 0);
                });
                if (o.type === 'wall') rot(o, () => {
                    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(-WALL_LEN / 2 * sc, -WALL_T / 2 * sc, WALL_LEN * sc, WALL_T * sc);
                    if (ARTS[o.art]) { const sd = o.artSide || 1, t = Math.max(3, 0.05 * sc); ctx.fillStyle = '#c9a227'; ctx.fillRect(-ART.w / 2 * sc, sd > 0 ? -WALL_T / 2 * sc - t : WALL_T / 2 * sc, ART.w * sc, t); }
                });
                if (o.type === 'round') { ctx.fillStyle = '#2dd4bf'; ctx.strokeStyle = '#ccfbf1'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(o.x), Y(o.y), ROUND_R * sc, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#134e4a'; ctx.font = `700 ${Math.max(9, sc * 0.13)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Ø50', X(o.x), Y(o.y)); }
                if (o.type === 'pillar') { const g = ctx.createRadialGradient(X(o.x) - 3, Y(o.y) - 3, 1, X(o.x), Y(o.y), PILLAR_R * sc); g.addColorStop(0, '#cbd5e1'); g.addColorStop(1, '#475569'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(o.x), Y(o.y), PILLAR_R * sc, 0, TAU); ctx.fill(); }
            }
            for (const o of world.objects) if (o.type === 'wall' && ARTS[o.art]) {   // 🖼 next to the painting; its name pops up while the robot passes (drawn last, over the robot)
                const sd = o.artSide || 1;
                ctx.font = `${Math.max(10, sc * 0.13)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('🖼', X(o.x - Math.sin(o.rot) * sd * (WALL_T / 2 + 0.22)), Y(o.y + Math.cos(o.rot) * sd * (WALL_T / 2 + 0.22)));
            }
            // mapped edges (ToF)
            ctx.fillStyle = '#ef4444';
            for (let k = 0; k < map.cliff.length; k++) if (map.cliff[k]) ctx.fillRect(X((k % map.nx + .5) * map.res) - 2, Y((Math.floor(k / map.nx) + .5) * map.res) - 2, 4, 4);
            // route
            const pts = drawing || eff.pts;
            if (pts && pts.length > 1) {
                ctx.save(); ctx.strokeStyle = 'rgba(34,211,238,.85)'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))); ctx.stroke(); ctx.restore();
                const a = pts[0], b = pts[pts.length - 1], h1 = num(input('h1').value, 0, 359, 270) * D2R;
                ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.arc(X(a.x), Y(a.y), 5, 0, TAU); ctx.fill();
                ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), 7, 0, TAU); ctx.fill();
                arrow(X(b.x), Y(b.y), h1, 22, '#38bdf8'); ctx.fillStyle = '#bae6fd'; ctx.font = '10px ui-monospace,monospace'; ctx.textAlign = 'left'; ctx.fillText('ЗОРИЛТ', X(b.x) + 9, Y(b.y) + 14);
            }
            // trail
            if (trail.length > 1) { ctx.strokeStyle = 'rgba(56,189,248,.6)'; ctx.lineWidth = 2; ctx.beginPath(); trail.forEach((p, i) => i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))); ctx.stroke(); }
            // waypoints
            for (const o of world.objects) if (o.type === 'wp') {
                ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(X(o.x), Y(o.y), 0.12 * sc + 3, 0, TAU); ctx.fill();

                ctx.fillStyle = '#111827'; ctx.font = `700 ${Math.max(10, sc * 0.16)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.n, X(o.x), Y(o.y) + 1);
            }
            // sensors
            if (input('rays').checked && sensors) {
                ctx.strokeStyle = 'rgba(248,113,113,.18)'; ctx.lineWidth = 1;
                for (let i = 0; i < sensors.lidar.length; i += 2) { const a = st.th + i * TAU / sensors.lidar.length, L = sensors.lidar[i]; ctx.beginPath(); ctx.moveTo(X(st.x), Y(st.y)); ctx.lineTo(X(st.x + Math.cos(a) * L), Y(st.y + Math.sin(a) * L)); ctx.stroke(); }
                ctx.fillStyle = '#f87171';
                for (let i = 0; i < sensors.lidar.length; i++) if (sensors.lidar[i] < SENS.lidarMax - 0.01) { const a = st.th + i * TAU / sensors.lidar.length, L = sensors.lidar[i]; ctx.fillRect(X(st.x + Math.cos(a) * L) - 1.5, Y(st.y + Math.sin(a) * L) - 1.5, 3, 3); }
                for (const [k, a] of [['F', 0], ['B', Math.PI]]) { const ox = st.x + Math.cos(st.th + a) * geom.face, oy = st.y + Math.sin(st.th + a) * geom.face, L = sensors.us[k]; ctx.fillStyle = 'rgba(167,139,250,.12)'; ctx.beginPath(); ctx.moveTo(X(ox), Y(oy)); ctx.arc(X(ox), Y(oy), L * sc, -(st.th + a) - SENS.usCone, -(st.th + a) + SENS.usCone); ctx.closePath(); ctx.fill(); }
                ctx.strokeStyle = 'rgba(74,222,128,.8)'; ctx.lineWidth = 2;
                for (const [k, a] of [['F', 0], ['L', Math.PI / 2], ['B', Math.PI], ['R', -Math.PI / 2]]) { const ox = st.x + Math.cos(st.th + a) * geom.face, oy = st.y + Math.sin(st.th + a) * geom.face, L = sensors.ir[k]; ctx.beginPath(); ctx.moveTo(X(ox), Y(oy)); ctx.lineTo(X(ox + Math.cos(st.th + a) * L), Y(oy + Math.sin(st.th + a) * L)); ctx.stroke(); }
                const t = sensors.tof, fx = st.x + Math.cos(st.th) * geom.front, fy = st.y + Math.sin(st.th) * geom.front;
                ctx.strokeStyle = st.cliffUntil > st.t ? '#ef4444' : '#7dd3fc'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(X(fx), Y(fy)); ctx.lineTo(X(t.x), Y(t.y)); ctx.stroke(); ctx.setLineDash([]);
                ctx.fillStyle = st.cliffUntil > st.t ? '#ef4444' : '#7dd3fc'; ctx.beginPath(); ctx.arc(X(t.x), Y(t.y), 4, 0, TAU); ctx.fill();
            }
            // robot
            ctx.save(); ctx.translate(X(st.x), Y(st.y)); ctx.rotate(-st.th);
            if (st.z > 0.01) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(4, 6, geom.bodyR * sc, 0, TAU); ctx.fill(); }
            ctx.fillStyle = st.fallen ? '#7f1d1d' : '#38bdf8'; ctx.strokeStyle = '#bae6fd'; ctx.lineWidth = 1.5; ctx.beginPath();
            geom.chassis.forEach(([px, py], i) => i ? ctx.lineTo(px * sc, -py * sc) : ctx.moveTo(px * sc, -py * sc)); ctx.closePath(); ctx.fill(); ctx.stroke();
            for (const [i, wh] of geom.wheels.entries()) {
                ctx.save(); ctx.translate(wh.x * sc, -wh.y * sc); ctx.rotate(-(wh.dir || 0));
                const wl = geom.r * 2 * sc, ww = Math.max(4, geom.wheelW * sc);
                ctx.fillStyle = '#1e293b'; ctx.fillRect(-wl / 2, -ww / 2, wl, ww);
                ctx.strokeStyle = Math.abs(st.wheel[i]) > 0.5 ? '#38bdf8' : '#64748b'; ctx.lineWidth = 1;
                for (let k = -2; k <= 2; k++) { const o = k * wl / 5, sl = geom.type === 'square' ? wh.roller : 0; ctx.beginPath(); ctx.moveTo(o - sl * ww / 2, -ww / 2); ctx.lineTo(o + sl * ww / 2, ww / 2); ctx.stroke(); }
                ctx.restore();
            }
            ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(0, 0, Math.max(3, 0.05 * sc), 0, TAU); ctx.fill();   // lidar
            ctx.fillStyle = '#7dd3fc'; ctx.fillRect(geom.front * sc - 4, -3, 6, 6);                                    // ToF mast (70 cm)
            ctx.restore();
            arrow(X(st.x), Y(st.y), st.th, geom.bodyR * sc + 10, '#fff');
            if (mission && mode === 'run' && mission.target) { ctx.strokeStyle = '#22d3ee'; ctx.beginPath(); ctx.arc(X(mission.target.x), Y(mission.target.y), 5, 0, TAU); ctx.stroke(); }
            const near = artNear(world, st.x, st.y);
            if (near) {
                const o = near.o, sd = o.artSide || 1, txt = `🖼 ${near.art.title}`;
                const px = X(o.x - Math.sin(o.rot) * sd * (WALL_T / 2 + 0.22)), py = Y(o.y + Math.cos(o.rot) * sd * (WALL_T / 2 + 0.22)) - Math.max(26, sc * 0.6);
                ctx.font = `700 ${Math.max(11, sc * 0.15)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                const tw = ctx.measureText(txt).width + 14, th = Math.max(20, sc * 0.26), bx = clamp(px - tw / 2, X(0) + 2, X(world.w) - tw - 2);
                ctx.globalAlpha = clamp((ART.near - near.d) / 0.35, 0, 1);
                ctx.fillStyle = 'rgba(12,18,32,.9)'; ctx.strokeStyle = 'rgba(253,230,138,.6)'; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, py - th / 2, tw, th, 8) : ctx.rect(bx, py - th / 2, tw, th); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#fde68a'; ctx.fillText(txt, bx + tw / 2, py); ctx.globalAlpha = 1;
            }
        }
        function arrow(x, y, a, len, color) {
            const ex = x + Math.cos(a) * len, ey = y - Math.sin(a) * len;
            ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(a - .5) * 7, ey + Math.sin(a - .5) * 7); ctx.lineTo(ex - Math.cos(a + .5) * 7, ey + Math.sin(a + .5) * 7); ctx.closePath(); ctx.fill();
        }
        function drawMap() {
            if ($('[data-mc-pane="map"]').hidden) return;
            const box = mapCanvas.parentElement, w = Math.max(160, box.clientWidth - 4), s = w / map.nx, h = Math.round(map.ny * s);
            if (mapCanvas.width !== w || mapCanvas.height !== h) { mapCanvas.width = w; mapCanvas.height = h; }
            let known = 0;
            for (let j = 0; j < map.ny; j++) for (let i = 0; i < map.nx; i++) {
                const k = j * map.nx + i, v = map.odds[k];
                if (v) known++;
                mctx.fillStyle = map.cliff[k] ? '#ef4444' : v > 4 ? '#e2e8f0' : v < -2 ? '#16324a' : '#0b1220';
                mctx.fillRect(i * s, h - (j + 1) * s, Math.ceil(s), Math.ceil(s));
            }
            mctx.fillStyle = '#38bdf8'; mctx.beginPath(); mctx.arc(st.x / map.res * s, h - st.y / map.res * s, 4, 0, TAU); mctx.fill();
            reads.mapnote.textContent = `Occupancy grid ${map.nx}×${map.ny} (10 см) · танигдсан ${Math.round(known / (map.nx * map.ny) * 100)}% · цагаан = саад, хөх = чөлөөт, улаан = ToF ирмэг`;
        }
        function hud() {
            const T = num(input('time').value, ...LIMITS.time, 30);
            reads.timer.textContent = (mission && mission.endT != null ? mission.endT : mode === 'run' ? st.t - runStart : 0).toFixed(2);
            reads.plan.textContent = route ? `зорилт ${T} с · v ${route.v.toFixed(2)} м/с${route.feasible === false ? ' (амжихгүй)' : ''}` : `зорилт ${T} с`;
            reads.pos.textContent = `${st.x.toFixed(2)}, ${st.y.toFixed(2)} м`;
            reads.th.textContent = `${deg(st.th)}°`;
            reads.z.textContent = `${(st.z * 100).toFixed(0)} см · ↕${(st.pitch * R2D).toFixed(1)}° ↔${((st.roll || 0) * R2D).toFixed(1)}°${st.fallen ? ' УНАСАН' : ''}`;
            reads.vel.textContent = `${Math.hypot(st.vx, st.vy).toFixed(2)} м/с · ${st.w.toFixed(2)}`;
            reads.wheels.innerHTML = geom.wheels.map((w, i) => { const rpm = st.wheel[i] * 60 / TAU; return `<tr><td>${w.name}</td><td><span class="mc-bar" style="--v:${Math.min(1, Math.abs(rpm) / MOTOR.maxRpm)}"></span>${rpm.toFixed(0)}</td><td>${st.alpha[i].toFixed(1)}</td></tr>`; }).join('');
            if (sensors) {
                const mn = Math.min(...sensors.lidar), idx = sensors.lidar.indexOf(mn);
                reads.lidar.textContent = `${mn.toFixed(2)} м @ ${Math.round(idx * 360 / sensors.lidar.length)}°`;
                reads.us.textContent = `${sensors.us.F.toFixed(2)} / ${sensors.us.B.toFixed(2)} м`;
                reads.ir.textContent = ['F', 'L', 'B', 'R'].map(k => sensors.ir[k] >= SENS.irMax ? '—' : sensors.ir[k].toFixed(2)).join(' ');
                reads.tof.textContent = `${sensors.tof.range.toFixed(2)} м${st.cliffUntil > st.t ? ' ИРМЭГ' : sensors.tof.range < TOF_FLAT - 0.08 ? ' (өгсүүр/саад)' : sensors.tof.range > TOF_FLAT + 0.08 ? ' (уруудах)' : ''}`;
            }
            if (mode === 'run' && mission && !mission.done) {
                const s = route.stops[mission.k];
                reads.status.textContent = `${{move: 'Явж байна', turn: 'Чиглэлээ засаж байна', dwell: 'Зогсоол'}[mission.phase]} → ${s.kind === 'wp' ? 'цэг ' + s.n : 'зорилт'} (${deg(s.heading)}°)`;
            }
        }
        function tick(now) {
            if (disposed) return;
            frame = requestAnimationFrame(tick);
            if (hidden) { last = 0; return; }
            const real = last ? Math.min((now - last) / 1000, 0.1) : 0; last = now;
            if (!paused) { acc += real * (+input('speed').value || 1); const dt = 1 / 120; let n = 0; while (acc >= dt && n++ < 60) { physics(dt); acc -= dt; } }
            eff = effectiveRoute(world, geom);
            for (const v of vps) if (!v.box.hidden) { useVP(v); draw(); }
            if (wheelDock && wheelDock.canvas.offsetParent !== null && geom && st) {
                const cv = wheelDock.canvas, r = Math.min(window.devicePixelRatio || 1, 2), w = wheelDock.box.clientWidth, h = wheelDock.box.clientHeight;
                if (w > 0 && h > 0) {
                    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
                    const c2 = cv.getContext('2d'); c2.setTransform(r, 0, 0, r, 0, 0); wheelInset(c2, {w, h});
                }
            }
            hud(); drawMap();
        }

        rebuild('Mecanum симуляц'); inspect(); showFile(0); setMode('edit'); setLayout('3d');
        sensors = senseAll(world, geom, st);
        log('Маршрут бэлэн: ▶ Маршрутаар явах дарна. ✏ дарж шинээр зурж, объектуудыг чирж зөөж болно. Цэг 1–5 дээр робот зогсож заасан чиглэл рүү эргэнэ.', 'note');
        frame = requestAnimationFrame(tick);
        return {
            show(v) { hidden = !v; if (v) resize(); else { holds.clear(); } },
            advance(sec) { for (let i = 0; i < sec * 120; i++) physics(1 / 120); },   // test / screenshot helper
            click(sel) { const el = pane.querySelector(sel); if (el) el.click(); },
            screenOf(x, y, z = 0, which = '3d') { useVP(vps.find(v => v.key === which)); if (view.mode === '3d') camera(); const q = P(x, y, z), r = canvas.getBoundingClientRect(); return {x: r.left + q.x, y: r.top + q.y}; },
            canvasOf(which = '3d') { return vps.find(v => v.key === which).canvas; },
            get canvas() { return vps[0].canvas; },
            get world() { return world; },
            destroy() { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); events.abort(); }
        };
    }

    window.RobotLabMecanum = {mount, artNear, ARTS, orbitRoute, spliceOrbit, effectiveRoute, ROUND_R, robotGeom, inverseKinematics, forwardKinematics, defaultWorld, clearance, deckAt, bridgeH, supportPose, senseAll, tofEdge, createState, step,
        prepareRoute, headingAt, createMission, missionCmd, createMap, mapUpdate, castRay, FIRMWARE, LIMITS, BRIDGE, MOTOR, SENS, TOF_FLAT, EDGE_HALF};
}());
