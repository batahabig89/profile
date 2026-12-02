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
├── glass.css               # Shared Apple-style glass layer (loads after every template's CSS)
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
`?template=chess-halloween` / `?template=rubik` / `?template=tetris` / `?template=space` / `?template=robot` / `?template=xp` (`?template=airplane` is hidden from the switcher). **Rubik Cube** is the default.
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

## Robot Lab template

Open `index.html?template=robot` or choose **Robot Lab 🤖** in the template switcher.
The first screen is split: the left two thirds hold the robot simulation and its
console (log / pseudo-code / prompt / STM32 code), the right third is the profile
introduction; the rest of the profile (build log, skills, projects, education)
scrolls below. On narrower screens the console moves under the maze, and on phones
everything stacks. The four simulations are the maze robot, the Mecanum robot, the
robot arm and the Mega Sumo robot (tabs at the top; `#mecanum` / `#arm` / `#sumo` open one directly).

**Maze robot** (micromouse rules, cells of 9 cm, robot fits a 5×5 cm square):

- **🎲 Шинэ maze** — random maze (DFS recursive backtracker + extra openings for
  several routes). Start in a corner with walls on three sides; the goal is the
  central 2×2 with a single entrance. The seed is shown.
- **Хэмжээ** — width × height, any whole number from 5 to 20 each way (default 10×10).
- **Goal** — drag the 2×2 goal block (or tap it, then tap a cell) to move it anywhere
  except over the start or the cell above it; **Төвд буцаах** puts it back. Moving it
  rebuilds the walls to the standard goal shape and starts a fresh trial.
- **Wall rules** (classic micromouse): the goal is an open 2×2 — no wall touches its
  centre post — with a single entrance; every other post touches at least one wall, so
  no other open 2×2 exists; every cell is reachable. New mazes never create a second
  open 2×2, and moving the goal opens the new block, closes its rim except one door,
  fills the old open area with a random wall and reconnects anything cut off.
- **Finding the goal** — the robot is never told where a moved goal is. It drives to
  unvisited cells of 2×2 blocks that could still be the goal (blocks with a sensed inner
  wall are ruled out) and recognises the goal when all four inner sides of a block are
  seen open. With the goal in the centre it heads there by the rules and confirms it
  the same way.
- **① Судлах · замаа санах** — search run: the robot senses front/left/right walls,
  stores them in memory and steps toward the lowest flood-fill value (unknown walls
  are assumed open). After reaching the goal it keeps searching wherever a shortcut
  could still exist: it compares the best route through known walls with the best
  route assuming unknown walls are open, and visits the nearest unexplored cell on
  that optimistic route. When the two are equal, further search is unnecessary
  (unexplored cells are skipped) and it returns to start along known corridors.
- **② Богино зам** — Dijkstra over (cell, heading) with straight-run acceleration and
  turn costs, compared with plain BFS (fewest cells); it reports whether the route is
  proven shortest against unexplored cells.
- **③ Хурдан гүйлт** — speed run along that route with SAFE or FAST motion profiles.
- **▶ Эхлүүлэх · 3 оролдлого** — the full programme: search, then a second search (or
  a SAFE run when the route is already proven), then a FAST run. Each attempt is timed
  from leaving start to entering the goal; the total maze time is shown too.
- The console shows every step as a timestamped **log**, as the **pseudo-code** of the
  running algorithm with the current lines highlighted, or as a **prompt**-style stream
  (SYSTEM / SENSOR / MEMORY / PLAN / INSTRUCTION / RESULT).
- **STM32 · C** tab: copyable demo firmware for an STM32F411 (HAL / CubeMX) shown in
  an editor view with line numbers and syntax colours — `main.c` (state machine and
  attempt timing), `timer.c` (TIM6 1 kHz loop, DWT microseconds, run stopwatch),
  `motor.c` (TB6612FNG PWM, encoders, speed PID), `sensors.c` (IR walls via ADC),
  `gyro.c` (MPU-6050 yaw rate / acceleration), `motion.c` (trapezoidal profile, gyro
  heading hold and turns, slip limit), `maze.c` (flood fill and known shortest path).
  Copy one file or all; ⤢ expands the editor.
