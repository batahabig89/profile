// Run with: node --test tests/robot.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../templates/robot/robot.js'), 'utf8');
const sandbox = {window: {}};
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const R = sandbox.window.ProfileTemplates.robot;
const SEEDS = Array.from({length: 40}, (_, i) => i * 7919 + 13);
const nb = (c, d) => { const x = c % 10 + [0, 1, 0, -1][d], y = Math.floor(c / 10) + [1, 0, -1, 0][d]; return x < 0 || y < 0 || x > 9 || y > 9 ? -1 : y * 10 + x; };

test('random maze follows the rules: closed boundary, start with three walls, 2x2 goal with one entrance, all cells reachable', () => {
    for (const seed of SEEDS) {
        const {walls} = R.generateMaze(seed);
        for (let c = 0; c < 100; c++) for (let d = 0; d < 4; d++) {
            const n = nb(c, d);
            if (n < 0) assert(walls[c] & R.BIT[d], 'outer wall');
            else assert.equal(!!(walls[c] & R.BIT[d]), !!(walls[n] & R.BIT[(d + 2) % 4]), 'walls are consistent from both sides');
        }
        assert.equal(walls[R.START], 15 & ~R.BIT[0], 'start cell is open to the north only');
        let doors = 0;
        for (const c of R.GOAL) for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && !R.GOAL.includes(n) && !(walls[c] & R.BIT[d])) doors++; }
        assert.equal(doors, 1);
        const seen = new Set([R.START]), q = [R.START];
        while (q.length) { const c = q.pop(); for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && !(walls[c] & R.BIT[d]) && !seen.has(n)) { seen.add(n); q.push(n); } } }
        assert.equal(seen.size, 100);
    }
    assert.deepEqual([...R.generateMaze(5).walls], [...R.generateMaze(5).walls], 'same seed, same maze');
    assert.notDeepEqual([...R.generateMaze(5).walls], [...R.generateMaze(6).walls]);
});

test('three attempts: search finds and remembers the goal, then speed runs follow a known, valid route', () => {
    for (const seed of SEEDS) {
        const sim = R.createSim(seed);
        for (let i = 0; i < 10 && R.planAuto(sim).length;) i++;
        assert.equal(sim.attempts.length, 3);
        assert.equal(sim.attempts[0].kind, 'search');
        assert.equal(sim.attempts[2].kind, 'speed-fast');
        assert(sim.attempts.every(a => a.goalAt > a.start));
        const times = sim.attempts.map(a => a.goalAt - a.start);
        assert(times[2] < times[0], 'the final speed run beats the first search');
        // memory never contradicts the real maze
        for (let c = 0; c < 100; c++) for (let d = 0; d < 4; d++) if (sim.mem.known[c] & R.BIT[d]) assert.equal(!!(sim.mem.walls[c] & R.BIT[d]), !!(sim.maze.walls[c] & R.BIT[d]));
        // route: start → goal, only through walls the robot has seen open
        const cells = sim.path.cells;
        assert.equal(cells[0], R.START); assert(R.GOAL.includes(cells[cells.length - 1]));
        for (let i = 1; i < cells.length; i++) {
            const d = [0, 1, 2, 3].find(d => nb(cells[i - 1], d) === cells[i]);
            assert(d !== undefined);
            assert(sim.mem.known[cells[i - 1]] & R.BIT[d]); assert(!(sim.maze.walls[cells[i - 1]] & R.BIT[d]));
        }
        assert(sim.path.time <= sim.bfs.time + 1e-9, 'turn-aware route is never slower than the fewest-cells route');
        assert(R.planAuto(sim).length === 0 && R.planSearchAttempt(sim).length === 0, 'no fourth attempt');
    }
});

