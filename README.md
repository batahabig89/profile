# Developer Profile Page

A modern, code-themed profile page that displays personal information, skills, experience, and projects in a syntax-highlighted format.

## 🚀 Quick Start

### Option 1: Direct File Opening (Recommended)
Simply open `index.html` in your browser. The profile data is embedded directly in the JavaScript file, so no server is needed.

### Option 2: Local HTTP Server
If you prefer to use the separate JSON file approach:

1. **Start the server:**
   ```bash
   python3 server.py
   ```

2. **Open your browser:**
   - The server will automatically open `http://localhost:8000`
   - Or manually navigate to `http://localhost:8000`

3. **To use JSON file approach:**
   - Replace `script.js` with `script-server.js` in `index.html`
   - The server will serve the JSON file without CORS issues

## 📁 File Structure

```
profile_page/
├── index.html              # Main HTML file
├── styles.css              # All CSS styling
├── script.js               # JavaScript with embedded data (default)
├── script-server.js        # JavaScript that loads from JSON file
├── profile-data.json       # Profile data in JSON format
├── server.py              # Python HTTP server
└── README.md              # This file
```

## 🎨 Features

- **Code Editor Aesthetic**: Syntax highlighting with dark theme
- **Responsive Design**: Works on desktop and mobile
- **Dynamic Content**: Easy to update profile information
- **Multiple Data Sources**: Can use embedded data or JSON file
- **Professional Sections**:
  - Personal Information
  - Work Skills (Frontend, Backend, Database, Cloud, Mobile, DevOps)
  - Programming Languages
  - Education
  - Work Experience
  - Certifications
  - Projects
  - Languages Spoken
  - Profile Traits

## 🎭 Templates

Pick a template with the switcher at the bottom of the page (the choice is remembered),
or link to one directly with `?template=new-year` / `?template=code` / `?template=halloween` /
`?template=chess-halloween` / `?template=rubik` / `?template=tetris` / `?template=space` / `?template=airplane`. **New Year** is the default.
Every template renders the same `profile-data.json`.

- **Chess Halloween** (`templates/chess-halloween/`) — a green & white chess board where
  armoured Roman-style legions trade real chess moves: the white side (gods, angels, pegasi) at the
  bottom and the black side (Dracula, demons, witches) at the top. Idle black pieces hover and spin
  on brooms; idle white pieces get carried off on short flights by winged horses. Drag any piece
  onto any square — dropping it on an enemy piece fights and destroys it. Behind it all is a top-down
  strategy map: the light kingdom in daylight on the left, a ghost-ship island under night sky on the right.
- **Halloween** (`templates/halloween/`) — flying bats, Dracula, a pumpkin and a zombie.
  Sweep the cursor (or a finger) across the spider web in the top-right corner: each ring
  plays a bell note (Do Re Mi Fa Sol La Ti Do, from the corner outward) and the zombie and
  pumpkin dance.
  Sound is always on; browsers only start it after the first click/tap/key press on the page.
- **Code Editor** — the syntax-highlighted layout with the robot.

To add a template, register it in `TEMPLATES` in `script.js` and have its JS set
`window.ProfileTemplates.<name> = { render(data, rootElement) }`.

## 🔧 Customization

### To Update Profile Information:

**Method 1: Edit JavaScript file (script.js)**
- Open `script.js`
- Find the `profileData` object
- Update any information you want
- Save and refresh the browser

**Method 2: Edit JSON file (profile-data.json)**
- Open `profile-data.json`
- Update any information you want
- Save the file
- Use the server approach (`python3 server.py`)

### To Add New Sections:
1. Add the data structure to `profileData` (in script.js) or `profile-data.json`
2. Update the rendering functions in the JavaScript file
3. Add corresponding CSS styles if needed

## 🌐 Browser Compatibility

- Chrome (recommended)
- Firefox
- Safari
- Edge

## 📱 Mobile Support

The profile page is fully responsive and works on:
- Desktop computers
- Tablets
- Mobile phones

## 🛠️ Technical Details