- Playback speed 1×–10×, pause, and toggles for real walls and flood values.

Validation: `node --test tests/robot.test.cjs`.

**Mecanum robot** (second tab, `templates/robot/mecanum.js`, loaded the first time the tab
is opened; `#mecanum` in the URL opens it directly):

- **Default scene** (8 × 7 m, 42 s): the robot climbs the bridge ramp, crosses the deck,
  comes down, passes the white wall with the **Mona Lisa**, then goes exactly once round
  the Ø50 cm object (⭕ on by default) facing it, and drives on through ⚑3 to the goal.
- **🖼 Paintings**: a wall can carry the Mona Lisa (30 × 42 cm, in a gilded frame) on one
  face — wall inspector: «🖼 Мона Лиза хөрөг» on/off, «⇄ Зургийг нөгөө талд». While the
  robot is within 1.4 m in front of it, the name «Мона Лиза» · Леонардо да Винчи · 1503–1519
  appears over the painting in 3D and on the 2D plan, and the log notes it once per pass.
  The painting is drawn in code (a simplified rendering of the public-domain portrait) and
  textured onto the wall in perspective; it is hidden when seen from behind the wall.
- **Robot** (🤖 group at the top) — ■ square base with four mecanum wheels (X
  configuration) or ▲ equilateral triangle with three omni wheels (kiwi drive).
  **Тэнхлэгийн өргөн** is the distance between the wheels (20–100 cm), **Дугуйн
  диаметр** the wheel diameter (5–20 cm); slider or number box. Wheels are drawn as
  cylinders with rollers — 45° rollers for mecanum, cross rollers for omni — outside
  the chassis, and they spin with the motors. Motors are limited to
  250 rpm and 25 rad/s² per wheel; inverse kinematics drive the wheels and forward
  kinematics (least squares) give the motion actually achieved.
- **Field** up to 10 × 10 m with draggable objects (double-click or R rotates, Delete
  removes): bridge 4 × 1 m (1 m ramp up to 40 cm, 2 m flat, 1 m down — its sides are
  drop edges), Ø30 cm pillars, 2 m × 10 cm walls (up to 10), and ⚑ checkpoints 1–5 —
  the route is bent to pass exactly through them in number order and the robot drives
  through without stopping (logged as it passes).
- **Route** — ✏ draw it with the mouse from start to goal; set the total time, the start
  heading and the goal heading. The robot picks the cruise speed that fits the time;
  when the time is too short it is not rushed — the time is stretched (and the ⏱ box
  updated) so it runs at about 70 % of v_max. It follows the line with pure pursuit and
  only stops at the goal, facing the goal heading.
- **View** — the 3D view fills the canvas area by default (robot with its wheels, lidar
  and 70 cm ToF mast; bridge, pillars and walls at their real heights; metre ticks and
  the field size along the edges). Drag empty ground to orbit, wheel or ＋/－ to zoom,
  ⌖ to follow the robot, ⟲ to reset. **3D + План** shows the plan next to it.
