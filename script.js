/* Keep ?v= in sync with index.html (cache-bust on GitHub Pages) */
var ASSET_VER = '178';

// Selectable page templates. "code" is the built-in editor look; others load their own CSS/JS
// and register a renderer on window.ProfileTemplates[name].
var TEMPLATES = {
    code: { label: 'Code Editor' },
    'new-year': {
        label: 'New Year ❄️',
        css: 'templates/new-year/new-year.css',
        js: 'templates/new-year/new-year.js'
    },
    halloween: {
        label: 'Halloween 🎃',
        css: 'templates/halloween/halloween.css',
        js: 'templates/halloween/halloween.js'
    },
    'chess-halloween': {
        label: 'Chess Halloween ♞',
        css: 'templates/chess-halloween/chess-halloween.css',
        js: 'templates/chess-halloween/chess-halloween.js'
    },
    rubik: {
        label: 'Rubik Cube 🧊',
        css: 'templates/rubik/rubik.css',
        js: 'templates/rubik/rubik.js'
    },
    tetris: {
        label: 'Tetris Arcade 🕹️',
        css: 'templates/tetris/tetris.css',
        js: 'templates/tetris/tetris.js'
    },
    // hidden: kept for ?template=airplane but not offered in the switcher
    airplane: {
        label: 'Drone 🚁',
        hidden: true,
        css: 'templates/airplane/airplane.css',
        js: 'templates/airplane/airplane.js'
    },
    space: {
        label: 'Space 🪐',
        css: 'templates/space/space.css',
        js: 'templates/space/space.js'
    },
    robot: {
        label: 'Robot Lab 🤖',
        css: 'templates/robot/robot.css',
        js: 'templates/robot/robot.js'
    },
    xp: {
        label: 'Retro XP Desktop 🖥️',
        css: 'templates/xp/xp.css',
        js: 'templates/xp/xp.js'
    }
};
// Renamed when the default template changes, so earlier saved choices don't hide the new default
var TEMPLATE_STORAGE_KEY = 'profileTemplate.v6';

function getSelectedTemplate() {
    let name = new URLSearchParams(location.search).get('template');
    if (!name) {
        try {
            name = localStorage.getItem(TEMPLATE_STORAGE_KEY);
            if (TEMPLATES[name] && TEMPLATES[name].hidden) name = null;
        } catch (_) {
            /* storage blocked */
        }
    }
    return TEMPLATES[name] ? name : 'rubik';
}

var ACTIVE_TEMPLATE = getSelectedTemplate();
// Set immediately so the default layout is hidden before first paint
document.documentElement.setAttribute('data-template', ACTIVE_TEMPLATE);

function initTemplateSwitcher() {
    const select = document.getElementById('templateSelect');
    if (!select) return;
    const listed = Object.entries(TEMPLATES).filter(([name, t]) => !t.hidden || name === ACTIVE_TEMPLATE);
    select.innerHTML = listed
        .map(([name, t]) => `<option value="${name}">${t.label}</option>`)
        .join('');
    select.value = ACTIVE_TEMPLATE;
    select.addEventListener('change', () => {
        try {
            localStorage.setItem(TEMPLATE_STORAGE_KEY, select.value);
        } catch (_) {
            /* storage blocked — URL param still carries the choice */
        }
        const params = new URLSearchParams(location.search);
        params.set('template', select.value);
        location.search = params.toString();
    });

    // Custom dropdown (a native <select> list is always plain white and cannot be themed); the select stays as the source of truth
    const drop = document.createElement('div');
    drop.className = 'ts-drop';
    const dropBtn = document.createElement('button');
    dropBtn.type = 'button';
    dropBtn.className = 'ts-btn';
    dropBtn.setAttribute('aria-haspopup', 'listbox');
    dropBtn.setAttribute('aria-expanded', 'false');
    dropBtn.textContent = TEMPLATES[ACTIVE_TEMPLATE].label;
    const dropList = document.createElement('ul');
    dropList.className = 'ts-list';
    dropList.setAttribute('role', 'listbox');
    listed.forEach(([name, t]) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.dataset.value = name;
        li.setAttribute('aria-selected', String(name === ACTIVE_TEMPLATE));
        li.textContent = t.label;
        dropList.appendChild(li);
    });
    drop.append(dropBtn, dropList);
    select.after(drop);
    select.classList.add('ts-native');
    const setDrop = (open) => {
        drop.classList.toggle('open', open);
        dropBtn.setAttribute('aria-expanded', String(open));
    };
    dropBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setDrop(!drop.classList.contains('open'));
    });
    dropList.addEventListener('click', (e) => {
        const li = e.target.closest('li');
        if (!li) return;
        select.value = li.dataset.value;
        select.dispatchEvent(new Event('change'));
    });
    document.addEventListener('click', () => setDrop(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrop(false); });

    // Hamburger toggle for the compact phone layout; a tap anywhere else closes it
    const switcher = document.getElementById('templateSwitcher');
    const menuBtn = document.getElementById('templateMenuBtn');
    if (!switcher || !menuBtn) return;
    const setOpen = (open) => {
        switcher.classList.toggle('open', open);
        menuBtn.setAttribute('aria-expanded', String(open));
    };
    menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(!switcher.classList.contains('open'));
    });
    document.addEventListener('click', (e) => {
        if (!switcher.contains(e.target)) setOpen(false);
    });
}

