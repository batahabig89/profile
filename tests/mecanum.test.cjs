// Run with: node --test tests/mecanum.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sandbox = {window: {}};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../templates/robot/mecanum.js'), 'utf8'), sandbox);
const M = sandbox.window.RobotLabMecanum;
const D2R = Math.PI / 180, dt = 1 / 120;

function runRoute(type, T, world = M.defaultWorld(), safety = true) {
    const g = M.robotGeom(type, 50, 10), route = M.prepareRoute(world, g, world.route, {T, h1: 270 * D2R});
    const st = M.createState(g, world.route[0].x, world.route[0].y, 90 * D2R), ms = M.createMission(route, 90 * D2R);
    const out = {g, st, route, ms, reached: [], passed: [], minClear: Infinity, maxZ: 0, maxRpm: 0, maxAlpha: 0, contacts: 0};
    for (let i = 0; i < 120 * (T + 30) && !ms.done; i++) {
        const cmd = M.missionCmd(g, st, route, ms, dt);
        for (const e of ms.events) {
            if (e.type === 'reached') out.reached.push({stop: e.stop, t: st.t, th: st.th, x: st.x, y: st.y});
            if (e.type === 'checkpoint') out.passed.push({n: e.cp.n, d: e.d, speed: Math.hypot(st.vx, st.vy)});
        }
        M.step(world, g, st, cmd, dt, safety);
        out.minClear = Math.min(out.minClear, M.clearance(world, st.x, st.y, g.bodyR).d);
        out.maxZ = Math.max(out.maxZ, st.z);
        out.maxRpm = Math.max(out.maxRpm, ...Array.from(st.wheel, w => Math.abs(w) * 60 / (2 * Math.PI)));
        out.maxAlpha = Math.max(out.maxAlpha, ...Array.from(st.alpha, Math.abs));
        if (st.event === 'contact') out.contacts++;
    }
    return out;
}

test('mecanum (square) and omni (triangle) kinematics: inverse then forward gives the body velocity back', () => {
    for (const type of ['square', 'triangle']) for (const width of [20, 50, 100]) for (const wheel of [5, 11, 20]) {
        const g = M.robotGeom(type, width, wheel);
        assert.equal(g.wheels.length, type === 'square' ? 4 : 3);
        assert(Math.abs(g.track - width / 100) < 1e-12 && Math.abs(g.r - wheel / 200) < 1e-12, 'width = distance between wheels, wheel = diameter');
        for (const v of [[0.4, 0, 0], [0, 0.3, 0], [0, 0, 1], [0.2, -0.3, 0.7]]) {
            const back = M.forwardKinematics(g, M.inverseKinematics(g, ...v));
            back.forEach((b, i) => assert(Math.abs(b - v[i]) < 1e-9));
        }
    }
    const sq = M.robotGeom('square', 50, 10), w = M.inverseKinematics(sq, 0, 0.3, 0);
    assert(w[0] < 0 && w[1] > 0 && w[2] > 0 && w[3] < 0, 'strafe left: FL and RR backwards, FR and RL forwards');
    assert.equal(M.robotGeom('square', 5, 30).track, 0.2, 'width clamped to 20–100 cm');
    assert.equal(M.robotGeom('square', 5, 30).r, 0.1, 'wheel diameter clamped to 5–20 cm');
});