- **🗺 Mapping · План засах** (or the console's Mapping tab) opens the top-down 2D plan in
  a large window for editing: draw the route, add / move / delete objects, set angles
  with the knobs, optionally over the lidar occupancy grid and ToF edges. Wheel or
  ＋/－/⤢ Бүтэн to zoom, drag empty ground to pan, ✕ or Esc to close; the 3D view
  behind it updates live.
- **◯ Round object** (Ø50 cm, 40 cm high) — drag it anywhere; sensors, mapping and the
  safety layer see it. **⭕** is a switch on the object (toolbar, or the buttons when it
  is selected): on, the route gets exactly one 360° loop round it, spliced in where the
  route passes closest and rejoining the route afterwards; off (⭕ again or ✕), the route
  is straight again. The drawn route itself is never replaced, so it stays editable and
  the loop follows when the object or the route moves. Radius = 25 cm + robot + 15 cm;
  ⭕ picks the side that leaves most directly, ⟲ / ⟳ force a direction.
- **Route editing** — the drawn route is simplified to a few bend points (squares): drag
  one to reshape the path, grab the line anywhere to add a new bend point there, and
  double-click a point to remove it; the green square is the start, the flag the goal.
- **Heading while driving** — the robot faces the direction of travel; while orbiting it
  keeps its front on the object; on a bridge it drives straight along the deck (never
  crosswise); over the last 0.6 m before the goal it turns smoothly to the goal heading
  and then holds the point while it settles.
- **Toolbar** — two compact rows of icon buttons with tooltips: robot (■ / ▲, ↔ axle
  width, ⌀ wheel diameter), task (▭ field size, ⏱ time, 🟢 start and 🏁 goal heading),
  control (✏️ draw, ▶ run, 🎮 test, ⏹ stop), add objects (🌉 ⬤ ▬ ⚑) and options (🛡
  safety, 📡 sensor rays, ⏩ speed). View controls (🗺 mapping, 3D, ◫ split, ⌖ follow,
  ＋ － ⟲) float over the 3D view so the field gets the space.
- **Editing** — click to select, drag to move (grab areas are measured in screen pixels,
  the item under the pointer is outlined and the coordinates are shown while dragging).
  A selected waypoint, the robot, the goal, a wall or the bridge shows a ring with a ●
  knob: drag it around to set the heading / rotation (15° steps, Shift for 1°).
- **Test mode** — on-screen joystick and buttons (forward/back, strafe left/right,
  rotate in place) or W/S, A/D, Q/E.
- **Sensors** — 360° lidar (120 rays, 20 cm high), IR on four sides, front/back
  ultrasonic cones, and a ToF on a 70 cm mast at the front pointing 45° down (0.99 m on
  a flat floor); a sudden jump in its range marks an edge, a ramp changes it smoothly.
- **Ramp pose** — the chassis lies on its wheels: a plane through the ground height under every
  wheel (lifted so none sinks in) gives height, pitch and roll, so with the front axle on the
  ramp and the rear on the floor the robot tilts along the slope.
- **Wheel close-up** — a collapsible panel above the profile (in the 3D view's corner when the
  simulation runs on its own): the robot from above with each wheel's turning
  (green forward / red back, rpm), the 45° push of the Mecanum rollers and the resulting motion
  in plain words (forward, sideways, diagonal, turning on the spot).
- **Safety** (toggle) — every obstacle in reach limits the speed towards it to what the
  wheels can still brake, so the robot slows and slides along instead of hitting; the
  ToF edge blocks forward motion. With safety off it can bump into things or drive off
  the bridge.
- **Console** — log (events + 2 Hz telemetry: pose, height, pitch, body velocity, rpm
  and angular acceleration of every wheel), pseudo-code (route, safety, kinematics,
  mapping, joystick), Mapping (10 cm occupancy grid from the lidar, ToF edges) and
  copyable STM32F407 firmware: 4 motors with encoders and PID, mecanum/omni kinematics,
  IR / ultrasonic / VL53L1X ToF, RPLIDAR A1, joystick + buttons, safety and path
  following.

Validation: `node --test tests/mecanum.test.cjs`.

**Robot arm** (third tab, `templates/robot/arm.js`, `#arm` opens it directly) — a KUKA-style
arm that writes notes on a sheet of paper, in 3D and in a separate 2D view:

- **Axes** 3 (base, shoulder, elbow), 4 (+ wrist, keeps the pen vertical) or 5 (+ wrist
  roll, sets the pen along each stroke). Link lengths L1…L4 are editable (40–500 mm); the
  default follows a KUKA KR arm — A1 height : upper arm : forearm : wrist ≈ 0.71 : 1 : 0.92 :
  0.16 plus a 70 mm pen holder. 🔗 keeps that ratio when one length changes, **K** restores it.
- **Paper** A4 or A3, portrait or landscape (⤾), placed in front of the robot inside its
  reach; the reach circle is drawn on the table and a warning says how much longer the
  links must be when the far corner is out of reach.
- **Script** — **Mongolian script** (default, Noto Sans Mongolian): vertical columns, top to
  bottom, columns left to right; Cyrillic typed into it is transliterated letter by letter
  (approximate — type in Mongolian script for the exact spelling). **Кир** switches to
  Cyrillic cursive (Bad Script, with Ө/Ү).
- **Writing order** — each column/line is rendered to a bitmap and thinned (Zhang–Suen).
  Every connected part of a word becomes **one continuous pen stroke**: a tree from its
  first point, walked depth-first so the teeth/hooks are drawn out and back (as a hand
  does) and the branch that goes furthest is drawn last. Small separate parts (dots,
  accents) are drawn right after the letter they belong to — a letter is never left half
  done and finished after the word.
- **Motion planning** — every stroke and pen-up hop is resampled at 0.25 mm; the speed
  profile is limited by the path curvature (v²κ ≤ a), by each joint's speed and
  acceleration through the IK, then forward/backward acceleration passes and a
  min-filter + box-filter give a jerk-limited S-curve that starts and stops at rest.
  Pen-up hops have rounded corners. Pen 40 mm/s, hops 140 mm/s, lift 50 mm/s.
- **Control (no hobby PWM servos)** — every joint axis has an MT6835 21-bit magnetic
  absolute encoder. A 1 kHz loop runs computed torque + **LQR** per joint, state
  [∫e, e, ė]: τ = Ĵ(q)(q̈ref − K·x) + friction + gravity, K from the discrete Riccati
  equation (Q = diag(ω⁶, ω⁴, ω²), ω = 2π·25 Hz). While holding still it blends to a soft
  6 Hz design (integral kept in acceleration units, so the switch is bumpless) — no
  chatter on the last encoder count. The model in the controller is 10 % off on purpose;
  the following error stays at a few µm. Joints are drives in torque mode (BLDC + FOC +
  harmonic drive 101:1); ⏹ returns home on a smooth path, 🎚 jog moves joints to slider
  targets with speed/acceleration limits.
- **Masses** — links are hollow rectangular aluminium tubes (size scales with L2), mass =
  section × length × density (ρ editable, 2700 kg/m³ for 6061); motor and pen masses are
  editable in the **Масс · LQR** tab, which lists every link and motor, the inertia each
  joint moves, gravity torque at home, peak torque while writing and the weight carried.
- **Views** — 3D: drag to orbit, wheel / ＋ － to zoom, ⬒ top view, 📐 shows the angle
  sensors (green arc + reading on every axis), joint torque (orange arc) and link speed
  arrows (elbow, wrist, pen); ◫ switches 3D + 2D / 3D / 2D. 2D: the sheet from above with
  the text still to be written (grey), the next hop (dashed), the ink of the real pen tip
  (blue), 🎯 follows the pen, wheel zoom, drag to pan.
- **HUD** — progress, pen speed, following error, encoder counts and angles, joint speed
  ω and torque τ, elbow/wrist/pen speeds.
- **Console** — log, Масс · LQR, pseudo-code (text → strokes, planner, 1 kHz control,
  LQR design, IK) and the STM32H743 firmware in tabs: `main.c` (init, sensor check, 1 kHz
  control interrupt, UART stroke commands), `robot_arm.h`, `kinematics.c`, `dynamics.c`,
  `lqr.c`, `planner.c`, `mt6835.c` (SPI + CRC8 encoders), `pen_hx711.c` (pen force load
  cell, ~0.8 N on the paper), `can_drive.c` (CAN-FD torque set-points, SYNC, faults).

Docked panels: in Robot Lab the Mecanum 2D plan, the Mecanum wheel close-up and the Robot arm
2D sheet sit in the profile column above «Bataha»; each has its own – / ▢ button to collapse or
expand it (remembered per panel). The console's enlarge/shrink button is bright yellow and the
start / play buttons (▶ maze run, ▶ route, ▶ write) are green.

Icon buttons in the Mecanum and Robot arm toolbars show a short explanation as soon as
the pointer (or keyboard focus) is on them.

Validation: `node --test tests/arm.test.cjs`.

**Mega Sumo** (fourth tab, `templates/robot/sumo.js`, `#sumo` opens it directly) — two standard autonomous
Mega Sumo robots on a top-down Ø1.5 m dohyo (black, 5 cm white rim):

- **Robots** — 20 × 20 cm, 3 kg, a pair of rubber wheels Ø4 × 4 cm, 40 kg magnetic down-force, front blade.
  Maxon DC motors at 12 000 rpm no-load, 1 or 2 per wheel; stall torque, driver current limit, magnet and μ
  are editable. **⚙ gear** (1–8, the nearest z1:z2 pair is shown), **★** picks the gear that crosses fastest.
- **200 ms target** — the HUD checks the no-load top speed v₀ = ω₀/G·r against 1.5 m / 0.2 s = 7.5 m/s and the
  time from standstill edge to edge (1.3 m) and over the full 1.5 m. **🏁** runs that crossing in the simulation
  (it then cannot stop before the far edge — the stopping distance is logged). The **Мотор · Араа** console tab
  compares gear ratios (v₀, acceleration, times, peak current and power, stopping distance), the stall torque
  needed for 200 ms and the grip bound μ·(m + magnet)·g with and without the magnet.
- **Sensors** — IR distance sensors on three sides (front-left, front-centre, front-right, left, right; 0.8 m,
  2 ms response modelled as a 2 ms delay), white-line sensors under the four corners (latched at the 10 kHz
  physics rate, like an ADC analog-watchdog interrupt), wheel encoders, gyro and accelerometer.
- **Physics** (10 kHz) — DC motor line τ = M_s·(u − ω/ω₀) with current limit, wheel inertia with the rotor
  reflected through the gear, friction circle per wheel (μ·N/2), rolling resistance, square-vs-square contact
  with a penalty spring; a front blade under a side/back face takes 35 % of that robot's grip (front to front:
  the lower blade, chosen per match, takes 12 %). A robot is out when its centre leaves the dohyo.