- **HTML5**: Semantic markup
- **CSS3**: Modern styling with flexbox
- **Vanilla JavaScript**: No external dependencies
- **JSON**: Structured data format
- **Python**: Optional HTTP server

## 🚨 Troubleshooting

### "Error loading profile data" message:
- **If opening directly**: Use the embedded data version (script.js)
- **If using server**: Make sure `profile-data.json` exists and server is running
- **Check browser console**: Look for specific error messages

### Styling issues:
- Make sure `styles.css` is in the same directory as `index.html`
- Check that the CSS file is properly linked in the HTML

### Server issues:
- Make sure Python 3 is installed
- Check that port 8000 is not already in use
- Try a different port by editing `PORT = 8000` in `server.py`

## New Year / Eiffel template

Open `index.html?template=new-year` or select **New Year ❄️** in the template switcher.
This dependency-free Canvas scene shows a snow-buried garden at night: a fixed,
perspective-projected 3D Eiffel Tower (curved legs, double arches, three decks with an arcade
frieze, lantern and antenna) carrying exactly 10,000 individually positioned bulbs, a snowman,
snow-laden pines, fence, bushes and a small ger camp, string lights, and an orange municipal
snowplow that clears the road and throws a snow spray. The tower never rotates.

Two searchlights sit on the top deck and shine **down** onto the snow; snowflakes that
cross a beam light up. The aurora in the sky and the five-pointed star on the summit are
always on, whatever the light program does. Every now and then a small flying saucer
(the Tetris Arcade saucer) drifts across the far sky.

### New Year countdown

Above the tower the sky shows the time left until 1 January 00:00 in the viewer's local
time (`46 өдөр 04:09:51`). The last ten seconds count down in large numbers with a tick and
a flash of the tower. At midnight the celebration starts automatically for 90 seconds:
`ШИНЭ ОНЫ МЭНД ХҮРГЭЕ` with the new year, rapid salute volleys (including red/blue/gold),
the tower in salute mode, and the year labels in the header update. Then the countdown to
the following year begins. Preview it with `?template=new-year&nytest=15` (starts 15 seconds
before midnight).

### Snowball game

The snowman wears a Mongolian юүдэн малгай (funnel-shaped upturned brim, pointed blue silk
crown with gold seams, red knot and tassels). A pile of snowballs sits beside him and on the
right stands a Mongolian archery target (сур): a low wall of leather cylinders, three rows
high, with red cylinders in the middle. Press on the pile, pull back like a slingshot (a dotted
line shows the arc) and release. A short tap on the pile, or the `B` key with the scene focused,
lobs a snowball at the target. A hit knocks the struck cylinders (and those stacked above them)
flying; the column is restacked a few seconds later. Red cylinders score 50 with an
`УУХАЙ!` call, leather ones 25; a ball through a gap keeps flying. The snowman's head knocks
his hat off (+15), his body +5 and the reindeer +20 (it bolts away). The best score is kept per browser (`winterSnowballBest.v1`).

### Light program

Edit commands and press **Ажиллуулах** or Ctrl/Cmd+Enter. Commands are parsed, never
evaluated as JavaScript. Errors show (and highlight) their line and keep the last working
scene. Valid programs are saved locally under `winterEiffelLights.v2`.

```text
// Default show: effects play in order, the last one holds
effect tree salute gold aurora flag
duration 8          // seconds per effect, 2–60
loop off            // on = start again after the last effect
speed 1             // 0–5
brightness 1        // 0–2
snow 0.8            // 0–1
beams sweep         // sweep | fan | still | follow | off
beamcolor #cfe8ff
color auto          // or 1–8 hex colours, e.g. color #ffd58a #ff727d
```

Effects:

| effect | look |
| --- | --- |
| `tree` | New Year tree: green body, a gold garland spiralling around the 3D shaft, ornaments, a star on top |
| `salute` (`fireworks`) | ceremonial salute: rhythmic firework volleys from the tower and the plaza, the tower flashes on each burst |
| `gold` | golden tower with the hourly white sparkle |
| `aurora` | aurora curtains in the sky, the tower ripples green–blue–violet |
| `olympic` | 24-second Paris 2024 inspired show with luminous rings |
| `steady`, `twinkle`, `wave`, `pulse`, `chase`, `rainbow` | classic patterns |
| `flag` | Mongolian flag ceremony: a flagpole rises from the snow, the state flag (red–blue–red with a gold Soyombo) is hoisted while the tower fills with the flag colours from the ground up; the searchlights follow the flag and a red/blue/gold salute fires when it reaches the top |