test('route: drives through checkpoints ⚑1–3 without stopping, crosses the bridge, ends facing the goal heading, on time', () => {
    for (const type of ['square', 'triangle']) {
        const r = runRoute(type, 30);
        assert(r.ms.done && !r.ms.blocked, `${type} finished`);
        assert.deepEqual(r.passed.map(p => p.n), [1, 2, 3], 'checkpoints in order');
        for (const p of r.passed) { assert(p.d < 0.1, `passes through ⚑${p.n} (${(p.d * 100).toFixed(0)} cm)`); assert(p.speed > 0.2, `does not stop at ⚑${p.n}`); }
        assert.deepEqual(r.reached.map(x => x.stop.kind), ['goal'], 'the goal is the only stop');
        const g = r.reached[0];
        assert(Math.abs(((g.th - g.stop.heading + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) < 1.5 * D2R, 'faces the goal heading');
        assert(Math.hypot(g.x - g.stop.x, g.y - g.stop.y) < 0.04, 'stops on the goal');
        assert(Math.abs(g.t - 30) < 2.5, `${type} arrives near the requested 30 s (${g.t.toFixed(2)})`);
        assert(Math.abs(r.maxZ - 0.4) < 1e-9, 'drove over the 40 cm deck');
        assert(r.minClear > 0 && r.contacts === 0, 'never touched a pillar, wall or edge');
        assert(r.maxRpm <= M.MOTOR.maxRpm + 1e-6 && r.maxAlpha <= M.MOTOR.maxAlpha + 1e-6, 'motor rpm and acceleration limits hold');
    }
    const fast = M.prepareRoute(M.defaultWorld(), M.robotGeom('square', 50, 10), M.defaultWorld().route, {T: 5, h1: 0});
    assert.equal(fast.feasible, false, 'a too short time budget is detected (the UI then stretches it)');
    assert(fast.timeFor(0.4) > 5);
    const w = M.defaultWorld(); w.objects.push({type: 'wp', n: 4, x: 7.5, y: 0.5, heading: 0});
    assert.deepEqual([...M.prepareRoute(w, M.robotGeom('square', 50, 10), w.route, {T: 30, h1: 0}).skipped], [4], 'a checkpoint far from the route is skipped');
});

test('safety: driving straight at pillars and walls never makes contact; the deck edge is never crossed', () => {
    const world = M.defaultWorld();
    for (const type of ['square', 'triangle']) {
        const g = M.robotGeom(type, 50, 10);
        for (const [x, y, th] of [[1.7, 0.6, 90], [3.2, 2.0, 270], [6.0, 3.0, 0], [4.6, 3.6, 90]]) {
            const st = M.createState(g, x, y, th * D2R);
            if (M.clearance(world, x, y, g.bodyR).d <= 0) continue;
            for (let i = 0; i < 120 * 8; i++) { M.step(world, g, st, {vx: g.vMax, vy: 0, w: 0}, dt, true); assert(st.event !== 'contact' && !st.fallen); }
            assert(M.clearance(world, st.x, st.y, g.bodyR).d > 0);
        }
        // on the deck, strafing towards the side edge
        const st = M.createState(g, 4, 3, 0);
        for (let i = 0; i < 120 * 5; i++) M.step(world, g, st, {vx: 0, vy: g.vMax, w: 0}, dt, true);
        assert(!st.fallen && Math.abs(st.z - 0.4) < 1e-9, `${type} stays on the deck`);
        // same with the safety layer off: it falls
        const st2 = M.createState(g, 4, 3, 0);
        for (let i = 0; i < 120 * 5 && !st2.fallen; i++) M.step(world, g, st2, {vx: 0, vy: g.vMax, w: 0}, dt, false);
        assert(st2.fallen, `${type} falls without the safety layer`);
    }
});

test('sensors: ToF on a 70 cm mast at 45° reads 0.99 m on flat floor and jumps at the deck edge, not on the ramp', () => {
    const world = M.defaultWorld(), g = M.robotGeom('square', 50, 10);
    const flat = M.senseAll(world, g, M.createState(g, 0.7, 0.7, 0));
    assert(Math.abs(flat.tof.range - M.TOF_FLAT) < 0.02);
    assert.equal(flat.lidar.length, 120);
    // drive along the deck towards the down ramp: smooth, no edge
    let st = M.createState(g, 3.0, 3.0, 0), prev = null, edges = 0;
    st.z = 0.4;
    for (let x = 3.0; x < 5.8; x += 0.02) { st.x = x; st.z = M.deckAt(world, x, 3).z; const s = M.senseAll(world, g, st); if (M.tofEdge(prev, s.tof)) edges++; prev = s.tof; }
    assert.equal(edges, 0, 'ramp is not an edge');
    // turn on the deck towards the side: the floor point slides off the deck and the range jumps
    st = M.createState(g, 4.0, 3.0, 0); st.z = 0.4; prev = null; edges = 0;
    for (let th = 0; th <= Math.PI / 2; th += 2 * D2R) { st.th = th; const s = M.senseAll(world, g, st); if (M.tofEdge(prev, s.tof)) edges++; prev = s.tof; }
    assert(edges >= 1, 'deck side edge detected');
    const map = M.createMap(world);
    M.mapUpdate(map, M.createState(g, 0.7, 0.7, 0), flat.lidar);
    assert(map.odds.some(v => v > 0) && map.odds.some(v => v < 0), 'lidar marks free and occupied cells');
});

test('STM32 firmware: four motors, sensors, joystick, safety and path files', () => {
    const names = M.FIRMWARE.map(f => f.file), all = M.FIRMWARE.map(f => f.code).join('\n');
    for (const f of ['robot.h', 'main.c', 'motors.c', 'kinematics.c', 'sensors.c', 'lidar.c', 'joystick.c', 'safety.c', 'path.c']) assert(names.includes(f), f);
    for (const api of ['TIM_CHANNEL_4', 'HAL_TIM_Encoder_Start', 'Kin_Inverse', 'VL53L1X_GetDistance', 'HAL_TIM_IC_CaptureCallback', 'HAL_UART_Receive_DMA', 'Joy_Read', 'BTN_ROTL', 'Safety_Filter', 'Path_Follow', 'MAX_ALPHA'])
        assert(all.includes(api), api);
    for (const f of M.FIRMWARE) assert.equal((f.code.match(/{/g) || []).length, (f.code.match(/}/g) || []).length, `${f.file} braces`);
});

const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
test('⭕ orbit route: goes once all the way round the Ø50 cm object facing it, then to the goal', () => {
    for (const [type, dir] of [['square', 1], ['square', -1], ['triangle', 1]]) {
        const g = M.robotGeom(type, 50, 10), obj = {type: 'round', x: 4, y: 3}, world = {w: 8, h: 6, objects: [obj]};
        const R = M.ROUND_R + g.bodyR + 0.15, orb = M.orbitRoute(obj, R, {x: 0.7, y: 0.7}, {x: 7.3, y: 5.3}, dir);
        assert(Math.abs(Math.abs(orb.sweep) - 2 * Math.PI) < 1e-9 && Math.sign(orb.sweep) === dir, 'exactly one 360° turn in the chosen direction');
        world.route = orb.pts; world.routeOrbit = {obj, i0: 1, i1: orb.pts.length - 2};
        const route = M.prepareRoute(world, g, world.route, {T: 45, h1: 0}), st = M.createState(g, 0.7, 0.7, Math.PI / 2), ms = M.createMission(route, Math.PI / 2);
        let around = 0, prev = Math.atan2(st.y - 3, st.x - 4), maxFacing = 0, minD = Infinity;
        for (let i = 0; i < 120 * 90 && !ms.done; i++) {
            M.step(world, g, st, M.missionCmd(g, st, route, ms, dt), dt, true);
            assert(st.event !== 'contact');
            const a = Math.atan2(st.y - 3, st.x - 4);
            if (ms.sRobot > route.orbit.s0 && ms.sRobot < route.orbit.s1) { around += wrapA(a - prev); maxFacing = Math.max(maxFacing, Math.abs(wrapA(Math.atan2(3 - st.y, 4 - st.x) - st.th))); }
            prev = a; minD = Math.min(minD, Math.hypot(st.x - 4, st.y - 3));
        }
        assert(ms.done && !ms.blocked, `${type} reached the goal`);
        assert(Math.abs(around) >= 2 * Math.PI - 0.05, `${type} went round once (${(around / D2R).toFixed(0)}°)`);
        assert(maxFacing < 5 * D2R, `${type} kept its front on the object (max ${(maxFacing / D2R).toFixed(1)}°)`);
        assert(minD > M.ROUND_R + g.bodyR, 'never touched it');
        assert(Math.hypot(st.x - 7.3, st.y - 5.3) < 0.04);
    }
});

test('on the bridge the robot drives straight along it, never crosswise', () => {
    for (const type of ['square', 'triangle']) {
        const r = runRoute(type, 30), world = M.defaultWorld();
        assert(r.ms.done);
        // re-run and watch the heading while on the deck
        const g = M.robotGeom(type, 50, 10), route = M.prepareRoute(world, g, world.route, {T: 30, h1: 270 * D2R});
        const st = M.createState(g, 0.7, 0.7, 90 * D2R), ms = M.createMission(route, 90 * D2R);
        let worst = 0;
        for (let i = 0; i < 120 * 60 && !ms.done; i++) { M.step(world, g, st, M.missionCmd(g, st, route, ms, dt), dt, true); if (st.z > 0.02) worst = Math.max(worst, Math.abs(wrapA(st.th - 0))); }
        assert(worst < 3 * D2R, `${type} faces along the deck (max ${(worst / D2R).toFixed(1)}°)`);
    }
});

test('⭕ on a drawn route: the loop is spliced in where the route passes the object, exactly one turn, all stops kept', () => {
    const g = M.robotGeom('square', 50, 10), world = M.defaultWorld(), obj = world.objects.find(o => o.type === 'round');
    const orb = M.spliceOrbit(world.route, obj, M.ROUND_R + g.bodyR + 0.15);
    assert(Math.abs(Math.abs(orb.sweep) - 2 * Math.PI) < 1e-9, 'exactly 360°');
    assert.deepEqual(orb.pts[0], world.route[0]); assert.deepEqual(orb.pts.at(-1), world.route.at(-1));
    world.route = orb.pts; world.routeOrbit = {obj, i0: orb.i0, i1: orb.i1};
    const route = M.prepareRoute(world, g, world.route, {T: 45, h1: 270 * D2R}), st = M.createState(g, 0.7, 0.7, Math.PI / 2), ms = M.createMission(route, Math.PI / 2);
    const seen = [];
    let around = 0, prev = null;
    for (let i = 0; i < 120 * 90 && !ms.done; i++) {
        const cmd = M.missionCmd(g, st, route, ms, dt);
        for (const e of ms.events) seen.push(e.type === 'checkpoint' ? e.cp.n : e.type === 'reached' ? 'goal' : e.type);
        M.step(world, g, st, cmd, dt, true); assert(st.event !== 'contact');
        const a = Math.atan2(st.y - obj.y, st.x - obj.x);
        if (prev != null && ms.sRobot >= route.orbit.s0 && ms.sRobot <= route.orbit.s1) around += Math.atan2(Math.sin(a - prev), Math.cos(a - prev));
        prev = a;
    }
    assert(ms.done && !ms.blocked);
    assert.deepEqual(seen, [1, 2, 3, 'goal'], 'checkpoints passed, only the goal stops');
    assert(Math.abs(Math.abs(around) - 2 * Math.PI) < 12 * D2R, `one loop round the object (${(around / D2R).toFixed(0)}°)`);
});

test('⭕ is a switch on the object: the drawn route stays editable, the loop follows the object and can be turned off', () => {
    const g = M.robotGeom('square', 50, 10), world = M.defaultWorld(), obj = world.objects.find(o => o.type === 'round');
    obj.orbit = null;
    const drawn = world.route.map(p => ({...p}));
    let e = M.effectiveRoute(world, g);
    assert.equal(e.orbits.length, 0); assert.equal(e.pts.length, world.route.length, 'off: just the drawn route');
    obj.orbit = 0; e = M.effectiveRoute(world, g);
    assert.equal(e.orbits.length, 1); assert(e.pts.length > world.route.length, 'on: a loop is spliced in');
    assert.equal(JSON.stringify(world.route), JSON.stringify(drawn), 'the drawn route itself is not changed');
    const ring = e.pts.slice(e.orbits[0].i0, e.orbits[0].i1 + 1), R = M.ROUND_R + g.bodyR + 0.15;
    assert(ring.every(q => Math.abs(Math.hypot(q.x - obj.x, q.y - obj.y) - R) < 1e-6), 'loop on the orbit radius');
    obj.x += 0.1; const moved = M.effectiveRoute(world, g), m0 = moved.pts[moved.orbits[0].i0];
    assert(Math.abs(Math.hypot(m0.x - obj.x, m0.y - obj.y) - R) < 1e-6, 'moving the object moves the loop');
    world.route.splice(2, 0, {x: 1.0, y: 3.1});            // edit the drawn route
    assert.equal(M.effectiveRoute(world, g).orbits.length, 1, 'editing the route keeps the loop');
    obj.orbit = null;
    assert.equal(M.effectiveRoute(world, g).pts.length, world.route.length, 'off again: straight route back');
});

test('on a ramp the chassis lies on its wheels: front axle on the slope, rear on the floor → pitched up, no wheel sunk in', () => {
    const world = {w: 10, h: 10, objects: [{type: 'bridge', x: 5, y: 5, rot: 0}], route: []};
    for (const type of ['square', 'triangle']) {
        const g = M.robotGeom(type, 50, 10), half = M.BRIDGE.len / 2;
        const xs = g.wheels.map(w => w.x), front = Math.max(...xs), back = Math.min(...xs);
        // heading +x towards the bridge; the front wheels 0.15 m up the first ramp, the rear still on the floor
        const x = 5 - half + 0.15 - front, pose = M.supportPose(world, g, x, 5, 0);
        assert(pose.pitch > 5 * Math.PI / 180, `${type}: nose up (${(pose.pitch * 180 / Math.PI).toFixed(1)}°)`);
        assert(Math.abs(pose.roll) < 1e-9, 'level sideways');
        const ca = Math.cos(pose.pitch);
        for (const wh of g.wheels) {
            const wx = x + wh.x * ca, ground = M.deckAt(world, wx, 5 + wh.y).z, z = pose.z + Math.tan(pose.pitch) * wh.x * ca;
            assert(z >= ground - 1e-4, `${type} wheel ${wh.name} not inside the ramp`);
        }
        if (type === 'square') assert(x + back < 5 - half, 'rear axle really still on the floor');
        const flat = M.supportPose(world, g, 1, 1, 0.7);
        assert(Math.abs(flat.z) < 1e-12 && Math.abs(flat.pitch) < 1e-12, 'flat floor');
        const top = M.supportPose(world, g, 5, 5, 0);
        assert(Math.abs(top.z - M.BRIDGE.height) < 1e-9 && Math.abs(top.pitch) < 1e-9, 'level on the deck');
    }
});

test('default scene: over the bridge, past the Mona Lisa (its name shows only in front of it), one 360° loop round the object, to the goal', () => {
    for (const type of ['square', 'triangle']) {
        const world = M.defaultWorld(), g = M.robotGeom(type, 50, 10), obj = world.objects.find(o => o.type === 'round');
        assert.equal(obj.orbit, 0, '⭕ is on by default');
        const wall = world.objects.find(o => o.art === 'mona-lisa');
        assert(wall && M.ARTS['mona-lisa'].title.includes('Мона Лиза'), 'a wall carries the Mona Lisa');
        const eff = M.effectiveRoute(world, g);
        assert.equal(eff.orbits.length, 1, 'the loop is spliced into the default route');
        const route = M.prepareRoute(world, g, eff.pts, {T: 42, h1: 270 * D2R, orbits: eff.orbits});
        const st = M.createState(g, world.route[0].x, world.route[0].y, 90 * D2R), ms = M.createMission(route, 90 * D2R);
        const seen = [];
        let around = 0, prev = null, maxZ = 0, sawArt = 0, artBeforeLoop = false;
        for (let i = 0; i < 120 * 90 && !ms.done; i++) {
            const cmd = M.missionCmd(g, st, route, ms, dt);
            for (const e of ms.events) seen.push(e.type === 'checkpoint' ? e.cp.n : e.type === 'reached' ? 'goal' : e.type);
            M.step(world, g, st, cmd, dt, true);
            assert(st.event !== 'contact', `${type} touched something at (${st.x.toFixed(2)}, ${st.y.toFixed(2)})`);
            maxZ = Math.max(maxZ, st.z);
            const near = M.artNear(world, st.x, st.y);
            if (near) { sawArt++; assert.equal(near.o, wall); if (around === 0) artBeforeLoop = true; }
            const a = Math.atan2(st.y - obj.y, st.x - obj.x);
            if (prev != null && ms.sRobot >= route.orbit.s0 && ms.sRobot <= route.orbit.s1) around += Math.atan2(Math.sin(a - prev), Math.cos(a - prev));
            prev = a;
        }
        assert(ms.done && !ms.blocked, `${type} reached the goal`);
        assert.deepEqual(seen, [1, 2, 3, 'goal']);
        assert(Math.abs(maxZ - 0.4) < 1e-9, 'went over the 40 cm deck');
        assert(sawArt > 0 && artBeforeLoop, 'passed in front of the painting after the bridge, before the loop');
        assert(Math.abs(Math.abs(around) - 2 * Math.PI) < 12 * D2R, `${type}: one loop round the object (${(around / D2R).toFixed(0)}°)`);
    }
    const world = M.defaultWorld(), wall = world.objects.find(o => o.art);
    assert(!M.artNear(world, wall.x + 0.6, wall.y), 'behind the wall: no name');
    assert(!M.artNear(world, wall.x - 2.5, wall.y), 'far away: no name');
    assert(M.artNear(world, wall.x - 0.6, wall.y), 'in front: the name shows');
});
