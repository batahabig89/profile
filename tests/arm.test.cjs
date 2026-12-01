// Run with: node --test tests/arm.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sandbox = {window: {}};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../templates/robot/arm.js'), 'utf8'), sandbox);
const A = sandbox.window.RobotLabArm;

test('3, 4 and 5 axis arms: inverse kinematics puts the pen exactly on every point of the sheet', () => {
    for (const axes of [3, 4, 5]) for (const size of ['A4', 'A3']) for (const land of [false, true]) {
        const arm = A.makeArm(axes), paper = A.placePaper(arm, size, land);
        for (let x = paper.x0 + 15; x <= paper.x0 + paper.w - 15; x += 20) for (let y = paper.y0 + 15; y <= paper.y0 + paper.h - 15; y += 20) for (const z of [0, A.PEN_UP]) {
            const r = A.ik(arm, {x, y, z}, 0.3), pts = A.fk(arm, r.q), tip = pts[pts.length - 1];
            assert(r.ok, `${axes}ax ${size} reaches (${x.toFixed(0)}, ${y.toFixed(0)})`);
            assert(Math.hypot(tip.x - x, tip.y - y, tip.z - z) < 1e-6);
            assert.equal(r.q.length, axes);
            if (axes > 3) { const w = pts[3]; assert(Math.hypot(w.x - tip.x, w.y - tip.y) < 1e-6 && w.z > tip.z, 'pen kept vertical'); }
        }
    }
});

test('link lengths are adjustable and clamped; a short arm reports that the sheet does not fit', () => {
    const arm = A.makeArm(4, [150, 10, 9999, 90]);
    assert.deepEqual([...arm.L], [150, 40, 500, 90]);
    assert.equal(A.makeArm(3).L.length, 3); assert.equal(A.makeArm(5).L.length, 4); assert.equal(A.makeArm(7).axes, 4);
    const small = A.placePaper(A.makeArm(4, [150, 120, 110, 90]), 'A3', false);
    assert.equal(small.fits, false);
    assert.equal(A.ik(A.makeArm(4, [150, 120, 110, 90]), {x: 0, y: 900, z: 0}).ok, false, 'out of reach is flagged');
});