function loadTemplateAssets(name) {
    const t = TEMPLATES[name];
    const withVer = (url) => url + '?v=' + ASSET_VER;
    const css = new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = withVer(t.css);
        link.onload = resolve;
        link.onerror = () => reject(new Error('Failed to load ' + t.css));
        const glass = document.getElementById('glassCss');
        if (glass) document.head.insertBefore(link, glass); else document.head.appendChild(link);
    });
    const js = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = withVer(t.js);
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load ' + t.js));
        document.body.appendChild(script);
    });
    return Promise.all([css, js]);
}

// Calculate age from birthdate
function calculateAge(birthdate) {
    const today = new Date();
    const birth = new Date(birthdate);
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
        age--;
    }
    
    return age;
}

// Load profile data from profile-data.json (single source of truth)
async function loadProfile() {
    try {
        const response = await fetch('profile-data.json?v=' + ASSET_VER, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        if (data.personalInfo.birthdate) {
            data.personalInfo.age = calculateAge(data.personalInfo.birthdate);
        }

        await renderProfile(data);
    } catch (error) {
        console.error('Could not load profile-data.json:', error);
        const message =
            'Could not load profile-data.json. Serve this folder over HTTP (e.g. npx serve) or open from GitHub Pages.';
        document.getElementById('leftPanel').innerHTML = `<div class="loading">${message}</div>`;
        document.getElementById('rightPanel').innerHTML = `<div class="loading">${message}</div>`;
        document.getElementById('pageTitle').textContent = 'Profile — load error';
        document.getElementById('profileName').textContent = 'Profile';
        document.getElementById('profileTitle').textContent = 'Load error';
    }
}

// Project animations for every workplace (project-art.js). Templates that place them in their own job cards do so;
// for the others the art is added to the card that names the company. 3D canvases (humanoid robot) start here.
function addProjectArt(data, root) {
    const PA = window.ProjectArt;
    if (!PA || !root) return;
    if (!root.querySelector('.pa')) {
        const leaves = [...root.querySelectorAll('b,strong,em,span,small,h3,h4,h5,h6,p,div,li,a')].filter(n => !n.closest('svg,canvas,button,select,nav,header,.template-switcher') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()));
        for (const [company, d] of Object.entries(data.careerDetails || {})) {
            if (!d || !d.art) continue;
            const hit = leaves.find(n => n.textContent.includes(company));
            const card = hit && (hit.closest('li,article,[class*="card"],[class*="job"],[class*="exp"],[class*="quest"],[class*="campaign"]') || hit.parentElement);
            if (card && !card.querySelector('.pa') && !card.querySelector('[class*="card"] [class*="card"]')) card.insertAdjacentHTML('beforeend', PA.html(d.art, 'pa-auto'));
        }
    }
    PA.mount(root);
}