- **Control** (1 kHz, per robot) — **PID** on each wheel's speed, or **LQR** on body speed and yaw rate
  (x = [∫e, e], gains from the discrete Riccati equation) → force → torque → duty with back-EMF feed-forward,
  traction and current limits. Odometry: gyro heading, encoder speed fused with the accelerometer (only the
  accelerometer while touching, since the wheels slip in a push), corrected each time a corner first sees the rim.
- **IMU (ICM-42688)** — used like the mini-sumo firmware: each gyro has its own offset, measured in the first
  0.5 s of the 5 s wait while the motors are off and the robot stands still, then subtracted. Pitch / roll by a
  complementary filter (the wheels' own acceleration is taken out first, the accelerometer is trusted only near
  1 g), so a blade under a side or the back is felt as a tilt (lifted > 8° for 40 ms). A hit is acceleration the
  wheels did not make (> 3 g) with the attacker's direction; our own hard braking is not taken for one.
  The HUD shows pitch / roll (⛏ when lifted), the last hit and the measured gyro bias.
- **Tactics** — Шууд дайралт (charge), Ирмэг тойрох (circle near the rim, attack from the side), 8 / ∞ зайлалт
  (lemniscate, dodge an approaching robot), Хажуугаас (arc to the flank), Матадор (wait, dodge, push from the side).
  Common rules: 5 s start delay, rim → back off and turn, **lifted → get off the blade and turn 90° away by the
  gyro**, opponent in front → attack (full push while touching, otherwise braking in time for the rim from
  odometry), **hit from the side or the back with nothing in view → turn by the gyro to face the attacker**,
  side sensor → **turn 90° to it by the gyro** (slows down near the target, ±4°); the flank opening arc ends at 64°
  by the gyro instead of after a fixed time.