test('turn-aware shortest path prefers fewer turns when it saves time', () => {
    const open = R.createMemory();
    for (let c = 0; c < 100; c++) for (let d = 0; d < 4; d++) open.known[c] |= R.BIT[d];
    const fast = R.fastestPath(open, 'known', R.FAST), bfs = R.bfsPath(open, 'known', R.FAST);
    assert.equal(fast.length, 8); assert.equal(fast.turns, 1, 'an open field is crossed in two straights');
    assert(bfs.length === 8 && fast.time <= bfs.time);
    assert(R.segTime(6, R.FAST) < 6 * R.segTime(1, R.FAST), 'long straights are faster per cell');
    assert(R.segTime(1, R.FAST, 0) > R.segTime(1, R.FAST), 'standing start is slower');
});

test('robot fits a 5 cm square inside a 9 cm cell and the search log explains each step', () => {
    assert(R.ROBOT_M <= .05 && R.ROBOT_M < R.CELL_M);
    const sim = R.createSim(11), list = R.planSearchAttempt(sim);
    const sense = list.filter(a => a.kind === 'sense');
    assert(sense.length > 5);
    assert(sense.every(a => a.prompt.some(([role]) => role === 'SENSOR') && ['explore', 'findgoal'].includes(a.code.block) && /F[■□] L[■□] R[■□]/.test(a.log.text)));
    assert(list.some(a => a.kind === 'goal'));
    let t = 0;
    for (const a of list) { assert(a.at >= t - 1e-9 && a.dur >= 0 && Number.isFinite(a.to.x + a.to.y + a.to.a)); t = a.at + a.dur; }
});

test('profile shows nickname only and escapes external data', () => {
    const data = {personalInfo: {nickname: '<bot>', name: 'Private Name', email: 'a@b.c'},
        experience: [{company: '<Co>', role: 'Dev', duration: {start: '2020-1', end: 'Present'}}],
        projects: [{name: '<script>', description: 'A & B', url: 'javascript:alert(1)'}]};
    const html = R.profileHtml(data) + R.sectionsHtml(data);
    assert(html.includes('&lt;bot&gt;') && !html.includes('Private Name') && !html.includes('<script>') && !html.includes('javascript:'));
    assert(html.includes('rb-secret') && html.includes('id="rb-exp"') && html.includes('&lt;Co&gt;'));
});

