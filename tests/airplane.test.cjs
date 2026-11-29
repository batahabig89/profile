const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../templates/airplane/airplane.js'), 'utf8');
const sandbox = {window:{}};
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const api = sandbox.window.ProfileTemplates.airplane;

test('descending anywhere at full speed never breaks terrain clearance', () => {
    for (let heading = 0; heading < 8; heading++) {
        const s = api.initialState(); s.yaw = heading * Math.PI / 4;
        for (let i = 0; i < 8000; i++) {
            api.step(s, {forward: 1, turn: Math.sin(i / 400), lift: -1, boost: true}, 1 / 60);
            assert(s.y >= api.obstacleAt(s.x, s.z) + api.CLEARANCE - 1e-8);
            assert(Object.values(s).every(v => typeof v !== 'number' || Number.isFinite(v)));
        }
    }
});
test('drone hovers, climbs and descends in place, and flies forward or sideways', () => {
    const s = api.initialState(), y0 = s.y, x0 = s.x;
    for (let i = 0; i < 300; i++) api.step(s, {}, 1 / 60);
    assert(Math.abs(s.y - y0) < 1e-6); assert(s.speed < 1e-6); assert.equal(s.distance, 0);
    for (let i = 0; i < 300; i++) api.step(s, {lift: 1}, 1 / 60);
    assert(s.y > y0 + 120); assert(Math.hypot(s.x - x0, s.z) < 1e-6, 'pure lift does not drift');
    const high = s.y;
    for (let i = 0; i < 120; i++) api.step(s, {lift: -1}, 1 / 60);
    assert(s.y < high - 40);
    for (let i = 0; i < 300; i++) api.step(s, {}, 1 / 60);
    assert(Math.abs(s.vy) < .01, 'releasing lift holds altitude');
    for (let i = 0; i < 300; i++) api.step(s, {forward: 1}, 1 / 60);
    assert(s.z > 150 && Math.abs(s.x - x0) < 1e-6); assert(s.tiltF > .2);
    const cruise = s.speed;
    for (let i = 0; i < 300; i++) api.step(s, {forward: 1, boost: true}, 1 / 60);
    assert(s.speed > cruise * 2);
    const x = s.x;
    for (let i = 0; i < 600; i++) api.step(s, {strafe: 1}, 1 / 60);
    assert(s.x > x + 200);
    for (let i = 0; i < 600; i++) api.step(s, {turn: 1}, 1 / 60);
    assert(s.yaw > 0 && s.yaw < Math.PI * 2);
});
test('ceiling, oversized frame delta and 360 degree heading stay bounded', () => {
    const s = api.initialState(); s.y = api.CEILING - 1;
    api.step(s, {forward: 1, lift: 1, boost: true}, 1000);
    assert(s.distance < 10); assert(s.y <= api.CEILING);
    for (let i = 0; i < 10000; i++) api.step(s, {turn: -1, lift: 1, boost: true}, .05);
    assert.equal(s.y, api.CEILING); assert(s.yaw >= 0 && s.yaw < Math.PI * 2);
});
test('surface interpolation matches rendered coastal triangles', () => {
    for(let x=-2500;x<2500;x+=173) for(let z=-2000;z<2000;z+=191) {
        const gx=Math.floor(x/240)*240,gz=Math.floor(z/240)*240,u=(x-gx)/240,v=(z-gz)/240;
        const h=(dx,dz)=>Math.max(32,api.heightAt(gx+dx,gz+dz));
        const expected=u+v<=1?h(0,0)*(1-u-v)+h(240,0)*u+h(0,240)*v:h(240,240)*(u+v-1)+h(0,240)*(1-u)+h(240,0)*(1-v);
        assert(Math.abs(api.surfaceAt(x,z)-expected)<1e-9);
    }
});
test('near-plane clipping retains visible geometry without infinite projections', () => {
    const poly=api.clipNear([{x:-5,y:1,z:-10},{x:5,y:1,z:30},{x:0,y:5,z:30}]);
    assert.equal(poly.length,4);assert(poly.every(p=>p.z>=12&&Number.isFinite(p.x/p.z)));
    assert.equal(api.clipNear([{x:0,y:0,z:0},{x:1,y:0,z:1},{x:0,y:1,z:2}]).length,0);
});
test('profile intro and sections show nickname only and escape external data', () => {
    const data = {personalInfo: {nickname: '<pilot>', name: 'Private Name', email: 'a@b.c'},
        experience: [{company: 'Old & Co', role: 'Dev', duration: {start: '2015-01', end: '2018-06'}}, {company: '<Now>', role: 'Lead', duration: {start: '2020-03', end: 'Present'}}],
        projects: [{name: '<script>', description: 'A & B', url: 'javascript:alert(1)'}, {name: 'Site', url: 'https://example.com'}]};
    const intro = api.profileHtml(data), sections = api.sectionsHtml(data);
    assert(intro.includes('&lt;pilot&gt;')); assert(!(intro + sections).includes('Private Name'));
    assert(!sections.includes('<script>')); assert(sections.includes('A &amp; B')); assert(sections.includes('&lt;Now&gt;'));
    assert(!sections.includes('javascript:')); assert(sections.includes('href="https://example.com"'));
    assert(intro.includes('ap-secret') && intro.includes('href="#ap-exp"')); assert(sections.includes('id="ap-exp"'));
    const career = api.careerList(data.experience, new Date(2026, 10, 1));
    assert.equal(career[0].company, '<Now>'); assert(career[0].present); assert.equal(career[1].months, 41);
});
test('career route gives every job an aircraft icon, newest is the drone, intro links to the legs', () => {
    const experience = Array.from({length: 9}, (_, i) => ({company: 'C' + i, role: 'R' + i, duration: {start: `${2010 + i}-1`, end: i === 8 ? 'Present' : `${2011 + i}-1`}}));
    const data = {personalInfo: {nickname: 'x'}, experience}, html = api.sectionsHtml(data), intro = api.profileHtml(data);
    const career = api.careerList(experience, new Date(2026, 0, 1));
    assert.equal(api.aircraftFor(career, 0), 'drone'); assert.equal(api.aircraftFor(career, 8), 'balloon');
    assert.equal(api.aircraftFor(career, 1), 'balloon', 'route cycles when there are more jobs than aircraft');
    for (let i = 0; i < 9; i++) assert(html.includes(`id="ap-job-${i}"`));
    assert.equal((html.match(/class="ap-wp"/g) || []).length, 9);
    assert(html.includes(api.AIRCRAFT.drone[0]) && html.includes(api.AIRCRAFT.balloon[0]));
    assert(intro.includes('href="#ap-job-0"') && intro.includes('href="#ap-job-1"'));
    assert(!/<svg(?![^>]*aria-hidden="true")/.test(html + intro), 'decorative icons are hidden from screen readers');
});
test('renderer draws finite geometry and supports pause, reset, scroll-safe keys and cleanup', () => {
    const listeners=new Map();let raf,draws=0,cancelled=false;
    const context=new Proxy({}, {get:(_,key)=>key.startsWith('create')?()=>({addColorStop(){}}):(...args)=>{
        if(['moveTo','lineTo','arc','ellipse','fillRect','translate','scale','setTransform'].includes(key)) assert(args.filter(v=>typeof v==='number').every(Number.isFinite),key);
        if(key==='fill')draws++;
    },set:()=>true});
    function element(name) {return {name,tagName:'DIV',dataset:{},clientWidth:1280,clientHeight:800,
        addEventListener(type,fn){listeners.set(name+':'+type,fn);},setAttribute(){},focus(){},getContext(){return context;},
        contains(){return false;},setPointerCapture(){}};}
    const elements=new Map(),el=key=>{if(!elements.has(key))elements.set(key,element(key));return elements.get(key);};
    const readings=['heading','speed','mach','altitude','clearance','status','distance'].map(name=>{const e=el(name);e.dataset.read=name;return e;});
    const root=element('root');root.querySelector=el;el('.ap-destination select').tagName='SELECT';root.querySelectorAll=selector=>selector==='[data-read]'?readings:[];
    const window=element('window'),document=element('document');
    const env={window,document,AbortController,matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame:fn=>{raf=fn;return 1;},cancelAnimationFrame:()=>{cancelled=true;}};
    vm.createContext(env);vm.runInContext(source,env);env.window.ProfileTemplates.airplane.render({},root);
    raf(100);raf(120);assert(draws>100);assert.equal(el('speed').textContent,0);assert.equal(el('mach').textContent,'HOVER');
    const click=action=>listeners.get('root:click')({target:{closest:()=>({dataset:{action}})}});
    click('pause');raf(300);assert.equal(el('.ap-paused').hidden,false);
    click('reset');assert.equal(el('altitude').textContent,260);
    listeners.get('window:keydown')({code:'ArrowUp',target:{tagName:'CANVAS'},preventDefault(){throw new Error('keys must not be captured while the flight view is unfocused');}});
    root._airplaneCleanup();assert(cancelled);
});

