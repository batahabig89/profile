/* Dependency-free, perspective-projected drone flight over Mongolian landscapes. World distances are metres.
   The flight view takes 2/3 of the first screen, the profile introduction the other third; the rest of the
   profile (experience, skills, projects, education) follows below as normal page content. */
(function () {
    'use strict';
    const TAU = Math.PI * 2, CELL = 240, SEA = 32, CLEARANCE = 60, CEILING = 3000;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
    const WORLD = 18000;
    const LANDMARKS = [
        {id:'river',name:'Гол, гэр',x:-280,z:800},
        {id:'turtle',name:'Мэлхий хад',x:-420,z:1900},
        {id:'desert',name:'Элсэн цөл',x:2300,z:2700},
        {id:'volcano',name:'Галт уул',x:1600,z:4900}
    ];
    const local = n => ((n + WORLD/2) % WORLD + WORLD) % WORLD - WORLD/2;
    function desertAt(x,z) {return clamp(1-Math.hypot((local(x)-2300)/3100,(local(z)-2700)/2700),0,1);}
    function volcanoHeight(x,z) {
        const dx=local(x)-1600,dz=local(z)-4900;
        // The voxel plateau is sampled at block centres, exactly as in buildScenery.
        const px=Math.floor(dx/120)*120+60,pz=Math.floor(dz/120)*120+60,r=Math.hypot(px,pz);
        if(r>1250)return 0;
        const cone=1320*(1-r/1450),crater=r<320?450*(1-r/320):0;
        return 110+Math.max(80,Math.floor((cone-crater)/80)*80);
    }
    function obstacleAt(x,z) {
        let h=surfaceAt(x,z),lx=local(x),lz=local(z);
        h=Math.max(h,volcanoHeight(x,z));
        if(Math.abs(lx+420)<300&&Math.abs(lz-1900)<180) h=Math.max(h,surfaceAt(-420,1900)+250);
        for(const [gx,gz] of [[-280,800],[-440,940],[-150,1080]])
            if(Math.hypot(lx-gx,lz-gz)<65)h=Math.max(h,surfaceAt(gx,gz)+85);
        return h;
    }
    function destination(id,s) {
        const place=LANDMARKS.find(p=>p.id===id)||LANDMARKS[0];
        return {...initialState(),x:Math.round(s.x/WORLD)*WORLD+place.x+120,z:Math.round(s.z/WORLD)*WORLD+place.z-1300,
            y:id==='volcano'?1450:id==='turtle'?560:360};
    }
    // Each encounter has a world-space trajectory fixed at spawn, independent of later pilot turns.
    function createFlyby(s) {
        return {x:s.x,y:s.y+90,z:s.z,yaw:s.yaw,age:0};
    }
    function flybyPosition(u) {
        const across=-850+u.age*260,forward=1200-u.age*210;
        return {x:u.x+Math.cos(u.yaw)*across+Math.sin(u.yaw)*forward,
            y:Math.max(u.y+35*Math.sin(u.age),obstacleAt(u.x+Math.cos(u.yaw)*across+Math.sin(u.yaw)*forward,u.z-Math.sin(u.yaw)*across+Math.cos(u.yaw)*forward)+140),
            z:u.z-Math.sin(u.yaw)*across+Math.cos(u.yaw)*forward};
    }
    // Geometry is built once. Adapted from Rubik's turtle/ger and Tetris's voxel volcano palettes.
    function buildScenery() {
        const mesh=[];
        const face=(points,rgb)=>mesh.push({points,rgb});
        function box(x,y,z,w,h,d,rgb,sides=[true,true,true,true,true,true]) {
            const p=[[x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d],[x,y+h,z],[x+w,y+h,z],[x+w,y+h,z+d],[x,y+h,z+d]];
            [[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[0,3,2,1]].forEach((ids,i)=>{if(sides[i])face(ids.map(j=>p[j]),rgb.map(c=>c*[1,.78,.65,.86,.73,.55][i]));});
        }
        // Same ellipsoid silhouette as Rubik: shell, raised neck/head, four feet, tail.
        const solid=(x,y,z)=> ((y>=2&&x*x/121+(y-2)**2/132.25+z*z/57.76<=1)||
            (x-15)**2/19.36+(y-11.6)**2/11.56+z*z/11.56<=1||
            (x-11.8)**2/12.25+(y-7.6)**2/29.16+z*z/11.56<=1||
            (x+12)**2/7.84+(y-2)**2/1.44+z*z/1.21<=1||
            (y>=0&&y<4.4&&Math.abs(Math.abs(x)-(6.6+(4.4-y)*.55))<2&&Math.abs(z)>2.4+(4.4-y)*.44&&Math.abs(z)<6.2+(4.4-y)*.44));
        const base=surfaceAt(-420,1900),scale=14;
        for(let x=-15;x<21;x++)for(let z=-11;z<11;z++)for(let y=0;y<17;y++) {
            if(!solid(x+.5,y+.5,z+.5))continue;
            const exposed=[[0,1,0],[0,0,-1],[1,0,0],[0,0,1],[-1,0,0],[0,-1,0]].map(([dx,dy,dz])=>!solid(x+.5+dx,y+.5+dy,z+.5+dz));
            if(!exposed.some(Boolean))continue;
            const shell=x*x/121+(y-2)**2/132.25+z*z/57.76<=1&&y>=2;
            const seam=(x+Math.floor(y/3)*2+30)%4===0||y%3===0;
            let rgb=shell?(seam?[31,90,38]:[82,178,74]):[154,106,58];
            if(x>=16&&y===13&&z<0)rgb=[24,25,20];
            box(-420+x*scale,base+y*scale,1900+z*scale,scale,scale,scale,rgb,exposed);
        }
        for(const [gx,gz] of [[-280,800],[-440,940],[-150,1080]]) {
            const gy=surfaceAt(gx,gz),n=28;
            const ring=(r,y,a)=>[gx+Math.cos(a)*r,gy+y,gz+Math.sin(a)*r];
            for(let i=0;i<n;i++) {
                const a=i*TAU/n,b=(i+1)*TAU/n;
                for(const [lo,hi,col] of [[0,17,[244,239,227]],[17,20,[122,90,50]],[20,32,[244,239,227]],[32,37,i%3?[31,74,163]:[255,210,74]]])
                    face([ring(48,lo,a),ring(48,lo,b),ring(48,hi,b),ring(48,hi,a)],col);
                face([ring(54,37,a),ring(54,37,b),ring(12,68,b),ring(12,68,a)],i%7?[243,237,220]:[139,107,59]);
                face([ring(12,68,a),ring(12,68,b),ring(8,70,b),ring(8,70,a)],[166,93,37]);
            }
            box(gx-12,gy,gz-50,24,29,4,[212,80,30]);box(gx-1,gy,gz-53,2,29,2,[100,49,21]);
            box(gx+14,gy+55,gz,5,30,5,[61,65,66]);
        }
        // Tetris-style basalt terraces, a recessed glowing crater and a magma river.
        for(let dx=-1320;dx<1320;dx+=120)for(let dz=-1320;dz<1320;dz+=120) {
            const x=1600+dx,z=4900+dz,h=volcanoHeight(x+60,z+60);if(!h)continue;
            const r=Math.hypot(dx+60,dz+60),lava=r<245||(Math.abs(dx-90*Math.sin(dz/240))<105&&dz<0&&r<1200);
            const col=lava?[255,95+Math.round(r%65),22]:[49+(dx+dz+2640)%23,43,55];
            face([[x,h,z],[x+120,h,z],[x+120,h,z+120],[x,h,z+120]],col);
            for(const [ox,oz,edge] of [[-120,0,[[x,z],[x,z+120]]],[120,0,[[x+120,z+120],[x+120,z]]],[0,-120,[[x+120,z],[x,z]]],[0,120,[[x,z+120],[x+120,z+120]]]]) {
                const low=volcanoHeight(x+60+ox,z+60+oz)||110;
                if(low<h)face([[edge[0][0],h,edge[0][1]],[edge[1][0],h,edge[1][1]],[edge[1][0],low,edge[1][1]],[edge[0][0],low,edge[0][1]]],col.map(c=>c*.7));
            }
        }
        return mesh;
    }
    function heightAt(x, z) {
        x=local(x); z=local(z);
        const vr=Math.hypot(x-1600,z-4900);
        if(vr<1500)return 110;
        const river = Math.abs(x - 700 * Math.sin(z / 1900));
        const ridge = (Math.sin(x / 1500 + .5) * Math.cos(z / 1700) + 1) / 2;
        const grass = -35 + Math.min(1, river / 950) * (100 + 1100 * ridge ** 3)
            + 34 * Math.sin(x / 380) * Math.sin(z / 420);
        const desert=clamp(desertAt(x,z)*3,0,1);
        const dunes=110+190*(.5+.5*Math.sin(x/340+Math.sin(z/600)))*(.6+.4*Math.cos(z/490));
        let terrain=grass+(dunes-grass)*desert;
        if(vr<1800)terrain=110+(terrain-110)*(vr-1500)/300;
        return -15+(terrain+15)*clamp((river-150)/180,0,1);
    }
    // Physics uses the same piecewise-linear surface as the rendered mesh.
    function surfaceAt(x, z) {
        const gx = Math.floor(x / CELL) * CELL, gz = Math.floor(z / CELL) * CELL;
        const u = (x - gx) / CELL, v = (z - gz) / CELL;
        const a = Math.max(SEA, heightAt(gx, gz)), b = Math.max(SEA, heightAt(gx + CELL, gz)), c = Math.max(SEA, heightAt(gx, gz + CELL)), d = Math.max(SEA, heightAt(gx + CELL, gz + CELL));
        return Math.max(SEA, u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d));
    }
    // Quadcopter: hovers when there is no input, climbs or descends anywhere, moves forward/back and
    // sideways, turns on the spot. Velocities ease toward the stick targets; the frame tilts with motion.
    function initialState() { return {x: 120, y: 260, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, tiltF: 0, tiltR: 0, speed: 0, distance: 0, protected: false}; }
    function step(s, input, dt) {
        dt = clamp(dt, 0, .05);
        const fwd = clamp(input.forward || 0, -1, 1), side = clamp(input.strafe || 0, -1, 1), lift = clamp(input.lift || 0, -1, 1), turn = clamp(input.turn || 0, -1, 1);
        const maxH = input.boost ? 140 : 60, maxV = input.boost ? 80 : 38, sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
        const tvx = (sy * fwd + cy * side) * maxH, tvz = (cy * fwd - sy * side) * maxH, k = 1 - Math.exp(-dt * 2.4);
        s.vx += (tvx - s.vx) * k; s.vz += (tvz - s.vz) * k; s.vy += (lift * maxV - s.vy) * (1 - Math.exp(-dt * 4));
        s.yaw = (s.yaw + turn * dt * 1.5 + TAU) % TAU;
        s.tiltF += (fwd * .32 - s.tiltF) * (1 - Math.exp(-dt * 5)); s.tiltR += ((side + turn * .4) * .3 - s.tiltR) * (1 - Math.exp(-dt * 5));
        s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
        // Keep a safe height above the ground, trees and landmarks, looking a little ahead along the motion.
        let safe = obstacleAt(s.x, s.z) + CLEARANCE;
        for (let t = .25; t <= 1; t += .25) safe = Math.max(safe, obstacleAt(s.x + s.vx * t, s.z + s.vz * t) + CLEARANCE);
        s.protected = s.y < safe;
        if (s.protected) { s.y = safe; s.vy = Math.max(0, s.vy); }
        if (s.y > CEILING) { s.y = CEILING; s.vy = Math.min(0, s.vy); }
        s.speed = Math.hypot(s.vx, s.vz, s.vy);
        s.distance += Math.hypot(s.vx, s.vz) * dt;
        return s;
    }
    function clipNear(points, near = 12) {
        const out = [];
        for (let i = 0; i < points.length; i++) {
            const a = points[i], b = points[(i + 1) % points.length], ai = a.z >= near, bi = b.z >= near;
            if (ai) out.push(a);
            if (ai !== bi) { const t = (near - a.z) / (b.z - a.z); out.push({x:a.x + (b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:near}); }
        }
        return out;
    }
    // Career entries with parsed dates, newest first.
    function careerList(exp, now) {
        const m = v => { const r = String(v == null ? '' : v).match(/(\d{4})(?:\D+(\d{1,2}))?/); return r ? +r[1] * 12 + (+r[2] || 1) - 1 : null; };
        const nowM = now.getFullYear() * 12 + now.getMonth();
        return (exp || []).map(e => { const d = e.duration || {}, s = m(d.start), present = /present|now|одоо/i.test(String(d.end || '')); return { ...e, s, present, months: s == null ? 0 : Math.max(1, (present ? nowM : (m(d.end) ?? s)) - s) }; })
            .filter(e => e.s != null).sort((a, b) => b.s - a.s);
    }
    const months = n => [Math.floor(n / 12) ? `${Math.floor(n / 12)} жил` : '', n % 12 ? `${n % 12} сар` : ''].filter(Boolean).join(' ') || '1 сар';
    // Side-view aircraft icons: each career leg flies a different machine, oldest → newest (current job is the drone).
    const AIRCRAFT = {
        balloon: ['Агаарын бөмбөлөг', '<path d="M24 3C15.7 3 10 9.2 10 16.6c0 6.6 5.4 11.7 9.6 16.4h8.8c4.2-4.7 9.6-9.8 9.6-16.4C38 9.2 32.3 3 24 3z"/><path class="d" d="M24 4.5c-3.2 3.4-4.6 7.6-4.6 12.1 0 5.6 1.8 10.6 3.6 15.4h2c1.8-4.8 3.6-9.8 3.6-15.4 0-4.5-1.4-8.7-4.6-12.1z"/><path class="s" d="M20 33l1 6M28 33l-1 6"/><rect class="a" x="19" y="38.5" width="10" height="6.5" rx="1.5"/>'],
        biplane: ['Хос далавчит', '<path d="M6 26l6-4h22c4 0 7 1.5 8 4-1 2.5-4 4-8 4H12z"/><path d="M6 26L4 15h5l4 7z"/><rect x="15" y="13" width="18" height="3" rx="1.5"/><rect x="14" y="30" width="20" height="3" rx="1.5"/><path class="s" d="M19 16v14M29 16v14M22 33l-2 4"/><circle class="a" cx="20" cy="39" r="2.6"/><rect class="a" x="42.5" y="17" width="2" height="18" rx="1"/><path class="d" d="M24 22h5l1.5 2.4H24z"/>'],
        propeller: ['Сэнстэй онгоц', '<path d="M5 25c0-2 2-3 5-3h20l5-2c4 0 7 2.5 8 6-1 2-3 3-6 3H10c-3 0-5-2-5-4z"/><path d="M5 25L3 14h5l5 8z"/><rect x="2" y="22" width="10" height="2.4" rx="1.2"/><rect x="17" y="17" width="18" height="3" rx="1.5"/><path class="s" d="M22 20l3 8M27 29l1 5"/><circle class="a" cx="28" cy="36" r="2.4"/><path class="d" d="M33 22.5h3.5l2 3H33z"/><rect class="a" x="43.5" y="18" width="1.8" height="15" rx=".9"/>'],
        glider: ['Планер', '<path d="M6 24.5c5-1.2 15-2.3 26-2.3 5 0 9 1 11 3-2 1.8-6 2.4-11 2.4-11 0-21-1-26-2.2z"/><path d="M6 25L4 13h4l5 10z"/><path d="M21 23.5L43 13l2.2 1.2L25 25z"/><path class="a" d="M22 26.5L3 37l-1.6-1.3L18 25.5z"/><path class="d" d="M33 23c2.4 0 5 .5 6.5 1.6H33z"/>'],
        helicopter: ['Нисдэг тэрэг', '<path d="M10 23c0-5 5-7 12-7h6c6 0 10 4 10 9 0 4-3 6-8 6H16c-4 0-6-3-6-8z"/><path d="M11 21L2 19.5V22l9 3z"/><rect class="a" x="1" y="14" width="2.2" height="10" rx="1.1"/><rect x="22.5" y="11.5" width="3" height="5"/><rect class="a" x="6" y="9.5" width="36" height="2.4" rx="1.2"/><path class="d" d="M28 18c4.5 0 7.6 2.6 8 6h-8z"/><path class="s" d="M18 31v5M31 31v5M13 36h22c2 0 3-1 3.5-2.2"/>'],
        airliner: ['Зорчигч тээврийн', '<path d="M3 24c0-2.2 2-3.5 5-3.5h28c5 0 9 2 10 4.7-1 2-4 3.3-8 3.3H10c-4 0-7-2-7-4.5z"/><path d="M4 21.5L2 10h5l7 10.5z"/><path d="M20 26.5h10L24 38h-4.5z"/><rect class="a" x="19" y="29.5" width="7.5" height="3.6" rx="1.8"/><path class="d" d="M40 22c2 .5 3.6 1.4 4.3 2.6H40z"/><g class="d"><circle cx="15" cy="23.6" r=".9"/><circle cx="19" cy="23.6" r=".9"/><circle cx="23" cy="23.6" r=".9"/><circle cx="27" cy="23.6" r=".9"/><circle cx="31" cy="23.6" r=".9"/><circle cx="35" cy="23.6" r=".9"/></g>'],
        jet: ['Тийрэлтэт', '<path d="M5 25l4-4h21l15 4-15 3.5H9z"/><path d="M7 21.5L4 11h4l7 10.5z"/><path d="M16 26.5h12L18 37h-4z"/><path class="a" d="M26 21.6c2.5-3 6.5-3 9 .9z"/><path class="a" d="M5 22.6L.5 25 5 27.4z"/>'],
        drone: ['Дрон', '<path class="s" d="M8 21.5h32M18 29l-3 6h6M30 29l3 6h-6"/><ellipse class="a" cx="8" cy="18.5" rx="7" ry="1.6"/><ellipse class="a" cx="40" cy="18.5" rx="7" ry="1.6"/><rect x="6.5" y="18.5" width="3" height="4" rx="1"/><rect x="38.5" y="18.5" width="3" height="4" rx="1"/><rect x="15" y="19" width="18" height="10" rx="5"/><circle class="d" cx="24" cy="25" r="2.6"/><circle class="a" cx="24" cy="25" r="1.1"/>']
    };
    const SECTION_ICONS = {
        route: '<path class="s" d="M6 40c8 0 8-12 18-12s10-14 18-14" stroke-dasharray="3 3"/><circle cx="6" cy="40" r="3"/><path d="M41 4c-3.3 0-6 2.6-6 5.9 0 4.3 6 10.1 6 10.1s6-5.8 6-10.1C47 6.6 44.3 4 41 4z"/><circle class="d" cx="41" cy="10" r="2"/>',
        gauge: '<circle class="s" cx="24" cy="26" r="17"/><path class="s" d="M12 26h3M33 26h3M24 14v3M15.5 17.5l2 2M32.5 17.5l-2 2"/><path class="a" d="M23 27.5l9-11 1.6 1.2-8.6 11.3z"/><circle cx="24" cy="27" r="3"/>',
        hangar: '<path d="M4 40V24C4 13 13 7 24 7s20 6 20 17v16h-6V26H10v14z"/><path class="s" d="M14 30h20M14 34h20M14 38h20"/>',
        wings: '<circle cx="24" cy="22.5" r="4.5"/><path d="M19 21C14 18 7 17 2 17c3 2 5 4 7 5-2 0-4 0-5 .5 4 1.5 9 3 15 3z"/><path d="M29 21c5-3 12-4 17-4-3 2-5 4-7 5 2 0 4 0 5 .5-4 1.5-9 3-15 3z"/><path class="a" d="M24 27l-3 9 3-2 3 2z"/>',
        radio: '<path class="s" d="M24 20L16 44M24 20l8 24M19 34h10M17.5 39h13M16 12a11 11 0 0 0 0 12M32 12a11 11 0 0 1 0 12M11 8a17 17 0 0 0 0 20M37 8a17 17 0 0 1 0 20"/><circle class="a" cx="24" cy="18" r="3"/>'
    };
    const ROUTE = ['balloon', 'biplane', 'propeller', 'glider', 'helicopter', 'airliner', 'jet'];
    const icon = (key, cls = '') => `<svg class="ap-ico${cls ? ' ' + cls : ''}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${AIRCRAFT[key] ? AIRCRAFT[key][1] : SECTION_ICONS[key] || ''}</svg>`;
    // career is newest first: the newest leg is the drone, older legs walk back through aviation history.
    const aircraftFor = (career, i) => i === 0 ? 'drone' : ROUTE[(career.length - 1 - i) % ROUTE.length];
    const yearOf = v => (String(v == null ? '' : v).match(/\d{4}/) || [''])[0];
    function profileHtml(data) {
        const p = data.personalInfo || {}, name = p.nickname || String(p.name || 'Pilot').split(' ')[0], career = careerList(data.experience, new Date());
        const now = career.find(e => e.present), first = career[career.length - 1], years = first ? new Date().getFullYear() - Math.floor(first.s / 12) : 0;
        const secret = (text, href, label) => `<a class="ap-chip ap-secret" href="${esc(href)}">${label} <span>${esc(text)}</span></a>`;
        const recent = career.map((e, i) => [e, i]).filter(([e]) => e !== now).slice(0, 3);
        return `<span class="ap-eyebrow">ДРОН ОПЕРАТОР · PROFILE</span><h2>${esc(name)}</h2><p class="ap-role">${esc(p.title)}</p>`
            + `<p class="ap-summary">${(data.summary?.lines || []).map(esc).join(' · ')}</p>`
            + `<div class="ap-chips">${(p.location || []).length ? `<span class="ap-chip">⌖ ${esc(p.location.join(', '))}</span>` : ''}${p.email ? secret(p.email, 'mailto:' + p.email, '✉') : ''}${p.phone ? secret(p.phone, 'tel:' + String(p.phone).replace(/\s+/g, ''), '☎') : ''}</div>`
            + `<div class="ap-stats"><div><b>${years ? years + '+' : '—'}</b><span>жил туршлага</span></div><div><b>${career.length}</b><span>ажлын байр</span></div><div><b>${(data.projects || []).length}</b><span>төсөл</span></div></div>`
            + (now ? `<a class="ap-now" href="#ap-job-${career.indexOf(now)}">${icon(aircraftFor(career, career.indexOf(now)), 'ap-ico-sm')}<span><small>● ОДОО НИСЭЖ БАЙНА</small>${esc(now.role)} · <b>${esc(now.company)}</b></span></a>` : '')
            + (recent.length ? `<div class="ap-recent"><span class="ap-eyebrow">СҮҮЛИЙН НИСЛЭГҮҮД</span><ol>${recent.map(([e, i]) => `<li><a href="#ap-job-${i}">${icon(aircraftFor(career, i), 'ap-ico-sm')}<b>${esc(e.role)}</b><em>${esc(e.company)}</em><small>${esc(yearOf(e.duration?.start))}–${esc(yearOf(e.duration?.end))} · ${months(e.months)}</small></a></li>`).join('')}</ol></div>` : '')
            + ((data.programmingLanguages || []).length ? `<div class="ap-tags">${data.programmingLanguages.slice(0, 8).map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '')
            + `<a class="ap-more" href="#ap-exp">↓ Нислэгийн маршрут, төслүүд</a>`;
    }
    function sectionsHtml(data) {
        const career = careerList(window.ProjectArt ? window.ProjectArt.mergeExperience(data) : data.experience, new Date()), counted = career.filter(e => !e.extra), tags = list => (list || []).map(x => `<span>${esc(String(x).replace(/,\s*$/, ''))}</span>`).join('');
        const head = (key, title, note = '') => `<header class="ap-sec-head">${icon(key)}<div><h3>${title}</h3>${note ? `<p>${note}</p>` : ''}</div></header>`;
        const total = counted.reduce((sum, e) => sum + e.months, 0), start = career.length ? yearOf(career[career.length - 1].duration?.start) : '';
        const legs = career.map((e, i) => {
            const k = aircraftFor(career, i);
            return `<li class="ap-leg${i % 2 ? ' ap-right' : ''}${e.present ? ' ap-live' : ''}" id="ap-job-${i}">`
                + `<div class="ap-wp" title="${esc(AIRCRAFT[k][0])}">${icon(k)}</div>`
                + `<article class="ap-card"><header><span class="ap-code">${esc(AIRCRAFT[k][0])}</span><span class="ap-when">${esc(e.duration?.start)} → ${e.present ? 'одоо' : esc(e.duration?.end)}</span></header>`
                + `<b>${esc(e.role)}</b><em>${esc(e.company)}${e.type ? ' · ' + esc(e.type) : ''}</em>${(e.description || []).length ? `<ul>${e.description.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}${window.ProjectArt ? window.ProjectArt.html(window.ProjectArt.forCompany(data, e.company)) : ''}</article>`
                + `<div class="ap-leg-year" aria-hidden="true"><b>${esc(yearOf(e.duration?.start))}</b><span>${months(e.months)} нислэг</span></div></li>`;
        }).join('');
        return `<section class="ap-section ap-route-section" id="ap-exp">${head('route', 'Нислэгийн маршрут · ажлын туршлага', `${counted.length} нислэг · ${months(total)} агаарт${start ? ' · ' + esc(start) + ' онд хөөрсөн' : ''}`)}`
            + `<div class="ap-route-wrap"><span class="ap-route-fill" aria-hidden="true"></span><span class="ap-route-plane" aria-hidden="true">${icon('drone')}</span><ol class="ap-route">`
            + `<li class="ap-route-mark"><span>◉ Одоогийн байрлал</span></li>${legs}<li class="ap-route-mark"><span>⌂ Хөөрөлт${start ? ' · ' + esc(start) : ''}</span></li></ol></div></section>`
            + `<section class="ap-section">${head('gauge', 'Бүхээгийн самбар · ур чадвар')}${Object.entries(data.workSkills || {}).map(([k, v]) => `<div class="ap-row"><b>${esc(k)}</b><div class="ap-tags">${tags(v)}</div></div>`).join('')}<div class="ap-row"><b>languages</b><div class="ap-tags">${tags(data.programmingLanguages)}</div></div><div class="ap-row"><b>tools</b><div class="ap-tags">${tags(data.tools)}</div></div></section>`
            + `<section class="ap-section ap-hangar">${head('hangar', 'Ангар · төслүүд')}<div class="ap-projects">${(data.projects || []).map((pr, i) => `<a class="ap-project"${/^https?:\/\//i.test(pr.url || '') ? ` href="${esc(pr.url)}" target="_blank" rel="noopener"` : ''}><span class="ap-bay">${icon(ROUTE[(ROUTE.length - 1 - i % ROUTE.length)], 'ap-ico-sm')}${/^https?:\/\//i.test(pr.url || '') ? esc(pr.url.replace(/^https?:\/\//i, '').replace(/\/$/, '')) : 'төсөл'}</span><b>${esc(pr.name)}</b><p>${esc(pr.description)}</p><div class="ap-tags">${tags(pr.technologies)}</div></a>`).join('')}</div></section>`
            + `<section class="ap-section">${head('wings', 'Нислэгийн сургууль · сертификат')}<ul class="ap-list">${(data.education || []).map(e => `<li><b>${esc(e.field)}</b><em>${esc(e.level)} · ${esc(e.date)}</em><p>${esc(e.institution)}</p></li>`).join('')}${(data.certifications || []).map(c => `<li><b>${esc(c.name)}</b><em>${esc(c.issuer)} · ${esc(c.date)}</em></li>`).join('')}</ul>`
            + `${head('radio', 'Радио холбоо · хэл, зан чанар')}<div class="ap-tags">${Object.entries(data.spokenLanguages || {}).map(([k, v]) => `<span>${esc(k)} · ${esc(v)}</span>`).join('')}${tags(data.profileTraits)}</div></section>`;
    }
    function render(data, root) {
        if (root._airplaneCleanup) root._airplaneCleanup();
        root.innerHTML = `<main class="ap-app" lang="mn"><div class="ap-stage"><div class="ap-flight">
          <canvas class="ap-canvas" tabindex="0" aria-label="Дроны нислэг. W S: урагш, хойш. A D: эргэх. Дээш, доош сум эсвэл R F: өгсөх, буух. Зүүн, баруун сум: хажуу тийш. Shift: хурд. P: түр зогсоох."></canvas>
          <header class="ap-header"><div><span class="ap-eyebrow">DRONE FLIGHT / MONGOLIAN WORLDS</span><h1>Тэнгэрийн эрх чөлөө</h1><p>Мэлхий хаднаас элсэн манхан, галт уул хүртэл.</p></div><div class="ap-header-actions"><label class="ap-destination">Нисэх орчин<select aria-label="Нисэх орчин сонгох">${LANDMARKS.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select></label></div></header>
          <div class="ap-heading"><span>ЧИГЛЭЛ</span><strong data-read="heading">000° N</strong></div>
          <aside class="ap-instruments"><div><span>ХУРД / KM/H</span><strong data-read="speed">0</strong><small data-read="mach">HOVER</small></div><div><span>ӨНДӨР / M</span><strong data-read="altitude">260</strong><small data-read="clearance">0 M AGL</small></div></aside>
          <div class="ap-status"><span class="ap-badge">DRONE / MX-4</span><p data-read="status">Агаарт тогтож байна</p><span data-read="distance">0.0 KM</span></div>
          <div class="ap-toolbar"><button type="button" data-action="pause" aria-pressed="false">Түр зогсоох</button><button type="button" data-action="reset">Эхнээс нь</button><button type="button" data-action="boost" aria-pressed="false">Хурд · Shift</button></div>
          <div class="ap-pads" aria-label="Дроны удирдлага">
            <div class="ap-pad ap-move"><button type="button" data-key="fwd" aria-label="Урагш">▲</button><button type="button" data-key="left" aria-label="Зүүн эргэх">⟲</button><button type="button" data-key="back" aria-label="Хойш">▼</button><button type="button" data-key="right" aria-label="Баруун эргэх">⟳</button></div>
            <div class="ap-pad ap-lift"><button type="button" data-key="up" aria-label="Өгсөх">⇧<small>Өгсөх</small></button><button type="button" data-key="down" aria-label="Буух">⇩<small>Буух</small></button></div>
          </div>
          <p class="ap-help">W S урагш/хойш · A D эргэх · ↑ ↓ (R F) өгсөх/буух · ← → хажуу тийш · Shift хурд · P зогсоох</p>
          <div class="ap-paused" hidden>НИСЛЭГ ТҮР ЗОГССОН</div>
        </div><aside class="ap-intro">${profileHtml(data)}</aside></div>
        <div class="ap-sections">${sectionsHtml(data)}</div></main>`;
        const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D is unavailable');
        const $ = s => root.querySelector(s), reads = Object.fromEntries([...root.querySelectorAll('[data-read]')].map(e => [e.dataset.read, e]));
        const events = new AbortController(), on = (el, name, fn, options = {}) => el.addEventListener(name, fn, {...options, signal: events.signal});
        let state = initialState(), width = 1, height = 1, ratio = 1, focal = 1, frame, last = 0, time = 0, hudTime = 0;
        const scenery = buildScenery();
        let flyby=createFlyby(state), encounterClock=0;
        let paused = matchMedia('(prefers-reduced-motion: reduce)').matches, boost = false, disposed = false;
        const keys = new Set(), touch = new Map();
        let drag = null, stick = {x:0, y:0};
        const clearInput = () => {keys.clear(); touch.clear(); drag = null; stick = {x:0,y:0};};
        const pauseButton = $('[data-action="pause"]'), flightEl = $('.ap-flight');
        const profile = { open: false }; // the profile is now part of the page, never a modal
        // Keys steer the drone only while the flight view has focus, so the page scrolls normally otherwise.
        const flying = () => flightEl.contains(document.activeElement);
        function syncPause() { pauseButton.textContent = paused ? 'Үргэлжлүүлэх' : 'Түр зогсоох'; pauseButton.setAttribute('aria-pressed', String(paused)); $('.ap-paused').hidden = !paused; }
        syncPause();
        on(window, 'keydown', e => {
            if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || !flying() || e.ctrlKey || e.metaKey || e.altKey) return;
            if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS','KeyA','KeyD','KeyR','KeyF','ShiftLeft','ShiftRight','KeyP'].includes(e.code)) {
                e.preventDefault(); keys.add(e.code);
                if (e.code === 'KeyP' && !e.repeat) {paused = !paused; clearInput(); syncPause();}
            }
        });
        on(window, 'keyup', e => keys.delete(e.code));
        on(window, 'blur', clearInput);
        on(document, 'visibilitychange', () => {clearInput(); last = 0;});
        on(root, 'click', e => {
            const action = e.target.closest('[data-action]')?.dataset.action;
            if (action === 'pause') {paused = !paused; clearInput(); syncPause();}
            if (action === 'reset') {state = initialState(); time=0; flyby=createFlyby(state); encounterClock=0; $('.ap-destination select').value='river'; boost = false; $('[data-action="boost"]').setAttribute('aria-pressed', 'false'); clearInput();}
            if (action === 'boost') {boost = !boost; $('[data-action="boost"]').setAttribute('aria-pressed', String(boost));}
        });
        on($('.ap-destination select'),'change',e=>{state=destination(e.target.value,state);flyby=createFlyby(state);encounterClock=0;clearInput();canvas.focus({preventScroll:true});});
        for (const button of root.querySelectorAll('[data-key]')) {
            on(button, 'pointerdown', e => {e.preventDefault(); button.setPointerCapture(e.pointerId); touch.set(e.pointerId, button.dataset.key);});
            for (const type of ['pointerup','pointercancel','lostpointercapture']) on(button, type, e => touch.delete(e.pointerId));
        }
        // Mouse/pen drag steers (x = turn, y = forward/back); touch keeps page scrolling and uses the pads.
        on(canvas, 'pointerdown', e => {canvas.focus({preventScroll:true}); if (drag || e.pointerType === 'touch') return; canvas.setPointerCapture(e.pointerId); drag = {id:e.pointerId, x:e.clientX, y:e.clientY};});
        on(canvas, 'pointermove', e => {if (drag?.id === e.pointerId) stick = {x:clamp((e.clientX-drag.x)/100,-1,1), y:clamp((drag.y-e.clientY)/100,-1,1)};});
        for (const type of ['pointerup','pointercancel','lostpointercapture']) on(canvas, type, e => {if (drag?.id === e.pointerId) {drag = null; stick = {x:0,y:0};}});
        function resize() {width = canvas.clientWidth; height = canvas.clientHeight; ratio = Math.min(window.devicePixelRatio || 1, 1.5); canvas.width = Math.round(width*ratio); canvas.height = Math.round(height*ratio); focal = Math.max(width*.7, height*.8);}
        const observer = new ResizeObserver(resize); observer.observe(canvas); resize();
        let camera, cy, sy, cp, sp, cb, sb;
        function cameraPoint(x, y, z) {
            const dx=x-camera.x, dy=y-camera.y, dz=z-camera.z;
            const rx=dx*cy-dz*sy, forward=dx*sy+dz*cy, ry=dy*cp-forward*sp, rz=dy*sp+forward*cp;
            return {x:rx*cb+ry*sb,y:ry*cb-rx*sb,z:rz};
        }
        const project = p => ({x:width/2+p.x*focal/p.z,y:height*.46-p.y*focal/p.z});
        function polygon(points, color) {
            const clipped = clipNear(points); if (clipped.length < 3) return;
            const screen = clipped.map(project);
            if (screen.every(p=>p.x<0)||screen.every(p=>p.x>width)||screen.every(p=>p.y<0)||screen.every(p=>p.y>height)) return;
            ctx.beginPath(); screen.forEach((p,i) => i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y)); ctx.closePath(); ctx.fillStyle=color; ctx.fill();
        }
        const haze = [168,205,210];
        function color(rgb, depth) {const f = clamp((depth-2200)/4200,0,.96); return `rgb(${rgb.map((v,i)=>Math.round(v+(haze[i]-v)*f)).join(',')})`;}
        function drawWorld() {
            const s = state;
            const camPitch=-.2, roll=-s.tiltR*.35;
            cy=Math.cos(s.yaw); sy=Math.sin(s.yaw); cp=Math.cos(camPitch); sp=Math.sin(camPitch); cb=Math.cos(roll); sb=Math.sin(roll);
            camera={x:s.x-sy*70,y:s.y+30,z:s.z-cy*70};
            ctx.setTransform(ratio,0,0,ratio,0,0);
            const horizon = height*.46 + Math.tan(camPitch)*focal;
            const sky=ctx.createLinearGradient(0,0,0,Math.max(1,horizon)); sky.addColorStop(0,'#276c98'); sky.addColorStop(1,'#a8cdd2'); ctx.fillStyle=sky; ctx.fillRect(0,0,width,height);
            // The horizon rotates with the camera, even when pointing toward the sky.
            ctx.save(); ctx.translate(width/2,height*.46); ctx.rotate(roll);
            ctx.fillStyle='#a8cdd2'; ctx.fillRect(-width*4,Math.tan(camPitch)*focal,width*8,height*12); ctx.restore();
            function celestial(az, el, radius, moon) {
                const distance=50000, p=cameraPoint(camera.x+Math.sin(az)*Math.cos(el)*distance,camera.y+Math.sin(el)*distance,camera.z+Math.cos(az)*Math.cos(el)*distance);
                if(p.z<100) return; const q=project(p), r=radius*focal/p.z;
                if (!moon) {const g=ctx.createRadialGradient(q.x,q.y,r*.5,q.x,q.y,r*5);g.addColorStop(0,'#fff4cba0');g.addColorStop(1,'#fff4cb00');ctx.fillStyle=g;ctx.beginPath();ctx.arc(q.x,q.y,r*5,0,TAU);ctx.fill();}
                ctx.fillStyle=moon?'#e1eaf0':'#fff5d0';ctx.beginPath();ctx.arc(q.x,q.y,r,0,TAU);ctx.fill();
                if(moon) {ctx.fillStyle='#a8becb';for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(q.x+Math.sin(i*3)*r*.5,q.y+Math.cos(i*4)*r*.5,r*(.09+i*.02),0,TAU);ctx.fill();}}
            }
            celestial(.6,.55,1350,false); celestial(-.8,.85,950,true);
            const faces=[], extent=25, gx=Math.floor(s.x/CELL), gz=Math.floor(s.z/CELL);
            function face(points, rgb) {const depth=points.reduce((n,p)=>n+p.z,0)/points.length; if(depth>12&&depth<6500) faces.push({points,depth,rgb});}
            for(let iz=-extent;iz<=extent;iz++) for(let ix=-extent;ix<=extent;ix++) {
                const x=(gx+ix)*CELL,z=(gz+iz)*CELL;
                const ahead=(x-camera.x)*sy+(z-camera.z)*cy;
                if(ahead < -CELL*2 || Math.hypot(x-s.x,z-s.z)>6300) continue;
                const raw=[heightAt(x,z),heightAt(x+CELL,z),heightAt(x,z+CELL),heightAt(x+CELL,z+CELL)];
                const pts=[cameraPoint(x,Math.max(SEA,raw[0]),z),cameraPoint(x+CELL,Math.max(SEA,raw[1]),z),cameraPoint(x,Math.max(SEA,raw[2]),z+CELL),cameraPoint(x+CELL,Math.max(SEA,raw[3]),z+CELL)];
                for(const indices of [[0,1,2],[1,3,2]]) {
                    const avg=indices.reduce((n,i)=>n+raw[i],0)/3, water=indices.every(i=>raw[i]<=SEA);
                    const shade=clamp((raw[1]-raw[0])*.12,-18,18);
                    const sand=desertAt(x+120,z+120)>.10;
                    const rgb=water?[35+8*Math.sin(z*.007+time),127,155]:sand?[216+shade,175+shade,104+shade]:avg>850?[205+shade,217+shade,211+shade]:avg>600?[111+shade,133+shade,121+shade]:[65+shade+avg*.025,113+shade+avg*.02,83+shade];
                    face(indices.map(i=>pts[i]),rgb);
                }
                // Deterministic evergreen groves; trunks sit on the exact terrain triangles.
                const seed=Math.sin(x*.017+z*.031)*43758.5453, random=seed-Math.floor(seed);
                if(random>.28 && ahead<3700 && desertAt(x,z)<.08 && !volcanoHeight(x,z) && Math.hypot(local(x)-1600,local(z)-4900)>1500) for(let j=0;j<3;j++) {
                    const tx=x+CELL*(.15+(random+j*.29)% .72),tz=z+CELL*(.12+(random*.73+j*.23)%.75),ty=surfaceAt(tx,tz);
                    if(ty<=SEA+12||ty>690) continue;
                    const h=26+random*28, r=h*.29;
                    face([cameraPoint(tx-r,ty,tz),cameraPoint(tx,ty+h,tz),cameraPoint(tx+r,ty,tz)], [25,71+random*15,54]);
                    face([cameraPoint(tx,ty,tz-r),cameraPoint(tx,ty+h,tz),cameraPoint(tx,ty,tz+r)], [38,87+random*12,62]);
                }
            }
            for(let tz=-1;tz<=1;tz++)for(let tx=-1;tx<=1;tx++) {
                const ox=(Math.round(s.x/WORLD)+tx)*WORLD,oz=(Math.round(s.z/WORLD)+tz)*WORLD;
                if(Math.hypot(ox-s.x,oz+2800-s.z)>10500)continue;
                for(const part of scenery) {
                    const p=part.points[0];if(Math.hypot(p[0]+ox-s.x,p[2]+oz-s.z)>6300)continue;
                    face(part.points.map(v=>cameraPoint(v[0]+ox,v[1],v[2]+oz)),part.rgb);
                }
                // Waterfall from Turtle Rock's mouth, with moving blue-white bands.
                const bx=ox-154,bz=oz+1886,by=surfaceAt(-420,1900);
                for(let j=0;j<12;j++) {
                    const y=by+12+(j*12+time*65)%150;
                    face([[bx-12,y,bz],[bx+12,y,bz],[bx+12,y+14,bz],[bx-12,y+14,bz]].map(v=>cameraPoint(...v)),j%3?[74,163,255]:[191,228,255]);
                }
                // Rising smoke and glowing ejecta, depth sorted with the terrain.
                for(let j=0;j<14;j++) {
                    const age=(time*.18+j/14)%1,y=1040+age*1000,r=60+age*140;
                    const x=ox+1600+age*260,z=oz+4900+Math.sin(j*2)*60;
                    face([[x-r,y-r,z],[x+r,y-r,z],[x+r*.7,y+r,z],[x-r*.7,y+r,z]].map(v=>cameraPoint(...v)),[99+age*55,91+age*65,99+age*65]);
                }
                for(let j=0;j<9;j++) {
                    const phase=(time+j*.63)%3,a=j*2.4,x=ox+1600+Math.cos(a)*phase*90,z=oz+4900+Math.sin(a)*phase*90,y=1030+360*phase-130*phase*phase;
                    face([[x-12,y,z],[x,y+26,z],[x+12,y,z]].map(v=>cameraPoint(...v)),[255,172,34]);
                }
            }
            if(flyby.age<8) {
                const u=flybyPosition(flyby),n=24;
                const ring=(r,y,a)=>cameraPoint(u.x+Math.cos(a)*r,u.y+y,u.z+Math.sin(a)*r);
                for(let i=0;i<n;i++) {
                    const a=i*TAU/n,b=(i+1)*TAU/n;
                    face([ring(70,0,a),ring(70,0,b),ring(28,14,b),ring(28,14,a)],[126,151,163]);
                    face([ring(70,0,a),ring(70,0,b),ring(30,-13,b),ring(30,-13,a)],[48,68,83]);
                    face([ring(28,14,a),ring(28,14,b),ring(0,32,0)],[75,193,196]);
                    if(i%2===0)face([ring(72,2,a+time),ring(72,2,a+.09+time),ring(72,-3,a+.09+time),ring(72,-3,a+time)],[150,255,126]);
                }
            }
            // Small cloud banks also move in perspective as the pilot climbs.
            for(let i=0;i<18;i++) {
                const x=Math.floor(s.x/10000)*10000+Math.sin(i*17)*8500,z=Math.floor(s.z/10000)*10000+Math.cos(i*23)*8500,y=1800+(i%4)*240;
                const p=cameraPoint(x,y,z);if(p.z<200)continue;const q=project(p),r=260*focal/p.z;
                ctx.fillStyle='#f3f8f132';ctx.beginPath();ctx.ellipse(q.x,q.y,r*2,r*.35,0,0,TAU);ctx.fill();
            }
            faces.sort((a,b)=>b.depth-a.depth); for(const f of faces) polygon(f.points,color(f.rgb,f.depth));
            drawDrone();
            if (s.speed>90) {
                ctx.strokeStyle=`rgba(228,247,255,${Math.min(.5,(s.speed-90)/250)})`;ctx.lineWidth=1;
                for(let i=0;i<24;i++){const a=i*2.399,r=((time*1.4+i*.17)%1)*Math.max(width,height)*.7;ctx.beginPath();ctx.moveTo(width/2+Math.cos(a)*r,height*.46+Math.sin(a)*r);ctx.lineTo(width/2+Math.cos(a)*(r+55),height*.46+Math.sin(a)*(r+55));ctx.stroke();}
            }
        }
        // Quadcopter seen from the chase camera: body, four arms, motors with spinning rotor discs,
        // landing skids, a camera gimbal and navigation lights; it tilts with the motion.
        function drawDrone() {
            const sc=clamp(width/900,.6,1.25), tf=state.tiltF, tr=state.tiltR;
            ctx.save(); ctx.translate(width*.5,height*.66); ctx.scale(sc,sc); ctx.rotate(tr*.9);
            const sq=.42+tf*.35; // forward tilt shows more of the top
            ctx.fillStyle='rgba(10,30,40,.25)'; ctx.beginPath(); ctx.ellipse(0,46,70,10,0,0,TAU); ctx.fill();
            const arms=[[-1,-1],[1,-1],[-1,1],[1,1]];
            for(const [ax,az] of arms){ // arms
                const x=ax*58, y=az*58*sq;
                ctx.strokeStyle='#2a3238'; ctx.lineWidth=7; ctx.lineCap='round'; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(x,y); ctx.stroke();
                ctx.strokeStyle='#4a565e'; ctx.lineWidth=3; ctx.stroke();
            }
            ctx.strokeStyle='#1d2328'; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(-26,20); ctx.lineTo(-30,40); ctx.lineTo(30,40); ctx.lineTo(26,20); ctx.moveTo(-34,40); ctx.lineTo(34,40); ctx.stroke();
            const body=ctx.createLinearGradient(0,-22*sq-10,0,22); body.addColorStop(0,'#f4f7f8'); body.addColorStop(.6,'#b9c4ca'); body.addColorStop(1,'#6c7a83');
            ctx.fillStyle=body; ctx.strokeStyle='#26323a'; ctx.lineWidth=1.5;
            ctx.beginPath(); ctx.moveTo(-24,-6); ctx.quadraticCurveTo(-26,-26*sq-8,0,-30*sq-8); ctx.quadraticCurveTo(26,-26*sq-8,24,-6); ctx.quadraticCurveTo(26,16,0,18); ctx.quadraticCurveTo(-26,16,-24,-6); ctx.closePath(); ctx.fill(); ctx.stroke();
            ctx.fillStyle='#1d2a33'; ctx.beginPath(); ctx.ellipse(0,-16*sq-2,9,5*sq+1,0,0,TAU); ctx.fill();
            ctx.fillStyle='#2b3138'; ctx.beginPath(); ctx.arc(0,22,7,0,TAU); ctx.fill(); ctx.fillStyle='#4fb6ff'; ctx.beginPath(); ctx.arc(0,22,3,0,TAU); ctx.fill();
            for(const [ax,az] of arms){ // motors and rotor blur
                const x=ax*58, y=az*58*sq;
                ctx.fillStyle='#20272c'; ctx.beginPath(); ctx.ellipse(x,y,8,6,0,0,TAU); ctx.fill();
                ctx.fillStyle='rgba(210,230,240,.22)'; ctx.beginPath(); ctx.ellipse(x,y-3,34,34*sq,0,0,TAU); ctx.fill();
                ctx.strokeStyle='rgba(230,245,255,.55)'; ctx.lineWidth=2;
                for(let b=0;b<2;b++){const a=time*38*(ax*az>0?1:-1)+b*Math.PI; ctx.beginPath(); ctx.moveTo(x-Math.cos(a)*32,y-3-Math.sin(a)*32*sq); ctx.lineTo(x+Math.cos(a)*32,y-3+Math.sin(a)*32*sq); ctx.stroke();}
                const lamp=az<0?(ax<0?'#ff4b4b':'#4bff7a'):'#ffffff', on=Math.sin(time*6+ax)>0;
                ctx.fillStyle=on?lamp:'#3a3f44'; ctx.beginPath(); ctx.arc(x,y+6,2.6,0,TAU); ctx.fill();
            }
            ctx.restore();
        }
        function hud() {
            const s=state, angle=Math.round(s.yaw*180/Math.PI)%360, direction=['N','NE','E','SE','S','SW','W','NW'][Math.round(angle/45)%8];
            reads.heading.textContent=`${String(angle).padStart(3,'0')}° ${direction}`;
            reads.speed.textContent=Math.round(Math.hypot(s.vx,s.vz)*3.6);
            reads.mach.textContent=Math.abs(s.vy)>2?`${s.vy>0?'▲':'▼'} ${Math.abs(s.vy).toFixed(1)} M/S`:Math.hypot(s.vx,s.vz)<2?'HOVER':'CRUISE';
            reads.altitude.textContent=Math.round(s.y);reads.clearance.textContent=`${Math.round(s.y-obstacleAt(s.x,s.z))} M AGL`;
            reads.distance.textContent=`${(s.distance/1000).toFixed(1)} KM`;
            reads.status.textContent=s.protected?'Газраас хамгаалж өндрийг барив':s.y>=CEILING?'Дээд өндөрт хүрлээ':flyby.age<8?'Нисдэг таваг ойрхон зөрж байна':s.vy>2?'Өгсөж байна':s.vy<-2?'Бууж байна':Math.hypot(s.vx,s.vz)<2?'Агаарт тогтож байна':'Нисэж байна';
        }
        function tick(now) {
            if(disposed) return;
            const dt=last?Math.min((now-last)/1000,.05):0;last=now;
            if(!paused&&!document.hidden&&!profile.open) {
                const held=key=>[...touch.values()].includes(key), key=(...codes)=>codes.some(c=>keys.has(c));
                step(state,{
                    forward:clamp(Number(key('KeyW')||held('fwd'))-Number(key('KeyS')||held('back'))+stick.y,-1,1),
                    turn:clamp(Number(key('KeyD')||held('right'))-Number(key('KeyA')||held('left'))+stick.x,-1,1),
                    strafe:Number(key('ArrowRight'))-Number(key('ArrowLeft')),
                    lift:Number(key('ArrowUp','KeyR')||held('up'))-Number(key('ArrowDown','KeyF')||held('down')),
                    boost:boost||key('ShiftLeft','ShiftRight')},dt);
                time+=dt; flyby.age+=dt; encounterClock+=dt;
                if(encounterClock>=22){flyby=createFlyby(state);encounterClock=0;}
            }
            if(!document.hidden) {drawWorld();if(now-hudTime>120){hud();hudTime=now;}}
            frame=requestAnimationFrame(tick);
        }
        // The small drone flies down the career route as the page scrolls; legs slide in once seen.
        const routeWrap=$('.ap-route-wrap');let reveal=null,followPending=false;
        if(routeWrap&&routeWrap.style&&typeof routeWrap.getBoundingClientRect==='function') {
            const follow=()=>{followPending=false;const r=routeWrap.getBoundingClientRect();routeWrap.style.setProperty('--p',clamp(((window.innerHeight||1)*.55-r.top)/Math.max(1,r.height),0,1).toFixed(4));};
            on(window,'scroll',()=>{if(!followPending){followPending=true;requestAnimationFrame(follow);}},{passive:true});
            on(window,'resize',follow);follow();
        }
        if(typeof IntersectionObserver==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            $('.ap-sections').classList.add('ap-reveal');
            reveal=new IntersectionObserver(entries=>entries.forEach(en=>{if(en.isIntersecting){en.target.classList.add('ap-in');reveal.unobserve(en.target);}}),{rootMargin:'0px 0px -8% 0px'});
            root.querySelectorAll('.ap-leg,.ap-project').forEach(el=>reveal.observe(el));
        }
        hud();frame=requestAnimationFrame(tick);
        root._airplaneCleanup=()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();reveal?.disconnect();events.abort();};
        on(window,'pagehide',e=>{if(!e.persisted)root._airplaneCleanup();});
    }
    window.ProfileTemplates=window.ProfileTemplates||{};
    window.ProfileTemplates.airplane={render,heightAt,surfaceAt,initialState,step,clipNear,profileHtml,sectionsHtml,careerList,aircraftFor,AIRCRAFT,CLEARANCE,CEILING,LANDMARKS,desertAt,volcanoHeight,obstacleAt,destination,createFlyby,flybyPosition,buildScenery};
}());