`flag` ignores `color` so the flag colours stay correct; `rainbow` uses its own palette.
`beams follow` points one light at the snowplow and the other at the reindeer.
Each effect change crossfades over about a second. Presets apply immediately.

### Mongolian reindeer and music

A Mongolian reindeer (grey-brown coat, pale neck mane, palmate brow tine, felt saddle over
the shoulders and a red halter) never hangs still for long: it gently gallops from one patch
of sky to another. **Click the reindeer** and sleigh bells ring, aurora sprays from its hooves,
the reindeer melts into the light and reappears somewhere else a moment later.
Click/tap empty sky to send it galloping there. Arrow keys move it toward a nearby
destination; Enter/Space crosses the scene. Swiping to scroll on mobile does not trigger a flight.

During a user-directed flight the chorus of "Jingle Bells" (J. L. Pierpont, 1857, public
domain) plays at 108 BPM with sleigh bells, synthesized with Web Audio, and the tower
switches to `wave`, `chase`, `twinkle`, `pulse` on successive beats. Arrival stops the
music and restores the program. The music button mutes audio while keeping the rhythm.
Pause and hidden tabs stop sound and movement; reduced-motion preferences start paused.
No external images, sound files or autoplay are used.

Rendering notes: static scenery and ironwork are cached per resize; the 10,000 bulbs are
written into one pixel buffer per frame and bloomed with a downscaled copy.

### Profile introduction

Under the scene a profile introduction (a Цасан өвгөн / Grandfather Frost avatar in a blue
Mongolian deel with white-grey hair and beard, wearing a Mongolian юүдэн малгай (upturned black
brim with gold edge, pointed blue silk crown, red knot and tassels), holding a snowflake staff,
drawn as inline SVG; nickname, title, summary, location, years of
experience, experience timeline, skills, projects, education, certifications, languages and
tools) sits on frosted-glass cards. A small herd of reindeer gallops across the section on
two canvases, some behind the cards (seen through the glass) and some in front of them.
The nickname turns into the full name when the pointer is on it; the surname stays
blurred until the pointer comes close to it (on touch: first tap shows the name, second tap the
surname, both hide again after 8 seconds). Keyboard focus shows the name with the surname blurred.
Email and phone stay blurred until hovered (first tap reveals them on touch screens).

Behind the cards the section is painted as a night valley: snowy mountains, a steaming hot
spring (`♨ ХАЛУУН РАШААН`) and the river flowing from it that never freezes (moving water
streaks and steam), spruces along both edges, and at the bottom an open snow field with a
red sleigh full of gifts and a lantern, decorated spruces and the galloping reindeer.
The spring and the sleigh are placed from the measured card layout so they stay visible.
The herd and the valley only animate while the section is on screen.

The "Paris 2024" preset button was removed; `effect olympic` still works from the editor.

Validation: `node --test tests/new-year.test.cjs`.

## Space template

Open `index.html?template=space` or select **Space 🪐**. Everything is drawn on Canvas/SVG, with no
external assets.

Layout: on wide screens (over 1100px) the three-body sky takes the left 3/5 and the Earth lab the right
2/5, side by side; the lab then uses a tall layout (wall screen on top, ring in the middle, console,
people and tanks at the bottom). On tablets and phones the two are stacked; tablets get the wide lab
layout, phones the tall one.

- **Three-body sky (3D)** — three large suns (granulated photosphere, sunspots, limb darkening,
  corona streamers, prominences) start on the Chenciner–Montgomery figure-eight orbit. The
  simulation is 3D (leapfrog, light softening) and seen through a slowly circling perspective camera:
  suns pass in front of and behind each other, the far ones smaller, dimmer and warmer, their glows
  mixing where they overlap. Drag any sun and throw it — it flies away (with some out-of-plane
  motion) and the others keep orbiting. **∞ 8 дүрс** restores the figure-eight.
