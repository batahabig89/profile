/* Robot Lab template: robot simulations (first: a micromouse-style maze robot) above the profile. */
(function () {
    'use strict';
    // Where this file was loaded from, so the Mecanum simulation can be fetched from the same folder on demand.
    const SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
    const CELL_M = 0.09, ROBOT_M = 0.05, MIN_SIZE = 5, MAX_SIZE = 20;
    // Maze size is chosen by the visitor (5…20 each way). The active size lives here and every entry
    // point (generateMaze, a memory, a sim) switches to its own size before indexing cells.
    let W = 10, H = 10;
    const setDims = (w, h) => { W = w; H = h; };
    const use = sim => setDims(sim.maze.w, sim.maze.h);
    const DX = [0, 1, 0, -1], DY = [1, 0, -1, 0], BIT = [1, 2, 4, 8], DIR = ['N', 'E', 'S', 'W'];
    const REL = ['урагш', 'баруун', 'буцах', 'зүүн'];
    const idx = (x, y) => y * W + x, cx = c => c % W, cy = c => Math.floor(c / W);
    const START = 0;
    // The goal is a 2×2 block; (x, y) is its lower-left cell. People can drag it anywhere except over the start.
    const goalCells = (x, y, w = W) => [y * w + x, y * w + x + 1, (y + 1) * w + x, (y + 1) * w + x + 1];
    const centerGoal = (w, h) => goalCells(Math.floor(w / 2) - 1, Math.floor(h / 2) - 1, w);
    // A goal block may go anywhere except over the start or the cell right above it (the start opens only north).
    const goalAllowed = (x, y, w = W, h = H) => x >= 0 && y >= 0 && x <= w - 2 && y <= h - 2 && !(x === 0 && y <= 1);
    // 2×2 block with lower-left (x, y) has no inner walls → its centre post touches no wall.
    const innerEdges = (x, y) => { const g = goalCells(x, y); return [[g[0], 0], [g[0], 1], [g[3], 2], [g[3], 3]]; };
    const squareOpen = (walls, x, y) => innerEdges(x, y).every(([c, d]) => !(walls[c] & BIT[d]));
    const GOAL = centerGoal(10, 10);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const cellName = c => `(${cx(c)},${cy(c)})`;
    function nb(c, d) { const x = cx(c) + DX[d], y = cy(c) + DY[d]; return x < 0 || y < 0 || x >= W || y >= H ? -1 : idx(x, y); }

    // Motion profiles (metres, seconds). Search runs crawl and pivot; speed runs accelerate on straights.
    const SEARCH = {v: .3, turn90: .28, turn180: .5, sense: .06};
    const SAFE = {name: 'SAFE', vmax: .8, acc: 2.5, vt: .4};
    const FAST = {name: 'FAST', vmax: 1.6, acc: 5, vt: .55};
    // Time for a straight of `cells` cells: accelerate from v0, cruise at most vmax, slow to the turn speed vt.
    function segTime(cells, prof, v0 = prof.vt) {
        const d = cells * CELL_M, a = prof.acc, vt = prof.vt;
        let vp = Math.min(prof.vmax, Math.sqrt(a * d + (v0 * v0 + vt * vt) / 2));
        if (vp < vt) return (Math.sqrt(v0 * v0 + 2 * a * d) - v0) / a;
        vp = Math.max(vp, v0);
        const da = (vp * vp - v0 * v0) / (2 * a), dd = (vp * vp - vt * vt) / (2 * a);
        return (vp - v0) / a + (vp - vt) / a + Math.max(0, d - da - dd) / vp;
    }
    const turnTime = prof => (Math.PI / 2) * (CELL_M / 2) / prof.vt;

    function rng(seed) {
        let a = seed >>> 0;
        return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }

    // Random W×H maze by micromouse rules: start in a corner with walls on three sides,
    // a 2×2 goal in the centre with a single entrance, a perfect maze plus a few loops.
    function generateMaze(seed, w = 10, h = 10) {
        w = clamp(Math.round(w) || 10, MIN_SIZE, MAX_SIZE); h = clamp(Math.round(h) || 10, MIN_SIZE, MAX_SIZE); setDims(w, h);
        const r = rng(seed), walls = new Uint8Array(W * H).fill(15), carves = [], goal = centerGoal(w, h), isGoal = c => goal.includes(c);
        const open = (c, d) => { const n = nb(c, d); walls[c] &= ~BIT[d]; walls[n] &= ~BIT[(d + 2) % 4]; carves.push([c, d]); };
        open(goal[0], 0); open(goal[0], 1); open(goal[3], 2); open(goal[3], 3);
        const seen = new Uint8Array(W * H); goal.forEach(c => { seen[c] = 1; });
        seen[START] = 1; open(START, 0);
        const stack = [idx(0, 1)]; seen[idx(0, 1)] = 1;
        while (stack.length) {
            const c = stack[stack.length - 1], opts = [0, 1, 2, 3].filter(d => { const n = nb(c, d); return n >= 0 && !seen[n]; });
            if (!opts.length) { stack.pop(); continue; }
            const d = opts[Math.floor(r() * opts.length)], n = nb(c, d);
            open(c, d); seen[n] = 1; stack.push(n);
        }
        const doors = [];
        for (const c of goal) for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && !isGoal(n)) doors.push([c, d]); }
        const door = doors[Math.floor(r() * doors.length)]; open(door[0], door[1]);
        // Extra openings for several routes — but never one that leaves a post with no wall touching it
        // (rule: every lattice point except the goal centre touches at least one wall, i.e. no other open 2×2).
        const loops = Math.max(2, Math.round((8 + Math.floor(r() * 5)) * W * H / 100)), gx = cx(goal[0]), gy = cy(goal[0]);
        const makesOpenSquare = c => { for (const sx of [cx(c) - 1, cx(c)]) for (const sy of [cy(c) - 1, cy(c)]) if (sx >= 0 && sy >= 0 && sx <= W - 2 && sy <= H - 2 && !(sx === gx && sy === gy) && squareOpen(walls, sx, sy)) return true; return false; };
        for (let made = 0, guard = 0; made < loops && guard < 80 * loops; guard++) {
            const c = Math.floor(r() * W * H), d = Math.floor(r() * 4), n = nb(c, d);
            if (n < 0 || !(walls[c] & BIT[d]) || isGoal(c) || isGoal(n) || c === START || n === START) continue;
            walls[c] &= ~BIT[d]; walls[n] &= ~BIT[(d + 2) % 4];
            const bad = makesOpenSquare(c) || makesOpenSquare(n);
            walls[c] |= BIT[d]; walls[n] |= BIT[(d + 2) % 4];
            if (bad) continue;
            open(c, d); made++;
        }
        return {seed, w, h, walls, carves, door, loops, goal};
    }
    // Moving the goal rebuilds the walls around it to the standard shape: open 2×2 (no wall touches the
    // centre post), a closed rim with one entrance, no other open 2×2 anywhere, every cell still reachable.
    function placeGoal(maze, gx, gy) {
        setDims(maze.w, maze.h);
        const walls = maze.walls.slice(), goal = goalCells(gx, gy), inGoal = c => goal.includes(c), r = rng((maze.seed ^ (gx * 7919 + gy * 104729)) >>> 0);
        const set = (c, d, wall) => {
            const n = nb(c, d), before = !!(walls[c] & BIT[d]);
            if (wall) { walls[c] |= BIT[d]; walls[n] |= BIT[(d + 2) % 4]; } else { walls[c] &= ~BIT[d]; walls[n] &= ~BIT[(d + 2) % 4]; }
            return before !== wall ? 1 : 0;
        };
        const changes = {inner: 0, rim: 0, squares: 0, links: 0};
        for (const [c, d] of innerEdges(gx, gy)) changes.inner += set(c, d, false);
        const rim = [];
        for (const c of goal) for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && !inGoal(n)) rim.push([c, d]); }
        const wasOpen = rim.filter(([c, d]) => !(walls[c] & BIT[d])), pool = wasOpen.length ? wasOpen : rim, door = pool[Math.floor(r() * pool.length)];
        for (const [c, d] of rim) changes.rim += set(c, d, !(c === door[0] && d === door[1]));
        for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
            if ((x !== gx || y !== gy) && squareOpen(walls, x, y)) { set(idx(x, y), r() < .5 ? 0 : 1, true); changes.squares++; }   // one wall on a 4-cycle never disconnects
        }
        for (;;) {   // reconnect anything the closed rim cut off (never through the rim or the start cell)
            const seen = new Uint8Array(W * H), q = [START]; seen[START] = 1;
            for (let i = 0; i < q.length; i++) for (let d = 0; d < 4; d++) { const n = nb(q[i], d); if (n >= 0 && !seen[n] && !(walls[q[i]] & BIT[d])) { seen[n] = 1; q.push(n); } }
            if (q.length === W * H) break;
            const cand = [];
            for (const c of q) for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && !seen[n] && inGoal(c) === inGoal(n) && c !== START && n !== START) cand.push([c, d]); }
            if (!cand.length) break;
            const [c, d] = cand[Math.floor(r() * cand.length)]; set(c, d, false); changes.links++;
        }
        return {...maze, walls, goal, door, changes};
    }

    // What the robot knows: the outer boundary (by the rules) and every wall it has sensed.
    function createMemory(w = W, h = H) {
        setDims(w, h);
        const known = new Uint8Array(W * H), walls = new Uint8Array(W * H), visited = new Uint8Array(W * H);
        for (let c = 0; c < W * H; c++) for (let d = 0; d < 4; d++) if (nb(c, d) < 0) { known[c] |= BIT[d]; walls[c] |= BIT[d]; }
        return {w, h, known, walls, visited, goalFound: false, goal: null};
    }
    function learn(m, c, d, wall) {
        const n = nb(c, d), o = (d + 2) % 4;
        m.known[c] |= BIT[d]; if (wall) m.walls[c] |= BIT[d];
        if (n >= 0) { m.known[n] |= BIT[o]; if (wall) m.walls[n] |= BIT[o]; }
    }
    // mode 'opt': unknown walls count as open (flood fill); 'known': only walls sensed open.
    const passable = (m, c, d, mode) => nb(c, d) >= 0 && !(m.walls[c] & BIT[d]) && (mode === 'opt' || !!(m.known[c] & BIT[d]));
    function flood(m, targets, mode = 'opt') {
        setDims(m.w, m.h);
        const dist = new Int16Array(W * H).fill(-1), q = [...targets];
        targets.forEach(t => { dist[t] = 0; });
        for (let i = 0; i < q.length; i++) {
            const c = q[i];
            for (let d = 0; d < 4; d++) { const n = nb(c, d); if (n >= 0 && dist[n] < 0 && passable(m, n, (d + 2) % 4, mode)) { dist[n] = dist[c] + 1; q.push(n); } }
        }
        return dist;
    }
    function chooseDir(m, dist, c, h, mode = 'opt') {
        let best = null;
        for (const rel of [0, 1, 3, 2]) {
            const d = (h + rel) % 4;
            if (!passable(m, c, d, mode)) continue;
            const v = dist[nb(c, d)];
            if (v >= 0 && (!best || v < best.v)) best = {d, rel, v};
        }
        return best;
    }

    // Fastest route with turns: Dijkstra over (cell, heading); an edge is a k-cell straight then a 90° turn.
    function fastestPath(m, mode, prof, goal = GOAL) {
        setDims(m.w, m.h);
        const S = W * H * 4, cost = new Float64Array(S).fill(Infinity), prev = new Int32Array(S).fill(-1), prevK = new Int16Array(S), done = new Uint8Array(S), start = START * 4;
        const heap = [], up = (c, st) => {
            heap.push([c, st]);
            for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
        }, pop = () => {
            const top = heap[0], last = heap.pop();
            if (heap.length) {
                heap[0] = last;
                for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let k = i; if (l < heap.length && heap[l][0] < heap[k][0]) k = l; if (r < heap.length && heap[r][0] < heap[k][0]) k = r; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; }
            }
            return top;
        };
        let best = {cost: Infinity, state: -1, k: 0};
        cost[start] = 0; up(0, start);
        while (heap.length) {
            const [cu, u] = pop();
            if (done[u] || cu > cost[u]) continue;
            if (cu >= best.cost) break;
            done[u] = 1;
            const h = u & 3;
            let cur = u >> 2;
            for (let k = 1; passable(m, cur, h, mode); k++) {
                cur = nb(cur, h);
                const t = cu + segTime(k, prof, u === start ? 0 : prof.vt);
                if (goal.includes(cur)) { if (t < best.cost) best = {cost: t, state: u, k}; break; }
                for (const turn of [1, 3]) {
                    const v = cur * 4 + (h + turn) % 4, tv = t + turnTime(prof);
                    if (tv < cost[v]) { cost[v] = tv; prev[v] = u; prevK[v] = k; up(tv, v); }
                }
            }
        }
        if (best.state < 0) return null;
        const segs = [{dir: best.state & 3, len: best.k}];
        for (let s = best.state; s !== start; s = prev[s]) segs.unshift({dir: prev[s] & 3, len: prevK[s]});
        return describe(segs, prof);
    }
    function describe(segs, prof) {
        const cells = [START];
        let c = START;
        for (const s of segs) for (let i = 0; i < s.len; i++) { c = nb(c, s.dir); cells.push(c); }
        const time = segs.reduce((t, s, i) => t + segTime(s.len, prof, i ? prof.vt : 0), 0) + (segs.length - 1) * turnTime(prof);
        return {segs, cells, turns: segs.length - 1, length: cells.length - 1, time};
    }
    // Fewest cells (plain BFS), for comparison with the turn-aware route.
    function bfsPath(m, mode, prof, goal = GOAL) {
        const from = flood(m, goal, mode);
        if (from[START] < 0) return null;
        const segs = [];
        for (let c = START; !goal.includes(c);) {
            const d = [0, 1, 2, 3].find(d => passable(m, c, d, mode) && from[nb(c, d)] === from[c] - 1);
            if (segs.length && segs[segs.length - 1].dir === d) segs[segs.length - 1].len++; else segs.push({dir: d, len: 1});
            c = nb(c, d);
        }
        return describe(segs, prof);
    }

    // ---- Simulation: plans timed actions that the renderer plays back. ----
    function createSim(seed, goal, w = 10, h = 10) {
        let maze = generateMaze(seed, w, h);
        const moved = goal && goal.join() !== maze.goal.join(), gx = goal ? Math.min(...goal.map(c => c % maze.w)) : 0, gy = goal ? Math.min(...goal.map(c => Math.floor(c / maze.w))) : 0;
        if (moved && goalAllowed(gx, gy, maze.w, maze.h)) maze = placeGoal(maze, gx, gy);
        // The robot is never told where a moved goal is: 'rule' = the rules put it in the centre, 'sensor' = find the open 2×2 itself.
        return {maze, goal: maze.goal.slice(), goalMode: maze.goal.join() === centerGoal(maze.w, maze.h).join() ? 'rule' : 'sensor', mem: createMemory(maze.w, maze.h), attempts: [], clock: 0, pose: {c: START, h: 0, a: 0}, path: null, pathAt: -1, bfs: null, proven: false, speedRuns: 0};
    }
    const at = c => ({x: cx(c) + .5, y: cy(c) + .5});
    function push(sim, list, o) {
        const p = at(sim.pose.c);
        o.at = sim.clock; o.dur = o.dur || 0;
        o.from = o.from || {...p, a: sim.pose.a}; o.to = o.to || {...p, a: sim.pose.a};
        sim.clock += o.dur; list.push(o); return o;
    }
    const snap = m => ({walls: m.walls.slice(), known: m.known.slice(), visited: m.visited.slice()});
    function turnAction(sim, list, rel, dur, attempt, code) {
        const from = {...at(sim.pose.c), a: sim.pose.a};
        sim.pose.a += rel === 3 ? -Math.PI / 2 : rel === 1 ? Math.PI / 2 : Math.PI;
        sim.pose.h = (sim.pose.h + rel) % 4;
        const name = rel === 1 ? 'TURN_RIGHT 90°' : rel === 3 ? 'TURN_LEFT 90°' : 'TURN_AROUND 180°';
        push(sim, list, {kind: 'turn', dur, from, to: {...from, a: sim.pose.a}, attempt, code,
            log: {text: `${name} → ${DIR[sim.pose.h]}`, tone: 'turn'}, prompt: [['INSTRUCTION', `${name} · одоо ${DIR[sim.pose.h]} зүг харж байна`]]});
    }
    function moveAction(sim, list, cells, dur, attempt, code, ease) {
        const from = {...at(sim.pose.c), a: sim.pose.a};
        for (let i = 0; i < cells; i++) sim.pose.c = nb(sim.pose.c, sim.pose.h);
        const v = cells * CELL_M / dur;
        push(sim, list, {kind: 'move', dur, from, to: {...at(sim.pose.c), a: sim.pose.a}, ease, attempt, code, speed: v,
            log: {text: `MOVE ${cells} нүд (${Math.round(cells * CELL_M * 100)} см) → ${cellName(sim.pose.c)} · ${v.toFixed(2)} м/с`, tone: 'move'},
            prompt: [['INSTRUCTION', `MOVE_FORWARD ${cells} нүд · ${Math.round(cells * CELL_M * 100)} см, дундаж ${v.toFixed(2)} м/с`]]});
    }
    // Flood-fill search toward targets: sense, remember, reflood, step to the lowest neighbour.
    function planSearch(sim, targets, list, attempt, label, mode = 'opt') {
        const m = sim.mem, truth = sim.maze.walls;
        for (let guard = 0; guard < 20 * W * H; guard++) {
            const {c, h} = sim.pose, sensed = {};
            for (const rel of [0, 1, 3]) { const d = (h + rel) % 4, wall = !!(truth[c] & BIT[d]); learn(m, c, d, wall); sensed[rel] = wall; }
            const fresh = !m.visited[c]; m.visited[c] = 1;
            const reached = targets.includes(c), dist = flood(m, targets, mode), choice = reached ? null : chooseDir(m, dist, c, h, mode);
            const known = m.visited.reduce((s, v) => s + v, 0), mark = w => w ? '■' : '□', total = W * H;
            const prompt = [['SENSOR', `урд: ${sensed[0] ? 'хана' : 'нээлттэй'}, зүүн: ${sensed[3] ? 'хана' : 'нээлттэй'}, баруун: ${sensed[1] ? 'хана' : 'нээлттэй'}`],
                ['MEMORY', `${cellName(c)} ${fresh ? 'шинэ нүдийг санах ойд бичлээ' : 'нүдийг дахин баталгаажууллаа'} · зочилсон ${known}/${total}`]];
            if (choice) prompt.push(['PLAN', `flood fill: ${label} хүртэл ${dist[c]} алхам · хамгийн бага хөрш = ${REL[choice.rel]} (${choice.v})`]);
            push(sim, list, {kind: 'sense', dur: SEARCH.sense, attempt, dist, sensed: {c, h, s: sensed}, snap: snap(m), code: {block: 'explore', lines: reached ? [2, 9] : [3, 4, 5, 6]},
                log: {text: `${cellName(c)} ${DIR[h]} | F${mark(sensed[0])} L${mark(sensed[3])} R${mark(sensed[1])} | flood=${dist[c]}${choice ? ' → ' + REL[choice.rel] : ''}`, tone: 'sense'}, prompt});
            if (reached) return true;
            if (!choice) return false;
            if (choice.rel) turnAction(sim, list, choice.rel, choice.rel === 2 ? SEARCH.turn180 : SEARCH.turn90, attempt, {block: 'explore', lines: [7]});
            moveAction(sim, list, 1, CELL_M / SEARCH.v, attempt, {block: 'explore', lines: [8]}, 'linear');
        }
        return false;
    }
    function faceNorth(sim, list, attempt) {
        const rel = (4 - sim.pose.h) % 4;
        if (rel) turnAction(sim, list, rel, rel === 2 ? SEARCH.turn180 : SEARCH.turn90, attempt, {block: 'explore', lines: [10]});
    }
    function startAttempt(sim, list, kind) {
        const attempt = {n: sim.attempts.length + 1, kind, start: sim.clock, goalAt: null};
        sim.attempts.push(attempt);
        const what = kind === 'search' ? 'судалгаа: зорилтыг олж, замаа санах' : `хурдан гүйлт (${kind === 'speed-fast' ? 'FAST' : 'SAFE'} профайл)`;
        push(sim, list, {kind: 'attempt', attempt, code: {block: kind === 'search' ? 'explore' : 'speed', lines: [1]},
            log: {text: `── Оролдлого ${attempt.n}/3 · ${what} · цаг эхэллээ ──`, tone: 'head'},
            prompt: [['SYSTEM', `Чи 5×5 см maze robot. Талбай ${W}×${H} нүд (нэг нүд 9 см). Эхлэл ${cellName(START)} булан. ${sim.mem.goal ? `Зорилт ${cellName(sim.mem.goal[0])} байрлалд гэдгийг өмнө нь мэдрэгчээр таньсан.` : sim.goalMode === 'rule' ? `Дүрмээр зорилт төвийн 2×2 (${cellName(centerGoal(W, H)[0])}), ирээд мэдрэгчээр баталгаажуулна.` : 'Зорилтын байрлал тодорхойгүй: дотроо хана байхгүй, голын шонд хана хүрэхгүй, ганц орцтой 2×2 задгай талбайг мэдрэгчээр хайж олно.'} Нийт 3 оролдлого. Энэ бол ${attempt.n}-р оролдлого: ${what}.`]]});
        return attempt;
    }
    function goalReached(sim, list, attempt) {
        attempt.goalAt = sim.clock;
        const first = !sim.mem.goalFound; sim.mem.goalFound = true;
        push(sim, list, {kind: 'goal', attempt, code: {block: attempt.kind === 'search' ? 'explore' : 'speed', lines: attempt.kind === 'search' ? [9] : [6]},
            log: {text: `🎯 Зорилтод хүрлээ ${cellName(sim.pose.c)} · оролдлого ${attempt.n}: ${(attempt.goalAt - attempt.start).toFixed(2)} с${first ? ' · 2×2 задгай талбайг танив, байрлалыг санав' : ''}`, tone: 'goal'},
            prompt: [['RESULT', `Зорилт ${cellName(sim.pose.c)}. Хугацаа ${(attempt.goalAt - attempt.start).toFixed(2)} с.${first ? ' Зорилт олдлоо — одоо дөт зам байж болох эсэхийг шалгаж хайлтаа үргэлжлүүлнэ.' : ''}`]]});
    }
    function returnHome(sim, list, attempt, mode = 'opt') {
        const known = mode === 'known';
        push(sim, list, {kind: 'note', attempt, code: known ? {block: 'verify', lines: [8]} : {block: 'explore', lines: [1]},
            log: {text: known ? '↩ Хайлт дууслаа — мэдэгдэж буй замаар эхлэл рүү буцна (цаг тооцохгүй)' : '↩ Эхлэл рүү буцах (судалгааг үргэлжлүүлнэ, цаг тооцохгүй)', tone: 'note'},
            prompt: [['PLAN', known ? 'target ← эхлэл. Зөвхөн мэдэгдэж буй нээлттэй замаар буцна.' : 'target ← эхлэл. Буцах замдаа шинэ нүдүүдийг судалж санах ойгоо баяжуулна.']]});
        planSearch(sim, [START], list, attempt, 'эхлэл', mode);
        faceNorth(sim, list, attempt);
        push(sim, list, {kind: 'note', attempt, log: {text: `⌂ Эхлэлд ирлээ · зочилсон нүд ${sim.mem.visited.reduce((s, v) => s + v, 0)}/${W * H}`, tone: 'note'}, prompt: [['RESULT', 'Эхлэлд ирж N зүг рүү эргэлээ. Дараагийн оролдлогод бэлэн.']]});
    }
    // After the goal is found, keep searching only where a shorter route could still exist:
    // compare the best route through known walls with the best route assuming unknown walls are open.
    function planVerify(sim, list, attempt) {
        use(sim);
        const m = sim.mem;
        for (let round = 1; round <= W * H; round++) {
            const known = fastestPath(m, 'known', FAST, m.goal), opt = fastestPath(m, 'opt', FAST, m.goal);
            const unvisited = m.visited.reduce((s, v) => s + (v ? 0 : 1), 0);
            if (known && opt && opt.time >= known.time - 1e-9) {
                sim.proven = true;
                push(sim, list, {kind: 'verify', attempt, verify: null, code: {block: 'verify', lines: [5]},
                    log: {text: `✔ Дөт зам байх боломжгүй: мэдэгдэж буй ${known.time.toFixed(2)} с = optimistic ${opt.time.toFixed(2)} с · очоогүй ${unvisited} нүдийг судлах шаардлагагүй`, tone: 'path'},
                    prompt: [['PLAN', `known = ${known.time.toFixed(2)} с, optimistic = ${opt.time.toFixed(2)} с (үл мэдэгдэх ханыг нээлттэй гэж үзсэн).`],
                        ['RESULT', `Очоогүй ${unvisited} нүдээр явсан ч илүү хурдан зам гарахгүй — хайлтыг зогсоож, эхлэл рүү буцаад богино замаар явна.`]]});
                return true;
            }
            const near = flood(m, [sim.pose.c]), cand = opt.cells.filter(c => !m.visited[c]);
            const target = cand.reduce((b, c) => near[c] >= 0 && (b < 0 || near[c] < near[b]) ? c : b, -1);
            if (target < 0) break;
            push(sim, list, {kind: 'verify', attempt, verify: {opt, target}, code: {block: 'verify', lines: [3, 4, 6]},
                log: {text: `🔍 Шалгалт ${round}: optimistic ${opt.time.toFixed(2)} с < мэдэгдэж буй ${known ? known.time.toFixed(2) + ' с' : '—'} → ${cellName(target)} нүдийг шалгана (тэр замд очоогүй ${cand.length} нүд)`, tone: 'verify'},
                prompt: [['PLAN', `Судлаагүй хэсгээр дөт зам байж болзошгүй: ${opt.length} нүд, ≈ ${opt.time.toFixed(2)} с (одоогийн мэдэгдэж буй: ${known ? known.time.toFixed(2) + ' с' : 'байхгүй'}).`],
                    ['INSTRUCTION', `target ← ${cellName(target)} · явахдаа ханыг санаж, дахин тооцно.`]]});
            planSearch(sim, [target], list, attempt, cellName(target) + ' нүд');
        }
        return false;
    }
    // Blocks that could still be the goal: no inner wall seen yet. 'rule' mode only considers the centre block.
    function goalCandidates(sim) {
        const m = sim.mem, out = [], blocks = [];
        if (sim.goalMode === 'rule') { const g = centerGoal(W, H); blocks.push([cx(g[0]), cy(g[0])]); }
        else for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) if (goalAllowed(x, y)) blocks.push([x, y]);
        for (const [x, y] of blocks) {
            const edges = innerEdges(x, y);
            if (edges.some(([c, d]) => (m.known[c] & BIT[d]) && (m.walls[c] & BIT[d]))) continue;
            out.push({x, y, cells: goalCells(x, y), open: edges.filter(([c, d]) => m.known[c] & BIT[d]).length});
        }
        return out;
    }
    // Find the goal with the sensors: head for unvisited cells of blocks that could still be the goal; the goal is
    // recognised when all four inner sides of a 2×2 are seen open (the centre post touches no wall).
    function planFindGoal(sim, list, attempt) {
        const m = sim.mem, truth = sim.maze.walls, mark = w => w ? '■' : '□';
        for (let guard = 0; guard < 20 * W * H; guard++) {
            const {c, h} = sim.pose, sensed = {};
            for (const rel of [0, 1, 3]) { const d = (h + rel) % 4, wall = !!(truth[c] & BIT[d]); learn(m, c, d, wall); sensed[rel] = wall; }
            m.visited[c] = 1;
            const cands = goalCandidates(sim), hit = cands.find(b => b.open === 4);
            const sensorText = `урд: ${sensed[0] ? 'хана' : 'нээлттэй'}, зүүн: ${sensed[3] ? 'хана' : 'нээлттэй'}, баруун: ${sensed[1] ? 'хана' : 'нээлттэй'}`;
            if (hit) {
                m.goal = hit.cells;
                push(sim, list, {kind: 'sense', dur: SEARCH.sense, attempt, sensed: {c, h, s: sensed}, snap: snap(m), dist: flood(m, hit.cells), code: {block: 'findgoal', lines: [6]},
                    log: {text: `${cellName(c)} ${DIR[h]} | F${mark(sensed[0])} L${mark(sensed[3])} R${mark(sensed[1])} | 2×2 ${cellName(hit.cells[0])}: дотор 4 тал нээлттэй → ЗОРИЛТ`, tone: 'goal'},
                    prompt: [['SENSOR', sensorText], ['RESULT', `${cellName(hit.cells[0])}–${cellName(hit.cells[3])} 2×2 блокийн дотор хана алга, голын шонд хана хүрэхгүй — энэ бол зорилт. Байрлалыг санах ойд хадгаллаа.`]]});
                return true;
            }
            const targets = [...new Set(cands.flatMap(b => b.cells.filter(t => !m.visited[t])))];
            const dist = targets.length ? flood(m, targets) : null, choice = dist ? chooseDir(m, dist, c, h) : null;
            push(sim, list, {kind: 'sense', dur: SEARCH.sense, attempt, dist, sensed: {c, h, s: sensed}, snap: snap(m), code: {block: 'findgoal', lines: [4, 5, 7, 8]},
                log: {text: `${cellName(c)} ${DIR[h]} | F${mark(sensed[0])} L${mark(sensed[3])} R${mark(sensed[1])} | нэр дэвшигч 2×2: ${cands.length}${choice ? ' → ' + REL[choice.rel] : ''}`, tone: 'sense'},
                prompt: [['SENSOR', sensorText], ['MEMORY', `${cellName(c)} санав · дотроо хана илэрсэн блокуудыг хасав → зорилт байж болох 2×2: ${cands.length}`],
                    ...(choice ? [['PLAN', `хамгийн ойр шалгаагүй нүд хүртэл ${dist[c]} алхам · ${REL[choice.rel]} (${choice.v})`]] : [])]});
            if (!choice) return false;
            if (choice.rel) turnAction(sim, list, choice.rel, choice.rel === 2 ? SEARCH.turn180 : SEARCH.turn90, attempt, {block: 'findgoal', lines: [9]});
            moveAction(sim, list, 1, CELL_M / SEARCH.v, attempt, {block: 'findgoal', lines: [9]}, 'linear');
        }
        return false;
    }
    function planSearchAttempt(sim) {
        use(sim);
        const list = [];
        if (sim.attempts.length >= 3) return list;
        const attempt = startAttempt(sim, list, 'search');
        const found = sim.mem.goal ? planSearch(sim, sim.mem.goal, list, attempt, 'зорилт') : planFindGoal(sim, list, attempt);
        if (found) { goalReached(sim, list, attempt); planVerify(sim, list, attempt); }
        returnHome(sim, list, attempt, sim.proven ? 'known' : 'opt');
        return list;
    }
    function planShortest(sim) {
        use(sim);
        const list = [], m = sim.mem;
        if (!m.goalFound) return list;
        const fast = fastestPath(m, 'known', FAST, m.goal), bfs = bfsPath(m, 'known', FAST, m.goal), optimistic = fastestPath(m, 'opt', FAST, m.goal);
        sim.path = fast; sim.bfs = bfs; sim.pathAt = sim.attempts.length;
        sim.proven = !!(fast && optimistic && Math.abs(fast.time - optimistic.time) < 1e-9);
        const turnsOf = p => p.segs.map((s, i) => (i ? (((s.dir - p.segs[i - 1].dir + 4) % 4) === 1 ? 'R' : 'L') : '') + s.len + DIR[s.dir]).join(' ');
        push(sim, list, {kind: 'path', dur: .8, path: {fast, bfs}, snap: snap(m), code: {block: 'shortest', lines: [1, 2, 3, 4, 5, 6, 7]},
            log: {text: `② Богино зам: BFS ${bfs.length} нүд/${bfs.turns} эргэлт ≈ ${bfs.time.toFixed(2)} с · Dijkstra ${fast.length} нүд/${fast.turns} эргэлт ≈ ${fast.time.toFixed(2)} с${sim.proven ? ' · хамгийн богино нь батлагдсан' : ' · судлаагүй хэсэгт илүү богино зам байж болзошгүй'}`, tone: 'path'},
            prompt: [['PLAN', `Санах ойн газрын зургаар (зөвхөн мэдэгдэж буй нээлттэй ханаар) замыг тооцлоо.`],
                ['PLAN', `BFS (цөөн нүд): ${bfs.length} нүд, ${bfs.turns} эргэлт, ≈ ${bfs.time.toFixed(2)} с`],
                ['PLAN', `Dijkstra (эргэлт + хурдатгал тооцсон): ${fast.length} нүд, ${fast.turns} эргэлт, ≈ ${fast.time.toFixed(2)} с → сонгов`],
                ['INSTRUCTION', `Маршрут: ${turnsOf(fast)}`],
                ['RESULT', sim.proven ? 'Үл мэдэгдэх ханыг нээлттэй гэж үзсэн ч үүнээс хурдан зам алга — зам батлагдлаа.' : `Судлаагүй нүдээр ≈ ${optimistic.time.toFixed(2)} с зам байж магадгүй — дахин судлах нь ашигтай.`]]});
        return list;
    }
    function planSpeedAttempt(sim, prof) {
        use(sim);
        const list = [];
        if (sim.attempts.length >= 3 || !sim.mem.goalFound) return list;
        if (!sim.path || sim.pathAt !== sim.attempts.length) list.push(...planShortest(sim));
        prof = prof || (sim.speedRuns || sim.attempts.length >= 2 ? FAST : SAFE);
        sim.speedRuns++;
        const attempt = startAttempt(sim, list, prof === FAST ? 'speed-fast' : 'speed-safe'), route = describe(sim.path.segs, prof);
        push(sim, list, {kind: 'note', attempt, code: {block: 'speed', lines: [2]}, log: {text: `Профайл ${prof.name}: vmax ${prof.vmax} м/с, a ${prof.acc} м/с², эргэлт ${prof.vt} м/с · тооцоолсон ${route.time.toFixed(2)} с`, tone: 'note'},
            prompt: [['PLAN', `${route.segs.length} шулуун хэсэг, ${route.turns} эргэлт. Шулуун дээр ${prof.vmax} м/с хүртэл хурдалж, эргэлтийн өмнө ${prof.vt} м/с болгож удаашруулна.`]]});
        route.segs.forEach((s, i) => {
            if (i) { const rel = (s.dir - route.segs[i - 1].dir + 4) % 4; turnAction(sim, list, rel, turnTime(prof), attempt, {block: 'speed', lines: [5]}); }
            moveAction(sim, list, s.len, segTime(s.len, prof, i ? prof.vt : 0), attempt, {block: 'speed', lines: [3, 4]}, 'speed');
        });
        goalReached(sim, list, attempt);
        if (sim.attempts.length < 3) returnHome(sim, list, attempt, sim.proven ? 'known' : 'opt');
        return list;
    }
    // One step of the automatic three-attempt programme; returns [] when finished.
    function planAuto(sim) {
        use(sim);
        const n = sim.attempts.length;
        if (n >= 3) return [];
        if (!sim.mem.goalFound) return planSearchAttempt(sim);
        if (sim.pathAt !== n) return planShortest(sim);
        if (n === 1 && !sim.proven) return planSearchAttempt(sim); // only if the shortcut check ran out of rounds
        return planSpeedAttempt(sim, n === 1 ? SAFE : FAST);
    }

    const CODE = {
        generate: ['function generateMaze(seed):', '  бүх нүдийг 4 талаас нь ханатай болго', '  төвийн 2×2 зорилтын дотор ханыг ав (голын шонд хана хүрэхгүй)', '  эхлэл (0,0): зөвхөн N нээлттэй — 3 тал хана', '  stack ← [(0,1)]   // DFS recursive backtracker', '  while stack ≠ ∅:', '    зочлоогүй хөрш random сонгоод хоорондох ханыг нураа', '    хөрш үлдээгүй бол stack.pop()', '  зорилт руу ганц орц нээ', '  8–12 нэмэлт хана нураа → олон маршрут (loop)', '    — гэхдээ өөр задгай 2×2 үүсгэх ханыг нураахгүй'],
        explore: ['function search(target):          // замаа санах', '  while pos ∉ target:', '    walls ← sense(F, L, R)          // IR мэдрэгч', '    map.update(pos, walls)          // санах ойд бичих', '    dist ← floodFill(map, target)   // үл мэдэгдэхийг нээлттэй гэж үзнэ', '    next ← argmin dist[хөрш]  (урагш > баруун > зүүн > буцах)', '    turn(next.dir)', '    move(1 нүд)', '  return pos                        // зорилт олдлоо', '  буцаад N зүг рүү эргэх'],
        shortest: ['function fastestPath(map):', '  state ← (нүд, чиглэл)', '  edge  ← k нүд шулуун + 90° эргэлт', '  cost  ← t_straight(k, a, vmax) + t_turn', '  Dijkstra(эхлэл → төвийн 2×2), зөвхөн мэдэгдэж буй нээлттэй ханаар', '  BFS(цөөн нүд)-тэй харьцуулах', '  optimistic map-тай тэнцүү бол → батлагдсан'],
        findgoal: ['function findGoal():                  // зорилтыг мэдрэгчээр таних', '  candidates ← бүх 2×2 блок (дүрмээр төв бол зөвхөн төв)', '  loop:', '    walls ← sense(F, L, R); map.update(pos, walls)', '    candidates ← дотор нь хана илэрсэн блокуудыг хасах', '    if блокийн дотор 4 тал нээлттэй: return блок  // голын шонд хана хүрэхгүй', '    targets ← candidates-ийн очоогүй нүд', '    dist ← floodFill(map, targets); next ← argmin dist[хөрш]', '    turn(next.dir); move(1 нүд)'],
        verify: ['function verifyShortcuts():      // зорилт олдсоны дараа', '  loop:', '    known ← fastestPath(map, зөвхөн мэдэгдсэн нээлттэй хана)', '    opt   ← fastestPath(map, үл мэдэгдэхийг нээлттэй гэж үзнэ)', '    if opt.time ≥ known.time: break  // дөт зам байх боломжгүй', '    target ← opt зам дээрх хамгийн ойр очоогүй нүд', '    search(target)                   // явсан замаа санана', '  search(эхлэл, зөвхөн мэдэгдсэн замаар)', '  speedRun(known)                    // богино замаар зорилт руу'],
        speed: ['function speedRun(path):', '  profile ← SAFE эсвэл FAST', '  for seg in segments(path):', '    accelerate(a) → vmax → decelerate(v_turn)', '    smoothTurn(±90°)', '  stop at goal; timer.stop()']
    };

    // ---- STM32 demo firmware (STM32F411 "Black Pill" + HAL / CubeMX), shown in an editor-like viewer ----
    const STM32 = [
        {file: 'robot.h', about: 'Нийтлэг тодорхойлолт: maze-ийн хэмжээ (5–20), бүтэц, модулиудын функц.', code: String.raw`/* robot.h — shared declarations for the maze robot (STM32F411 + HAL, CubeMX project) */
#ifndef ROBOT_H
#define ROBOT_H
#include "stm32f4xx_hal.h"
#include <stdint.h>
#include <stdbool.h>

#define MAZE_W     10          /* 5 … 20 cells, same as the simulator   */
#define MAZE_H     10
#define CELL_MM    90.0f       /* half-size micromouse cell (9 cm)       */
#define CTRL_HZ    1000        /* TIM6 control loop frequency            */

typedef enum { NORTH, EAST, SOUTH, WEST } Dir;
typedef struct { bool front, left, right; } Walls;
typedef struct { float integral, prev; } Pid;

/* timer.c   */ void Timer_Init(void); uint32_t Micros(void);
                void RunTimer_Start(void); uint32_t RunTimer_StopMs(void); uint32_t RunTimer_ElapsedMs(void);
/* motor.c   */ void Motor_Init(void); void Motor_Set(float left, float right);
                void Motor_ReadOdometry(float *dl_mm, float *dr_mm);
                float Motor_SpeedPid(Pid *p, float target, float measured, float dt);
/* sensors.c */ void Sensors_Init(void); Walls Sensors_ReadWalls(void);
/* gyro.c    */ void Gyro_Init(void); void Gyro_Calibrate(uint16_t samples);
                float Gyro_ReadZ_dps(void); float Gyro_ReadAccelX_g(void);
/* motion.c  */ void Motion_Update(float dt); bool Motion_Done(void);
                void Motion_Straight(float mm, float v_max, float acc, float v_end);
                void Motion_Turn(float deg, float omega_max);
/* maze.c    */ void Maze_Init(uint8_t goal_x, uint8_t goal_y);
                void Maze_SetWalls(uint8_t x, uint8_t y, Dir heading, Walls w);
                Dir  Maze_NextDir(uint8_t x, uint8_t y, Dir heading, bool to_goal);
                bool Maze_IsGoal(uint8_t x, uint8_t y);
                int  Maze_PlanRun(Dir *dir, uint8_t *len, int max);
#endif`},
        {file: 'main.c', about: 'Төлөвийн машин: судалгаа → буцах → хурдан гүйлт, оролдлого бүрийн хугацаа, UART лог.', code: String.raw`/* main.c — maze robot: search → return → speed runs (paste into the CubeMX USER CODE sections) */
#include "robot.h"
#include <stdio.h>

extern UART_HandleTypeDef huart2;
int _write(int fd, char *p, int n) { HAL_UART_Transmit(&huart2, (uint8_t *)p, n, 10); return n; }  /* printf → UART */

#define SEARCH_V    300.0f     /* mm/s   — same as the simulator's search run */
#define SEARCH_A    2000.0f    /* mm/s²  */
#define FAST_V      1600.0f    /* mm/s   — FAST profile */
#define FAST_A      5000.0f
#define TURN_OMEGA  360.0f     /* deg/s  */

static uint8_t x, y;           /* current cell, start = (0,0) facing NORTH */
static Dir h = NORTH;
static const char DIRC[4] = { 'N', 'E', 'S', 'W' };

static void wait_motion(void) { while (!Motion_Done()) __WFI(); }   /* sleep until the 1 kHz loop finishes */

static void turn_to(Dir d, float omega) {
    int rel = (d - h + 4) & 3;                      /* 1 = right, 3 = left, 2 = around */
    if (rel) { Motion_Turn(rel == 1 ? -90.0f : rel == 3 ? 90.0f : 180.0f, omega); wait_motion(); }
    h = d;
}

static void advance(uint8_t cells) {
    x += (h == EAST) * cells - (h == WEST) * cells;
    y += (h == NORTH) * cells - (h == SOUTH) * cells;
}

/* flood-fill search toward the goal (or back to the start), remembering every wall */
static void search(bool to_goal) {
    for (;;) {
        Walls w = Sensors_ReadWalls();
        Maze_SetWalls(x, y, h, w);
        bool done = to_goal ? Maze_IsGoal(x, y) : (x == 0 && y == 0);
        printf("[%6lu ms] (%u,%u) %c | F%d L%d R%d%s\r\n", RunTimer_ElapsedMs(), x, y, DIRC[h],
               w.front, w.left, w.right, done ? " | target" : "");
        if (done) return;
        turn_to(Maze_NextDir(x, y, h, to_goal), TURN_OMEGA);
        Motion_Straight(CELL_MM, SEARCH_V, SEARCH_A, 0.0f);
        wait_motion();
        advance(1);
    }
}

/* speed run: merged straights along the known shortest path, accelerating on long runs */
static void speed_run(float v_max, float acc) {
    Dir dir[MAZE_W * MAZE_H]; uint8_t len[MAZE_W * MAZE_H];
    int n = Maze_PlanRun(dir, len, MAZE_W * MAZE_H);
    for (int i = 0; i < n; i++) {
        turn_to(dir[i], TURN_OMEGA * 2);
        Motion_Straight(len[i] * CELL_MM, v_max, acc, 0.0f);
        wait_motion();
        advance(len[i]);
        printf("  seg %d: %u cells %c\r\n", i, len[i], DIRC[dir[i]]);
    }
}

int main(void) {
    HAL_Init();
    SystemClock_Config();                            /* 100 MHz (CubeMX) */
    MX_GPIO_Init(); MX_TIM1_Init(); MX_TIM2_Init(); MX_TIM4_Init(); MX_TIM6_Init();
    MX_ADC1_Init(); MX_I2C1_Init(); MX_USART2_UART_Init();

    Motor_Init(); Sensors_Init(); Gyro_Init();
    Maze_Init(MAZE_W / 2 - 1, MAZE_H / 2 - 1);       /* goal: centre 2×2 — move it like in the simulator */
    printf("Maze robot %dx%d ready, press START\r\n", MAZE_W, MAZE_H);
    while (HAL_GPIO_ReadPin(BTN_GPIO_Port, BTN_Pin) == GPIO_PIN_SET) { }
    Gyro_Calibrate(500);                             /* keep the robot still for 0.5 s */
    Timer_Init();                                    /* starts the 1 kHz control loop */

    RunTimer_Start();                                /* attempt 1: search, timed until the goal */
    search(true);
    printf("Attempt 1: goal in %lu ms\r\n", RunTimer_StopMs());
    search(false);                                   /* keep exploring on the way back */
    turn_to(NORTH, TURN_OMEGA);

    for (int run = 2; run <= 3; run++) {             /* attempts 2–3: speed runs */
        RunTimer_Start();
        speed_run(run == 2 ? FAST_V * 0.5f : FAST_V, run == 2 ? FAST_A * 0.5f : FAST_A);
        printf("Attempt %d: %lu ms\r\n", run, RunTimer_StopMs());
        if (run < 3) { search(false); turn_to(NORTH, TURN_OMEGA); }
    }
    Motor_Set(0, 0);
    while (1) __WFI();
}`},
        {file: 'timer.c', about: 'Timer: TIM6 1 кГц удирдлагын давталт, DWT микросекунд, оролдлогын секундомер.', code: String.raw`/* timer.c — TIM6 1 kHz control tick, DWT microseconds, attempt stopwatch */
#include "robot.h"
extern TIM_HandleTypeDef htim6;     /* CubeMX: PSC = 99, ARR = 999 → 1 kHz at 100 MHz */

static volatile uint32_t run_start, run_stop;
static volatile bool running;

void Timer_Init(void) {
    CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;   /* enable the DWT cycle counter */
    DWT->CYCCNT = 0;
    DWT->CTRL |= DWT_CTRL_CYCCNTENA_Msk;
    HAL_TIM_Base_Start_IT(&htim6);
}

/* microseconds since Timer_Init (wraps every ~42 s at 100 MHz — use differences only) */
uint32_t Micros(void) { return DWT->CYCCNT / (SystemCoreClock / 1000000U); }

void RunTimer_Start(void)         { run_start = HAL_GetTick(); running = true; }
uint32_t RunTimer_StopMs(void)    { run_stop = HAL_GetTick(); running = false; return run_stop - run_start; }
uint32_t RunTimer_ElapsedMs(void) { return (running ? HAL_GetTick() : run_stop) - run_start; }

/* 1 kHz interrupt: motion control runs here so dt is exact whatever the main loop does.
   Give SysTick a higher priority than TIM6 so HAL timeouts still work inside the ISR. */
void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *htim) {
    if (htim->Instance == TIM6) Motion_Update(1.0f / CTRL_HZ);
}`},
        {file: 'motor.c', about: 'Мотор удирдлага: TB6612FNG + TIM1 PWM 20 кГц, TIM2/TIM4 encoder, хурдны PID.', code: String.raw`/* motor.c — TB6612FNG driver: TIM1 CH1/CH2 PWM (20 kHz), quadrature encoders on TIM2 / TIM4 */
#include "robot.h"
extern TIM_HandleTypeDef htim1, htim2, htim4;

#define PWM_MAX        999.0f                /* TIM1 ARR: 100 MHz / 5 / 1000 = 20 kHz           */
#define TICKS_PER_REV  (12 * 4 * 30)         /* 12 CPR encoder, x4 decoding, 30:1 gearbox       */
#define WHEEL_D_MM     24.0f
#define MM_PER_TICK    (3.14159265f * WHEEL_D_MM / TICKS_PER_REV)

static const float KP = 0.9f, KI = 0.02f, KD = 0.4f;   /* speed PID — tune on your robot */
static int16_t last_l, last_r;

void Motor_Init(void) {
    HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_1);
    HAL_TIM_PWM_Start(&htim1, TIM_CHANNEL_2);
    HAL_TIM_Encoder_Start(&htim2, TIM_CHANNEL_ALL);
    HAL_TIM_Encoder_Start(&htim4, TIM_CHANNEL_ALL);
    HAL_GPIO_WritePin(STBY_GPIO_Port, STBY_Pin, GPIO_PIN_SET);   /* driver out of standby */
}

/* duty −1 … +1, the sign selects the direction */
static void drive(uint32_t ch, GPIO_TypeDef *p1, uint16_t in1, GPIO_TypeDef *p2, uint16_t in2, float duty) {
    if (duty > 1.0f) duty = 1.0f;
    if (duty < -1.0f) duty = -1.0f;
    HAL_GPIO_WritePin(p1, in1, duty >= 0 ? GPIO_PIN_SET : GPIO_PIN_RESET);
    HAL_GPIO_WritePin(p2, in2, duty >= 0 ? GPIO_PIN_RESET : GPIO_PIN_SET);
    __HAL_TIM_SET_COMPARE(&htim1, ch, (uint32_t)((duty < 0 ? -duty : duty) * PWM_MAX));
}

void Motor_Set(float left, float right) {
    drive(TIM_CHANNEL_1, AIN1_GPIO_Port, AIN1_Pin, AIN2_GPIO_Port, AIN2_Pin, left);
    drive(TIM_CHANNEL_2, BIN1_GPIO_Port, BIN1_Pin, BIN2_GPIO_Port, BIN2_Pin, right);
}

/* wheel travel since the previous call, in mm (int16 wrap-around is handled by the cast) */
void Motor_ReadOdometry(float *dl_mm, float *dr_mm) {
    int16_t l = (int16_t)__HAL_TIM_GET_COUNTER(&htim2);
    int16_t r = (int16_t)__HAL_TIM_GET_COUNTER(&htim4);
    *dl_mm = (int16_t)(l - last_l) * MM_PER_TICK;
    *dr_mm = -(int16_t)(r - last_r) * MM_PER_TICK;     /* right motor is mounted mirrored */
    last_l = l; last_r = r;
}

/* PID on wheel speed: target from the motion profile, measured from the encoder (mm/s) */
float Motor_SpeedPid(Pid *p, float target, float measured, float dt) {
    float err = target - measured;
    p->integral += err * dt;
    float out = KP * err + KI * p->integral + KD * (err - p->prev) / dt;
    p->prev = err;
    return out / 1000.0f;                                /* → PWM duty */
}`},
        {file: 'sensors.c', about: 'Мэдрэгч: 4 IR (LED асаах/унтраах), ADC1, гэрлийн нөлөөг хасаж хана тодорхойлох.', code: String.raw`/* sensors.c — 4 IR wall sensors: emitter LED + phototransistor on ADC1 */
#include "robot.h"
extern ADC_HandleTypeDef hadc1;

enum { LF, LS, RS, RF, IR_N };                  /* left-front, left-side, right-side, right-front */
static const uint32_t CH[IR_N] = { ADC_CHANNEL_0, ADC_CHANNEL_1, ADC_CHANNEL_2, ADC_CHANNEL_3 };
static GPIO_TypeDef *const LED_PORT[IR_N] = { IR0_GPIO_Port, IR1_GPIO_Port, IR2_GPIO_Port, IR3_GPIO_Port };
static const uint16_t LED_PIN[IR_N] = { IR0_Pin, IR1_Pin, IR2_Pin, IR3_Pin };

/* thresholds measured with the robot centred in a cell — calibrate on your own maze */
static const uint16_t WALL_FRONT = 900, WALL_SIDE = 700;

static uint16_t adc_read(uint32_t channel) {
    ADC_ChannelConfTypeDef c = { .Channel = channel, .Rank = 1, .SamplingTime = ADC_SAMPLETIME_28CYCLES };
    HAL_ADC_ConfigChannel(&hadc1, &c);
    HAL_ADC_Start(&hadc1);
    HAL_ADC_PollForConversion(&hadc1, 1);
    return (uint16_t)HAL_ADC_GetValue(&hadc1);
}

/* ambient light cancelled: reading with the LED on minus reading with it off */
static uint16_t ir_read(int i) {
    uint16_t dark = adc_read(CH[i]);
    HAL_GPIO_WritePin(LED_PORT[i], LED_PIN[i], GPIO_PIN_SET);
    uint32_t t0 = Micros();
    while (Micros() - t0 < 30) { }               /* phototransistor rise time */
    uint16_t lit = adc_read(CH[i]);
    HAL_GPIO_WritePin(LED_PORT[i], LED_PIN[i], GPIO_PIN_RESET);
    return lit > dark ? lit - dark : 0;
}

void Sensors_Init(void) {
    for (int i = 0; i < IR_N; i++) HAL_GPIO_WritePin(LED_PORT[i], LED_PIN[i], GPIO_PIN_RESET);
}

Walls Sensors_ReadWalls(void) {
    uint16_t v[IR_N];
    for (int i = 0; i < IR_N; i++) v[i] = ir_read(i);
    Walls w = {
        .front = (v[LF] + v[RF]) / 2 > WALL_FRONT,
        .left  = v[LS] > WALL_SIDE,
        .right = v[RS] > WALL_SIDE,
    };
    return w;
}`},
        {file: 'gyro.c', about: 'Gyroscope: MPU-6050 (I2C1) — эргэлтийн хурд, тэнхлэгийн хазайлт, хурдатгал (гулсалт).', code: String.raw`/* gyro.c — MPU-6050 on I2C1 (400 kHz): yaw rate for turns, acceleration for the slip guard */
#include "robot.h"
extern I2C_HandleTypeDef hi2c1;

#define MPU_ADDR       (0x68 << 1)
#define REG_PWR_MGMT1  0x6B
#define REG_GYRO_CFG   0x1B
#define REG_ACCEL_CFG  0x1C
#define REG_ACCEL_X    0x3B
#define REG_GYRO_Z     0x47
#define GYRO_LSB_DPS   32.8f      /* ±1000 deg/s */
#define ACCEL_LSB_G    8192.0f    /* ±4 g        */

static float bias_z;

static void write_reg(uint8_t reg, uint8_t val) {
    HAL_I2C_Mem_Write(&hi2c1, MPU_ADDR, reg, I2C_MEMADD_SIZE_8BIT, &val, 1, 10);
}
static int16_t read16(uint8_t reg) {
    uint8_t b[2];
    HAL_I2C_Mem_Read(&hi2c1, MPU_ADDR, reg, I2C_MEMADD_SIZE_8BIT, b, 2, 10);
    return (int16_t)(b[0] << 8 | b[1]);
}

void Gyro_Init(void) {
    write_reg(REG_PWR_MGMT1, 0x01);   /* wake up, clock from the gyro PLL */
    write_reg(REG_GYRO_CFG, 0x10);    /* ±1000 deg/s */
    write_reg(REG_ACCEL_CFG, 0x08);   /* ±4 g */
}

/* the robot must stand still: average the zero-rate offset */
void Gyro_Calibrate(uint16_t samples) {
    float sum = 0;
    for (uint16_t i = 0; i < samples; i++) { sum += read16(REG_GYRO_Z); HAL_Delay(1); }
    bias_z = sum / samples;
}

float Gyro_ReadZ_dps(void)    { return (read16(REG_GYRO_Z) - bias_z) / GYRO_LSB_DPS; }   /* + = left (CCW) */
float Gyro_ReadAccelX_g(void) { return read16(REG_ACCEL_X) / ACCEL_LSB_G; }`},
        {file: 'motion.c', about: 'Хөдөлгөөн: трапец хурдны профайл, gyro-гоор шулуун барих ба эргэх, хурдатгалыг хязгаарлах.', code: String.raw`/* motion.c — trapezoidal speed profile, gyro heading hold, gyro-controlled pivot turns */
#include "robot.h"
#include <math.h>

#define TRACK_MM  38.0f          /* distance between the wheels */
#define SLIP_G    0.45f          /* measured acceleration above this = wheels slipping */

typedef enum { IDLE, STRAIGHT, TURN } Mode;
static volatile Mode mode = IDLE;
static volatile float left_mm, v, v_max, acc, v_end;     /* mm, mm/s, mm/s² */
static volatile float yaw, yaw_target, omega_max;        /* deg, deg/s       */
static Pid pid_l, pid_r;

void Motion_Straight(float mm, float vmax, float a, float vend) {
    left_mm = mm; v_max = vmax; acc = a; v_end = vend; yaw_target = yaw; mode = STRAIGHT;
}
void Motion_Turn(float deg, float wmax) { yaw_target = yaw + deg; omega_max = wmax; mode = TURN; }
bool Motion_Done(void) { return mode == IDLE; }

/* called every 1 ms from the TIM6 interrupt */
void Motion_Update(float dt) {
    float dl, dr;
    Motor_ReadOdometry(&dl, &dr);
    float gz = Gyro_ReadZ_dps();
    yaw += gz * dt;                                         /* integrate the gyro → heading */
    float vl = dl / dt, vr = dr / dt;

    if (mode == STRAIGHT) {
        left_mm -= (dl + dr) / 2;
        float a = acc;
        if (fabsf(Gyro_ReadAccelX_g()) > SLIP_G) a *= 0.5f; /* traction limit from the accelerometer */
        /* brake in time: v² = v_end² + 2·a·d  (same profile as the simulator) */
        float v_brake = sqrtf(v_end * v_end + 2 * acc * fmaxf(left_mm, 0));
        v = fminf(fminf(v + a * dt, v_max), v_brake);
        float w = 4.0f * (yaw_target - yaw) * 3.14159265f / 180.0f;   /* rad/s correction keeps it straight */
        Motor_Set(Motor_SpeedPid(&pid_l, v - w * TRACK_MM / 2, vl, dt),
                  Motor_SpeedPid(&pid_r, v + w * TRACK_MM / 2, vr, dt));
        if (left_mm <= 0) { mode = IDLE; v = v_end; }
    } else if (mode == TURN) {
        float err = yaw_target - yaw;                                       /* deg   */
        float omega = fmaxf(fminf(6.0f * err, omega_max), -omega_max);      /* deg/s */
        float wheel = omega * 3.14159265f / 180.0f * TRACK_MM / 2;          /* mm/s  */
        Motor_Set(Motor_SpeedPid(&pid_l, -wheel, vl, dt), Motor_SpeedPid(&pid_r, wheel, vr, dt));
        if (fabsf(err) < 1.0f && fabsf(gz) < 20.0f) { mode = IDLE; Motor_Set(0, 0); }
    } else {
        v = 0;
        Motor_Set(0, 0);
    }
}`},
        {file: 'maze.c', about: 'Maze: ханын санах ой, flood fill (симуляторын алгоритм), мэдэгдэж буй богино зам.', code: String.raw`/* maze.c — wall memory + flood fill (the simulator's algorithm) + known shortest path */
#include "robot.h"
#include <string.h>

static uint8_t  walls[MAZE_W][MAZE_H];   /* bit d set = wall on side d (0 N, 1 E, 2 S, 3 W) */
static uint8_t  known[MAZE_W][MAZE_H];   /* bit d set = side d has been sensed */
static uint16_t dist[MAZE_W][MAZE_H];
static uint8_t  goal_x, goal_y;          /* lower-left cell of the 2×2 goal */
static const int8_t DX[4] = { 0, 1, 0, -1 }, DY[4] = { 1, 0, -1, 0 };

static bool inside(int x, int y) { return x >= 0 && y >= 0 && x < MAZE_W && y < MAZE_H; }

static void set_wall(int x, int y, int d, bool wall) {
    known[x][y] |= 1 << d;
    if (wall) walls[x][y] |= 1 << d;
    int nx = x + DX[d], ny = y + DY[d], o = (d + 2) & 3;
    if (inside(nx, ny)) { known[nx][ny] |= 1 << o; if (wall) walls[nx][ny] |= 1 << o; }
}

void Maze_Init(uint8_t gx, uint8_t gy) {
    memset(walls, 0, sizeof walls);
    memset(known, 0, sizeof known);
    goal_x = gx; goal_y = gy;
    for (int x = 0; x < MAZE_W; x++) { set_wall(x, 0, SOUTH, true); set_wall(x, MAZE_H - 1, NORTH, true); }
    for (int y = 0; y < MAZE_H; y++) { set_wall(0, y, WEST, true);  set_wall(MAZE_W - 1, y, EAST, true); }
}

bool Maze_IsGoal(uint8_t x, uint8_t y) { return x >= goal_x && x <= goal_x + 1 && y >= goal_y && y <= goal_y + 1; }

/* robot-relative sensor result → absolute wall bits */
void Maze_SetWalls(uint8_t x, uint8_t y, Dir h, Walls w) {
    set_wall(x, y, h, w.front);
    set_wall(x, y, (h + 1) & 3, w.right);
    set_wall(x, y, (h + 3) & 3, w.left);
}

/* BFS from the targets. known_only = 0: unknown walls count as open (search);
   known_only = 1: only sensed openings (speed run) */
static void flood(bool to_goal, bool known_only) {
    static uint8_t qx[MAZE_W * MAZE_H], qy[MAZE_W * MAZE_H];
    int head = 0, tail = 0;
    for (int x = 0; x < MAZE_W; x++) for (int y = 0; y < MAZE_H; y++) {
        bool target = to_goal ? Maze_IsGoal(x, y) : (x == 0 && y == 0);
        dist[x][y] = target ? 0 : 0xFFFF;
        if (target) { qx[tail] = x; qy[tail++] = y; }
    }
    while (head < tail) {
        int x = qx[head], y = qy[head++];
        for (int d = 0; d < 4; d++) {
            int nx = x + DX[d], ny = y + DY[d], bit = 1 << d;
            if (!inside(nx, ny) || (walls[x][y] & bit) || dist[nx][ny] != 0xFFFF) continue;
            if (known_only && !(known[x][y] & bit)) continue;
            dist[nx][ny] = dist[x][y] + 1;
            qx[tail] = nx; qy[tail++] = ny;
        }
    }
}

/* lowest neighbour; ties prefer straight, then right, left, back */
Dir Maze_NextDir(uint8_t x, uint8_t y, Dir h, bool to_goal) {
    static const int8_t order[4] = { 0, 1, 3, 2 };
    flood(to_goal, false);
    Dir best = (Dir)((h + 2) & 3);
    uint16_t best_d = 0xFFFF;
    for (int i = 0; i < 4; i++) {
        int d = (h + order[i]) & 3, nx = x + DX[d], ny = y + DY[d];
        if (!inside(nx, ny) || (walls[x][y] & (1 << d))) continue;
        if (dist[nx][ny] < best_d) { best_d = dist[nx][ny]; best = (Dir)d; }
    }
    return best;
}

/* known shortest path from the start as merged straight segments (keeps going straight on ties) */
int Maze_PlanRun(Dir *dir, uint8_t *len, int max) {
    flood(true, true);
    if (dist[0][0] == 0xFFFF) return 0;
    int x = 0, y = 0, n = 0;
    while (!Maze_IsGoal(x, y)) {
        int first = n ? dir[n - 1] : NORTH, step = -1;
        for (int k = 0; k < 4 && step < 0; k++) {
            int d = (first + k) & 3, nx = x + DX[d], ny = y + DY[d], bit = 1 << d;
            if (inside(nx, ny) && !(walls[x][y] & bit) && (known[x][y] & bit) && dist[nx][ny] == dist[x][y] - 1) step = d;
        }
        if (n && dir[n - 1] == step) len[n - 1]++;
        else { if (n == max) break; dir[n] = (Dir)step; len[n++] = 1; }
        x += DX[step]; y += DY[step];
    }
    return n;
}`}
    ];
    const C_KEYWORDS = /^(?:void|int|char|float|double|long|short|unsigned|signed|bool|true|false|const|static|volatile|extern|struct|typedef|enum|union|if|else|for|while|do|return|break|continue|switch|case|default|sizeof|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t)$/;
    // Small C highlighter for the code viewer (comments, strings, preprocessor, numbers, calls, macros).
    function highlightC(src) {
        const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(^[ \t]*#\s*\w+)|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?f?\b)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)/gm;
        let out = '', last = 0, m;
        while ((m = re.exec(src))) {
            out += esc(src.slice(last, m.index)); last = re.lastIndex;
            const [t, com, str, pre, num, fn, word] = m;
            const cls = com ? 'c' : str ? 's' : pre ? 'p' : num ? 'n' : fn ? (C_KEYWORDS.test(fn) ? 'k' : 'f') : C_KEYWORDS.test(word) ? 'k' : /^[A-Z][A-Z0-9_]{2,}$/.test(word) ? 'm' : '';
            out += cls ? `<span class="t-${cls}">${esc(t)}</span>` : esc(t);
        }
        return out + esc(src.slice(last));
    }

    // ---- Profile ----
    function careerList(exp, now) {
        const m = v => { const r = String(v == null ? '' : v).match(/(\d{4})(?:\D+(\d{1,2}))?/); return r ? +r[1] * 12 + (+r[2] || 1) - 1 : null; };
        const nowM = now.getFullYear() * 12 + now.getMonth();
        return (exp || []).map(e => { const d = e.duration || {}, s = m(d.start), present = /present|now|одоо/i.test(String(d.end || '')); return {...e, s, present, months: s == null ? 0 : Math.max(1, (present ? nowM : (m(d.end) ?? s)) - s)}; })
            .filter(e => e.s != null).sort((a, b) => b.s - a.s);
    }
    const months = n => [Math.floor(n / 12) ? `${Math.floor(n / 12)} жил` : '', n % 12 ? `${n % 12} сар` : ''].filter(Boolean).join(' ') || '1 сар';
    // "2022–2024", "2025–одоо", "2025" — a clear period instead of a version number
    const yearSpan = e => { const a = String(e.duration?.start || '').slice(0, 4), b = e.present ? 'одоо' : String(e.duration?.end || '').slice(0, 4); return !b || b === a ? a : `${a}–${b}`; };
    const tags = list => (list || []).map(x => `<span>${esc(String(x).replace(/,\s*$/, ''))}</span>`).join('');
    function profileHtml(data) {
        const p = data.personalInfo || {}, name = p.nickname || String(p.name || 'Engineer').split(' ')[0], career = careerList(data.experience, new Date());
        const now = career.find(e => e.present), first = career[career.length - 1], years = first ? new Date().getFullYear() - Math.floor(first.s / 12) : 0;
        const secret = (text, href, label) => `<a class="rb-chip rb-secret" href="${esc(href)}">${label} <span>${esc(text)}</span></a>`;
        return `<div class="rb-id"><span class="rb-eyebrow">ROBOT ENGINEER · PROFILE</span><h2>${esc(name)}</h2><p class="rb-role">${esc(p.title)}</p><p class="rb-summary">${(data.summary?.lines || []).map(esc).join(' · ')}</p>`
            + `<div class="rb-chips">${(p.location || []).length ? `<span class="rb-chip">⌖ ${esc(p.location.join(', '))}</span>` : ''}${p.email ? secret(p.email, 'mailto:' + p.email, '✉') : ''}${p.phone ? secret(p.phone, 'tel:' + String(p.phone).replace(/\s+/g, ''), '☎') : ''}</div></div>`
            + `<div class="rb-stats"><div><b>${years ? years + '+' : '—'}</b><span>жил туршлага</span></div><div><b>${career.length}</b><span>ажлын байр</span></div><div><b>${(data.projects || []).length}</b><span>төсөл</span></div></div>`
            + `<div class="rb-now">${now ? `<span class="rb-eyebrow">● ОДОО</span><b>${esc(now.role)}</b><em>${esc(now.company)}</em>` : ''}<div class="rb-tags">${tags((data.programmingLanguages || []).slice(0, 6))}</div><a class="rb-more" href="#rb-exp">↓ Ажлын туршлага, төслүүд</a></div>`;
    }
    function sectionsHtml(data) {
        const career = careerList(window.ProjectArt ? window.ProjectArt.mergeExperience(data) : data.experience, new Date());
        return `<section class="rb-section rb-wide" id="rb-exp"><h3>Ажлын туршлага · build log</h3><ol class="rb-timeline">${career.map((e, i) => `<li class="${e.present ? 'rb-live' : ''}"><span class="rb-ver" title="${esc(e.duration?.start)} → ${e.present ? 'одоо' : esc(e.duration?.end)}">${esc(yearSpan(e))}</span><div><span class="rb-when">${esc(e.duration?.start)} → ${e.present ? 'одоо' : esc(e.duration?.end)} · ${months(e.months)}</span><b>${esc(e.role)}</b><em>${esc(e.company)}${e.type ? ' · ' + esc(e.type) : ''}</em>${(e.description || []).length ? `<ul>${e.description.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}${window.ProjectArt ? window.ProjectArt.html(window.ProjectArt.forCompany(data, e.company)) : ''}</div></li>`).join('')}</ol></section>`
            + `<section class="rb-section"><h3>Модулиуд · ур чадвар</h3>${Object.entries(data.workSkills || {}).map(([k, v]) => `<div class="rb-row"><b>${esc(k)}</b><div class="rb-tags">${tags(v)}</div></div>`).join('')}<div class="rb-row"><b>languages</b><div class="rb-tags">${tags(data.programmingLanguages)}</div></div><div class="rb-row"><b>tools</b><div class="rb-tags">${tags(data.tools)}</div></div></section>`
            + `<section class="rb-section"><h3>Төслүүд</h3><div class="rb-projects">${(data.projects || []).map(pr => `<a class="rb-project"${/^https?:\/\//i.test(pr.url || '') ? ` href="${esc(pr.url)}" target="_blank" rel="noopener"` : ''}><b>${esc(pr.name)}</b><p>${esc(pr.description)}</p><div class="rb-tags">${tags(pr.technologies)}</div></a>`).join('')}</div></section>`
            + `<section class="rb-section"><h3>Боловсрол · сертификат</h3><ul class="rb-list">${(data.education || []).map(e => `<li><b>${esc(e.field)}</b><em>${esc(e.level)} · ${esc(e.date)}</em><p>${esc(e.institution)}</p></li>`).join('')}${(data.certifications || []).map(c => `<li><b>${esc(c.name)}</b><em>${esc(c.issuer)} · ${esc(c.date)}</em></li>`).join('')}</ul></section>`
            + `<section class="rb-section"><h3>Хэл · зан чанар</h3><div class="rb-tags">${Object.entries(data.spokenLanguages || {}).map(([k, v]) => `<span>${esc(k)} · ${esc(v)}</span>`).join('')}${tags(data.profileTraits)}</div></section>`;
    }

    // ---- Renderer ----
    function render(data, root) {
        if (root._robotCleanup) root._robotCleanup();
        root.innerHTML = `<main class="rb-app" lang="mn"><section class="rb-stage">
          <div class="rb-sim">
            <header class="rb-top"><div><span class="rb-eyebrow">ROBOT LAB · SIMULATION</span><h1>Maze robot</h1></div>
              <nav class="rb-sims" aria-label="Симуляцууд"><button type="button" class="on" aria-current="true" data-sim="maze">Maze robot</button><button type="button" aria-current="false" data-sim="mecanum">Mecanum robot</button><button type="button" aria-current="false" data-sim="arm">Robot arm</button><button type="button" aria-current="false" data-sim="sumo">Mega Sumo</button></nav></header>
            <div class="rb-simpane" data-simpane="maze">
            <div class="rb-toolbar">
              <button type="button" data-act="maze">🎲 Шинэ maze</button>
              <label class="rb-dim" title="Maze-ийн хэмжээ: 5–20 нүд">Хэмжээ <input type="number" inputmode="numeric" min="5" max="20" step="1" value="10" data-dim="w" aria-label="Өргөн, нүдээр (5–20)"> × <input type="number" inputmode="numeric" min="5" max="20" step="1" value="10" data-dim="h" aria-label="Өндөр, нүдээр (5–20)"></label>
              <button type="button" data-act="search">① Судлах · замаа санах</button>
              <button type="button" data-act="path">② Богино зам</button>
              <button type="button" data-act="speed">③ Хурдан гүйлт</button>
              <button type="button" data-act="auto" class="rb-primary">▶ Эхлүүлэх · 3 оролдлого</button>
              <span class="rb-gap"></span>
              <button type="button" data-act="pause" aria-pressed="false">⏸ Түр зогсоох</button>
              <label class="rb-speed">Хурд <select data-speed><option value="1">1×</option><option value="2">2×</option><option value="4" selected>4×</option><option value="10">10×</option></select></label>
              <label class="rb-check"><input type="checkbox" data-opt="truth" checked> Бодит хана</label>
              <label class="rb-check"><input type="checkbox" data-opt="flood" checked> Flood</label>
            </div>
            <div class="rb-board">
              <div class="rb-hud">
                <div class="rb-timer"><span>ОРОЛДЛОГЫН ЦАГ</span><strong data-read="timer">0.00</strong><small data-read="total">нийт 0.00 с</small></div>
                <ol class="rb-attempts">${[1, 2, 3].map(n => `<li data-attempt="${n}"><b>${n}</b><span>—</span></li>`).join('')}</ol>
                <p class="rb-status" data-read="status">Maze үүсгэж байна…</p>
                <dl class="rb-watch"><div><dt>Байрлал</dt><dd data-read="pos">(0,0)</dd></div><div><dt>Чиглэл</dt><dd data-read="heading">N</dd></div><div><dt>Хурд</dt><dd data-read="speed">0.00 м/с</dd></div><div><dt>Санах ой</dt><dd data-read="known">0</dd></div><div class="rb-wide-watch"><dt>Робот зорилтыг</dt><dd data-read="goalmode">—</dd></div></dl>
                <p class="rb-legend"><span class="k">━</span> мэдэгдсэн хана <span class="t">━</span> бодит (робот мэдэхгүй)<br><span class="g">■</span> зорилт 2×2 · робот 5×5 см · нүд 9 см · seed <b data-read="seed">—</b><br><span class="v">┅</span> шалгаж буй дөт зам · <span class="g">▪</span> голын шон (хана хүрэхгүй)</p>
                <p class="rb-goal-tip">🎯 Зорилтыг чирж зөөнө <button type="button" data-act="goal-center">Төвд буцаах</button></p>
              </div>
              <div class="rb-canvas-wrap"><canvas class="rb-canvas" role="img" aria-label="10×10 maze, робот эхлэлийн буланд"></canvas></div>
            <div class="rb-backdrop" data-act="collapse" hidden></div>
            <aside class="rb-console" aria-label="Роботын ажиллагаа">
              <div class="rb-tabs" role="tablist"><button type="button" role="tab" data-tab="log" aria-selected="true">Лог</button><button type="button" role="tab" data-tab="code" aria-selected="false">Pseudo-code</button><button type="button" role="tab" data-tab="prompt" aria-selected="false">Prompt</button><button type="button" role="tab" data-tab="stm32" aria-selected="false">STM32 · C</button><button type="button" class="rb-expand" data-act="expand" aria-pressed="false" title="Консолыг томруулах">⤢</button></div>
              <div class="rb-pane" data-pane="log"><ol class="rb-log" aria-live="off"></ol></div>
              <div class="rb-pane" data-pane="code" hidden><p class="rb-code-title" data-read="block"></p><ol class="rb-code"></ol></div>
              <div class="rb-pane" data-pane="prompt" hidden><div class="rb-prompt"></div></div>
              <div class="rb-pane rb-ide-pane" data-pane="stm32" hidden>
                <div class="rb-ide-bar"><div class="rb-files" role="tablist" aria-label="Файлууд">${STM32.map((f, i) => `<button type="button" role="tab" data-file="${i}" aria-selected="${i === 0}">${esc(f.file)}</button>`).join('')}</div>
                  <div class="rb-ide-actions"><button type="button" data-act="copy" title="Энэ файлыг хуулах">⧉ Хуулах</button><button type="button" data-act="copy-all" title="Бүх файлыг нэг дор хуулах">⧉ Бүгд</button></div></div>
                <p class="rb-ide-about" data-read="about"></p>
                <div class="rb-ide-code"><pre class="rb-gutter" aria-hidden="true"></pre><pre class="rb-src"><code></code></pre></div>
                <p class="rb-ide-foot">STM32F411 · HAL (CubeMX) · TB6612FNG · MPU-6050 · 4× IR · <span data-read="copied"></span></p>
              </div>
            </aside>
            </div>
            </div>
            <div class="rb-simpane" data-simpane="mecanum" hidden></div>
            <div class="rb-simpane" data-simpane="arm" hidden></div>
            <div class="rb-simpane" data-simpane="sumo" hidden></div>
          </div>
          <aside class="rb-intro" aria-label="Профайл"><div class="rb-docks" aria-label="Симуляцийн 2D дэлгэцүүд"></div>${profileHtml(data)}</aside>
        </section>
        <div class="rb-sections">${sectionsHtml(data)}</div></main>`;

        const $ = s => root.querySelector(s), canvas = $('.rb-canvas'), ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D is unavailable');
        const reads = Object.fromEntries([...root.querySelectorAll('[data-read]')].map(e => [e.dataset.read, e]));
        const events = new AbortController(), on = (el, name, fn, opt = {}) => el.addEventListener(name, fn, {...opt, signal: events.signal});
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        let sim, queue, cursor, playhead, tasks, view, frame, last = 0, disposed = false, paused = false, speed = 4, size = 300, ratio = 1, busyShown = null;
        const opts = {truth: true, flood: true};
        const logEl = $('.rb-log'), promptEl = $('.rb-prompt'), codeEl = $('.rb-code');
        let codeBlock = '', goalDrag = null, goalPicked = false;
        const freshView = walls => ({walls, mem: snap(createMemory()), dist: null, sensed: null, pose: {x: .5, y: .5, a: 0}, trail: [], path: null, bfs: null, verify: null, action: null, status: ''});

        function newMaze(seed, goal, w = sim ? sim.maze.w : 10, h = sim ? sim.maze.h : 10) {
            if (goal && sim && (sim.maze.w !== w || sim.maze.h !== h)) goal = null;
            sim = createSim(seed, goal, w, h); queue = []; cursor = 0; playhead = 0; tasks = [];
            view = freshView(new Uint8Array(W * H).fill(15)); layout();
            logEl.textContent = ''; promptEl.textContent = '';
            reads.seed.textContent = seed;
            const carves = sim.maze.carves, step = reduced ? 0 : 1.6 / carves.length;
            queue.push({kind: 'gen-start', at: 0, dur: 0, code: {block: 'generate', lines: [1, 2, 3, 4]}, log: {text: `🎲 Шинэ maze ${W}×${H} · seed ${seed} · DFS + ${sim.maze.loops} loop`, tone: 'head'},
                prompt: [['SYSTEM', `Random maze үүсгэ: ${W}×${H}, seed ${seed}. Дүрэм: эхлэл буланд 3 тал хана, зорилт төвд 2×2 ганц орцтой.`]], from: {x: .5, y: .5, a: 0}, to: {x: .5, y: .5, a: 0}});
            carves.forEach((cv, i) => queue.push({kind: 'carve', carve: cv, at: i * step, dur: step, code: {block: 'generate', lines: i < 5 ? [3, 4] : i === carves.length - 1 - sim.maze.loops ? [9] : i > carves.length - 1 - sim.maze.loops ? [10] : [6, 7, 8]}, from: {x: .5, y: .5, a: 0}, to: {x: .5, y: .5, a: 0}}));
            sim.clock = carves.length * step;
            queue.push({kind: 'gen-done', at: sim.clock, dur: 0, code: {block: 'generate', lines: [10]}, log: {text: `Maze бэлэн: эхлэл ${cellName(START)}, зорилт ${cellName(Math.min(...sim.goal))} · ▶ дарж эхлүүлнэ · зорилтыг чирж зөөж болно`, tone: 'note'},
                prompt: [['RESULT', `Maze бэлэн. Робот эхлэлд N зүг харан зогсож байна. Цаг эхлүүлэх товчоор эхэлнэ.`]], from: {x: .5, y: .5, a: 0}, to: {x: .5, y: .5, a: 0}});
            playhead = 0; syncButtons(true);
        }
        // Moving the goal keeps the maze but starts a fresh trial: empty memory, attempts and timer.
        function setGoal(x, y) {
            const seed = sim.maze.seed;
            sim = createSim(seed, goalCells(x, y, sim.maze.w), sim.maze.w, sim.maze.h); queue = []; cursor = 0; playhead = 0; tasks = [];
            view = freshView(sim.maze.walls.slice()); view.status = `Зорилт ${cellName(idx(x, y))} — ▶ дарж эхлүүлнэ`;
            const ch = sim.maze.changes, door = sim.maze.door;
            appendLog({kind: 'goal-move', log: {text: `🎯 Зорилтыг ${cellName(idx(x, y))} руу зөөлөө · санах ой, оролдлого, цаг шинэчлэгдлээ`, tone: 'head'},
                prompt: [['SYSTEM', `Зорилт шинэ байрлалд. Робот байрлалыг нь мэдэхгүй — задгай 2×2-ыг мэдрэгчээрээ хайж олно.`]]});
            if (ch) appendLog({kind: 'goal-move', log: {text: `🧱 Ханыг дүрэмд нийцүүлэв: зорилтын дотор ${ch.inner} хана авч задгай 2×2 болгов (голын шонд хана хүрэхгүй), хүрээнд ${ch.rim} хана солив → ганц орц ${cellName(door[0])} ${DIR[door[1]]}; өөр задгай 2×2-д ${ch.squares} хана random нэмэв; тасарсан хэсгийг ${ch.links} хана нээж холбов`, tone: 'note'},
                prompt: [['RESULT', `Дүрэм: зорилтоос бусад бүх шонд дор хаяж нэг хана хүрнэ — өөр задгай 2×2 үлдээгүй, бүх нүд хүрэх боломжтой.`]]});
            syncButtons(true);
        }
        const goalXY = () => ({x: Math.min(...sim.goal.map(cx)), y: Math.min(...sim.goal.map(cy))});
        const shownGoal = () => goalDrag ? goalCells(goalDrag.x, goalDrag.y) : sim.goal;
        function appendLog(a) {
            if (a.log) {
                const li = document.createElement('li'); li.className = 'rb-' + (a.log.tone || 'note');
                const t = document.createElement('time'); t.textContent = a.attempt ? `A${a.attempt.n} ${fmt(Math.max(0, a.at - a.attempt.start))}` : a.kind === 'path' ? 'PLAN' : 'MAZE';
                li.append(t, document.createTextNode(a.log.text)); logEl.append(li);
                while (logEl.childElementCount > 400) logEl.firstElementChild.remove();
                logEl.parentElement.scrollTop = logEl.parentElement.scrollHeight;
            }
            if (a.prompt) {
                for (const [role, text] of a.prompt) {
                    const p = document.createElement('p'), b = document.createElement('b');
                    p.className = 'rb-role-' + role.toLowerCase(); b.textContent = role; p.append(b, document.createTextNode(' ' + text)); promptEl.append(p);
                }
                while (promptEl.childElementCount > 500) promptEl.firstElementChild.remove();
                promptEl.parentElement.scrollTop = promptEl.parentElement.scrollHeight;
            }
            if (a.code) {
                if (a.code.block !== codeBlock) {
                    codeBlock = a.code.block; codeEl.textContent = '';
                    CODE[codeBlock].forEach((line, i) => { const li = document.createElement('li'); li.textContent = line; li.dataset.line = i + 1; codeEl.append(li); });
                    reads.block.textContent = {generate: 'Random maze үүсгэх', findgoal: 'Зорилтыг мэдрэгчээр таних', explore: 'Замаа санах · flood fill судалгаа', verify: 'Дөт зам шалгах · хайлт үргэлжлүүлэх', shortest: 'Богино зам · Dijkstra (эргэлт тооцсон)', speed: 'Хурдан гүйлт'}[codeBlock];
                }
                for (const li of codeEl.children) li.classList.toggle('on', a.code.lines.includes(+li.dataset.line));
            }
        }
        function apply(a) {
            if (a.kind === 'gen-start') view.walls.fill(15);
            if (a.kind === 'carve') { const [c, d] = a.carve, n = nb(c, d); view.walls[c] &= ~BIT[d]; view.walls[n] &= ~BIT[(d + 2) % 4]; }
            if (a.kind === 'gen-done') view.walls = sim.maze.walls.slice();
            if (a.snap) view.mem = a.snap;
            if (a.dist) view.dist = a.dist;
            view.sensed = a.kind === 'sense' ? a.sensed : null;
            if (a.kind === 'attempt') { view.trail = [{x: .5, y: .5}]; view.status = a.log.text.replace(/─/g, '').trim(); }
            if (a.kind === 'move') view.trail.push(a.to);
            if (a.kind === 'path') { view.path = a.path.fast; view.bfs = a.path.bfs; }
            if (a.kind === 'verify') view.verify = a.verify;
            if (a.kind === 'attempt') view.verify = null;
            if (a.kind === 'goal') view.status = '🎯 ' + a.log.text.replace('🎯 ', '');
            appendLog(a);
        }
        const fmt = t => t >= 60 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}` : t.toFixed(2);
        function pose() {
            const a = view.action;
            if (!a) return view.pose;
            const k = a.dur ? clamp((playhead - a.at) / a.dur, 0, 1) : 1;
            const e = a.ease === 'speed' ? k * k * (3 - 2 * k) : k;
            return {x: a.from.x + (a.to.x - a.from.x) * e, y: a.from.y + (a.to.y - a.from.y) * e, a: a.from.a + (a.to.a - a.from.a) * e};
        }
        // The maze-drawing animation never blocks the controls: starting skips straight to the finished maze.
        const busy = () => tasks.length > 0 || (cursor < queue.length && queue[queue.length - 1].kind !== 'gen-done');
        function syncButtons(force) {
            const b = busy();
            if (!force && b === busyShown) return;
            busyShown = b;
            const n = sim.attempts.length, found = sim.mem.goalFound;
            const set = (act, ok) => { const el = $(`[data-act="${act}"]`); el.disabled = !ok; };
            set('search', !b && n < 3); set('path', !b && found); set('speed', !b && found && n < 3); set('auto', !b && n < 3);
            const best = sim.attempts.filter(x => x.goalAt != null).map(x => x.goalAt - x.start);
            if (!b) view.status = n >= 3 && best.length ? `3 оролдлого дууслаа · хамгийн сайн ${fmt(Math.min(...best))} с` : view.status || 'Бэлэн';
        }
        function schedule(fn) {
            if (busy()) return;
            playhead = sim.clock;
            tasks.push(fn); paused = false; syncPause(); syncButtons(true);
        }
        function autoTask() { const list = planAuto(sim); if (sim.attempts.length < 3 && list.length) tasks.push(autoTask); return list; }
        function syncPause() { const b = $('[data-act="pause"]'); b.textContent = paused ? '▶ Үргэлжлүүлэх' : '⏸ Түр зогсоох'; b.setAttribute('aria-pressed', String(paused)); }
        on(root, 'click', e => {
            const act = e.target.closest('[data-act]')?.dataset.act, tab = e.target.closest('[data-tab]')?.dataset.tab;
            if (act === 'maze') newMaze(1 + Math.floor(Math.random() * 99999), sim.goal);
            if (act === 'goal-center' && !busy()) { goalPicked = false; setGoal(4, 4); }
            if (act === 'search') schedule(() => planSearchAttempt(sim));
            if (act === 'path') schedule(() => planShortest(sim));
            if (act === 'speed') schedule(() => planSpeedAttempt(sim));
            if (act === 'auto') schedule(autoTask);
            if (act === 'pause') { paused = !paused; syncPause(); }
            if (act === 'copy') copyText(STM32[fileIdx].code, `${STM32[fileIdx].file} хуулагдлаа ✓`);
            if (act === 'copy-all') copyText(STM32.map(f => `/* ===== ${f.file} ===== */\n${f.code}\n`).join('\n'), `${STM32.length} файл хуулагдлаа ✓`);
            if (act === 'expand') setWide(!$('.rb-console').classList.contains('rb-ide-wide'));
            if (act === 'collapse') setWide(false);
            const file = e.target.closest('[data-file]')?.dataset.file;
            if (file != null) showFile(+file);
            if (tab) for (const t of root.querySelectorAll('[data-tab]')) { const sel = t.dataset.tab === tab; t.setAttribute('aria-selected', String(sel)); $(`[data-pane="${t.dataset.tab}"]`).hidden = !sel; }
        });
        on($('[data-speed]'), 'change', e => { speed = +e.target.value || 1; });
        // STM32 code viewer: file tabs, line numbers, syntax colours, copy to clipboard.
        let fileIdx = 0;
        function showFile(i) {
            fileIdx = i; const f = STM32[i];
            for (const b of root.querySelectorAll('[data-file]')) b.setAttribute('aria-selected', String(+b.dataset.file === i));
            $('.rb-src code').innerHTML = highlightC(f.code);
            $('.rb-gutter').textContent = f.code.split('\n').map((_, n) => n + 1).join('\n');
            reads.about.textContent = f.about; reads.copied.textContent = `${f.code.split('\n').length} мөр`;
            $('.rb-ide-code').scrollTop = 0;
        }
        async function clipboardWrite(text) {
            try { await navigator.clipboard.writeText(text); }
            catch (_) {
                const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
                document.body.append(t); t.select(); try { document.execCommand('copy'); } catch (__) { /* clipboard blocked */ } t.remove();
            }
        }
        async function copyText(text, done) { await clipboardWrite(text); reads.copied.textContent = done; }
        // Simulation tabs: the maze runs here; the Mecanum base lives in mecanum.js, fetched the first time it is opened.
        // Extra simulations live in their own files, fetched from this folder the first time their tab is opened.
        const SIMS = {mecanum: {file: 'mecanum.js', global: 'RobotLabMecanum', title: 'Mecanum robot', label: 'Mecanum'}, arm: {file: 'arm.js', global: 'RobotLabArm', title: 'Robot arm', label: 'Robot arm'}, sumo: {file: 'sumo.js', global: 'RobotLabSumo', title: 'Mega Sumo robot', label: 'Mega Sumo'}};
        const simInst = {}, simLoad = {};
        let activeSim = 'maze';
        function ensureSim(name) {
            const def = SIMS[name];
            if (simInst[name]) return Promise.resolve(simInst[name]);
            if (simLoad[name]) return simLoad[name];
            const pane = $(`[data-simpane="${name}"]`);
            const go = () => { if (disposed) return null; const inst = window[def.global].mount(pane, {highlightC, esc, copyText: clipboardWrite, name: (data.personalInfo || {}).nickname || '', dock: dockFor(name)}); simInst[name] = inst; inst.show(activeSim === name); showDock(); return inst; };
            if (window[def.global]) return Promise.resolve(go());
            pane.innerHTML = `<p class="rb-loading">${def.label} симуляц ачаалж байна…</p>`;
            simLoad[name] = new Promise(resolve => {
                const sc = document.createElement('script');
                sc.src = SCRIPT_SRC ? SCRIPT_SRC.replace(/robot\.js(\?|$)/, def.file + '$1') : 'templates/robot/' + def.file;
                sc.onload = () => resolve(go());
                sc.onerror = () => { pane.innerHTML = `<p class="rb-loading">${def.label} симуляцыг ачаалж чадсангүй.</p>`; simLoad[name] = null; resolve(null); };
                document.body.append(sc);
            });
            return simLoad[name];
        }
        // The simulations' 2D view sits in the profile column, above the profile, and can be minimised.
        // Every panel (2D plan / sheet, wheel close-up) has its own header and can be collapsed; the state is remembered.
        const docks = $('.rb-docks');
        let dockMin = {};
        try { dockMin = JSON.parse(localStorage.getItem('rbDockMin2') || '{}') || {}; } catch (_) { dockMin = {}; }
        function dockFor(name) {
            return {
                attach(el, title, id = '2d') {
                    const key = `${name}:${id}`, panel = document.createElement('section');
                    panel.className = 'rb-dock'; panel.dataset.dockSim = name; panel.dataset.dockKey = key;
                    panel.innerHTML = `<header class="rb-dock-head"><span class="rb-dock-title">${esc(title || '2D')}</span><button type="button" class="rb-dock-min" data-dock-act="min" aria-pressed="false">–</button></header><div class="rb-dock-body"></div>`;
                    panel.querySelector('.rb-dock-body').append(el); docks.append(panel); showDock(); return panel;
                },
                minimized: id => !!dockMin[`${name}:${id}`]
            };
        }
        function showDock() {
            for (const p of docks.querySelectorAll('.rb-dock')) {
                p.hidden = p.dataset.dockSim !== activeSim;
                const min = !!dockMin[p.dataset.dockKey], b = p.querySelector('.rb-dock-min');
                p.classList.toggle('is-min', min);
                b.textContent = min ? '▢' : '–'; b.title = min ? 'Дэлгэх' : 'Хумих'; b.setAttribute('aria-pressed', String(min));
                b.setAttribute('aria-label', `${p.querySelector('.rb-dock-title').textContent} — ${min ? 'дэлгэх' : 'хумих'}`);
            }
        }
        on(docks, 'click', e => {
            const p = e.target.closest('.rb-dock');
            if (!p || !(e.target.closest('[data-dock-act="min"]') || (p.classList.contains('is-min') && e.target.closest('.rb-dock-head')))) return;
            dockMin[p.dataset.dockKey] = !dockMin[p.dataset.dockKey]; showDock();
            try { localStorage.setItem('rbDockMin2', JSON.stringify(dockMin)); } catch (_) { /* private mode */ }
        });
        function switchSim(name) {
            activeSim = name;
            for (const b of root.querySelectorAll('[data-sim]')) { const on2 = b.dataset.sim === name; b.classList.toggle('on', on2); b.setAttribute('aria-current', String(on2)); }
            for (const p of root.querySelectorAll('[data-simpane]')) p.hidden = p.dataset.simpane !== name;
            $('.rb-top h1').textContent = SIMS[name] ? SIMS[name].title : 'Maze robot';
            for (const [k, inst] of Object.entries(simInst)) inst.show(k === name);
            showDock();
            if (SIMS[name]) ensureSim(name);
            try { history.replaceState(null, '', location.pathname + location.search + (SIMS[name] ? '#' + name : '')); } catch (_) { /* file:// or sandbox */ }
        }
        on(root, 'click', e => { const simBtn = e.target.closest('[data-sim]'); if (simBtn && !simBtn.disabled) switchSim(simBtn.dataset.sim); });
        showFile(0);
        // Enlarged console: the toggle sits in the tab bar, so every tab (log, pseudo-code, prompt, STM32) can shrink it again.
        function setWide(wide) {
            const b = $('.rb-expand');
            $('.rb-console').classList.toggle('rb-ide-wide', wide); $('.rb-backdrop').hidden = !wide;
            b.textContent = wide ? '✕ Жижигрүүлэх' : '⤢'; b.title = wide ? 'Үндсэн дэлгэц рүү буцах (Esc)' : 'Консолыг томруулах'; b.setAttribute('aria-pressed', String(wide));
        }
        on(window, 'keydown', e => { if (e.key === 'Escape' && $('.rb-console').classList.contains('rb-ide-wide')) setWide(false); });
        // Width / height: any whole number 5…20; a new maze is generated as soon as a valid size is entered.
        for (const input of root.querySelectorAll('[data-dim]')) on(input, 'change', () => {
            const read = el => clamp(Math.round(+el.value) || 10, MIN_SIZE, MAX_SIZE), wEl = $('[data-dim="w"]'), hEl = $('[data-dim="h"]');
            const w = read(wEl), h = read(hEl); wEl.value = w; hEl.value = h;
            goalPicked = false; goalDrag = null;
            if (w !== sim.maze.w || h !== sim.maze.h) newMaze(1 + Math.floor(Math.random() * 99999), null, w, h);
        });
        for (const box of root.querySelectorAll('[data-opt]')) on(box, 'change', e => { opts[e.target.dataset.opt] = e.target.checked; });
        on(document, 'visibilitychange', () => { last = 0; });
        // Goal placement: drag the 2×2 block, or tap it and then tap the destination cell.
        function cellAt(e) {
            use(sim);
            const r = canvas.getBoundingClientRect(), {m, cs} = geom;
            return {x: Math.floor((e.clientX - r.left - m) / cs), y: H - 1 - Math.floor((e.clientY - r.top - m) / cs)};
        }
        const inGoal = p => { const g = goalXY(); return p.x >= g.x && p.x <= g.x + 1 && p.y >= g.y && p.y <= g.y + 1; };
        const placeable = (x, y) => ({x: clamp(x, 0, W - 2), y: clamp(y, 0, H - 2)});
        const legal = g => goalAllowed(g.x, g.y);
        on(canvas, 'pointerdown', e => {
            if (busy()) return;
            const p = cellAt(e);
            if (inGoal(p)) { const g = goalXY(); goalDrag = {dx: p.x - g.x, dy: p.y - g.y, x: g.x, y: g.y, moved: false}; canvas.setPointerCapture?.(e.pointerId); return; }
            if (goalPicked && p.x >= 0 && p.y >= 0 && p.x < W && p.y < H) { const g = placeable(p.x, p.y); goalPicked = false; if (legal(g)) setGoal(g.x, g.y); }
        });
        on(canvas, 'pointermove', e => {
            const p = cellAt(e);
            if (goalDrag) { const g = placeable(p.x - goalDrag.dx, p.y - goalDrag.dy); if (legal(g) && (g.x !== goalDrag.x || g.y !== goalDrag.y)) { goalDrag.x = g.x; goalDrag.y = g.y; goalDrag.moved = true; } }
            canvas.style.cursor = goalDrag ? 'grabbing' : !busy() && (inGoal(p) || goalPicked) ? (goalPicked ? 'copy' : 'grab') : 'default';
        });
        on(canvas, 'pointerup', () => {
            if (!goalDrag) return;
            const d = goalDrag; goalDrag = null; const g = goalXY();
            if (d.moved && (d.x !== g.x || d.y !== g.y)) { goalPicked = false; setGoal(d.x, d.y); } else goalPicked = !goalPicked;
        });
        on(canvas, 'pointercancel', () => { if (goalDrag) { goalDrag = null; goalPicked = true; } });
        on(window, 'keydown', e => { if (e.key === 'Escape') goalPicked = false; });

        // Canvas keeps the maze's aspect ratio: square cells, as large as the board allows.
        let avail = {w: 300, h: 300}, geom = {m: 22, cs: 25, cw: 300, ch: 300};
        function layout() {
            if (!sim) return;
            use(sim);
            const m = 22, cs = Math.max(8, Math.min((avail.w - 2 * m) / W, (avail.h - 2 * m) / H));
            geom = {m, cs, cw: Math.round(W * cs + 2 * m), ch: Math.round(H * cs + 2 * m)};
            ratio = Math.min(window.devicePixelRatio || 1, 2);
            canvas.style.width = geom.cw + 'px'; canvas.style.height = geom.ch + 'px';
            canvas.width = Math.round(geom.cw * ratio); canvas.height = Math.round(geom.ch * ratio);
        }
        function resize() {
            const wrap = canvas.parentElement;
            avail = {w: Math.max(200, wrap.clientWidth), h: Math.max(200, wrap.clientHeight || wrap.clientWidth)};
            layout();
        }
        const observer = new ResizeObserver(resize); observer.observe(canvas.parentElement); resize();

        function draw() {
            use(sim);
            const {m, cs} = geom, X = x => m + x * cs, Y = y => m + (H - y) * cs;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.fillStyle = '#0a1220'; ctx.fillRect(0, 0, geom.cw, geom.ch);
            const mem = view.mem, goal = shownGoal(), gx = Math.min(...goal.map(cx)), gy = Math.min(...goal.map(cy));
            for (let c = 0; c < W * H; c++) {
                const x = X(cx(c)), y = Y(cy(c) + 1);
                if (goal.includes(c)) { ctx.fillStyle = 'rgba(125,211,252,.16)'; ctx.fillRect(x, y, cs, cs); }
                else if (mem.visited[c]) { ctx.fillStyle = 'rgba(56,189,248,.10)'; ctx.fillRect(x, y, cs, cs); }
                if (c === START) { ctx.fillStyle = 'rgba(52,211,153,.18)'; ctx.fillRect(x, y, cs, cs); }
            }
            ctx.font = `600 ${Math.max(9, cs * .26)}px ui-monospace,monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            {   // the goal's centre post: the only post no wall touches
                const px = X(gx + 1), py = Y(gy + 1);
                ctx.save(); ctx.fillStyle = '#38bdf8'; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 8; ctx.fillRect(px - 3.5, py - 3.5, 7, 7); ctx.restore();
            }
            if (goalDrag || goalPicked) {
                ctx.save(); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -performance.now() / 40;
                ctx.strokeRect(X(gx) + 2, Y(gy + 2) + 2, cs * 2 - 4, cs * 2 - 4); ctx.restore();
            }
            ctx.fillStyle = '#38bdf8'; ctx.fillText('GOAL', X(gx + 1), Y(gy + 1) - cs * .42);
            ctx.fillStyle = '#34d399'; ctx.fillText('S', X(.5), Y(.5) + cs * .3);
            if (opts.flood && view.dist) {
                ctx.font = `${Math.max(8, cs * .22)}px ui-monospace,monospace`;
                for (let c = 0; c < W * H; c++) if (!goal.includes(c) && view.dist[c] >= 0 && c !== START) { ctx.fillStyle = mem.visited[c] ? '#7dd3fc' : '#475569'; ctx.fillText(view.dist[c], X(cx(c) + .5), Y(cy(c) + .5)); }
            }
            const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
            ctx.lineCap = 'round';
            for (let c = 0; c < W * H; c++) {
                const x = cx(c), y = cy(c);
                for (const d of [0, 1, 2, 3]) {
                    if ((d === 2 && y > 0) || (d === 3 && x > 0)) continue;
                    const truth = view.walls[c] & BIT[d], known = (mem.known[c] & BIT[d]) && (mem.walls[c] & BIT[d]), seenOpen = (mem.known[c] & BIT[d]) && !(mem.walls[c] & BIT[d]);
                    if (!truth && !known) continue;
                    if (known) { ctx.strokeStyle = '#f1f5f9'; ctx.lineWidth = Math.max(2.5, cs * .07); }
                    else if (opts.truth || seenOpen) { ctx.strokeStyle = '#2b3b52'; ctx.lineWidth = Math.max(2, cs * .05); }
                    else continue;
                    if (d === 0) line(X(x), Y(y + 1), X(x + 1), Y(y + 1));
                    if (d === 1) line(X(x + 1), Y(y), X(x + 1), Y(y + 1));
                    if (d === 2) line(X(x), Y(y), X(x + 1), Y(y));
                    if (d === 3) line(X(x), Y(y), X(x), Y(y + 1));
                }
            }
            ctx.fillStyle = '#94a3b8';
            for (let i = 0; i <= W; i++) for (let j = 0; j <= H; j++) ctx.fillRect(X(i) - 2, Y(j) - 2, 4, 4);
            const poly = (cells, color, width, dash) => {
                if (!cells) return; ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.lineJoin = 'round';
                ctx.beginPath(); cells.forEach((p, i) => { const px = X(p.x), py = Y(p.y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.stroke(); ctx.restore();
            };
            poly(view.trail, 'rgba(56,189,248,.55)', Math.max(2, cs * .06));
            if (view.verify) {
                poly(view.verify.opt.cells.map(at), 'rgba(125,211,252,.75)', Math.max(2, cs * .05), [3, 5]);
                const t = at(view.verify.target);
                ctx.save(); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(t.x), Y(t.y), cs * .32, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
            }
            if (view.bfs && view.path && view.bfs.cells.join() !== view.path.cells.join()) poly(view.bfs.cells.map(at), 'rgba(192,132,252,.8)', Math.max(2, cs * .05), [6, 6]);
            if (view.path) { ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 10; poly(view.path.cells.map(at), 'rgba(74,222,128,.9)', Math.max(3, cs * .09)); ctx.shadowBlur = 0; }
            const p = pose(), rs = cs * ROBOT_M / CELL_M;
            ctx.save(); ctx.translate(X(p.x), Y(p.y)); ctx.rotate(p.a);
            if (view.sensed) {
                for (const rel of [0, 1, 3]) {
                    const wall = view.sensed.s[rel], ang = rel === 0 ? 0 : rel === 1 ? Math.PI / 2 : -Math.PI / 2, len = wall ? cs * .48 : cs * .9;
                    ctx.strokeStyle = wall ? 'rgba(248,113,113,.9)' : 'rgba(125,211,252,.55)'; ctx.lineWidth = 1.5;
                    line(0, 0, Math.sin(ang) * len, -Math.cos(ang) * len);
                }
            }
            ctx.fillStyle = '#1e293b'; ctx.fillRect(-rs / 2 - rs * .12, -rs * .28, rs * .14, rs * .56); ctx.fillRect(rs / 2 - rs * .02, -rs * .28, rs * .14, rs * .56);
            ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-rs / 2, -rs / 2, rs, rs, rs * .18) : ctx.rect(-rs / 2, -rs / 2, rs, rs); ctx.fill();
            ctx.fillStyle = '#0f172a'; ctx.fillRect(-rs * .3, -rs * .12, rs * .6, rs * .34);
            ctx.fillStyle = '#f87171'; for (const sx of [-.32, 0, .32]) { ctx.beginPath(); ctx.arc(sx * rs, -rs * .4, rs * .07, 0, Math.PI * 2); ctx.fill(); }
            ctx.restore();
        }
        function hud() {
            const a = sim.attempts, curr = a.length ? a[a.length - 1] : null, first = a[0];
            const shown = curr ? (curr.goalAt != null && playhead >= curr.goalAt ? curr.goalAt - curr.start : Math.max(0, playhead - curr.start)) : 0;
            reads.timer.textContent = fmt(curr && playhead >= curr.start ? shown : 0);
            reads.total.textContent = `нийт ${fmt(first && playhead >= first.start ? playhead - first.start : 0)} с`;
            for (const li of root.querySelectorAll('[data-attempt]')) {
                const at = a[+li.dataset.attempt - 1], span = li.querySelector('span');
                const started = at && playhead >= at.start, done = at && at.goalAt != null && playhead >= at.goalAt;
                span.textContent = !started ? '—' : done ? `${fmt(at.goalAt - at.start)} с · ${at.kind === 'search' ? 'судалгаа' : at.kind === 'speed-fast' ? 'FAST' : 'SAFE'}` : 'явж байна…';
                li.classList.toggle('on', !!started && !done); li.classList.toggle('done', !!done);
            }
            const p = pose(), c = idx(clamp(Math.floor(p.x), 0, W - 1), clamp(Math.floor(p.y), 0, H - 1));
            reads.pos.textContent = cellName(c);
            reads.heading.textContent = DIR[((Math.round(p.a / (Math.PI / 2)) % 4) + 4) % 4];
            reads.speed.textContent = `${(view.action?.kind === 'move' && playhead < view.action.at + view.action.dur ? view.action.speed : 0).toFixed(2)} м/с`;
            reads.known.textContent = `${view.mem.visited.reduce((s, v) => s + v, 0)}/${W * H}`;
            reads.goalmode.textContent = sim.mem.goalFound && view.mem && sim.attempts.some(a => a.goalAt != null && playhead >= a.goalAt) ? 'таньсан ✓ (мэдрэгчээр)' : sim.goalMode === 'rule' ? 'дүрмээр төвд · ирээд таньна' : 'байрлалыг мэдэхгүй · хайна';
            reads.status.textContent = paused ? 'Түр зогссон' : view.status;
        }
        function tick(now) {
            if (disposed) return;
            if (activeSim !== 'maze') { last = 0; frame = requestAnimationFrame(tick); return; }   // maze pauses while another simulation is open
            const dt = last ? Math.min((now - last) / 1000, .1) : 0; last = now;
            if (!paused && !document.hidden) playhead += dt * speed;
            for (;;) {
                while (cursor < queue.length && queue[cursor].at <= playhead) { view.action = queue[cursor]; apply(queue[cursor++]); }
                if (cursor < queue.length || !tasks.length) break;
                const list = tasks.shift()(); queue.push(...list);
            }
            if (cursor >= queue.length && !tasks.length) playhead = Math.min(playhead, sim.clock);
            if (view.action && playhead >= view.action.at + view.action.dur) view.pose = view.action.to;
            syncButtons(false);
            draw(); hud();
            frame = requestAnimationFrame(tick);
        }
        newMaze(1 + Math.floor(Math.random() * 99999));
        frame = requestAnimationFrame(tick);
        root._robotCleanup = () => { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); events.abort(); for (const inst of Object.values(simInst)) inst.destroy(); };
        if (typeof location !== 'undefined') { const h = (location.hash || '').slice(1); if (SIMS[h]) switchSim(h); }
        on(window, 'pagehide', e => { if (!e.persisted) root._robotCleanup(); });
        root._robotDebug = {get mecanum() { return simInst.mecanum; }, get arm() { return simInst.arm; }, get sumo() { return simInst.sumo; }, get sim() { return sim; }, get playhead() { return playhead; }, fastForward(t) { playhead += t; }};
    }

    window.ProfileTemplates = window.ProfileTemplates || {};
    window.ProfileTemplates.robot = {render, generateMaze, createMemory, createSim, flood, fastestPath, bfsPath, segTime, turnTime, planSearchAttempt, planShortest, planSpeedAttempt, planAuto,
        planVerify, planFindGoal, placeGoal, goalAllowed, squareOpen, goalCells, centerGoal, highlightC, STM32, profileHtml, sectionsHtml, careerList, MIN_SIZE, MAX_SIZE, START, GOAL, BIT, SAFE, FAST, CELL_M, ROBOT_M};
}());
