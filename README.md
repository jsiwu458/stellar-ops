# Stellar Ops

A starship-operations-style ambient display for a spare monitor, a wall screen or a kiosk, driven by
**real astronomy** and live space data: the sky over your location, the ISS, the Sun and space
weather from NOAA and NASA, and NASA's Deep Space Network talking to spacecraft.
Plain HTML/CSS/JS — no build step, no install, no account. Works offline (live feeds are optional).

**[Download the latest release](https://github.com/jsiwu458/stellar-ops/releases/latest)** and see
[Quick start](#quick-start) · Version 2.1.2 · [CHANGELOG.md](CHANGELOG.md) · development and releases:
[CONTRIBUTING.md](CONTRIBUTING.md)

![Stellar Ops cycling through its six screens: operations, stellar cartography, main engineering, long range sensors, ship schematic and deep space comms](demo.webp)

| 01 · OPERATIONS | 02 · STELLAR CARTOGRAPHY |
| --- | --- |
| ![Operations](preview.webp) | ![Cartography](preview-cartography.webp) |

| 03 · MAIN ENGINEERING (sample telemetry) | 04 · LONG RANGE SENSORS |
| --- | --- |
| ![Engineering](preview-engineering.webp) | ![Sensors](preview-sensors.webp) |

| 05 · SHIP SCHEMATIC | 06 · DEEP SPACE COMMS |
| --- | --- |
| ![Schematic](preview-schematic.webp) | ![Comms](preview-comms.webp) |

Demo and screenshots taken on 8 December 2026 with live data; the demo shows a few seconds of each
screen. The clock is set to an evening in Vienna with `?t=2026-12-14T18:30:00Z`; DEEP SPACE COMMS
shows the live time. The ENGINEERING telemetry is sample data, not a real computer.

Screens rotate automatically (default every 5 minutes, configurable or off).

## Quick start

**You need** a current browser (tested with Chromium and Firefox; Chrome, Edge and Brave should
work too) and, optionally, Python 3.8 or newer for the local helper.

1. Download the latest release from the *Releases* page and unpack it (or clone the repository).
2. Start it:
   - **Linux:** `./run.sh` opens it fullscreen.
   - **Windows:** double-click `run.bat`.
   - **macOS or anywhere with Python:** `python3 helper/stellar_helper.py --open`.
   - **No Python:** open `index.html` in the browser.
3. Press **S** and set your location.

**Tested on** Linux with Chromium and Firefox. `run.bat` on Windows and macOS have not been tested yet; reports
are welcome. Details and options follow under *Run*.

## Run

- **Recommended:** start the local helper, then open the address it prints:

  ```bash
  python3 helper/stellar_helper.py --open
  ```

  It serves the display at `http://127.0.0.1:47827/` with all features, including live
  ENGINEERING telemetry. Stop it with **Ctrl+C**. Needs only Python 3; `psutil` is optional.
- **Kiosk:** `./run.sh` (Linux) or `run.bat` (Windows, Chrome or Edge) start the helper, wait for
  it and open the display fullscreen. Exit with **Alt+F4**; the helper then exits after ~3 minutes.
  Example with settings: `./run.sh "lat=48.21&lon=16.37&name=VIENNA"`.
- **Without Python:** open `index.html` directly. Everything works except live ENGINEERING
  telemetry (and DSN Comms only if NASA's feed is not blocked by the browser).
- Press **F** for fullscreen. Settings are stored per address: if you switch from the file to the
  helper address, set your location once more.

## Keys

| Key | Action |
| --- | --- |
| `M` | Toggle activity level: **calm** ↔ **busy** |
| `S` | Configuration (location, 12/24h, units, dimming, feeds) |
| `F` | Fullscreen |
| `Y` | Toggle a manual **yellow alert** (stays until cancelled) |
| `R` | Toggle a manual **red alert** (stays until cancelled) |
| `G` | Stand down: cancel the manual alert (condition green) |
| `A` | Trigger a short simulated yellow alert (test) |
| `1`–`6` | Jump to screen |
| `N` | Next screen |
| `P` | Toggle low-power mode |
| `W` | Toggle *keep screen awake* |

Settings are stored in the browser. They can also be passed in the URL:
`?lat=..&lon=..&name=..&mode=busy|calm&clock=12|24&units=metric|imperial&dim=auto|on|off&feeds=0|1&rotate=<minutes, 0=off>&helper=0|1&power=normal|low&wake=0|1&screen=bridge|cartography|engineering|sensors|schematic|comms`
`&t=2026-12-14T22:00:00Z` freezes the start time (handy for previewing a night sky).

## What's real

Computed locally (offline), validated against the astronomy-engine library to within ~2′:
Sun, Moon and planet positions, altitude/azimuth, magnitudes, rise/set & twilight times,
moon phase/illumination/distance, next full/new moon, next equinox/solstice, sidereal time,
Julian date, 90 bright stars and constellation figures on the sky dome.

**Stellar Cartography** tours four scales in the heliocentric ecliptic frame: the inner system,
the outer system (incl. Pluto, Ceres, Vesta), the heliosphere with Voyager 1/2, Pioneer 10/11 and
New Horizons, and the 31 nearest stars in true 3D. Upcoming events (oppositions, conjunctions,
greatest elongations, perihelion) are computed locally and match reference ephemerides to within
about half an hour. Everything is shown in real time.
Notes on accuracy: Ceres/Vesta use fixed elements calibrated on observed oppositions; spacecraft
positions are extrapolated from published distance/speed/direction (good to ~1 AU); the asteroid
and Kuiper belts are illustrative particle fields; heliopause/Oort shells are approximate spheres.

Live feeds (direct from your browser, no keys; disable in config):
- **NOAA SWPC** — planetary K-index, solar wind speed, IMF Bz (every 10 min)
- **wheretheiss.at** — ISS position → look angles from your location, shown on the dome (every 20 s)
- **Open-Meteo** — local weather & 12 h cloud forecast → observing-conditions score (every 15 min)
- **NASA SDO / SOHO, NOAA SWPC** — solar images and space-weather data for screen 04 (see below)
- **CelesTrak** (fallback wheretheiss.at) — ISS orbital elements for pass predictions (every 12 h)
- **NASA DSN Now** — Deep Space Network activity for screen 06 (directly or via the helper)

These services receive your coordinates (weather is rounded to 0.01°). The font is bundled with the
display, so with feeds disabled nothing is requested from outside your computer.

## Deep Space Comms: NASA's Deep Space Network, live

Screen 06 shows what the three DSN complexes (Goldstone, Madrid, Canberra) are doing right now,
from NASA's public "DSN Now" feed (updated every 5 s; every 15 s in low-power mode, and only while
the screen is visible): every antenna with its real azimuth/elevation, which spacecraft it is
talking to, downlink and uplink data rates and band, range and one-way light time, arrayed and
Delta-DOR sessions, and day/night at each site. A comms log records acquisitions (AOS) and losses of
signal (LOS); Voyager contacts also go to the main event log. The farthest active contact is shown.

Browsers may block NASA's feed for pages on other sites (CORS). When the display is served by the
**local helper**, it reads the feed through the helper's relay, which fetches exactly two fixed NASA
addresses (`dsn.xml`, `config.xml`) and nothing the page asks for. Opened as a local file, the
display can only try NASA directly; if that is blocked, the screen explains what to do.

## Ship Schematic: systems overview & mission timeline

Screen 05 draws the ARGO-7 (an original design) in profile and plan view. Each section is lit
green / amber / red by the real data behind another screen: bridge (time, Sun state), sensor array
(latest solar flare), navigation (next sky event), environmental (local weather), engineering and
cargo bays (local helper: CPU/GPU/memory, disks), comms array (health of every data link) and
shields (Earth's magnetosphere: Kp, Bz). A diagnostic sweep runs along the hull.

- **Mission timeline (24 h):** twilight, sunrise/sunset, moonrise/set, naked-eye planets rising and
  setting, and **ISS passes**, plus a "coming up" list (moon phases, solstice/equinox, oppositions,
  conjunctions).
- **ISS passes** are predicted locally with SGP4 (satellite.js, MIT, bundled in `js/vendor/`) from
  current orbital elements (CelesTrak, falling back to wheretheiss.at; refreshed every 12 h and cached
  for offline use). A pass counts as *visible* when the station is sunlit, above 10° and your sky is
  dark (Sun below −6°). You get a message 10 minutes before each visible pass, on any screen.
- **System diagnostics:** every data source with its age, the helper, display uptime and power mode.
- **Active advisories:** flare warnings, real-condition alerts and cautions (see *Engineering*),
  geomagnetic storms, upcoming ISS pass.

## Long Range Sensors: live solar observatory

Screen 04 shows the Sun as it is right now and the space weather it produces:

- **Live Sun** from NASA's Solar Dynamics Observatory, cycling through four channels: AIA 171 Å
  (coronal loops), 193 Å (coronal holes), 304 Å (prominences) and HMI visible light (sunspots).
- **GOES X-ray flux** over 24 h with flare classes A–X, and **≥10 MeV proton flux** with storm thresholds.
- **NOAA space weather scales** R/S/G now, plus NOAA's next-24 h flare and proton-event probabilities.
- **SOHO LASCO C3 coronagraph** (coronal mass ejections), **recent flares** (7 days, C-class and up),
  the **sunspot cycle** (observed vs. NOAA prediction) and the **aurora forecast** (OVATION) with the
  probability at your location.

**Flare warnings:** when GOES reports an M- or X-class flare, a warning message appears and a
status-bar advisory stays for 3 hours (on any screen; not the yellow alert). Checked every 5 minutes.

Images refresh every 15 minutes, data every 10–30 minutes (the sunspot cycle every 6 hours), only
while the screen is visible; flare warnings are checked in the background. With low-power mode the
Sun images load at 512 px and the scan line and cross-fades are off.

## Engineering screen & the optional local helper

Screen 03 shows **your own PC** as the ship's engine room: the primary core pulses with CPU load,
plus per-core bars, memory, NVIDIA GPU (load, VRAM, temperature, power, fan), temperatures,
disks, network traffic and the busiest processes.

Browsers cannot read system stats, so this screen uses the local helper,
`helper/stellar_helper.py`, which also serves the display itself (see *Run*). Opened as a local
file, the screen explains how to get live telemetry; the rest of the display works normally.

- **Install:** Python 3.8+. For system data also `psutil`: `pip install -r requirements.txt`
  (Linux: often `sudo apt install python3-psutil`). Without psutil the helper still serves the
  display and the DSN relay, and the ENGINEERING screen says what is missing.
- **Start:** `python3 helper/stellar_helper.py [--open] [--port 47827] [--idle-exit SECONDS]`.
  Started by hand it runs until **Ctrl+C**; `run.sh` / `run.bat` start it with `--idle-exit 180`
  so it stops ~3 minutes after the display closes (set `NO_HELPER=1` to skip it).
- **Security model:** the display and its data share one origin, so the helper sends **no CORS
  headers** and browsers keep every other web page, sandboxed frames and local HTML files from
  reading its responses. It listens on `127.0.0.1` only, answers GET/HEAD only, rejects requests
  whose `Host` is not `127.0.0.1:<port>` / `localhost:<port>` (DNS rebinding), serves only an
  allow-list of the app's own files (`index.html`, `css/**/*.css`, `css/**/*.woff2`, `js/**/*.js`),
  and sets a Content-Security-Policy plus anti-framing headers. Its only outbound requests are the
  two fixed NASA DSN addresses it relays. Like any local service, other programs and user accounts
  on the same computer can query it directly. Connections that do not send a complete request
  within 10 s are closed.
- **Launchers and the port:** at start the helper writes a random key to a file only you can read
  (`$XDG_RUNTIME_DIR/stellar-ops/` or `~/.cache/stellar-ops/`; on Windows `%LOCALAPPDATA%\stellar-ops\`).
  `run.sh` / `run.bat` open the helper's address only if the program on the port proves it knows
  that key (`stellar_helper.py --check`), so another program or user account holding port 47827
  cannot take over the kiosk display. Otherwise they open the display as a local file.
- It reports process *names* (not command lines) so the busiest ones can be listed.
- **GPU:** NVIDIA via `nvidia-smi` (installed with the NVIDIA driver). **Temperatures:** Linux via
  psutil; Windows does not expose CPU temperatures to psutil, so the coolant panel shows the GPU only.
- Turn it off in config (**S** → LOCAL TELEMETRY HELPER).

**Real alerts.** With the helper running, real conditions trigger the yellow-alert look on any
screen, in calm or busy mode, plus a status-bar advisory while they last:
CPU > 90 % for 3 min · memory > 92 % for 2 min · a disk ≥ 95 % full · CPU ≥ 90 °C or GPU ≥ 85 °C
for 1 min. The alert repeats at most hourly while a condition persists; recovery is logged. A
condition counts as over only after 30 s back below its limit, so a reading that wobbles around a
limit doesn't raise and clear the alert over and over.

**Cautions.** Readings close to a limit (CPU ≥ 80 °C, GPU ≥ 78 °C, CPU load > 85 %, memory > 88 %,
a disk ≥ 85 % full) turn that section of the ship schematic amber and add an advisory on screen 05,
without an alert. They end after the same 30 s below the limit.

## What's fiction

The stardate formula, the header number cascade, log lines in muted colour (diagnostics, relays…)
and the random busy-mode yellow alerts. Clearly flavour, never mixed into the real readouts.
Real-condition alerts from the helper are logged as "REAL CONDITION" and shown as a toast.

The stardate is explained in detail in the next section.

## Stardate

The stardate shown in the header, on screen 01 and in the hourly log mark is fiction, but it
follows a fixed rule, so it is the same on every display at the same moment and only ever counts up.

**The rule.** 1000 units per year, counted from **0.0 at 00:00 UTC on 1 January 1987**:

```
stardate = 1000 × (year − 1987 + fraction of the year elapsed)        (all in UTC)
```

2026 runs from 39000.0 to 39999.9; 1 July 2026 is about 39496. The code is `stardate()` in
`js/astro.js`, and `tests/js/astro.test.js` pins 1 January 1987 = 0.0 and 1 January 2026 = 39000.0.

**Where the rule comes from.** Star Trek itself has no exact formula:

- *The Original Series* (1966–69) had no system. Its 1967 writers' guide told writers how to pick a
  stardate, mainly so that episodes would not have to name the century; the numbers rise over the
  series, from 1312.4 ("Where No Man Has Gone Before") to 5928.5 ("Turnabout Intruder", the last
  episode), at no fixed rate.
- *The Next Generation* (1987–94) introduced the scheme later shows build on. Its writers' guide
  gave five digits and a decimal: in the first season the first two digits are always 41 (the 4
  for the 24th century, the 1 for the first season), the next three advance unevenly from 000 to
  999 through the season, and the decimal is a day counter (the guides differ between days and
  tenths of a day). Later seasons continue 42xxx, 43xxx, … — so the "4 = 24th century" reading did
  not survive: *Voyager* is at 50032.7 in 2373.
- **About 1000 per year** is the resulting convention: one season of the show is one year in the
  story. The year 2364 is first named on screen in TNG's season 1 finale ("The Neutral Zone"),
  so 41xxx ≈ 2364. Counting back at 1000 per year puts zero at 2323; that anchor is a fan
  calculation, not something stated on screen. Later shows fit it closely: *Voyager* 50032.7 in
  2373, *Lower Decks* starts at 57436.2, *Picard* 78186.03 in 2401. Within a
  season the numbers advance unevenly, so it is a convention, not an exact calendar.
- Other schemes exist: the 2009 film uses year.day of year (2258.42 is day 42 of
  2258), and *Discovery* starts with Original-Series-style dates (1207.3 in 2256) before moving
  to TNG-style six-digit dates in the 32nd century (865211.3 in 3188, again 1000 per year from 2323).

This display takes TNG's rate, the one widely shared convention, and applies it evenly.

**Why 1987 and not TNG's own anchor.** Extended back at 1000 per year, TNG's dates put year zero at
2323, which makes today's stardate about −296000: a negative six-digit number that looks nothing like a
stardate. So the display keeps the rate but chooses its own year zero: **1987, the year TNG
premiered** ("Encounter at Farpoint", 28 September 1987), as a tribute to the series that
introduced the scheme. The count starts on 1 January rather than on the premiere date so that each
calendar year begins at a round thousand.

Two alternatives were considered and not used:
- **The premiere as TNG's own stardate**, 28 September 1987 = 41153.7 (the episode's opening log)
  at 1000 per year. It would read like a canonical TNG-era date (about 80300 in late 2026), but
  years would no longer start at round numbers.
- **The previous rule** (until 2.1.0): year zero 1946, chosen only so that 2026 started at a round
  80000.0, with no meaning of its own. It was replaced because the number had no reasoning behind
  it; the displayed stardate dropped by 41000 with the change.

**Details and consequences.**
- **UTC, not local time.** The year boundaries are UTC midnight on 1 January, so every display
  shows the same stardate at the same moment, wherever it is.
- **Calendar years, not average years.** Each year is divided into exactly 1000 units, so a unit is
  8 h 45.6 min in a common year and 8 h 47.0 min in a leap year. The decimal digit (0.1) steps about
  every 53 minutes, and screen 01's second decimal about every 5¼ minutes.
- **Not convertible to the shows' dates.** 39924 here is not a date in the 2360s; it is the same
  counting method with a different starting year. Subtract 336000 (the 336 years from 1987 to
  2323) for the value TNG's own anchor would give.
- **Five digits until 2087.** The stardate reaches 100000.0 on 1 January 2087 and gains a digit; the
  header and screen 01 readouts are sized for five.

**Sources** (checked 4 December 2026; the shows' own figures come from episode logs as listed by
these references): [Stardate (Wikipedia)](https://en.wikipedia.org/wiki/Stardate),
[Memory Alpha: timeline reference project](https://memory-alpha.fandom.com/wiki/Memory_Alpha:Projects/Timeline_reference_project),
[Memory Alpha: "Basics, Part II"](https://memory-alpha.fandom.com/wiki/Basics,_Part_II_%28episode%29),
[Mental Floss: how do Star Trek stardates work](https://www.mentalfloss.com/article/68741/how-do-star-trek-stardates-work),
[Tor.com TNG rewatch: "Encounter at Farpoint"](https://tor.com/2011/05/09/star-trek-the-next-generation-rewatch-qencounter-at-farpointq),
[Ex Astris Scientia: Lower Decks season 1](https://www.ex-astris-scientia.org/episodes/low1.htm),
[Memory Alpha: "The Vulcan Hello"](https://memory-alpha.fandom.com/wiki/The_Vulcan_Hello_%28episode%29).

## Alert conditions

Three levels: **green**, **yellow** and **red**. The highest active source wins:

- **Manual:** keys `Y` / `R` / `G`, or the **ALERT** button in the sidebar (cycles green → yellow →
  red → green). A manual alert stays on until you stand down, and shows in the status bar and on the
  Schematic's advisories panel.
- **Real conditions** (local helper): yellow for the thresholds listed under *Engineering*; **red**
  for extreme ones only: CPU ≥ 95 °C or GPU ≥ 92 °C for 30 s, memory ≥ 98 % for 1 min, a disk ≥ 99 %
  full. A real alert lasts at least 30 s and a red one holds while the condition lasts.
- **Simulated:** the occasional busy-mode anomaly (yellow only), and `A` for a test.

Red alert turns the frame red with a fast pulse and a red edge glow, and lifts the night dimming.
Solar flare warnings stay a message + advisory, not an alert.

## Keep screen awake

Your OS power settings still apply while the page is open: after its idle timeout the display may
blank or sleep. To keep it on, enable **KEEP SCREEN AWAKE** (config, `W`, or `?wake=1`). It uses the
browser's Screen Wake Lock API, holds only while the page is visible (re-acquired automatically when
you return to the tab) and is released when you close it. Off by default. Supported in current
Chrome, Edge and Firefox; otherwise the status bar says so.

## Low-power mode

For older or fanless machines: **P**, config → POWER, or `?power=low`. It lowers the frame rate
(8 fps calm / 12 fps busy instead of 20 / 30), renders canvases at standard resolution on
high-DPI screens, stops looping CSS animations, slows the number cascade, and thins out the
particle effects. All data and screens stay the same.

## Reduced motion

If your system asks for less motion (Windows 11: Settings → Accessibility → Visual effects →
*Animation effects* off; GNOME 45+: Settings → Accessibility → Seeing → *Reduce Animation*), the display follows
it automatically, also while running: no pulsing, blinking or sliding (status chips, alert frame,
red-alert glow, log entries), no solar scan line, no pulse rings around spacecraft, a steady target
bracket, and the sky sweep keeps its calm pace in BUSY mode. Alerts stay clearly visible as a steady
colour. The slow ambient motion (orbits, camera drift, warp core, data updates) stays.

## Text size and zoom

The display is a fixed 16:9 panel that fills the window, and everything in it, text included, is
sized as a share of the window: body text is about 1/57 of the window height (19 px on a
1080p screen), the smallest labels about 1/83 (13 px). This is by design, so the layout looks the
same on every screen, but it has consequences:

- **Browser zoom (Ctrl +) and the OS display scaling have no effect.** The display shrinks its
  layout unit by exactly the amount they enlarge it.
- **A smaller window makes the text smaller**, and a window narrower than 16:9 shrinks it further.

To make the text larger: use a bigger screen or sit closer, run the display full screen
(**F11**) so it gets the whole height, or use your system's magnifier (Windows: Magnifier,
Win + Plus; macOS: Accessibility → Zoom; GNOME: Accessibility → Zoom), which enlarges the picture
itself. Strictly, this doesn't meet WCAG 1.4.4 (*Resize text*): see
[KNOWN-ISSUES.md](KNOWN-ISSUES.md).

## Screen care

The frame (elbows, bars, sidebar) looks the same on every screen, so screen rotation alone doesn't
protect it from OLED burn-in. The whole layout therefore shifts by a few **whole** pixels (±4 × ±3,
cycling through all 63 positions) each time the screen changes, or every 10 minutes if rotation is
off. Whole-pixel jumps keep text sharp, and the screen cross-fade hides the jump. The display also
dims automatically when the Sun is below −6° (configurable).

## Tests

```bash
./test.sh
```

(`test.bat` on Windows.) Runs the automated tests with Node 18+ and Python 3.8+, nothing to install:
the astronomy engine against an independent reference and against a snapshot of its own output,
ISS pass prediction, alert rules and HTML escaping, and the local helper (what it serves, what it
refuses, its security headers). Details in [CONTRIBUTING.md](CONTRIBUTING.md#tests).

## Files

```
index.html      layout
css/style.css   look & feel
css/fonts/      Antonio font (SIL Open Font License, see css/fonts/OFL.txt)
js/astro.js     ephemeris engine (offline)
js/stars.js     bright-star catalogue + constellation lines
js/feeds.js     live data feeds
js/space.js     spacecraft trajectories + nearest-star catalogue
js/bridge.js    screen 01: OPERATIONS
js/cartography.js  screen 02: STELLAR CARTOGRAPHY
js/telemetry.js    local helper client + real-alert rules
js/engineering.js  screen 03: MAIN ENGINEERING
js/sensors.js      screen 04: LONG RANGE SENSORS
js/iss-pass.js     ISS pass prediction (SGP4)
js/schematic.js    screen 05: SHIP SCHEMATIC
js/dsn.js          NASA DSN feed client + spacecraft names
js/comms.js        screen 06: DEEP SPACE COMMS
js/vendor/         satellite.js 5.0.0 (MIT) for SGP4
helper/stellar_helper.py  local helper: serves the display, telemetry, DSN relay
js/settings.js  checks the settings saved in the browser
js/app.js       shell: screens & rotation, settings, modes, log, alerts, scheduling
tests/          automated tests (./test.sh), fixtures and fixture generators
types/          type declarations for the type check (development only, not loaded)
package.json    development tooling: lint and type check (npm run lint, npm run check:types)
KNOWN-ISSUES.md  bugs that are understood but not fixed yet
LICENSE         MIT licence
SECURITY.md     how to report a security problem
.github/        issue forms and pull request template
```

## Data sources & credits

The live feeds come from public services that ask for no key. Thanks to all of them:

| Service | Used for | Credit and terms |
| --- | --- | --- |
| [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/) | K-index, solar wind, X-rays, protons, flares, NOAA scales, aurora forecast, solar cycle | NOAA / SWPC; US government data, public domain |
| [NASA Solar Dynamics Observatory](https://sdo.gsfc.nasa.gov/) | images of the Sun (screen 04) | Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams ([data rules](https://sdo.gsfc.nasa.gov/data/rules.php)) |
| [SOHO LASCO](https://soho.nascom.nasa.gov/) | coronagraph images (screen 04) | Courtesy of SOHO/LASCO consortium. SOHO is a project of international cooperation between ESA and NASA ([copyright notice](https://soho.nascom.nasa.gov/data/summary/copyright.html)) |
| [NASA DSN Now](https://eyes.nasa.gov/dsn/dsn.html) | Deep Space Network activity (screen 06) | NASA / JPL-Caltech |
| [Open-Meteo](https://open-meteo.com/) | local weather and cloud forecast | Open-Meteo.com, [CC BY 4.0](https://open-meteo.com/en/license). The free API is for non-commercial use only and has call limits ([terms](https://open-meteo.com/en/terms)) |
| [CelesTrak](https://celestrak.org/) | ISS orbital elements | CelesTrak |
| [Where the ISS at?](https://wheretheiss.at/) | ISS position, fallback orbital elements | wheretheiss.at |

Each service has its own terms and rate limits; the display polls them at the modest intervals
listed under *What's real*. The MIT License covers the code, not the data: for commercial use you
would need an Open-Meteo plan and ESA's written permission for the SOHO images, so check the
providers' terms first.

## Disclaimer

Stellar Ops is an independent fan project, inspired by the operations panels of science-fiction
starships. It is not affiliated with, endorsed or sponsored by Paramount, CBS Studios or the *Star
Trek* franchise, nor by NASA, ESA, NOAA or any other data provider; their names appear only to
credit sources and to explain the stardate. *Star Trek* is a trademark of CBS Studios Inc.

The space-weather readouts, alerts and pass predictions are for interest only. Do not use them for
safety, operational or navigational decisions; for those, use the official sources such as
[NOAA SWPC](https://www.swpc.noaa.gov/).

## License

Stellar Ops is released under the [MIT License](LICENSE): you may use, change and share it, also
commercially, as long as the copyright notice and licence text stay with it. It comes without
warranty or support.

Included third-party parts keep their own licences:

- **satellite.js** 5.0.0 (`js/vendor/`): MIT, © 2013 Shashwat Kandadai and UCSC (notice in the file)
- **Antonio** font (`css/fonts/`): SIL Open Font License 1.1 (`css/fonts/OFL.txt`)

The live data comes from the services listed under the feeds above, under their own terms.
