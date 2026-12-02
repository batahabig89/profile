// Run with: node --test tests/sumo.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sandbox = {window: {}, setTimeout};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../templates/robot/sumo.js'), 'utf8'), sandbox);
const S = sandbox.window.RobotLabSumo;

test('field and robots follow the standard: Ø1.5 m with a 5 cm white rim, 20 × 20 cm, 3 kg, Ø4 × 4 cm wheels', () => {
    assert.equal(S.RING.R * 2, 1.5);
    assert.equal(S.RING.rim, 0.05);
    assert.equal(S.BOT.size, 0.2); assert.equal(S.BOT.mass, 3);
    assert.equal(S.BOT.wheelD, 0.04); assert.equal(S.BOT.wheelW, 0.04);
    assert.equal(S.DEFAULTS.rpm, 12000); assert.equal(S.DEFAULTS.magnet, 40);
    assert.equal(S.IR.length, 5, 'three sides: three front + left + right');
    assert.deepEqual(new Set(S.IR.map(s => Math.sign(Math.round(Math.cos(s.a))) + ',' + Math.sign(Math.round(Math.sin(s.a))))), new Set(['1,0', '0,1', '0,-1']));
    assert.equal(S.SENS.latency, 0.002);
    assert.equal(S.LINE.length, 4);
    assert(S.LINE.every(l => Math.abs(l.x) > 0.08 && Math.abs(l.y) > 0.08), 'line sensors under the four corners');
});

test('gear: no-load speed is ω₀/G·r and the 200 ms edge-to-edge target is met with the default drive', () => {
    const p = S.hw({gear: 2});
    assert(Math.abs(p.vnl - 12000 / 60 * 2 * Math.PI / 2 * 0.02) < 1e-9);
    const run = S.straightRun(S.DEFAULTS);
    assert(run.reached && run.t <= S.TARGET.time, `1.3 m in ${(run.t * 1000).toFixed(1)} ms`);
    assert(S.hw(S.DEFAULTS).vnl >= 1.5 / 0.2, 'top speed reaches the far edge of 1.5 m in 200 ms');
    const best = S.bestGear(S.DEFAULTS);
    assert(best.gear >= 1 && best.gear <= 4 && best.t <= run.t + 1e-9);
    // grip bound: even infinite motor torque cannot beat μ·(m + magnet)·g
    const p0 = S.hw(S.DEFAULTS), tmin = Math.sqrt(2 * S.TARGET.dist / (p0.mu * p0.N / S.BOT.mass));
    assert(best.t > tmin);
    // without the magnet the same robot is far slower
    assert(S.straightRun({...S.DEFAULTS, magnet: 0}).t > run.t * 1.5);
    // stronger motors are faster; a gear pair is found for the ratio
    assert(S.straightRun({...S.DEFAULTS, Ms: 0.6}).t > run.t);
    const tz = S.teeth(2.4); assert(Math.abs(tz.ratio - 2.4) < 0.05 && tz.z1 >= 10);
    const need = S.requiredMs(S.DEFAULTS);
    assert(need > 0.5 && need <= S.DEFAULTS.Ms);
});

test('LQR gains from the Riccati equation give a stable closed loop', () => {
    const r = S.lqrGains(0.001, 2 * Math.PI * 10);
    assert(r.K[0] > 0 && r.K[1] > 0);
    assert(r.poles.every(v => v < 1), 'poles inside the unit circle');
});

test('geometry: ray against a square, collision normal, room to the rim', () => {
    const box = {x: 0.5, y: 0, th: 0};
    assert(Math.abs(S.rayBox(0, 0, 1, 0, box) - 0.4) < 1e-9);
    assert.equal(S.rayBox(0, 0, -1, 0, box), null);
    assert.equal(S.rayBox(0, 0.3, 1, 0, box), null);
    const c = S.collide({x: 0, y: 0, th: 0}, {x: 0.19, y: 0, th: 0});
    assert(c && Math.abs(c.pen - 0.01) < 1e-9 && c.nx > 0.99);
    assert.equal(S.collide({x: 0, y: 0, th: 0}, {x: 0.25, y: 0, th: 0.3}), null);
    const room = S.edgeRoom({x: 0, y: 0, th: 0});
    assert(Math.abs(room - (0.7 - 0.1)) < 1e-9);
    assert(S.edgeSpeed(S.hw(), 0.02) === 0);
});

test('speed test: the robot crosses edge to edge like the straight-run model, PID and LQR alike', () => {
    for (const ctrl of ['lqr', 'pid']) {
        const m = S.runMatch({test: true, delay: 0.3, limit: 2, A: {ctrl}});
        const model = S.straightRun(S.DEFAULTS);
        assert(m.reach, ctrl);
        assert(Math.abs(m.reach.t - model.t) < 0.01, `${ctrl}: ${m.reach.t} vs ${model.t}`);
    }
});

test('alone in the ring, every tactic stays inside for 6 s (edge speed limit + line sensors)', () => {
    for (const tactic of Object.keys(S.TACTICS)) for (const start of ['face', 'side', 'back']) {
        const m = S.runMatch({A: {tactic, ctrl: 'lqr'}, solo: true, start, seed: 5, delay: 0, limit: 6});
        assert(!m.bots[0].out, `${tactic}/${start} left the ring at ${m.t.toFixed(3)} s`);
        assert([m.bots[0].x, m.bots[0].y].every(Number.isFinite));
    }
});

test('matches: 5 s start rule, a result, deterministic for a seed', () => {
    const m = S.createMatch({A: {tactic: 'charge'}, B: {tactic: 'charge'}, start: 'face', seed: 3});
    for (let i = 0; i < 4.9 / S.PHYS.dt; i++) S.stepMatch(m);
    assert(m.bots.every(b => Math.hypot(b.vx, b.vy) < 1e-6 && b.brain.state === 'WAIT'), 'nobody moves before 5 s');
    while (!m.over) S.stepMatch(m);
    assert(m.winner === 'A' || m.winner === 'B');
    assert(m.log.some(l => l.text.includes('Мөргөлдөв')));
    const a = S.runMatch({A: {tactic: 'eight'}, B: {tactic: 'flank', ctrl: 'pid'}, start: 'random', seed: 42, delay: 0});
    const b = S.runMatch({A: {tactic: 'eight'}, B: {tactic: 'flank', ctrl: 'pid'}, start: 'random', seed: 42, delay: 0});
    assert.equal(a.winner, b.winner); assert.equal(a.t, b.t);
});

test('tactics tournament covers every pair and start pose', () => {
    const tr = S.tournament({ctrl: 'lqr'}, null, () => {});
    tr.cancel();
    assert.equal(tr.jobs, 5 * 5 * 4);
});

test('firmware: generated header carries the chosen gear, motors and LQR gains; every file is C', () => {
    const files = S.firmware({...S.DEFAULTS, gear: 2.5, perWheel: 1});
    assert.deepEqual([...files.map(f => f.file)], ['sumo.h', 'main.c', 'motor.c', 'sensors.c', 'odometry.c', 'control.c', 'tactics.c', 'log.c']);
    const h = files[0].code;
    assert.match(h, /#define GEAR\s+2\.500f/);
    assert.match(h, /#define MOTORS_PER_WHEEL\s+1/);
    assert.match(h, new RegExp(`#define LQR_K1\\s+${S.LQR.K[1].toFixed(3)}f`));
    for (const f of files) { assert(!/\$\{|undefined|NaN/.test(f.code), f.file); assert(f.code.split('{').length === f.code.split('}').length, `${f.file} braces`); }
});