test('switcher lists Robot Lab and hides Drone; versions stay in sync', () => {
    const script = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8'), index = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    assert(/robot:\s*{\s*label: 'Robot Lab 🤖'/.test(script));
    assert(/airplane:\s*{\s*label: 'Drone 🚁',\s*hidden: true/.test(script));
    const ver = script.match(/ASSET_VER = '(\d+)'/)[1];
    assert.deepEqual([...new Set(index.match(/\?v=\d+/g))], ['?v=' + ver]);
});

const trueBest = sim => {
    const m = R.createMemory();
    for (let c = 0; c < 100; c++) { m.known[c] = 15; m.walls[c] = sim.maze.walls[c]; }
    return R.fastestPath(m, 'known', R.FAST, sim.goal);
};

test('after finding the goal the robot keeps searching until no shortcut can exist, then the route is the true optimum', () => {
    let skipped = 0;
    for (const seed of SEEDS) {
        const sim = R.createSim(seed), list = R.planSearchAttempt(sim);
        assert(sim.proven, 'shortcut check finishes');
        assert(list.some(a => a.kind === 'verify' && a.verify === null), 'logs that further search is unnecessary');
        const goalIdx = list.findIndex(a => a.kind === 'goal'), homeIdx = list.length - 1;
        assert(goalIdx > 0 && list[homeIdx].kind === 'note' && list[homeIdx].log.text.startsWith('⌂'), 'returns to start afterwards');
        assert.equal(sim.pose.c, R.START); assert.equal(sim.pose.h, 0);
        R.planShortest(sim);
        assert(Math.abs(sim.path.time - trueBest(sim).time) < 1e-9, 'remembered route is as fast as the best route with the whole maze known');
        skipped += sim.mem.visited.reduce((s, v) => s + (v ? 0 : 1), 0);
    }
    assert(skipped > 0, 'cells that cannot shorten the route are not explored');
});

test('the goal can be moved anywhere; attempts adapt to it', () => {
    for (const [x, y] of [[8, 8], [0, 8], [8, 0], [2, 5], [1, 0]]) for (const seed of SEEDS.slice(0, 10)) {
        const goal = R.goalCells(x, y), sim = R.createSim(seed, goal);
        for (let i = 0; i < 10 && R.planAuto(sim).length;) i++;
        assert.equal(sim.attempts.length, 3);
        assert(sim.attempts.every(a => a.goalAt != null));
        const cells = sim.path.cells;
        assert(goal.includes(cells[cells.length - 1]) && cells.slice(0, -1).every(c => !goal.includes(c)));
        assert(Math.abs(sim.path.time - trueBest(sim).time) < 1e-9);
    }
});

test('maze size can be anything from 5 to 20 each way, and the rules still hold', () => {
    const sizes = [[5, 5], [5, 20], [20, 5], [7, 13], [12, 9], [20, 20]];
    for (const [w, h] of sizes) for (const seed of SEEDS.slice(0, 6)) {
        const sim = R.createSim(seed, null, w, h), {walls} = sim.maze;
        assert.equal(walls.length, w * h);
        assert.equal(walls[R.START], 15 & ~R.BIT[0], 'start: walls on three sides');
        const nbw = (c, d) => { const x = c % w + [0, 1, 0, -1][d], y = Math.floor(c / w) + [1, 0, -1, 0][d]; return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x; };
        const seen = new Set([R.START]), q = [R.START];
        while (q.length) { const c = q.pop(); for (let d = 0; d < 4; d++) { const n = nbw(c, d); if (n >= 0 && !(walls[c] & R.BIT[d]) && !seen.has(n)) { seen.add(n); q.push(n); } } }
        assert.equal(seen.size, w * h, `${w}x${h} fully connected`);
        for (let i = 0; i < 10 && R.planAuto(sim).length;) i++;
        assert.equal(sim.attempts.length, 3);
        const m = R.createMemory(w, h);
        for (let c = 0; c < w * h; c++) { m.known[c] = 15; m.walls[c] = walls[c]; }
        assert(Math.abs(sim.path.time - R.fastestPath(m, 'known', R.FAST, sim.goal).time) < 1e-9, `${w}x${h} optimal`);
    }
    assert.equal(R.createSim(1, null, 3, 99).maze.w, 5, 'sizes are clamped to 5…20');
    assert.equal(R.createSim(1, null, 3, 99).maze.h, 20);
});

test('STM32 demo firmware covers motors, sensors, gyro, timers and the maze algorithm', () => {
    const all = R.STM32.map(f => f.code).join('\n'), names = R.STM32.map(f => f.file);
    for (const f of ['robot.h', 'main.c', 'timer.c', 'motor.c', 'sensors.c', 'gyro.c', 'motion.c', 'maze.c']) assert(names.includes(f), f);
    for (const api of ['HAL_TIM_PWM_Start', 'HAL_TIM_Encoder_Start', 'HAL_ADC_GetValue', 'HAL_I2C_Mem_Read', 'HAL_TIM_Base_Start_IT', 'HAL_TIM_PeriodElapsedCallback', 'DWT->CYCCNT', 'Gyro_Calibrate', 'Maze_NextDir', 'RunTimer_StopMs'])
        assert(all.includes(api), api);
    assert(all.includes('\\r\\n'), 'escape sequences survive as C source');
    for (const f of R.STM32) {
        const opens = (f.code.match(/{/g) || []).length, closes = (f.code.match(/}/g) || []).length;
        assert.equal(opens, closes, `${f.file} braces balanced`);
    }
    const html = R.highlightC('#include <math.h>\nint x = 0x1F; /* <b> */ foo("a<b");');
    assert(!/<(?!\/?span)/.test(html), 'source text is escaped');
    assert(html.includes('t-p') && html.includes('t-k') && html.includes('t-n') && html.includes('t-c') && html.includes('t-s') && html.includes('t-f'));
});

const openSquares = (sim) => {
    const {w, h, walls} = sim.maze, out = [];
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
        const a = y * w + x, d = (y + 1) * w + x + 1;
        if (!(walls[a] & 1) && !(walls[a] & 2) && !(walls[d] & 4) && !(walls[d] & 8)) out.push(a);
    }
    return out;
};
const reachable = (sim) => {
    const {w, h, walls} = sim.maze, seen = new Set([0]), q = [0];
    while (q.length) { const c = q.pop(); for (let d = 0; d < 4; d++) { const x = c % w + [0, 1, 0, -1][d], y = Math.floor(c / w) + [1, 0, -1, 0][d]; if (x < 0 || y < 0 || x >= w || y >= h) continue; const n = y * w + x; if (!(walls[c] & R.BIT[d]) && !seen.has(n)) { seen.add(n); q.push(n); } } }
    return seen.size;
};