- **Close, fast orbits** — when two suns come very close, a glowing bridge of gas flows between them
  (mass transfer) and tidal friction drags them together. If they touch they **merge** in a luminous
  red nova, and the merged star swells over a few seconds into a **red supergiant** (Betelgeuse is
  thought to be possibly such a merger product): huge, pulsing, losing dusty gas and dimming under a
  dust veil. Its core then collapses into a supernova with a butterfly-shaped nebula, and a new sun
  forms. **⚡ Ойрын тойрог** sets two suns into a tight, fast binary to watch it happen.
- **James Webb and Voyager 1** — the James Webb Space Telescope hovers in the upper left as a real
  3D model (18 slightly concave gold hexagonal mirror segments with specular glints, the secondary
  mirror on three struts, the five-layer sunshield, the bus and solar array). Drag it to turn it round
  and see it from any side; it coasts with inertia and settles back into a slow turn, while Voyager 1 drifts slowly across the sky (big
  high-gain dish, ten-sided bus with the golden record, magnetometer boom, RTG boom, science platform,
  plasma-wave antennas). Click Webb and it flashes an infrared shot; click Voyager and the golden record
  glints as it sends «Сайн уу, сансар!». Both are drawn locally on Canvas.
- **Black hole** — event horizon shadow (`Үзэгдлийн хаяа`), photon ring, Doppler-bright accretion
  disk with its far side lensed over the top, lensed background stars, a sagging spacetime grid.
  A sun dragged close to it is captured and spirals in **in 3D in the disk plane**: it stays round,
  disappears behind the shadow and comes round in front, shrinking, reddening (gravitational redshift)
  and fading at the horizon while its torn-off gas winds into a luminous spiral; then a supernova with
  a butterfly nebula kicks every surviving body (the butterfly effect) and a new sun ignites.
- **Junkyard** — a curved scrap planet with heaps of tyres, pipes, gears, barrels, old screens, a
  wrecked rocket and a `ХОГИЙН ЦЭГ` sign. On the right, two original hand-built robots (riveted
  boiler bodies, telescopic necks, one big lens eye) play table tennis on a level salvaged deck plate.
  The table is a slab of wrecked starship hull (`NX-17`, scorch marks, a broken corner) propped on a
  barrel and a stack of tyres, with a bent-pipe chain-link net and an old screen as the scoreboard.
  Their eyes follow the ball, they swing red paddles, and every few rallies one misses, the ball
  bounces away, the score changes and the other serves. Click a robot and it waves and beeps.
  (Inspired by the look of hand-drawn adventure games, not a copy of any game character.)
- **Earth lab (separate section)** — an underground high-energy lab: ceiling pipes and cable trays,
  an observation window into the 27 km tunnel where beam pulses race away, a whiteboard
  (`E = mc²`, `p + p → X + …`, `√s = 13.6 TeV` and a small Feynman diagram), server racks with
  blinking LEDs, steaming liquid-helium tanks, hazard stripes round the detector, a rotating amber
  beacon and a `BEAM ON` lamp that light up during a run. A scientist starts the run at the console
  while an assistant with a tablet watches. Colliding hydrogen bunches release an **X boson**; the
  wall screen shows the event display of the last collision and an invariant-mass histogram whose
  purple X peak grows with every collision until `X · 5σ НЭЭЛТ!`. The boson makes the test chamber
  weightless (**Жингүйдэл**: objects and both scientists float) or pulls everything in
  (**Хэт таталцал**). It never mixes with the three-body sky.
- **Pilot dossier** — the introduction is written as a spacecraft pilot's ID: nickname, call sign
  (`BATAHA-1`), rank (title), base (location), status (`● Нисэж буй · <current employer>`), flight
  experience (years · missions · discoveries = projects), licences (certifications), specialisation
  (summary) and comms (spoken languages), with mission patches, stats, a barcode and an ID serial.
  Email and phone stay blurred until hovered.