async function renderProfile(data) {
    if (ACTIVE_TEMPLATE !== 'code') {
        try {
            await loadTemplateAssets(ACTIVE_TEMPLATE);
            if (window.ProjectArt) window.ProjectArt.data = data;
            window.ProfileTemplates[ACTIVE_TEMPLATE].render(data, document.getElementById('templateRoot'));
            addProjectArt(data, document.getElementById('templateRoot'));
            updatePageTitle(data);
            return;
        } catch (error) {
            console.error('Template "' + ACTIVE_TEMPLATE + '" failed, falling back to code template:', error);
            ACTIVE_TEMPLATE = 'code';
            document.documentElement.setAttribute('data-template', 'code');
        }
    }
    renderLeftPanel(data);
    renderRightPanel(data);
    if (typeof window.initCppEditor === 'function') window.initCppEditor(data, document.getElementById('cppPanel'));
    initCodeSide();
    initNameReveal(document.querySelector('.container'));
    updatePageTitle(data);
}

function updatePageTitle(data) {
    // Update page title
    // Every template hides the surname, so the tab title uses the nickname
    const shownName = data.personalInfo.nickname || data.personalInfo.name;
    document.getElementById('pageTitle').textContent = `${shownName} - ${data.personalInfo.title}`;
    
    // Update footer name and title
    const profileName = document.getElementById('profileName');
    profileName.innerHTML = nameRevealMarkup(data.personalInfo, true);
    initNameReveal(profileName);
    document.getElementById('profileTitle').textContent = data.personalInfo.title;
}

// ---------- Nickname / full name (shared by every template) ----------
// Shows the nickname; the full name fades in when the pointer comes within NAME_NEAR_PX (or on a tap),
// and the surname stays blurred until it is hovered (or tapped a second time).
var NAME_NEAR_PX = 140;
var NAME_TAP_HOLD_MS = 8000;
var IS_TOUCH = !!(window.matchMedia && window.matchMedia('(hover: none)').matches);

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// `inline` swaps the text in place instead of reserving room for the full name (used inside code lines)
function nameRevealMarkup(info, inline) {
    const parts = String(info.name || '').trim().split(/\s+/);
    const last = parts.length > 1 ? parts.pop() : '';
    const nick = info.nickname || parts[0] || '';
    return `<span class="name-swap${inline ? ' name-swap-inline' : ''}" tabindex="0" aria-label="${escapeHtml(nick)}">` +
        `<span class="name-nick" aria-hidden="true">${escapeHtml(nick)}</span>` +
        `<span class="name-full" aria-hidden="true">${escapeHtml(parts.join(' '))}` +
        (last ? ` <span class="name-last">${escapeHtml(last)}</span>` : '') +
        `</span></span>`;
}

function initNameReveal(root) {
    root.querySelectorAll('.name-swap').forEach((el) => {
        let timer = null;
        el.addEventListener('click', () => {
            if (!IS_TOUCH) return;
            if (el.classList.contains('name-near')) el.classList.add('name-revealed');
            el.classList.add('name-near');
            clearTimeout(timer);
            timer = setTimeout(() => el.classList.remove('name-near', 'name-revealed'), NAME_TAP_HOLD_MS);
        });
    });
}

window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    document.querySelectorAll('.name-swap').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
        const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
        el.classList.toggle('name-near', Math.sqrt(dx * dx + dy * dy) < NAME_NEAR_PX);
    });
}, { passive: true });

