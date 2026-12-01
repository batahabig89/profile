// Run with: node --test tests/xp.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sandbox = {window: {}};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../templates/xp/xp.js'), 'utf8'), sandbox);
const X = sandbox.window.ProfileTemplates.xp;
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../profile-data.json'), 'utf8'));

test('mine finder: the first click is always safe and opens an area; numbers count neighbouring mines; win and loss', () => {
    for (let seed = 1; seed <= 30; seed++) {
        const g = X.minesNew(9, 9, 10, seed);
        X.minesOpen(g, 40);
        assert.equal(g.state === 'play' || g.state === 'won', true, 'first click never loses');
        assert.equal(g.cells.filter(c => c.mine).length, 10);
        assert.equal(g.cells[40].adj, 0, 'first click opens a blank area');
        assert(g.opened > 1, 'flood fill');
        g.cells.forEach((c, i) => {
            const x = i % 9, y = (i / 9) | 0;
            let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if ((dx || dy) && xx >= 0 && yy >= 0 && xx < 9 && yy < 9 && g.cells[yy * 9 + xx].mine) n++; }
            assert.equal(c.adj, n);
        });
    }
    const g = X.minesNew(9, 9, 10, 7);
    X.minesOpen(g, 0);
    g.cells.forEach((c, i) => { if (!c.mine) X.minesOpen(g, i); });
    assert.equal(g.state, 'won'); assert.equal(X.minesLeft(g), 0, 'all mines flagged on a win');
    const l = X.minesNew(9, 9, 10, 7);
    X.minesOpen(l, 0);
    const mine = l.cells.findIndex(c => c.mine);
    X.minesFlag(l, mine); X.minesOpen(l, mine);
    assert.equal(l.state, 'play', 'a flagged cell does not open');
    X.minesFlag(l, mine); X.minesOpen(l, mine);
    assert.equal(l.state, 'lost'); assert(l.cells[mine].boom);
});

test('pocket calculator: chained operations, percent, root, memory, divide by zero', () => {
    const run = keys => { const c = X.calcNew(); for (const k of keys) X.calcPress(c, k); return c; };
    assert.equal(run(['1', '2', '+', '3', '0', '=']).disp, '42');
    assert.equal(run(['2', '+', '3', '×', '4', '=']).disp, '20', 'immediate execution like a pocket calculator');
    assert.equal(run(['1', '0', '÷', '4', '=']).disp, '2.5');
    assert.equal(run(['0', '.', '1', '+', '0', '.', '2', '=']).disp, '0.3', 'no floating point noise');
    assert.equal(run(['2', '0', '0', '+', '1', '0', '%']).disp, '20');
    assert.equal(run(['8', '1', '√']).disp, '9');
    assert.equal(run(['5', '±']).disp, '-5');
    assert.equal(run(['1', '÷', '0', '=']).disp, 'E');
    assert.equal(run(['1', '÷', '0', '=', 'AC']).disp, '0');
    const m = run(['7', 'M+', '3', 'M+', 'AC', 'MR']);
    assert.equal(m.disp, '10'); assert.equal(m.mem, 10);
    assert.equal(run(['9', '9', '9', '9', '9', '9', '9', '9', '9', '9', '9']).disp.length, 10, 'ten digits max');
    assert.equal(run(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '×', '1', '0', '0', '=']).disp, '1.2346e11', 'overflow shown as an exponent');
});

test('snake on the LED board: moves, cannot reverse, grows on food, passes through the edges, dies only on itself', () => {
    const s = X.snakeNew(12, 8, 3);
    assert.equal(s.body.length, 3);
    X.snakeTurn(s, 'left');
    X.snakeStep(s);
    assert.deepEqual({...s.body[0]}, {x: 6, y: 4}, 'reversing into itself is ignored');
    s.food = {x: 7, y: 4};
    X.snakeStep(s);
    assert.equal(s.score, 1); assert.equal(s.body.length, 4); assert(s.food && !s.body.some(p => p.x === s.food.x && p.y === s.food.y));
    for (let i = 0; i < 5; i++) { s.food = {x: 0, y: 0}; X.snakeStep(s); }
    assert.equal(s.alive, true, 'no wall at the right edge');
    assert.deepEqual({...s.body[0]}, {x: 0, y: 4}, 'comes back in on the left side');
    X.snakeTurn(s, 'up'); for (let i = 0; i < 5; i++) X.snakeStep(s);
    assert.deepEqual({...s.body[0]}, {x: 0, y: 7}, 'through the top edge to the bottom row');
    assert.equal(s.alive, true);
    const t = X.snakeNew(12, 8, 5);
    for (let i = 0; i < 3; i++) { t.food = {x: t.body[0].x + 1, y: t.body[0].y}; X.snakeStep(t); }
    X.snakeTurn(t, 'down'); X.snakeStep(t); X.snakeTurn(t, 'left'); X.snakeStep(t); X.snakeTurn(t, 'up'); X.snakeStep(t);
    assert.equal(t.alive, false, 'runs into its own body');
});

test('start-screen story and desktop apps', () => {
    const crawl = X.crawlText(data);
    assert.equal(crawl[0].h, `${data.personalInfo.nickname.toUpperCase()} · ИНЖЕНЕРИЙН ЗАМ`);
    const text = crawl.map(x => x.p || '').join(' ');
    assert(text.includes(`Намайг ${data.personalInfo.nickname} гэдэг`));
    for (const e of data.experience) assert(text.includes(e.company), e.company);
    assert(!text.includes(data.personalInfo.email) && !text.includes(data.personalInfo.phone), 'no contact details in the crawl');
    assert(!text.includes(data.personalInfo.name), 'nickname only');
    assert(/[ᠠ-ᡂ]/.test(X.MONG_WORDS.join('')), 'Mongolian script for the rain');
    for (const id of ['profile', 'exp', 'projects', 'skills', 'mines', 'calc', 'snake', 'holo', 'matrix']) assert(X.APPS[id], id);
    const career = X.careerOf(data);
    assert(career.every((e, i) => !i || career[i - 1].s >= e.s), 'newest first');
});
