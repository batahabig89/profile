/* XP-style desktop template: windows, taskbar, a mine finder, a pocket calculator, a snake game on an LED board,
   a rotating hologram with the profile, and a start screen with Mongolian-script rain and a Cyrillic story crawl.
   All artwork is drawn here (no third-party logos or images). */
(function () {
    'use strict';
    const SCRIPT_SRC = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    // small deterministic RNG (mulberry32) so games are testable
    function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

    // ---------- Mine finder ----------
    function minesNew(w = 9, h = 9, n = 10, seed = Date.now()) {
        return {w, h, n, cells: Array.from({length: w * h}, () => ({mine: false, open: false, flag: false, adj: 0})), state: 'ready', placed: false, opened: 0, rnd: rng(seed)};
    }
    const around = (g, i) => { const x = i % g.w, y = (i / g.w) | 0, out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < g.w && yy < g.h) out.push(yy * g.w + xx); } return out; };
    function minesPlace(g, safe) {   // the first click and its neighbours never hold a mine
        const banned = new Set([safe, ...around(g, safe)]), free = [];
        for (let i = 0; i < g.cells.length; i++) if (!banned.has(i)) free.push(i);
        for (let k = 0; k < g.n && free.length; k++) { const j = Math.floor(g.rnd() * free.length); g.cells[free[j]].mine = true; free.splice(j, 1); }
        g.cells.forEach((c, i) => { c.adj = around(g, i).filter(j => g.cells[j].mine).length; });
        g.placed = true; g.state = 'play';
    }
    function minesOpen(g, i) {
        if (g.state === 'won' || g.state === 'lost') return g;
        if (!g.placed) minesPlace(g, i);
        const c = g.cells[i];
        if (c.open || c.flag) return g;
        if (c.mine) { c.open = true; c.boom = true; g.state = 'lost'; g.cells.forEach(x => { if (x.mine) x.open = true; }); return g; }
        const queue = [i];
        while (queue.length) {   // flood fill through empty cells
            const k = queue.pop(), cell = g.cells[k];
            if (cell.open || cell.flag) continue;
            cell.open = true; g.opened++;
            if (cell.adj === 0) for (const j of around(g, k)) if (!g.cells[j].open && !g.cells[j].mine) queue.push(j);
        }
        if (g.opened === g.cells.length - g.n) { g.state = 'won'; g.cells.forEach(x => { if (x.mine) x.flag = true; }); }
        return g;
    }
    function minesFlag(g, i) { const c = g.cells[i]; if (!c.open && (g.state === 'play' || g.state === 'ready')) c.flag = !c.flag; return g; }
    // opening a number whose flags are all placed opens its other neighbours
    function minesChord(g, i) {
        const c = g.cells[i];
        if (!c.open || !c.adj) return g;
        const nb = around(g, i);
        if (nb.filter(j => g.cells[j].flag).length === c.adj) for (const j of nb) minesOpen(g, j);
        return g;
    }
    const minesLeft = g => g.n - g.cells.filter(c => c.flag).length;

    // ---------- Pocket calculator ----------
    function calcNew() { return {disp: '0', acc: null, op: null, fresh: true, mem: 0, err: false}; }
    function calcFormat(x) {
        if (!isFinite(x)) return null;
        if (Math.abs(x) >= 1e10) return x.toExponential(4).replace('e+', 'e');
        if (x !== 0 && Math.abs(x) < 1e-9) return x.toExponential(4);
        let s = String(parseFloat(x.toPrecision(10)));
        if (s.replace(/[-.]/g, '').length > 10) s = String(parseFloat(x.toFixed(Math.max(0, 9 - String(Math.floor(Math.abs(x))).length))));
        return s;
    }
    const calcCompute = (a, op, b) => op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : op === '÷' ? (b === 0 ? NaN : a / b) : b;
    function calcPress(c, key) {
        const val = () => parseFloat(c.disp), show = x => { const s = calcFormat(x); if (s == null) { c.disp = 'E'; c.err = true; c.acc = null; c.op = null; } else c.disp = s; c.fresh = true; };
        if (c.err && key !== 'AC') return c;
        if (/^[0-9]$/.test(key) || key === '.') {
            if (c.fresh) { c.disp = key === '.' ? '0.' : key; c.fresh = false; }
            else if (key === '.') { if (!c.disp.includes('.')) c.disp += '.'; }
            else if (c.disp.replace(/[-.]/g, '').length < 10) c.disp = c.disp === '0' ? key : c.disp === '-0' ? '-' + key : c.disp + key;
            return c;
        }
        if (['+', '−', '×', '÷'].includes(key)) {
            if (c.op && c.acc != null && !c.fresh) { show(calcCompute(c.acc, c.op, val())); if (c.err) return c; }
            c.acc = val(); c.op = key; c.fresh = true; return c;
        }
        switch (key) {
            case '=': if (c.op && c.acc != null) { const r = calcCompute(c.acc, c.op, val()); c.acc = null; c.op = null; show(r); } break;
            case 'AC': return Object.assign(c, calcNew(), {mem: c.mem});
            case '±': if (c.disp !== '0') c.disp = c.disp.startsWith('-') ? c.disp.slice(1) : '-' + c.disp; break;
            case '%': show(c.acc != null && (c.op === '+' || c.op === '−') ? c.acc * val() / 100 : val() / 100); break;
            case '√': if (val() < 0) { c.disp = 'E'; c.err = true; } else show(Math.sqrt(val())); break;
            case 'M+': c.mem += val(); c.fresh = true; break;
            case 'M−': c.mem -= val(); c.fresh = true; break;
            case 'MR': show(c.mem); break;
            case 'MC': c.mem = 0; break;
        }
        return c;
    }

    // ---------- Snake on an LED board ----------
    const DIRS = {up: {x: 0, y: -1}, down: {x: 0, y: 1}, left: {x: -1, y: 0}, right: {x: 1, y: 0}};
    function snakeNew(w = 28, h = 16, seed = Date.now()) {
        const y = h >> 1, s = {w, h, body: [{x: 5, y}, {x: 4, y}, {x: 3, y}], dir: DIRS.right, next: null, food: null, alive: true, won: false, score: 0, rnd: rng(seed)};
        snakeFood(s); return s;
    }
    function snakeFood(s) {
        const taken = new Set(s.body.map(p => p.y * s.w + p.x)), free = [];
        for (let i = 0; i < s.w * s.h; i++) if (!taken.has(i)) free.push(i);
        if (!free.length) { s.food = null; s.won = true; s.alive = false; return; }
        const i = free[Math.floor(s.rnd() * free.length)]; s.food = {x: i % s.w, y: (i / s.w) | 0};
    }
    function snakeTurn(s, name) {
        const d = DIRS[name], cur = s.next || s.dir;
        if (d && !(d.x === -cur.x && d.y === -cur.y)) s.next = d;
        return s;
    }
    function snakeStep(s) {
        if (!s.alive) return s;
        if (s.next) { s.dir = s.next; s.next = null; }
        // no walls: leaving one side of the board brings the snake back in on the opposite side
        const head = {x: (s.body[0].x + s.dir.x + s.w) % s.w, y: (s.body[0].y + s.dir.y + s.h) % s.h}, eat = s.food && head.x === s.food.x && head.y === s.food.y;
        const body = eat ? s.body : s.body.slice(0, -1);   // the tail moves away unless we grow
        if (body.some(p => p.x === head.x && p.y === head.y)) { s.alive = false; return s; }   // only its own body ends the game
        s.body = [head, ...body];
        if (eat) { s.score++; snakeFood(s); }
        return s;
    }

    // ---------- Texts ----------
    function monthOf(v) { const m = String(v == null ? '' : v).match(/(\d{4})(?:\D+(\d{1,2}))?/); return m ? +m[1] * 12 + (+m[2] || 1) - 1 : null; }
    function careerOf(data) {
        const PA = window.ProjectArt, list = PA ? PA.mergeExperience(data) : (data.experience || []);
        return list.map(e => ({...e, s: monthOf(e.duration && e.duration.start), present: /present|now|одоо/i.test(String(e.duration && e.duration.end))})).filter(e => e.s != null).sort((a, b) => b.s - a.s);
    }
    const nickOf = data => { const p = data.personalInfo || {}; return p.nickname || String(p.name || 'Engineer').split(' ')[0]; };
    // the story that crawls up the start screen (Cyrillic), oldest job first
    function crawlText(data) {
        const p = data.personalInfo || {}, nick = nickOf(data), career = careerOf(data).slice().reverse(), details = data.careerDetails || {};
        const first = career[0], now = career.filter(e => e.present).pop();
        const out = [{h: `${nick.toUpperCase()} · ИНЖЕНЕРИЙН ЗАМ`}];
        out.push({p: `Сайн байна уу! Намайг ${nick} гэдэг. ${p.title || ''}. ${((data.summary || {}).lines || []).join(' ')}`.replace(/\s+/g, ' ').trim()});
        if (first) out.push({p: `${String(first.duration.start).slice(0, 4)} онд аялал эхэлсэн: ${first.company} — ${first.role}.`});
        for (const e of career) {
            const d = details[e.company] || {}, what = (d.projects && d.projects[0]) || (e.description && e.description[0]) || '';
            const end = e.present ? 'одоо' : String(e.duration.end || '').slice(0, 4), start = String(e.duration.start || '').slice(0, 4);
            out.push({p: `${start}${end && end !== start ? '–' + end : ''} · ${e.company}. ${d.role || e.role}.${what ? ' ' + what + '.' : ''}`.replace(/\.\./g, '.')});
        }
        out.push({p: now ? `Өнөөдөр ${now.company}-д ${now.role} байна. Түүх үргэлжилсээр…` : 'Түүх үргэлжилсээр…'});
        return out;
    }
    // Cyrillic Mongolian → traditional Mongolian script, word by word (rule based: vowel harmony for ю, й → ᠶᠢ,
    // a final -а/-э after a consonant gets the vowel separator, digits and Latin names stay). An approximation of the
    // classical spelling, so the start screen tells the same story in both scripts.
    const C2M = {а: 'ᠠ', э: 'ᠡ', и: 'ᠢ', ы: 'ᠢ', о: 'ᠣ', у: 'ᠤ', ө: 'ᠥ', ү: 'ᠦ', н: 'ᠨ', б: 'ᠪ', п: 'ᠫ', х: 'ᠬ', г: 'ᠭ', м: 'ᠮ', л: 'ᠯ', с: 'ᠰ', ш: 'ᠱ', щ: 'ᠱ', т: 'ᠲ', д: 'ᠳ', ч: 'ᠴ', ж: 'ᠵ', з: 'ᠵ', р: 'ᠷ', в: 'ᠸ', ц: 'ᠼ', ф: 'ᠹ', к: 'ᠺ', я: 'ᠶᠠ', ё: 'ᠶᠣ', е: 'ᠶᠡ', ь: '', ъ: ''};
    const MPUNCT = {'.': '᠃', ',': '᠂', '!': '!', '?': '?', ':': '᠄', '—': '—', '·': '·'};
    function cyrWordToMongol(w) {
        const lw = w.toLowerCase(), back = /[аоуяё]/.test(lw), vowel = /[аэиоуөүыяеёю]/;
        let out = '';
        for (let i = 0; i < lw.length; i++) {
            const c = lw[i], prev = lw[i - 1];
            if (c === 'й') { out += prev && vowel.test(prev) ? 'ᠶᠢ' : 'ᠢ'; continue; }
            if (c === 'ю') { out += back ? 'ᠶᠤ' : 'ᠶᠦ'; continue; }
            if (c === 'е' && prev && !vowel.test(prev)) { out += 'ᠡ'; continue; }   // инженер → ᠢᠨᠵᠡᠨᠡᠷ, word-initial е stays ᠶᠡ
            if (i === lw.length - 1 && (c === 'а' || c === 'э') && prev && !vowel.test(prev)) { out += '᠎' + C2M[c]; continue; }
            out += C2M[c] != null ? C2M[c] : c;
        }
        return out;
    }
    function toMongolScript(text) {
        return String(text).replace(/[А-ЯЁӨҮа-яёөү]+/g, cyrWordToMongol).replace(/[.,:!?—·]/g, c => MPUNCT[c] || c);
    }
    // the start-screen story in Mongolian script: one line per sentence, same content as the Cyrillic crawl
    function mongolStory(data) {
        const lines = [];
        for (const x of crawlText(data)) {
            const t = x.h || x.p;
            for (const part of t.split(/(?<=[.!?…])\s+/)) if (part.trim()) lines.push(toMongolScript(part.trim()));
        }
        return lines;
    }
    const MONG_WORDS = ['ᠮᠣᠩᠭᠣᠯ', 'ᠪᠢᠴᠢᠭ', 'ᠰᠠᠶᠢᠨ', 'ᠪᠠᠶᠢᠨ᠎ᠠ', 'ᠤᠤ'];

    // ---------- small SVG icons (own artwork) ----------
    const ICONS = {
        pc: '<rect x="6" y="8" width="36" height="24" rx="3" fill="#1d4ed8" stroke="#bfdbfe" stroke-width="2"/><rect x="10" y="12" width="28" height="16" fill="#7dd3fc"/><path d="M18 36h12l2 5H16z" fill="#cbd5e1"/><circle cx="24" cy="20" r="5" fill="#fff" opacity=".85"/>',
        folder: '<path d="M5 13a3 3 0 0 1 3-3h10l4 4h18a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="#f6c343" stroke="#b7791f" stroke-width="1.5"/><path d="M5 19h38v17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="#fbd560"/>',
        proj: '<rect x="8" y="6" width="32" height="36" rx="3" fill="#fff" stroke="#64748b" stroke-width="1.5"/><path d="M14 15h20M14 21h20M14 27h14" stroke="#2563eb" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="34" r="6" fill="#22c55e"/><path d="M31 34l2 2 4-4" stroke="#fff" stroke-width="2" fill="none"/>',
        skills: '<circle cx="24" cy="24" r="17" fill="#0ea5e9" stroke="#e0f2fe" stroke-width="2"/><path d="M24 11v13l9 6" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/><circle cx="24" cy="24" r="3" fill="#fff"/>',
        mines: '<circle cx="24" cy="25" r="11" fill="#111827"/><path d="M24 8v34M7 25h34M12 13l24 24M36 13L12 37" stroke="#111827" stroke-width="3.5" stroke-linecap="round"/><circle cx="20" cy="21" r="3" fill="#fff"/><rect x="4" y="4" width="10" height="10" rx="1" fill="#dc2626"/>',
        calc: '<rect x="10" y="4" width="28" height="40" rx="4" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/><rect x="14" y="8" width="20" height="9" rx="1.5" fill="#bef264"/><g fill="#e2e8f0">' + [0, 1, 2].map(r => [0, 1, 2].map(c => `<rect x="${14 + c * 7}" y="${21 + r * 7}" width="5.5" height="5" rx="1"/>`).join('')).join('') + '</g>',
        snake: '<rect x="4" y="6" width="40" height="36" rx="4" fill="#0b1324" stroke="#475569" stroke-width="1.5"/><g fill="#22c55e">' + [[10, 30], [16, 30], [22, 30], [22, 24], [22, 18], [28, 18]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join('') + '<circle cx="34" cy="18" r="3" fill="#86efac"/></g><circle cx="34" cy="31" r="2.6" fill="#ef4444"/>',
        holo: '<ellipse cx="24" cy="40" rx="15" ry="4" fill="#0e7490"/><path d="M12 40L20 10h8l8 30z" fill="#22d3ee" opacity=".35"/><rect x="16" y="10" width="16" height="20" rx="2" fill="none" stroke="#67e8f9" stroke-width="2"/><circle cx="24" cy="17" r="3" fill="#a5f3fc"/><path d="M19 25h10" stroke="#a5f3fc" stroke-width="2"/>',
        matrix: '<rect x="4" y="4" width="40" height="40" rx="4" fill="#020a04" stroke="#16a34a" stroke-width="1.5"/><text x="24" y="31" font-size="22" text-anchor="middle" fill="#4ade80" font-family="serif">ᠮ</text><path d="M10 12h8M28 38h10M30 12h6" stroke="#22c55e" stroke-width="2"/>'
    };
    const icon = (k, size = 32) => `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">${ICONS[k] || ''}</svg>`;

    // ---------- window contents ----------
    function profileWin(data) {
        const p = data.personalInfo || {}, nick = nickOf(data), career = careerOf(data), now = career.find(e => e.present);
        const first = career.length ? Math.floor(Math.min(...career.map(e => e.s)) / 12) : null, years = first ? new Date().getFullYear() - first : 0;
        const secret = (text, href, label) => `<a class="xp-chip xp-secret" href="${esc(href)}">${label} <span>${esc(text)}</span></a>`;
        return `<div class="xp-pane xp-profile"><div class="xp-side"><div class="xp-side-box"><h4>Холбоо барих</h4>${(p.location || []).length ? `<p>⌖ ${esc(p.location.join(', '))}</p>` : ''}${p.email ? secret(p.email, 'mailto:' + p.email, '✉') : ''}${p.phone ? secret(p.phone, 'tel:' + String(p.phone).replace(/\s+/g, ''), '☎') : ''}</div>`
            + `<div class="xp-side-box"><h4>Зан чанар</h4><p>${(data.profileTraits || []).map(esc).join(' · ')}</p><h4>Хэл</h4><p>${Object.entries(data.spokenLanguages || {}).map(([k, v]) => `${esc(k)} — ${esc(v)}`).join('<br>')}</p></div></div>`
            + `<div class="xp-main"><div class="xp-who"><div class="xp-avatar" aria-hidden="true">${esc(nick.slice(0, 1))}</div><div><h2>${esc(nick)}</h2><p class="xp-role">${esc(p.title)}</p></div></div>`
            + `<p class="xp-sum">${((data.summary || {}).lines || []).map(esc).join(' · ')}</p>`
            + `<div class="xp-stats"><div><b>${years ? years + '+' : '—'}</b><span>жил туршлага</span></div><div><b>${(data.experience || []).length}</b><span>ажлын байр</span></div><div><b>${(data.projects || []).length}</b><span>төсөл</span></div></div>`
            + (now ? `<div class="xp-now"><span>● ОДОО</span><b>${esc(now.role)}</b> · ${esc(now.company)}</div>` : '')
            + `<h4>Боловсрол</h4><ul class="xp-list">${(data.education || []).map(e => `<li><b>${esc(e.field)}</b> — ${esc(e.level)}, ${esc(e.date)}<br><small>${esc(e.institution)}</small></li>`).join('')}${(data.certifications || []).map(c => `<li><b>${esc(c.name)}</b> — ${esc(c.issuer)}, ${esc(c.date)}</li>`).join('')}</ul></div></div>`;
    }
    function expWin(data) {
        const PA = window.ProjectArt;
        return `<div class="xp-pane xp-exp"><ol class="xp-jobs">${careerOf(data).map(e => {
            const end = e.present ? 'одоо' : e.duration.end, d = (data.careerDetails || {})[e.company] || {};
            return `<li class="${e.present ? 'xp-live' : ''}"><div class="xp-job-head"><span class="xp-when">${esc(e.duration.start)} → ${esc(end)}</span><b>${esc(e.role)}</b><em>${esc(e.company)}${e.type ? ' · ' + esc(e.type) : ''}</em></div>`
                + `${(d.projects || e.description || []).length ? `<ul>${(d.projects || e.description).map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`
                + `${PA ? PA.html(PA.forCompany(data, e.company)) : ''}</li>`;
        }).join('')}</ol></div>`;
    }
    function projectsWin(data) {
        return `<div class="xp-pane"><div class="xp-cards">${(data.projects || []).map(pr => `<a class="xp-card"${/^https?:\/\//i.test(pr.url || '') ? ` href="${esc(pr.url)}" target="_blank" rel="noopener"` : ''}><span class="xp-card-ico">${esc(pr.icon || '💻')}</span><b>${esc(pr.name)}</b><p>${esc(pr.description)}</p><small>${(pr.technologies || []).map(esc).join(' · ')}</small></a>`).join('')}</div></div>`;
    }
    function skillsWin(data) {
        const rows = Object.entries(data.workSkills || {}).map(([k, v]) => [k, v]);
        rows.push(['languages', data.programmingLanguages || []], ['tools', data.tools || []], ['platforms', [...((data.platforms || {}).primary || []), ...((data.platforms || {}).secondary || [])]]);
        return `<div class="xp-pane"><table class="xp-table"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${(v || []).map(x => `<span class="xp-tag">${esc(String(x).replace(/,\s*$/, ''))}</span>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
    }
    function holoHtml(data) {
        const p = data.personalInfo || {}, nick = nickOf(data), career = careerOf(data);
        const lines = [`⌖ ${(p.location || []).join(', ')}`, ...((data.summary || {}).lines || []), ...career.map(e => `${String(e.duration.start).slice(0, 4)} · ${e.company} — ${e.role}`), ...(data.programmingLanguages || []).map(x => `⟨/⟩ ${String(x).replace(/,\s*$/, '')}`), ...(data.profileTraits || []).map(t => `★ ${t}`)];
        const face = `<div class="xp-holo-id"><div class="xp-holo-ring">${esc(nick.slice(0, 1))}</div><b>${esc(nick)}</b><small>${esc(p.title)}</small></div><div class="xp-holo-feed"><ul>${[...lines, ...lines].map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>`;
        return `<div class="xp-holo-stage"><div class="xp-holo-beam"></div><div class="xp-holo-panel"><div class="xp-holo-face">${face}</div><div class="xp-holo-face xp-holo-back">${face}</div></div><div class="xp-holo-base"></div></div>`;
    }

    // ---------- render ----------
    const APPS = {
        profile: {title: 'Миний профайл', icon: 'pc', w: 640, h: 470, at: [0.09, 0.03]},
        exp: {title: 'Туршлага', icon: 'folder', w: 560, h: 500, at: [0.16, 0.08]},
        projects: {title: 'Төслүүд', icon: 'proj', w: 600, h: 440, at: [0.2, 0.12]},
        skills: {title: 'Ур чадвар', icon: 'skills', w: 560, h: 420, at: [0.24, 0.16]},
        mines: {title: 'Мина хайгч', icon: 'mines', fit: true, at: [0.1, 0.3], fw: 260, fh: 360},
        calc: {title: 'Тооны машин', icon: 'calc', fit: true, at: [0.29, 0.2], fw: 280, fh: 450},
        snake: {title: 'LED Могой', icon: 'snake', fit: true, at: [0.53, 0.3], fw: 440, fh: 420},
        holo: {title: 'Голограм', icon: 'holo', w: 300, h: 440, at: [0.55, 0.05]},
        matrix: {title: 'Start · Матрикс', icon: 'matrix', action: true}
    };
    function render(data, root) {
        if (root._xpCleanup) root._xpCleanup();
        const events = new AbortController(), on = (el, n, fn, o = {}) => el.addEventListener(n, fn, {...o, signal: events.signal});
        const timers = new Set(), cleanups = [];
        root.innerHTML = `<main class="xp-app" lang="mn">
          <div class="xp-desktop">
            <canvas class="xp-scene" aria-hidden="true"></canvas>
            <ul class="xp-icons" aria-label="Ширээний дүрсүүд">${Object.entries(APPS).map(([id, a]) => `<li><button type="button" class="xp-icon" data-open="${id}" title="${esc(a.title)} — нээх">${icon(a.icon, 40)}<span>${esc(a.title)}</span></button></li>`).join('')}</ul>
            <aside class="xp-holo" aria-label="Голограм: эргэлддэг профайл">${holoHtml(data)}<p class="xp-holo-cap">ГОЛОГРАМ · ${esc(nickOf(data))}</p></aside>
            <div class="xp-wins"></div>
          </div>
          <footer class="xp-taskbar">
            <button type="button" class="xp-start" aria-pressed="false" title="Start — матрикс дэлгэц"><span class="xp-orb" aria-hidden="true">${esc(nickOf(data).slice(0, 1))}</span>start</button>
            <div class="xp-tasks" role="toolbar" aria-label="Нээлттэй цонхнууд"></div>
            <div class="xp-tray"><span title="Хэл">MN</span><time class="xp-clock"></time></div>
          </footer>
          <section class="xp-matrix" hidden aria-label="Матрикс: монгол бичиг ба түүх">
            <canvas class="xp-rain" aria-hidden="true"></canvas>
            <div class="xp-crawl" aria-label="Танилцуулга, түүх"><div class="xp-crawl-fade"></div><div class="xp-crawl-text">${crawlText(data).map(x => x.h ? `<h3>${esc(x.h)}</h3>` : `<p>${esc(x.p)}</p>`).join('')}</div></div>
            <button type="button" class="xp-matrix-close">✕ Гарах (Esc)</button>
          </section>
        </main>`;
        const $ = s => root.querySelector(s), winsEl = $('.xp-wins'), tasks = $('.xp-tasks'), wins = {};
        let z = 10, cascade = 0;
        const small = () => window.innerWidth <= 760;
        // clock
        const tick = () => { const d = new Date(); $('.xp-clock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
        tick(); timers.add(setInterval(tick, 15000));

        // --- window manager ---
        function focusWin(id) {
            for (const [k, w] of Object.entries(wins)) { w.el.classList.toggle('is-active', k === id); w.task.classList.toggle('is-active', k === id && !w.el.classList.contains('is-min')); }
            if (wins[id]) wins[id].el.style.zIndex = ++z;
        }
        function openApp(id) {
            const a = APPS[id]; if (!a) return;
            if (a.action) { if (id === 'matrix') toggleMatrix(true); return; }
            if (wins[id]) { wins[id].el.classList.remove('is-min'); focusWin(id); return; }
            const el = document.createElement('section');
            el.className = 'xp-win' + (a.fit ? ' xp-fit' : ''); el.dataset.app = id; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', a.title);
            el.innerHTML = `<header class="xp-title">${icon(a.icon, 18)}<b>${esc(a.title)}</b><div class="xp-tbtns"><button type="button" data-w="min" aria-label="Жижигрүүлэх">_</button>${a.fit ? '' : '<button type="button" data-w="max" aria-label="Томруулах">□</button>'}<button type="button" data-w="close" class="xp-x" aria-label="Хаах">×</button></div></header><div class="xp-body"></div>`;
            const desk = $('.xp-desktop').getBoundingClientRect(), n = cascade++ % 6;
            if (!small()) {   // each program has its own place; reopening shifts it a little
                const w = a.w || a.fw || 360, h = a.h || a.fh || 400, [fx, fy] = a.at || [0.12, 0.05];
                if (a.w) { el.style.width = Math.min(a.w, desk.width - 40) + 'px'; el.style.height = Math.min(a.h, desk.height - 20) + 'px'; }
                el.style.left = clamp(Math.round(desk.width * fx) + 96 + n * 6, 96, Math.max(96, desk.width - w - 12)) + 'px';
                el.style.top = clamp(Math.round(desk.height * fy) + n * 6, 6, Math.max(6, desk.height - h - 6)) + 'px';
            }
            winsEl.append(el);
            const task = document.createElement('button');
            task.type = 'button'; task.className = 'xp-task'; task.innerHTML = `${icon(a.icon, 16)}<span>${esc(a.title)}</span>`; task.dataset.task = id;
            tasks.append(task);
            const body = el.querySelector('.xp-body');
            const content = {profile: () => profileWin(data), exp: () => expWin(data), projects: () => projectsWin(data), skills: () => skillsWin(data), holo: () => `<div class="xp-pane xp-holo-win">${holoHtml(data)}</div>`}[id];
            let cleanup = null;
            if (content) body.innerHTML = content();
            else cleanup = {mines: mountMines, calc: mountCalc, snake: mountSnake}[id](body, el);
            if (window.ProjectArt) window.ProjectArt.mount(body);
            wins[id] = {el, task, cleanup};
            focusWin(id);
        }
        function closeWin(id) { const w = wins[id]; if (!w) return; if (w.cleanup) w.cleanup(); w.el.remove(); w.task.remove(); delete wins[id]; }
        on(root, 'click', e => {
            const o = e.target.closest('[data-open]'); if (o) { openApp(o.dataset.open); return; }
            const t = e.target.closest('[data-task]');
            if (t) { const w = wins[t.dataset.task]; if (w.el.classList.contains('is-active') && !w.el.classList.contains('is-min')) { w.el.classList.add('is-min'); t.classList.remove('is-active'); } else { w.el.classList.remove('is-min'); focusWin(t.dataset.task); } return; }
            const b = e.target.closest('[data-w]'); if (!b) return;
            const id = b.closest('.xp-win').dataset.app, w = wins[id];
            if (b.dataset.w === 'close') closeWin(id);
            if (b.dataset.w === 'min') { w.el.classList.add('is-min'); w.task.classList.remove('is-active'); }
            if (b.dataset.w === 'max') { w.el.classList.toggle('is-max'); b.textContent = w.el.classList.contains('is-max') ? '❐' : '□'; }
        });
        on(root, 'pointerdown', e => { const w = e.target.closest('.xp-win'); if (w) focusWin(w.dataset.app); });
        // drag by the title bar
        let drag = null;
        on(root, 'pointerdown', e => {
            const head = e.target.closest('.xp-title'); if (!head || e.target.closest('button') || small()) return;
            const el = head.closest('.xp-win'); if (el.classList.contains('is-max')) return;
            drag = {el, dx: e.clientX - el.offsetLeft, dy: e.clientY - el.offsetTop, id: e.pointerId}; head.setPointerCapture?.(e.pointerId); el.classList.add('is-drag');
        });
        on(window, 'pointermove', e => {
            if (!drag || e.pointerId !== drag.id) return;
            const d = $('.xp-desktop').getBoundingClientRect();
            drag.el.style.left = clamp(e.clientX - drag.dx, -drag.el.offsetWidth + 80, d.width - 80) + 'px';
            drag.el.style.top = clamp(e.clientY - drag.dy, 0, d.height - 34) + 'px';
        });
        for (const t of ['pointerup', 'pointercancel']) on(window, t, () => { if (drag) { drag.el.classList.remove('is-drag'); drag = null; } });
        on(root, 'dblclick', e => { const head = e.target.closest('.xp-title'); if (head && !e.target.closest('button')) head.querySelector('[data-w="max"]')?.click(); });

        // --- Mine finder ---
        function mountMines(body) {
            let g = minesNew(), t0 = 0, sec = 0, press = null;
            body.innerHTML = `<div class="xp-mines"><div class="xp-mines-bar"><output class="xp-led" data-m="left">010</output><button type="button" class="xp-face" data-m="face" aria-label="Шинэ тоглоом">🙂</button><output class="xp-led" data-m="time">000</output></div><div class="xp-mines-grid" style="--w:${g.w}" role="grid" aria-label="Мина хайгч: зүүн товч нээнэ, баруун товч эсвэл удаан дарахад туг"></div><p class="xp-hint">Зүүн товч — нээх · баруун / удаан дарах — туг · тоон нүд дээр дарвал хөршүүдийг нээнэ</p></div>`;
            const grid = body.querySelector('.xp-mines-grid'), face = body.querySelector('[data-m="face"]');
            grid.innerHTML = g.cells.map((_, i) => `<button type="button" class="xp-cell" data-i="${i}" aria-label="нүд ${i + 1}"></button>`).join('');
            const led = n => String(clamp(n, -99, 999)).padStart(3, '0');
            function draw() {
                g.cells.forEach((c, i) => {
                    const b = grid.children[i];
                    b.className = 'xp-cell' + (c.open ? ' is-open' : '') + (c.flag ? ' is-flag' : '') + (c.boom ? ' is-boom' : '') + (c.open && !c.mine && c.adj ? ' n' + c.adj : '');
                    b.textContent = c.open ? (c.mine ? '✹' : c.adj || '') : c.flag ? '⚑' : '';
                });
                body.querySelector('[data-m="left"]').textContent = led(minesLeft(g));
                face.textContent = g.state === 'won' ? '😎' : g.state === 'lost' ? '😵' : '🙂';
            }
            const timer = setInterval(() => { if (g.state === 'play') { sec = Math.min(999, Math.floor((Date.now() - t0) / 1000)); body.querySelector('[data-m="time"]').textContent = led(sec); } }, 250);
            const act = (i, flag) => { if (g.state === 'ready' && !flag) t0 = Date.now(); const c = g.cells[i]; if (flag) minesFlag(g, i); else if (c.open) minesChord(g, i); else minesOpen(g, i); draw(); };
            grid.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b && !press?.long) act(+b.dataset.i, false); press = null; });
            grid.addEventListener('contextmenu', e => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); act(+b.dataset.i, true); } });
            grid.addEventListener('pointerdown', e => { const b = e.target.closest('[data-i]'); if (!b || e.pointerType === 'mouse') return; press = {long: false, t: setTimeout(() => { press.long = true; act(+b.dataset.i, true); }, 450)}; });
            grid.addEventListener('pointerup', () => { if (press && !press.long) clearTimeout(press.t); });
            face.addEventListener('click', () => { g = minesNew(); sec = 0; body.querySelector('[data-m="time"]').textContent = '000'; draw(); });
            draw();
            return () => clearInterval(timer);
        }
        // --- Pocket calculator ---
        function mountCalc(body, el) {
            const c = calcNew(), KEYS = ['MC', 'MR', 'M+', 'M−', '√', '%', '±', 'AC', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'];
            body.innerHTML = `<div class="xp-calc"><div class="xp-calc-top"><b>BX-82</b><span>ТООНЫ МАШИН</span><i class="xp-solar" aria-hidden="true"></i></div><div class="xp-lcd" aria-live="polite"><small data-c="ind"></small><output data-c="disp">0</output></div><div class="xp-keys">${KEYS.map(k => `<button type="button" data-k="${k}" class="${/^[0-9.]$/.test(k) ? 'num' : k === '=' ? 'eq' : k === 'AC' ? 'ac' : /^M/.test(k) ? 'mem' : 'op'}">${k}</button>`).join('')}</div></div>`;
            const disp = body.querySelector('[data-c="disp"]'), ind = body.querySelector('[data-c="ind"]');
            const draw = () => { disp.textContent = c.disp; ind.textContent = `${c.mem ? 'M ' : ''}${c.op || ''}${c.err ? ' ERROR' : ''}`; };
            body.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { calcPress(c, b.dataset.k); draw(); } });
            const KB = {'*': '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Escape: 'AC', Delete: 'AC', '%': '%', '.': '.', ',': '.'};
            const onKey = e => { if (!el.classList.contains('is-active') || el.classList.contains('is-min')) return; const k = /^[0-9]$/.test(e.key) ? e.key : KB[e.key]; if (k) { e.preventDefault(); calcPress(c, k); draw(); const b = body.querySelector(`[data-k="${CSS.escape(k)}"]`); if (b) { b.classList.add('is-hit'); setTimeout(() => b.classList.remove('is-hit'), 120); } } };
            window.addEventListener('keydown', onKey);
            return () => window.removeEventListener('keydown', onKey);
        }
        // --- Snake on an LED board ---
        function mountSnake(body, el) {
            const W = 28, H = 16;
            let s = snakeNew(W, H), paused = true, best = 0, acc = 0, last = 0, frame = 0, flash = 0;
            try { best = +localStorage.getItem('xpSnakeBest') || 0; } catch (_) { /* private mode */ }
            body.innerHTML = `<div class="xp-snake"><div class="xp-snake-bar"><output class="xp-led" data-s="score">000</output><span data-s="msg">Space / ▶ — эхлэх</span><output class="xp-led" data-s="best">${String(best).padStart(3, '0')}</output></div><canvas class="xp-board" width="${W * 14 + 16}" height="${H * 14 + 16}" aria-label="LED самбар дээрх могой тоглоом: сум товч, WASD"></canvas><div class="xp-pad"><button type="button" data-d="up" aria-label="Дээш">▲</button><button type="button" data-d="left" aria-label="Зүүн">◀</button><button type="button" data-d="play" aria-label="Эхлэх / зогсоох">▶</button><button type="button" data-d="right" aria-label="Баруун">▶</button><button type="button" data-d="down" aria-label="Доош">▼</button></div></div>`;
            const cv = body.querySelector('canvas'), ctx = cv.getContext('2d'), msg = body.querySelector('[data-s="msg"]'), playBtn = body.querySelector('[data-d="play"]');
            const led3 = n => String(n).padStart(3, '0');
            function drawBoard(now) {
                ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, cv.width, cv.height);
                const on = new Map();
                s.body.forEach((p, i) => on.set(p.y * W + p.x, i === 0 ? '#bbf7d0' : `hsl(140 ${85 - Math.min(40, i)}% ${55 - Math.min(20, i * 0.7)}%)`));
                if (s.food && Math.floor(now / 250) % 2) on.set(s.food.y * W + s.food.x, '#ff3b3b');
                if (!s.alive && !s.won && Math.floor(now / 160) % 2) for (const p of s.body) on.set(p.y * W + p.x, '#ef4444');
                for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                    const c = on.get(y * W + x), cx = 8 + x * 14 + 7, cy = 8 + y * 14 + 7;
                    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
                    if (c) { ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0; }
                    else { ctx.fillStyle = '#16210f'; ctx.fill(); }
                }
            }
            function setPaused(v) { paused = v; playBtn.textContent = paused ? '▶' : '❚❚'; msg.textContent = !s.alive ? (s.won ? 'Ялалт! ▶ — дахин' : 'Тоглоом дууслаа · ▶ — дахин') : paused ? 'Түр зогссон · ▶' : 'Явж байна'; }
            function loop() {
                frame = requestAnimationFrame(loop);
                const now = performance.now();
                const dt = last ? clamp((now - last) / 1000, 1 / 240, 0.1) : 0; last = now;
                if (!paused && s.alive) {
                    acc += dt; const stepT = Math.max(0.06, 0.14 - s.score * 0.003);
                    while (acc >= stepT && s.alive) { acc -= stepT; snakeStep(s); }
                    body.querySelector('[data-s="score"]').textContent = led3(s.score);
                    if (!s.alive) { if (s.score > best) { best = s.score; try { localStorage.setItem('xpSnakeBest', String(best)); } catch (_) { /* private mode */ } body.querySelector('[data-s="best"]').textContent = led3(best); } setPaused(true); }
                }
                drawBoard(now);
            }
            function control(d) {
                if (d === 'play') { if (!s.alive) { s = snakeNew(W, H); body.querySelector('[data-s="score"]').textContent = '000'; } setPaused(!paused); return; }
                if (paused && s.alive) setPaused(false);
                snakeTurn(s, d);
            }
            body.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) control(b.dataset.d); });
            const KEY = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right', ' ': 'play'};
            const onKey = e => { if (!el.classList.contains('is-active') || el.classList.contains('is-min')) return; const k = KEY[e.key]; if (k) { e.preventDefault(); control(k); } };
            window.addEventListener('keydown', onKey);
            frame = requestAnimationFrame(loop); setPaused(true);
            return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', onKey); };
        }

        // --- Start: matrix screen (Mongolian script, right → left) + story crawl (bottom → top) ---
        const mx = $('.xp-matrix'), rain = $('.xp-rain'), rctx = rain.getContext('2d');
        // Mongolian script stays vertical: every sentence is a column written top → bottom; the row of columns
        // glides from right to left as one strip (new columns come in on the right, columns are read left → right).
        let mxFrame = 0, cols = [], chunks = [], mxLast = 0, story = mongolStory(data), next = 0, mfs = 24, colGap = 42, colLen = 600;
        function loadMongolFont() {
            if (document.querySelector('link[data-xp-font]')) return;
            const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.xpFont = '1'; l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Mongolian&display=swap'; document.head.append(l);
            // a canvas never asks for a web font by itself: request it, then lay the columns out again with real widths
            l.onload = () => { if (document.fonts) document.fonts.load(`${mfs}px "Noto Sans Mongolian"`, 'ᠮᠣᠩᠭᠣᠯ').then(() => { if (!mx.hidden) sizeRain(); }).catch(() => {}); };
        }
        const mfont = () => `${mfs}px "Noto Sans Mongolian", "Mongolian Baiti", serif`;
        function makeChunks() {   // split each sentence into columns that fit the screen height, at word boundaries
            rctx.font = mfont(); chunks = [];
            for (const line of story) {
                let cur = '';
                for (const word of line.split(' ')) {
                    const t = cur ? cur + ' ' + word : word;
                    if (cur && rctx.measureText(t).width > colLen) { chunks.push(cur); cur = word; } else cur = t;
                }
                if (cur) chunks.push(cur);
            }
            if (!chunks.length) chunks = MONG_WORDS.slice();
        }
        const nextCol = x => { const text = chunks[next++ % chunks.length]; return {text, x, len: rctx.measureText(text).width, fresh: 1}; };
        function sizeRain() {
            const r = Math.min(window.devicePixelRatio || 1, 2), w = rain.clientWidth || window.innerWidth, h = rain.clientHeight || window.innerHeight;
            rain.width = Math.round(w * r); rain.height = Math.round(h * r); rctx.setTransform(r, 0, 0, r, 0, 0);
            mfs = w < 600 ? 18 : 24; colGap = Math.round(mfs * 1.85); colLen = h - mfs * 2.6;
            makeChunks(); next = 0; cols = [];
            for (let x = w * 0.35; x < w + colGap; x += colGap) { const c = nextCol(x); c.fresh = 0; cols.push(c); }
        }
        function rainFrame() {
            mxFrame = requestAnimationFrame(rainFrame);
            const now = performance.now(), w = rain.clientWidth, h = rain.clientHeight, dt = mxLast ? clamp((now - mxLast) / 1000, 1 / 240, 0.05) : 0; mxLast = now;
            rctx.fillStyle = '#000'; rctx.fillRect(0, 0, w, h);   // a clean frame each time: the columns glide, nothing blinks
            for (const c of cols) { c.x -= 34 * dt; c.fresh = Math.max(0, c.fresh - dt * 0.6); }
            while (cols.length && cols[0].x < -colGap) cols.shift();
            while (!cols.length || cols[cols.length - 1].x < w + colGap) cols.push(nextCol(cols.length ? cols[cols.length - 1].x + colGap : w));
            rctx.font = mfont(); rctx.textBaseline = 'middle';
            const top = mfs * 1.3;
            for (const c of cols) {
                rctx.save(); rctx.translate(c.x, top); rctx.rotate(Math.PI / 2);   // horizontal Mongolian turned 90° clockwise = vertical writing
                const g = rctx.createLinearGradient(0, 0, Math.max(1, c.len), 0);
                g.addColorStop(0, c.fresh > 0.05 ? '#f0fff4' : '#bbf7d0'); g.addColorStop(0.25, '#4ade80'); g.addColorStop(1, '#15803d');
                rctx.fillStyle = g; rctx.shadowColor = '#22c55e'; rctx.shadowBlur = 8;
                rctx.fillText(c.text, 0, 0);
                rctx.restore();
            }
        }
        function toggleMatrix(open) {
            const show = open == null ? mx.hidden : open;
            mx.hidden = !show; $('.xp-start').setAttribute('aria-pressed', String(show));
            root.classList.toggle('xp-mx-on', show);
            cancelAnimationFrame(mxFrame); mxLast = 0;
            if (show) { loadMongolFont(); sizeRain(); mxFrame = requestAnimationFrame(rainFrame); const t = $('.xp-crawl-text'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; $('.xp-matrix-close').focus({preventScroll: true}); }
        }
        on($('.xp-start'), 'click', () => toggleMatrix());
        on($('.xp-matrix-close'), 'click', () => toggleMatrix(false));
        on(window, 'keydown', e => { if (e.key === 'Escape' && !mx.hidden) toggleMatrix(false); });
        on(window, 'resize', () => { if (!mx.hidden) sizeRain(); });

        // wallpaper: the animated sky and blocky world of the Rubik template (turtle rock with its waterfall, the river,
        // the bear, horses, sheep, goats and camel), loaded from rubik.js; the CSS hills stay as a fallback
        const scene = $('.xp-scene');
        const startScene = () => { const R = window.ProfileTemplates && window.ProfileTemplates.rubik; if (R && R.initSpace && scene.isConnected) { R.initSpace(scene, root, () => 0, () => 1, {instant: true}); root.classList.add('xp-has-scene'); } };
        if (window.ProfileTemplates && window.ProfileTemplates.rubik && window.ProfileTemplates.rubik.initSpace) startScene();
        else if (typeof document !== 'undefined') {
            const sc = document.createElement('script');
            sc.src = SCRIPT_SRC ? SCRIPT_SRC.replace(/xp\/xp\.js(\?|$)/, 'rubik/rubik.js$1') : 'templates/rubik/rubik.js';
            sc.onload = startScene; document.body.append(sc);
        }
        if (!small()) openApp('profile');   // on a phone the icons come first
        root._xpDebug = {openApp, closeWin, wins, toggleMatrix};
        root._xpCleanup = () => { events.abort(); timers.forEach(clearInterval); cancelAnimationFrame(mxFrame); for (const id of Object.keys(wins)) closeWin(id); cleanups.forEach(f => f()); };
        on(window, 'pagehide', e => { if (!e.persisted && root._xpCleanup) root._xpCleanup(); });
    }

    window.ProfileTemplates = window.ProfileTemplates || {};
    window.ProfileTemplates.xp = {render, rng, minesNew, minesPlace, minesOpen, minesFlag, minesChord, minesLeft, calcNew, calcPress, calcFormat, snakeNew, snakeTurn, snakeStep, crawlText, careerOf, toMongolScript, mongolStory, MONG_WORDS, APPS};
}());