- **🧪** runs every tactic against every tactic from four start poses (100 bouts, headless) and shows the win
  matrix and a ranking. Playback 0.02×–1×, IR beams 📡 and the robot's own pose estimate 👻.
- **Console** — log (state changes with the sensor readings that caused them, contacts, blade, 40 Hz telemetry),
  pseudo-code (current lines highlighted) and STM32G474 firmware generated from the current settings:
  `sumo.h`, `main.c`, `motor.c` (DRV8701, 20 kHz PWM, encoders, current), `sensors.c` (IR pulse width, line
  analog watchdog), `imu.c` (ICM-42688: calibration, tilt, lift, hits), `odometry.c`, `control.c` (PID, LQR, Riccati), `tactics.c`, `log.c` (1 kHz binary frames).
  The speed chart v(t) with the 200 ms and 7.5 m/s guides sits in the profile column.

Validation: `node --test tests/sumo.test.cjs`.

## Retro XP Desktop template

`?template=xp` — an XP-style desktop (own icons and window chrome; no third-party logos or images).
The wallpaper is the Rubik template's animated sky and blocky world — the turtle rock with its
waterfall, the river, the ger, the bear, horses, sheep, goats and a camel moving about — reused from
`rubik.js` (`initSpace(..., {instant: true})`); CSS hills show until it has loaded. Windows open from the desktop icons, can be dragged by the title bar,
minimised to the taskbar, maximised (double-click the title) and closed.

