/* Ажилласан газар бүрийн хийсэн төслийн жижиг хөдөлгөөнт дүрслэл — бүх template хамтдаа ашиглана.
   ProjectArt.html(name) → <div class="pa pa-NAME">…</div>, ProjectArt.forCompany(data, company) → дүрслэлийн нэр,
   ProjectArt.mergeExperience(data) → experience + extraExperience огноогоор, ProjectArt.mount(root) → 3D canvas-уудыг асаана. */
(function () {
  'use strict';
  const LIGHT_COLORS = ['#fbbf24', '#fb7185', '#38bdf8', '#4ec9b0', '#a78bfa'];

  function tower() {
    // Улаанбаатарын телевизийн цамхаг — ирмэг дагуух гэрлэн чимэглэл анивчина
    const lights = [];
    let i = 0;
    for (let t = 0; t <= 1.001; t += 1 / 6) {
      const y = 12 + 54 * t, dx = 14 * t;
      for (const x of t === 0 ? [60] : [60 - dx, 60 + dx]) { lights.push(`<circle class="l" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.7" style="--i:${i};--c:${LIGHT_COLORS[i % LIGHT_COLORS.length]}"/>`); i++; }
    }
    const wins = [[9, 44, 1], [14, 44, 4], [9, 50, 2], [14, 56, 6], [27, 52, 3], [27, 58, 5], [89, 48, 2], [94, 54, 7], [105, 40, 1], [110, 46, 4], [105, 58, 6], [110, 52, 3]]
      .map(([x, y, d]) => `<rect class="w" x="${x}" y="${y}" width="2" height="2" style="--i:${d}"/>`).join('');
    return `<svg viewBox="0 0 120 70" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <g fill="#0f172a" stroke="#334155" stroke-width=".6"><rect x="6" y="40" width="14" height="26"/><rect x="24" y="48" width="10" height="18"/><rect x="86" y="44" width="12" height="22"/><rect x="102" y="36" width="12" height="30"/></g>
      <g fill="#fbbf24">${wins}</g>
      <line x1="60" y1="2" x2="60" y2="12" stroke="#cbd5e1" stroke-width="1.2"/><circle class="beacon" cx="60" cy="3" r="1.6"/>
      <path d="M60 12 L54 36 L46 66 L74 66 L66 36 Z" fill="#0b1220" stroke="#64748b" stroke-width="1"/>
      <path d="M57 24h6M55 32h10M52 44h16M50 52h20M48 60h24" stroke="#475569" stroke-width=".7"/>
      <path d="M60 12l-3 12h6l-5 8h10l-8 12h16l-12 8h20l-14 8h24" fill="none" stroke="#475569" stroke-width=".5"/>
      <circle class="halo" cx="60" cy="36" r="11"/><rect x="51" y="34" width="18" height="4" rx="1" fill="#1e293b" stroke="#94a3b8" stroke-width=".8"/>
      <g>${lights.join('')}</g><rect x="0" y="66" width="120" height="2" fill="#1e293b"/></svg>`;
  }
  function walle() {
    // Жижиг робот — мөрөөрөө явж, шоо руу очоод эргэнэ (Robocon-ийн роботууд)
    return `<svg viewBox="0 0 120 70" aria-hidden="true">
      <line x1="0" y1="64" x2="120" y2="64" stroke="#334155" stroke-width="1"/>
      <rect x="102" y="52" width="11" height="11" rx="1" fill="#475569" stroke="#64748b" stroke-width=".8"/><path d="M102 56h11M106 52v11" stroke="#64748b" stroke-width=".5"/>
      <g class="bot">
        <rect class="track" x="4" y="50" width="34" height="12" rx="6" fill="#1f2937" stroke="#94a3b8" stroke-width="1"/>
        <rect x="9" y="36" width="24" height="18" rx="2" fill="#d6a84a" stroke="#8a6a1f" stroke-width="1"/><rect x="12" y="40" width="18" height="6" rx="1" fill="#8a6a1f" opacity=".45"/>
        <rect class="arm" x="2" y="42" width="7" height="3" rx="1" fill="#9ca3af"/><rect class="arm b" x="33" y="42" width="7" height="3" rx="1" fill="#9ca3af"/>
        <rect x="19" y="28" width="4" height="9" fill="#9ca3af"/>
        <g class="eyes"><rect x="11" y="22" width="9" height="8" rx="3" fill="#cbd5e1" stroke="#64748b" stroke-width=".8"/><rect x="22" y="22" width="9" height="8" rx="3" fill="#cbd5e1" stroke="#64748b" stroke-width=".8"/>
          <circle cx="15.5" cy="26" r="2" fill="#0ea5e9"/><circle cx="26.5" cy="26" r="2" fill="#0ea5e9"/></g>
      </g></svg>`;
  }
  function lamps() {
    // Хотын гэрэлтүүлэг: 3 гэрэл асаалттай (60%), сүүлийн 2 нь асаж 100% болно
    const l = [12, 36, 60, 84, 108].map((x, i) => `<g class="lamp ${i < 3 ? 'lit' : 'late'}" style="--d:${i - 3}"><line x1="${x}" y1="64" x2="${x}" y2="24" stroke="#64748b" stroke-width="1.4"/><line x1="${x}" y1="24" x2="${x + 6}" y2="24" stroke="#64748b" stroke-width="1.4"/><path class="cone" d="M${x + 7} 26 L${x - 2} 64 L${x + 16} 64 Z"/><circle class="bulb" cx="${x + 7}" cy="26" r="2.3"/></g>`).join('');
    return `<svg viewBox="0 0 120 70" aria-hidden="true"><line x1="0" y1="64" x2="120" y2="64" stroke="#334155"/><text x="2" y="9" font-size="7" fill="#94a3b8" font-family="monospace">60% → 100%</text>${l}</svg>`;
  }
  function gate() {
    // Ухаалаг гарц — хаалт өргөгдөж машин 24 цаг нэвтэрнэ
    return `<svg viewBox="0 0 120 70" aria-hidden="true">
      <line x1="0" y1="64" x2="120" y2="64" stroke="#334155"/>
      <path d="M0 58h120" stroke="#1e293b" stroke-width="6"/><path d="M4 58h8M22 58h8M40 58h8M58 58h8M76 58h8M94 58h8M112 58h8" stroke="#475569" stroke-width="1" stroke-dasharray="4 4"/>
      <rect x="6" y="26" width="18" height="22" rx="2" fill="#0f172a" stroke="#64748b" stroke-width="1"/><text x="15" y="39" font-size="6.5" fill="#38bdf8" text-anchor="middle" font-family="monospace">24h</text>
      <g class="car"><rect x="-26" y="44" width="22" height="9" rx="2" fill="#38bdf8"/><rect x="-21" y="40" width="12" height="5" rx="1.5" fill="#bae6fd"/><circle cx="-21" cy="54" r="2.4" fill="#0f172a" stroke="#94a3b8"/><circle cx="-9" cy="54" r="2.4" fill="#0f172a" stroke="#94a3b8"/></g>
      <rect x="34" y="36" width="5" height="22" rx="1" fill="#475569"/>
      <g class="arm"><rect x="36" y="38" width="52" height="3" rx="1.5" fill="#fbbf24"/><path d="M44 38h6v3h-6zM58 38h6v3h-6zM72 38h6v3h-6z" fill="#dc2626"/></g>
      <circle class="sig" cx="36.5" cy="34" r="2.2"/></svg>`;
  }
  function validator() {
    // UB Card — автобусны карт уншигч: карт ойртуулахад NFC долгион, дэлгэц дээр «₮500 ✓», ногоон гэрэл
    return `<svg viewBox="0 0 120 70" aria-hidden="true">
      <line x1="0" y1="66" x2="120" y2="66" stroke="#334155"/>
      <rect x="40" y="58" width="10" height="8" fill="#334155"/>
      <rect x="22" y="6" width="46" height="54" rx="6" fill="#0f172a" stroke="#64748b" stroke-width="1.2"/>
      <rect x="27" y="11" width="36" height="20" rx="2" fill="#0b2235" stroke="#1e3a5f" stroke-width=".8"/>
      <text class="idle" x="45" y="23.5" font-size="5.2" fill="#7dd3fc" text-anchor="middle" font-family="monospace">КАРТАА</text>
      <text class="idle" x="45" y="29" font-size="4.2" fill="#7dd3fc" text-anchor="middle" font-family="monospace">ойртуулна уу</text>
      <g class="ok"><text x="45" y="20.5" font-size="6.5" fill="#4ade80" text-anchor="middle" font-family="monospace">₮500 ✓</text><text x="45" y="28" font-size="4.2" fill="#a7f3d0" text-anchor="middle" font-family="monospace">үлдэгдэл 4 800</text></g>
      <rect x="31" y="35" width="28" height="18" rx="3" fill="#111c2e" stroke="#38bdf8" stroke-width=".8"/>
      <path d="M41 44a4 4 0 0 1 0-0M38.5 40.5a6 6 0 0 1 0 7M42 38.5a9 9 0 0 1 0 11M45.5 36.5a12 12 0 0 1 0 15" fill="none" stroke="#38bdf8" stroke-width=".9" stroke-linecap="round" transform="translate(4 0)"/>
      <g class="wave"><path d="M71 30a10 10 0 0 1 0 14M76 26a16 16 0 0 1 0 22" fill="none" stroke="#7dd3fc" stroke-width="1.2" stroke-linecap="round"/></g>
      <circle class="led" cx="45" cy="56" r="1.6"/>
      <g class="card"><rect x="82" y="30" width="30" height="19" rx="3" fill="#6d28d9"/><rect x="86" y="34" width="6" height="5" rx="1" fill="#e0f2fe"/><text x="97" y="46" font-size="4.6" fill="#ede9fe" font-family="monospace">UB CARD</text></g>
    </svg>`;
  }
  function kiosk() {
    // Голомт банк — киоск төхөөрөмж ба тест автоматжуулалт: тестүүд дараалан ногоон болно
    const rows = [0, 1, 2, 3].map(i => `<g class="tc" style="--i:${i}"><rect x="40" y="${16 + i * 8}" width="30" height="5" rx="1" fill="#1e3a5f"/><text x="72" y="${20.2 + i * 8}" font-size="5" fill="#4ade80" font-family="monospace">✓</text></g>`).join('');
    return `<svg viewBox="0 0 120 70" aria-hidden="true">
      <line x1="0" y1="66" x2="120" y2="66" stroke="#334155"/>
      <path d="M32 8h46l4 4v50H28V12z" fill="#0f172a" stroke="#64748b" stroke-width="1.2"/>
      <rect x="35" y="12" width="44" height="36" rx="2" fill="#0b2235" stroke="#1e3a5f" stroke-width=".8"/>
      <text x="37" y="11" font-size="3.6" fill="#94a3b8" font-family="monospace">KIOSK · auto-test</text>
      ${rows}
      <rect x="44" y="52" width="26" height="3" rx="1.5" fill="#334155"/><rect class="slot" x="44" y="52" width="10" height="3" rx="1.5" fill="#38bdf8"/>
      <rect x="24" y="62" width="62" height="4" fill="#1e293b"/>
      <g class="cursor"><path d="M0 0l5 12 2-5 5-2z" fill="#e0f2fe" stroke="#0f172a" stroke-width=".6"/></g>
      <text x="92" y="20" font-size="5" fill="#7dd3fc" font-family="monospace">CI</text><circle class="ci" cx="96" cy="30" r="5" fill="none" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="20 12"/>
    </svg>`;
  }
  function services() {
    // Микросервисүүд — gateway → сервисүүд → өгөгдлийн сан, хүсэлтийн пакетууд урсана
    const box = (x, y, t) => `<rect x="${x}" y="${y}" width="24" height="13" rx="2.5" fill="#0f172a" stroke="#38bdf8" stroke-width=".9"/><text x="${x + 12}" y="${y + 8.6}" font-size="4.6" fill="#bae6fd" text-anchor="middle" font-family="monospace">${t}</text>`;
    const pk = (d, i) => `<circle class="pk" r="1.8" fill="#4ade80" style="--i:${i}"><animateMotion dur="2.4s" begin="${i * 0.6}s" repeatCount="indefinite" path="${d}"/></circle>`;
    return `<svg viewBox="0 0 120 70" aria-hidden="true">
      ${box(4, 28, 'API')}${box(48, 6, 'user')}${box(48, 28, 'pay')}${box(48, 50, 'loan')}
      <ellipse cx="104" cy="31" rx="11" ry="4" fill="#0f172a" stroke="#64748b"/><path d="M93 31v12c0 2.2 4.9 4 11 4s11-1.8 11-4V31" fill="#0f172a" stroke="#64748b"/><text x="104" y="42" font-size="4.6" fill="#94a3b8" text-anchor="middle" font-family="monospace">DB</text>
      <path d="M28 34.5L48 12.5M28 34.5H48M28 34.5L48 56.5M72 12.5L93 31M72 34.5H93M72 56.5L93 38" stroke="#1e3a5f" stroke-width="1" fill="none"/>
      ${pk('M28 34.5L48 12.5L72 12.5L93 31', 0)}${pk('M28 34.5H93', 1)}${pk('M28 34.5L48 56.5L72 56.5L93 38', 2)}${pk('M28 34.5H48H72H93', 3)}
    </svg>`;
  }
  function forms() {
    // Төрийн цахим үйлчилгээ — маягт бөглөгдөж, «Илгээгдсэн ✓» тамга дарагдана
    return `<svg viewBox="0 0 120 70" aria-hidden="true">
      <rect x="30" y="6" width="60" height="58" rx="3" fill="#0f172a" stroke="#64748b" stroke-width="1"/>
      <rect x="30" y="6" width="60" height="9" rx="3" fill="#1e3a5f"/><text x="35" y="12.6" font-size="4.6" fill="#bae6fd" font-family="monospace">e-gov · маягт</text>
      ${[0, 1, 2, 3].map(i => `<rect x="36" y="${20 + i * 9}" width="48" height="5" rx="1" fill="#111c2e" stroke="#1e3a5f" stroke-width=".6"/><rect class="fill" x="37" y="${21 + i * 9}" width="${[30, 40, 22, 34][i]}" height="3" rx="1" fill="#38bdf8" style="--i:${i}"/>`).join('')}
      <g class="stamp"><rect x="62" y="48" width="26" height="11" rx="2" fill="none" stroke="#4ade80" stroke-width="1.2" transform="rotate(-8 75 53)"/><text x="75" y="55.5" font-size="4.6" fill="#4ade80" text-anchor="middle" font-family="monospace" transform="rotate(-8 75 53)">ИЛГЭЭСЭН ✓</text></g>
    </svg>`;
  }
  // Egune — хүн дүрст робот: canvas 3D, эргэлдэж, гараараа даллана (чирж эргүүлнэ)
  const humanoid = () => '<canvas class="pa-3d" data-pa3d="humanoid" aria-label="Хүн дүрст робот 3D — чирж эргүүлнэ"></canvas>';

  const SVG = {tower, walle, lamps, gate, validator, kiosk, services, forms, humanoid};
  const TITLES = {tower: 'Телевизийн цамхагийн гэрэлтүүлэг', walle: 'Robocon роботууд', lamps: 'Хотын гэрэлтүүлэг 60% → 100%', gate: 'Ухаалаг гарц 24 цаг',
    validator: 'UB Card — карт уншигч төхөөрөмж', kiosk: 'Киоск ба тест автоматжуулалт', services: 'Spring Boot микросервисүүд', forms: 'Төрийн цахим үйлчилгээ', humanoid: 'Хүн дүрст робот (3D)'};

  function html(name, cls = '') {
    if (!SVG[name]) return '';
    return `<div class="pa pa-${name}${cls ? ' ' + cls : ''}" title="${TITLES[name]}">${SVG[name]()}</div>`;
  }
  function forCompany(data, company) {
    if (!company) return '';
    data = data || window.ProjectArt.data;   // set by script.js before a template renders
    const d = data && data.careerDetails && data.careerDetails[company];
    if (d && d.art) return d.art;
    const x = ((data && data.extraExperience) || []).find(e => e.company === company);
    return (x && x.art) || '';
  }
  // experience + extraExperience (e.g. a parallel project) as one list, newest first like profile-data.json
  function mergeExperience(data) {
    const exp = ((data && data.experience) || []).slice();
    for (const e of (data && data.extraExperience) || []) {
      const item = {company: e.company, role: e.role, type: e.type || '', duration: {start: e.start, end: e.end}, description: e.projects || [], extra: true};
      const at = e.after ? exp.findIndex(x => x.company === e.after) : -1;
      if (at >= 0) exp.splice(at, 0, item); else exp.push(item);
    }
    return exp;
  }

  // ---------- tiny 3D for the humanoid ----------
  function humanoidScene(t, wave) {
    // boxes: [cx, cy, cz, sx, sy, sz, color, rotZ about a pivot?]
    const W = [226, 232, 240], D = [51, 65, 85], S = [14, 165, 233], B = [30, 41, 59];
    const parts = [
      [0, 0.06, 0, 0.62, 0.12, 0.5, D],                // base
      [0, 0.34, 0, 0.44, 0.44, 0.32, W],               // lower body
      [0, 0.74, 0, 0.5, 0.38, 0.3, W],                 // chest
      [0, 0.98, 0, 0.12, 0.1, 0.12, D],                // neck
      [0, 1.18, 0, 0.42, 0.32, 0.32, W],               // head
      [0, 1.18, 0.165, 0.32, 0.2, 0.01, B]             // face screen
    ];
    const boxes = parts.map(p => ({c: [p[0], p[1], p[2]], s: [p[3], p[4], p[5]], col: p[6], rot: null}));
    // arms: shoulder pivots; right arm waves
    const arm = (side, ang) => {
      const sx = side * 0.31, sy = 0.86;
      return [{pivot: [sx, sy, 0], ang, c: [0, -0.17, 0], s: [0.12, 0.34, 0.12], col: W}, {pivot: [sx, sy, 0], ang, c: [0, -0.4, 0], s: [0.1, 0.14, 0.1], col: D}];
    };
    const a = wave ? -2.3 + Math.sin(t * 4) * 0.45 : 0.08;
    for (const p of [...arm(-1, -0.08), ...arm(1, -a)]) boxes.push({c: p.c, s: p.s, col: p.col, rot: {pivot: p.pivot, ang: p.ang}});
    return boxes;
  }
  function mount(root) {
    const cvs = [...(root || document).querySelectorAll('canvas[data-pa3d]')].filter(c => !c._pa);
    const stops = [];
    for (const cv of cvs) {
      cv._pa = true;
      const ctx = cv.getContext('2d');
      let yaw = 0.5, drag = null, visible = true, frame = 0, t0 = performance.now(), disposed = false;
      const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); }) : null;
      if (io) io.observe(cv);
      cv.addEventListener('pointerdown', e => { drag = {x: e.clientX, yaw}; cv.setPointerCapture?.(e.pointerId); });
      cv.addEventListener('pointermove', e => { if (drag) yaw = drag.yaw + (e.clientX - drag.x) * 0.012; });
      cv.addEventListener('pointerup', () => { drag = null; });
      const draw = now => {
        if (disposed) return;
        frame = requestAnimationFrame(draw);
        if (!visible || !cv.isConnected) return;
        const r = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth || 104, h = cv.clientHeight || 62;
        if (cv.width !== Math.round(w * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
        const t = (now - t0) / 1000;
        if (!drag) yaw = 0.55 * Math.sin(t * 0.6);
        ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, h);
        const cy = Math.cos(yaw), sy = Math.sin(yaw), pitch = 0.18, cp = Math.cos(pitch), sp = Math.sin(pitch);
        const f = Math.min(w * 0.9, h * 1.95), ox = w / 2, oy = h * 0.95;
        const proj = ([x, y, z]) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = (y - 0.6) * cp - z1 * sp, z2 = (y - 0.6) * sp + z1 * cp; const k = f / (3.2 - z2); return [ox + x1 * k, oy - (y1 + 0.6 * cp) * k, z2]; };
        // floor shadow
        ctx.fillStyle = 'rgba(56,189,248,.18)'; ctx.beginPath(); ctx.ellipse(ox, oy - 2, w * 0.18, h * 0.05, 0, 0, Math.PI * 2); ctx.fill();
        const faces = [], L = [0.4, 0.7, 0.6];
        for (const b of humanoidScene(t, true)) {
          const [hx, hy, hz] = b.s.map(v => v / 2);
          let V = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(([a, bb, c]) => [b.c[0] + a * hx, b.c[1] + bb * hy, b.c[2] + c * hz]);
          if (b.rot) { const {pivot, ang} = b.rot, ca = Math.cos(ang), sa = Math.sin(ang); V = V.map(([x, y, z]) => { const X = x * ca - y * sa, Y = x * sa + y * ca; return [pivot[0] + X, pivot[1] + Y, pivot[2] + z]; }); }
          for (const idx of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) {
            const P = idx.map(i => V[i]), a = P[0], b2 = P[1], c = P[2];
            const u = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const nl = Math.hypot(...n) || 1; n = n.map(q => q / nl);
            const nz = -n[0] * sy + n[2] * cy; if (nz < -0.02 && b.s[2] > 0.02) continue;   // back faces
            const k = 0.5 + 0.5 * Math.abs(n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
            const pr = P.map(proj);
            faces.push({pr, z: pr.reduce((s, p) => s + p[2], 0) / 4, fill: `rgb(${b.col.map(q => Math.round(q * k)).join(',')})`});
          }
        }
        faces.sort((a, b) => a.z - b.z);
        for (const fc of faces) { ctx.fillStyle = fc.fill; ctx.beginPath(); fc.pr.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill(); }
        // eyes on the face screen (blink)
        const blink = (t % 3.4) < 0.12;
        for (const ex of [-0.08, 0.08]) { const p = proj([ex, 1.2, 0.172]); if (p[2] > -0.05) { ctx.fillStyle = '#7dd3fc'; ctx.beginPath(); ctx.ellipse(p[0], p[1], Math.max(1, w * 0.018), blink ? 0.6 : Math.max(1.5, h * 0.035), 0, 0, Math.PI * 2); ctx.fill(); } }
      };
      frame = requestAnimationFrame(draw);
      stops.push(() => { disposed = true; cancelAnimationFrame(frame); io && io.disconnect(); });
    }
    return () => stops.forEach(s => s());
  }

  window.ProjectArt = {html, forCompany, mergeExperience, mount, NAMES: Object.keys(SVG), TITLES};
}());