function profileImageSrc(url) {
    if (!url || /^https?:\/\//i.test(url)) return url;
    const sep = url.indexOf('?') >= 0 ? '&' : '?';
    return url + sep + 'v=' + ASSET_VER;
}

// ── Code Editor template: tidy sidebar + readable sections (experience first, oldest → now) ──
const pvEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pvChips = (arr, cls = '') => (arr || []).map((t) => `<span class="pv-chip ${cls}">${pvEsc(t)}</span>`).join('');
const pvSplit = (arr) => (arr || []).join(', ').split(/,\s*/).map((s) => s.trim()).filter(Boolean);
function pvHead(id, comment, title, sub) {
    return `<div class="pv-head" id="${id}"><span class="comment">// ${comment}</span><span class="pv-title">${title}</span>${sub ? `<span class="pv-sub">${sub}</span>` : ''}</div>`;
}

// Right column of the Code Editor template: «Алгоритм» (profile flowchart) and «C++ playground» share one sticky column.
function initCodeSide() {
    const side = document.getElementById('codeSide');
    if (!side || side.dataset.ready) return;
    side.dataset.ready = '1';
    const root = document.documentElement, key = 'codeSideTab';
    const show = (tab, save = true) => {
        side.dataset.side = tab;
        side.querySelectorAll('[data-side-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sideTab === tab)));
        if (save) { try { localStorage.setItem(key, tab); } catch (e) { /* private mode */ } }
    };
    side.querySelector('.code-side-tabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-side-tab]');
        if (!b) return;
        if (b.dataset.sideTab === 'cpp' && root.classList.contains('cpp-closed')) document.querySelector('.cpp-launcher')?.click();   // reopen a closed playground
        show(b.dataset.sideTab);
    });
    // closing the playground (its ✕) brings the algorithm back
    new MutationObserver(() => { if (root.classList.contains('cpp-closed') && side.dataset.side === 'cpp') show('flow'); }).observe(root, { attributes: true, attributeFilter: ['class'] });
    let saved = null;
    try { saved = localStorage.getItem(key); } catch (e) { /* private mode */ }
    show(saved === 'cpp' && !root.classList.contains('cpp-closed') ? 'cpp' : 'flow', false);
}

function renderLeftPanel(data) {
    const info = data.personalInfo;
    document.getElementById('leftPanel').innerHTML = `
        <div class="profile-section">
            <img src="${profileImageSrc('assets/anonymous-hoodie.svg')}" alt="Anonymous hacker in a hoodie" class="profile-img">
            <div class="username"><span class="keyword">public</span> ${nameRevealMarkup(info, true)}</div>
            <div class="pv-role">${pvEsc(info.title)}</div>
        </div>
        <div class="pv-block" id="code-info">
            <div class="pv-block-title">// contact</div>
            <dl class="pv-kv">
                <dt>email</dt><dd><a class="pv-secret" href="mailto:${pvEsc(info.email)}" title="Хулганаа аваачиж харна"><span>${pvEsc(info.email)}</span></a></dd>
                <dt>phone</dt><dd><a class="pv-secret" href="tel:${pvEsc(String(info.phone || '').replace(/\s+/g, ''))}" title="Хулганаа аваачиж харна"><span>${pvEsc(info.phone)}</span></a></dd>
                <dt>location</dt><dd>${pvEsc((info.location || []).slice(0, 2).join(', '))}</dd>
                ${info.age != null ? `<dt>age</dt><dd>${pvEsc(info.age)}</dd>` : ''}
                <dt>license</dt><dd>${info.vehicleLicense ? 'yes' : 'no'}</dd>
            </dl>
            <div class="pv-chips">${pvChips(data.profileTraits, 'pv-chip-teal')}</div>
        </div>
        <div class="pv-block"><div class="pv-block-title">// platforms</div><div class="pv-chips">${pvChips(data.platforms.primary)}${pvChips(data.platforms.secondary, 'pv-chip-dim')}</div></div>
        <div class="pv-block"><div class="pv-block-title">// languages</div><div class="pv-chips">${pvChips(pvSplit(data.programmingLanguages))}</div></div>
        <div class="pv-block"><div class="pv-block-title">// tools</div><div class="pv-chips">${pvChips(pvSplit(data.tools), 'pv-chip-dim')}</div></div>
        <div class="pv-block"><div class="pv-block-title">// spoken</div><dl class="pv-kv">${Object.entries(data.spokenLanguages || {}).map(([l, lv]) => `<dt>${pvEsc(l)}</dt><dd>${pvEsc(lv)}</dd>`).join('')}</dl></div>
    `;
}