test('landmark flyovers preserve clearance above turtle, gers and volcanic blocks', () => {
    for(const place of api.LANDMARKS)for(const offset of [0,18000,-18000]) {
        const s=api.destination(place.id,{x:offset,z:offset});
        for(let i=0;i<850;i++) {
            api.step(s,{forward:1,lift:-1,boost:true},1/60);
            assert(s.y>=api.obstacleAt(s.x,s.z)+api.CLEARANCE-1e-8,place.id);
        }
    }
    assert(api.obstacleAt(-420,1900)>api.surfaceAt(-420,1900)+200);
    assert(api.volcanoHeight(1600,4900)>800);
    assert(api.desertAt(2300,2700)>.99);
    assert(api.surfaceAt(700*Math.sin(1900/1900),1900)<60,'river remains water through the desert transition');
});
test('flyby crosses the flight path in world space and stays above scenery', () => {
    const s=api.destination('volcano',{x:0,z:0}),u=api.createFlyby(s);
    const first=api.flybyPosition(u);u.age=6;const last=api.flybyPosition(u);
    assert(first.x<s.x&&last.x>s.x);assert(last.z<first.z);
    for(let age=0;age<=8;age+=.1){u.age=age;const p=api.flybyPosition(u);assert(p.y>=api.obstacleAt(p.x,p.z)+139.99);}
    const before=api.flybyPosition(u);s.yaw=2;s.x+=1000;
    assert.deepEqual(api.flybyPosition(u),before,'a pilot turn does not teleport a spawned saucer');
});
test('cached landmark meshes have finite vertices and valid colors', () => {
    const mesh=api.buildScenery();assert(mesh.length>1000);
    for(const f of mesh){assert(f.points.length>=3);assert(f.points.flat().every(Number.isFinite));assert(f.rgb.every(v=>v>=0&&v<=255));}
});