test('handwriting pipeline: thinning gives 1-pixel strokes, tracing and line ordering keep them', () => {
    const w = 60, h = 30, img = new Uint8Array(w * h);
    for (let y = 5; y < 25; y++) for (let x = 5; x < 11; x++) img[y * w + x] = 1;        // thick │
    for (let y = 19; y < 25; y++) for (let x = 5; x < 30; x++) img[y * w + x] = 1;       // thick ─
    for (let y = 5; y < 12; y++) for (let x = 40; x < 55; x++) img[y * w + x] = 1;       // separate blob
    A.thin(img, w, h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (img[y * w + x]) assert(!(img[y * w + x + 1] && img[(y + 1) * w + x] && img[(y + 1) * w + x + 1]), 'no 2×2 blocks left');
    const strokes = A.trace(img, w, h);
    assert(strokes.length >= 2 && strokes.every(s => s.length >= 3));
    const ordered = A.orderStrokes([{line: 1, pts: [{x: 5, y: 0}, {x: 9, y: 0}]}, {line: 0, pts: [{x: 50, y: 10}, {x: 40, y: 10}]}, {line: 0, pts: [{x: 0, y: 10}, {x: 10, y: 10}]}]);
    assert.deepEqual([...ordered.map(s => s.line)], [0, 0, 1], 'line by line');
});

test('writing order: a word is one continuous stroke — teeth out and back, the main stroke last, a dot right after its letter', () => {
    const w = 30, h = 45, img = new Uint8Array(w * h), set = (x, y) => { img[y * w + x] = 1; };
    for (let y = 2; y <= 40; y++) set(10, y);                                             // backbone, top → bottom
    for (const ty of [10, 20, 30]) for (let x = 11; x <= 16; x++) set(x, ty);              // three teeth
    set(20, 15); set(21, 15); set(20, 16);                                                 // a dot beside the second letter
    const st = A.writeOrder(img, w, h, 'down').map(s => [...s]);
    assert.equal(st.length, 3, 'backbone split once for the dot');
    assert.deepEqual({...st[0][0]}, {x: 10, y: 2}, 'starts at the top end');
    const all = st[0].concat(st[2]);
    const tips = [10, 20, 30].map(ty => all.findIndex(p => p.x === 16 && p.y === ty));
    assert(tips.every(i => i > 0) && tips[0] < tips[1] && tips[1] < tips[2], 'every tooth written fully, in order');
    assert(st[1].every(p => p.x >= 20), 'the dot is the middle stroke');
    assert(st[0].at(-1).y > 16 && st[0].at(-1).y < 20, 'the dot comes right after the backbone has passed it, not after the word');
    assert.deepEqual({...st[2].at(-1)}, {x: 10, y: 40}, 'the word ends at the bottom');
    const m = A.toMongolScript('Сайн байна уу.');
    assert.equal(m.text, 'ᠰᠠᠢᠨ ᠪᠠᠢᠨᠠ ᠤᠤ᠃'); assert.equal(m.converted, 11);
});

test('motion plan: look-ahead S-curve starts and stops at rest, respects acceleration, lifts between strokes, parks at home', () => {
    const arm = A.makeArm(5), paper = A.placePaper(arm, 'A4', false), home = {x: 0, y: paper.y0 + 80, z: 110}, cy = paper.y0 + 150;
    const loop = Array.from({length: 61}, (_, i) => { const a = i / 60 * 3 * Math.PI; return {x: 6 * Math.cos(a) + i * 0.3, y: cy + 6 * Math.sin(a)}; });
    const zig = Array.from({length: 10}, (_, i) => ({x: -60 + i * 5, y: cy + 60 + (i % 2) * 8}));
    const plan = A.planWriting([{line: 0, pts: loop}, {line: 0, pts: zig}], home, arm, {...home, roll: 0});
    assert.deepEqual([...plan.moves.map(m => m.kind)], ['hop', 'draw', 'hop', 'draw', 'hop']);
    assert.equal(plan.unreachable, 0);
    let t = 0;
    for (const m of plan.moves) {
        assert(Math.abs(m.t0 - t) < 1e-9); t += m.dur;
        assert.equal(m.v[0], 0); assert.equal(m.v[m.n - 1], 0);
        for (let i = 1; i < m.n; i++) assert(Math.abs(m.v[i] ** 2 - m.v[i - 1] ** 2) / (2 * m.ds) <= m.acc * 1.001, 'acceleration limit');
        if (m.pen) { assert(m.z.every(z => z === 0), 'draws on the paper'); assert(new Set(m.roll).size === 1, 'J5 set once per stroke'); }
        else assert(Math.max(...m.z) >= A.PEN_UP - 1e-9, 'pen lifted');
    }
    const last = plan.moves.at(-1), end = A.sampleMove(last, last.dur);
    assert(Math.hypot(end.x - home.x, end.y - home.y, end.z - home.z) < 1e-6, 'parks at home');
    const draw = plan.moves[3], s = [0.1, 0.5, 0.9].map(k => A.sampleMove(draw, draw.dur * k));
    assert(s.every(p => p.v <= A.LIMITS.draw.v + 1e-9));
});

test('mass model: aluminium tube size × density plus motors; gravity torques and inertia per joint', () => {
    const arm = A.makeArm(4), M = A.massModel(arm);
    assert(Math.abs(M.links[1].m - 2700 * (60 * 50 - 54 * 44) * 290 * 1e-9) < 1e-9, 'L2 = ρ · tube section · length');
    assert.equal(M.links[3].al, arm.L[3] - A.TOOL.len, 'the pen holder is not aluminium tube');
    const total = M.links.reduce((a, l) => a + l.m, 0) + M.motors.reduce((a, m) => a + m.m, 0) + M.tool;
    assert(Math.abs(M.total - total) < 1e-12);
    const heavy = A.massModel(arm, {rho: 5400, motors: [1, 1, 2, 1], tool: 0.2});
    assert(Math.abs(heavy.links[1].m - 2 * M.links[1].m) < 1e-12 && heavy.motors[2].m === 2 && heavy.tool === 0.2, 'density and motor masses are inputs');
    const q = A.ik(arm, {x: 0, y: 300, z: 60}).q, d = A.dynamics(arm, M, q), dh = A.dynamics(arm, heavy, q);
    assert.equal(d.tauG[0], 0, 'J1 turns about the vertical');
    assert(d.tauG[1] > 0 && dh.tauG[1] > d.tauG[1], 'shoulder holds the arm, more with more mass');
    assert(d.inertia.every(v => v > 0) && d.force[0] > d.force[1] && d.force[1] > d.force[2], 'each joint carries everything beyond it');
    assert(Math.abs(d.force[0] - 9.81 * (M.total - M.motors[0].m)) < 1e-9, 'J1 carries all but its own motor');
});

test('LQR from the Riccati equation, 21-bit joint encoders: the pen tracks the path to microns and holds still without chatter', () => {
    const {K, iterations} = A.lqrGains();
    assert(K.every(k => k > 0) && iterations < 1000);
    let x = [0, 1e-3, 0];
    for (let k = 0; k < 400; k++) { const u = -(K[0] * x[0] + K[1] * x[1] + K[2] * x[2]), dt = 0.001; x = [x[0] + dt * x[1] + dt * dt / 2 * x[2] + dt ** 3 / 6 * u, x[1] + dt * x[2] + dt * dt / 2 * u, x[2] + dt * u]; }
    assert(Math.abs(x[1]) < 1e-9, 'closed loop is stable');
    assert(A.LQR_HOLD.K[1] < K[1] / 10, 'soft holding gains');
    assert.equal(A.encCounts(0), 0); assert.equal(A.encCounts(-A.ENC.lsb), 2 ** 21 - 1); assert.equal(A.encCounts(Math.PI), 2 ** 20);
    const arm = A.makeArm(4), M = A.massModel(arm), paper = A.placePaper(arm, 'A4', false), home = {x: 0, y: paper.y0 + 80, z: 110}, q0 = A.ik(arm, home).q;
    const loop = Array.from({length: 61}, (_, i) => { const a = i / 60 * 3 * Math.PI; return {x: 6 * Math.cos(a) + i * 0.3, y: paper.y0 + 150 + 6 * Math.sin(a)}; });
    const plan = A.planWriting([{line: 0, pts: loop}], home, arm, {...home, roll: 0}), d = A.createDrives(q0);
    let worst = 0;
    for (const m of plan.moves) for (let tau = 0; tau < m.dur; tau += 0.001) {
        const p = A.sampleMove(m, tau), qr = A.ik(arm, p, p.roll).q, a = A.fk(arm, d.q).at(-1), b = A.fk(arm, qr).at(-1);
        worst = Math.max(worst, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
        A.controlStep(d, qr, arm, M, K);
    }
    assert(worst < 0.03, `following error ${(worst * 1000).toFixed(1)} µm`);
    assert.equal(d.sat, 0, 'never at the torque limit');
    const h = A.createDrives(q0), lo = q0.map(() => Infinity), hi = q0.map(() => -Infinity), tl = q0.map(() => Infinity), th = q0.map(() => -Infinity);
    for (let k = 0; k < 6000; k++) { A.controlStep(h, q0, arm, M, K); if (k > 4000) h.q.forEach((v, j) => { lo[j] = Math.min(lo[j], v); hi[j] = Math.max(hi[j], v); tl[j] = Math.min(tl[j], h.tau[j]); th[j] = Math.max(th[j], h.tau[j]); }); }
    assert(hi.every((v, j) => v - lo[j] < 2 * A.ENC.lsb), 'holds within the encoder resolution');
    assert(th.every((v, j) => v - tl[j] < 0.2), 'no torque chatter at standstill');
});

test('STM32 firmware: main loop, sensors, LQR, planner and drives — every declared function is implemented, no hobby PWM servos', () => {
    const files = Object.fromEntries(A.FIRMWARE.map(f => [f.file, f.code]));
    for (const n of ['main.c', 'robot_arm.h', 'kinematics.c', 'dynamics.c', 'lqr.c', 'planner.c', 'mt6835.c', 'pen_hx711.c', 'can_drive.c']) assert(files[n], n);
    const all = Object.values(files).join('\n');
    assert(!/__HAL_TIM_SET_COMPARE|servo\(/.test(all), 'no PWM servo control');
    for (const [n, c] of Object.entries(files)) assert.equal((c.match(/{/g) || []).length, (c.match(/}/g) || []).length, `${n} braces`);
    const declared = [...files['robot_arm.h'].matchAll(/\b(?:int|void|float|const float \*)\s+([A-Z][A-Za-z0-9]*_[A-Za-z0-9_]+)\(/g)].map(m => m[1]);
    assert(declared.length >= 25);
    const impl = Object.entries(files).filter(([n]) => n.endsWith('.c')).map(([, c]) => c).join('\n');
    for (const fn of declared) if (fn !== 'Error_Handler') assert(new RegExp(`\\b${fn}\\([^;]*\\)\\s*{`).test(impl), `${fn} implemented`);
    assert(/int main\(void\)/.test(files['main.c']) && /HAL_TIM_PeriodElapsedCallback/.test(files['main.c']));
    assert(/crc8/.test(files['mt6835.c']) && /0xA0, 0x03/.test(files['mt6835.c']), 'MT6835 burst read with CRC');
    assert(/LQR_Design/.test(files['lqr.c']) && /ALU_RHO/.test(files['dynamics.c']));
});
