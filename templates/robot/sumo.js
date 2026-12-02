/* Robot Lab · Mega Sumo: two standard 20 × 20 cm, 3 kg autonomous robots on a Ø1.5 m dohyo (black, white rim).
   Loaded by robot.js the first time the "Mega Sumo" tab is opened. Units: metres, seconds, kilograms, newtons. */
(function () {
    'use strict';
    const TAU = Math.PI * 2, G0 = 9.81, R2D = 180 / Math.PI;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

    // ---------- Field, robot, motor ----------
    const RING = {R: 0.75, rim: 0.05};                 // Ø1.5 m dohyo, 5 cm white rim, the rest black
    const START_X = 0.2;                               // start lines 20 cm apart → robot centres 40 cm apart
    const BOT = {size: 0.2, mass: 3, wheelD: 0.04, wheelW: 0.04, track: 0.16};
    // Maxon DC motor, 12 000 rpm no-load; stall torque / current, driver current limit, gear and magnet are editable
    const DEFAULTS = {gear: 2.1, perWheel: 2, Ms: 1.2, Is: 90, Ilim: 90, magnet: 40, mu: 1.0, eta: 0.9, rpm: 12000, crr: 0.015, rotorJ: 1.4e-5, wheelJ: 4e-6};
    const PHYS = {dt: 1e-4, ctrl: 1e-3, Cs: 3000, Clat: 3000, k: 3e5, c: 600, ct: 200, muBody: 0.4};
    // the front blade (wedge) gets under a side / back face: the lifted robot keeps only part of its grip
    const LIFT = {side: 0.35, front: 0.12};
    const SENS = {range: 0.8, latency: 0.002, noise: 0.003};
    // IMU (ICM-42688), used like the mini-sumo firmware: the gyro bias is measured while the robot stands still in the
    // 5 s wait, tilt from gravity shows a blade lifting us, the accelerometer feels hits the wheels did not make,
    // and turns go by gyro angle instead of by time
    const IMU = {bias: 0.03, calT: 0.5, liftTilt: 40, tiltDeg: 8, tiltT: 0.04, impactG: 3, impactHold: 0.12, faceMin: 35 / R2D,
        turnTol: 4 / R2D, turnKp: 9, turnMin: 4, turnT: 0.3, flankArc: 1.12};
    // opponent IR sensors on three sides (body frame: x forward, y left), 2 ms response
    const IR = [
        {id: 'FL', x: 0.1, y: 0.05, a: 10 / R2D, name: 'урд-зүүн'},
        {id: 'FC', x: 0.1, y: 0, a: 0, name: 'урд-төв'},
        {id: 'FR', x: 0.1, y: -0.05, a: -10 / R2D, name: 'урд-баруун'},
        {id: 'L', x: 0, y: 0.1, a: Math.PI / 2, name: 'зүүн'},
        {id: 'R', x: 0, y: -0.1, a: -Math.PI / 2, name: 'баруун'}
    ];
    // white-line sensors under the four corners of the base
    const LINE = [
        {id: 'FL', x: 0.085, y: 0.085, name: 'урд-зүүн'}, {id: 'FR', x: 0.085, y: -0.085, name: 'урд-баруун'},
        {id: 'RL', x: -0.085, y: 0.085, name: 'хойд-зүүн'}, {id: 'RR', x: -0.085, y: -0.085, name: 'хойд-баруун'}
    ];
    const TACTICS = {
        charge: {label: 'Шууд дайралт', hint: 'Эсрэг талын эхлэл рүү бүрэн хурдаар, дараа нь байрандаа эргэж хайна'},
        edge: {label: 'Ирмэг тойрох', hint: 'r = 0.5 м тойргоор ирмэгийн дагуу эргэлдэж, хажуу IR харвал хажуунаас нь дайрна'},
        eight: {label: '8 / ∞ зайлалт', hint: '8 тоо (лемнискат) дагуу хурдан хөдөлж, ойртож ирвэл зайлаад хажуунаас нь орно'},
        flank: {label: 'Хажуугаас', hint: '50° нум → 0.3 м шулуун → эсрэг тал руу эргэж хажуунаас нь цохино'},
        matador: {label: 'Матадор', hint: 'Байрандаа хүлээнэ; хурдан ойртвол хажуу тийш зайлж, ард/хажуунаас нь түлхэнэ'}
    };
    const STARTS = {face: 'Нүүр тулсан', side: 'Хажуулдаа', back: 'Ар араасаа', random: 'Санамсаргүй'};
    const STATE_MN = {WAIT: 'Хүлээх (5 с)', SEARCH: 'Хайх', ATTACK: 'Дайрах', AIM: 'Онилох', TURN: 'Эргэх', DODGE: 'Зайлах', ESCAPE: 'Ирмэгээс зугтах', UNLIFT: 'Өргөгдсөн — гарах', FACE: 'Цохилт — эргэх', TEST: 'Хурдны тест', OUT: 'Гарсан'};
    const TARGET = {time: 0.2, dist: RING.R * 2 - BOT.size, full: RING.R * 2};   // edge to edge on the dohyo = 1.3 m, diameter 1.5 m
    const PID = {kp: 0.3, ki: 4, iMax: 0.05};
    const LQR_W = 2 * Math.PI * 10;

    function hw(o = {}) {
        const p = {...DEFAULTS, ...o};
        p.r = BOT.wheelD / 2; p.b = BOT.track / 2;
        p.wnl = p.rpm / 60 * TAU; p.kt = p.Ms / p.Is;
        p.N = (BOT.mass + p.magnet) * G0; p.Nw = p.N / 2;
        p.I = BOT.mass * 2 * BOT.size * BOT.size / 12;
        p.Jw = p.wheelJ + p.perWheel * p.rotorJ * p.gear * p.gear;       // wheel + reflected rotor inertia
        p.vnl = p.wnl / p.gear * p.r;                                    // no-load top speed, m/s
        p.Ftrac = p.mu * p.Nw;                                           // friction limit per wheel
        p.aBrake = 0.75 * p.mu * p.N / BOT.mass;
        p.tauCap = Math.min(0.92 * p.Ftrac * p.r / (p.perWheel * p.gear * p.eta), p.kt * p.Ilim);   // traction control + driver current limit
        return p;
    }
    // DC motor line: τ = M_s·(u − ω/ω₀), current limited by the driver
    function motorTorque(p, u, wm) { const lim = p.kt * p.Ilim, uu = u > 1 ? 1 : u < -1 ? -1 : u, t = p.Ms * (uu - wm / p.wnl); return t > lim ? lim : t < -lim ? -lim : t; }
    // gear pair z1:z2 closest to the ratio
    function teeth(ratio) {
        let best = null;
        for (let z1 = 10; z1 <= 20; z1++) { const z2 = Math.round(ratio * z1); if (z2 < z1 || z2 > 80) continue; const e = Math.abs(z2 / z1 - ratio); if (!best || e < best.e - 1e-9) best = {z1, z2, e, ratio: z2 / z1}; }
        return best;
    }

    // Straight run from rest with full duty and traction control (same wheel model as the simulation).
    function straightRun(o, dist = TARGET.dist) {
        const p = hw(o), dt = 1e-4, cap = p.tauCap / p.Ms;
        let v = 0, x = 0, t = 0, w = 0, Ipk = 0, Ppk = 0, aPk = 0;
        while (x < dist && t < 3) {
            const wm = w * p.gear, u = Math.min(1, wm / p.wnl + cap), tm = motorTorque(p, u, wm), tw = p.perWheel * tm * p.gear * p.eta;
            let wn = (p.Jw * w + dt * (tw + PHYS.Cs * p.r * v)) / (p.Jw + dt * PHYS.Cs * p.r * p.r), F = PHYS.Cs * (wn * p.r - v);
            if (Math.abs(F) > p.Ftrac) { F = Math.sign(F) * p.Ftrac; wn = w + dt * (tw - F * p.r) / p.Jw; }
            const a = 2 * (F - p.crr * p.Nw * Math.tanh(v / 0.02)) / BOT.mass;
            v += a * dt; x += v * dt; t += dt; w = wn;
            Ipk = Math.max(Ipk, Math.abs(tm) / p.kt); Ppk = Math.max(Ppk, 2 * p.perWheel * tm * wm); aPk = Math.max(aPk, a);
        }
        return {t, v, reached: x >= dist, Ipk, Ppk, aPk, stop: v * v / (2 * p.aBrake), vnl: p.vnl};
    }
    function bestGear(o, dist = TARGET.dist) {
        let best = null;
        for (let g = 1; g <= 8.0001; g += 0.05) { const r = straightRun({...o, gear: +g.toFixed(2)}, dist); if (r.reached && (!best || r.t < best.t)) best = {gear: +g.toFixed(2), ...r}; }
        return best;
    }
    // stall torque per motor needed for the 200 ms target (with the best gear for each torque)
    function requiredMs(o, time = TARGET.time, dist = TARGET.dist) {
        let lo = 0.05, hi = 6;
        if (bestGear({...o, Ms: hi}, dist).t > time) return null;
        for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (bestGear({...o, Ms: mid}, dist).t <= time) hi = mid; else lo = mid; }
        return hi;
    }

    // ---------- LQR (discrete, double integrator with integral action) ----------
    // state x = [∫e, e], input = acceleration: A = [[1, h], [0, 1]], B = [h²/2, h]; Q = diag(ω⁴, ω²), R = 1
    function lqrGains(h, w0, R = 1) {
        const A = [[1, h], [0, 1]], B = [h * h / 2, h], Q = [[w0 ** 4, 0], [0, w0 ** 2]];
        let P = [[Q[0][0], 0], [0, Q[1][1]]], K = [0, 0], it = 0;
        for (; it < 50000; it++) {
            const BP = [B[0] * P[0][0] + B[1] * P[1][0], B[0] * P[0][1] + B[1] * P[1][1]];
            const s = R + BP[0] * B[0] + BP[1] * B[1];
            const BPA = [BP[0] * A[0][0] + BP[1] * A[1][0], BP[0] * A[0][1] + BP[1] * A[1][1]];
            const Kn = [BPA[0] / s, BPA[1] / s];
            const Acl = [[A[0][0] - B[0] * Kn[0], A[0][1] - B[0] * Kn[1]], [A[1][0] - B[1] * Kn[0], A[1][1] - B[1] * Kn[1]]];
            const PA = [[P[0][0] * Acl[0][0] + P[0][1] * Acl[1][0], P[0][0] * Acl[0][1] + P[0][1] * Acl[1][1]], [P[1][0] * Acl[0][0] + P[1][1] * Acl[1][0], P[1][0] * Acl[0][1] + P[1][1] * Acl[1][1]]];
            const Pn = [[Q[0][0] + A[0][0] * PA[0][0] + A[1][0] * PA[1][0], A[0][0] * PA[0][1] + A[1][0] * PA[1][1]], [A[0][1] * PA[0][0] + A[1][1] * PA[1][0], Q[1][1] + A[0][1] * PA[0][1] + A[1][1] * PA[1][1]]];
            const d = Math.abs(Kn[0] - K[0]) / (Math.abs(Kn[0]) + 1e-9) + Math.abs(Kn[1] - K[1]) / (Math.abs(Kn[1]) + 1e-9);
            P = Pn; K = Kn;
            if (it > 10 && d < 1e-10) break;
        }
        const Acl = [[1 - B[0] * K[0], h - B[0] * K[1]], [-B[1] * K[0], 1 - B[1] * K[1]]];
        const tr = Acl[0][0] + Acl[1][1], det = Acl[0][0] * Acl[1][1] - Acl[0][1] * Acl[1][0], disc = tr * tr / 4 - det;
        const poles = disc >= 0 ? [Math.abs(tr / 2 + Math.sqrt(disc)), Math.abs(tr / 2 - Math.sqrt(disc))] : [Math.sqrt(det), Math.sqrt(det)];
        return {K, iterations: it + 1, poles};
    }
    const LQR = lqrGains(PHYS.ctrl, LQR_W);

    // ---------- Geometry ----------
    function rand(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const gauss = rng => { const u = Math.max(rng(), 1e-12), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); };
    const toWorld = (b, x, y) => { const c = Math.cos(b.th), s = Math.sin(b.th); return {x: b.x + c * x - s * y, y: b.y + s * x + c * y}; };
    // ray (world) against a robot's square; distance or null
    function rayBox(ox, oy, dx, dy, b) {
        const c = Math.cos(b.th), s = Math.sin(b.th), rx = ox - b.x, ry = oy - b.y, h = BOT.size / 2;
        const o = [rx * c + ry * s, -rx * s + ry * c], d = [dx * c + dy * s, -dx * s + dy * c];
        let t0 = -Infinity, t1 = Infinity;
        for (let i = 0; i < 2; i++) {
            if (Math.abs(d[i]) < 1e-12) { if (o[i] < -h || o[i] > h) return null; continue; }
            let a = (-h - o[i]) / d[i], z = (h - o[i]) / d[i]; if (a > z) [a, z] = [z, a];
            t0 = Math.max(t0, a); t1 = Math.min(t1, z);
        }
        if (t1 < Math.max(t0, 0)) return null;
        return Math.max(t0, 0);
    }
    // separating-axis test of two squares → penetration, normal (A → B) and contact point (no allocations in the hot loop)
    const CA = new Float64Array(8), CB = new Float64Array(8);
    function cornersInto(b, o) {
        const h = BOT.size / 2, C = Math.cos(b.th) * h, S = Math.sin(b.th) * h;
        o[0] = b.x + C - S; o[1] = b.y + S + C; o[2] = b.x + C + S; o[3] = b.y + S - C;
        o[4] = b.x - C + S; o[5] = b.y - S - C; o[6] = b.x - C - S; o[7] = b.y - S + C;
    }
    function collide(A, B) {
        const dx = B.x - A.x, dy = B.y - A.y;
        if (dx * dx + dy * dy > BOT.size * BOT.size * 2.0001) return null;
        cornersInto(A, CA); cornersInto(B, CB);
        const ca = Math.cos(A.th), sa = Math.sin(A.th), cb = Math.cos(B.th), sb = Math.sin(B.th);
        const ax = [ca, -sa, cb, -sb], ay = [sa, ca, sb, cb];
        let pen = Infinity, nx = 0, ny = 0;
        for (let k = 0; k < 4; k++) {
            let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
            for (let i = 0; i < 8; i += 2) {
                const pa = CA[i] * ax[k] + CA[i + 1] * ay[k], pb = CB[i] * ax[k] + CB[i + 1] * ay[k];
                if (pa < a0) a0 = pa; if (pa > a1) a1 = pa; if (pb < b0) b0 = pb; if (pb > b1) b1 = pb;
            }
            const ov = Math.min(a1, b1) - Math.max(a0, b0);
            if (ov <= 0) return null;
            if (ov < pen) { pen = ov; nx = ax[k]; ny = ay[k]; }
        }
        if (dx * nx + dy * ny < 0) { nx = -nx; ny = -ny; }
        const h = BOT.size / 2 + 1e-4;
        let sx = 0, sy = 0, n = 0;
        for (let i = 0; i < 8; i += 2) {
            let ux = CB[i] - A.x, uy = CB[i + 1] - A.y;
            if (Math.abs(ux * ca + uy * sa) <= h && Math.abs(-ux * sa + uy * ca) <= h) { sx += CB[i]; sy += CB[i + 1]; n++; }
            ux = CA[i] - B.x; uy = CA[i + 1] - B.y;
            if (Math.abs(ux * cb + uy * sb) <= h && Math.abs(-ux * sb + uy * cb) <= h) { sx += CA[i]; sy += CA[i + 1]; n++; }
        }
        return {pen, nx, ny, px: n ? sx / n : (A.x + B.x) / 2, py: n ? sy / n : (A.y + B.y) / 2};
    }
    // free distance from the robot's edge along heading + ang to the inner edge of the white rim
    function edgeRoom(e, ang = 0) {
        const hx = Math.cos(e.th + ang), hy = Math.sin(e.th + ang), px = e.x + hx * BOT.size / 2, py = e.y + hy * BOT.size / 2, Rin = RING.R - RING.rim;
        const b = px * hx + py * hy, c = px * px + py * py - Rin * Rin, disc = b * b - c;
        return disc < 0 ? 0 : Math.max(0, -b + Math.sqrt(disc));
    }
    const edgeSpeed = (p, room, margin = 0.03) => Math.sqrt(2 * p.aBrake * Math.max(0, room - margin));
    const lem = (s, a = 0.48) => { const sn = Math.sin(s), cs = Math.cos(s), d = 1 + sn * sn; return {x: a * cs / d, y: a * sn * cs / d}; };

    function startPoses(kind, rng) {
        const th = {face: [0, Math.PI], side: [Math.PI / 2, -Math.PI / 2], back: [Math.PI, 0]}[kind] || [rng() * TAU - Math.PI, rng() * TAU - Math.PI];
        return [{x: -START_X, y: 0, th: th[0]}, {x: START_X, y: 0, th: th[1]}];
    }

    // ---------- Brain: tactics (1 kHz) ----------
    function createBrain(cfg, start, oppStart, delay, rng) {
        return {tactic: cfg.tactic, ctrl: cfg.ctrl || 'lqr', state: 'WAIT', since: 0, delay, rng,
            est: {...start}, oppStart, hist: [], spin: cfg.dir || 1, dir: cfg.dir || 1, flipAt: 0, ls: null,
            lastSeen: -1, lastSide: 0, pi: [0, 0], zv: 0, zw: 0, prevLine: [false, false, false, false], vEst: 0, vLat: 0, approach: 0,
            msgs: [], esc: null, brake: false, turnDir: 1, dodgeDir: 1, turnTarget: null, unl: null, face: null, fk: null,
            imu: {n: 0, sum: 0, bias: 0, done: false, logged: false, pitch: 0, roll: 0, tiltT: 0, lifted: false, hit: null, vEncPrev: 0}};
    }
    function go(br, st, t, why, extra) {
        if (br.state === st) return;
        const from = br.state; br.state = st; br.since = t;
        if (extra) Object.assign(br, extra);
        br.msgs.push({from, to: st, why});
    }
    const cm = d => `${Math.round(d * 100)} см`;
    // turn in place to a gyro heading: + = left; slows down near the target, done within IMU.turnTol
    function turnTo(e, target, W) {
        const err = wrap(target - e.th), done = Math.abs(err) < IMU.turnTol;
        return {v: 0, w: done ? 0 : Math.sign(err) * clamp(Math.abs(err) * IMU.turnKp, IMU.turnMin, W), done};
    }
    // IMU at 1 kHz: gyro bias in the 5 s wait, pitch/roll (complementary filter), lift, gravity-free acceleration, hits
    function imuStep(br, raw, h, t) {
        const u = br.imu;
        if (t < br.delay) {                                   // standing still: average the gyro (imu_calibrate)
            if (t < IMU.calT) { u.sum += raw.gz; u.n++; } else if (!u.done) { u.bias = u.n ? u.sum / u.n : 0; u.done = true; }
        }
        const gz = raw.gz - (u.done ? u.bias : 0);
        // a Mega Sumo accelerates at many g: take the wheels' own acceleration out before reading gravity, and trust
        // the accelerometer only when what is left is about 1 g; otherwise the gyro alone carries the tilt
        const aW = (raw.vEnc - u.vEncPrev) / h; u.vEncPrev = raw.vEnc;
        const gx = raw.ax - aW, norm = Math.hypot(gx, raw.ay, raw.az) / G0, k = Math.abs(norm - 1) < 0.05 ? 0.98 : 1;
        u.pitch = k * (u.pitch + raw.gp * h) + (1 - k) * Math.atan2(gx, raw.az);
        u.roll = k * (u.roll + raw.gr * h) + (1 - k) * Math.atan2(raw.ay, raw.az);
        const lim = IMU.tiltDeg / R2D, tilted = Math.abs(u.pitch) > lim || Math.abs(u.roll) > lim, level = Math.abs(u.pitch) < lim * 0.6 && Math.abs(u.roll) < lim * 0.6;
        u.tiltT = tilted ? u.tiltT + h : level ? 0 : u.tiltT;
        u.lifted = u.tiltT >= IMU.tiltT;
        const linF = raw.ax - G0 * Math.sin(u.pitch), linL = raw.ay - G0 * Math.sin(u.roll);
        // a hit = acceleration the wheels did not make; we are thrown away from the attacker
        const rf = linF - aW, rl = linL, g = Math.hypot(rf, rl) / G0;
        if (t >= br.delay && g > IMU.impactG && (!u.hit || t - u.hit.t > IMU.impactHold)) u.hit = {t, g, from: Math.atan2(-rl, -rf), brake: !!br.braking};
        return {gz, linF, linL};
    }
    function think(br, s, p, t) {
        const vmax = 0.96 * p.vnl, W = 22, ir = s.ir, L = s.line, e = br.est;
        const front = [ir.FL, ir.FC, ir.FR].filter(d => d != null), dF = front.length ? Math.min(...front) : null;
        br.hist.push(dF); if (br.hist.length > 11) br.hist.shift();
        const d0 = br.hist[0];
        br.approach = dF != null && d0 != null && br.hist.length > 5 ? (d0 - dF) / ((br.hist.length - 1) * PHYS.ctrl) - br.vEst : 0;
        if (t < br.delay) { go(br, 'WAIT', t, 'дүрэм: 5 секунд'); return {v: 0, w: 0}; }
        const tt = t - br.delay;
        if (br.tactic === 'test') { go(br, 'TEST', t, 'бүрэн хурдаар шулуун'); return {v: br.brake ? 0 : 2 * p.vnl, w: 0}; }
        // 1) white rim → back off and turn away
        const hitF = L[0] || L[1], hitR = L[2] || L[3];
        if ((hitF || hitR) && br.state !== 'ESCAPE') {
            const side = L[0] && !L[1] ? -1 : !L[0] && L[1] ? 1 : (br.rng() < 0.5 ? 1 : -1);
            go(br, 'ESCAPE', t, `шугам: ${LINE.filter((_, i) => L[i]).map(l => l.name).join(', ')}`, {esc: {front: hitF, turn: hitF ? side * (L[0] && L[1] ? 3.0 : 2.4) : 0, phase: 0, t0: t}});
        }
        if (br.state === 'ESCAPE') {
            const x = br.esc;
            if (x.phase === 0) {
                if (t - x.t0 < (x.front ? 0.07 : 0.06) && !(x.front ? hitR : hitF)) return {v: (x.front ? -0.5 : 0.6) * vmax, w: 0};
                if (x.front && x.turn) { x.phase = 1; x.t1 = t; x.th0 = e.th; } else go(br, 'SEARCH', t, 'ирмэгээс холдов');
            }
            if (br.state === 'ESCAPE') {
                if (Math.abs(wrap(e.th - x.th0)) < Math.abs(x.turn) * 0.9 && t - x.t1 < 0.3) return {v: 0, w: Math.sign(x.turn) * W};
                go(br, 'SEARCH', t, 'ирмэгээс холдов');
            }
        }
        // 1b) lifted by a blade (IMU tilt > 8° for 40 ms): get off it and turn away — the mini-sumo rule
        const u = br.imu;
        if (u.lifted && br.state !== 'UNLIFT' && br.state !== 'ESCAPE') {
            const sideways = Math.abs(u.roll) >= Math.abs(u.pitch), back = !sideways && u.pitch < 0;
            const turn = sideways ? -Math.sign(u.roll) * Math.PI / 2 : back ? Math.PI : (br.rng() < 0.5 ? 1 : -1) * Math.PI / 2;
            go(br, 'UNLIFT', t, `IMU: ${sideways ? (u.roll > 0 ? 'зүүн' : 'баруун') + ' тал' : back ? 'ар тал' : 'урд тал'} өргөгдөв ${(Math.max(Math.abs(u.pitch), Math.abs(u.roll)) * R2D).toFixed(0)}°`,
                {unl: {t0: t, dir: back ? 1 : -1, target: wrap(e.th + turn), phase: 0}});
        }
        if (br.state === 'UNLIFT') {
            const x = br.unl;
            if (x.phase === 0) { if (t - x.t0 < 0.06) return {v: x.dir * 0.6 * vmax, w: 0}; x.phase = 1; x.t1 = t; }
            const r = turnTo(e, x.target, W);
            if (!r.done && t - x.t1 < IMU.turnT) return r;
            go(br, 'SEARCH', t, 'өргөлтөөс гарав');
        }
        // 2) dodging: a quick arc to the side with more room, then turn back into the opponent's side
        if (br.state === 'DODGE') {
            if (t - br.since < 0.09) return {v: 0.5 * vmax, w: br.dodgeDir * W};
            go(br, 'TURN', t, 'хажуунаас нь орох', {turnDir: -br.dodgeDir, turnTarget: null});
        }
        // 3) opponent in front
        if (dF != null) {
            const evasive = br.tactic === 'matador' || br.tactic === 'eight';
            if (evasive && br.state !== 'ATTACK' && br.state !== 'TURN' && br.approach > 1.2 && dF < 0.35) {
                go(br, 'DODGE', t, `ойртож байна ${br.approach.toFixed(1)} м/с, ${cm(dF)}`, {dodgeDir: edgeRoom(e, Math.PI / 2) >= edgeRoom(e, -Math.PI / 2) ? 1 : -1});
                return {v: 0.5 * vmax, w: br.dodgeDir * W};
            }
            const steer = (ir.FL != null ? 1 : 0) - (ir.FR != null ? 1 : 0);
            if (br.tactic === 'matador' && br.state !== 'ATTACK') {
                if (br.state !== 'AIM') go(br, 'AIM', t, `урд ${cm(dF)} — хөдөлгөөнийг нь хүлээнэ`);
                if (t - br.since < 0.25) return {v: 0, w: steer * 6};
            }
            if (br.state !== 'ATTACK') go(br, 'ATTACK', t, `IR ${[['FL', ir.FL], ['FC', ir.FC], ['FR', ir.FR]].filter(x => x[1] != null).map(x => `${x[0]} ${cm(x[1])}`).join(' · ')}`);
            br.lastSeen = t; br.lastSide = steer;
            const centred = ir.FC != null;
            let v = centred ? vmax : 0.45 * vmax;
            const room = edgeRoom(e, 0);
            // the rim comes before the target → brake in time; when the blade touches (< 4 cm) push with everything —
            // odometry is unreliable while the wheels slip in a push, the line sensors guard the edge
            if (dF > 0.04 && dF > room - 0.05) v = Math.min(v, edgeSpeed(p, room));
            return {v, w: steer * (centred ? 4 : 14)};
        }
        if (br.state === 'ATTACK') {
            if (t - br.lastSeen < 0.06) return {v: Math.min(0.6 * vmax, edgeSpeed(p, edgeRoom(e, 0))), w: br.lastSide * 8};
            go(br, 'SEARCH', t, 'зорилт алдагдав');
        }
        if (br.state === 'AIM') go(br, 'SEARCH', t, 'зорилт алдагдав');
        // 4) hit from the side or the back with nothing in view (no IR there): turn by the gyro to face the attacker
        // our own hard braking (wheels slower than the body) reads like a push from behind: not a hit
        const ownBrake = u.hit && u.hit.brake && Math.abs(u.hit.from) > 2.5;
        if (u.hit && t - u.hit.t < 0.15 && Math.abs(u.hit.from) > IMU.faceMin && !ownBrake && ir.L == null && ir.R == null && br.state !== 'FACE') {
            go(br, 'FACE', t, `IMU: цохилт ${u.hit.g.toFixed(1)} g, ${Math.round(u.hit.from * R2D)}° талаас → эргэнэ`, {face: {target: wrap(e.th + u.hit.from)}});
            u.hit = null;
        }
        if (br.state === 'FACE') {
            const r = turnTo(e, br.face.target, W);
            if (!r.done && t - br.since < IMU.turnT) return r;
            go(br, 'SEARCH', t, 'эргэж дуусав — юу ч харагдсангүй');
        }
        // 5) side sensor → turn 90° towards it by the gyro (after a dodge: the old timed turn)
        if ((ir.L != null || ir.R != null) && br.state !== 'TURN') {
            const d = ir.L != null ? 1 : -1;
            go(br, 'TURN', t, `хажуу IR: ${ir.L != null ? 'зүүн ' + cm(ir.L) : 'баруун ' + cm(ir.R)} → gyro ${d > 0 ? '+' : '−'}90°`, {turnDir: d, turnTarget: wrap(e.th + d * Math.PI / 2)});
        }
        if (br.state === 'TURN') {
            if (br.turnTarget != null) {
                const r = turnTo(e, br.turnTarget, W);
                if (!r.done && t - br.since < IMU.turnT) return r;
            } else if (t - br.since < 0.22) return {v: 0, w: br.turnDir * W};
            go(br, 'SEARCH', t, 'юу ч харагдсангүй');
        }
        if (br.state !== 'SEARCH') go(br, 'SEARCH', t, TACTICS[br.tactic].label);
        return search(br, p, tt, vmax);
    }
    function search(br, p, tt, vmax) {
        const e = br.est;
        const toward = (x, y, v, k = 8) => { const err = wrap(Math.atan2(y - e.y, x - e.x) - e.th); return {v: v * Math.max(0, Math.cos(err)), w: clamp(k * err, -22, 22)}; };
        const lim = c => { c.v = Math.min(c.v, edgeSpeed(p, edgeRoom(e, 0))); return c; };
        const spin = w => { if (tt - br.flipAt > 0.8) { br.spin = -br.spin; br.flipAt = tt; } return {v: 0, w: br.spin * w}; };
        switch (br.tactic) {
            case 'charge':
                return tt < 0.35 ? lim(toward(br.oppStart.x, br.oppStart.y, vmax)) : spin(14);
            case 'edge': {
                const rc = 0.5, a = Math.atan2(e.y, e.x) + br.dir * 0.45, rr = Math.hypot(e.x, e.y);
                return lim(toward(rc * Math.cos(a), rc * Math.sin(a), rr < rc - 0.12 ? 2.5 : 3.0));
            }
            case 'eight': {
                if (br.ls == null) { let bd = Infinity; for (let i = 0; i < 128; i++) { const s = i / 128 * TAU, q = lem(s), d = Math.hypot(q.x - e.x, q.y - e.y); if (d < bd) { bd = d; br.ls = s; } } }
                for (let i = 0; i < 40 && Math.hypot(lem(br.ls).x - e.x, lem(br.ls).y - e.y) < 0.15; i++) br.ls += 0.02 * br.dir;
                const q = lem(br.ls);
                return lim(toward(q.x, q.y, 3.2));
            }
            case 'flank': {                                   // the opening arc ends at 64° by the gyro, not after a fixed time
                if (!br.fk) br.fk = {th0: e.th, arcEnd: null};
                if (br.fk.arcEnd == null) { if (Math.abs(wrap(e.th - br.fk.th0)) < IMU.flankArc && tt < 0.3) return {v: 2.5, w: br.dir * 7}; br.fk.arcEnd = tt; }
                const s2 = tt - br.fk.arcEnd;
                if (s2 < 0.14) return lim({v: 3, w: 0});
                if (s2 < 0.74) return lim(toward(br.oppStart.x, br.oppStart.y, 2.5));
                return spin(12);
            }
            default:
                return spin(6);
        }
    }
    // inner loop: PID on wheel speed, or LQR on body speed / yaw rate → force → torque → duty
    function drive(br, p, ref, enc, gyro, h) {
        const u = [0, 0];
        if (br.ctrl === 'pid') {
            const vw = [ref.v - ref.w * p.b, ref.v + ref.w * p.b];
            for (let k = 0; k < 2; k++) {
                const e = vw[k] - enc[k] * p.r;
                br.pi[k] = clamp(br.pi[k] + e * h, -PID.iMax, PID.iMax);
                u[k] = vw[k] / p.vnl + PID.kp * e + PID.ki * br.pi[k];
            }
        } else {
            const K = LQR.K, vm = p.r * (enc[0] + enc[1]) / 2, ev = vm - ref.v, ew = gyro - ref.w;
            br.zv = clamp(br.zv + ev * h, -0.05, 0.05); br.zw = clamp(br.zw + ew * h, -0.5, 0.5);
            const a = -(K[0] * br.zv + K[1] * ev), al = -(K[0] * br.zw + K[1] * ew);
            const mEff = BOT.mass + 2 * p.Jw / (p.r * p.r), iEff = p.I + 2 * p.Jw * p.b * p.b / (p.r * p.r);
            const F = mEff * a + 2 * p.crr * p.Nw * Math.tanh(vm / 0.02), M = iEff * al;
            let FL = F / 2 - M / (2 * p.b), FR = F / 2 + M / (2 * p.b);
            const Fc = 0.92 * p.Ftrac, mx = Math.max(Math.abs(FL), Math.abs(FR));
            if (mx > Fc) { FL *= Fc / mx; FR *= Fc / mx; }
            [FL, FR].forEach((f, k) => { u[k] = f * p.r / (p.perWheel * p.gear * p.eta) / p.Ms + enc[k] * p.gear / p.wnl; });
        }
        const cap = p.tauCap / p.Ms;
        return u.map((x, k) => { const bemf = enc[k] * p.gear / p.wnl; return clamp(clamp(x, bemf - cap, bemf + cap), -1, 1); });
    }

    // ---------- Match ----------
    const NAMES = {A: 'Цэнхэр', B: 'Улаан'};
    function createBot(id, pose, cfg, oppStart, delay, rng) {
        return {id, name: NAMES[id], x: pose.x, y: pose.y, th: pose.th, vx: 0, vy: 0, w: 0, wh: [0, 0], u: [0, 0], tm: [0, 0], slip: [0, 0],
            cfx: 0, cfy: 0, cmz: 0, vfPrev: 0, vlPrev: 0, lift: 0, gBias: 0, tp: 0, tr: 0, tpT: 0, trT: 0, tpPrev: 0, trPrev: 0, blade: rng(), out: false, lineNow: [false, false, false, false], lineLatch: [false, false, false, false], irQ: [], ir: {}, ref: {v: 0, w: 0},
            trail: [], brain: createBrain(cfg, pose, oppStart, delay, rng)};
    }
    function createMatch(o = {}) {
        const p = hw(o.hw), seed = o.seed == null ? 1 : o.seed, rng = rand(seed), delay = o.delay == null ? 5 : o.delay;
        const m = {p, rng, seed, t: 0, step: 0, delay, limit: o.limit || 6, over: false, winner: null, result: '', log: [], tele: [], contact: false, contactPeak: 0,
            start: o.start || 'face', test: !!o.test, reach: null, endAt: null, bots: []};
        if (m.test) {
            const pose = {x: -RING.R + BOT.size / 2, y: 0, th: 0};
            m.bots.push(createBot('A', pose, {tactic: 'test', ctrl: (o.A && o.A.ctrl) || 'lqr'}, {x: 0, y: 0}, delay, rng));
        } else {
            const poses = startPoses(m.start, rng), dir = () => (rng() < 0.5 ? 1 : -1);
            m.bots.push(createBot('A', poses[0], {...(o.A || {tactic: 'charge'}), dir: dir()}, poses[1], delay, rng));
            if (!o.solo) m.bots.push(createBot('B', poses[1], {...(o.B || {tactic: 'charge'}), dir: dir()}, poses[0], delay, rng));
        }
        if (m.test && m.bots[0]) m.bots[0].lineNow = lineState(m.bots[0]);
        if (delay >= IMU.calT) for (const b of m.bots) b.gBias = (rng() * 2 - 1) * IMU.bias;   // each gyro has its own offset
        return m;
    }
    const RIN2 = (RING.R - RING.rim) ** 2;
    function lineState(b, out = [false, false, false, false]) {
        const c = Math.cos(b.th), s = Math.sin(b.th);
        for (let i = 0; i < 4; i++) { const l = LINE[i], x = b.x + c * l.x - s * l.y, y = b.y + s * l.x + c * l.y; out[i] = x * x + y * y >= RIN2; }
        return out;
    }
    function mlog(m, text, tone = 'note') { m.log.push({t: m.t, text, tone}); }

    function controlTick(m) {
        const p = m.p, h = PHYS.ctrl, lat = Math.round(SENS.latency / h);
        for (const b of m.bots) {
            if (b.out) { b.u = [0, 0]; continue; }
            const opp = m.bots.find(o => o !== b && !o.out);
            const raw = IR.map(sn => {
                if (!opp) return null;
                const o = toWorld(b, sn.x, sn.y), a = b.th + sn.a, d = rayBox(o.x, o.y, Math.cos(a), Math.sin(a), opp);
                return d != null && d <= SENS.range ? Math.max(0, d + gauss(m.rng) * SENS.noise) : null;
            });
            b.irQ.push(raw); while (b.irQ.length > lat + 1) b.irQ.shift();
            const v = b.irQ[0];
            b.ir = {FL: v[0], FC: v[1], FR: v[2], L: v[3], R: v[4]};
            const line = b.lineLatch.slice(); b.lineLatch = b.lineNow.slice();
            const br = b.brain, enc = b.wh.slice(), e = br.est;
            // speed: encoders fused with the accelerometer (body frame, ω×v removed). In contact (any IR < 4 cm) the wheels
            // slip and the robot can be shoved sideways, so only the accelerometer is integrated; otherwise the encoder
            // speed pulls it back within 20 ms and the sideways speed decays to 0 (wheels do not slide sideways).
            const cs = Math.cos(b.th), sn = Math.sin(b.th), vf = b.vx * cs + b.vy * sn, vl = -b.vx * sn + b.vy * cs;
            // ICM-42688: gyro (with its offset), tilt rates, accelerometer = motion + gravity of the tilt (ω×v removed)
            const imuRaw = {gz: b.w + b.gBias + gauss(m.rng) * 0.002, gp: (b.tp - b.tpPrev) / h, gr: (b.tr - b.trPrev) / h,
                ax: (vf - b.vfPrev) / h + G0 * Math.sin(b.tp) + gauss(m.rng) * 0.05, ay: (vl - b.vlPrev) / h + G0 * Math.sin(b.tr) + gauss(m.rng) * 0.05,
                az: G0 * Math.cos(b.tp) * Math.cos(b.tr), vEnc: p.r * (enc[0] + enc[1]) / 2};
            b.vfPrev = vf; b.vlPrev = vl; b.tpPrev = b.tp; b.trPrev = b.tr;
            br.braking = b.ref.v < br.vEst - 0.5;              // the last command was slowing us down hard
            const im = imuStep(br, imuRaw, h, m.t), gyro = im.gz, ax = im.linF, ay = im.linL;
            if (br.imu.done && !br.imu.logged) { br.imu.logged = true; mlog(m, `🧭 ${b.name}: IMU тохируулга — gyro bias ${(br.imu.bias * R2D).toFixed(2)} °/с хэмжиж хасав (бодит ${(b.gBias * R2D).toFixed(2)} °/с)`, 'note'); }
            const vEnc = imuRaw.vEnc, touching = IR.some(sn2 => b.ir[sn2.id] != null && b.ir[sn2.id] < 0.04), vp = br.vEst + ax * h;
            br.vEst = touching ? vp : vp + h / 0.02 * (vEnc - vp);
            br.vLat = touching ? br.vLat + ay * h : br.vLat * (1 - h / 0.02);
            e.th += gyro * h; e.x += (br.vEst * Math.cos(e.th) - br.vLat * Math.sin(e.th)) * h; e.y += (br.vEst * Math.sin(e.th) + br.vLat * Math.cos(e.th)) * h;
            for (let i = 0; i < 4; i++) if (line[i] && !br.prevLine[i] && br.tactic !== 'test') {   // the corner is on the inner edge of the rim
                const q = toWorld(e, LINE[i].x, LINE[i].y), r = Math.hypot(q.x, q.y), k = (RING.R - RING.rim - r) / r;
                if (r > 0.3) { e.x += q.x * k; e.y += q.y * k; }
            }
            br.prevLine = line;
            const prev = br.state;
            b.ref = think(br, {ir: b.ir, line}, p, m.t);
            // the 5 s wait: motors off (the firmware starts its control loop only after it), so the gyro sees a still robot
            if (br.state === 'WAIT') { b.u = [0, 0]; br.zv = br.zw = 0; br.pi = [0, 0]; } else b.u = drive(br, p, b.ref, enc, gyro, h);
            for (const msg of br.msgs) mlog(m, `${b.name}: ${STATE_MN[msg.to] || msg.to}${msg.why ? ' — ' + msg.why : ''}`, msg.to === 'ATTACK' ? 'path' : msg.to === 'ESCAPE' || msg.to === 'UNLIFT' ? 'verify' : msg.to === 'DODGE' || msg.to === 'TURN' || msg.to === 'FACE' ? 'turn' : 'move');
            br.msgs = [];
            if (prev === 'WAIT' && br.state !== 'WAIT') mlog(m, `▶ ${b.name} хөдөлж эхлэв (${TACTICS[br.tactic] ? TACTICS[br.tactic].label : 'тест'} · ${br.ctrl.toUpperCase()})`, 'head');
        }
    }
    function physics(m, dt) {
        const p = m.p, live = m.bots.filter(b => !b.out);
        for (const b of live) { b.cfx = 0; b.cfy = 0; b.cmz = 0; b.lift = 0; b.tpT = 0; b.trT = 0; }
        if (live.length === 2) {
            const [A, B] = live, c = collide(A, B);
            if (c) {
                const vel = (b, px, py) => ({x: b.vx - b.w * (py - b.y), y: b.vy + b.w * (px - b.x)});
                const va = vel(A, c.px, c.py), vb = vel(B, c.px, c.py), rx = vb.x - va.x, ry = vb.y - va.y;
                const vn = rx * c.nx + ry * c.ny, tx = -c.ny, ty = c.nx, vt = rx * tx + ry * ty;
                const Fn = Math.max(0, PHYS.k * c.pen - PHYS.c * vn), Ft = clamp(-PHYS.ct * vt, -PHYS.muBody * Fn, PHYS.muBody * Fn);
                const fx = Fn * c.nx + Ft * tx, fy = Fn * c.ny + Ft * ty;
                B.cfx += fx; B.cfy += fy; B.cmz += (c.px - B.x) * fy - (c.py - B.y) * fx;
                A.cfx -= fx; A.cfy -= fy; A.cmz -= (c.px - A.x) * fy - (c.py - A.y) * fx;
                if (!m.contact) { m.contact = true; m.contactPeak = 0; mlog(m, `💥 Мөргөлдөв · харьцангуй хурд ${Math.abs(vn).toFixed(2)} м/с`, 'goal'); }
                m.contactPeak = Math.max(m.contactPeak, Fn);
                // which faces touch: a front blade under a side / back face lifts that robot
                const aFront = c.nx * Math.cos(A.th) + c.ny * Math.sin(A.th) > 0.707, bFront = -(c.nx * Math.cos(B.th) + c.ny * Math.sin(B.th)) > 0.707;
                const lifted = aFront && !bFront ? B : bFront && !aFront ? A : aFront && bFront ? (A.blade < B.blade ? B : A) : null;
                if (lifted) {
                    lifted.lift = aFront && bFront ? LIFT.front : LIFT.side;
                    // the lifted face tilts the robot: front/back → pitch, a side → roll (what its IMU will feel)
                    const dx = lifted === A ? c.nx : -c.nx, dy = lifted === A ? c.ny : -c.ny, cl = Math.cos(lifted.th), sl = Math.sin(lifted.th);
                    const lx = dx * cl + dy * sl, ly = -dx * sl + dy * cl, tilt = lifted.lift * IMU.liftTilt / R2D;
                    if (Math.abs(lx) >= Math.abs(ly)) lifted.tpT = Math.sign(lx) * tilt; else lifted.trT = Math.sign(ly) * tilt;
                    const by = lifted === A ? B : A;
                    if (m.liftBy !== by.id + lifted.lift) { m.liftBy = by.id + lifted.lift; mlog(m, `⛏ ${by.name}-ийн ир ${lifted.name}-ийн ${aFront && bFront ? 'ирний доогуур (ир нь намхан)' : 'хажуу/ар талын доогуур'} орлоо → ${lifted.name}-ийн зүтгэх хүч −${Math.round(lifted.lift * 100)}%`, 'turn'); }
                }
            } else if (m.contact) { m.contact = false; m.liftBy = null; mlog(m, `↔ Салав · түлхэлтийн оргил ${Math.round(m.contactPeak)} Н`, 'note'); }
        }
        for (const b of live) {
            const c = Math.cos(b.th), s = Math.sin(b.th), vf = b.vx * c + b.vy * s, vl = -b.vx * s + b.vy * c;
            let Fx = 0, Fy = 0, Mz = 0;
            for (let k = 0; k < 2; k++) {
                const yk = k === 0 ? p.b : -p.b, vlong = vf - b.w * yk;
                const wm = b.wh[k] * p.gear, tm = motorTorque(p, b.u[k], wm), tw = p.perWheel * tm * p.gear * p.eta;
                let wn = (p.Jw * b.wh[k] + dt * (tw + PHYS.Cs * p.r * vlong)) / (p.Jw + dt * PHYS.Cs * p.r * p.r);
                let F = PHYS.Cs * (wn * p.r - vlong), Fl = -PHYS.Clat * vl;
                const mag = Math.hypot(F, Fl);
                const Fmax = p.Ftrac * (1 - b.lift);
                if (mag > Fmax) { const q = Fmax / mag; F *= q; Fl *= q; wn = b.wh[k] + dt * (tw - F * p.r) / p.Jw; }
                F -= p.crr * p.Nw * Math.tanh(vlong / 0.02);
                b.wh[k] = wn; b.tm[k] = tm; b.slip[k] = wn * p.r - vlong;
                Fx += F; Fy += Fl; Mz += -yk * F;
            }
            const fx = Fx * c - Fy * s + b.cfx, fy = Fx * s + Fy * c + b.cfy;
            b.vx += dt * fx / BOT.mass; b.vy += dt * fy / BOT.mass; b.w += dt * (Mz + b.cmz) / p.I;
            b.x += dt * b.vx; b.y += dt * b.vy; b.th += dt * b.w; if (b.th > Math.PI) b.th -= TAU; else if (b.th < -Math.PI) b.th += TAU;
            const kt = Math.min(1, dt / 0.03); b.tp += (b.tpT - b.tp) * kt; b.tr += (b.trT - b.tr) * kt;   // tilt follows within ~30 ms
            lineState(b, b.lineNow);
            for (let i = 0; i < 4; i++) b.lineLatch[i] = b.lineLatch[i] || b.lineNow[i];
        }
    }
    function stepMatch(m) {
        if (m.over) return;
        if (m.step % Math.round(PHYS.ctrl / PHYS.dt) === 0) controlTick(m);
        physics(m, PHYS.dt);
        m.step++; m.t = m.step * PHYS.dt;
        if (m.step % 20 === 0) {
            for (const b of m.bots) if (!b.out) { b.trail.push({x: b.x, y: b.y}); if (b.trail.length > 1500) b.trail.shift(); }
            m.tele.push({t: m.t, v: m.bots.map(b => Math.hypot(b.vx, b.vy)), I: m.bots.map(b => (Math.abs(b.tm[0]) + Math.abs(b.tm[1])) / 2 / m.p.kt)});
            if (m.tele.length > 6000) m.tele.shift();
        }
        if (m.step % 250 === 0 && m.t > m.delay) {
            const s = m.bots.filter(b => !b.out).map(b => `${b.id} v ${Math.hypot(b.vx, b.vy).toFixed(2)} ω ${b.w.toFixed(1)} I ${Math.round((Math.abs(b.tm[0]) + Math.abs(b.tm[1])) / 2 / m.p.kt)} А u ${Math.round(b.u[0] * 100)}/${Math.round(b.u[1] * 100)}%`).join(' · ');
            if (s) mlog(m, `⏱ ${s}`, 'note');
        }
        if (m.test) {
            const b = m.bots[0];
            if (!m.reach && b.x + BOT.size / 2 >= RING.R) {
                m.reach = {t: m.t - m.delay, v: Math.hypot(b.vx, b.vy)}; b.brain.brake = true;
                const st = m.reach.v * m.reach.v / (2 * m.p.aBrake);
                mlog(m, `🏁 1.3 м (ирмэгээс ирмэг) ${(m.reach.t * 1000).toFixed(1)} мс · хурд ${m.reach.v.toFixed(2)} м/с ${m.reach.t <= TARGET.time ? '✓ ≤ 200 мс' : '✗ > 200 мс'} · зогсох зам ${st.toFixed(2)} м`, m.reach.t <= TARGET.time ? 'path' : 'verify');
            }
        }
        for (const b of m.bots) {
            if (!b.out && Math.hypot(b.x, b.y) > RING.R) {
                b.out = true; b.brain.state = 'OUT';
                const other = m.bots.find(o => o !== b && !o.out);
                if (m.test) { m.result = `Тест: ${m.reach ? (m.reach.t * 1000).toFixed(1) + ' мс' : '—'} · тоормосолсон ч талбайгаас гарав (зогсох зам хүрэлцээгүй)`; mlog(m, m.result, 'verify'); }
                else if (!m.winner) {
                    m.winner = other ? other.id : null;
                    m.result = other ? `🏆 ${other.name} ялав — ${b.name} талбайгаас гарав · ${(m.t - m.delay).toFixed(3)} с` : `${b.name} талбайгаас гарав`;
                    mlog(m, m.result, 'goal');
                }
                if (m.endAt == null) m.endAt = m.t + 0.25;
            }
        }
        if (m.test && m.reach && m.endAt == null && Math.hypot(m.bots[0].vx, m.bots[0].vy) < 0.02) { m.result = `Тест: ${(m.reach.t * 1000).toFixed(1)} мс · талбай дээр зогсов`; mlog(m, m.result, 'path'); m.endAt = m.t; }
        if (m.endAt == null && m.t > m.delay + m.limit) { m.result = m.test ? 'Тест: хугацаа дуусав' : `Тэнцээ — ${m.limit} с-д хэн ч гарсангүй`; mlog(m, m.result, 'head'); m.endAt = m.t; }
        if (m.endAt != null && m.t >= m.endAt) m.over = true;
    }
    function runMatch(o) { const m = createMatch(o); while (!m.over) stepMatch(m); return m; }

    // all tactic pairs × start poses (headless); calls back in chunks so the page stays responsive
    function tournament(o, each, done) {
        const keys = Object.keys(TACTICS), starts = ['face', 'side', 'back', 'random'], jobs = [];
        for (const a of keys) for (const b of keys) for (const st of starts) jobs.push({a, b, st});
        const res = {}; keys.forEach(a => { res[a] = {}; keys.forEach(b => { res[a][b] = {win: 0, loss: 0, draw: 0, time: 0}; }); });
        let i = 0, cancelled = false;
        const run = () => {
            if (cancelled) return;
            const t0 = Date.now();
            while (i < jobs.length && Date.now() - t0 < 30) {
                const j = jobs[i++], m = runMatch({...o, A: {tactic: j.a, ctrl: o.ctrl}, B: {tactic: j.b, ctrl: o.ctrl}, start: j.st, seed: 1000 + i, delay: 0, limit: 5});
                const r = res[j.a][j.b];
                if (m.winner === 'A') { r.win++; r.time += m.t; } else if (m.winner === 'B') r.loss++; else r.draw++;
            }
            if (each) each(i, jobs.length);
            if (i < jobs.length) setTimeout(run, 0); else done(res, starts.length);
        };
        if (typeof setTimeout === 'function') setTimeout(run, 0);
        return {cancel() { cancelled = true; }, jobs: jobs.length, runSync() { while (i < jobs.length) { const t = i; run(); if (i === t) break; } return res; }};
    }

    // ---------- Pseudo-code ----------
    const BLOCKS = {loop: '1 кГц үндсэн давталт (TIM6)', tactic: 'Тактикийн төлөвийн машин', edge: 'Ирмэгийн хурдны хязгаар', pid: 'PID — дугуйн хурд', lqr: 'LQR — хурд ба эргэлтийн момент/чадлын удирдлага'};
    const CODE = {
        loop: ['every 1 мс (TIM6):', '  ir[5]   ← IR зай (2 мс хоцролттой)', '  line[4] ← ADC watchdog-ийн түгжээ (цагаан хүрээ)', '  enc, imu ← энкодер, ICM-42688 (gyro − bias, accel)', '  pitch, roll ← complementary;  hit ← accel − дугуйн хурдатгал', '  v ← accel + энкодер (хүрэлцэх үед зөвхөн accel);  θ ← gyro', '  pose ← odometry;  шугам → радиусыг засна', '  (v*, ω*) ← tactic(state, ir, line, pose, imu)', '  (u_L, u_R) ← PID эсвэл LQR(v*, ω*)', '  PWM ← u;  log ← [t, state, v, ω, I, ir, line]'],
        tactic: ['if t < 5 с: WAIT;  0.5 с — gyro bias        // дүрэм', 'if line[урд]: ESCAPE ← 70 мс ухрах, 135° эргэх', 'if line[хойд]: ESCAPE ← 60 мс урагш', 'if IMU өргөгдсөн (> 8°, 40 мс): UNLIFT ← гарах, gyro 90° эргэх', 'if урд IR харвал:', '  if (8/∞ | Матадор) ойртолт > 1.2 м/с, d < 35 см: DODGE', '  Матадор: AIM 250 мс → ATTACK', '  ATTACK: v ← v_max, ω ← (FL − FR)·k', 'if цохилт > 3 g хажуу/араас (IR-гүй): FACE ← gyro-оор тийш', 'if хажуу IR харвал: TURN gyro ±90° (±4°)', 'SEARCH Шууд: эсрэг эхлэл рүү 350 мс → эргэж хайна', 'SEARCH Ирмэг: r = 0.5 м тойрог, v = 3 м/с', 'SEARCH 8/∞: лемнискат a = 0.48 м, pure pursuit', 'SEARCH Хажуугаас: gyro 64° нум → 0.3 м → эсрэг тал', 'SEARCH Матадор: байрандаа эргэлдэнэ'],
        edge: ['room ← урд ирмэгээс дотор хүрээ хүртэл (odometry)', 'a_br ← 0.75·μ·(m + соронз)·g / m', 'v_safe ← √(2·a_br·(room − 3 см))', 'if хүрч байна (< 4 см) эсвэл зорилт < room: v ← v_max', 'else v ← min(v, v_safe)      // түлхэх үед odometry гулсдаг'],
        pid: ['v_L,R* ← v* ∓ ω*·b', 'e ← v* − r·ω_enc', '∫e ← clamp(∫e + e·dt)', 'u ← v*/v₀ + Kp·e + Ki·∫e', 'u ← clamp(u, ω_m/ω₀ ± τ_max/M_s)   // гулсалт, гүйдэл'],
        lqr: ['x_v = [∫e_v, e_v],  x_ω = [∫e_ω, e_ω]', 'a ← −K·x_v;  α ← −K·x_ω            // K: Риккати', 'F ← (m + 2J_w/r²)·a + F_өнхрөх', 'M ← (I + 2J_w·b²/r²)·α', 'F_L,R ← F/2 ∓ M/(2b);  |F| ≤ 0.92·μ·N/2', 'τ ← F·r / (n·G·η);   |τ| ≤ k_t·I_max', 'u ← τ/M_s + ω_m/ω₀       // EMF нөхөлт → момент']
    };
    const STATE_LINES = {WAIT: {tactic: [1]}, ESCAPE: {tactic: [2, 3]}, UNLIFT: {tactic: [4]}, DODGE: {tactic: [5, 6]}, AIM: {tactic: [5, 7]}, ATTACK: {tactic: [5, 8], edge: [1, 2, 3, 4, 5]}, FACE: {tactic: [9]}, TURN: {tactic: [10]}, TEST: {}, OUT: {}};
    const SEARCH_LINE = {charge: 11, edge: 12, eight: 13, flank: 14, matador: 15};

    // ---------- STM32 firmware ----------
    function firmware(o = {}) {
        const p = hw(o), f = (v, d = 4) => (+v).toFixed(d) + 'f', tz = teeth(p.gear);
        const head = `/* sumo.h — Mega Sumo robot (20 × 20 cm, 3 kg), STM32G474RE @ 170 MHz.
 * Values come from the Robot Lab settings: gear ${p.gear.toFixed(2)}:1 (${tz ? tz.z1 + ':' + tz.z2 + ' шүд' : '—'}), ${p.perWheel} motor(s) per wheel,
 * M_s ${p.Ms} N·m, I_max ${p.Ilim} A, magnet ${p.magnet} kg, μ ${p.mu}. */
#ifndef SUMO_H
#define SUMO_H
#include "stm32g4xx_hal.h"
#include <stdint.h>
#include <stdbool.h>
#include <math.h>

/* ---- field and robot ---- */
#define RING_R            0.75f      /* dohyo radius, m (Ø1.5 m)                */
#define RING_RIM          0.05f      /* white rim, m                            */
#define BOT_SIZE          0.20f
#define BOT_MASS          3.0f
#define BOT_INERTIA       ${f(p.I, 5)}   /* kg·m²                               */
#define WHEEL_R           0.020f     /* Ø4 cm × 4 cm rubber                     */
#define TRACK_HALF        0.080f
#define MAGNET_KG         ${f(p.magnet, 1)}
#define MU                ${f(p.mu, 2)}
#define G0                9.81f
#define N_WHEEL           ((BOT_MASS + MAGNET_KG) * G0 * 0.5f)   /* ${p.Nw.toFixed(0)} N */
#define F_TRACTION        (0.92f * MU * N_WHEEL)                 /* per wheel, N */
#define A_BRAKE           (0.75f * MU * (BOT_MASS + MAGNET_KG) * G0 / BOT_MASS)

/* ---- drive: Maxon DC 12 000 rpm ---- */
#define MOTOR_WNL         (12000.0f * 0.10471976f)               /* rad/s */
#define MOTOR_MS          ${f(p.Ms, 3)}  /* stall torque, N·m                 */
#define MOTOR_IS          ${f(p.Is, 1)}  /* stall current, A                  */
#define MOTOR_KT          (MOTOR_MS / MOTOR_IS)
#define MOTOR_IMAX        ${f(p.Ilim, 1)}  /* driver current limit, A         */
#define MOTORS_PER_WHEEL  ${p.perWheel}
#define GEAR              ${f(p.gear, 3)}
#define GEAR_ETA          0.90f
#define V_NOLOAD          (MOTOR_WNL / GEAR * WHEEL_R)           /* ${p.vnl.toFixed(2)} m/s */
#define J_WHEEL           ${p.Jw.toExponential(3)}f              /* wheel + rotor·G², kg·m² */

/* ---- control ---- */
#define CTRL_DT           0.001f
#define PID_KP            ${f(PID.kp, 3)}
#define PID_KI            ${f(PID.ki, 3)}
#define PID_IMAX          ${f(PID.iMax, 3)}
/* LQR, x = [∫e, e] → acceleration, ω = 2π·10 Hz, Riccati ${LQR.iterations} steps, |poles| ${LQR.poles.map(v => v.toFixed(4)).join(', ')} */
#define LQR_K0            ${f(LQR.K[0], 2)}
#define LQR_K1            ${f(LQR.K[1], 3)}

/* ---- sensors ---- */
#define IR_N              5          /* FL, FC, FR, L, R — 2 ms response, pulse width 1 µs = 1 mm */
#define IR_RANGE          0.80f
#define IR_LATENCY_MS     2
#define LINE_N            4          /* corners FL, FR, RL, RR — QRE1113 */
#define LINE_WHITE_ADC    1400       /* ADC below this = white rim */

/* ---- IMU (ICM-42688), used like the mini-sumo firmware ---- */
#define IMU_CAL_MS        500        /* gyro bias + board level, robot still in the 5 s wait */
#define IMU_TILT_DEG      8.0f       /* lifted by a blade: tilt beyond this ... */
#define IMU_TILT_MS       40         /* ... for this long */
#define IMU_IMPACT_G      3.0f       /* hit = acceleration the wheels did not make */
#define IMU_FACE_MIN_DEG  35.0f      /* only hits from the side or the back (the front has IR) */
#define TURN_TOL_RAD      0.0698f    /* gyro turns: done within 4° */
#define TURN_KP           9.0f       /* rad/s of turn rate per rad of error */
#define TURN_MIN_W        4.0f
#define TURN_TIMEOUT      0.3f       /* s */
#define FLANK_ARC_RAD     1.12f      /* flank tactic: opening arc of 64° */

typedef enum { ST_WAIT, ST_SEARCH, ST_ATTACK, ST_AIM, ST_TURN, ST_DODGE, ST_ESCAPE, ST_UNLIFT, ST_FACE } state_t;
typedef enum { TAC_CHARGE, TAC_EDGE, TAC_EIGHT, TAC_FLANK, TAC_MATADOR } tactic_t;
typedef enum { CTRL_PID, CTRL_LQR } ctrl_t;
typedef struct { float x, y, th, v; } pose_t;
typedef struct { float ir[IR_N]; uint8_t ir_ok; uint8_t line; } sense_t;   /* ir_ok bit i: sensor i sees the opponent */
typedef struct { float v, w; } ref_t;
typedef struct {                       /* IMU output each tick */
    float gz;                          /* yaw rate, rad/s (bias removed)              */
    float ax, ay;                      /* forward / sideways acceleration, m/s², gravity and ω×v removed */
    float pitch, roll;                 /* rad, nose up / left side up = +             */
    bool  lifted;                      /* tilt > IMU_TILT_DEG for IMU_TILT_MS          */
    bool  hit, hit_brake;              /* a hit (and whether we were braking hard)    */
    float hit_from, hit_g;             /* attacker direction (rad, 0 = front, + = left), strength (g) */
    uint32_t hit_ms;
} imu_t;

extern TIM_HandleTypeDef htim1, htim2, htim3, htim6, htim15, htim16, htim17, htim4;
extern ADC_HandleTypeDef hadc1, hadc2;
extern SPI_HandleTypeDef hspi1;
extern UART_HandleTypeDef huart1;
extern volatile uint32_t g_ms;

void motor_init(void);  void motor_wheel_speed(float *wl, float *wr);
void motor_set(float ul, float ur, float wl, float wr);  void motor_coast_all(void);  float motor_current(int wheel);
void sensors_init(void);  void sensors_read(sense_t *s);
void imu_init(void);  void imu_calibrate(void);  void imu_update(float wl, float wr, bool braking, imu_t *m);
void odo_reset(const pose_t *p);  void odo_update(float wl, float wr, float gz, float ax, float ay, bool touching, uint8_t line);  const pose_t *odo_pose(void);
float odo_vlat(void);
void pid_step(const ref_t *r, float wl, float wr, float *ul, float *ur);
void lqr_step(const ref_t *r, float wl, float wr, float gz, float *ul, float *ur);
void tactic_init(tactic_t t, const pose_t *start, const pose_t *opp_start);
ref_t tactic_step(const sense_t *s, const pose_t *p, imu_t *m, float t);  state_t tactic_state(void);
void log_init(void);  void log_push(uint32_t ms, state_t st, const ref_t *r, float wl, float wr, float gz, const sense_t *s, float ul, float ur);  void log_flush(void);
#endif`;
        return [
            {file: 'sumo.h', about: 'Тохиргоо: талбай, робот, мотор, араа, соронз, PID/LQR-ийн коэффициент (одоогийн тохиргооноос үүсгэсэн), төрлүүд.', code: head},
            {file: 'main.c', about: 'Эхлүүлэлт, DIP-ээр тактик/удирдлага сонгох, start module, 5 секундын дүрэм, 1 кГц удирдлагын тасалдал.', code: String.raw`/* main.c — Mega Sumo, STM32G474RE @ 170 MHz.
 * CubeMX init (clock, TIM1 PWM 20 kHz, TIM2/TIM3 encoders, TIM4/15/16/17 input capture for IR, ADC1 + DMA for the
 * line sensors, SPI1 gyro, USART1 log) is generated and omitted. */
#include "sumo.h"

volatile uint32_t g_ms;
static volatile bool g_run;
static ctrl_t g_ctrl = CTRL_LQR;

static uint8_t read_dip(void) { return (uint8_t)(GPIOC->IDR & 0xFF); }        /* 8-way DIP on PC0..PC7 */
static bool start_module_on(void) { return HAL_GPIO_ReadPin(GPIOB, GPIO_PIN_12) == GPIO_PIN_SET; }

/* start lines are 20 cm apart: our centre is 0.2 m behind the middle, facing set by the DIP */
static pose_t start_pose(uint8_t code) {
    static const float th[4] = { 0.0f, 1.5707963f, 3.1415927f, -1.5707963f };
    pose_t p = { -0.2f, 0.0f, th[code & 3], 0.0f };
    return p;
}

int main(void) {
    HAL_Init(); SystemClock_Config();
    MX_GPIO_Init(); MX_DMA_Init(); MX_TIM1_Init(); MX_TIM2_Init(); MX_TIM3_Init(); MX_TIM4_Init(); MX_TIM6_Init();
    MX_TIM15_Init(); MX_TIM16_Init(); MX_TIM17_Init(); MX_ADC1_Init(); MX_ADC2_Init(); MX_SPI1_Init(); MX_USART1_UART_Init();
    motor_init(); sensors_init(); imu_init(); log_init();

    uint8_t dip = read_dip();
    g_ctrl = (dip & 0x08) ? CTRL_LQR : CTRL_PID;
    pose_t me = start_pose(dip >> 4), opp = { 0.2f, 0.0f, 0.0f, 0.0f };
    odo_reset(&me);
    tactic_init((tactic_t)(dip & 0x07), &me, &opp);

    while (!start_module_on()) { }                          /* referee's start signal */
    uint32_t t0 = HAL_GetTick();
    imu_calibrate();                                        /* first 0.5 s of the 5 s rule: still robot → gyro bias, level */
    while (HAL_GetTick() - t0 < 5000U) { }                  /* rule: 5 s before moving (motors off) */
    g_run = true;
    HAL_TIM_Base_Start_IT(&htim6);                          /* 1 kHz control loop */

    for (;;) {
        log_flush();                                        /* ring buffer → UART DMA, 2 Mbaud */
        if (!start_module_on()) { g_run = false; motor_coast_all(); }   /* stop signal / kill switch */
    }
}

/* TIM6 update: 1 kHz */
void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *h) {
    if (h != &htim6 || !g_run) return;
    g_ms++;
    sense_t s;  sensors_read(&s);                           /* IR (2 ms response) + latched line flags */
    float wl, wr;  motor_wheel_speed(&wl, &wr);             /* wheel rad/s from the encoders */
    static imu_t imu;  static ref_t last;
    imu_update(wl, wr, last.v < odo_pose()->v - 0.5f, &imu); /* gyro, tilt, lift, gravity-free accel, hits */
    bool touching = false;                                   /* in contact: any IR closer than 4 cm */
    for (int i = 0; i < IR_N; i++) if ((s.ir_ok & (1U << i)) && s.ir[i] < 0.04f) touching = true;
    odo_update(wl, wr, imu.gz, imu.ax, imu.ay, touching, s.line);
    ref_t r = tactic_step(&s, odo_pose(), &imu, 5.0f + g_ms * CTRL_DT);
    last = r;
    float ul, ur;
    if (g_ctrl == CTRL_LQR) lqr_step(&r, wl, wr, imu.gz, &ul, &ur);
    else                    pid_step(&r, wl, wr, &ul, &ur);
    motor_set(ul, ur, wl, wr);
    log_push(g_ms, tactic_state(), &r, wl, wr, imu.gz, &s, ul, ur);
}`},
            {file: 'motor.c', about: 'Maxon мотор × 2–4, DRV8701 + MOSFET гүүр (PH/EN, 20 кГц PWM), энкодер 1024 CPT ×4, гүйдлийн хэмжилт, момент → duty, гулсалт ба гүйдлийн хязгаар.', code: String.raw`/* motor.c — 2 wheels × MOTORS_PER_WHEEL Maxon DC motors, DRV8701 gate drivers + MOSFET H-bridges.
 * PH/EN mode: EN = PWM 20 kHz on TIM1 CH1..CH4, PH = direction GPIO. Motors of one wheel get the same duty.
 * Encoders: Maxon ENX 16 EASY 1024 CPT on TIM2 (left) and TIM3 (right), x4 = 4096 counts per motor turn.
 * Current: DRV8701 shunt amplifier → ADC2 injected channels, triggered in the middle of the PWM period. */
#include "sumo.h"

#define PWM_TOP   8499U                        /* 170 MHz / 8500 = 20 kHz */
#define ENC_CPR   4096.0f
#define I_SCALE   0.0244f                      /* A per ADC count (2 mΩ shunt, gain 20) */

static int32_t enc_last[2];
static float   wheel_w[2];
static uint16_t i_offset[2] = { 2048, 2048 };

void motor_init(void) {
    HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_1); HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_2);
    HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_3); HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_4);
    HAL_TIM_Encoder_Start(&htim2, TIM_CHANNEL_ALL); HAL_TIM_Encoder_Start(&htim3, TIM_CHANNEL_ALL);
    HAL_ADCEx_InjectedStart(&hadc2);
    motor_coast_all();
}

/* wheel speed (rad/s) from the counts of the last 1 ms, lightly filtered */
void motor_wheel_speed(float *wl, float *wr) {
    int32_t c[2] = { (int32_t)__HAL_TIM_GET_COUNTER(&htim2), (int32_t)(int16_t)__HAL_TIM_GET_COUNTER(&htim3) };
    for (int k = 0; k < 2; k++) {
        int16_t d = (int16_t)(c[k] - enc_last[k]);
        enc_last[k] = c[k];
        float wm = d * (6.2831853f / ENC_CPR) / CTRL_DT;    /* motor shaft */
        wheel_w[k] = 0.7f * wheel_w[k] + 0.3f * (wm / GEAR);
    }
    *wl = wheel_w[0];
    *wr = -wheel_w[1];                                       /* right side is mirrored */
}

float motor_current(int wheel) {
    uint32_t raw = HAL_ADCEx_InjectedGetValue(&hadc2, wheel ? ADC_INJECTED_RANK_2 : ADC_INJECTED_RANK_1);
    return ((int32_t)raw - i_offset[wheel]) * I_SCALE;
}

/* u = τ/M_s + ω_m/ω_0: the back-EMF term is fed forward, so u − ω_m/ω_0 is the torque (current) we ask for.
 * It is capped by the driver current limit and by the traction limit μ·N (no wheel spin). */
static float limit_duty(float u, float w_wheel) {
    float bemf   = w_wheel * GEAR / MOTOR_WNL;
    float cap_tr = F_TRACTION * WHEEL_R / (MOTORS_PER_WHEEL * GEAR * GEAR_ETA) / MOTOR_MS;
    float cap_i  = MOTOR_KT * MOTOR_IMAX / MOTOR_MS;
    float cap    = cap_tr < cap_i ? cap_tr : cap_i;
    if (u > bemf + cap) u = bemf + cap;
    if (u < bemf - cap) u = bemf - cap;
    if (u >  1.0f) u =  1.0f;
    if (u < -1.0f) u = -1.0f;
    return u;
}

static void set_wheel(int k, float u) {
    uint32_t ccr = (uint32_t)(fabsf(u) * PWM_TOP);
    HAL_GPIO_WritePin(GPIOA, k ? GPIO_PIN_12 : GPIO_PIN_11, u >= 0.0f ? GPIO_PIN_SET : GPIO_PIN_RESET);   /* PH */
    __HAL_TIM_SET_COMPARE(&htim1, k ? TIM_CHANNEL_3 : TIM_CHANNEL_1, ccr);   /* motor 1 of the wheel */
    __HAL_TIM_SET_COMPARE(&htim1, k ? TIM_CHANNEL_4 : TIM_CHANNEL_2, ccr);   /* motor 2 (same shaft) */
}

void motor_set(float ul, float ur, float wl, float wr) {
    set_wheel(0,  limit_duty(ul, wl));
    set_wheel(1, -limit_duty(ur, wr));
}

void motor_coast_all(void) {
    for (uint32_t ch = TIM_CHANNEL_1; ch <= TIM_CHANNEL_4; ch += 4U) __HAL_TIM_SET_COMPARE(&htim1, ch, 0);
}`},
            {file: 'sensors.c', about: 'IR зай мэдрэгч × 5 (урд 3, хажуу 2; 2 мс хариу, импульсийн өргөн → зай), шугам мэдрэгч × 4 (булан бүрт; ADC DMA + analog watchdog тасалдал).', code: String.raw`/* sensors.c — 5 IR distance sensors (front-left, front-centre, front-right, left, right): 2 ms response,
 * pulse-width output (1 µs = 1 mm, no pulse = nothing in range) read with timer input capture.
 * 4 QRE1113 reflectance sensors under the corners on ADC1 (circular DMA, 4 channels at 1 MS/s). The analog
 * watchdog fires as soon as one of them drops below LINE_WHITE_ADC (white rim) — latched until the loop reads it. */
#include "sumo.h"

static volatile uint16_t ir_us[IR_N];
static volatile uint32_t ir_ms[IR_N];
static volatile uint16_t ir_rise[IR_N];
static volatile uint16_t line_adc[LINE_N];
static volatile uint8_t  line_latch;

static TIM_HandleTypeDef *const IR_TIM[IR_N] = { &htim15, &htim15, &htim16, &htim17, &htim4 };
static const uint32_t IR_CH[IR_N] = { TIM_CHANNEL_1, TIM_CHANNEL_2, TIM_CHANNEL_1, TIM_CHANNEL_1, TIM_CHANNEL_1 };

void sensors_init(void) {
    for (int i = 0; i < IR_N; i++) HAL_TIM_IC_Start_IT(IR_TIM[i], IR_CH[i]);   /* both edges, 1 MHz timer clock */
    ADC_AnalogWDGConfTypeDef wd = { 0 };
    wd.WatchdogNumber = ADC_ANALOGWATCHDOG_1;
    wd.WatchdogMode   = ADC_ANALOGWATCHDOG_ALL_REG;
    wd.LowThreshold   = LINE_WHITE_ADC;
    wd.HighThreshold  = 4095;
    wd.ITMode         = ENABLE;
    HAL_ADC_AnalogWDGConfig(&hadc1, &wd);
    HAL_ADC_Start_DMA(&hadc1, (uint32_t *)line_adc, LINE_N);
}

static int ir_index(TIM_HandleTypeDef *h, uint32_t active) {
    for (int i = 0; i < IR_N; i++)
        if (IR_TIM[i] == h && ((IR_CH[i] == TIM_CHANNEL_1 && active == HAL_TIM_ACTIVE_CHANNEL_1) ||
                               (IR_CH[i] == TIM_CHANNEL_2 && active == HAL_TIM_ACTIVE_CHANNEL_2))) return i;
    return -1;
}

void HAL_TIM_IC_CaptureCallback(TIM_HandleTypeDef *h) {
    int i = ir_index(h, h->Channel);
    if (i < 0) return;
    uint16_t now = (uint16_t)HAL_TIM_ReadCapturedValue(h, IR_CH[i]);
    if (HAL_GPIO_ReadPin(GPIOB, (uint16_t)(1U << i)) == GPIO_PIN_SET) { ir_rise[i] = now; return; }   /* rising edge */
    ir_us[i] = (uint16_t)(now - ir_rise[i]);                                                           /* width in µs */
    ir_ms[i] = g_ms;
}

/* white under a corner: latch it at once (< 5 µs after the conversion) */
void HAL_ADC_LevelOutOfWindowCallback(ADC_HandleTypeDef *h) {
    if (h != &hadc1) return;
    for (int i = 0; i < LINE_N; i++) if (line_adc[i] < LINE_WHITE_ADC) line_latch |= (uint8_t)(1U << i);
}

void sensors_read(sense_t *s) {
    s->ir_ok = 0;
    for (int i = 0; i < IR_N; i++) {
        float d = ir_us[i] * 0.001f;
        bool fresh = (g_ms - ir_ms[i]) <= IR_LATENCY_MS + 1U;
        s->ir[i] = d;
        if (fresh && ir_us[i] > 0U && d <= IR_RANGE) s->ir_ok |= (uint8_t)(1U << i);
    }
    uint8_t now = 0;
    for (int i = 0; i < LINE_N; i++) if (line_adc[i] < LINE_WHITE_ADC) now |= (uint8_t)(1U << i);
    __disable_irq();
    s->line = (uint8_t)(line_latch | now);
    line_latch = 0;
    __enable_irq();
}`},
            {file: 'imu.c', about: 'IMU (ICM-42688): 5 с хүлээлтэд gyro bias ба тэгш байрлал, pitch/roll (complementary), шаантаганд өргөгдсөн эсэх, таталцалгүй хурдатгал, цохилт ба түүний чиглэл.', code: String.raw`/* imu.c — ICM-42688 on SPI1 (8 kHz ODR, ±2000 dps, ±16 g), used like the mini-sumo firmware.
 * Body frame: X forward, Y left, Z up.
 * imu_calibrate(): the robot stands still in the 5 s wait → gyro bias (all axes) and the level of the board.
 * imu_update() every 1 ms:
 *   - pitch / roll by a complementary filter. A Mega Sumo accelerates at many g, so the wheels' own acceleration
 *     (encoder speed change) is taken out first and the accelerometer is trusted only while the rest is about 1 g;
 *   - lifted = tilt > IMU_TILT_DEG for IMU_TILT_MS (an opponent's blade under a side or the back);
 *   - acceleration without gravity and ω×v for the odometry;
 *   - a hit = acceleration the wheels did not make (> IMU_IMPACT_G); we are thrown away from the attacker,
 *     so it came from the opposite direction. Our own hard braking is marked so the tactics can ignore it. */
#include "sumo.h"

#define REG_DEVICE_CONFIG  0x11
#define REG_ACCEL_X1       0x1F      /* ACCEL X, Y, Z then GYRO X, Y, Z: 12 bytes in a row */
#define REG_PWR_MGMT0      0x4E
#define REG_GYRO_CONFIG0   0x4F
#define REG_ACCEL_CONFIG0  0x50
#define ACC_LSB            2048.0f   /* ±16 g   */
#define GYRO_LSB           16.4f     /* ±2000 dps */
#define D2R                0.017453293f

static float gbias[3], abias[3], pitch, roll, v_enc_prev;
static uint16_t tilt_ms;

static void icm_write(uint8_t reg, uint8_t v) {
    uint8_t tx[2] = { reg, v };
    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);
    HAL_SPI_Transmit(&hspi1, tx, 2, 1);
    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
}

/* a: m/s², g: rad/s, raw (no bias removed) */
static void icm_read(float a[3], float g[3]) {
    uint8_t tx[13] = { (uint8_t)(REG_ACCEL_X1 | 0x80U) }, rx[13];
    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);
    HAL_SPI_TransmitReceive(&hspi1, tx, rx, 13, 1);
    HAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);
    for (int i = 0; i < 3; i++) {
        a[i] = (int16_t)((rx[1 + 2 * i] << 8) | rx[2 + 2 * i]) / ACC_LSB * G0;
        g[i] = (int16_t)((rx[7 + 2 * i] << 8) | rx[8 + 2 * i]) / GYRO_LSB * D2R;
    }
}

void imu_init(void) {
    icm_write(REG_DEVICE_CONFIG, 0x01);        /* soft reset */
    HAL_Delay(2);
    icm_write(REG_GYRO_CONFIG0, 0x03);         /* ±2000 dps, 8 kHz */
    icm_write(REG_ACCEL_CONFIG0, 0x03);        /* ±16 g, 8 kHz */
    icm_write(REG_PWR_MGMT0, 0x0F);            /* gyro + accel in low-noise mode */
    HAL_Delay(50);                             /* gyro start-up */
}

void imu_calibrate(void) {
    float sa[3] = { 0 }, sg[3] = { 0 }, a[3], g[3];
    for (int n = 0; n < IMU_CAL_MS; n++) {
        icm_read(a, g);
        for (int i = 0; i < 3; i++) { sa[i] += a[i]; sg[i] += g[i]; }
        HAL_Delay(1);
    }
    for (int i = 0; i < 3; i++) { gbias[i] = sg[i] / IMU_CAL_MS; abias[i] = sa[i] / IMU_CAL_MS; }
    abias[2] -= G0;                            /* level on the dohyo: X, Y read 0, Z reads 1 g */
    pitch = roll = 0;  tilt_ms = 0;  v_enc_prev = 0;
}

void imu_update(float wl, float wr, bool braking, imu_t *m) {
    float a[3], g[3];
    icm_read(a, g);
    for (int i = 0; i < 3; i++) { a[i] -= abias[i]; g[i] -= gbias[i]; }
    const pose_t *P = odo_pose();
    float ax = a[0] + g[2] * odo_vlat(), ay = a[1] - g[2] * P->v;     /* ω×v removed */
    float v_enc = WHEEL_R * 0.5f * (wl + wr), a_wheel = (v_enc - v_enc_prev) / CTRL_DT;
    v_enc_prev = v_enc;

    /* tilt: gyro integrated, corrected by gravity only while the rest of the acceleration is about 1 g */
    float gx = ax - a_wheel, norm = sqrtf(gx * gx + ay * ay + a[2] * a[2]) / G0;
    float k = fabsf(norm - 1.0f) < 0.05f ? 0.98f : 1.0f;
    pitch = k * (pitch - g[1] * CTRL_DT) + (1.0f - k) * atan2f(gx, a[2]);   /* nose up = negative turn about Y */
    roll  = k * (roll  + g[0] * CTRL_DT) + (1.0f - k) * atan2f(ay, a[2]);
    float lim = IMU_TILT_DEG * D2R;
    bool tilted = fabsf(pitch) > lim || fabsf(roll) > lim, level = fabsf(pitch) < 0.6f * lim && fabsf(roll) < 0.6f * lim;
    if (tilted) { if (tilt_ms < 60000U) tilt_ms++; } else if (level) tilt_ms = 0;

    m->gz = g[2];  m->pitch = pitch;  m->roll = roll;
    m->lifted = tilt_ms >= IMU_TILT_MS;
    m->ax = ax - G0 * sinf(pitch);             /* gravity of the tilt removed */
    m->ay = ay - G0 * sinf(roll);

    /* a hit: what the wheels did not make */
    float rf = m->ax - a_wheel, rl = m->ay, hit = sqrtf(rf * rf + rl * rl) / G0;
    if (hit > IMU_IMPACT_G && (!m->hit || g_ms - m->hit_ms > 120U)) {
        m->hit = true;  m->hit_g = hit;  m->hit_from = atan2f(-rl, -rf);  m->hit_brake = braking;  m->hit_ms = g_ms;
    }
}`},
            {file: 'odometry.c', about: 'Байрлал: энкодероос хурд, ICM-42688 gyro-оос чиглэл; булангийн шугам мэдрэгч цагаан хүрээг мэдэрмэгц радиусыг засна.', code: String.raw`/* odometry.c — pose from the wheel encoders + IMU acceleration (speed, gravity removed in imu.c) and gyro (heading).
 * Speed: v ← v + a_x·dt pulled to the encoder speed with τ = 20 ms. In contact (pushing / being pushed) the wheels slip
 * and the robot can be shoved sideways, so only the accelerometer is integrated (forward and sideways).
 * Wheel slip makes the encoder distance wrong, so every time a corner sensor first sees the white rim the
 * estimate is pulled so that this corner lies on the inner edge of the rim (r = RING_R − RING_RIM). */
#include "sumo.h"

static pose_t P;
static uint8_t prev_line;
static const float LINE_XY[LINE_N][2] = { {0.085f, 0.085f}, {0.085f, -0.085f}, {-0.085f, 0.085f}, {-0.085f, -0.085f} };

static float v_lat;                                       /* sideways speed (only while being shoved) */
float odo_vlat(void) { return v_lat; }

void odo_reset(const pose_t *s) { P = *s; prev_line = 0; }
const pose_t *odo_pose(void) { return &P; }

void odo_update(float wl, float wr, float gz, float ax, float ay, bool touching, uint8_t line) {
    float v_enc = WHEEL_R * 0.5f * (wl + wr), vp = P.v + ax * CTRL_DT;
    P.v   = touching ? vp : vp + CTRL_DT / 0.02f * (v_enc - vp);
    v_lat = touching ? v_lat + ay * CTRL_DT : v_lat * (1.0f - CTRL_DT / 0.02f);
    P.th += gz * CTRL_DT;
    P.x  += (P.v * cosf(P.th) - v_lat * sinf(P.th)) * CTRL_DT;
    P.y  += (P.v * sinf(P.th) + v_lat * cosf(P.th)) * CTRL_DT;
    uint8_t rise = (uint8_t)(line & ~prev_line);
    prev_line = line;
    for (int i = 0; i < LINE_N; i++) {
        if (!(rise & (1U << i))) continue;
        float c = cosf(P.th), s = sinf(P.th);
        float qx = P.x + c * LINE_XY[i][0] - s * LINE_XY[i][1];
        float qy = P.y + s * LINE_XY[i][0] + c * LINE_XY[i][1];
        float r = sqrtf(qx * qx + qy * qy);
        if (r < 0.3f) continue;
        float k = (RING_R - RING_RIM - r) / r;
        P.x += qx * k;  P.y += qy * k;
    }
}`},
            {file: 'control.c', about: 'Дотоод давталт: PID (дугуйн хурд) ба LQR (биеийн хурд v, эргэлт ω, интегралтай) → хүч → момент → duty; LQR-ийн K-г Риккатигаар олох функц.', code: String.raw`/* control.c — inner loop at 1 kHz.
 * PID: one speed loop per wheel, feed-forward v*/v0, output = duty.
 * LQR: body speed v and yaw rate w, each a double integrator with integral action, x = [∫e, e], input =
 * acceleration. Gains from the discrete Riccati equation (lqr_design, same as the simulation). The acceleration is
 * turned into wheel forces (with the reflected rotor inertia), forces into motor torque and torque into duty with
 * the back-EMF feed-forward — i.e. torque (current) control with traction and current limits in motor.c. */
#include "sumo.h"

static float pi_i[2], zv, zw;
static float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }

void pid_step(const ref_t *r, float wl, float wr, float *ul, float *ur) {
    float ref[2] = { r->v - r->w * TRACK_HALF, r->v + r->w * TRACK_HALF }, meas[2] = { wl, wr }, u[2];
    for (int k = 0; k < 2; k++) {
        float e = ref[k] - meas[k] * WHEEL_R;
        pi_i[k] = clampf(pi_i[k] + e * CTRL_DT, -PID_IMAX, PID_IMAX);
        u[k] = ref[k] / V_NOLOAD + PID_KP * e + PID_KI * pi_i[k];
    }
    *ul = u[0]; *ur = u[1];
}

void lqr_step(const ref_t *r, float wl, float wr, float gz, float *ul, float *ur) {
    float v  = WHEEL_R * 0.5f * (wl + wr);
    float ev = v - r->v, ew = gz - r->w;
    zv = clampf(zv + ev * CTRL_DT, -0.05f, 0.05f);
    zw = clampf(zw + ew * CTRL_DT, -0.5f, 0.5f);
    float a  = -(LQR_K0 * zv + LQR_K1 * ev);
    float al = -(LQR_K0 * zw + LQR_K1 * ew);
    float m_eff = BOT_MASS + 2.0f * J_WHEEL / (WHEEL_R * WHEEL_R);
    float i_eff = BOT_INERTIA + 2.0f * J_WHEEL * TRACK_HALF * TRACK_HALF / (WHEEL_R * WHEEL_R);
    float F = m_eff * a + 2.0f * 0.015f * N_WHEEL * tanhf(v / 0.02f);   /* + rolling resistance */
    float M = i_eff * al;
    float fl = 0.5f * F - M / (2.0f * TRACK_HALF), fr = 0.5f * F + M / (2.0f * TRACK_HALF);
    float mx = fmaxf(fabsf(fl), fabsf(fr));
    if (mx > F_TRACTION) { fl *= F_TRACTION / mx; fr *= F_TRACTION / mx; }   /* keep the curve, drop the speed */
    float k = WHEEL_R / (MOTORS_PER_WHEEL * GEAR * GEAR_ETA) / MOTOR_MS;
    *ul = fl * k + wl * GEAR / MOTOR_WNL;
    *ur = fr * k + wr * GEAR / MOTOR_WNL;
}

/* Discrete LQR for A = [[1, h], [0, 1]], B = [h²/2, h], Q = diag(w0⁴, w0²), R = 1 (run once, gains → sumo.h). */
void lqr_design(float h, float w0, float K[2]) {
    float P[2][2] = { { powf(w0, 4), 0 }, { 0, w0 * w0 } }, B[2] = { 0.5f * h * h, h };
    for (int it = 0; it < 50000; it++) {
        float bp0 = B[0] * P[0][0] + B[1] * P[1][0], bp1 = B[0] * P[0][1] + B[1] * P[1][1];
        float s = 1.0f + bp0 * B[0] + bp1 * B[1];
        float k0 = bp0 / s, k1 = (bp0 * h + bp1) / s;
        float a00 = 1 - B[0] * k0, a01 = h - B[0] * k1, a10 = -B[1] * k0, a11 = 1 - B[1] * k1;
        float p00 = P[0][0] * a00 + P[0][1] * a10, p01 = P[0][0] * a01 + P[0][1] * a11;
        float p10 = P[1][0] * a00 + P[1][1] * a10, p11 = P[1][0] * a01 + P[1][1] * a11;
        float n00 = powf(w0, 4) + p00, n01 = p01, n10 = h * p00 + p10, n11 = w0 * w0 + h * p01 + p11;
        float d = fabsf(k0 - K[0]) + fabsf(k1 - K[1]);
        P[0][0] = n00; P[0][1] = n01; P[1][0] = n10; P[1][1] = n11; K[0] = k0; K[1] = k1;
        if (it > 10 && d < 1e-6f * (fabsf(k0) + fabsf(k1))) break;
    }
}`},
            {file: 'tactics.c', about: 'Тактикийн төлөвийн машин: хүлээх, хайх (шууд / ирмэг / 8∞ / хажуугаас / матадор), дайрах, онилох, эргэх, зайлах, ирмэгээс зугтах; ирмэгийн хурдны хязгаар.', code: String.raw`/* tactics.c — the same state machine as the Robot Lab simulation. Output: speed v* (m/s) and yaw rate w* (rad/s). */
#include "sumo.h"

static tactic_t tac;  static state_t st = ST_WAIT;
static float since, last_seen, esc_t0, esc_th0, esc_turn, flip_at, lem_s = -1.0f, hist[11];
static float unl_t1, unl_target, face_target, turn_target, flank_th0, flank_end = -1.0f;
static int last_side, turn_dir = 1, dodge_dir = 1, spin = 1, dir = 1, esc_front, nhist, unl_dir, unl_phase;
static bool turn_gyro, flank_go;
static pose_t opp0;

#define V_MAX   (0.96f * V_NOLOAD)
#define W_MAX   22.0f
#define SEES(s, i) ((s)->ir_ok & (1U << (i)))

static float wrapf(float a) { while (a > 3.1415927f) a -= 6.2831853f; while (a < -3.1415927f) a += 6.2831853f; return a; }
static void enter(state_t n, float t) { if (st != n) { st = n; since = t; } }

/* free distance from the robot's edge along heading + ang to the inner edge of the rim */
static float edge_room(const pose_t *p, float ang) {
    float hx = cosf(p->th + ang), hy = sinf(p->th + ang), px = p->x + hx * BOT_SIZE * 0.5f, py = p->y + hy * BOT_SIZE * 0.5f;
    float rin = RING_R - RING_RIM, b = px * hx + py * hy, c = px * px + py * py - rin * rin, d = b * b - c;
    return d < 0 ? 0 : fmaxf(0, -b + sqrtf(d));
}
static float edge_speed(float room) { return sqrtf(2.0f * A_BRAKE * fmaxf(0, room - 0.03f)); }
static ref_t toward(const pose_t *p, float x, float y, float v) {
    float e = wrapf(atan2f(y - p->y, x - p->x) - p->th);
    ref_t r = { v * fmaxf(0, cosf(e)), fmaxf(-W_MAX, fminf(W_MAX, 8.0f * e)) };
    r.v = fminf(r.v, edge_speed(edge_room(p, 0)));
    return r;
}

/* turn in place to a gyro heading (+ = left): slows down near the target; true when within TURN_TOL_RAD */
static bool turn_to(const pose_t *p, float target, ref_t *r) {
    float e = wrapf(target - p->th);
    r->v = 0;
    if (fabsf(e) < TURN_TOL_RAD) { r->w = 0; return true; }
    float w = fminf(W_MAX, fmaxf(TURN_MIN_W, fabsf(e) * TURN_KP));
    r->w = e > 0 ? w : -w;
    return false;
}

void tactic_init(tactic_t t, const pose_t *me, const pose_t *opp) { tac = t; opp0 = *opp; (void)me; st = ST_WAIT; }
state_t tactic_state(void) { return st; }

ref_t tactic_step(const sense_t *s, const pose_t *p, imu_t *m, float t) {
    const float tt = t - 5.0f;
    ref_t r = { 0, 0 };
    float dF = 9.0f;
    for (int i = 0; i < 3; i++) if (SEES(s, i) && s->ir[i] < dF) dF = s->ir[i];
    bool front = dF < 9.0f;
    /* approach speed of the opponent from 10 ms of front readings */
    float approach = 0;
    if (front) { if (nhist >= 10 && hist[0] < 9.0f) approach = (hist[0] - dF) / 0.010f - p->v; }
    for (int i = 0; i < 10; i++) hist[i] = hist[i + 1];
    hist[10] = dF; if (nhist < 11) nhist++;

    if (tt < 0) { enter(ST_WAIT, t); return r; }
    bool hit_f = s->line & 0x03, hit_r = s->line & 0x0C;
    if ((hit_f || hit_r) && st != ST_ESCAPE) {
        int side = (s->line & 1) && !(s->line & 2) ? -1 : !(s->line & 1) && (s->line & 2) ? 1 : 1;
        enter(ST_ESCAPE, t); esc_t0 = t; esc_front = hit_f; esc_th0 = 1e9f;
        esc_turn = hit_f ? side * (((s->line & 3) == 3) ? 3.0f : 2.4f) : 0;
    }
    if (st == ST_ESCAPE) {
        if (esc_th0 > 1e8f) {
            if (t - esc_t0 < (esc_front ? 0.07f : 0.06f) && !(esc_front ? hit_r : hit_f)) { r.v = (esc_front ? -0.5f : 0.6f) * V_MAX; return r; }
            if (esc_front && esc_turn != 0) { esc_th0 = p->th; esc_t0 = t; } else enter(ST_SEARCH, t);
        }
        if (st == ST_ESCAPE) {
            if (fabsf(wrapf(p->th - esc_th0)) < fabsf(esc_turn) * 0.9f && t - esc_t0 < 0.3f) { r.w = (esc_turn > 0 ? 1 : -1) * W_MAX; return r; }
            enter(ST_SEARCH, t);
        }
    }
    /* lifted by a blade (IMU tilt): get off it, then turn away by the gyro — the mini-sumo rule */
    if (m->lifted && st != ST_UNLIFT && st != ST_ESCAPE) {
        bool sideways = fabsf(m->roll) >= fabsf(m->pitch), back = !sideways && m->pitch < 0;
        float turn = sideways ? (m->roll > 0 ? -1.5707963f : 1.5707963f) : back ? 3.1415927f : 1.5707963f * dir;
        enter(ST_UNLIFT, t); unl_dir = back ? 1 : -1; unl_phase = 0; unl_target = wrapf(p->th + turn);
    }
    if (st == ST_UNLIFT) {
        if (unl_phase == 0) { if (t - since < 0.06f) { r.v = unl_dir * 0.6f * V_MAX; return r; } unl_phase = 1; unl_t1 = t; }
        if (!turn_to(p, unl_target, &r) && t - unl_t1 < TURN_TIMEOUT) return r;
        r.w = 0; enter(ST_SEARCH, t);
    }
    if (st == ST_DODGE) {
        if (t - since < 0.09f) { r.v = 0.5f * V_MAX; r.w = dodge_dir * W_MAX; return r; }
        enter(ST_TURN, t); turn_dir = -dodge_dir; turn_gyro = false;
    }
    if (front) {
        bool evasive = tac == TAC_MATADOR || tac == TAC_EIGHT;
        if (evasive && st != ST_ATTACK && st != ST_TURN && approach > 1.2f && dF < 0.35f) {
            dodge_dir = edge_room(p, 1.5707963f) >= edge_room(p, -1.5707963f) ? 1 : -1;
            enter(ST_DODGE, t); r.v = 0.5f * V_MAX; r.w = dodge_dir * W_MAX; return r;
        }
        int steer = (SEES(s, 0) ? 1 : 0) - (SEES(s, 2) ? 1 : 0);
        if (tac == TAC_MATADOR && st != ST_ATTACK) {
            if (st != ST_AIM) enter(ST_AIM, t);
            if (t - since < 0.25f) { r.w = steer * 6.0f; return r; }
        }
        enter(ST_ATTACK, t); last_seen = t; last_side = steer;
        bool centred = SEES(s, 1);
        float room = edge_room(p, 0);
        r.v = centred ? V_MAX : 0.45f * V_MAX;
        if (dF > 0.04f && dF > room - 0.05f) r.v = fminf(r.v, edge_speed(room));   /* rim first → brake; touching → push */
        r.w = steer * (centred ? 4.0f : 14.0f);
        return r;
    }
    if (st == ST_ATTACK) {
        if (t - last_seen < 0.06f) { r.v = fminf(0.6f * V_MAX, edge_speed(edge_room(p, 0))); r.w = last_side * 8.0f; return r; }
        enter(ST_SEARCH, t);
    }
    if (st == ST_AIM) enter(ST_SEARCH, t);
    /* hit from the side or the back with nothing in view (no IR there): face the attacker by the gyro */
    bool own_brake = m->hit_brake && fabsf(m->hit_from) > 2.5f;          /* our own hard braking reads as a push from behind */
    if (m->hit && g_ms - m->hit_ms < 150U && fabsf(m->hit_from) > IMU_FACE_MIN_DEG * 0.017453293f && !own_brake
        && !SEES(s, 3) && !SEES(s, 4) && st != ST_FACE) {
        enter(ST_FACE, t); face_target = wrapf(p->th + m->hit_from); m->hit = false;
    }
    if (st == ST_FACE) { if (!turn_to(p, face_target, &r) && t - since < TURN_TIMEOUT) return r; r.w = 0; enter(ST_SEARCH, t); }
    /* side sensor → turn 90° towards it by the gyro (after a dodge: the timed turn) */
    if ((SEES(s, 3) || SEES(s, 4)) && st != ST_TURN) {
        enter(ST_TURN, t); turn_dir = SEES(s, 3) ? 1 : -1; turn_target = wrapf(p->th + turn_dir * 1.5707963f); turn_gyro = true;
    }
    if (st == ST_TURN) {
        if (turn_gyro) { if (!turn_to(p, turn_target, &r) && t - since < TURN_TIMEOUT) return r; }
        else if (t - since < 0.22f) { r.w = turn_dir * W_MAX; return r; }
        r.w = 0; enter(ST_SEARCH, t);
    }
    enter(ST_SEARCH, t);

    if (tt - flip_at > 0.8f) { spin = -spin; flip_at = tt; }
    switch (tac) {
    case TAC_CHARGE:  if (tt < 0.35f) return toward(p, opp0.x, opp0.y, V_MAX);  r.w = spin * 14.0f; return r;
    case TAC_EDGE: {
        float a = atan2f(p->y, p->x) + dir * 0.45f, rr = sqrtf(p->x * p->x + p->y * p->y);
        return toward(p, 0.5f * cosf(a), 0.5f * sinf(a), rr < 0.38f ? 2.5f : 3.0f);
    }
    case TAC_EIGHT: {                                                /* lemniscate of Bernoulli, a = 0.48 m */
        if (lem_s < 0) lem_s = 1.5707963f;
        for (int i = 0; i < 40; i++) {
            float sn = sinf(lem_s), cs = cosf(lem_s), d = 1 + sn * sn, lx = 0.48f * cs / d, ly = 0.48f * sn * cs / d;
            if (hypotf(lx - p->x, ly - p->y) >= 0.15f) return toward(p, lx, ly, 3.2f);
            lem_s += 0.02f * dir;
        }
        return r;
    }
    case TAC_FLANK:
        if (flank_end < 0) {                                         /* opening arc: ends at 64° by the gyro */
            if (!flank_go) { flank_go = true; flank_th0 = p->th; }
            if (fabsf(wrapf(p->th - flank_th0)) < FLANK_ARC_RAD && tt < 0.3f) { r.v = 2.5f; r.w = dir * 7.0f; return r; }
            flank_end = tt;
        }
        if (tt - flank_end < 0.14f) { r.v = fminf(3.0f, edge_speed(edge_room(p, 0))); return r; }
        if (tt - flank_end < 0.74f) return toward(p, opp0.x, opp0.y, 2.5f);
        r.w = spin * 12.0f; return r;
    default:          r.w = spin * 6.0f; return r;                   /* matador: wait and watch */
    }
}`},
            {file: 'log.c', about: 'Лог: 1 кГц-ийн хоёртын фрейм (цаг, төлөв, v*, ω*, дугуйн хурд, gyro, IR, шугам, duty, гүйдэл) → ring buffer → UART DMA 2 Мбод.', code: String.raw`/* log.c — one 32-byte frame per control tick (1 kHz) into a ring buffer, sent by UART DMA at 2 Mbaud
 * (32 kB/s needed, 200 kB/s available). The PC tool decodes it into the same lines as the Robot Lab log. */
#include "sumo.h"
#include <string.h>

typedef struct __attribute__((packed)) {
    uint8_t  sync;            /* 0xA5 */
    uint8_t  state;
    uint32_t ms;
    int16_t  v_ref_mm, w_ref_mrad;     /* mm/s, mrad/s */
    int16_t  wl_crad, wr_crad;          /* wheel speed, 0.01 rad/s */
    int16_t  gz_mrad;
    uint8_t  ir_cm[IR_N];               /* 255 = nothing */
    uint8_t  line;
    int8_t   ul_pct, ur_pct;
    int16_t  il_da, ir_da;              /* current, 0.1 A */
    uint8_t  crc;
} frame_t;

#define RING_N 256
static frame_t ring[RING_N];
static volatile uint16_t head, tail;
static volatile bool busy;

static uint8_t crc8(const uint8_t *p, int n) { uint8_t c = 0; while (n--) { c ^= *p++; for (int i = 0; i < 8; i++) c = (uint8_t)((c & 0x80) ? (c << 1) ^ 0x07 : c << 1); } return c; }

void log_init(void) { head = tail = 0; busy = false; }

void log_push(uint32_t ms, state_t st, const ref_t *r, float wl, float wr, float gz, const sense_t *s, float ul, float ur) {
    frame_t *f = &ring[head];
    f->sync = 0xA5; f->state = (uint8_t)st; f->ms = ms;
    f->v_ref_mm = (int16_t)(r->v * 1000.0f); f->w_ref_mrad = (int16_t)(r->w * 1000.0f);
    f->wl_crad = (int16_t)(wl * 100.0f); f->wr_crad = (int16_t)(wr * 100.0f); f->gz_mrad = (int16_t)(gz * 1000.0f);
    for (int i = 0; i < IR_N; i++) f->ir_cm[i] = (s->ir_ok & (1U << i)) ? (uint8_t)(s->ir[i] * 100.0f) : 255U;
    f->line = s->line; f->ul_pct = (int8_t)(ul * 100.0f); f->ur_pct = (int8_t)(ur * 100.0f);
    f->il_da = (int16_t)(motor_current(0) * 10.0f); f->ir_da = (int16_t)(motor_current(1) * 10.0f);
    f->crc = crc8((const uint8_t *)f, (int)sizeof(frame_t) - 1);
    head = (uint16_t)((head + 1U) % RING_N);
    if (head == tail) tail = (uint16_t)((tail + 1U) % RING_N);          /* drop the oldest */
}

void log_flush(void) {
    if (busy || head == tail) return;
    busy = true;
    HAL_UART_Transmit_DMA(&huart1, (uint8_t *)&ring[tail], sizeof(frame_t));
}

void HAL_UART_TxCpltCallback(UART_HandleTypeDef *h) {
    if (h != &huart1) return;
    tail = (uint16_t)((tail + 1U) % RING_N);
    busy = false;
}`}
        ];
    }

    // ---------- UI ----------
    function mount(pane, api) {
        const ico = (attrs, icon, tip, cls = '') => `<button type="button" class="mc-ico${cls ? ' ' + cls : ''}" ${attrs} data-tip="${tip}" aria-label="${tip}">${icon}</button>`;
        const hl = c => api.highlightC ? api.highlightC(c) : esc(c);
        const tacOpts = sel => Object.entries(TACTICS).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${v.label}</option>`).join('');
        const ctrlSeg = id => `<div class="mc-seg mc-seg-ico sm-ctrl" role="radiogroup" aria-label="${NAMES[id]} — удирдлага">${['pid', 'lqr'].map(c => `<button type="button" role="radio" data-sm-ctrl="${id}:${c}" aria-checked="${c === 'lqr'}" data-tip="${c === 'pid' ? 'PID: дугуй бүрийн хурдны давталт' : 'LQR: хурд + эргэлт, момент/чадлын удирдлага'}" aria-label="${c.toUpperCase()}">${c.toUpperCase()}</button>`).join('')}</div>`;
        pane.innerHTML = `<div class="mc sm">
          <div class="mc-tools">
            <div class="mc-grp" role="group" aria-label="Робот (хоёулаа ижил)">
              <span class="mc-label" data-tip="Стандарт Mega Sumo: 20 × 20 см, 3 кг, хос резин дугуй Ø4 × 4 см">⬛ 20×20</span>
              <label class="mc-field" data-tip="Араан харьцаа G = z2/z1 (мотор → дугуй). ⚙ — 1.3 м-ийг хамгийн хурдан туулах араа"><span class="mc-i">⚙</span><input type="number" data-sm="gear" min="1" max="8" step="0.05" value="${DEFAULTS.gear}" aria-label="Араан харьцаа"><small data-sm-read="teeth">:1</small></label>
              ${ico('data-sm-act="bestgear"', '★', 'Оновчтой араа сонгох (1.3 м хамгийн хурдан)')}
              <div class="mc-seg mc-seg-ico" role="radiogroup" aria-label="Дугуй тус бүрийн мотор">${[1, 2].map(n => `<button type="button" role="radio" data-sm-pw="${n}" aria-checked="${n === DEFAULTS.perWheel}" data-tip="Дугуй бүрт ${n} Maxon мотор (нийт ${n * 2})" aria-label="${n} мотор/дугуй">${n}<small>м</small></button>`).join('')}</div>
              <label class="mc-field" data-tip="Нэг моторын стоп момент M_s (12 000 rpm Maxon)"><span class="mc-i">τ</span><input type="number" data-sm="Ms" min="0.1" max="5" step="0.05" value="${DEFAULTS.Ms}" aria-label="Стоп момент, Н·м"><small>Н·м</small></label>
              <label class="mc-field" data-tip="Драйверын гүйдлийн хязгаар (мотор тус бүр)"><span class="mc-i">⚡</span><input type="number" data-sm="Ilim" min="5" max="200" step="5" value="${DEFAULTS.Ilim}" aria-label="Гүйдлийн хязгаар, А"><small>А</small></label>
              <label class="mc-field" data-tip="Доош татах соронзон хүч (кг-аар)"><span class="mc-i">🧲</span><input type="number" data-sm="magnet" min="0" max="80" step="1" value="${DEFAULTS.magnet}" aria-label="Соронзон хүч, кг"><small>кг</small></label>
              <label class="mc-field" data-tip="Резин дугуй ба ган талбайн үрэлтийн коэффициент"><span class="mc-i">μ</span><input type="number" data-sm="mu" min="0.3" max="2" step="0.05" value="${DEFAULTS.mu}" aria-label="Үрэлтийн коэффициент"></label>
            </div>
          </div>
          <div class="mc-tools">
            <div class="mc-grp sm-team sm-a" role="group" aria-label="Цэнхэр робот">
              <span class="sm-dot" aria-hidden="true"></span>
              <label class="mc-field" data-tip="Цэнхэр роботын тактик"><select data-sm="tA" aria-label="Цэнхэр — тактик">${tacOpts('eight')}</select></label>${ctrlSeg('A')}
            </div>
            <div class="mc-grp sm-team sm-b" role="group" aria-label="Улаан робот">
              <span class="sm-dot" aria-hidden="true"></span>
              <label class="mc-field" data-tip="Улаан роботын тактик"><select data-sm="tB" aria-label="Улаан — тактик">${tacOpts('charge')}</select></label>${ctrlSeg('B')}
            </div>
            <div class="mc-grp" role="group" aria-label="Тулаан">
              <label class="mc-field" data-tip="Эхлэх байрлал (эхлэлийн шугам 20 см зайтай)"><span class="mc-i">⇆</span><select data-sm="start" aria-label="Эхлэх байрлал">${Object.entries(STARTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
              <button type="button" class="mc-ico mc-go" data-sm-act="fight" data-tip="Тулаан эхлүүлэх (5 с хүлээлтийн дараа)" aria-label="Тулаан эхлүүлэх">▶</button>
              ${ico('data-sm-act="pause" aria-pressed="false"', '⏸', 'Түр зогсоох / үргэлжлүүлэх')}
              ${ico('data-sm-act="reset"', '⟲', 'Эхлэх байрлалд буцаах')}
              ${ico('data-sm-act="test"', '🏁', 'Хурдны тест: ирмэгээс ирмэг хүртэл 1.3 м — 200 мс-д хүрэх үү')}
              ${ico('data-sm-act="tourney"', '🧪', 'Бүх тактикийг хооронд нь турших (5 × 5 × 4 байрлал)')}
              <label class="mc-field" data-tip="Удаашруулж харуулах (бодит хугацаанаас)"><span class="mc-i">⏩</span><select data-sm="speed" aria-label="Тоглуулах хурд"><option value="0.02">0.02×</option><option value="0.05">0.05×</option><option value="0.1" selected>0.1×</option><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1">1×</option></select></label>
              ${ico('data-sm-act="beams" aria-pressed="true"', '📡', 'IR мэдрэгчийн цацраг харуулах')}
              ${ico('data-sm-act="ghost" aria-pressed="false"', '👻', 'Роботын өөрийн тооцоолсон байрлал (odometry)')}
            </div>
          </div>
          <div class="rb-board mc-board sm-board">
            <div class="rb-hud mc-hud sm-hud">
              <div class="rb-timer"><span>ТУЛААНЫ ЦАГ</span><strong data-sm-read="time">0.000</strong><small data-sm-read="phase">—</small></div>
              <p class="rb-status" data-sm-read="status">Бэлэн — ▶ дарна</p>
              <div class="sm-crit" data-sm-read="crit"></div>
              <table class="mc-wheels sm-tbl"><thead><tr><th></th><th class="sm-ca">Цэнхэр</th><th class="sm-cb">Улаан</th></tr></thead><tbody data-sm-read="bots"></tbody></table>
              <p class="mc-hint">Ø1.5 м талбай (хар, 5 см цагаан хүрээ). IR: урд 3 + хажуу 2 (2 мс). Шугам: 4 буланд. 1 кГц удирдлага, 10 кГц физик.</p>
            </div>
            <div class="rb-canvas-wrap mc-wrap sm-wrap"><canvas class="mc-canvas sm-canvas" role="img" aria-label="Mega Sumo талбай дээрээс: хоёр робот"></canvas></div>
            <div class="rb-backdrop" data-sm-act="collapse" hidden></div>
            <aside class="rb-console mc-console sm-console" aria-label="Mega Sumo лог">
              <div class="rb-tabs" role="tablist"><button type="button" role="tab" data-sm-tab="log" aria-selected="true">Лог</button><button type="button" role="tab" data-sm-tab="drive" aria-selected="false">Мотор · Араа</button><button type="button" role="tab" data-sm-tab="tourney" aria-selected="false">Тактик турших</button><button type="button" role="tab" data-sm-tab="code" aria-selected="false">Pseudo-code</button><button type="button" role="tab" data-sm-tab="stm32" aria-selected="false">STM32 · C</button><button type="button" class="rb-expand" data-sm-act="expand" aria-pressed="false" data-tip="Консолыг томруулах">⤢</button></div>
              <div class="rb-pane" data-sm-pane="log"><ol class="rb-log sm-log"></ol></div>
              <div class="rb-pane sm-drive" data-sm-pane="drive" hidden></div>
              <div class="rb-pane sm-tour" data-sm-pane="tourney" hidden><p class="mc-hint">🧪 дарж 5 тактик × 5 тактик × 4 эхлэх байрлал = 100 тулааныг одоогийн тохиргоогоор (удирдлага: Цэнхэрийнх) ажиллуулна.</p></div>
              <div class="rb-pane" data-sm-pane="code" hidden>${Object.entries(BLOCKS).map(([k, t]) => `<p class="rb-code-title">${t}</p><ol class="rb-code" data-sm-code="${k}">${CODE[k].map((l, i) => `<li data-line="${i + 1}">${esc(l)}</li>`).join('')}</ol>`).join('')}</div>
              <div class="rb-pane rb-ide-pane" data-sm-pane="stm32" hidden>
                <div class="rb-ide-bar"><div class="rb-files" data-sm-read="files"></div><div class="rb-ide-actions"><button type="button" data-sm-act="copy">⧉ Хуулах</button><button type="button" data-sm-act="copy-all">⧉ Бүгд</button></div></div>
                <p class="rb-ide-about" data-sm-read="about"></p>
                <div class="rb-ide-code"><pre class="rb-gutter" aria-hidden="true"></pre><pre class="rb-src"><code></code></pre></div>
                <p class="rb-ide-foot">STM32G474RE · HAL · Maxon DC ×${'<span data-sm-read="nmot">4</span>'} + DRV8701 · ENX 1024 CPT · ICM-42688 · IR ×5 · QRE1113 ×4 · <span data-sm-read="copied"></span></p>
              </div>
            </aside>
          </div></div>`;

        const $ = s => pane.querySelector(s), reads = Object.fromEntries([...pane.querySelectorAll('[data-sm-read]')].map(e => [e.dataset.smRead, e]));
        const canvas = $('.sm-canvas'), ctx = canvas.getContext('2d');
        const events = new AbortController(), on = (el, n, fn, o = {}) => el.addEventListener(n, fn, {...o, signal: events.signal});
        let cfg = {...DEFAULTS}, ctrl = {A: 'lqr', B: 'lqr'}, m = null, running = false, paused = false, hidden = false, disposed = false, frame, last = 0, simAcc = 0;
        let beams = true, ghost = false, wide = false, fileIdx = 0, files = firmware(cfg), logShown = 0, tour = null, seed = 1;

        // telemetry chart: in the profile column (dock) when available, otherwise under the HUD
        const chartBox = document.createElement('div'); chartBox.className = 'sm-chartbox';
        chartBox.innerHTML = '<canvas class="sm-chart" aria-label="Хурд v(t): Цэнхэр ба Улаан"></canvas>';
        const chart = chartBox.querySelector('canvas'), cctx = chart.getContext('2d');
        const docked = !!(api.dock && api.dock.attach(chartBox, 'Mega Sumo · хурд v(t), 200 мс шугам', 'chart'));
        if (!docked) $('.sm-hud').append(chartBox);

        const logEl = $('.sm-log');
        function addLog(text, tone = 'note', t = null) {
            const li = document.createElement('li'); li.className = 'rb-' + tone;
            const tm = document.createElement('time'); tm.textContent = t == null ? '—' : `${t.toFixed(3)} с`;
            li.append(tm, document.createTextNode(text)); logEl.append(li);
            while (logEl.childElementCount > 600) logEl.firstElementChild.remove();
            logEl.parentElement.scrollTop = logEl.parentElement.scrollHeight;
        }
        const codeOn = (block, lines) => { for (const li of pane.querySelectorAll(`[data-sm-code="${block}"] li`)) li.classList.toggle('on', lines.includes(+li.dataset.line)); };

        function newMatch(opts = {}) {
            m = createMatch({hw: cfg, A: {tactic: $('[data-sm="tA"]').value, ctrl: ctrl.A}, B: {tactic: $('[data-sm="tB"]').value, ctrl: ctrl.B}, start: $('[data-sm="start"]').value, seed, ...opts});
            logShown = 0; running = false; simAcc = 0;
        }
        function startFight(test) {
            seed = 1 + Math.floor(Math.random() * 99999);
            newMatch(test ? {test: true, delay: 0.3, limit: 2} : {});
            logEl.innerHTML = '';
            if (test) addLog(`🏁 Хурдны тест: ар тал нь цагаан хүрээнд, урагшаа бүрэн хурдаар → эсрэг ирмэг (1.3 м) · араа ${cfg.gear}:1 · ${ctrl.A.toUpperCase()}`, 'head', 0);
            else addLog(`⚔ ${STARTS[m.start]} · Цэнхэр: ${TACTICS[m.bots[0].brain.tactic].label} (${ctrl.A.toUpperCase()}) vs Улаан: ${TACTICS[m.bots[1].brain.tactic].label} (${ctrl.B.toUpperCase()}) · араа ${cfg.gear}:1 · соронз ${cfg.magnet} кг · seed ${seed}`, 'head', 0);
            running = true; paused = false; $('[data-sm-act="pause"]').setAttribute('aria-pressed', 'false');
        }
        function config(reason) {
            const p = hw(cfg), tz = teeth(cfg.gear);
            reads.teeth.textContent = tz ? `:1 (${tz.z1}:${tz.z2})` : ':1';
            for (const b of pane.querySelectorAll('[data-sm-pw]')) b.setAttribute('aria-checked', String(+b.dataset.smPw === cfg.perWheel));
            reads.nmot.textContent = cfg.perWheel * 2;
            files = firmware(cfg); filesUI(); showFile(Math.min(fileIdx, files.length - 1));
            driveUI();
            if (reason) {
                const r = straightRun(cfg);
                addLog(`${reason}: араа ${cfg.gear}:1 → v₀ ${p.vnl.toFixed(2)} м/с · 1.3 м ${(r.t * 1000).toFixed(0)} мс ${r.t <= TARGET.time ? '✓' : '✗'} · гулсалтгүй хүч ${(2 * 0.92 * p.Ftrac).toFixed(0)} Н · I_max ${cfg.Ilim} А`, 'verify');
            }
            if (!running) newMatch();
        }
        function critUI() {
            const p = hw(cfg), r = straightRun(cfg), rf = straightRun(cfg, TARGET.full), need = TARGET.full / TARGET.time;
            reads.crit.innerHTML = `<div class="${p.vnl >= need ? 'ok' : 'bad'}" data-tip="Ачаалалгүй дээд хурд = ω₀/G·r; 1.5 м / 0.2 с = 7.5 м/с">v₀ <b>${p.vnl.toFixed(2)}</b> м/с ${p.vnl >= need ? '≥' : '<'} 7.5</div>
              <div class="${r.t <= TARGET.time ? 'ok' : 'bad'}" data-tip="Зогсож байгаагаас эхлээд ирмэгээс ирмэг (1.3 м) туулах хугацаа">1.3 м <b>${(r.t * 1000).toFixed(0)}</b> мс ${r.t <= TARGET.time ? '✓' : '✗'}</div>
              <div class="${rf.t <= TARGET.time ? 'ok' : 'bad'}" data-tip="Бүтэн диаметр 1.5 м">1.5 м <b>${(rf.t * 1000).toFixed(0)}</b> мс</div>
              <div data-tip="Соронз + жин → дугуйн дарах хүч, μ·N">μN <b>${(p.mu * p.N).toFixed(0)}</b> Н</div>`;
        }
        function driveUI() {
            critUI();
            const p = hw(cfg), best = bestGear(cfg), need = requiredMs(cfg), tmin = Math.sqrt(2 * TARGET.dist / (0.92 * p.mu * p.N / BOT.mass));
            const rows = [...new Set([1.5, 2, 2.4, 3, 3.35, 4, 5, 6, cfg.gear, best ? best.gear : 2].map(g => +(+g).toFixed(2)))].sort((a, b) => a - b);
            const fmt = (v, d = 0) => (+v).toFixed(d);
            $('.sm-drive').innerHTML = `<div class="ra-dyn-in"><b>12 000 rpm · Ø4 см дугуй</b><small>v₀ = 12000/60 · π·0.04 / G = ${(p.wnl * p.r).toFixed(2)} / G м/с → 7.5 м/с-д G ≤ ${(p.wnl * p.r / 7.5).toFixed(2)}</small></div>
              <table class="ra-tbl"><caption>Араа сонгох — зогсож байгаагаас бүрэн хурдаар (гулсалтын хязгаартай), ${cfg.perWheel * 2} мотор × M_s ${cfg.Ms} Н·м, I_max ${cfg.Ilim} А</caption>
                <thead><tr><th>G</th><th>шүд</th><th>v₀ м/с</th><th>a₀ м/с²</th><th>1.3 м мс</th><th>1.5 м мс</th><th>v ирмэгт</th><th>I оргил А</th><th>P оргил Вт</th><th>зогсох зам</th></tr></thead>
                <tbody>${rows.map(g => { const r = straightRun({...cfg, gear: g}), rf = straightRun({...cfg, gear: g}, TARGET.full), q = hw({...cfg, gear: g}), tz = teeth(g); return `<tr class="${g === cfg.gear ? 'sm-cur' : ''}${best && g === best.gear ? ' sm-best' : ''}"><td>${g}${best && g === best.gear ? ' ★' : ''}</td><td>${tz ? tz.z1 + ':' + tz.z2 : '—'}</td><td>${fmt(q.vnl, 2)}</td><td>${fmt(r.aPk)}</td><td class="${r.t <= TARGET.time ? 'ok' : 'bad'}">${fmt(r.t * 1000)}</td><td>${fmt(rf.t * 1000)}</td><td>${fmt(r.v, 2)}</td><td>${fmt(r.Ipk)}</td><td>${fmt(r.Ppk)}</td><td>${fmt(r.stop, 2)} м</td></tr>`; }).join('')}</tbody></table>
              <table class="ra-tbl"><caption>Дүгнэлт</caption><tbody>
                <tr><td>Оновчтой араа</td><td>${best ? `<b>${best.gear}:1</b> (${teeth(best.gear).z1}:${teeth(best.gear).z2}) → 1.3 м ${fmt(best.t * 1000)} мс` : '—'}</td></tr>
                <tr><td>200 мс-д хүрэхэд</td><td>${need ? `M_s ≥ <b>${need.toFixed(2)}</b> Н·м / мотор (${cfg.perWheel * 2} мотор, I_max ${cfg.Ilim} А)` : 'энэ гүйдэл / үрэлтээр боломжгүй'}</td></tr>
                <tr><td>Үрэлтийн хязгаар</td><td>μ·(m + соронз)·g = ${fmt(p.mu * p.N)} Н → a ≤ ${fmt(0.92 * p.mu * p.N / BOT.mass)} м/с² → 1.3 м ≥ ${fmt(tmin * 1000)} мс (моторын хүч хязгааргүй байсан ч)</td></tr>
                <tr><td>Соронзгүй бол</td><td>μ·m·g = ${fmt(p.mu * BOT.mass * G0)} Н → a ≤ ${fmt(0.92 * p.mu * G0)} м/с² → 1.3 м ≥ ${fmt(Math.sqrt(2 * TARGET.dist / (0.92 * p.mu * G0)) * 1000)} мс</td></tr>
                <tr><td>Тоормос</td><td>a_br = 0.75·μ·N/m = ${fmt(p.aBrake)} м/с² — ирмэгийн хурдны хязгаар √(2·a_br·зай)</td></tr>
                <tr><td>LQR</td><td>K = [${LQR.K.map(k => k.toFixed(2)).join(', ')}] · Риккати ${LQR.iterations} алхам · |туйл| ${LQR.poles.map(v => v.toFixed(4)).join(', ')} &lt; 1 ✓</td></tr>
              </tbody></table>`;
        }
        function filesUI() { reads.files.innerHTML = files.map((f, i) => `<button type="button" data-sm-file="${i}" aria-selected="${i === fileIdx}">${esc(f.file)}</button>`).join(''); }
        function showFile(i) {
            fileIdx = i; const f = files[i];
            for (const b of pane.querySelectorAll('[data-sm-file]')) b.setAttribute('aria-selected', String(+b.dataset.smFile === i));
            $('.sm-console .rb-src code').innerHTML = hl(f.code);
            $('.sm-console .rb-gutter').textContent = f.code.split('\n').map((_, n) => n + 1).join('\n');
            reads.about.textContent = f.about; reads.copied.textContent = `${f.code.split('\n').length} мөр`;
        }
        function tourney() {
            if (tour) { tour.cancel(); tour = null; }
            const box = $('.sm-tour'), keys = Object.keys(TACTICS);
            for (const b of pane.querySelectorAll('[data-sm-tab]')) { const sel = b.dataset.smTab === 'tourney'; b.setAttribute('aria-selected', String(sel)); $(`[data-sm-pane="${b.dataset.smTab}"]`).hidden = !sel; }
            box.innerHTML = `<p class="mc-hint" data-sm-prog>Тулаан ажиллаж байна… 0%</p>`;
            addLog(`🧪 Тактик турших: ${keys.length}×${keys.length}×4 = ${keys.length * keys.length * 4} тулаан · ${ctrl.A.toUpperCase()} · араа ${cfg.gear}:1`, 'head');
            tour = tournament({hw: cfg, ctrl: ctrl.A}, (i, n) => { const el = box.querySelector('[data-sm-prog]'); if (el) el.textContent = `Тулаан ажиллаж байна… ${Math.round(i / n * 100)}% (${i}/${n})`; }, (res, nStart) => {
                tour = null;
                const score = keys.map(a => ({a, w: keys.reduce((s, b) => s + res[a][b].win + res[b][a].loss, 0), n: keys.length * nStart * 2})).sort((x, y) => y.w - x.w);
                box.innerHTML = `<table class="ra-tbl sm-matrix"><caption>Цэнхэрийн ялалт / ${nStart} байрлал (мөр = Цэнхэр, багана = Улаан) · дундаж ялах хугацаа</caption>
                  <thead><tr><th></th>${keys.map(b => `<th>${TACTICS[b].label}</th>`).join('')}</tr></thead>
                  <tbody>${keys.map(a => `<tr><th>${TACTICS[a].label}</th>${keys.map(b => { const r = res[a][b], f = r.win / nStart; return `<td style="--f:${f}" title="ялалт ${r.win}, ялагдал ${r.loss}, тэнцээ ${r.draw}">${r.win}/${nStart}${r.win ? `<small>${(r.time / r.win).toFixed(2)} с</small>` : ''}${r.draw ? `<small>≈${r.draw}</small>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
                  <table class="ra-tbl"><caption>Эрэмбэ (хоёр талаас тоглосон бүх тулаан)</caption><tbody>${score.map((s, i) => `<tr><td>${i + 1}</td><td><b>${TACTICS[s.a].label}</b></td><td>${s.w} / ${s.n} ялалт</td><td>${Math.round(s.w / s.n * 100)}%</td></tr>`).join('')}</tbody></table>`;
                addLog(`🧪 Дүн: ${score.map(s => `${TACTICS[s.a].label} ${Math.round(s.w / s.n * 100)}%`).join(' · ')}`, 'path');
            });
        }

        // --- controls ---
        on(pane, 'change', e => {
            const k = e.target.dataset.sm;
            if (!k) return;
            if (['gear', 'Ms', 'Ilim', 'magnet', 'mu'].includes(k)) {
                const lim = {gear: [1, 8], Ms: [0.1, 5], Ilim: [5, 200], magnet: [0, 80], mu: [0.3, 2]}[k];
                const v = clamp(+e.target.value || cfg[k], ...lim); e.target.value = v; cfg[k] = v; config('Тохиргоо');
            } else if (k === 'tA' || k === 'tB' || k === 'start') { if (!running) newMatch(); }
        });
        const onClick = e => {
            const t = e.target.closest('[data-sm-act],[data-sm-tab],[data-sm-file],[data-sm-pw],[data-sm-ctrl]'); if (!t) return;
            const act = t.dataset.smAct;
            if (t.dataset.smPw) { cfg.perWheel = +t.dataset.smPw; config('Мотор/дугуй'); }
            if (t.dataset.smCtrl) { const [id, c] = t.dataset.smCtrl.split(':'); ctrl[id] = c; for (const b of pane.querySelectorAll(`[data-sm-ctrl^="${id}:"]`)) b.setAttribute('aria-checked', String(b === t)); if (!running) newMatch(); }
            if (t.dataset.smFile != null) showFile(+t.dataset.smFile);
            if (act === 'bestgear') { const b = bestGear(cfg); if (b) { cfg.gear = b.gear; $('[data-sm="gear"]').value = b.gear; config('★ Оновчтой араа'); } }
            if (act === 'fight') startFight(false);
            if (act === 'test') startFight(true);
            if (act === 'pause') { paused = !paused; t.setAttribute('aria-pressed', String(paused)); }
            if (act === 'reset') { newMatch(); logEl.innerHTML = ''; addLog('⟲ Эхлэх байрлалд буцав', 'note'); }
            if (act === 'tourney') tourney();
            if (act === 'beams') { beams = !beams; t.setAttribute('aria-pressed', String(beams)); }
            if (act === 'ghost') { ghost = !ghost; t.setAttribute('aria-pressed', String(ghost)); }
            if (act === 'copy' && api.copyText) api.copyText(files[fileIdx].code).then(() => { reads.copied.textContent = `${files[fileIdx].file} хуулагдлаа ✓`; });
            if (act === 'copy-all' && api.copyText) api.copyText(files.map(f => `/* ===== ${f.file} ===== */\n${f.code}\n`).join('\n')).then(() => { reads.copied.textContent = `${files.length} файл хуулагдлаа ✓`; });
            if (act === 'expand' || act === 'collapse') { wide = act === 'expand' ? !wide : false; $('.sm-console').classList.toggle('rb-ide-wide', wide); $('[data-sm-act="collapse"]').hidden = !wide; $('.sm-console .rb-expand').textContent = wide ? '✕ Жижигрүүлэх' : '⤢'; }
            if (t.dataset.smTab) for (const b of pane.querySelectorAll('[data-sm-tab]')) { const sel = b === t; b.setAttribute('aria-selected', String(sel)); $(`[data-sm-pane="${b.dataset.smTab}"]`).hidden = !sel; }
        };
        on(pane, 'click', onClick);
        on(window, 'keydown', e => { if (e.key === 'Escape' && wide) { wide = false; $('.sm-console').classList.remove('rb-ide-wide'); $('[data-sm-act="collapse"]').hidden = true; $('.sm-console .rb-expand').textContent = '⤢'; } });

        // --- canvas ---
        let cw = 300, ch = 300, ratio = 1;
        function fit(cv, box) { const w = Math.max(160, box.clientWidth), h = Math.max(160, box.clientHeight); cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio); return [w, h]; }
        let chw = 300, chh = 120;
        function resize() {
            ratio = Math.min(window.devicePixelRatio || 1, 2);
            [cw, ch] = fit(canvas, canvas.parentElement);
            const w = Math.max(160, chartBox.clientWidth || 260); chw = w; chh = Math.round(clamp(w * 0.42, 110, 170));
            chart.style.width = chw + 'px'; chart.style.height = chh + 'px'; chart.width = Math.round(chw * ratio); chart.height = Math.round(chh * ratio);
        }
        const observer = new ResizeObserver(resize);
        observer.observe(canvas.parentElement); observer.observe(chartBox);

        const COLORS = {A: {body: '#2563eb', edge: '#93c5fd', dark: '#1e3a8a'}, B: {body: '#dc2626', edge: '#fca5a5', dark: '#7f1d1d'}};
        function draw() {
            const c = ctx, sc = Math.min(cw, ch) / (2 * 0.86), cx = cw / 2, cy = ch / 2, S = (x, y) => [cx + x * sc, cy - y * sc];
            c.setTransform(ratio, 0, 0, ratio, 0, 0);
            c.fillStyle = '#1a2230'; c.fillRect(0, 0, cw, ch);
            // floor grid outside the dohyo
            c.strokeStyle = '#222c3c'; c.lineWidth = 1;
            for (let g = -1; g <= 1.0001; g += 0.1) { const [x0, y0] = S(g, -1), [x1, y1] = S(g, 1); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); const [a0, b0] = S(-1, g), [a1, b1] = S(1, g); c.beginPath(); c.moveTo(a0, b0); c.lineTo(a1, b1); c.stroke(); }
            // dohyo: white rim, black inside
            c.save(); c.shadowColor = '#000'; c.shadowBlur = 18;
            c.fillStyle = '#f5f5f4'; c.beginPath(); c.arc(cx, cy, RING.R * sc, 0, TAU); c.fill(); c.restore();
            c.fillStyle = '#050505'; c.beginPath(); c.arc(cx, cy, (RING.R - RING.rim) * sc, 0, TAU); c.fill();
            // dimension
            c.strokeStyle = '#64748b'; c.fillStyle = '#94a3b8'; c.font = '600 11px ui-monospace,monospace'; c.textAlign = 'center';
            const [dx0, dy0] = S(-RING.R, -RING.R - 0.05), [dx1] = S(RING.R, 0);
            c.beginPath(); c.moveTo(dx0, dy0); c.lineTo(dx1, dy0); c.moveTo(dx0, dy0 - 4); c.lineTo(dx0, dy0 + 4); c.moveTo(dx1, dy0 - 4); c.lineTo(dx1, dy0 + 4); c.stroke();
            c.fillText('Ø 1.5 м · цагаан хүрээ 5 см', cx, dy0 - 5);
            if (!m) return;
            // trails
            for (const b of m.bots) {
                const col = COLORS[b.id].edge; c.lineWidth = 2;
                for (let i = 1; i < b.trail.length; i++) { const a = i / b.trail.length; c.strokeStyle = col + Math.round(a * 160).toString(16).padStart(2, '0'); const [x0, y0] = S(b.trail[i - 1].x, b.trail[i - 1].y), [x1, y1] = S(b.trail[i].x, b.trail[i].y); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
            }
            for (const b of m.bots) drawBot(c, b, S, sc);
            // overlays
            c.textAlign = 'left'; c.font = '700 12px ui-monospace,monospace';
            m.bots.forEach((b, i) => { c.fillStyle = COLORS[b.id].edge; c.fillText(`${b.name}: ${STATE_MN[b.brain.state] || b.brain.state}`, 10, 18 + i * 16); });
            if (m.t < m.delay && running && !m.test) {
                c.fillStyle = '#f8fafccc'; c.font = '800 54px system-ui,sans-serif'; c.textAlign = 'center';
                c.fillText(String(Math.ceil(m.delay - m.t)), cx, cy + 18);
                c.font = '600 12px system-ui,sans-serif'; c.fillText('дүрэм: 5 секунд хүлээнэ', cx, cy + 40);
            }
            if (m.over && m.result) {
                let fs = 14; c.font = `700 ${fs}px system-ui,sans-serif`; c.textAlign = 'center';
                while (fs > 9 && c.measureText(m.result).width > cw - 24) { fs--; c.font = `700 ${fs}px system-ui,sans-serif`; }
                const w = Math.min(cw - 8, c.measureText(m.result).width + 24); c.fillStyle = '#0b1220e6'; c.fillRect(cx - w / 2, ch - 44, w, 30);
                c.fillStyle = '#fde68a'; c.fillText(m.result, cx, ch - 24);
            }
        }
        function drawBot(c, b, S, sc) {
            const col = COLORS[b.id], h = BOT.size / 2, [x, y] = S(b.x, b.y);
            c.save(); c.translate(x, y); c.rotate(-b.th); c.globalAlpha = b.out ? 0.45 : 1;
            const px = v => v * sc;
            // IR beams
            if (beams && !b.out) for (let i = 0; i < IR.length; i++) {
                const sn = IR[i], d = b.ir[sn.id], len = d != null ? d : SENS.range;
                c.strokeStyle = d != null ? '#facc15' : col.edge + '33'; c.lineWidth = d != null ? 2 : 1;
                c.beginPath(); c.moveTo(px(sn.x), -px(sn.y)); c.lineTo(px(sn.x + Math.cos(sn.a) * len), -px(sn.y + Math.sin(sn.a) * len)); c.stroke();
                if (d != null) { c.fillStyle = '#facc15'; c.beginPath(); c.arc(px(sn.x + Math.cos(sn.a) * len), -px(sn.y + Math.sin(sn.a) * len), 3, 0, TAU); c.fill(); }
            }
            // body
            c.fillStyle = col.body; c.strokeStyle = col.dark; c.lineWidth = 2;
            c.fillRect(px(-h), px(-h), px(2 * h), px(2 * h)); c.strokeRect(px(-h), px(-h), px(2 * h), px(2 * h));
            // front blade
            const g = c.createLinearGradient(px(h - 0.025), 0, px(h), 0); g.addColorStop(0, '#94a3b8'); g.addColorStop(1, '#f1f5f9');
            c.fillStyle = g; c.fillRect(px(h - 0.025), px(-h), px(0.025), px(2 * h));
            // wheels (4 × 4 cm, under the body)
            c.fillStyle = '#0f172acc';
            for (const s of [1, -1]) c.fillRect(px(-0.02), -px(s * BOT.track / 2) - px(0.02), px(0.04), px(0.04));
            // magnet
            c.fillStyle = '#475569'; c.fillRect(px(-0.065), px(-0.03), px(0.04), px(0.06));
            c.fillStyle = '#e2e8f0'; c.font = `700 ${Math.max(7, px(0.025))}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', px(-0.045), 0);
            // line sensors
            LINE.forEach((l, i) => { c.fillStyle = b.lineNow[i] ? '#ffffff' : '#334155'; c.strokeStyle = b.lineNow[i] ? '#22c55e' : '#0f172a'; c.lineWidth = 1.5; c.fillRect(px(l.x) - 3, -px(l.y) - 3, 6, 6); c.strokeRect(px(l.x) - 3, -px(l.y) - 3, 6, 6); });
            // IR sensor heads
            c.fillStyle = '#fde047'; for (const sn of IR) { c.beginPath(); c.arc(px(sn.x), -px(sn.y), 2.5, 0, TAU); c.fill(); }
            c.rotate(b.th); c.fillStyle = '#ffffff'; c.font = `800 ${Math.max(9, px(0.06))}px system-ui`; c.fillText(b.id, 0, 0);
            c.restore();
            if (ghost && !b.out) {
                const e = b.brain.est, [gx, gy] = S(e.x, e.y);
                c.save(); c.translate(gx, gy); c.rotate(-e.th); c.setLineDash([4, 3]); c.strokeStyle = col.edge; c.lineWidth = 1.5;
                c.strokeRect(px(-h), px(-h), px(2 * h), px(2 * h)); c.beginPath(); c.moveTo(0, 0); c.lineTo(px(h), 0); c.stroke(); c.restore();
            }
        }
        function drawChart() {
            const c = cctx, w = chw, h = chh, pad = {l: 30, r: 6, t: 8, b: 18};
            c.setTransform(ratio, 0, 0, ratio, 0, 0);
            c.fillStyle = '#0a1322'; c.fillRect(0, 0, w, h);
            if (!m) return;
            const data = m.tele.filter(d => d.t >= m.delay), p = m.p, vTop = Math.max(8, p.vnl * 1.05), t1 = Math.max(0.6, data.length ? data[data.length - 1].t - m.delay : 0);
            const X = t => pad.l + (t / t1) * (w - pad.l - pad.r), Y = v => h - pad.b - (v / vTop) * (h - pad.t - pad.b);
            c.strokeStyle = '#1e2b40'; c.lineWidth = 1; c.fillStyle = '#64748b'; c.font = '9px ui-monospace,monospace'; c.textAlign = 'right';
            for (let v = 0; v <= vTop; v += 2) { c.beginPath(); c.moveTo(pad.l, Y(v)); c.lineTo(w - pad.r, Y(v)); c.stroke(); c.fillText(v, pad.l - 3, Y(v) + 3); }
            c.textAlign = 'center';
            const step = t1 > 3 ? 1 : t1 > 1.2 ? 0.5 : 0.1;
            for (let t = 0; t <= t1 + 1e-9; t += step) c.fillText(t.toFixed(step < 1 ? 1 : 0) + 'с', X(t), h - 5);
            // 200 ms and 7.5 m/s guides
            c.setLineDash([3, 3]); c.strokeStyle = '#f59e0b';
            c.beginPath(); c.moveTo(X(0.2), pad.t); c.lineTo(X(0.2), h - pad.b); c.stroke();
            c.strokeStyle = '#22c55e'; c.beginPath(); c.moveTo(pad.l, Y(7.5)); c.lineTo(w - pad.r, Y(7.5)); c.stroke(); c.setLineDash([]);
            c.fillStyle = '#f59e0b'; c.textAlign = 'left'; c.fillText('200 мс', X(0.2) + 3, pad.t + 8); c.fillStyle = '#22c55e'; c.fillText('7.5 м/с', pad.l + 3, Y(7.5) - 3);
            m.bots.forEach((b, i) => {
                c.strokeStyle = b.id === 'A' ? '#60a5fa' : '#f87171'; c.lineWidth = 1.8; c.beginPath();
                data.forEach((d, j) => { const xx = X(d.t - m.delay), yy = Y(d.v[i] || 0); if (j) c.lineTo(xx, yy); else c.moveTo(xx, yy); });
                c.stroke();
            });
            if (m.reach) { c.fillStyle = '#fde68a'; c.beginPath(); c.arc(X(m.reach.t), Y(m.reach.v), 3.5, 0, TAU); c.fill(); c.textAlign = 'left'; c.fillText(`${(m.reach.t * 1000).toFixed(0)} мс`, X(m.reach.t) + 5, Y(m.reach.v) + 10); }
        }
        let codeState = '';
        function hud() {
            if (!m) return;
            const tm = m.t - m.delay;
            reads.time.textContent = tm < 0 ? (tm).toFixed(3) : tm.toFixed(3);
            reads.phase.textContent = m.over ? 'дууссан' : !running ? 'бэлэн' : tm < 0 ? '5 с хүлээлт' : paused ? 'түр зогссон' : `${$('[data-sm="speed"]').value}× удаашруулсан`;
            reads.status.textContent = m.result || (running ? (paused ? 'Түр зогссон' : m.contact ? '💥 Түлхэлцэж байна' : 'Тулаан явагдаж байна') : 'Бэлэн — ▶ тулаан, 🏁 хурдны тест');
            const B = m.bots, cell = f => B.map(f).concat(B.length < 2 ? ['—'] : []);
            const row = (name, f, tip = '') => `<tr${tip ? ` data-tip="${tip}"` : ''}><td>${name}</td>${cell(f).map(v => `<td>${v}</td>`).join('')}</tr>`;
            const irTxt = b => IR.map(s => b.ir[s.id] != null ? `<b>${Math.round(b.ir[s.id] * 100)}</b>` : '·').join(' ');
            reads.bots.innerHTML = row('Тактик', b => b.brain.tactic === 'test' ? 'тест' : TACTICS[b.brain.tactic].label)
                + row('Удирдл.', b => b.brain.ctrl.toUpperCase())
                + row('Төлөв', b => STATE_MN[b.brain.state] || b.brain.state)
                + row('v м/с', b => Math.hypot(b.vx, b.vy).toFixed(2))
                + row('ω р/с', b => b.w.toFixed(1))
                + row('I А', b => b.tm.map(t => Math.round(Math.abs(t) / m.p.kt)).join('/'), 'Мотор тус бүрийн гүйдэл: зүүн / баруун')
                + row('duty %', b => b.u.map(u => Math.round(u * 100)).join('/'))
                + row('IR см', b => irTxt(b), 'FL FC FR L R (2 мс хоцролттой), · = юу ч алга')
                + row('Шугам', b => LINE.map((_, i) => b.lineNow[i] ? '◻' : '▪').join(''), 'Булангийн мэдрэгч: ◻ цагаан хүрээ')
                + row('Өргөгдсөн', b => b.lift ? `−${Math.round(b.lift * 100)}%` : '—', 'Өрсөлдөгчийн ир доогуур орсон үед зүтгэх хүч буурна')
                + row('IMU °', b => { const u = b.brain.imu; return `${(u.pitch * R2D).toFixed(0)}/${(u.roll * R2D).toFixed(0)}${u.lifted ? ' ⛏' : ''}`; }, 'ICM-42688: pitch / roll (⛏ = өргөгдсөнийг илрүүлэв, 8°-аас их 40 мс)')
                + row('Цохилт', b => { const x = b.brain.imu.hit; return x && m.t - x.t < 0.5 ? `${x.g.toFixed(0)} g ${Math.round(x.from * R2D)}°` : '—'; }, 'Дугуй хийгээгүй хурдатгал (> 3 g) ба хаанаас ирсэн: 0° урд, +90° зүүн')
                + row('Gyro bias', b => b.brain.imu.done ? `${(b.brain.imu.bias * R2D).toFixed(2)} °/с` : '…', '5 с хүлээлтийн эхний 0.5 с-д хэмжиж хасна')
                + row('Гулсалт', b => Math.max(Math.abs(b.slip[0]), Math.abs(b.slip[1])).toFixed(2), 'Дугуйн гадаргуу ба газрын хурдны зөрүү, м/с')
                + row('Odo алд.', b => `${Math.round(Math.hypot(b.brain.est.x - b.x, b.brain.est.y - b.y) * 1000)} мм`, 'Роботын тооцоолсон байрлалын алдаа');
            const a = B[0].brain, st = a.state;
            const key = st + (st === 'SEARCH' ? a.tactic : '');
            if (key !== codeState) {
                codeState = key; const L = STATE_LINES[st] || {};
                codeOn('loop', running && !m.over ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : []);
                codeOn('tactic', st === 'SEARCH' ? [SEARCH_LINE[a.tactic]] : L.tactic || []);
                codeOn('edge', L.edge || (st === 'SEARCH' ? [1, 2, 3, 5] : []));
                codeOn(a.ctrl === 'pid' ? 'pid' : 'lqr', running ? [1, 2, 3, 4, 5, 6, 7] : []); codeOn(a.ctrl === 'pid' ? 'lqr' : 'pid', []);
            }
            while (logShown < m.log.length) { const l = m.log[logShown++]; addLog(l.text, l.tone, l.t - m.delay); }
        }
        function tick(now) {
            if (disposed) return;
            frame = requestAnimationFrame(tick);
            if (hidden) { last = 0; return; }
            const dt = last ? Math.min((now - last) / 1000, 0.1) : 0; last = now;
            if (m && running && !paused && !m.over && !document.hidden) {
                const waiting = m.t < m.delay, rate = waiting ? 2 : +$('[data-sm="speed"]').value || 0.1;
                simAcc += dt * rate;
                let n = 0;
                while (simAcc >= PHYS.dt && !m.over && n < 40000) { stepMatch(m); simAcc -= PHYS.dt; n++; }
                if (m.over) running = false;
            }
            hud(); draw(); if (chart.offsetParent !== null) drawChart();
        }

        config(); resize();
        addLog('Mega Sumo: Ø1.5 м талбай (хар, 5 см цагаан хүрээ), 20×20 см · 3 кг хоёр робот. Хос резин дугуй Ø4×4 см, доош татах соронз 40 кг, Maxon 12 000 rpm + араа. IR 3 талдаа (2 мс), шугам мэдрэгч 4 буланд. ▶ тулаан, 🏁 хурдны тест, 🧪 бүх тактикийг турших.', 'note');
        addLog(`ⓘ Удирдлага STM32G474: 1 кГц, PID эсвэл LQR (K = [${LQR.K.map(k => k.toFixed(1)).join(', ')}], Риккати ${LQR.iterations} алхам) → момент → duty, гулсалт ба гүйдлийн хязгаартай.`, 'note');
        frame = requestAnimationFrame(tick);
        return {
            show(v) { hidden = !v; if (v) resize(); },
            destroy() { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); events.abort(); if (tour) tour.cancel(); },
            advance(sec) { if (!m) return; for (let i = 0; i < sec / PHYS.dt && !m.over; i++) stepMatch(m); },
            click(sel) { const el = pane.querySelector(sel); if (el) el.click(); },
            get match() { return m; },
            get cfg() { return cfg; }
        };
    }

    window.RobotLabSumo = {mount, RING, BOT, DEFAULTS, PHYS, SENS, IR, LINE, TACTICS, STARTS, TARGET, PID, LQR, hw, motorTorque, teeth, straightRun, bestGear, requiredMs,
        lqrGains, rayBox, collide, edgeRoom, edgeSpeed, lem, startPoses, createMatch, stepMatch, runMatch, tournament, think, drive, firmware, lineState,
        IMU, imuStep, turnTo, createBrain};
}());
