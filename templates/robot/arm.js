/* Robot Lab · Robot arm (3, 4 or 5 axes) that writes text in a handwriting font on A4 / A3 paper, in 3D.
   Loaded by robot.js the first time the "Robot arm" tab is opened. Units: millimetres, radians. */
(function () {
    'use strict';
    const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

    const PAPER = {A4: {w: 210, h: 297}, A3: {w: 297, h: 420}};
    const LINK_RANGE = [40, 500];
    // Link ratios of a KUKA KR-series arm (A1 height : upper arm : forearm : wrist ≈ 400 : 560 : 515 : 90) plus a 70 mm pen holder
    const KUKA = {base: 0.714, upper: 1, fore: 0.92, wrist: 0.16, tool: 70};
    const kukaLinks = (axes, upper = 290) => { const L = [KUKA.base * upper, upper, KUKA.fore * upper].map(Math.round); if (axes > 3) L.push(Math.round(KUKA.wrist * upper + KUKA.tool)); return L; };
    const DEFAULT_LINKS = {3: kukaLinks(3), 4: kukaLinks(4), 5: kukaLinks(5)};
    const LINK_NAMES = ['L1 · суурийн өндөр (мөр хүртэл)', 'L2 · мөр → тохой', 'L3 · тохой → бугуй', 'L4 · бугуй → үзгийн үз'];
    const JOINT_NAMES = ['J1 · суурь (эргэх)', 'J2 · мөр', 'J3 · тохой', 'J4 · бугуй (үзэг босоо)', 'J5 · бугуй эргэх'];
    const JOINT_RANGE = [[-170, 170], [-20, 175], [-175, 5], [-200, 90], [-180, 180]];
    const PEN_UP = 12, MARGIN = 15;
    // motion limits: speed mm/s, acceleration mm/s², S-curve window mm, joint speed rad/s
    const LIMITS = {
        draw: {v: 40, a: 900, smooth: 3},      // pen on the paper
        hop: {v: 140, a: 1200, smooth: 12},    // pen lifted
        lift: 50, ds: 0.25, round: 4,          // vertical speed, path resolution, hop corner radius (mm)
        joint: [120, 120, 150, 240, 720].map(d => d * D2R),   // joint speed, rad/s
        jointAcc: [15, 15, 20, 30, 50]                       // joint acceleration, rad/s²
    };

    // ---------- Kinematics ----------
    function makeArm(axes, links) {
        axes = [3, 4, 5].includes(+axes) ? +axes : 4;
        const n = axes === 3 ? 3 : 4, src = links && links.length >= n ? links : DEFAULT_LINKS[axes];
        return {axes, L: Array.from({length: n}, (_, i) => clamp(+src[i] || DEFAULT_LINKS[axes][i], ...LINK_RANGE))};
    }
    // joint positions base → shoulder → elbow → wrist (→ pen tip for 4/5 axes); the robot faces +y at J1 = 0
    function fk(arm, q) {
        const [L1, L2, L3, L4 = 0] = arm.L, hx = Math.sin(q[0]), hy = Math.cos(q[0]);
        const P = (r, z) => ({x: hx * r, y: hy * r, z});
        const a2 = q[1], a3 = a2 + q[2], a4 = a3 + (q[3] || 0);
        const r1 = L2 * Math.cos(a2), z1 = L1 + L2 * Math.sin(a2), r2 = r1 + L3 * Math.cos(a3), z2 = z1 + L3 * Math.sin(a3);
        const pts = [{x: 0, y: 0, z: 0}, {x: 0, y: 0, z: L1}, P(r1, z1), P(r2, z2)];
        if (arm.axes > 3) pts.push(P(r2 + L4 * Math.cos(a4), z2 + L4 * Math.sin(a4)));
        return pts;
    }
    // Inverse kinematics, elbow up. 4/5 axes keep the pen vertical (J4 = −90° − J2 − J3); J5 turns the pen along the stroke.
    function ik(arm, p, roll = 0) {
        const [L1, L2, L3, L4 = 0] = arm.L;
        const yaw = Math.atan2(p.x, p.y), r = Math.hypot(p.x, p.y);
        const dx = r, dz = (arm.axes === 3 ? p.z : p.z + L4) - L1;
        const lo = Math.abs(L2 - L3) + 1e-6, hi = L2 + L3 - 1e-6;
        let D = Math.hypot(dx, dz);
        const ok = D >= lo && D <= hi;
        D = clamp(D, lo, hi);
        const inner = Math.acos(clamp((L2 * L2 + L3 * L3 - D * D) / (2 * L2 * L3), -1, 1));
        const a2 = Math.atan2(dz, dx) + Math.acos(clamp((L2 * L2 + D * D - L3 * L3) / (2 * L2 * D), -1, 1)), q3 = -(Math.PI - inner);
        const q = [yaw, a2, q3];
        if (arm.axes > 3) q.push(-Math.PI / 2 - (a2 + q3));
        if (arm.axes > 4) q.push(roll);
        return {q, ok: ok && q.every((v, i) => v * R2D >= JOINT_RANGE[i][0] - 1e-6 && v * R2D <= JOINT_RANGE[i][1] + 1e-6)};
    }
    // Comfortable reach on the table (pen down and lifted), and where the sheet goes in front of the robot.
    function reach(arm) {
        const [L1, L2, L3, L4 = 0] = arm.L, tool = arm.axes === 3 ? 0 : L4;
        const dz = Math.max(Math.abs(tool - L1), Math.abs(tool + PEN_UP - L1)), hi = (L2 + L3) * 0.96, lo = Math.abs(L2 - L3) * 1.08 + 10;
        return {rMax: Math.sqrt(Math.max(0, hi * hi - dz * dz)), rMin: Math.sqrt(Math.max(0, lo * lo - (tool - L1) * (tool - L1)))};
    }
    function placePaper(arm, size, landscape) {
        const s = PAPER[size] || PAPER.A4, w = landscape ? s.h : s.w, h = landscape ? s.w : s.h, R = reach(arm);
        const y0 = Math.max(R.rMin + 15, 60), far = Math.hypot(w / 2, y0 + h);
        return {size, landscape: !!landscape, w, h, x0: -w / 2, y0, far, rMax: R.rMax, fits: far <= R.rMax};
    }

    // ---------- Text → single pen strokes (handwriting font → bitmap → Zhang–Suen thinning → traced lines) ----------
    function thin(img, w, h) {
        const del = [];
        for (let changed = true; changed;) {
            changed = false;
            for (let step = 0; step < 2; step++) {
                del.length = 0;
                for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
                    const i = y * w + x; if (!img[i]) continue;
                    const p2 = img[i - w], p3 = img[i - w + 1], p4 = img[i + 1], p5 = img[i + w + 1], p6 = img[i + w], p7 = img[i + w - 1], p8 = img[i - 1], p9 = img[i - w - 1];
                    const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (B < 2 || B > 6) continue;
                    const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2); if (A !== 1) continue;
                    if (step === 0 ? (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) : (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0)) del.push(i);
                }
                if (del.length) { changed = true; for (const i of del) img[i] = 0; }
            }
        }
        return img;
    }
    function trace(img, w, h) {
        const seen = new Uint8Array(w * h), out = [];
        const nbs = i => { const x = i % w, y = (i / w) | 0, r = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && img[yy * w + xx]) r.push(yy * w + xx); } return r; };
        const walk = s => {
            const path = [s]; seen[s] = 1;
            for (let cur = s; ;) {
                const n = nbs(cur).filter(j => !seen[j]); if (!n.length) break;
                const cx = cur % w, cy = (cur / w) | 0;
                n.sort((a, b) => (Math.abs(a % w - cx) + Math.abs(((a / w) | 0) - cy)) - (Math.abs(b % w - cx) + Math.abs(((b / w) | 0) - cy)));   // 4-neighbours first
                cur = n[0]; seen[cur] = 1; path.push(cur);
            }
            return path;
        };
        for (let i = 0; i < w * h; i++) if (img[i] && !seen[i] && nbs(i).length === 1) out.push(walk(i));   // start at line ends
        for (let i = 0; i < w * h; i++) if (img[i] && !seen[i]) out.push(walk(i));                          // loops (o, a, …)
        return out.filter(p => p.length >= 3).map(p => p.map(i => ({x: i % w, y: (i / w) | 0})));
    }
    function segDist(px, py, ax, ay, bx, by) { const vx = bx - ax, vy = by - ay, t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1); return Math.hypot(px - ax - vx * t, py - ay - vy * t); }
    function simplify(pts, tol) {
        if (pts.length < 3) return pts.slice();
        let worst = 0, at = 0; const a = pts[0], b = pts[pts.length - 1];
        for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y); if (d > worst) { worst = d; at = i; } }
        return worst <= tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
    }
    const smooth3 = p => p.map((q, i) => i === 0 || i === p.length - 1 ? q : {x: (p[i - 1].x + 2 * q.x + p[i + 1].x) / 4, y: (p[i - 1].y + 2 * q.y + p[i + 1].y) / 4});

    // ---------- Writing order: each connected part of a word is ONE continuous pen stroke in the writing direction ----------
    // The skeleton of a part becomes a tree (BFS from its first point). A depth-first walk writes the short side branches
    // (teeth, hooks) first and goes back over them like a hand does; the branch that reaches furthest is written last.
    // Small separate parts (dots, accents) are written as soon as the letter they belong to is finished — never after the word.
    function writeOrder(img, w, h, dir = 'right', spur = 3) {
        const N = w * h, prog = dir === 'down' ? (i => (i / w) | 0) : (i => i % w), side = dir === 'down' ? (i => i % w) : (i => (i / w) | 0);
        const nbs = i => { const x = i % w, out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, j = i + dy * w + dx; if (xx < 0 || xx >= w || j < 0 || j >= N || !img[j]) continue; out.push(j); } return out; };
        const comp = new Int32Array(N).fill(-1), parent = new Int32Array(N).fill(-1), size = new Int32Array(N), maxP = new Int32Array(N), parts = [];
        for (let s = 0; s < N; s++) {
            if (!img[s] || comp[s] >= 0) continue;
            const list = [s]; comp[s] = parts.length;
            for (let k = 0; k < list.length; k++) for (const j of nbs(list[k])) if (comp[j] < 0) { comp[j] = parts.length; list.push(j); }
            // start where the hand starts: the end point that comes first in the writing direction
            let start = -1;
            for (const i of list) { const deg = nbs(i).length; if (deg <= 1 && (start < 0 || prog(i) < prog(start) || (prog(i) === prog(start) && side(i) < side(start)))) start = i; }
            if (start < 0) for (const i of list) if (start < 0 || prog(i) < prog(start)) start = i;
            // BFS tree (shortest pixel paths), then subtree size and furthest progress
            const order = [start]; parent[start] = start;
            for (let k = 0; k < order.length; k++) for (const j of nbs(order[k])) if (parent[j] < 0) { parent[j] = order[k]; order.push(j); }
            const kids = new Map();
            for (const i of order) { size[i] = 1; maxP[i] = prog(i); }
            for (let k = order.length - 1; k > 0; k--) { const i = order[k], p = parent[i]; size[p] += size[i]; if (maxP[i] > maxP[p]) maxP[p] = maxP[i]; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(i); }
            const sorted = i => {   // at a junction, 1–2 pixel stubs are thinning noise; a single continuation is always followed
                let k = kids.get(i) || [];
                if (k.length > 1) { const big = k.filter(c => size[c] >= spur); k = big.length ? big : [k.reduce((a, c) => size[c] > size[a] ? c : a)]; }
                return k.slice().sort((a, b) => maxP[a] - maxP[b] || size[a] - size[b]);
            };
            // depth-first: side branches out and back, the main stroke last; returning pixels are kept only if more writing follows
            const path = [start], stack = [{i: start, k: sorted(start), n: 0}];
            let back = [];
            while (stack.length) {
                const top = stack[stack.length - 1];
                if (top.n < top.k.length) { const c = top.k[top.n++]; if (back.length) { path.push(...back); back = []; } path.push(c); stack.push({i: c, k: sorted(c), n: 0}); }
                else { stack.pop(); if (stack.length) back.push(stack[stack.length - 1].i); }
            }
            const pts = path.map(i => ({x: i % w, y: (i / w) | 0, p: prog(i)}));
            if (pts.length === 1) pts.push({x: pts[0].x + 0.5, y: pts[0].y + 0.5, p: pts[0].p});   // a dot
            let lo = Infinity; for (const i of list) lo = Math.min(lo, prog(i));
            parts.push({pts, minP: lo, maxP: maxP[start], size: list.length});
        }
        parts.sort((a, b) => a.minP - b.minP);
        const used = parts.map(() => false), out = [];
        parts.forEach((A, i) => {
            if (used[i]) return;
            used[i] = true;
            const inner = [];
            for (let k = i + 1; k < parts.length; k++) if (!used[k] && parts[k].maxP <= A.maxP && parts[k].size * 2 < A.size) { inner.push(parts[k]); used[k] = true; }
            inner.sort((a, b) => a.maxP - b.maxP);
            let from = 0;
            for (const B of inner) {   // break the main stroke right after it has passed the small part, write that part, come back
                let idx = from;
                while (idx < A.pts.length - 1 && A.pts[idx].p <= B.maxP + 1) idx++;
                if (idx > from) { out.push(A.pts.slice(from, idx + 1)); from = idx; }
                out.push(B.pts);
            }
            if (A.pts.length - from >= 2 || !out.length) out.push(A.pts.slice(from));
        });
        return out.filter(s => s.length >= 2).map(s => s.map(({x, y}) => ({x, y})));
    }

    // Cyrillic → Mongolian script, letter by letter (approximate: the classical spelling differs — type in Mongolian script for exact text)
    const CYR2MONG = {а: 'ᠠ', э: 'ᠡ', и: 'ᠢ', й: 'ᠢ', ы: 'ᠢ', ь: 'ᠢ', о: 'ᠣ', у: 'ᠤ', ө: 'ᠥ', ү: 'ᠦ', н: 'ᠨ', б: 'ᠪ', п: 'ᠫ', х: 'ᠬ', г: 'ᠭ', м: 'ᠮ', л: 'ᠯ', с: 'ᠰ', ш: 'ᠱ', т: 'ᠲ', д: 'ᠳ', ч: 'ᠴ', ж: 'ᠵ', з: 'ᠵ', я: 'ᠶᠠ', е: 'ᠶᠡ', ё: 'ᠶᠣ', ю: 'ᠶᠦ', р: 'ᠷ', в: 'ᠸ', ц: 'ᠼ', ф: 'ᠹ', к: 'ᠺ', щ: 'ᠱ', ъ: '', '.': '᠃', ',': '᠂'};
    function toMongolScript(text) {
        let n = 0;
        const out = String(text).replace(/[А-ЯЁӨҮа-яёөү.,]/g, c => { const m = CYR2MONG[c.toLowerCase()]; if (m == null) return c; if (/[^.,]/.test(c)) n++; return m; });
        return {text: out, converted: n};
    }

    const FONTS = {
        mongol: {family: 'Noto Sans Mongolian', css: 'Noto+Sans+Mongolian', sample: 'ᠮᠣᠩᠭᠣᠯ', stack: '"Noto Sans Mongolian", "Mongolian Baiti", "Menksoft Qagan", sans-serif'},
        cyr: {family: 'Bad Script', css: 'Bad+Script', sample: 'аӨөҮү', stack: '"Bad Script", "Segoe Script", "Brush Script MT", cursive'}
    };
    const fontPromises = {};
    function loadFont(script) {   // Mongolian script: Noto Sans Mongolian (joined letters, proper shaping); Cyrillic: Bad Script cursive
        const F = FONTS[script];
        if (fontPromises[script]) return fontPromises[script];
        if (typeof document === 'undefined') return Promise.resolve(false);
        if (!document.querySelector(`link[data-arm-font="${script}"]`)) {
            const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.armFont = script;
            l.href = `https://fonts.googleapis.com/css2?family=${F.css}&display=swap`; document.head.append(l);
        }
        fontPromises[script] = Promise.race([document.fonts ? document.fonts.load(`48px "${F.family}"`, F.sample).then(f => f.length > 0) : Promise.resolve(false), new Promise(r => setTimeout(() => r(false), 3000))]).catch(() => false);
        return fontPromises[script];
    }
    const pixelsToStrokes = (cv, ctx, dir) => {
        const data = ctx.getImageData(0, 0, cv.width, cv.height).data, img = new Uint8Array(cv.width * cv.height);
        for (let i = 0; i < img.length; i++) img[i] = data[i * 4 + 3] > 110 ? 1 : 0;
        return writeOrder(thin(img, cv.width, cv.height), cv.width, cv.height, dir);
    };
    // script 'mongol': vertical columns, top → bottom, columns left → right; 'cyr': cursive lines left → right
    async function textToStrokes(text, paper, letter, script = 'mongol') {
        const hasFont = await loadFont(script), pxmm = 5, strokes = [], cv = document.createElement('canvas'), ctx = cv.getContext('2d', {willReadFrequently: true});
        const font = `${Math.round(letter * pxmm * (script === 'mongol' ? 1.3 : 1.7))}px ${FONTS[script].stack}`;
        let converted = 0;
        if (script === 'mongol') { const r = toMongolScript(text); text = r.text; converted = r.converted; }
        const pitch = letter * (script === 'mongol' ? 2.2 : 1.75), along = script === 'mongol' ? paper.h - 2 * MARGIN : paper.w - 2 * MARGIN;
        const across = script === 'mongol' ? paper.w - 2 * MARGIN : paper.h - 2 * MARGIN, max = Math.max(1, Math.floor(across / pitch));
        ctx.font = font;
        const lines = [];
        for (const para of String(text).replace(/\r/g, '').split('\n')) {
            let cur = '';
            for (const word of para.split(/\s+/).filter(Boolean)) {
                const t = cur ? cur + ' ' + word : word;
                if (ctx.measureText(t).width <= along * pxmm || !cur) cur = t; else { lines.push(cur); cur = word; }
            }
            lines.push(cur);
        }
        const used = lines.slice(0, max);
        if (script === 'mongol') {
            cv.width = Math.ceil(pitch * pxmm * 2); cv.height = Math.ceil(along * pxmm) + 8;
            used.forEach((col, ci) => {
                if (!col.trim()) return;
                ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
                ctx.translate(cv.width / 2, 4); ctx.rotate(Math.PI / 2);   // horizontal Mongolian turned 90° clockwise = vertical writing
                ctx.font = font; ctx.fillStyle = '#000'; ctx.textBaseline = 'middle'; ctx.fillText(col, 0, 0);
                for (const p of pixelsToStrokes(cv, ctx, 'down')) {
                    const mm = smooth3(simplify(p, 0.6)).map(q => ({x: paper.x0 + MARGIN + (ci + 0.5) * pitch + (q.x - cv.width / 2) / pxmm, y: paper.y0 + paper.h - MARGIN - (q.y - 4) / pxmm}));
                    if (mm.length >= 2) strokes.push({line: ci, pts: mm});
                }
            });
        } else {
            cv.width = Math.ceil(along * pxmm) + 8; cv.height = Math.ceil(pitch * pxmm) + 8;
            used.forEach((line, li) => {
                if (!line.trim()) return;
                ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
                ctx.font = font; ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic'; ctx.fillText(line, 4, Math.round(pitch * pxmm * 0.72));
                for (const p of pixelsToStrokes(cv, ctx, 'right')) {
                    const mm = smooth3(simplify(p, 0.6)).map(q => ({x: paper.x0 + MARGIN + (q.x - 4) / pxmm, y: paper.y0 + paper.h - MARGIN - li * pitch - (q.y - 4) / pxmm}));
                    if (mm.length >= 2) strokes.push({line: li, pts: mm});
                }
            });
        }
        return {strokes, lines: used, truncated: lines.length > max, font: hasFont ? FONTS[script].family : 'system', converted, script};
    }
    // line by line, nearest stroke next (flipping a stroke when its other end is closer)
    function orderStrokes(strokes) {
        const out = [], byLine = new Map();
        for (const s of strokes) { if (!byLine.has(s.line)) byLine.set(s.line, []); byLine.get(s.line).push(s); }
        for (const line of [...byLine.keys()].sort((a, b) => a - b)) {
            const left = byLine.get(line);
            let cur = {x: -Infinity, y: left.reduce((m, s) => Math.max(m, s.pts[0].y), -Infinity)};
            while (left.length) {
                let best = 0, flip = false, bd = Infinity;
                left.forEach((s, i) => {
                    const a = s.pts[0], b = s.pts[s.pts.length - 1];
                    const da = isFinite(cur.x) ? Math.hypot(a.x - cur.x, a.y - cur.y) : a.x, db = isFinite(cur.x) ? Math.hypot(b.x - cur.x, b.y - cur.y) : b.x;
                    if (da < bd) { bd = da; best = i; flip = false; }
                    if (db < bd) { bd = db; best = i; flip = true; }
                });
                const s = left.splice(best, 1)[0], pts = flip ? s.pts.slice().reverse() : s.pts;
                out.push({line, pts}); cur = pts[pts.length - 1];
            }
        }
        return out;
    }
    // ---------- Motion planning: look-ahead, curvature and joint-speed limits, jerk-limited (S-curve) speed ----------
    const dist3 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const lerp3 = (a, b, t) => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t});
    const wrapPi = a => a - TAU * Math.round(a / TAU);
    // pen-up hops: every corner becomes a short Bézier arc, so the pen never has to stop or jerk at a kink
    function roundCorners(pts, r0) {
        const p = [];
        for (const v of pts) if (!p.length || dist3(p[p.length - 1], v) > 1e-6) p.push(v);
        if (p.length < 3) return p;
        const out = [p[0]];
        for (let i = 1; i < p.length - 1; i++) {
            const a = p[i - 1], v = p[i], b = p[i + 1], la = dist3(a, v), lb = dist3(v, b), r = Math.min(r0, la * 0.45, lb * 0.45);
            const P1 = lerp3(v, a, r / la), P2 = lerp3(v, b, r / lb);
            for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push({x: u * u * P1.x + 2 * u * t * v.x + t * t * P2.x, y: u * u * P1.y + 2 * u * t * v.y + t * t * P2.y, z: u * u * P1.z + 2 * u * t * v.z + t * t * P2.z}); }
        }
        out.push(p[p.length - 1]);
        return out;
    }
    // equal arc-length samples along a polyline
    function resample(pts, ds) {
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist3(pts[i - 1], pts[i]));
        const L = cum[cum.length - 1], n = Math.max(7, Math.ceil(L / ds) + 1), step = L / (n - 1);
        const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
        for (let i = 0, seg = 0; i < n; i++) {
            const s = i === n - 1 ? L : i * step;
            while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
            const d = cum[seg + 1] - cum[seg], f = d > 1e-12 ? clamp((s - cum[seg]) / d, 0, 1) : 0, a = pts[seg], b = pts[seg + 1];
            x[i] = a.x + (b.x - a.x) * f; y[i] = a.y + (b.y - a.y) * f; z[i] = a.z + (b.z - a.z) * f;
        }
        return {n, ds: step, len: L, x, y, z};
    }
    // One move (a pen-down stroke or a pen-up hop) with its time law: v²(s) from the limits, forward/backward
    // acceleration passes, then min-filter + box-filter (keeps every limit and makes acceleration continuous → bounded jerk).
    function buildMove(pts, kind, arm = null, rollFrom = 0, rollTo = 0) {
        const p = [];
        for (const v of pts) if (!p.length || dist3(p[p.length - 1], v) > 1e-6) p.push(v);
        if (p.length < 2) return null;
        const lim = LIMITS[kind], m = resample(p, LIMITS.ds), {n, ds, x, y, z} = m;
        const roll = new Float64Array(n), v2 = new Float64Array(n);
        if (kind === 'draw') {   // J5 sets the pen once per stroke, along the stroke's main direction (axial mean, a round pen is symmetric)
            let c2 = 0, s2 = 0;
            for (let i = 1; i < n; i++) { const dx = x[i] - x[i - 1], dy = y[i] - y[i - 1], th = Math.atan2(dy, dx), l = Math.hypot(dx, dy); c2 += l * Math.cos(2 * th); s2 += l * Math.sin(2 * th); }
            roll.fill(Math.atan2(s2, c2) / 2);
        } else for (let i = 0; i < n; i++) roll[i] = rollFrom + (rollTo - rollFrom) * i / (n - 1);
        for (let i = 0; i < n; i++) {
            let vmax = lim.v;
            if (kind === 'hop') { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), d = Math.hypot(x[b] - x[a], y[b] - y[a], z[b] - z[a]) || 1, h = Math.hypot(x[b] - x[a], y[b] - y[a]) / d; vmax = LIMITS.lift + (lim.v - LIMITS.lift) * h * h; }
            v2[i] = vmax * vmax;
        }
        for (let i = 1; i < n - 1; i++) {   // curvature: centripetal acceleration v²·κ ≤ a
            const ax = x[i] - x[i - 1], ay = y[i] - y[i - 1], az = z[i] - z[i - 1], bx = x[i + 1] - x[i], by = y[i + 1] - y[i], bz = z[i + 1] - z[i];
            const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
            if (la < 1e-9 || lb < 1e-9) { v2[i] = 0; continue; }
            const kappa = Math.acos(clamp((ax * bx + ay * by + az * bz) / (la * lb), -1, 1)) / ds;
            if (kappa > 1e-9) v2[i] = Math.min(v2[i], lim.a / kappa);
        }
        let unreachable = 0, a = lim.a;
        const rate = [0, 0, 0, 0, 0];   // max |dq_j/ds|, rad/mm
        if (arm) for (let i = 0, qp = null; i < n; i++) {   // joint speed: |Δq_j| / Δt ≤ ω_max,j  (IK at every sample)
            const r = ik(arm, {x: x[i], y: y[i], z: z[i]}, roll[i]);
            if (!r.ok) unreachable++;
            if (qp) for (let j = 0; j < r.q.length; j++) { const dq = Math.abs(r.q[j] - qp[j]); rate[j] = Math.max(rate[j], dq / ds); if (dq > 1e-12) { const vv = (LIMITS.joint[j] * ds / dq) ** 2; if (vv < v2[i]) v2[i] = vv; if (vv < v2[i - 1]) v2[i - 1] = vv; } }
            qp = r.q;
        }
        rate.forEach((r, j) => { if (r > 1e-12) a = Math.min(a, LIMITS.jointAcc[j] / r); });   // joint acceleration: |q̈_j| ≈ |dq_j/ds|·a ≤ α_max,j
        v2[0] = v2[n - 1] = 0;
        const step = 2 * a * ds;
        for (let i = 1; i < n; i++) v2[i] = Math.min(v2[i], v2[i - 1] + step);
        for (let i = n - 2; i >= 0; i--) v2[i] = Math.min(v2[i], v2[i + 1] + step);
        const w = Math.min(Math.floor(lim.smooth / (2 * ds)), Math.floor((n - 2) / 3));
        if (w >= 1) {
            const e = new Float64Array(n), pre = new Float64Array(n + 1);
            for (let i = 0; i < n; i++) { let mn = Infinity; for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) if (v2[k] < mn) mn = v2[k]; e[i] = mn; pre[i + 1] = pre[i] + mn; }
            for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n - 1, i + w); v2[i] = (pre[b + 1] - pre[a]) / (b - a + 1); }
        }
        const v = new Float64Array(n), t = new Float64Array(n);
        for (let i = 0; i < n; i++) v[i] = Math.sqrt(Math.max(0, v2[i]));
        for (let i = 1; i < n; i++) { const s = v[i - 1] + v[i]; t[i] = t[i - 1] + (s > 1e-9 ? 2 * ds / s : Math.sqrt(4 * ds / a)); }
        return {kind, pen: kind === 'draw', n, ds, len: m.len, x, y, z, roll, v, t, dur: t[n - 1], acc: a, unreachable};
    }
    // pose and speed at time τ of a move (constant acceleration inside each sample step)
    function sampleMove(m, tau) {
        if (tau <= 0) return {x: m.x[0], y: m.y[0], z: m.z[0], roll: m.roll[0], v: 0};
        const e = m.n - 1;
        if (tau >= m.dur) return {x: m.x[e], y: m.y[e], z: m.z[e], roll: m.roll[e], v: 0};
        let lo = 0, hi = e;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (m.t[mid] <= tau) lo = mid; else hi = mid; }
        const i = lo, dt = tau - m.t[i], acc = (m.v[i + 1] ** 2 - m.v[i] ** 2) / (2 * m.ds), f = clamp((m.v[i] * dt + 0.5 * acc * dt * dt) / m.ds, 0, 1);
        return {x: m.x[i] + (m.x[i + 1] - m.x[i]) * f, y: m.y[i] + (m.y[i + 1] - m.y[i]) * f, z: m.z[i] + (m.z[i + 1] - m.z[i]) * f, roll: m.roll[i] + (m.roll[i + 1] - m.roll[i]) * f, v: Math.max(0, m.v[i] + acc * dt)};
    }
    // pen path: hop (lift → travel → lower, rounded) → draw → … → park. Starts wherever the pen is now.
    function planWriting(strokes, home, arm = null, start = home) {
        const moves = [];
        let cur = start, roll = start.roll || 0, t = 0, unreachable = 0;
        const add = m => { if (!m) return; m.t0 = t; t += m.dur; unreachable += m.unreachable; moves.push(m); };
        const up = a => ({x: a.x, y: a.y, z: Math.max(a.z, PEN_UP)});
        strokes.forEach((s, si) => {
            const pts = s.pts.map(p => ({x: p.x, y: p.y, z: 0})), draw = buildMove(pts, 'draw', arm);
            if (!draw) return;
            add(buildMove(roundCorners([cur, up(cur), up(pts[0]), pts[0]], LIMITS.round), 'hop', arm, roll, draw.roll[0]));
            draw.stroke = si; add(draw);
            cur = pts[pts.length - 1]; roll = draw.roll[draw.n - 1];
        });
        add(buildMove(roundCorners([cur, up(cur), {x: home.x, y: home.y, z: home.z}], LIMITS.round), 'hop', arm, roll, 0));
        return {moves, total: t, inkLen: moves.reduce((s, m) => s + (m.pen ? m.len : 0), 0), unreachable};
    }
    // joint-space move with a minimum-jerk (quintic) time law — used to line the joints up before a Cartesian path
    const minJerk = s => { s = clamp(s, 0, 1); return s * s * s * (10 - 15 * s + 6 * s * s); };
    function jointMove(from, to) {
        const dur = Math.max(0.3, ...to.map((v, j) => 1.875 * Math.abs(v - from[j]) / LIMITS.joint[j]));
        return {kind: 'joint', pen: false, from: from.slice(), to: to.slice(), dur, len: 0, unreachable: 0};
    }

    // ---------- Mass model: aluminium tube links (size × density) + joint motors + pen ----------
    const G = 9.81, GEAR = 101;
    const ALU = 2700;   // kg/m³, aluminium 6061-T6
    // hollow rectangular tube b × h, wall t (mm) for an arm with L2 = 290 mm; scaled with the arm
    const SECTION = [{b: 90, h: 90, t: 4}, {b: 60, h: 50, t: 3}, {b: 45, h: 40, t: 2.5}, {b: 30, h: 30, t: 2}];
    const LINK_PARTS = ['L1 · багана', 'L2 · мөрний гар', 'L3 · шуу', 'L4 · бугуй'];
    // joint drive units: BLDC + harmonic drive 101:1 + MT6835 encoder; mass kg, rated output torque N·m, rotor inertia kg·m²,
    // viscous N·m·s/rad and Coulomb N·m friction at the output
    const MOTOR = [
        {m: 1.10, rated: 40, rotor: 2.0e-5, visc: 2.0, coul: 1.2},
        {m: 1.35, rated: 60, rotor: 2.0e-5, visc: 2.5, coul: 1.5},
        {m: 0.85, rated: 30, rotor: 1.2e-5, visc: 1.5, coul: 1.0},
        {m: 0.45, rated: 9, rotor: 5e-6, visc: 0.6, coul: 0.4},
        {m: 0.30, rated: 4, rotor: 4e-6, visc: 0.3, coul: 0.2}
    ];
    const TOOL = {len: 70, m: 0.08};   // pen holder + pen at the end of L4
    function massModel(arm, opt = {}) {
        const rho = opt.rho > 0 ? opt.rho : ALU, s = arm.L[1] / 290;
        const links = arm.L.map((L, i) => {
            const b = SECTION[i].b * s, h = SECTION[i].h * s, t = Math.max(1.5, SECTION[i].t * s);
            const al = i === 3 ? Math.max(0, L - TOOL.len) : L;           // the last 70 mm of L4 is the pen holder
            const area = b * h - (b - 2 * t) * (h - 2 * t), vol = area * al;   // mm², mm³
            return {name: LINK_PARTS[i], len: L, al, b, h, t, area, vol, m: rho * vol * 1e-9};
        });
        const motors = MOTOR.slice(0, arm.axes).map((M, j) => ({...M, m: opt.motors && opt.motors[j] > 0 ? +opt.motors[j] : M.m}));
        const tool = opt.tool > 0 ? +opt.tool : TOOL.m;
        return {rho, links, motors, tool, total: links.reduce((a, l) => a + l.m, 0) + motors.reduce((a, m) => a + m.m, 0) + tool};
    }
    // Point masses in the arm plane (r = horizontal distance from the J1 axis, z = height; mm) and how many joints carry them.
    function massPoints(arm, M, q) {
        const p = fk(arm, q), hd = {x: Math.sin(q[0]), y: Math.cos(q[0])};
        const rz = v => ({r: v.x * hd.x + v.y * hd.y, z: v.z});
        const [sh, el, wr] = [p[1], p[2], p[3]].map(rz), mid = (a, b, k = 0.5) => ({r: a.r + (b.r - a.r) * k, z: a.z + (b.z - a.z) * k});
        const L = M.links, out = [];
        const add = (name, m, at, carried, Iown = 0) => out.push({name, m, r: at.r, z: at.z, carried, Iown});
        add(L[0].name, L[0].m, {r: 0, z: arm.L[0] / 2}, 1, L[0].m * ((L[0].b / 1000) ** 2 + (L[0].h / 1000) ** 2) / 12);
        add('J2 мотор', M.motors[1].m, sh, 1, M.motors[1].m * 0.06 ** 2);
        add(L[1].name, L[1].m, mid(sh, el), 2, L[1].m * (L[1].len / 1000) ** 2 / 12);
        add('J3 мотор', M.motors[2].m, el, 2);
        add(L[2].name, L[2].m, mid(el, wr), 3, L[2].m * (L[2].len / 1000) ** 2 / 12);
        if (arm.axes > 3) {
            const tip = rz(p[4]), dir = {r: (tip.r - wr.r) / arm.L[3], z: (tip.z - wr.z) / arm.L[3]}, along = k => ({r: wr.r + dir.r * k, z: wr.z + dir.z * k});
            add('J4 мотор', M.motors[3].m, wr, 3);
            if (arm.axes > 4) add('J5 мотор', M.motors[4].m, along(30), 4);
            add(L[3].name, L[3].m, along(L[3].al / 2), 4, L[3].m * (L[3].al / 1000) ** 2 / 12);
            add('Үзэг + барьц', M.tool, along(arm.L[3] - TOOL.len / 2), 4);
        } else add('Үзэг + барьц', M.tool, wr, 3);
        return {pts: out, pivots: [{r: 0, z: 0}, sh, el, wr]};
    }
    // Gravity torque, inertia seen by each joint (incl. the rotor through the gear) and the weight each joint carries
    function dynamics(arm, M, q) {
        const n = arm.axes, {pts, pivots} = massPoints(arm, M, q);
        const tauG = new Array(n).fill(0), inertia = new Array(n).fill(0), force = new Array(n).fill(0);
        for (const k of pts) for (let j = 0; j < Math.min(n, 4); j++) {
            if (k.carried <= j) continue;
            force[j] += G * k.m;
            if (j === 0) inertia[0] += k.m * (k.r / 1000) ** 2 + k.Iown * (k.r ? 0 : 1);
            else {
                const P = pivots[j], dr = (k.r - P.r) / 1000, dz = (k.z - P.z) / 1000;
                tauG[j] += G * k.m * dr;                      // holding torque against gravity
                inertia[j] += k.m * (dr * dr + dz * dz) + k.Iown;
            }
        }
        if (n > 4) { inertia[4] = M.tool * 0.01 ** 2; force[4] = G * M.tool; }
        for (let j = 0; j < n; j++) inertia[j] += M.motors[j].rotor * GEAR * GEAR;
        return {tauG, inertia, force};
    }

    // ---------- Joint angle sensors: MT6835 21-bit magnetic absolute encoder on every joint axis ----------
    const ENC = {bits: 21, lsb: TAU / 2 ** 21};
    const encCounts = q => { const N = 2 ** ENC.bits, c = Math.round(q / ENC.lsb) % N; return c < 0 ? c + N : c; };

    // ---------- LQR: per joint, state x = [∫e, e, ė] (e = q − q_ref), acceleration-normalised so one design fits every joint ----------
    const LQR = {wn: 2 * Math.PI * 25, R: 1};
    LQR.Q = [LQR.wn ** 6, LQR.wn ** 4, LQR.wn ** 2];
    // discrete algebraic Riccati equation by iteration: P = Q + AᵀPA − AᵀPB (R + BᵀPB)⁻¹ BᵀPA,  K = (R + BᵀPB)⁻¹ BᵀPA
    function lqrGains(dt = 0.001, Q = LQR.Q, R = LQR.R) {
        const A = [[1, dt, dt * dt / 2], [0, 1, dt], [0, 0, 1]], B = [dt ** 3 / 6, dt * dt / 2, dt], I3 = [0, 1, 2];
        let P = I3.map(i => I3.map(j => i === j ? Q[i] : 0)), K = [0, 0, 0], it = 0;
        for (; it < 50000; it++) {
            const PA = P.map(r => I3.map(j => r[0] * A[0][j] + r[1] * A[1][j] + r[2] * A[2][j])), PB = P.map(r => r[0] * B[0] + r[1] * B[1] + r[2] * B[2]);
            const AtPB = I3.map(i => A[0][i] * PB[0] + A[1][i] * PB[1] + A[2][i] * PB[2]), s = R + B[0] * PB[0] + B[1] * PB[1] + B[2] * PB[2];
            let d = 0, nrm = 0;
            P = I3.map(i => I3.map(j => { const v = (i === j ? Q[i] : 0) + A[0][i] * PA[0][j] + A[1][i] * PA[1][j] + A[2][i] * PA[2][j] - AtPB[i] * AtPB[j] / s; d = Math.max(d, Math.abs(v - P[i][j])); nrm = Math.max(nrm, Math.abs(v)); return v; }));
            K = AtPB.map(v => v / s);
            if (d <= 1e-12 * nrm) break;
        }
        return {K, iterations: it + 1, A, B};
    }

    // ---------- Joint control loop (1 kHz): computed torque + LQR on the encoder, drives in torque mode (no hobby PWM servo) ----------
    // The controller's model of the arm is 10 % off (DRIVE.model) — LQR and its integral state absorb the rest.
    const DRIVE = {dt: 0.001, model: 0.9, velHz: 300, settle: 0.15};
    const LQR_HOLD = lqrGains(DRIVE.dt, [(TAU * 6) ** 6, (TAU * 6) ** 4, (TAU * 6) ** 2]);   // 6 Hz holding design
    function createDrives(q) { return {q: q.slice(), qd: q.map(() => 0), meas: q.map(v => Math.round(v / ENC.lsb) * ENC.lsb), vf: q.map(() => 0), integ: q.map(() => 0), ref: q.slice(), refd: q.map(() => 0), tau: q.map(() => 0), sat: 0, blend: 0}; }
    function controlStep(d, qr, arm, M, K, dt = DRIVE.dt, Kh = LQR_HOLD.K) {
        const n = qr.length, enc = d.q.map(v => Math.round(v / ENC.lsb) * ENC.lsb), alpha = 1 - Math.exp(-TAU * DRIVE.velHz * dt);
        const est = dynamics(arm, M, enc), plant = dynamics(arm, M, d.q);
        // moving reference → full-bandwidth LQR at once; standing still for a while → the soft holding LQR (no quantisation chatter)
        const moving = qr.some((v, j) => Math.abs(v - d.ref[j]) > 1e-9 || Math.abs(d.refd[j]) > 1e-6);
        d.blend = moving ? 1 : Math.max(0, d.blend - dt / DRIVE.settle);
        for (let j = 0; j < n; j++) {
            const mo = M.motors[j], qrd = (qr[j] - d.ref[j]) / dt, qrdd = (qrd - d.refd[j]) / dt;
            d.vf[j] += ((enc[j] - d.meas[j]) / dt - d.vf[j]) * alpha;          // velocity from the encoder, 300 Hz low-pass
            const e = enc[j] - qr[j], ed = d.vf[j] - qrd;
            const G = Kh.map((k, i) => k + (K[i] - k) * d.blend);             // gain scheduling: tracking ↔ holding
            d.integ[j] += G[0] * e * dt;                                        // integral kept in acceleration units → gain changes are bumpless
            const v = -(d.integ[j] + G[1] * e + G[2] * ed);
            let tau = DRIVE.model * (est.inertia[j] * (qrdd + v) + mo.visc * qrd + mo.coul * Math.tanh(qrd / 0.01) + est.tauG[j]);
            const lim = 2 * mo.rated;
            if (Math.abs(tau) > lim) { tau = Math.sign(tau) * lim; d.integ[j] -= G[0] * e * dt; d.sat++; }   // peak torque, anti wind-up
            const acc = (tau - mo.visc * d.qd[j] - mo.coul * Math.tanh(d.qd[j] / 0.01) - plant.tauG[j]) / plant.inertia[j];
            d.qd[j] += acc * dt; d.q[j] += d.qd[j] * dt;
            d.meas[j] = enc[j]; d.ref[j] = qr[j]; d.refd[j] = qrd; d.tau[j] = tau;
        }
        return d;
    }

    // ---------- STM32H743 firmware (copyable, one tab per file) ----------
    const FIRMWARE = [
        {file: 'main.c', about: 'Үндсэн програм: эхлүүлэлт, мэдрэгч шалгах, LQR тооцоолох, 1 кГц удирдлагын тасалдал, UART командын мөр.', code: String.raw`/* main.c — writing robot arm, STM32H743 master.
 * 1 kHz TIM6 interrupt: read the 5 joint encoders (MT6835, SPI) → sample the planned path → IK → mass model →
 * LQR + computed torque → torque set-points to the joint drives over CAN-FD (no hobby PWM servos).
 * Host (PC) sends strokes over USART3: "P x y" = point of the current stroke, "E" = end of stroke, "H" = home, "S" = stop. */
#include "robot_arm.h"
#include <stdio.h>
#include <string.h>

extern TIM_HandleTypeDef htim6;
extern UART_HandleTypeDef huart3;
void SystemClock_Config(void);
void MX_GPIO_Init(void); void MX_SPI1_Init(void); void MX_FDCAN1_Init(void);
void MX_TIM6_Init(void); void MX_USART3_UART_Init(void);

static Move queue[QLEN];                       /* ring of planned moves: main fills, the interrupt plays */
static volatile int q_head, q_tail;
static volatile float t_move;
static Pose hold, last_planned;
static float q_enc[5], q_ref_prev[5], qd_ref_prev[5];
volatile uint32_t fault;
volatile float pen_z_offset;                   /* pen force loop: paper height correction, mm */
static Pose stroke[MAX_PTS / 4];
static int ns;

static void Queue_Push(const Pose *pts, int n, int pen) {
    while ((q_head + 1) % QLEN == q_tail) __WFI();       /* wait for a free slot */
    Move *m = &queue[q_head];
    Move_Build(m, pts, n, pen);
    if (pen) Plan_Profile(m, V_DRAW, A_DRAW, S_DRAW);
    else     Plan_Profile(m, V_HOP, A_HOP, S_HOP);
    last_planned = m->p[m->n - 1];
    q_head = (q_head + 1) % QLEN;
}
static void Hop(Pose to) {                                /* lift → travel → lower, corners rounded by the planner */
    Pose a = last_planned, path[4] = { a, {a.x, a.y, fmaxf(a.z, PEN_UP_MM), a.roll}, {to.x, to.y, fmaxf(to.z, PEN_UP_MM), to.roll}, to };
    Pose r[4 * 9]; int n = Round_Corners(path, 4, CORNER_MM, r);
    Queue_Push(r, n, 0);
}
static void Command(const char *s) {
    float x, y;
    if (sscanf(s, "P %f %f", &x, &y) == 2) { if (ns < MAX_PTS / 4) stroke[ns++] = (Pose){x, y, 0, 0}; }
    else if (s[0] == 'E' && ns > 1) { stroke[0].roll = Stroke_Roll(stroke, ns); Hop(stroke[0]); Queue_Push(stroke, ns, 1); printf("OK %d\n", ns); ns = 0; }
    else if (s[0] == 'H') Hop(HOME_POSE);
    else if (s[0] == 'S') { __disable_irq(); q_tail = q_head; t_move = 0; __enable_irq(); last_planned = hold; printf("STOPPED\n"); }
}

int main(void) {
    HAL_Init(); SystemClock_Config();
    MX_GPIO_Init(); MX_SPI1_Init(); MX_FDCAN1_Init(); MX_TIM6_Init(); MX_USART3_UART_Init();

    Dyn_Init();                                           /* link masses from aluminium tube size × density */
    LQR_Init();                                           /* two gain sets from the Riccati equation */
    for (int j = 0; j < AXES; j++) {                      /* absolute encoders: no homing run, but each must answer */
        if (!Encoder_Angle(j, &q_enc[j])) { printf("ENCODER J%d FAIL\n", j + 1); Error_Handler(); }
        q_ref_prev[j] = q_enc[j]; qd_ref_prev[j] = 0; LQR_Reset(j, q_enc[j]);
    }
    Arm_FKPose(q_enc, &hold); last_planned = hold;
    Pen_Init(); Pen_Tare();
    Drive_Init(); Drive_Enable(1);
    HAL_TIM_Base_Start_IT(&htim6);
    const float *K = LQR_Gain();
    printf("READY axes=%d mass=%.2fkg K=[%.3g %.3g %.3g]\n", AXES, Dyn_TotalMass(), K[0], K[1], K[2]);

    char line[48]; int n = 0;
    for (;;) {
        Pen_Poll();                                       /* HX711 load cell, 80 Hz */
        if (queue[q_tail].pen && q_tail != q_head)        /* pen down: keep ~0.8 N on the paper */
            pen_z_offset = fminf(2.0f, fmaxf(-2.0f, pen_z_offset + 0.002f * (PEN_FORCE_N - Pen_ForceN())));
        uint8_t c;
        if (HAL_UART_Receive(&huart3, &c, 1, 0) == HAL_OK) {
            if (c == '\n' || n == (int)sizeof line - 1) { line[n] = 0; Command(line); n = 0; }
            else if (c != '\r') line[n++] = (char)c;
        }
        if (fault) { Drive_QuickStop(); printf("FAULT %08lx\n", (unsigned long)fault); Error_Handler(); }
    }
}

/* 1 kHz control loop */
void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *htim) {
    if (htim->Instance != TIM6) return;
    float q_ref[5] = {0}, tau_g[5], inertia[5];
    Pose p = hold;
    for (int j = 0; j < AXES; j++) if (!Encoder_Angle(j, &q_enc[j])) { fault |= FAULT_ENCODER(j); return; }
    if (q_tail != q_head) {
        Move *m = &queue[q_tail];
        if (Move_Sample(m, t_move, &p)) t_move += CTRL_DT;
        else { hold = p; q_tail = (q_tail + 1) % QLEN; t_move = 0; }
        if (m->pen) p.z -= pen_z_offset;
    }
    if (!Arm_IK(&p, q_ref)) { fault |= FAULT_REACH; return; }
    Dyn_Model(q_enc, tau_g, inertia);                     /* gravity torque + inertia at the measured pose */
    for (int j = 0; j < AXES; j++) {
        float qd = (q_ref[j] - q_ref_prev[j]) / CTRL_DT, qdd = (qd - qd_ref_prev[j]) / CTRL_DT;
        q_ref_prev[j] = q_ref[j]; qd_ref_prev[j] = qd;
        if (fabsf(q_enc[j] - q_ref[j]) > FOLLOW_ERR_MAX) fault |= FAULT_FOLLOW(j);
        Drive_Torque(j, LQR_Torque(j, q_enc[j], q_ref[j], qd, qdd, inertia[j], tau_g[j]));
    }
    Drive_Sync();                                         /* every drive applies its set-point at the same instant */
}

void Error_Handler(void) { __disable_irq(); Drive_QuickStop(); for (;;) {} }`},

        {file: 'robot_arm.h', about: 'Нийтлэг тохиргоо: геометр, хөнгөн цагаан хоолойн хэмжээ, моторын масс, хурдны хязгаар, LQR жин, функцүүд.', code: String.raw`/* robot_arm.h — configuration shared by every file (values match the simulator) */
#pragma once
#include "stm32h7xx_hal.h"
#include <math.h>
#include <stdint.h>

#define AXES        4                /* 3, 4 or 5 */
#define L1_MM     207.0f             /* base → shoulder (KUKA ratio 0.71 : 1 : 0.92 : 0.16 + tool) */
#define L2_MM     290.0f
#define L3_MM     267.0f
#define L4_MM     116.0f             /* wrist → pen tip; the last 70 mm is the pen holder */
#define TOOL_MM    70.0f
#define TOOL_KG     0.08f
#define PEN_UP_MM  12.0f
#define HOME_POSE  ((Pose){0.0f, 140.0f, 110.0f, 0.0f})

#define CTRL_HZ   1000
#define CTRL_DT   (1.0f / CTRL_HZ)
#define GEAR      101.0f             /* harmonic drive */
#define GRAV      9.81f
#define ALU_RHO   2700.0f            /* kg/m^3, aluminium 6061-T6 */

typedef struct { float b, h, t; } Section;                   /* hollow rectangular tube, mm, for L2 = 290 mm */
static const Section SECTION[4] = { {90, 90, 4}, {60, 50, 3}, {45, 40, 2.5f}, {30, 30, 2} };
typedef struct { float mass, rated, rotor, visc, coul; } MotorSpec;   /* kg, N·m, kg·m², N·m·s/rad, N·m */
static const MotorSpec MOTOR[5] = {
    {1.10f, 40.0f, 2.0e-5f, 2.0f, 1.2f}, {1.35f, 60.0f, 2.0e-5f, 2.5f, 1.5f}, {0.85f, 30.0f, 1.2e-5f, 1.5f, 1.0f},
    {0.45f,  9.0f, 5.0e-6f, 0.6f, 0.4f}, {0.30f,  4.0f, 4.0e-6f, 0.3f, 0.2f} };

/* motion limits */
#define V_DRAW 40.0f
#define A_DRAW 900.0f
#define S_DRAW 3.0f                  /* S-curve window, mm */
#define V_HOP 140.0f
#define A_HOP 1200.0f
#define S_HOP 12.0f
#define V_LIFT 50.0f
#define DS_MM 0.25f
#define CORNER_MM 4.0f
static const float W_MAX[5] = {2.094f, 2.094f, 2.618f, 4.189f, 12.566f};   /* joint speed, rad/s */
static const float ALPHA_MAX[5] = {15, 15, 20, 30, 50};                    /* joint acceleration, rad/s² */

/* LQR on [∫e, e, ė] per joint, Q = diag(ω⁶, ω⁴, ω²), R = 1: ω = 2π·25 Hz moving, 2π·6 Hz holding */
#define LQR_W_TRACK 157.08f
#define LQR_W_HOLD   37.70f
#define LQR_R        1.0f

#define FOLLOW_ERR_MAX   0.0087f     /* 0.5° */
#define PEN_FORCE_N      0.8f
#define FAULT_ENCODER(j) (1u << (j))
#define FAULT_FOLLOW(j)  (1u << (8 + (j)))
#define FAULT_REACH      (1u << 16)
#define FAULT_DRIVE(j)   (1u << (20 + (j)))

typedef struct { float x, y, z, roll; } Pose;
#define MAX_PTS 2048
#define QLEN    4
typedef struct { int n, k, pen; float ds; Pose p[MAX_PTS]; float v2[MAX_PTS], t[MAX_PTS]; } Move;

/* kinematics.c */ int Arm_IK(const Pose *p, float q[5]); void Arm_FK(const float q[5], float pts[5][3]); void Arm_FKPose(const float q[5], Pose *p);
/* dynamics.c */   void Dyn_Init(void); float Dyn_TotalMass(void); void Dyn_Model(const float q[5], float tau_g[5], float inertia[5]);
/* lqr.c */        void LQR_Design(float dt, float w, float r, float K[3]); void LQR_Init(void); const float *LQR_Gain(void);
                   void LQR_Reset(int j, float q); float LQR_Torque(int j, float q_enc, float q_ref, float qd_ref, float qdd_ref, float inertia, float tau_g);
/* planner.c */    float Stroke_Roll(const Pose *pts, int n); int Round_Corners(const Pose *in, int n, float r, Pose *out); void Move_Build(Move *m, const Pose *pts, int n, int pen);
                   void Plan_Profile(Move *m, float vmax, float acc, float smooth_mm); int Move_Sample(Move *m, float t, Pose *out);
/* mt6835.c */     int Encoder_Angle(int j, float *rad);
/* pen_hx711.c */  void Pen_Init(void); void Pen_Tare(void); void Pen_Poll(void); float Pen_ForceN(void);
/* can_drive.c */  void Drive_Init(void); void Drive_Enable(int on); void Drive_Torque(int j, float tau); void Drive_Sync(void); void Drive_QuickStop(void);
void Error_Handler(void);`},

        {file: 'kinematics.c', about: 'Урвуу/шулуун кинематик: elbow-up, үзэг босоо (J4), J5 зураасын чиглэл.', code: String.raw`/* kinematics.c — elbow-up IK with the pen kept vertical; the arm faces +y at J1 = 0 */
#include "robot_arm.h"

static const float JMIN[5] = {-2.967f, -0.349f, -3.054f, -3.491f, -3.142f};
static const float JMAX[5] = { 2.967f,  3.054f,  0.087f,  1.571f,  3.142f};

int Arm_IK(const Pose *p, float q[5]) {
    float yaw = atan2f(p->x, p->y), r = hypotf(p->x, p->y);
    float dz = (AXES == 3 ? p->z : p->z + L4_MM) - L1_MM, D = hypotf(r, dz);
    if (D > L2_MM + L3_MM - 1e-3f || D < fabsf(L2_MM - L3_MM) + 1e-3f) return 0;
    float inner = acosf((L2_MM * L2_MM + L3_MM * L3_MM - D * D) / (2 * L2_MM * L3_MM));
    q[0] = yaw;
    q[1] = atan2f(dz, r) + acosf((L2_MM * L2_MM + D * D - L3_MM * L3_MM) / (2 * L2_MM * D));
    q[2] = -(3.14159265f - inner);
    q[3] = -1.5707963f - (q[1] + q[2]);              /* pen vertical */
    q[4] = p->roll;                                   /* pen turned along the stroke */
    for (int j = 0; j < AXES; j++) if (q[j] < JMIN[j] || q[j] > JMAX[j]) return 0;
    return 1;
}

/* base, shoulder, elbow, wrist, pen tip (mm) */
void Arm_FK(const float q[5], float pts[5][3]) {
    float hx = sinf(q[0]), hy = cosf(q[0]), a2 = q[1], a3 = a2 + q[2], a4 = a3 + q[3];
    float r1 = L2_MM * cosf(a2), z1 = L1_MM + L2_MM * sinf(a2), r2 = r1 + L3_MM * cosf(a3), z2 = z1 + L3_MM * sinf(a3);
    float r3 = AXES > 3 ? r2 + L4_MM * cosf(a4) : r2, z3 = AXES > 3 ? z2 + L4_MM * sinf(a4) : z2;
    const float rz[5][2] = { {0, 0}, {0, L1_MM}, {r1, z1}, {r2, z2}, {r3, z3} };
    for (int i = 0; i < 5; i++) { pts[i][0] = hx * rz[i][0]; pts[i][1] = hy * rz[i][0]; pts[i][2] = rz[i][1]; }
}

void Arm_FKPose(const float q[5], Pose *p) {
    float pts[5][3]; Arm_FK(q, pts);
    p->x = pts[4][0]; p->y = pts[4][1]; p->z = pts[4][2]; p->roll = AXES > 4 ? q[4] : 0;
}`},

        {file: 'dynamics.c', about: 'Массын загвар: хоолойн хэмжээ × хөнгөн цагааны нягт + моторын жин → таталцлын момент, инерц.', code: String.raw`/* dynamics.c — link masses from aluminium tube size × density, plus motor and pen masses.
 * Gives every joint its gravity torque and the inertia it moves (arm + rotor reflected through the gear). */
#include "robot_arm.h"

static float link_m[4], link_al[4];

void Dyn_Init(void) {
    const float L[4] = {L1_MM, L2_MM, L3_MM, L4_MM - TOOL_MM}, s = L2_MM / 290.0f;
    for (int i = 0; i < 4; i++) {
        float b = SECTION[i].b * s, h = SECTION[i].h * s, t = fmaxf(1.5f, SECTION[i].t * s);
        float area = b * h - (b - 2 * t) * (h - 2 * t);              /* mm² */
        link_al[i] = L[i];
        link_m[i] = (i < 3 || AXES > 3) ? ALU_RHO * area * L[i] * 1e-9f : 0;   /* kg */
    }
}

float Dyn_TotalMass(void) {
    float m = TOOL_KG;
    for (int i = 0; i < 4; i++) m += link_m[i];
    for (int j = 0; j < AXES; j++) m += MOTOR[j].mass;
    return m;
}

typedef struct { float m, r, z, Iown; int carried; } MassPt;    /* r, z in mm; carried by joints 0 … carried−1 */

void Dyn_Model(const float q[5], float tau_g[5], float inertia[5]) {
    float a2 = q[1], a3 = a2 + q[2], a4 = a3 + (AXES > 3 ? q[3] : 0);
    float shr = 0, shz = L1_MM, elr = L2_MM * cosf(a2), elz = shz + L2_MM * sinf(a2);
    float wrr = elr + L3_MM * cosf(a3), wrz = elz + L3_MM * sinf(a3), dr = cosf(a4), dz = sinf(a4);
    MassPt p[9]; int n = 0;
    p[n++] = (MassPt){link_m[0], 0, L1_MM / 2, link_m[0] * 2 * 0.09f * 0.09f / 12, 1};
    p[n++] = (MassPt){MOTOR[1].mass, shr, shz, MOTOR[1].mass * 0.0036f, 1};
    p[n++] = (MassPt){link_m[1], (shr + elr) / 2, (shz + elz) / 2, link_m[1] * L2_MM * L2_MM * 1e-6f / 12, 2};
    p[n++] = (MassPt){MOTOR[2].mass, elr, elz, 0, 2};
    p[n++] = (MassPt){link_m[2], (elr + wrr) / 2, (elz + wrz) / 2, link_m[2] * L3_MM * L3_MM * 1e-6f / 12, 3};
    if (AXES > 3) {
        p[n++] = (MassPt){MOTOR[3].mass, wrr, wrz, 0, 3};
        if (AXES > 4) p[n++] = (MassPt){MOTOR[4].mass, wrr + 30 * dr, wrz + 30 * dz, 0, 4};
        p[n++] = (MassPt){link_m[3], wrr + link_al[3] / 2 * dr, wrz + link_al[3] / 2 * dz, link_m[3] * link_al[3] * link_al[3] * 1e-6f / 12, 4};
        p[n++] = (MassPt){TOOL_KG, wrr + (L4_MM - TOOL_MM / 2) * dr, wrz + (L4_MM - TOOL_MM / 2) * dz, 0, 4};
    } else p[n++] = (MassPt){TOOL_KG, wrr, wrz, 0, 3};

    const float pr[4] = {0, shr, elr, wrr}, pz[4] = {0, shz, elz, wrz};
    for (int j = 0; j < AXES; j++) { tau_g[j] = 0; inertia[j] = MOTOR[j].rotor * GEAR * GEAR; }
    for (int i = 0; i < n; i++) for (int j = 0; j < AXES && j < 4; j++) {
        if (p[i].carried <= j) continue;
        if (j == 0) { inertia[0] += p[i].m * p[i].r * p[i].r * 1e-6f + (p[i].r == 0 ? p[i].Iown : 0); continue; }
        float x = (p[i].r - pr[j]) * 1e-3f, y = (p[i].z - pz[j]) * 1e-3f;
        tau_g[j] += GRAV * p[i].m * x;                              /* N·m to hold the arm */
        inertia[j] += p[i].m * (x * x + y * y) + p[i].Iown;          /* kg·m² */
    }
    if (AXES > 4) inertia[4] += TOOL_KG * 1e-4f;
}`},

        {file: 'lqr.c', about: 'LQR: Риккатигаар 2 багц K (хөдлөхөд 25 Гц, зогсоход 6 Гц), зөөлөн шилжилт, хурдны шүүлтүүр, момент = Ĵ(q)(q̈ref − Kx) + үрэлт + таталцал.', code: String.raw`/* lqr.c — discrete LQR on the joint error, state x = [∫e, e, ė], e = q_enc − q_ref.
 * The model is acceleration-normalised (ë = v), so one gain vector suits every joint; the real torque is
 * τ = Ĵ(q)·(q̈_ref + v) + b·q̇_ref + f_c·tanh(q̇_ref/0.01) + τ_g(q),  v = −K·x  (computed torque + LQR).
 * Two designs: 25 Hz while the reference moves, 6 Hz while holding — the stiff gains would turn single
 * encoder counts into torque chatter at standstill. The integral is kept in acceleration units, so the
 * switch (150 ms blend) is bumpless. Velocity comes from the encoder through a 300 Hz low-pass. */
#include "robot_arm.h"

static float K_track[3], K_hold[3];
static struct { float integ, prev, vel, blend; } js[5];

/* Riccati iteration for Q = diag(ω⁶, ω⁴, ω²), R = r; converges in ~120 (25 Hz) / ~500 (6 Hz) steps */
void LQR_Design(float dt, float w, float r, float K[3]) {
    const double A[3][3] = { {1, dt, dt * dt / 2}, {0, 1, dt}, {0, 0, 1} };
    const double B[3] = { (double)dt * dt * dt / 6, (double)dt * dt / 2, dt };
    const double Q[3] = { pow(w, 6), pow(w, 4), (double)w * w };
    double P[3][3] = { {Q[0], 0, 0}, {0, Q[1], 0}, {0, 0, Q[2]} };
    for (int it = 0; it < 50000; it++) {
        double PA[3][3], PB[3], AtPB[3], s = r, d = 0, nrm = 0, Pn[3][3];
        for (int i = 0; i < 3; i++) {
            PB[i] = P[i][0] * B[0] + P[i][1] * B[1] + P[i][2] * B[2];
            for (int j = 0; j < 3; j++) PA[i][j] = P[i][0] * A[0][j] + P[i][1] * A[1][j] + P[i][2] * A[2][j];
        }
        for (int i = 0; i < 3; i++) { AtPB[i] = A[0][i] * PB[0] + A[1][i] * PB[1] + A[2][i] * PB[2]; s += B[i] * PB[i]; }
        for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) {
            Pn[i][j] = (i == j ? Q[i] : 0) + A[0][i] * PA[0][j] + A[1][i] * PA[1][j] + A[2][i] * PA[2][j] - AtPB[i] * AtPB[j] / s;
            d = fmax(d, fabs(Pn[i][j] - P[i][j])); nrm = fmax(nrm, fabs(Pn[i][j]));
        }
        for (int i = 0; i < 3; i++) { K[i] = (float)(AtPB[i] / s); for (int j = 0; j < 3; j++) P[i][j] = Pn[i][j]; }
        if (d <= 1e-12 * nrm) break;
    }
}

void LQR_Init(void) { LQR_Design(CTRL_DT, LQR_W_TRACK, LQR_R, K_track); LQR_Design(CTRL_DT, LQR_W_HOLD, LQR_R, K_hold); }
const float *LQR_Gain(void) { return K_track; }
void LQR_Reset(int j, float q) { js[j].integ = 0; js[j].prev = q; js[j].vel = 0; js[j].blend = 0; }

float LQR_Torque(int j, float q_enc, float q_ref, float qd_ref, float qdd_ref, float inertia, float tau_g) {
    const float alpha = 0.8483f;                          /* 1 − e^(−2π·300·0.001) */
    js[j].vel += ((q_enc - js[j].prev) / CTRL_DT - js[j].vel) * alpha;
    js[j].prev = q_enc;
    int moving = fabsf(qd_ref) > 1e-6f || fabsf(qdd_ref) > 1e-4f;
    js[j].blend = moving ? 1.0f : fmaxf(0.0f, js[j].blend - CTRL_DT / 0.15f);
    float k[3];
    for (int i = 0; i < 3; i++) k[i] = K_hold[i] + (K_track[i] - K_hold[i]) * js[j].blend;
    float e = q_enc - q_ref, ed = js[j].vel - qd_ref;
    js[j].integ += k[0] * e * CTRL_DT;                    /* acceleration units → bumpless gain changes */
    float v = -(js[j].integ + k[1] * e + k[2] * ed);
    float tau = inertia * (qdd_ref + v) + MOTOR[j].visc * qd_ref + MOTOR[j].coul * tanhf(qd_ref / 0.01f) + tau_g;
    float lim = 2.0f * MOTOR[j].rated;                    /* peak torque of the drive */
    if (fabsf(tau) > lim) { tau = copysignf(lim, tau); js[j].integ -= k[0] * e * CTRL_DT; }   /* anti wind-up */
    return tau;
}`},

        {file: 'planner.c', about: 'Хөдөлгөөний төлөвлөгч: 0.25 мм түүвэр, муруйлт ба үеийн хурдны хязгаар, хурдатгалын 2 гүйлт, S-муруй.', code: String.raw`/* planner.c — look-ahead time law for one move (stroke or hop):
 * v²(s) ≤ vmax², ≤ a/κ (curvature), ≤ (ω_max·Δs/|Δq|)² (joint speed); a ≤ α_max/|dq/ds| (joint acceleration); v = 0 at both ends;
 * forward/backward acceleration passes; min-filter + box-filter = S-curve (continuous acceleration, bounded jerk). */
#include "robot_arm.h"
#include <string.h>

static float tmp[MAX_PTS];

int Round_Corners(const Pose *in, int n, float r0, Pose *out) {
    int k = 0; out[k++] = in[0];
    for (int i = 1; i < n - 1; i++) {
        const Pose *a = &in[i - 1], *v = &in[i], *b = &in[i + 1];
        float la = sqrtf((v->x-a->x)*(v->x-a->x) + (v->y-a->y)*(v->y-a->y) + (v->z-a->z)*(v->z-a->z));
        float lb = sqrtf((b->x-v->x)*(b->x-v->x) + (b->y-v->y)*(b->y-v->y) + (b->z-v->z)*(b->z-v->z));
        if (la < 1e-4f || lb < 1e-4f) continue;
        float r = fminf(r0, 0.45f * fminf(la, lb));
        Pose p1 = { v->x + (a->x - v->x) * r / la, v->y + (a->y - v->y) * r / la, v->z + (a->z - v->z) * r / la, v->roll };
        Pose p2 = { v->x + (b->x - v->x) * r / lb, v->y + (b->y - v->y) * r / lb, v->z + (b->z - v->z) * r / lb, v->roll };
        for (int s = 0; s <= 8; s++) {                    /* quadratic Bézier p1 → v → p2 */
            float t = s / 8.0f, u = 1 - t;
            out[k++] = (Pose){ u*u*p1.x + 2*u*t*v->x + t*t*p2.x, u*u*p1.y + 2*u*t*v->y + t*t*p2.y, u*u*p1.z + 2*u*t*v->z + t*t*p2.z, v->roll };
        }
    }
    out[k++] = in[n - 1];
    return k;
}

/* J5: one pen angle per stroke = the stroke's main direction (axial mean, a round pen is symmetric) */
float Stroke_Roll(const Pose *pts, int np) {
    float c2 = 0, s2 = 0;
    for (int i = 1; i < np; i++) {
        float dx = pts[i].x - pts[i-1].x, dy = pts[i].y - pts[i-1].y, th = atan2f(dy, dx), l = hypotf(dx, dy);
        c2 += l * cosf(2 * th); s2 += l * sinf(2 * th);
    }
    return 0.5f * atan2f(s2, c2);
}

void Move_Build(Move *m, const Pose *pts, int np, int pen) {
    float L = 0;
    for (int i = 1; i < np; i++) L += sqrtf((pts[i].x-pts[i-1].x)*(pts[i].x-pts[i-1].x) + (pts[i].y-pts[i-1].y)*(pts[i].y-pts[i-1].y) + (pts[i].z-pts[i-1].z)*(pts[i].z-pts[i-1].z));
    int n = (int)ceilf(L / DS_MM) + 1;
    if (n < 7) n = 7;
    if (n > MAX_PTS) n = MAX_PTS;
    m->n = n; m->k = 0; m->pen = pen; m->ds = L / (n - 1);
    float acc = 0; int seg = 0;
    for (int i = 0; i < n; i++) {                         /* equal arc-length samples */
        float s = i * m->ds, d;
        for (;;) {
            d = sqrtf((pts[seg+1].x-pts[seg].x)*(pts[seg+1].x-pts[seg].x) + (pts[seg+1].y-pts[seg].y)*(pts[seg+1].y-pts[seg].y) + (pts[seg+1].z-pts[seg].z)*(pts[seg+1].z-pts[seg].z));
            if (seg >= np - 2 || acc + d >= s) break;
            acc += d; seg++;
        }
        float f = d > 1e-6f ? fminf(1, fmaxf(0, (s - acc) / d)) : 0;
        const Pose *a = &pts[seg], *b = &pts[seg + 1];
        m->p[i] = (Pose){ a->x + (b->x - a->x) * f, a->y + (b->y - a->y) * f, a->z + (b->z - a->z) * f, 0 };
    }
    float roll = pen ? Stroke_Roll(pts, np) : 0;
    for (int i = 0; i < n; i++) m->p[i].roll = pen ? roll : pts[0].roll + (pts[np - 1].roll - pts[0].roll) * i / (n - 1);
}

void Plan_Profile(Move *m, float vmax, float acc, float smooth_mm) {
    int n = m->n; float ds = m->ds, q0[5], q1[5], rate[5] = {0};
    for (int i = 0; i < n; i++) {
        float v = vmax;
        if (!m->pen) {                                    /* hops: slower where the pen moves vertically */
            int a = i > 0 ? i - 1 : 0, b = i < n - 1 ? i + 1 : n - 1;
            float dx = m->p[b].x - m->p[a].x, dy = m->p[b].y - m->p[a].y, dz = m->p[b].z - m->p[a].z;
            float h2 = (dx * dx + dy * dy) / (dx * dx + dy * dy + dz * dz + 1e-12f);
            v = V_LIFT + (vmax - V_LIFT) * h2;
        }
        m->v2[i] = v * v;
    }
    for (int i = 1; i < n - 1; i++) {                     /* curvature: v²·κ ≤ a */
        float ax = m->p[i].x-m->p[i-1].x, ay = m->p[i].y-m->p[i-1].y, az = m->p[i].z-m->p[i-1].z;
        float bx = m->p[i+1].x-m->p[i].x, by = m->p[i+1].y-m->p[i].y, bz = m->p[i+1].z-m->p[i].z;
        float la = sqrtf(ax*ax + ay*ay + az*az), lb = sqrtf(bx*bx + by*by + bz*bz);
        if (la < 1e-9f || lb < 1e-9f) { m->v2[i] = 0; continue; }
        float kappa = acosf(fminf(1, fmaxf(-1, (ax*bx + ay*by + az*bz) / (la * lb)))) / ds;
        if (kappa > 1e-9f) m->v2[i] = fminf(m->v2[i], acc / kappa);
    }
    Arm_IK(&m->p[0], q0);
    for (int i = 1; i < n; i++) {                         /* joint speed limits through the IK */
        Arm_IK(&m->p[i], q1);
        for (int j = 0; j < AXES; j++) {
            float dq = fabsf(q1[j] - q0[j]);
            if (dq / ds > rate[j]) rate[j] = dq / ds;
            if (dq > 1e-9f) { float v = W_MAX[j] * ds / dq; v *= v; if (v < m->v2[i]) m->v2[i] = v; if (v < m->v2[i-1]) m->v2[i-1] = v; }
        }
        memcpy(q0, q1, sizeof q0);
    }
    for (int j = 0; j < AXES; j++) if (rate[j] > 1e-9f && ALPHA_MAX[j] / rate[j] < acc) acc = ALPHA_MAX[j] / rate[j];   /* joint acceleration */
    m->v2[0] = m->v2[n - 1] = 0;
    for (int i = 1; i < n; i++) m->v2[i] = fminf(m->v2[i], m->v2[i - 1] + 2 * acc * ds);
    for (int i = n - 2; i >= 0; i--) m->v2[i] = fminf(m->v2[i], m->v2[i + 1] + 2 * acc * ds);
    int w = (int)(smooth_mm / (2 * ds));
    if (w > (n - 2) / 3) w = (n - 2) / 3;
    if (w > 0) {
        for (int i = 0; i < n; i++) { float mn = m->v2[i]; for (int k = i - w; k <= i + w; k++) if (k >= 0 && k < n && m->v2[k] < mn) mn = m->v2[k]; tmp[i] = mn; }
        for (int i = 0; i < n; i++) { float s = 0; int c = 0; for (int k = i - w; k <= i + w; k++) if (k >= 0 && k < n) { s += tmp[k]; c++; } m->v2[i] = s / c; }
    }
    m->t[0] = 0;
    for (int i = 1; i < n; i++) m->t[i] = m->t[i - 1] + 2 * ds / (sqrtf(m->v2[i - 1]) + sqrtf(m->v2[i]) + 1e-6f);
}

/* pose at time t (constant acceleration inside each step); 0 when the move is finished */
int Move_Sample(Move *m, float t, Pose *out) {
    if (t >= m->t[m->n - 1]) { *out = m->p[m->n - 1]; return 0; }
    while (m->k < m->n - 2 && m->t[m->k + 1] <= t) m->k++;
    int i = m->k;
    float v0 = sqrtf(m->v2[i]), a = (m->v2[i + 1] - m->v2[i]) / (2 * m->ds), dt = t - m->t[i];
    float f = fminf(1, fmaxf(0, (v0 * dt + 0.5f * a * dt * dt) / m->ds));
    const Pose *p = &m->p[i], *q = &m->p[i + 1];
    *out = (Pose){ p->x + (q->x - p->x) * f, p->y + (q->y - p->y) * f, p->z + (q->z - p->z) * f, p->roll + (q->roll - p->roll) * f };
    return 1;
}`},

        {file: 'mt6835.c', about: 'Өнцгийн мэдрэгч: тэнхлэг бүр дээр MT6835 21 бит соронзон абсолют энкодер (SPI, CRC8, статус).', code: String.raw`/* mt6835.c — joint angle sensors: one MT6835 21-bit magnetic absolute encoder on every joint axis (SPI1, mode 3).
 * Burst read of registers 0x003…0x006: ANGLE[20:13], ANGLE[12:5], ANGLE[4:0]|STATUS[2:0], CRC8 (x⁸+x²+x+1). */
#include "robot_arm.h"

extern SPI_HandleTypeDef hspi1;
static GPIO_TypeDef *const CS_PORT[5] = {GPIOB, GPIOB, GPIOB, GPIOB, GPIOB};
static const uint16_t CS_PIN[5] = {GPIO_PIN_0, GPIO_PIN_1, GPIO_PIN_2, GPIO_PIN_10, GPIO_PIN_11};
/* raw count at each joint's mechanical zero (calibrated once, stored in flash) and the start of its angle window */
static const uint32_t ZERO[5] = {1048576, 524288, 1572864, 262144, 0};
static const float WIN_LO[5] = {-3.142f, -1.571f, -3.316f, -3.840f, -3.142f};
static uint8_t bad[5];

static uint8_t crc8(const uint8_t *d, int n) {
    uint8_t c = 0;
    while (n--) { c ^= *d++; for (int i = 0; i < 8; i++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1); }
    return c;
}

int MT6835_Read(int j, uint32_t *counts) {
    uint8_t tx[6] = {0xA0, 0x03, 0, 0, 0, 0}, rx[6];  /* 0xA = burst read, address 0x003 */
    HAL_GPIO_WritePin(CS_PORT[j], CS_PIN[j], GPIO_PIN_RESET);
    HAL_StatusTypeDef st = HAL_SPI_TransmitReceive(&hspi1, tx, rx, 6, 1);
    HAL_GPIO_WritePin(CS_PORT[j], CS_PIN[j], GPIO_PIN_SET);
    if (st != HAL_OK || crc8(&rx[2], 3) != rx[5]) return 0;
    if (rx[4] & 0x07) return 0;                       /* over-speed, weak field or under-voltage */
    *counts = ((uint32_t)rx[2] << 13) | ((uint32_t)rx[3] << 5) | (rx[4] >> 3);
    return 1;
}

/* joint angle in rad inside the joint's window; 3 bad reads in a row = sensor fault */
int Encoder_Angle(int j, float *rad) {
    uint32_t c;
    if (!MT6835_Read(j, &c)) return ++bad[j] < 3;     /* keep the last value for one or two glitches */
    bad[j] = 0;
    float a = (float)(int32_t)(c - ZERO[j]) * (6.2831853f / 2097152.0f);
    a = fmodf(a - WIN_LO[j], 6.2831853f);
    if (a < 0) a += 6.2831853f;
    *rad = WIN_LO[j] + a;
    return 1;
}`},

        {file: 'pen_hx711.c', about: 'Үзэгний хүчний мэдрэгч: HX711 + ачааллын эс, цаасанд ~0.8 Н-оор дарж бичих.', code: String.raw`/* pen_hx711.c — pen contact force: load cell in the pen holder, HX711 24-bit ADC (80 Hz, gain 128).
 * main.c keeps ~0.8 N on the paper by moving the pen height a little (pen_z_offset). */
#include "robot_arm.h"

#define HX_DOUT_PORT GPIOC
#define HX_DOUT_PIN  GPIO_PIN_0
#define HX_SCK_PORT  GPIOC
#define HX_SCK_PIN   GPIO_PIN_1
#define N_PER_COUNT  (9.81f / 420000.0f)              /* calibration: 1 kg = 420 000 counts */

static int32_t tare;
static volatile float force_n;

static int HX_Ready(void) { return HAL_GPIO_ReadPin(HX_DOUT_PORT, HX_DOUT_PIN) == GPIO_PIN_RESET; }
static void delay_us(uint32_t us) { uint32_t t = DWT->CYCCNT, n = us * (SystemCoreClock / 1000000); while (DWT->CYCCNT - t < n) {} }

static int32_t HX_Read(void) {
    uint32_t v = 0;
    __disable_irq();                                  /* SCK high > 60 µs would power the chip down */
    for (int i = 0; i < 24; i++) {
        HAL_GPIO_WritePin(HX_SCK_PORT, HX_SCK_PIN, GPIO_PIN_SET); delay_us(1);
        v = (v << 1) | (HAL_GPIO_ReadPin(HX_DOUT_PORT, HX_DOUT_PIN) == GPIO_PIN_SET);
        HAL_GPIO_WritePin(HX_SCK_PORT, HX_SCK_PIN, GPIO_PIN_RESET); delay_us(1);
    }
    HAL_GPIO_WritePin(HX_SCK_PORT, HX_SCK_PIN, GPIO_PIN_SET); delay_us(1);    /* 25th pulse: channel A, gain 128 */
    HAL_GPIO_WritePin(HX_SCK_PORT, HX_SCK_PIN, GPIO_PIN_RESET);
    __enable_irq();
    return (int32_t)(v << 8) >> 8;                    /* sign-extend 24 → 32 bit */
}

void Pen_Init(void) { CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk; DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk; }
void Pen_Tare(void) {
    int64_t s = 0;
    for (int i = 0; i < 16; i++) { while (!HX_Ready()) {} s += HX_Read(); }
    tare = (int32_t)(s / 16);
}
void Pen_Poll(void) { if (HX_Ready()) force_n = 0.7f * force_n + 0.3f * (float)(HX_Read() - tare) * N_PER_COUNT; }
float Pen_ForceN(void) { return force_n; }`},

        {file: 'can_drive.c', about: 'Үеийн хөтлөгчүүд: CAN-FD (5 Мбит) моментын тушаал, SYNC, төлөв/алдаа, яаралтай зогсолт.', code: String.raw`/* can_drive.c — joint drives (BLDC + FOC + harmonic drive) on CAN-FD, 1 Mbit/s arbitration, 5 Mbit/s data.
 * CiA 402-style cyclic synchronous torque: 0x200+node = torque set-point, 0x080 = SYNC, 0x180+node = status. */
#include "robot_arm.h"
#include <string.h>

extern FDCAN_HandleTypeDef hfdcan1;
typedef struct { float tau_meas, temp_c, bus_v; uint16_t fault; } DriveStatus;
volatile DriveStatus drive_status[5];

static void Send(uint32_t id, const void *data, uint32_t dlc) {
    FDCAN_TxHeaderTypeDef h = { .Identifier = id, .IdType = FDCAN_STANDARD_ID, .TxFrameType = FDCAN_DATA_FRAME,
        .DataLength = dlc, .ErrorStateIndicator = FDCAN_ESI_ACTIVE, .BitRateSwitch = FDCAN_BRS_ON,
        .FDFormat = FDCAN_FD_CAN, .TxEventFifoControl = FDCAN_NO_TX_EVENTS, .MessageMarker = 0 };
    HAL_FDCAN_AddMessageToTxFifoQ(&hfdcan1, &h, (uint8_t *)data);
}

void Drive_Init(void) {
    FDCAN_FilterTypeDef f = { .IdType = FDCAN_STANDARD_ID, .FilterIndex = 0, .FilterType = FDCAN_FILTER_RANGE,
        .FilterConfig = FDCAN_FILTER_TO_RXFIFO0, .FilterID1 = 0x181, .FilterID2 = 0x185 };
    HAL_FDCAN_ConfigFilter(&hfdcan1, &f);
    HAL_FDCAN_ActivateNotification(&hfdcan1, FDCAN_IT_RX_FIFO0_NEW_MESSAGE, 0);
    HAL_FDCAN_Start(&hfdcan1);
}

void Drive_Enable(int on) {                           /* controlword: 0x000F = operation enabled, 0x0006 = shutdown */
    for (int j = 0; j < AXES; j++) { uint16_t cw = on ? 0x000F : 0x0006; Send(0x600 + j + 1, &cw, FDCAN_DLC_BYTES_2); }
}

/* the drive turns τ (N·m at the output) into a q-axis current: i_q = τ / (GEAR · K_t · η) */
void Drive_Torque(int j, float tau) {
    uint8_t buf[8] = {0};
    memcpy(buf, &tau, 4);
    Send(0x200 + j + 1, buf, FDCAN_DLC_BYTES_8);
}

void Drive_Sync(void) { Send(0x080, NULL, FDCAN_DLC_BYTES_0); }

void Drive_QuickStop(void) {                          /* controlword 0x0002: brake on the drive's own ramp */
    for (int j = 0; j < AXES; j++) { uint16_t cw = 0x0002; Send(0x600 + j + 1, &cw, FDCAN_DLC_BYTES_2); }
}

extern volatile uint32_t fault;
void HAL_FDCAN_RxFifo0Callback(FDCAN_HandleTypeDef *h, uint32_t it) {
    FDCAN_RxHeaderTypeDef rh; uint8_t d[16];
    while (HAL_FDCAN_GetRxMessage(h, FDCAN_RX_FIFO0, &rh, d) == HAL_OK) {
        int j = (int)rh.Identifier - 0x181;
        if (j < 0 || j >= AXES) continue;
        DriveStatus s; memcpy(&s, d, sizeof s < 16 ? sizeof s : 16);
        drive_status[j] = s;
        if (s.fault || s.temp_c > 85.0f) fault |= FAULT_DRIVE(j);   /* over-current, over-temperature, … */
    }
}`}
    ];

    const CODE = {
        write: ['function write(text, paper, letter):', '  багана ← монгол бичиг 90° эргүүлж, дээрээс доош', '  bitmap ← alpha > 110', '  skeleton ← ZhangSuen(bitmap)                 // 1 пиксел зузаан', '  хэсэг бүр: BFS мод → DFS: салаа очоод буцах, нуруу сүүлд', '  жижиг хэсэг (цэг) ← үсэг дуусмагц шууд', '  for s in strokes:', '    hop(s.start)   // үзэг дээш, булан дугуйруулсан', '    draw(s)        // үзэг доош, S-муруй хурд', '  park()'],
        plan: ['function profile(path, vmax, a):             // look-ahead', '  P ← path-ыг 0.25 мм алхмаар дахин түүвэрлэх', '  v²[i] ← min(vmax², a / κ[i])               // муруйлтаар удаашрах', '  v²[i] ← min(v²[i], (ω_max·Δs / |Δq_j|)²)    // үеийн хурд (IK)', '  a ← min(a, α_max,j / max|dq_j/ds|)          // үеийн хурдатгал; v²[0] = v²[n] = 0', '  forward:  v²[i] ← min(v²[i], v²[i−1] + 2a·Δs)', '  backward: v²[i] ← min(v²[i], v²[i+1] + 2a·Δs)', '  v² ← box(minFilter(v², w), w)              // S-муруй, jerk хязгаартай', '  t[i] ← t[i−1] + 2Δs / (v[i−1] + v[i])'],
        ctrl: ['every 1 мс (TIM6):', '  θ ← MT6835[j]                 // 21 бит өнцгийн мэдрэгч', '  p ← profile.sample(t);  q_ref ← IK(p)', '  q̇_ref, q̈_ref ← Δ / 1 мс', '  Ĵ(q), τ_g(q) ← массын загвар  // хөнгөн цагаан + мотор', '  x ← [∫e, e, ė],  e = θ − q_ref;  K ← хөдөлж байвал K₂₅, зогсвол K₆', '  τ ← Ĵ·(q̈_ref − K·x) + b·q̇_ref + f_c·sgn + τ_g', '  |τ| ≤ 2·τ_нэрлэсэн;  CAN-FD → драйв (момент)', '  |e| > 0.5° → яаралтай зогсолт'],
        lqr: ['K ← LQR(A, B, Q, R):                         // нэг удаа, эхлэхэд', '  A = [[1, h, h²/2], [0, 1, h], [0, 0, 1]],  h = 1 мс', '  B = [h³/6, h²/2, h]', '  Q = diag(ω⁶, ω⁴, ω²),  ω = 2π·25 Гц;  R = 1', '  P ← Q', '  repeat: P ← Q + AᵀPA − AᵀPB (R + BᵀPB)⁻¹ BᵀPA', '  until P тогтворжих', '  K ← (R + BᵀPB)⁻¹ BᵀPA', '  ω = 2π·6 Гц-ээр дахин → K₆ (зогсонги, чичиргээгүй)'],
        ik: ['function IK(x, y, z):                         // мм', '  J1 ← atan2(x, y);  r ← √(x² + y²)', '  w ← (z + L4) − L1        // 4/5 тэнхлэг: бугуйн цэг', '  D ← √(r² + w²)            // L2+L3-аас их бол хүрэхгүй', '  J3 ← −(π − acos((L2² + L3² − D²) / 2·L2·L3))', '  J2 ← atan2(w, r) + acos((L2² + D² − L3²) / 2·L2·D)', '  J4 ← −90° − J2 − J3       // үзэг босоо', '  J5 ← зураасын чиглэл     // 5 тэнхлэг']
    };

    // ---------- UI ----------
    function mount(pane, api) {
        const ico = (attrs, icon, tip, cls = '') => `<button type="button" class="mc-ico${cls ? ' ' + cls : ''}" ${attrs} data-tip="${tip}" aria-label="${tip}">${icon}</button>`;
        const name = api.name || 'Bataha';
        const DEFAULT_TEXT = {
            mongol: 'ᠰᠠᠶᠢᠨ ᠪᠠᠶᠢᠨ᠎ᠠ ᠤᠤ\nᠮᠣᠩᠭᠣᠯ ᠪᠢᠴᠢᠭ\nᠷᠣᠪᠣᠲ ᠭᠠᠷ ᠪᠢᠴᠢᠵᠦ ᠪᠠᠶᠢᠨ᠎ᠠ',
            cyr: `Сайн байна уу!\nНамайг ${name} гэдэг.\nRobot Lab: энэ тэмдэглэлийг роботын гар бичмэл үсгээр бичиж байна.`
        };
        const hl = c => api.highlightC ? api.highlightC(c) : esc(c);
        const BLOCKS = {write: 'Текст → үзэгний зам', plan: 'Хөдөлгөөний төлөвлөгч (look-ahead, S-муруй)', ctrl: '1 кГц удирдлага: мэдрэгч → LQR → момент', lqr: 'LQR-ийн K-г олох (Риккати)', ik: 'Урвуу кинематик (IK)'};
        pane.innerHTML = `<div class="mc ra">
          <div class="mc-tools">
            <div class="mc-grp" role="group" aria-label="Гарын бүтэц">
              <div class="mc-seg mc-seg-ico" role="radiogroup" aria-label="Тэнхлэгийн тоо">${[3, 4, 5].map(n => `<button type="button" role="radio" data-ra-axes="${n}" aria-checked="${n === 4}" data-tip="${n} тэнхлэг${n === 3 ? ': суурь, мөр, тохой' : n === 4 ? ': + бугуй (үзэг босоо)' : ': + бугуй эргэлт'}" aria-label="${n} тэнхлэг">${n}<small>ax</small></button>`).join('')}</div>
              <span class="ra-links" data-ra-read="links"></span>
              ${ico('data-ra-act="lock" aria-pressed="true"', '🔗', 'Харьцаа түгжих: нэг хэсгийг өөрчлөхөд бусад нь ижил харьцаагаар өөрчлөгдөнө')}
              ${ico('data-ra-act="kuka"', 'K', 'KUKA-ийн мөчний харьцаа (0.71 : 1 : 0.92 : 0.16) сэргээх')}
            </div>
            <div class="mc-grp" role="group" aria-label="Цаас">
              <div class="mc-seg mc-seg-ico" role="radiogroup" aria-label="Цаасны хэмжээ">${['A4', 'A3'].map(p => `<button type="button" role="radio" data-ra-paper="${p}" aria-checked="${p === 'A4'}" data-tip="${p} цаас · ${PAPER[p].w}×${PAPER[p].h} мм" aria-label="${p}">${p}</button>`).join('')}</div>
              ${ico('data-ra-act="land" aria-pressed="false"', '⤾', 'Цаасыг хэвтээ / босоо болгох')}
              <label class="mc-field" data-tip="Үсгийн өндөр, мм"><span class="mc-i">𝐀</span><input type="number" data-ra="letter" min="5" max="30" step="1" value="9" aria-label="Үсгийн өндөр, мм"><small>мм</small></label>
            </div>
          </div>
          <div class="mc-tools">
            <div class="mc-grp ra-textgrp" role="group" aria-label="Текст">
              <div class="mc-seg mc-seg-ico ra-script" role="radiogroup" aria-label="Бичиг"><button type="button" role="radio" data-ra-script="mongol" aria-checked="true" data-tip="Монгол бичиг — босоо, дээрээс доош, багана зүүнээс баруун" aria-label="Монгол бичиг">ᠮᠣᠩ</button><button type="button" role="radio" data-ra-script="cyr" aria-checked="false" data-tip="Кирилл бичмэл — хэвтээ мөр" aria-label="Кирилл бичмэл">Кир</button></div>
              <label class="ra-text" data-tip="Бичих текст — Enter шинэ багана / мөр. Кириллээр бичвэл монгол бичиг рүү ойролцоогоор хөрвүүлнэ"><span class="mc-i">✎</span><textarea data-ra="text" class="ra-mongol" rows="2" aria-label="Бичих текст">${esc(DEFAULT_TEXT.mongol)}</textarea></label>
            </div>
            <div class="mc-grp" role="group" aria-label="Удирдлага">
              <button type="button" class="mc-ico mc-go" data-ra-act="write" data-tip="Бичиж эхлэх" aria-label="Бичиж эхлэх">▶</button>
              ${ico('data-ra-act="pause" aria-pressed="false"', '⏸', 'Түр зогсоох / үргэлжлүүлэх')}
              ${ico('data-ra-act="stop"', '⏹', 'Зогсоож гэр рүү зөөлөн буцах')}
              ${ico('data-ra-act="clear"', '⌫', 'Цаасыг арчих')}
              ${ico('data-ra-act="jog" aria-pressed="false"', '⇅', 'Гар удирдлага: үе бүрийг гулсуураар хөдөлгөх')}
              <label class="mc-field" data-tip="Симуляцын хурд"><span class="mc-i">⏩</span><select data-ra="speed" aria-label="Симуляцын хурд"><option value="1">1×</option><option value="3">3×</option><option value="8" selected>8×</option><option value="20">20×</option></select></label>
            </div>
          </div>
          <div class="rb-board mc-board ra-board">
            <div class="rb-hud mc-hud ra-hud">
              <div class="rb-timer"><span>ЯВЦ</span><strong data-ra-read="pct">0%</strong><small data-ra-read="time">—</small></div>
              <p class="rb-status" data-ra-read="status">Бэлэн</p>
              <dl class="rb-watch mc-watch">
                <div class="rb-wide-watch"><dt>Үзгийн үз (x, y, z) мм</dt><dd data-ra-read="tip">—</dd></div>
                <div data-tip="Үзгийн бодит хурд"><dt>Хурд</dt><dd data-ra-read="vel">—</dd></div>
                <div data-tip="Үзгийн бодит ба тушаасан байрлалын зөрүү (одоо / дээд)"><dt>Дагах алдаа</dt><dd data-ra-read="ferr">—</dd></div>
                <div class="rb-wide-watch"><dt>Цаас</dt><dd data-ra-read="paper">—</dd></div>
              </dl>
              <p class="ra-h" data-tip="Тэнхлэг бүр дээр MT6835 соронзон абсолют энкодер: 2 097 152 тоо / эргэлт">∠ Өнцгийн мэдрэгч · 21 бит</p>
              <table class="mc-wheels ra-joints"><thead><tr><th>Үе</th><th>тоо</th><th>θ°</th></tr></thead><tbody data-ra-read="enc"></tbody></table>
              <p class="ra-h" data-tip="ω — үеийн өнцгийн хурд, τ — моторын момент (зураас: нэрлэсэн моментын хувь)">⚙ Хурд ба хүч</p>
              <table class="mc-wheels ra-joints"><thead><tr><th>Үе</th><th>ω °/с</th><th>τ Н·м</th></tr></thead><tbody data-ra-read="dyn"></tbody></table>
              <dl class="rb-watch mc-watch ra-linkv" data-ra-read="linkv"></dl>
              <div class="ra-edit" data-ra-read="edit"></div>
            </div>
            <div class="rb-canvas-wrap mc-wrap ra-wrap">
              <div class="mc-views ra-views" data-layout="split">
                <div class="mc-vp" data-vp="3d">
                  <div class="mc-view mc-float" role="toolbar" aria-label="Харагдац">${ico('data-ra-act="zin"', '＋', 'Ойртуулах')}${ico('data-ra-act="zout"', '－', 'Холдуулах')}${ico('data-ra-act="top"', '⬒', 'Цаасыг дээрээс харах')}${ico('data-ra-act="vreset"', '⟲', 'Анхны харагдац')}${ico('data-ra-act="overlay" aria-pressed="true"', '∠', 'Өнцгийн мэдрэгч, момент, хурдны сумыг харуулах')}${ico('data-ra-act="layout"', '◫', 'Дэлгэц: 3D + 2D / зөвхөн 3D / зөвхөн 2D')}</div>
                  <canvas class="mc-canvas ra-canvas" data-ra-cv="3d" tabindex="0" aria-label="Роботын гар 3D: чирж эргүүлнэ, wheel zoom"></canvas>
                </div>
                <div class="mc-vp" data-vp="2d">
                  <div class="mc-vp-tools">${ico('data-ra-act="follow" aria-pressed="false"', '⌖', 'Үзгийг дагаж томруулах')}${ico('data-ra-act="z2reset"', '⟲', 'Цаасыг бүтнээр харах')}</div>
                  <span class="mc-vp-label">2D · цаас дээрээс</span>
                  <canvas class="mc-canvas ra-canvas" data-ra-cv="2d" tabindex="0" aria-label="2D: цаас дээрээс — бичигдэж буй байдал, wheel zoom, чирж зөөнө"></canvas>
                </div>
              </div>
            </div>
            <div class="rb-backdrop" data-ra-act="collapse" hidden></div>
            <aside class="rb-console mc-console" aria-label="Гарын лог">
              <div class="rb-tabs" role="tablist"><button type="button" role="tab" data-ra-tab="log" aria-selected="true">Лог</button><button type="button" role="tab" data-ra-tab="mass" aria-selected="false">Масс · LQR</button><button type="button" role="tab" data-ra-tab="code" aria-selected="false">Pseudo-code</button><button type="button" role="tab" data-ra-tab="stm32" aria-selected="false">STM32 · C</button><button type="button" class="rb-expand" data-ra-act="expand" aria-pressed="false" data-tip="Консолыг томруулах">⤢</button></div>
              <div class="rb-pane" data-ra-pane="log"><ol class="rb-log ra-log"></ol></div>
              <div class="rb-pane ra-mass" data-ra-pane="mass" hidden></div>
              <div class="rb-pane" data-ra-pane="code" hidden>${Object.entries(BLOCKS).map(([k, t]) => `<p class="rb-code-title">${t}</p><ol class="rb-code" data-ra-code="${k}">${CODE[k].map((l, i) => `<li data-line="${i + 1}">${esc(l)}</li>`).join('')}</ol>`).join('')}</div>
              <div class="rb-pane rb-ide-pane" data-ra-pane="stm32" hidden>
                <div class="rb-ide-bar"><div class="rb-files">${FIRMWARE.map((f, i) => `<button type="button" data-ra-file="${i}" aria-selected="${i === 0}">${esc(f.file)}</button>`).join('')}</div><div class="rb-ide-actions"><button type="button" data-ra-act="copy">⧉ Хуулах</button><button type="button" data-ra-act="copy-all">⧉ Бүгд</button></div></div>
                <p class="rb-ide-about" data-ra-read="about">${esc(FIRMWARE[0].about)}</p>
                <div class="rb-ide-code"><pre class="rb-gutter" aria-hidden="true">${FIRMWARE[0].code.split('\n').map((_, n) => n + 1).join('\n')}</pre><pre class="rb-src"><code>${hl(FIRMWARE[0].code)}</code></pre></div>
                <p class="rb-ide-foot">STM32H743 · HAL · MT6835 ×5 (SPI) · CAN-FD моментын драйв · HX711 · <span data-ra-read="copied"></span></p>
              </div>
            </aside>
          </div></div>`;

        const $ = s => pane.querySelector(s), reads = Object.fromEntries([...pane.querySelectorAll('[data-ra-read]')].map(e => [e.dataset.raRead, e]));
        const canvas = $('[data-ra-cv="3d"]'), ctx = canvas.getContext('2d'), canvas2 = $('[data-ra-cv="2d"]'), ctx2 = canvas2.getContext('2d');
        const events = new AbortController(), on = (el, n, fn, o = {}) => el.addEventListener(n, fn, {...o, signal: events.signal});
        let arm = makeArm(4), paperSize = 'A4', landscape = false, paper = placePaper(arm, paperSize, landscape);
        let dynOpt = {rho: ALU, motors: MOTOR.map(m => m.m), tool: TOOL.m}, M = massModel(arm, dynOpt);
        const lqr = lqrGains(DRIVE.dt), K = lqr.K;
        let q, qr, drives, jogT, jv, job = null, ink = [], jog = false, paused = false, hidden = false, disposed = false, frame, last = 0, logClock = 0;
        let ctrlAcc = 0, simClock = 0, ferrNow = 0, speedNow = 0, tauAcc = [], tauN = 0, tauShow = [], prevPts = null, prevClock = 0, linkV = [0, 0, 0], linkVec = [];
        let overlay = true, layout = 'split';
        // the 2D sheet goes to the profile column (Robot Lab dock, can be minimised); the 3D view gets the full width here
        const docked = !!(api.dock && api.dock.attach($('[data-vp="2d"]'), 'Robot arm · 2D цаас дээрээс — хэрхэн бичигдэж байна'));
        if (docked) { layout = '3d'; $('.ra-views').dataset.layout = '3d'; $('[data-ra-act="layout"]').style.display = 'none'; }
        const view = {yaw: -Math.PI / 2 - 0.65, pitch: 32 * D2R, zoom: 1, top: false}, view2 = {zoom: 1, follow: false, px: 0, py: 0};
        function resetArm(q0) { qr = q0.slice(); drives = createDrives(q0); q = drives.q; jogT = q0.slice(); jv = q0.map(() => 0); tauAcc = q0.map(() => 0); tauN = 0; tauShow = q0.map(() => 0); prevPts = null; }
        resetArm(ik(arm, {x: 0, y: paper.y0 + paper.h * 0.4, z: 80}).q);

        const logEl = $('.ra-log');
        function log(text, tone = 'note') {
            const li = document.createElement('li'); li.className = 'rb-' + tone;
            const t = document.createElement('time'); t.textContent = job ? job.t.toFixed(1) + ' с' : '—';
            li.append(t, document.createTextNode(text)); logEl.append(li);
            while (logEl.childElementCount > 400) logEl.firstElementChild.remove();
            logEl.parentElement.scrollTop = logEl.parentElement.scrollHeight;
        }
        const codeOn = (block, lines) => { for (const li of pane.querySelectorAll(`[data-ra-code="${block}"] li`)) li.classList.toggle('on', lines.includes(+li.dataset.line)); };

        // --- configuration ---
        function linksUI() {
            reads.links.innerHTML = arm.L.map((v, i) => `<label class="mc-field" data-tip="${LINK_NAMES[i]}"><span class="mc-i ra-l">L${i + 1}</span><input type="number" min="${LINK_RANGE[0]}" max="${LINK_RANGE[1]}" step="5" value="${v}" data-ra-link="${i}" aria-label="${LINK_NAMES[i]}, мм"><small>мм</small></label>`).join('');
        }
        const fmt = (v, d = 2) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(d);
        function massUI() {
            const hq = ik(arm, home()).q, d = dynamics(arm, M, hq), mL = M.links.reduce((a, l) => a + l.m, 0), mM = M.motors.reduce((a, m) => a + m.m, 0);
            reads.mass = reads.mass || $('.ra-mass');
            $('.ra-mass').innerHTML = `<div class="ra-dyn-in">
                <label data-tip="Хөнгөн цагаан 6061-T6 ≈ 2700 кг/м³ — мөчний масс = хоолойн хөндлөн огтлол × урт × нягт">ρ хөнгөн цагаан <input type="number" data-ra-dyn="rho" min="500" max="9000" step="10" value="${M.rho}"> кг/м³</label>
                <label>Үзэг + барьц <input type="number" data-ra-dyn="tool" min="0.01" max="2" step="0.01" value="${M.tool}"> кг</label>
                <b>Нийт ${fmt(M.total)} кг</b><small>= мөч ${fmt(mL)} + мотор ${fmt(mM)} + үзэг ${fmt(M.tool)}</small></div>
              <table class="ra-tbl"><caption>Мөч — хөндий тэгш өнцөгт хөнгөн цагаан хоолой (хэмжээ нь L2-той пропорциональ)</caption>
                <thead><tr><th>Хэсэг</th><th>Урт мм</th><th>b × h × t мм</th><th>Огтлол мм²</th><th>V см³</th><th>Масс кг</th></tr></thead>
                <tbody>${M.links.map(l => `<tr><td>${l.name}</td><td>${l.al === l.len ? l.len : `${fmt(l.al, 0)} (+${TOOL.len} барьц)`}</td><td>${fmt(l.b, 0)} × ${fmt(l.h, 0)} × ${fmt(l.t, 1)}</td><td>${fmt(l.area, 0)}</td><td>${fmt(l.vol / 1000, 1)}</td><td><b>${fmt(l.m, 3)}</b></td></tr>`).join('')}</tbody></table>
              <table class="ra-tbl"><caption>Мотор — BLDC + harmonic drive 101:1 + MT6835 (масс оруулна)</caption>
                <thead><tr><th>Үе</th><th>Масс кг</th><th>Инерц кг·м²</th><th>τ нэрлэсэн</th><th>τ таталцал (гэрт)</th><th>τ оргил (бичих)</th><th>Даац Н</th></tr></thead>
                <tbody>${M.motors.map((m, j) => `<tr><td>J${j + 1}</td><td><input type="number" data-ra-motor="${j}" min="0.05" max="10" step="0.05" value="${m.m}" aria-label="J${j + 1} моторын масс, кг"></td><td>${fmt(d.inertia[j], 3)}</td><td>${m.rated} Н·м</td><td>${fmt(d.tauG[j])} Н·м</td><td data-ra-peak="${j}">—</td><td>${fmt(d.force[j], 1)}</td></tr>`).join('')}</tbody></table>
              <table class="ra-tbl"><caption>LQR — үе бүрт: x = [∫e, e, ė], τ = Ĵ(q)(q̈ref − K·x) + b·q̇ref + f_c·sgn + τ_g(q)</caption>
                <tbody><tr><td>Q</td><td>diag(ω⁶, ω⁴, ω²), ω = 2π·25 Гц</td><td>R</td><td>${LQR.R}</td></tr>
                <tr><td>K</td><td colspan="3"><b>[${K.map(k => k.toExponential(3)).join(', ')}]</b> · Риккати ${lqr.iterations} алхамд нийлэв · 1 кГц</td></tr>
                <tr><td>Мэдрэгч</td><td colspan="3">MT6835 21 бит → ${(ENC.lsb * R2D * 3600).toFixed(2)}″ / тоо · загварын алдаа ${Math.round((1 - DRIVE.model) * 100)}% (LQR-ийн интеграл нөхнө)</td></tr></tbody></table>`;
        }
        function rebuild(reason) {
            paper = placePaper(arm, paperSize, landscape);
            M = massModel(arm, dynOpt);
            if (job) { job = null; log('⏹ Тохиргоо өөрчлөгдсөн тул бичилтийг зогсоов', 'verify'); }
            resetArm(ik(arm, home()).q);
            for (const b of pane.querySelectorAll('[data-ra-axes]')) b.setAttribute('aria-checked', String(+b.dataset.raAxes === arm.axes));
            for (const b of pane.querySelectorAll('[data-ra-paper]')) b.setAttribute('aria-checked', String(b.dataset.raPaper === paperSize));
            $('[data-ra-act="land"]').setAttribute('aria-pressed', String(landscape));
            linksUI(); jogUI(); massUI();
            if (reason) {
                log(`${reason}: ${arm.axes} тэнхлэг · ${arm.L.map((v, i) => `L${i + 1} ${v}`).join(', ')} мм · ${paperSize} ${landscape ? 'хэвтээ' : 'босоо'} ${paper.w}×${paper.h} мм, гараас ${Math.round(paper.y0)} мм-т · масс ${fmt(M.total)} кг`, 'head');
                if (!paper.fits) log(`⚠ Цаасны хол булан ${Math.round(paper.far)} мм — гар ${Math.round(paper.rMax)} мм хүртэл хүрнэ. L2 + L3-ыг ${Math.ceil(paper.far / 0.96 - (arm.L[1] + arm.L[2]) + 5)} мм-ээр уртасгах эсвэл A4 / жижиг үсэг сонгоно уу`, 'verify');
                const d = dynamics(arm, M, qr), over = M.motors.map((m, j) => Math.abs(d.tauG[j]) > m.rated ? `J${j + 1}` : '').filter(Boolean);
                if (over.length) log(`⚠ ${over.join(', ')}: таталцлын момент моторын нэрлэсэн моментоос их — масс багасгах эсвэл мөч богиносгоно уу`, 'verify');
            }
        }
        const home = () => ({x: 0, y: paper.y0 + Math.min(80, paper.h * 0.3), z: 110});   // parked above the near part of the sheet
        const tipRef = () => ({...fk(arm, qr).at(-1), roll: qr[4] || 0});
        on(pane, 'change', e => {
            const li = e.target.dataset.raLink;
            if (li != null) {
                const i = +li, v = clamp(+e.target.value || arm.L[i], ...LINK_RANGE);
                let L = arm.L.slice();
                if (lockRatio) { const k = v / arm.L[i]; L = L.map((x, j) => j === 3 ? Math.round((x - KUKA.tool) * k + KUKA.tool) : Math.round(x * k)); L[i] = v; }   // keep the proportions (the pen holder stays 70 mm)
                else L[i] = v;
                arm = makeArm(arm.axes, L); rebuild(lockRatio ? 'Урт (харьцаа түгжээтэй)' : 'Урт');
            }
            const dk = e.target.dataset.raDyn, mj = e.target.dataset.raMotor;
            if (dk || mj != null) {
                const v = +e.target.value;
                if (dk && v > 0) dynOpt[dk] = v;
                if (mj != null && v > 0) dynOpt.motors[+mj] = v;
                M = massModel(arm, dynOpt); massUI();
                log(`⚖ Масс: ${M.links.map(l => `${l.name.split(' ')[0]} ${fmt(l.m, 3)}`).join(', ')} кг · моторууд ${M.motors.map(m => fmt(m.m)).join(' / ')} кг · нийт ${fmt(M.total)} кг (ρ ${M.rho})`, 'head');
            }
        });
        on(pane, 'input', e => { if (e.target.dataset.raJoint != null && jog) { jogT[+e.target.dataset.raJoint] = +e.target.value * D2R; const o = e.target.parentElement.querySelector('output'); if (o) o.textContent = `${(+e.target.value).toFixed(0)}°`; } });
        function jogUI() {
            reads.edit.innerHTML = jog ? `<p class="mc-hint">⇅ Гар удирдлага: гулсуур нь зорилтот өнцөг — үе нь хурд/хурдатгалын хязгаартайгаар зөөлөн очно. Үзэг цаасанд хүрвэл (z ≤ 1 мм) зурна.</p>` + jogT.map((v, i) => `<label class="ra-jog" data-tip="${JOINT_NAMES[i]}"><span>J${i + 1}</span><input type="range" min="${JOINT_RANGE[i][0]}" max="${JOINT_RANGE[i][1]}" step="1" value="${Math.round(v * R2D)}" data-ra-joint="${i}"><output>${Math.round(v * R2D)}°</output></label>`).join('')
                : `<p class="mc-hint">✎ текстийг бичээд ✎ дарна. 3D-д чирж эргүүлнэ, wheel zoom. ⇅ — үеийг гараар хөдөлгөх.</p>`;
        }
        function jogStep(dt) {   // smooth joint target: speed and acceleration limited
            const vmax = 60 * D2R, a = 240 * D2R;
            qr = qr.map((v, j) => {
                const e = jogT[j] - v;
                if (Math.abs(e) < 1e-6 && Math.abs(jv[j]) < 1e-3) { jv[j] = 0; return jogT[j]; }
                const vd = Math.sign(e) * Math.min(vmax, Math.sqrt(2 * a * Math.abs(e)));
                jv[j] += clamp(vd - jv[j], -a * dt, a * dt);
                return v + jv[j] * dt;
            });
        }

        // --- jobs: writing, parking ---
        function startJob(plan, extra = {}) {
            const moves = plan.moves.slice();
            if (moves.length) {   // line the joints up first if the arm is not on the path's IK solution (after jogging)
                const p0 = sampleMove(moves[0], 0), q0 = ik(arm, p0, p0.roll).q;
                if (Math.max(...q0.map((v, j) => Math.abs(v - qr[j]))) > 1e-4) moves.unshift(jointMove(qr, q0));
            }
            let t = 0;
            for (const m of moves) { m.t0 = t; t += m.dur; }
            job = {...plan, ...extra, moves, total: t, i: 0, t: 0, done: !moves.length, stroke: null, ferrMax: 0, peak: qr.map(() => 0), sat0: drives.sat, strokesTotal: moves.filter(m => m.pen).length};
            paused = false; $('[data-ra-act="pause"]').setAttribute('aria-pressed', 'false');
        }
        async function startWrite() {
            if (jog) toggleJog(false);
            const text = $('[data-ra="text"]').value, letter = clamp(+$('[data-ra="letter"]').value || 9, 5, 30);
            $('[data-ra="letter"]').value = letter;
            if (!text.trim()) { log('Бичих текст хоосон байна', 'verify'); return; }
            reads.status.textContent = 'Фонт ачаалж, зураас гаргаж байна…';
            codeOn('write', [1, 2, 3, 4, 5, 6]); codeOn('plan', [1, 2, 3, 4, 5, 6, 7, 8, 9]);
            const t0 = performance.now(), res = await textToStrokes(text, paper, letter, script);
            if (disposed) return;
            const plan = planWriting(res.strokes, home(), arm, tipRef());
            startJob(plan, {strokes: res.strokes.length});
            log(`✎ ${script === 'mongol' ? `Монгол бичиг · ${res.lines.length} багана (босоо)` : `Кирилл бичмэл · ${res.lines.length} мөр`} · ${res.strokes.length} зураас (${res.font === 'system' ? 'системийн фонт' : res.font}) · үг бүрийн хэсэг нэг тасралтгүй зураас, цэг/салаа үсэг дуусмагц · бэх ${(plan.inkLen / 1000).toFixed(2)} м · тооцоолсон ${plan.total.toFixed(0)} с · бэлтгэл ${(performance.now() - t0).toFixed(0)} мс`, 'head');
            if (res.converted) log(`ℹ Кирилл ${res.converted} үсгийг монгол бичиг рүү үсэг үсгээр ойролцоо хөрвүүлэв — зөв бичгээр бичүүлэх бол монгол бичгийн гараар оруулна уу`, 'verify');
            log(`ⓘ Төлөвлөгч: 0.25 мм түүвэр, муруйлт (a ${LIMITS.draw.a} мм/с²) ба үеийн хурдны хязгаар, S-муруй · удирдлага: LQR K = [${K.map(k => k.toExponential(2)).join(', ')}] + массын загвар (${fmt(M.total)} кг), 1 кГц`, 'note');
            if (res.truncated) log(`⚠ Текст цаасанд багтсангүй — эхний ${res.lines.length} мөрийг бичнэ (A3 эсвэл жижиг үсэг сонгоно уу)`, 'verify');
            if (plan.unreachable) log(`⚠ ${plan.unreachable} цэг гарын хүрээнээс гадуур — тэнд үзэг хүрэхгүй (L2, L3-ыг уртасгана уу)`, 'verify');
        }
        function stopJob(msg) {
            if (msg) log(msg, 'note');
            startJob(planWriting([], home(), arm, tipRef()), {parking: true, strokes: 0});
            if (job.done) job = null;
        }
        function finishJob() {
            const m = job.moves[job.moves.length - 1];
            if (m.kind === 'joint') qr = m.to.slice(); else { const p = sampleMove(m, m.dur); qr = ik(arm, p, p.roll).q; }
            job.done = true; job.i = job.moves.length;
            if (job.parking) { log(`⌂ Гэрт зөөлөн буцаж ирлээ (${job.total.toFixed(1)} с)`, 'goal'); return; }
            const sat = drives.sat - job.sat0;
            log(`✓ Бичиж дууслаа: ${job.strokes} зураас, ${job.total.toFixed(1)} с · дагах алдаа дээд тал ${job.ferrMax.toFixed(0)} µm · оргил момент ${job.peak.map((v, j) => `J${j + 1} ${v.toFixed(1)}`).join(', ')} Н·м${sat ? ` · ⚠ ${sat} удаа моментын хязгаарт хүрэв` : ''}`, 'goal');
            codeOn('write', [10]);
        }
        function toggleJog(v) { jog = v; if (jog && job) { job = null; log('⏹ Гар удирдлага руу шилжив', 'note'); } jogT = qr.slice(); jv = qr.map(() => 0); $('[data-ra-act="jog"]').setAttribute('aria-pressed', String(jog)); jogUI(); }

        // --- control loop: 1 kHz in simulated time ---
        function controlTick(dt) {
            simClock += dt;
            let mv = null;
            if (job && !job.done && !paused) {
                job.t += dt;
                while (job.i < job.moves.length && job.moves[job.i].t0 + job.moves[job.i].dur <= job.t) { job.i++; job.stroke = null; }
                if (job.i >= job.moves.length) finishJob();
                else {
                    mv = job.moves[job.i];
                    const tau = job.t - mv.t0;
                    if (mv.kind === 'joint') { const s = minJerk(tau / mv.dur); qr = mv.from.map((a, j) => a + (mv.to[j] - a) * s); speedNow = 0; }
                    else { const p = sampleMove(mv, tau); qr = ik(arm, p, p.roll).q; speedNow = p.v; }
                }
            } else if (jog) jogStep(dt);
            const meas = fk(arm, q).at(-1), ref = fk(arm, qr).at(-1);   // following error at the encoder sampling instant
            ferrNow = dist3(meas, ref) * 1000;
            controlStep(drives, qr, arm, M, K, dt);
            const tip = fk(arm, q).at(-1);
            for (let j = 0; j < q.length; j++) tauAcc[j] += drives.tau[j];
            tauN++;
            if (job && !job.done) {
                job.ferrMax = Math.max(job.ferrMax, ferrNow);
                for (let j = 0; j < q.length; j++) job.peak[j] = Math.max(job.peak[j], Math.abs(drives.tau[j]));
                if (mv && mv.pen && tip.z < 0.5) {   // ink follows the REAL pen tip
                    if (!job.stroke) { job.stroke = [{x: tip.x, y: tip.y}]; ink.push(job.stroke); }
                    else { const l = job.stroke[job.stroke.length - 1]; if (Math.hypot(l.x - tip.x, l.y - tip.y) > 0.15) job.stroke.push({x: tip.x, y: tip.y}); }
                }
                logClock += dt;
                if (logClock > 2) { logClock = 0; log(`θ ${q.map((v, j) => `J${j + 1} ${(v * R2D).toFixed(2)}°`).join(' ')} · v ${speedNow.toFixed(0)} мм/с · алдаа ${ferrNow.toFixed(0)} µm · τ ${drives.tau.map(v => v.toFixed(1)).join('/')} Н·м · ${mv && mv.pen ? 'бичиж байна' : 'үзэг дээш'}`, 'move'); }
            }
            if (jog && tip.z <= 1 && tip.x >= paper.x0 && tip.x <= paper.x0 + paper.w && tip.y >= paper.y0 && tip.y <= paper.y0 + paper.h) {
                const lastS = ink[ink.length - 1];
                if (!lastS || !lastS.jog || Math.hypot(lastS.at(-1).x - tip.x, lastS.at(-1).y - tip.y) > 6) { const s = [{x: tip.x, y: tip.y}]; s.jog = true; ink.push(s); } else if (Math.hypot(lastS.at(-1).x - tip.x, lastS.at(-1).y - tip.y) > 0.3) lastS.push({x: tip.x, y: tip.y});
            }
        }
        function advance(dt) { ctrlAcc += dt; while (ctrlAcc >= DRIVE.dt) { ctrlAcc -= DRIVE.dt; controlTick(DRIVE.dt); } }

        // --- buttons ---
        let wide = false, lockRatio = true, fileIdx = 0, script = 'mongol';
        function showFile(i) {
            fileIdx = i; const f = FIRMWARE[i];
            for (const b of pane.querySelectorAll('[data-ra-file]')) b.setAttribute('aria-selected', String(+b.dataset.raFile === i));
            $('.mc-console .rb-src code').innerHTML = hl(f.code);
            $('.mc-console .rb-gutter').textContent = f.code.split('\n').map((_, n) => n + 1).join('\n');
            reads.about.textContent = f.about; reads.copied.textContent = `${f.code.split('\n').length} мөр`;
        }
        function setLayout(l) {
            layout = l; $('.ra-views').dataset.layout = l;
            $('[data-vp="3d"]').hidden = l === '2d'; $('[data-vp="2d"]').hidden = l === '3d';
            resize();
        }
        const onClick = e => {
            const t = e.target.closest('[data-ra-act],[data-ra-axes],[data-ra-paper],[data-ra-tab],[data-ra-file],[data-ra-script]'); if (!t) return;
            if (t.dataset.raScript && t.dataset.raScript !== script) {
                const ta = $('[data-ra="text"]'), was = script;
                script = t.dataset.raScript;
                for (const b of pane.querySelectorAll('[data-ra-script]')) b.setAttribute('aria-checked', String(b.dataset.raScript === script));
                if (ta.value === DEFAULT_TEXT[was]) ta.value = DEFAULT_TEXT[script];
                ta.classList.toggle('ra-mongol', script === 'mongol');
                log(script === 'mongol' ? 'ᠮᠣᠩ Монгол бичиг: босоо багана, дээрээс доош, зүүнээс баруун' : 'Кир Кирилл бичмэл: хэвтээ мөр', 'note');
            }
            const act = t.dataset.raAct;
            if (t.dataset.raAxes) { arm = makeArm(+t.dataset.raAxes, arm.L.length >= 4 ? arm.L : [...arm.L, DEFAULT_LINKS[4][3]]); rebuild(`${arm.axes} тэнхлэг`); }
            if (t.dataset.raPaper) { paperSize = t.dataset.raPaper; ink = []; rebuild('Цаас'); }
            if (t.dataset.raFile != null) showFile(+t.dataset.raFile);
            if (act === 'lock') { lockRatio = !lockRatio; t.setAttribute('aria-pressed', String(lockRatio)); }
            if (act === 'kuka') { arm = makeArm(arm.axes, kukaLinks(arm.axes, arm.L[1])); rebuild('KUKA харьцаа'); }
            if (act === 'land') { landscape = !landscape; ink = []; rebuild('Цаас'); }
            if (act === 'write') startWrite();
            if (act === 'pause') { paused = !paused; t.setAttribute('aria-pressed', String(paused)); }
            if (act === 'stop') stopJob('⏹ Зогсоов — гэр рүү зөөлөн буцаж байна');
            if (act === 'clear') { ink = []; log('⌫ Цаасыг арчив', 'note'); }
            if (act === 'jog') toggleJog(!jog);
            if (act === 'zin' || act === 'zout') view.zoom = clamp(view.zoom * (act === 'zin' ? 1.25 : 0.8), 0.4, 6);
            if (act === 'top') { view.top = !view.top; t.setAttribute('aria-pressed', String(view.top)); }
            if (act === 'vreset') { view.yaw = -Math.PI / 2 - 0.65; view.pitch = 32 * D2R; view.zoom = 1; view.top = false; }
            if (act === 'overlay') { overlay = !overlay; t.setAttribute('aria-pressed', String(overlay)); }
            if (act === 'layout') setLayout(layout === 'split' ? '3d' : layout === '3d' ? '2d' : 'split');
            if (act === 'follow') { view2.follow = !view2.follow; if (view2.follow && view2.zoom < 2.5) view2.zoom = 3; t.setAttribute('aria-pressed', String(view2.follow)); }
            if (act === 'z2reset') { view2.zoom = 1; view2.px = view2.py = 0; view2.follow = false; canvas2.parentElement.querySelector('[data-ra-act="follow"]').setAttribute('aria-pressed', 'false'); }
            if (act === 'copy' && api.copyText) api.copyText(FIRMWARE[fileIdx].code).then(() => { reads.copied.textContent = `${FIRMWARE[fileIdx].file} хуулагдлаа ✓`; });
            if (act === 'copy-all' && api.copyText) api.copyText(FIRMWARE.map(f => `/* ===== ${f.file} ===== */\n${f.code}\n`).join('\n')).then(() => { reads.copied.textContent = `${FIRMWARE.length} файл хуулагдлаа ✓`; });
            if (act === 'expand' || act === 'collapse') { wide = act === 'expand' ? !wide : false; $('.mc-console').classList.toggle('rb-ide-wide', wide); $('[data-ra-act="collapse"]').hidden = !wide; $('.mc-console .rb-expand').textContent = wide ? '✕ Жижигрүүлэх' : '⤢'; }
            if (t.dataset.raTab) for (const b of pane.querySelectorAll('[data-ra-tab]')) { const sel = b === t; b.setAttribute('aria-selected', String(sel)); pane.querySelector(`[data-ra-pane="${b.dataset.raTab}"]`).hidden = !sel; }
        };
        on(pane, 'click', onClick);
        if (docked) on(canvas2.parentElement, 'click', onClick);   // the docked 2D view's own buttons
        on(window, 'keydown', e => { if (e.key === 'Escape' && wide) { wide = false; $('.mc-console').classList.remove('rb-ide-wide'); $('[data-ra-act="collapse"]').hidden = true; } });

        // --- canvases ---
        let cam = null, cw = 300, ch = 300, c2w = 300, c2h = 300, ratio = 1;
        function fit(cv, box) { const w = Math.max(160, box.clientWidth), h = Math.max(160, box.clientHeight); cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio); return [w, h]; }
        function resize() {
            ratio = Math.min(window.devicePixelRatio || 1, 2);
            const b3 = canvas.parentElement, b2 = canvas2.parentElement;
            if (!b3.hidden) [cw, ch] = fit(canvas, b3);
            if (!b2.hidden && b2.clientWidth) [c2w, c2h] = fit(canvas2, b2);
        }
        const observer = new ResizeObserver(resize);
        observer.observe(canvas.parentElement); observer.observe(canvas2.parentElement);
        const norm = v => { const n = Math.hypot(v.x, v.y, v.z) || 1; return {x: v.x / n, y: v.y / n, z: v.z / n}; };
        const cross = (a, b) => ({x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x});
        function camera() {
            const t = {x: 0, y: paper.y0 * 0.6 + paper.h * 0.35, z: arm.L[0] * 0.55}, reachSpan = Math.max(paper.y0 + paper.h, (arm.L[1] + arm.L[2]) * 0.8);
            const pitch = view.top ? 89 * D2R : view.pitch, yaw = view.top ? -Math.PI / 2 : view.yaw, dist = reachSpan * (view.top ? 1.25 : 2.2) / view.zoom;
            const c = {x: t.x + dist * Math.cos(pitch) * Math.cos(yaw), y: t.y + dist * Math.cos(pitch) * Math.sin(yaw), z: t.z + dist * Math.sin(pitch)};
            const f = norm({x: t.x - c.x, y: t.y - c.y, z: t.z - c.z}), r = norm({x: f.y, y: -f.x, z: 0}), u = cross(r, f);
            cam = {c, f, r, u, focal: Math.min(cw * 1.35, ch * 1.5) * 0.95};
        }
        const project = p => { const dx = p.x - cam.c.x, dy = p.y - cam.c.y, dz = p.z - cam.c.z, z = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z; return {x: cw / 2 + cam.focal * (dx * cam.r.x + dy * cam.r.y + dz * cam.r.z) / z, y: ch / 2 - cam.focal * (dx * cam.u.x + dy * cam.u.y + dz * cam.u.z) / z, z}; };
        const LIGHT = norm({x: -0.4, y: -0.5, z: 0.8});
        let polys = [];
        function poly(pts, rgb, alpha = 1, flat = false) {
            const pr = pts.map(project); if (pr.some(p => p.z < 5)) return;
            let k = 1;
            if (!flat) { const a = pts[0], b = pts[1], c = pts[pts.length - 1], n = norm(cross({x: b.x - a.x, y: b.y - a.y, z: b.z - a.z}, {x: c.x - a.x, y: c.y - a.y, z: c.z - a.z})); k = 0.45 + 0.55 * Math.abs(n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z); }
            polys.push({pr, fill: `rgba(${rgb.map(v => Math.round(v * k)).join(',')},${alpha})`, depth: pr.reduce((s, p) => s + p.z, 0) / pr.length});
        }
        // a beam between two points with a square section; side = horizontal unit perpendicular to the arm
        function beam(a, b, side, w, h, rgb) {
            const u = norm({x: b.x - a.x, y: b.y - a.y, z: b.z - a.z}), v = side, n = norm(cross(u, v));
            const c = (p, sv, sn) => ({x: p.x + v.x * sv * w / 2 + n.x * sn * h / 2, y: p.y + v.y * sv * w / 2 + n.y * sn * h / 2, z: p.z + v.z * sv * w / 2 + n.z * sn * h / 2});
            const A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)];
            for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; poly([A[i], A[j], B[j], B[i]], rgb); }
            poly(A, rgb); poly(B, rgb);
        }
        // a joint drum: cylinder along `axis` at p
        function drum(p, axis, e1, e2, r, len, rgb) {
            const n = 16, ring = s => Array.from({length: n}, (_, i) => { const a = i / n * TAU; return {x: p.x + axis.x * s + (e1.x * Math.cos(a) + e2.x * Math.sin(a)) * r, y: p.y + axis.y * s + (e1.y * Math.cos(a) + e2.y * Math.sin(a)) * r, z: p.z + axis.z * s + (e1.z * Math.cos(a) + e2.z * Math.sin(a)) * r}; });
            const A = ring(-len / 2), B = ring(len / 2);
            for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly([A[i], A[j], B[j], B[i]], rgb); }
            poly(A, rgb); poly(B, rgb);
        }
        function cylZ(p, r, z0, z1, rgb, n = 20) {
            const ring = z => Array.from({length: n}, (_, i) => ({x: p.x + r * Math.cos(i / n * TAU), y: p.y + r * Math.sin(i / n * TAU), z}));
            const A = ring(z0), B = ring(z1);
            for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly([A[i], A[j], B[j], B[i]], rgb); }
            poly(B, rgb);
        }
        function line3(a, b, color, w = 1) { const p = project(a), r = project(b); if (p.z < 5 || r.z < 5) return; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(r.x, r.y); ctx.stroke(); }
        // arc in the plane (e1, e2) around c, angles a0 → a1
        function arc3(c, e1, e2, r, a0, a1, color, w, head = false) {
            const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 0.08)), P = a => project({x: c.x + (e1.x * Math.cos(a) + e2.x * Math.sin(a)) * r, y: c.y + (e1.y * Math.cos(a) + e2.y * Math.sin(a)) * r, z: c.z + (e1.z * Math.cos(a) + e2.z * Math.sin(a)) * r});
            ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath();
            let ok = false, prev = null, cur = null;
            for (let i = 0; i <= n; i++) { const p = P(a0 + (a1 - a0) * i / n); if (p.z < 5) { ok = false; continue; } if (ok) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); ok = true; prev = cur; cur = p; }
            ctx.stroke();
            if (head && prev && cur) { const ang = Math.atan2(cur.y - prev.y, cur.x - prev.x); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(cur.x + Math.cos(ang) * 7, cur.y + Math.sin(ang) * 7); ctx.lineTo(cur.x + Math.cos(ang + 2.4) * 6, cur.y + Math.sin(ang + 2.4) * 6); ctx.lineTo(cur.x + Math.cos(ang - 2.4) * 6, cur.y + Math.sin(ang - 2.4) * 6); ctx.fill(); }
        }
        function arrow3(a, v, k, color) {
            const b = {x: a.x + v.x * k, y: a.y + v.y * k, z: a.z + v.z * k}, p = project(a), r = project(b);
            if (p.z < 5 || r.z < 5 || Math.hypot(r.x - p.x, r.y - p.y) < 4) return;
            ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(r.x, r.y); ctx.stroke();
            const ang = Math.atan2(r.y - p.y, r.x - p.x); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(r.x + Math.cos(ang) * 6, r.y + Math.sin(ang) * 6); ctx.lineTo(r.x + Math.cos(ang + 2.5) * 6, r.y + Math.sin(ang + 2.5) * 6); ctx.lineTo(r.x + Math.cos(ang - 2.5) * 6, r.y + Math.sin(ang - 2.5) * 6); ctx.fill();
        }
        function draw() {
            camera(); polys = [];
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, '#0b1526'); g.addColorStop(1, '#070d18'); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
            // table, grid, paper with margins
            const T = 380, tbl = [{x: -T, y: -160, z: 0}, {x: T, y: -160, z: 0}, {x: T, y: paper.y0 + paper.h + 120, z: 0}, {x: -T, y: paper.y0 + paper.h + 120, z: 0}].map(project);
            if (tbl.every(p => p.z > 5)) { ctx.fillStyle = '#1b2433'; ctx.beginPath(); tbl.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fill(); }
            for (let x = -T; x <= T; x += 50) line3({x, y: -160, z: 0}, {x, y: paper.y0 + paper.h + 120, z: 0}, '#243045');
            for (let y = -150; y <= paper.y0 + paper.h + 120; y += 50) line3({x: -T, y, z: 0}, {x: T, y, z: 0}, '#243045');
            const P0 = {x: paper.x0, y: paper.y0}, pc = [[0, 0], [paper.w, 0], [paper.w, paper.h], [0, paper.h]].map(([a, b]) => project({x: P0.x + a, y: P0.y + b, z: 0.2}));
            if (pc.every(p => p.z > 5)) { ctx.fillStyle = '#f8fafc'; ctx.beginPath(); pc.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fill(); }
            ctx.setLineDash([4, 4]);
            for (const [a, b, c, d] of [[MARGIN, MARGIN, paper.w - MARGIN, MARGIN], [paper.w - MARGIN, MARGIN, paper.w - MARGIN, paper.h - MARGIN], [paper.w - MARGIN, paper.h - MARGIN, MARGIN, paper.h - MARGIN], [MARGIN, paper.h - MARGIN, MARGIN, MARGIN]]) line3({x: P0.x + a, y: P0.y + b, z: 0.3}, {x: P0.x + c, y: P0.y + d, z: 0.3}, '#cbd5e1');
            ctx.setLineDash([]);
            label({x: P0.x + paper.w / 2, y: P0.y - 12, z: 0}, `${paperSize} · ${paper.w}×${paper.h} мм`, '#94a3b8');
            // reach circle on the table
            ctx.setLineDash([6, 6]); ctx.strokeStyle = paper.fits ? 'rgba(74,222,128,.45)' : 'rgba(248,113,113,.6)'; ctx.lineWidth = 1.2; ctx.beginPath();
            let pen = false;
            for (let i = 0; i <= 72; i++) { const a = -Math.PI / 2 + (i / 72) * Math.PI, p = project({x: paper.rMax * Math.sin(a), y: paper.rMax * Math.cos(a), z: 0.5}); if (p.z < 5) { pen = false; continue; } if (pen) ctx.lineTo(p.x, p.y); else { ctx.moveTo(p.x, p.y); pen = true; } }
            ctx.stroke(); ctx.setLineDash([]);
            // ink
            ctx.strokeStyle = '#1d4ed8'; ctx.lineWidth = Math.max(1, cam.focal / 900); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            for (const s of ink) { ctx.beginPath(); let started = false; for (const p of s) { const r = project({x: p.x, y: p.y, z: 0.4}); if (r.z < 5) continue; if (started) ctx.lineTo(r.x, r.y); else { ctx.moveTo(r.x, r.y); started = true; } } ctx.stroke(); }
            // the arm (actual joint angles)
            const pts = fk(arm, q), yaw = q[0], hd = {x: Math.sin(yaw), y: Math.cos(yaw), z: 0}, side = {x: Math.cos(yaw), y: -Math.sin(yaw), z: 0}, Z = {x: 0, y: 0, z: 1};
            // KUKA-style body: dark foot, orange rotating column with the A2 motor, wide upper arm,
            // elbow housing with the motors behind it, slim forearm, round wrist and flange
            const ORANGE = [56, 189, 248], DARK = [38, 38, 44], GREY = [100, 108, 120], s1 = arm.L[1] / 290;
            const B = (lx, ly, lz) => ({x: hd.x * ly + side.x * lx, y: hd.y * ly + side.y * lx, z: lz});
            const off = (p, k, d) => ({x: p.x + d.x * k, y: p.y + d.y * k, z: p.z + d.z * k});
            cylZ({x: 0, y: 0}, 95 * s1, 0, 26 * s1, DARK);
            cylZ({x: 0, y: 0}, 78 * s1, 26 * s1, 44 * s1, GREY);
            beam(B(0, -10 * s1, 44 * s1), B(0, -10 * s1, arm.L[0] - 30 * s1), side, 120 * s1, 110 * s1, ORANGE);       // carousel
            drum(B(62 * s1, -10 * s1, arm.L[0] - 60 * s1), side, hd, Z, 30 * s1, 40 * s1, DARK);                         // A1/A2 motor
            const u2 = norm({x: pts[2].x - pts[1].x, y: pts[2].y - pts[1].y, z: pts[2].z - pts[1].z}), u3 = norm({x: pts[3].x - pts[2].x, y: pts[3].y - pts[2].y, z: pts[3].z - pts[2].z});
            drum(pts[1], side, hd, Z, 52 * s1, 132 * s1, DARK);                                                         // shoulder A2
            beam(off(pts[1], -30 * s1, u2), pts[2], side, 74 * s1, 86 * s1, ORANGE);                                    // upper arm
            drum(pts[2], side, hd, Z, 40 * s1, 100 * s1, DARK);                                                         // elbow A3
            beam(off(pts[2], -0.32 * arm.L[2], u3), off(pts[2], 0.30 * arm.L[2], u3), side, 82 * s1, 72 * s1, ORANGE);  // elbow housing + motors behind
            drum(off(pts[2], -0.30 * arm.L[2], u3), u3, side, cross(u3, side), 26 * s1, 44 * s1, GREY);                 // A4–A6 motors
            beam(off(pts[2], 0.28 * arm.L[2], u3), off(pts[3], -12 * s1, u3), side, 52 * s1, 48 * s1, ORANGE);          // slim forearm
            drum(pts[3], side, hd, Z, 30 * s1, 62 * s1, ORANGE);                                                        // wrist A5
            const tip = pts[pts.length - 1], penTop = arm.axes === 3 ? pts[2] : pts[3];
            const pd = norm({x: tip.x - penTop.x, y: tip.y - penTop.y, z: tip.z - penTop.z});
            let holder = null;
            if (arm.axes > 3) {
                holder = {x: tip.x - pd.x * 40, y: tip.y - pd.y * 40, z: tip.z - pd.z * 40};
                beam(pts[3], holder, side, 30 * s1, 30 * s1, DARK);                                                     // flange A6 + holder
                if (arm.axes > 4) { const roll = q[4], e1 = {x: Math.cos(roll), y: Math.sin(roll), z: 0}; drum({x: holder.x, y: holder.y, z: holder.z + 6}, Z, e1, cross(Z, e1), 20, 10, [56, 189, 248]); }
                beam(holder, {x: tip.x - pd.x * 4, y: tip.y - pd.y * 4, z: tip.z - pd.z * 4}, side, 10, 10, [37, 99, 235]);
            } else beam({x: tip.x - pd.x * 45, y: tip.y - pd.y * 45, z: tip.z - pd.z * 45}, {x: tip.x - pd.x * 4, y: tip.y - pd.y * 4, z: tip.z - pd.z * 4}, side, 10, 10, [37, 99, 235]);
            polys.sort((a, b) => b.depth - a.depth);
            for (const p of polys) { ctx.fillStyle = p.fill; ctx.beginPath(); p.pr.forEach((r, i) => i ? ctx.lineTo(r.x, r.y) : ctx.moveTo(r.x, r.y)); ctx.closePath(); ctx.fill(); }
            const tp = project(tip); if (tp.z > 5) { ctx.fillStyle = tip.z < 1 ? '#ef4444' : '#7dd3fc'; ctx.beginPath(); ctx.arc(tp.x, tp.y, 3.5, 0, TAU); ctx.fill(); }
            if (overlay) {
                // angle sensors: a disc on every joint axis, the measured angle as an arc + pointer; torque as an orange arc with an arrow
                const a2 = q[1], a3 = a2 + q[2], a4 = a3 + (q[3] || 0);
                const sensors = [
                    {c: {x: 0, y: 0, z: 50 * s1}, e1: {x: 0, y: 1, z: 0}, e2: {x: 1, y: 0, z: 0}, r: 125 * s1, ref: 0, val: q[0]},
                    {c: pts[1], e1: hd, e2: Z, r: 72 * s1, ref: 0, val: q[1]},
                    {c: pts[2], e1: hd, e2: Z, r: 58 * s1, ref: a2, val: q[2]}
                ];
                if (arm.axes > 3) sensors.push({c: pts[3], e1: hd, e2: Z, r: 44 * s1, ref: a3, val: q[3]});
                if (arm.axes > 4 && holder) sensors.push({c: {x: holder.x, y: holder.y, z: holder.z + 6}, e1: {x: 1, y: 0, z: 0}, e2: {x: 0, y: 1, z: 0}, r: 30, ref: 0, val: q[4]});
                sensors.forEach((s, j) => {
                    arc3(s.c, s.e1, s.e2, s.r, 0, TAU, 'rgba(74,222,128,.35)', 1);
                    arc3(s.c, s.e1, s.e2, s.r, s.ref, s.ref + s.val, '#4ade80', 2.5);
                    const end = s.ref + s.val, pe = {x: s.c.x + (s.e1.x * Math.cos(end) + s.e2.x * Math.sin(end)) * s.r * 1.12, y: s.c.y + (s.e1.y * Math.cos(end) + s.e2.y * Math.sin(end)) * s.r * 1.12, z: s.c.z + (s.e1.z * Math.cos(end) + s.e2.z * Math.sin(end)) * s.r * 1.12};
                    line3(s.c, pe, '#4ade80', 1.5);
                    const frac = clamp(tauShow[j] / M.motors[j].rated, -1, 1);
                    if (Math.abs(frac) > 0.005) arc3(s.c, s.e1, s.e2, s.r + 12 * s1, end, end + frac * Math.PI, Math.abs(frac) > 0.8 ? '#f87171' : '#38bdf8', 3, true);
                    label({x: pe.x, y: pe.y, z: pe.z + 16 * s1}, `J${j + 1} ${(s.val * R2D).toFixed(2)}° · ${tauShow[j].toFixed(1)} Н·м`, '#bbf7d0', 10);
                });
                // link speeds: elbow, wrist, pen tip
                const kV = 0.45;
                linkVec.forEach((v, i) => { if (v) arrow3([pts[2], pts[3], tip][i], v, kV, '#22d3ee'); });
            } else {
                for (let i = 1; i <= (arm.axes > 3 ? 3 : 2); i++) label({x: pts[i].x, y: pts[i].y, z: pts[i].z + 38}, `J${i + 1}`, '#bae6fd');
                label({x: 0, y: -10, z: 30}, 'J1', '#bae6fd');
            }
        }
        function label(p, text, color, size = 11) { const r = project(p); if (r.z < 5) return; ctx.font = `700 ${size}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(7,13,24,.85)'; ctx.strokeText(text, r.x, r.y); ctx.fillStyle = color; ctx.fillText(text, r.x, r.y); }

        // --- 2D: the sheet seen from above, how the text is being written ---
        let v2map = null;
        function draw2d() {
            const W = c2w, H = c2h, c = ctx2;
            c.setTransform(ratio, 0, 0, ratio, 0, 0);
            c.fillStyle = '#0a1220'; c.fillRect(0, 0, W, H);
            const tip = fk(arm, q).at(-1), base = Math.min((W - 28) / paper.w, (H - 74) / paper.h), sc = base * view2.zoom;
            const cx = view2.follow ? tip.x : paper.x0 + paper.w / 2 + view2.px, cy = view2.follow ? tip.y : paper.y0 + paper.h / 2 + view2.py;
            const X = x => W / 2 + (x - cx) * sc, Y = y => H / 2 - 8 - (y - cy) * sc;   // far edge of the sheet at the top
            v2map = {sc};
            c.fillStyle = '#f8fafc'; c.fillRect(X(paper.x0), Y(paper.y0 + paper.h), paper.w * sc, paper.h * sc);
            c.setLineDash([4, 4]); c.strokeStyle = '#cbd5e1'; c.lineWidth = 1;
            c.strokeRect(X(paper.x0 + MARGIN), Y(paper.y0 + paper.h - MARGIN), (paper.w - 2 * MARGIN) * sc, (paper.h - 2 * MARGIN) * sc); c.setLineDash([]);
            c.lineCap = 'round'; c.lineJoin = 'round';
            const path = (m, from = 0, step = 3) => { c.beginPath(); c.moveTo(X(m.x[from]), Y(m.y[from])); for (let i = from + step; i < m.n; i += step) c.lineTo(X(m.x[i]), Y(m.y[i])); c.lineTo(X(m.x[m.n - 1]), Y(m.y[m.n - 1])); c.stroke(); };
            let done = 0, cur = null;
            if (job) {
                // what is still to be written: light grey; the next pen-up hop: dashed orange
                c.strokeStyle = 'rgba(100,116,139,.45)'; c.lineWidth = Math.max(0.8, 0.35 * sc);
                for (let k = job.i; k < job.moves.length; k++) if (job.moves[k].pen) path(job.moves[k]);
                cur = job.moves[job.i];
                if (cur && cur.kind === 'hop') { c.setLineDash([5, 4]); c.strokeStyle = '#38bdf8'; c.lineWidth = 1.2; path(cur, 0, 2); c.setLineDash([]); }
                for (let k = 0; k < Math.min(job.i, job.moves.length); k++) if (job.moves[k].pen) done++;
            }
            c.strokeStyle = '#1d4ed8'; c.lineWidth = Math.max(1, 0.5 * sc);   // 0.5 mm pen
            for (const s of ink) { if (s.length < 2) continue; c.beginPath(); c.moveTo(X(s[0].x), Y(s[0].y)); for (let i = 1; i < s.length; i++) c.lineTo(X(s[i].x), Y(s[i].y)); c.stroke(); }
            // pen: red dot on the paper, a growing yellow ring when lifted
            const px = X(tip.x), py = Y(tip.y), down = tip.z < 0.5;
            c.strokeStyle = 'rgba(56,189,248,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(px - 14, py); c.lineTo(px + 14, py); c.moveTo(px, py - 14); c.lineTo(px, py + 14); c.stroke();
            if (down) { c.fillStyle = '#ef4444'; c.beginPath(); c.arc(px, py, 4, 0, TAU); c.fill(); }
            else { c.strokeStyle = '#0ea5e9'; c.lineWidth = 2; c.beginPath(); c.arc(px, py, 4 + Math.min(18, tip.z * 0.5), 0, TAU); c.stroke(); }
            // robot base direction and a 10 mm scale bar
            c.font = '600 10px ui-monospace,monospace'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
            const by = Math.min(H - 24, Y(paper.y0) + 14);
            c.fillStyle = '#94a3b8'; c.fillText('▼ робот', X(0), by);
            c.strokeStyle = '#e2e8f0'; c.lineWidth = 2; c.beginPath(); c.moveTo(W - 14 - 10 * sc, 40); c.lineTo(W - 14, 40); c.stroke();
            c.textAlign = 'right'; c.fillStyle = '#e2e8f0'; c.fillText('10 мм', W - 14, 35);
            c.textAlign = 'left'; c.fillStyle = '#cbd5e1';
            const info = job ? `зураас ${done}/${job.strokesTotal} · ${speedNow.toFixed(0)} мм/с · ${down ? 'бичиж байна' : `үзэг ${tip.z.toFixed(1)} мм дээр`}` : `үзэг ${tip.z.toFixed(1)} мм · ×${view2.zoom.toFixed(1)}`;
            c.fillText(info, 10, H - 8);
        }
        // orbit / zoom (3D)
        let orbit = null, pan2 = null;
        on(canvas, 'pointerdown', e => { canvas.focus({preventScroll: true}); orbit = {x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch}; canvas.setPointerCapture?.(e.pointerId); view.top = false; });
        on(canvas, 'pointermove', e => { if (!orbit) return; view.yaw = orbit.yaw - (e.clientX - orbit.x) * 0.008; view.pitch = clamp(orbit.pitch + (e.clientY - orbit.y) * 0.006, 5 * D2R, 89 * D2R); });
        for (const t of ['pointerup', 'pointercancel']) on(canvas, t, () => { orbit = null; });
        on(canvas, 'wheel', e => { e.preventDefault(); view.zoom = clamp(view.zoom * Math.exp(-clamp(e.deltaY, -120, 120) * 0.0015), 0.4, 6); }, {passive: false});
        // pan / zoom (2D)
        on(canvas2, 'pointerdown', e => { canvas2.focus({preventScroll: true}); pan2 = {x: e.clientX, y: e.clientY, px: view2.px, py: view2.py}; canvas2.setPointerCapture?.(e.pointerId); });
        on(canvas2, 'pointermove', e => { if (!pan2 || view2.follow || !v2map) return; view2.px = pan2.px - (e.clientX - pan2.x) / v2map.sc; view2.py = pan2.py + (e.clientY - pan2.y) / v2map.sc; });
        for (const t of ['pointerup', 'pointercancel']) on(canvas2, t, () => { pan2 = null; });
        on(canvas2, 'wheel', e => { e.preventDefault(); view2.zoom = clamp(view2.zoom * Math.exp(-clamp(e.deltaY, -120, 120) * 0.002), 0.6, 14); }, {passive: false});

        // --- HUD ---
        let codeState = '';
        function hud() {
            const pts = fk(arm, q), tip = pts.at(-1);
            if (prevPts && simClock > prevClock) {
                const dt = simClock - prevClock;
                linkVec = [pts[2], pts[3], tip].map((p, i) => { const o = [prevPts[2], prevPts[3], prevPts.at(-1)][i]; return {x: (p.x - o.x) / dt, y: (p.y - o.y) / dt, z: (p.z - o.z) / dt}; });
                linkV = linkVec.map(v => Math.hypot(v.x, v.y, v.z));
            } else if (!prevPts || simClock === prevClock) { linkVec = []; linkV = [0, 0, 0]; }
            prevPts = pts; prevClock = simClock;
            if (tauN) { tauShow = tauAcc.map(v => v / tauN); tauAcc = tauAcc.map(() => 0); tauN = 0; }
            reads.tip.textContent = `${tip.x.toFixed(1)}, ${tip.y.toFixed(1)}, ${tip.z.toFixed(2)}`;
            reads.vel.textContent = `${linkV[2].toFixed(0)} мм/с`;
            reads.ferr.textContent = `${ferrNow.toFixed(0)} / ${job ? job.ferrMax.toFixed(0) : '—'} µm`;
            reads.paper.textContent = `${paperSize} ${landscape ? 'хэвтээ' : 'босоо'} · ${paper.fits ? 'хүрнэ ✓' : 'бүтэн хүрэхгүй ⚠'}`;
            reads.enc.innerHTML = q.map((v, j) => `<tr data-tip="${JOINT_NAMES[j]} · MT6835: ${encCounts(v)} / 2097152"><td>J${j + 1}</td><td>${encCounts(v)}</td><td>${(Math.round(v / ENC.lsb) * ENC.lsb * R2D).toFixed(3)}</td></tr>`).join('');
            const d = dynamics(arm, M, q);
            reads.dyn.innerHTML = q.map((_, j) => { const f = clamp(Math.abs(tauShow[j]) / M.motors[j].rated, 0, 1); return `<tr data-tip="J${j + 1}: таталцал ${d.tauG[j].toFixed(2)} Н·м, даац ${d.force[j].toFixed(1)} Н, инерц ${d.inertia[j].toFixed(3)} кг·м², нэрлэсэн ${M.motors[j].rated} Н·м"><td>J${j + 1}</td><td>${(drives.qd[j] * R2D).toFixed(1)}</td><td><span class="mc-bar" style="--v:${f}"></span>${tauShow[j].toFixed(2)}</td></tr>`; }).join('');
            reads.linkv.innerHTML = [['Тохой', 0], ['Бугуй', 1], ['Үзэг', 2]].map(([n, i]) => `<div><dt>${n} v</dt><dd>${linkV[i].toFixed(0)} мм/с</dd></div>`).join('') + `<div data-tip="J2 даах жин: мөр-ээс гадагш бүх масс × g"><dt>J2 даац</dt><dd>${d.force[1].toFixed(1)} Н</dd></div>`;
            for (const el of pane.querySelectorAll('[data-ra-peak]')) { const j = +el.dataset.raPeak; el.textContent = job && job.peak[j] != null ? `${job.peak[j].toFixed(2)} Н·м` : '—'; }
            if (job) {
                const pct = job.done ? 100 : Math.min(99, Math.floor(job.t / Math.max(job.total, 1e-6) * 100));
                reads.pct.textContent = pct + '%'; reads.time.textContent = `${job.t.toFixed(1)} / ${job.total.toFixed(1)} с`;
                const mv = job.moves[job.i];
                reads.status.textContent = job.done ? (job.parking ? 'Гэрт ✓' : 'Бичиж дууслаа ✓') : paused ? 'Түр зогссон' : !mv ? '' : mv.kind === 'joint' ? '⟳ Үеүдийг эгнээнд оруулж байна' : mv.pen ? '✎ Бичиж байна' : job.parking ? '⌂ Гэр рүү' : '↕ Үзэг дээш · дараагийн зураас';
                const st = job.done ? 'done' : mv && mv.pen ? 'draw' : 'hop';
                if (st !== codeState) { codeState = st; if (st !== 'done') { codeOn('write', st === 'draw' ? [7, 9] : [7, 8]); codeOn('ctrl', [1, 2, 3, 4, 5, 6, 7, 8]); codeOn('ik', arm.axes > 4 ? [2, 3, 4, 5, 6, 7, 8] : arm.axes > 3 ? [2, 3, 4, 5, 6, 7] : [2, 4, 5, 6]); } else codeOn('ctrl', []); }
            } else { reads.pct.textContent = '0%'; reads.time.textContent = '—'; reads.status.textContent = jog ? '⇅ Гар удирдлага' : 'Бэлэн'; }
        }
        function tick(now) {
            if (disposed) return;
            frame = requestAnimationFrame(tick);
            if (hidden) { last = 0; return; }
            const dt = last ? Math.min((now - last) / 1000, 0.1) : 0; last = now;
            advance(dt * (+$('[data-ra="speed"]').value || 1));
            hud();
            if (layout !== '2d') draw();
            if (docked ? canvas2.offsetParent !== null : layout !== '3d') draw2d();
        }

        rebuild('Robot arm'); resize(); codeOn('lqr', [1, 2, 3, 4, 5, 6, 7, 8, 9]); loadFont('mongol');
        log('✎ Текстийг монгол бичгээр (босоо, дээрээс доош) цаасан дээр бичнэ: ✎ дарна. Кирилл бичмэл рүү «Кир» товчоор шилжинэ. Тэнхлэг (3/4/5), хэсгийн урт (L1…L4), цаас (A4/A3, хэвтээ/босоо), үсгийн хэмжээг дээрээс тохируулна.', 'note');
        log(`ⓘ Удирдлага: үе бүр дээр MT6835 21 бит өнцгийн мэдрэгч → 1 кГц LQR (K = [${K.map(k => k.toExponential(2)).join(', ')}], Риккати ${lqr.iterations} алхам) + массын загвар → CAN-FD моментын драйв. Хобби PWM servo ашиглахгүй.`, 'note');
        frame = requestAnimationFrame(tick);
        return {
            show(v) { hidden = !v; if (v) resize(); },
            destroy() { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); events.abort(); },
            advance(sec) { for (let i = 0; i < sec * 60; i++) advance(1 / 60); },
            click(sel) { const el = pane.querySelector(sel); if (el) el.click(); },
            get job() { return job; },
            get drives() { return drives; },
            get model() { return M; },
            get ink() { return ink; }
        };
    }

    window.RobotLabArm = {mount, kukaLinks, KUKA, makeArm, fk, ik, reach, placePaper, thin, trace, simplify, orderStrokes, writeOrder, toMongolScript, planWriting, buildMove, sampleMove, jointMove, minJerk, LIMITS, massModel, massPoints, dynamics, lqrGains, LQR, LQR_HOLD, createDrives, controlStep, DRIVE, ENC, encCounts, MOTOR, SECTION, ALU, TOOL, PAPER, JOINT_RANGE, DEFAULT_LINKS, PEN_UP, FIRMWARE, CODE};
}());