function renderRightPanel(data) {
    const summaryHTML = data.summary.lines.map((line) => `<div class="comment">/// ${pvEsc(line)}</div>`).join('');
    const getProjectIcon = (project) => {
        if (project.icon) return project.icon;
        const name = project.name.toLowerCase();
        if (name.includes('tax') || name.includes('gov')) return '🏛️';
        if (name.includes('simple') || name.includes('fintech')) return '💰';
        if (name.includes('burtgel') || name.includes('ehalamj')) return '📋';
        if (name.includes('app') || name.includes('mobile')) return '📱';
        return '💻';
    };
    const jobCount = window.CareerTimeline ? window.CareerTimeline.items(data).length : (data.experience || []).length;
    document.getElementById('rightPanel').innerHTML = `
        <div class="pv-main">
            <div class="pv-summary" id="code-summary"><div class="comment">/// &lt;summary&gt;</div>${summaryHTML}</div>

            <section class="pv-section">
                ${pvHead('code-experience', 'experience', 'Хийсэн ажлын дараалал', `2010 → одоо · ${jobCount} байгууллага, төсөл`)}
                <div class="career"><div class="timeline" id="pvTimeline"></div></div>
            </section>

            <section class="pv-section">
                ${pvHead('code-education', 'education', 'Боловсрол')}
                <div class="pv-grid pv-grid-2">
                    ${(data.education || []).map((e) => `<div class="pv-card"><div class="pv-card-ico">🎓</div><div><h4>${pvEsc(e.field)}</h4><p>${pvEsc(e.level)} · ${pvEsc(e.institution)}</p><div class="pv-meta">${pvEsc(e.date)}${e.GPA ? ` · GPA ${pvEsc(e.GPA)}` : ''}</div></div></div>`).join('')}
                </div>
                ${data.certifications && data.certifications.length ? `<div class="pv-certs" id="code-certifications"><span class="comment">// certifications</span>${data.certifications.map((c) => `<span class="pv-chip pv-chip-violet">${pvEsc(c.name)} · ${pvEsc(c.issuer)} ${pvEsc(c.date)}</span>`).join('')}</div>` : ''}
            </section>

            ${data.projects && data.projects.length ? `<section class="pv-section">
                ${pvHead('code-projects', 'projects', 'Бусад төслүүд', `${data.projects.length} систем · нэвтэрсэн`)}
                <div class="pv-grid pv-grid-3">
                    ${data.projects.map((p) => `<a class="pv-card pv-project" href="${pvEsc(p.url)}" target="_blank" rel="noopener"><div class="pv-card-ico">${getProjectIcon(p)}</div><div><h4>${pvEsc(p.name)}</h4><p>${pvEsc(p.description)}</p><div class="pv-chips">${pvChips(p.technologies, 'pv-chip-dim')}</div></div></a>`).join('')}
                </div>
            </section>` : ''}

            <section class="pv-section" id="code-skills">
                ${pvHead('code-skills-head', 'skills', 'Ур чадвар')}
                <div class="pv-skills">${Object.entries(data.workSkills || {}).map(([k, list]) => `<div class="pv-skill-row"><span class="pv-skill-k">${pvEsc(k)}</span><div class="pv-chips">${pvChips(list)}</div></div>`).join('')}</div>
            </section>
        </div>
    `;
    if (window.CareerTimeline) window.CareerTimeline.render(document.getElementById('pvTimeline'), data);
    if (typeof window.renderFlowDiagram === 'function') window.renderFlowDiagram(data, document.getElementById('flowCol'));
}

// Robot eye tracking functionality
function initRobotEyeTracking() {
    // Wait a bit for DOM to be fully loaded
    setTimeout(() => {
        const robotContainer = document.getElementById('robotContainer');
        const leftEye = document.querySelector('.left-eye');
        const rightEye = document.querySelector('.right-eye');
        const leftPupil = document.querySelector('.left-eye .robot-pupil');
        const rightPupil = document.querySelector('.right-eye .robot-pupil');
        
        console.log('Robot elements found:', {
            robotContainer: !!robotContainer,
            leftEye: !!leftEye,
            rightEye: !!rightEye,
            leftPupil: !!leftPupil,
            rightPupil: !!rightPupil
        });
        
        if (!robotContainer || !leftEye || !rightEye || !leftPupil || !rightPupil) {
            console.log('Robot elements not found, retrying...');
            setTimeout(initRobotEyeTracking, 1000);
            return;
        }
        
        let isTracking = false;
        let blinkTimeout;
        
        // Get robot position
        function getRobotPosition() {
            const rect = robotContainer.getBoundingClientRect();
            return {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2
            };
        }
        
        // Calculate eye movement based on mouse position
        function updateEyePosition(mouseX, mouseY) {
            if (window.robotFiring) return;   // eyes are locked on a laser target
            const robotPos = getRobotPosition();
            const deltaX = mouseX - robotPos.x;
            const deltaY = mouseY - robotPos.y;
            const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
            
            // Limit eye movement range
            const maxDistance = 300;
            const limitedDistance = Math.min(distance, maxDistance);
            const ratio = limitedDistance / maxDistance;
            
            // Calculate eye movement (limited to eye boundaries)
            const eyeMoveX = distance > 0 ? (deltaX / distance) * ratio * 4 : 0; // Max 4px movement
            const eyeMoveY = distance > 0 ? (deltaY / distance) * ratio * 3 : 0; // Max 3px movement
            
            // Apply movement to pupils
            leftPupil.style.transform = `translate(calc(-50% + ${eyeMoveX}px), calc(-50% + ${eyeMoveY}px))`;
            rightPupil.style.transform = `translate(calc(-50% + ${eyeMoveX}px), calc(-50% + ${eyeMoveY}px))`;
            
            // Calculate arm movement based on mouse position
            updateArmPosition(mouseX, mouseY, robotPos);
            
            console.log('Eye tracking:', { mouseX, mouseY, robotPos, deltaX, deltaY, eyeMoveX, eyeMoveY });
        }
        
        // Calculate arm movement based on mouse position
        function updateArmPosition(mouseX, mouseY, robotPos) {
            const leftArm = document.querySelector('.left-arm');
            const rightArm = document.querySelector('.right-arm');
            
            console.log('Arm elements found:', { leftArm: !!leftArm, rightArm: !!rightArm });
            
            if (!leftArm || !rightArm) return;
            
            const deltaX = mouseX - robotPos.x;
            const deltaY = mouseY - robotPos.y;
            const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
            
            if (distance > 0) {
                // Calculate angle for arm pointing (more direct pointing)
                const angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI);
                
                // Convert angle to arm rotation - arms can point upward and downward
                // Left arm points more directly at mouse (can rotate upward)
                const leftArmAngle = Math.max(-120, Math.min(120, angle - 45));
                // Right arm points more directly at mouse (can rotate upward)
                const rightArmAngle = Math.max(-120, Math.min(120, angle - 135));
                
                // Apply rotation to arms with smooth transition
                leftArm.style.transform = `rotate(${leftArmAngle}deg)`;
                rightArm.style.transform = `rotate(${rightArmAngle}deg)`;
                
                console.log('Arm tracking applied:', { 
                    angle, 
                    leftArmAngle, 
                    rightArmAngle, 
                    deltaX, 
                    deltaY,
                    leftArmTransform: leftArm.style.transform,
                    rightArmTransform: rightArm.style.transform
                });
            }
        }
        
        // Blink animation
        function blink() {
            leftEye.classList.add('tracking');
            rightEye.classList.add('tracking');
            
            setTimeout(() => {
                leftEye.classList.remove('tracking');
                rightEye.classList.remove('tracking');
            }, 300);
        }
        
        // Mouse move event
        document.addEventListener('mousemove', (e) => {
            if (!isTracking) {
                isTracking = true;
                console.log('Started tracking mouse');
                // Random blink when starting to track
                if (Math.random() < 0.3) {
                    setTimeout(blink, 500);
                }
            }
            
            updateEyePosition(e.clientX, e.clientY);
            
            // Clear existing blink timeout
            clearTimeout(blinkTimeout);
            
            // Random blink during tracking
            if (Math.random() < 0.001) { // Very low probability for natural blinking
                blinkTimeout = setTimeout(blink, Math.random() * 2000);
            }
        });
        
        // Continuous arm tracking - arms always point to mouse even when not moving
        let lastMouseX = 0;
        let lastMouseY = 0;
        
        // Track mouse position continuously
        document.addEventListener('mousemove', (e) => {
            lastMouseX = e.clientX;
            lastMouseY = e.clientY;
        });
        
        // Update arms every 100ms to ensure they always point to mouse
        setInterval(() => {
            if (lastMouseX !== 0 || lastMouseY !== 0) {
                const robotPos = getRobotPosition();
                updateArmPosition(lastMouseX, lastMouseY, robotPos);
            }
        }, 100);
        
        // Mouse leave event - reset eyes and arms to center
        document.addEventListener('mouseleave', () => {
            isTracking = false;
            console.log('Stopped tracking mouse');
            leftPupil.style.transform = 'translate(-50%, -50%)';
            rightPupil.style.transform = 'translate(-50%, -50%)';
            
            // Reset arms to default position
            const leftArm = document.querySelector('.left-arm');
            const rightArm = document.querySelector('.right-arm');
            if (leftArm && rightArm) {
                leftArm.style.transform = 'rotate(0deg)';
                rightArm.style.transform = 'rotate(0deg)';
            }
        });
        
        // Periodic blink when not tracking
        setInterval(() => {
            if (!isTracking && Math.random() < 0.1) {
                blink();
            }
        }, 3000);
        
        console.log('Robot eye tracking initialized successfully');
    }, 500);
}

function initRobotDraggable() {
    const robotContainer = document.getElementById('robotContainer');
    if (!robotContainer) return;

    let dragging = false;
    let dragPointerId = null;
    let startClientX = 0;
    let startClientY = 0;
    let startLeft = 0;
    let startTop = 0;
    let startTime = 0;
    let maxMove = 0;

    function clampPosition(left, top) {
        const margin = 8;
        const w = robotContainer.offsetWidth;
        const h = robotContainer.offsetHeight;
        const maxL = Math.max(margin, window.innerWidth - w - margin);
        const maxT = Math.max(margin, window.innerHeight - h - margin);
        return {
            left: Math.min(Math.max(margin, left), maxL),
            top: Math.min(Math.max(margin, top), maxT)
        };
    }

    function applyPosition(left, top) {
        const c = clampPosition(left, top);
        robotContainer.style.right = 'auto';
        robotContainer.style.left = `${c.left}px`;
        robotContainer.style.top = `${c.top}px`;
    }

    robotContainer.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragging = true;
        dragPointerId = e.pointerId;
        robotContainer.classList.add('robot-dragging');
        const rect = robotContainer.getBoundingClientRect();
        startClientX = e.clientX;
        startClientY = e.clientY;
        startLeft = rect.left;
        startTop = rect.top;
        startTime = performance.now();
        maxMove = 0;
        applyPosition(startLeft, startTop);
        robotContainer.setPointerCapture(e.pointerId);
        e.preventDefault();
    });

    robotContainer.addEventListener('pointermove', (e) => {
        if (!dragging || e.pointerId !== dragPointerId) return;
        const dx = e.clientX - startClientX;
        const dy = e.clientY - startClientY;
        maxMove = Math.max(maxMove, Math.hypot(dx, dy));
        applyPosition(startLeft + dx, startTop + dy);
    });

    function endDrag(e) {
        if (!dragging || (e && e.pointerId !== dragPointerId)) return;
        dragging = false;
        dragPointerId = null;
        robotContainer.classList.remove('robot-dragging');
        // a tap (no real drag) fires the eye lasers
        if (e && e.type === 'pointerup' && maxMove < 6 && performance.now() - startTime < 500 &&
            typeof window.fireRobotLaser === 'function') {
            window.fireRobotLaser();
        }
        if (e) {
            try {
                robotContainer.releasePointerCapture(e.pointerId);
            } catch (_) {
                /* already released */
            }
        }
    }

    robotContainer.addEventListener('pointerup', endDrag);
    robotContainer.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', () => {
        if (dragging) return;
        const rect = robotContainer.getBoundingClientRect();
        applyPosition(rect.left, rect.top);
    });
}

// Load profile when page loads
document.addEventListener('DOMContentLoaded', () => {
    initTemplateSwitcher();
    loadProfile();
    if (ACTIVE_TEMPLATE === 'code') {
        initRobotEyeTracking();
        initRobotDraggable();
    }
});