test('the only open 2x2 is the goal: every other post touches a wall, in new and in rebuilt mazes', () => {
    for (const [w, h] of [[10, 10], [5, 5], [20, 20], [8, 14]]) for (const seed of SEEDS.slice(0, 12)) {
        const sim = R.createSim(seed, null, w, h);
        assert.deepEqual(openSquares(sim), [sim.goal[0]], `${w}x${h} seed ${seed}`);
        for (const [x, y] of [[0, 2], [w - 2, h - 2], [w - 2, 0], [2, 1]]) {
            const moved = R.createSim(seed, R.goalCells(x, y, w), w, h), g = moved.goal;
            assert.equal(moved.goalMode, 'sensor');
            assert.deepEqual(openSquares(moved), [g[0]], `moved to (${x},${y}): old goal area filled, no other open 2x2`);
            let doors = 0;
            for (const c of g) for (let d = 0; d < 4; d++) {
                const nx = c % w + [0, 1, 0, -1][d], ny = Math.floor(c / w) + [1, 0, -1, 0][d];
                if (nx < 0 || ny < 0 || nx >= w || ny >= h || g.includes(ny * w + nx)) continue;
                if (!(moved.maze.walls[c] & R.BIT[d])) doors++;
            }
            assert.equal(doors, 1, 'single entrance');
            assert.equal(reachable(moved), w * h, 'every cell reachable');
            assert.equal(moved.maze.walls[R.START], 15 & ~R.BIT[0], 'start keeps three walls');
        }
    }
    assert(!R.goalAllowed(0, 0) && !R.goalAllowed(0, 1) && R.goalAllowed(1, 0) && R.goalAllowed(0, 2));
});

test('the robot recognises the goal with its sensors, without being told where it is', () => {
    for (const seed of SEEDS.slice(0, 15)) for (const [x, y] of [[7, 7], [1, 6], [8, 0]]) {
        const sim = R.createSim(seed, R.goalCells(x, y));
        const real = [...sim.goal];
        sim.goal = [99, 98, 89, 88];             // planning must not peek at the answer
        const list = R.planSearchAttempt(sim);
        assert.deepEqual([...sim.mem.goal], real, 'found the real open 2x2');
        const hit = list.find(a => a.kind === 'sense' && /ЗОРИЛТ/.test(a.log.text));
        assert(hit && real.includes(hit.sensed.c), 'recognised while standing inside the goal');
        const g = sim.mem.goal, inner = [[g[0], 0], [g[0], 1], [g[3], 2], [g[3], 3]];
        assert(inner.every(([c, d]) => (sim.mem.known[c] & R.BIT[d]) && !(sim.mem.walls[c] & R.BIT[d])), 'all four inner sides were sensed open');
    }
    const centre = R.createSim(3);
    assert.equal(centre.goalMode, 'rule');
    R.planSearchAttempt(centre);
    assert.deepEqual([...centre.mem.goal], [...centre.goal], 'centre goal is also confirmed by the sensors');
});