- **Flight log** — the Earth (Туршлага) panel shows the career as *Нислэгийн түүх*, a time strip with
  one coloured segment per employer (the current one pulsing), and *Нислэгийн тэмдэглэл*, numbered
  missions `МИСС-01…` newest first with dates, duration, station (company), role, notes and status
  (`● Нисэж буй` / `✓ Газардсан`).
- **Profile as a planetary system** — under the pilot dossier the
  introduction is a small solar system drawn on Canvas. The star in the middle is rendered like the
  three suns above (granulation, sunspots, corona, prominences) with the nickname and title on it.
  The five sections are real-looking planets on tilted Keplerian orbits (inner ~40 s, outer ~3.5 min),
  lit on the side facing the star and passing in front of and behind it:
  All eight planets are there, in their real order: **Буд** (Mercury, grey and cratered) and
  **Сугар** (Venus, creamy clouds) inside Earth's orbit, and **Тэнгэрийн ван** (Uranus, pale cyan with a
  faint ring standing almost upright) between Saturn and Neptune — these three are decorative and have
  no section. All planets orbit the same way (clockwise on screen); Venus, Uranus and Saturn turn on
  their axes the other way (Venus and Uranus really do; for Saturn it is this page's design).
  **Дэлхий** = Туршлага (oceans, continents, drifting clouds, atmosphere), **Ангараг** = Боловсрол,
  **Бархасбадь** = Ур чадвар (bands, Great Red Spot, faint ring), **Санчир** = Төслүүд (banded
  globe with a full ring system and the Cassini gap) and **Далайн ван** = Холбоо.
  Each planet carries its section's items as moons. Click a planet (or use the keyboard; they are
  tabs): it grows, slows down, its moon orbits expand and the moons grow and show their names, and
  the section opens in the side panel. Earth shows one real Moon (the current job) and artificial
  satellites (earlier jobs); Saturn's moons are the projects, Jupiter's the skill groups.
  Behind it all: an animated starfield with nebulae, a spiral galaxy and an original capital ship with
  blue ion engines that cruises, charges its drive and jumps to lightspeed.

Validation: `node --test tests/space.test.cjs`.

## Drone template

Open `index.html?template=airplane` or choose **Drone 🚁** in the template switcher.
The first screen is split: a dependency-free Canvas drone flight over Mongolian
landscapes (turtle rock, gers, river, desert dunes, volcano) fills two thirds,
and the profile introduction fills the remaining third. Scrolling down shows work
experience (timeline), skills, projects, education, certificates and languages.

- The quadcopter hovers in place and can **climb or descend anywhere**:
  **↑ / R** up, **↓ / F** down. **W S** forward/back, **A D** turn through 360°,
  **← →** strafe sideways. Hold **Shift** or toggle **Хурд** for faster flight.
- On-screen pads (movement + Өгсөх/Буух) work with mouse and touch; mouse drag on
  the scene also steers. Keys steer only while the flight view has focus, so the
  page scrolls normally otherwise.
- **P** or **Түр зогсоох** pauses; **Эхнээс нь** resets; **Нисэх орчин** jumps to a landmark.
- Terrain protection looks ahead and keeps at least 60 m above ground, trees and
  landmarks. Maximum altitude is 3,000 m. The HUD shows speed, vertical rate,
  heading, altitude, clearance and distance.
- The intro shows the nickname only; email and phone stay blurred until hovered.
- Work experience is a **flight route**: each job is a waypoint with its own
  aircraft icon, oldest to newest (hot-air balloon, biplane, propeller plane,
  glider, helicopter, airliner, jet), and the current job is the drone. A small
  drone travels down the dashed route as you scroll; the intro's recent jobs link
  to their waypoints. Skills, projects (hangar bays), education and languages
  carry matching aviation icons.
- Reduced-motion users start paused. Hidden tabs suspend movement; losing focus
  clears held controls. On narrow screens the flight, intro and sections stack.

Validation: `node --test tests/airplane.test.cjs`. Clearance while descending,
hover/lift/strafe, ceiling, mesh interpolation, near-plane clipping, profile
escaping and the render/control lifecycle have automated coverage.