- **Миний профайл, Туршлага, Төслүүд, Ур чадвар** — the profile as explorer-like windows;
  experience shows the project art of every workplace. Email and phone stay blurred.
- **Мина хайгч** — 9×9 / 10 mines: the first click is always safe, flood fill, flags (right click or
  long press), opening a satisfied number opens its neighbours, mine counter and timer.
- **Тооны машин (BX-82)** — pocket calculator: immediate execution, %, √, ±, memory (MC MR M+ M−),
  10-digit LCD with exponent overflow, keyboard input.
- **LED Могой** — snake on a 28×16 LED board (glowing dots), arrows / WASD / on-screen pad, no walls (it
  comes back in on the opposite side), only its own body ends the game, speeds up as it grows,
  best score remembered.
- **Голограм** — a projector on the right with a rotating translucent panel; the profile scrolls on it.
- **start** — full-screen matrix, green on black. Left: the same introduction and career story in
  Mongolian script (Noto Sans Mongolian, converted from the Cyrillic text by rules — an approximation
  of the classical spelling), kept **vertical**: every sentence is a column written top to bottom and
  the row of columns glides from right to left without blinking. Right: the Cyrillic text crawls from
  the bottom up into space on a tilted plane. Esc or ✕ closes it.

Validation: `node --test tests/xp.test.cjs`.

## Glass design (all templates)

`glass.css` is one shared layer picked from five explored variants (light liquid glass, dark
vibrancy, tinted glass, chrome-only glass, layered depth) and mixed into one:

- **Floating controls** (the template switcher, segmented tabs): smoky liquid glass with a light
  top edge; the chosen item is a white pill.
- **Content panels** (profile cards, consoles, HUDs): dark translucent glass that stays readable
  over any scene; numbers sit in darker wells.
- Each template keeps its own fonts, art and colours; glass is only added where it helps
  reading — scenes, games, simulations and the XP windows are left as they are.
- Robot Lab keeps its layout and button colours (sky = selected, green = start, yellow =
  enlarge); its panels become floating glass and the simulation picker one segmented control.
- `script.js` inserts each template stylesheet *before* `glass.css`, so glass rules win with
  the same selector. Template classes are prefixed with `:where(html[data-template="…"])`
  (zero specificity), so the template's own stronger rules still apply.
- Code Editor: email and phone are now blurred until hovered/tapped, like the other templates.
  The phone menu button (☰) shows its three lines again.

## Project art (all templates)

`project-art.js` + `project-art.css` hold one small animation per workplace, chosen by `art`
in `profile-data.json` (`careerDetails` and `extraExperience`): TV-tower lights (Micromagic),
Robocon robot (MUST), e-gov form (ITZONE), city lights 60 % → 100 % (CEO), smart gate
(ITC GOV), microservices (Simple Fintech), a **3D humanoid robot** that waves and can be
dragged round (Egune), the **UB Card card reader** (a card taps, the screen shows ₮500 ✓),
and a kiosk with automated tests (Golomt Bank). The Code Editor timeline, Space, Drone,
Robot Lab, Halloween, Chess, Tetris place them in their own job cards (with the UB Card
project in the list); other templates get them next to the card that names the company.
Job numbering (МИСС-0N, MX-0N, «Ангар 0N», v8.0) was removed from Space, Drone and Robot Lab.

## Drone template

Hidden from the template switcher; still available at `index.html?template=airplane`.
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
