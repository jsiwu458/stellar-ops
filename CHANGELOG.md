# Changelog

All notable changes to Stellar Ops are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) as described in [CONTRIBUTING.md](CONTRIBUTING.md).
Versions before 2.1.2 were developed in a private repository; their entries are kept for reference.

## [Unreleased]

## [2.1.3] — 2026-12-12

No changes to the display. This release brings the project page up to date: an animated demo,
a clearer introduction and lighter screenshots in the README, and forms for bug reports, ideas and
pull requests.

## [2.1.2] — 2026-12-08

### Fixed
- Solar wind speed and IMF Bz show values again (Operations screen, Shields on the Ship
  Schematic). NOAA no longer serves the feeds the display used; it now reads NOAA's current
  summary values instead. Bz is shown in whole nanotesla, as NOAA publishes it there.
- With a preview time (`?t=`), the Ship Schematic now shows that moment too: its clock, mission
  timeline, sky advisories and day/night strip followed the computer's clock instead.

## 2.1.1 — 2026-12-07

### Changed
- The stardate now counts from 1987, the year *Star Trek: The Next Generation* premiered, at TNG's
  rate of 1000 units per year. It reads about 41000 lower than before: 2026 begins at 39000.0
  instead of 80000.0.

### Security
- The display no longer loads its font from Google Fonts. The font (Antonio, SIL Open Font License)
  now ships with the app in `css/fonts/`. Before, every start sent your IP address to Google, even
  with live feeds disabled; now nothing leaves your computer unless feeds are on.
- `run.sh` and `run.bat` now check that the program answering on port 47827 really is your own
  helper before opening it in the kiosk browser. Before, any program that held the port first and
  answered like a helper (for example one started by another user account on a shared computer)
  was shown full screen as Stellar Ops. If the check fails, the display opens as a local file and
  the launcher says why. A helper from 2.1.0 or older that is still running counts as "another
  program": stop it (it also exits by itself ~3 minutes after its display closes).
- The helper closes connections that do not send a complete request within 10 seconds. Before, a
  program on the same computer could hold many half-open connections, each tying up a thread.
- Settings saved in the browser are checked when the display starts, like URL parameters:
  unknown or malformed values fall back to the defaults instead of reaching the display.

## 2.1.0 — 2026-12-04

### Added
- Cautions get an advisory: when a reading is close to its alert limit (CPU or GPU running hot,
  high CPU load or memory, a disk ≥ 85 % full), the Ship Schematic's advisories list it, e.g.
  `ENGINEERING CAUTION · RUNNING HOT · CPU 82°C`. No alert, toast or log entry.

### Fixed
- The ship schematic no longer flickers between CAUTION and ALL SYSTEMS NOMINAL while a CPU or GPU
  cools down through its caution temperature. Cautions and real alerts now end only after the
  reading has stayed below the limit for 30 s.
- A real alert no longer comes back again and again when a reading hovers around its limit: before,
  every reading just below the limit cleared it, and it was raised again a minute later with a new
  toast and yellow alert.
- The advisories no longer call the end of a real alert's yellow alert a "simulated anomaly".

## 2.0.1 — 2026-12-03

### Fixed
- LONG RANGE SENSORS: the dashed threshold lines, class boundaries and grid lines of the X-ray,
  proton and solar cycle charts no longer turn thicker and brighter after the first data refresh.
  They now stay thin, as on first load.

## 2.0.0 — 2026-12-03

### Security
- The local helper no longer lets other web pages read its data. Previously it answered every
  origin (`Access-Control-Allow-Origin: *`), so any website open in the browser could read the
  host name, operating system, disk paths and process list while the helper ran. It now sends no
  CORS headers at all, rejects requests with a foreign `Host` header (DNS rebinding) and only
  answers GET/HEAD.
- The served display gets a Content-Security-Policy (scripts only from its own origin) and
  anti-framing headers.
- Text from outside the app (location name, NOAA flare classes, DSN station and antenna names,
  GPU name, sensor labels and disk paths from the helper) is now always shown as plain text.
  Before, markup in these values could change what the display showed; cloud forecast values are
  forced to numbers.

### Changed
- **Breaking:** the helper now serves the display itself at `http://127.0.0.1:47827/`. Live
  ENGINEERING telemetry and the DSN relay are only available there; a display opened as a local
  file (`index.html`) no longer contacts the helper and shows how to get live telemetry instead.
  Settings are stored per address, so set your location once more after switching.
- The helper runs until Ctrl+C when started by hand (`--idle-exit` now defaults to 0); the
  launchers keep the 3-minute idle exit.
- `run.sh` / `run.bat` start the helper, wait until it answers and open the served display; they
  fall back to the local file without Python and warn about an older helper on the port.

### Added
- Helper option `--open` to open the display in the default browser.
- The helper works without `psutil`: it serves the display and the DSN relay, and the ENGINEERING
  screen explains that psutil is missing.
- `requirements.txt` declares the helper's optional dependency (`pip install -r requirements.txt`,
  psutil 5.9 up to below 8).
- The display follows the system setting to reduce motion: pulsing, blinking and sliding effects
  stop (alerts stay visible as a steady colour), fast canvas effects slow down or stop, and the
  slow ambient motion stays. See *Reduced motion* in the README.

### Fixed
- The configuration dialog (S) is now a real modal dialog: screen readers announce it as
  "CONFIGURATION", Tab no longer wanders out to the buttons hidden behind it, Escape closes it,
  and keyboard focus returns to where it was. It looks the same as before.

## 1.0.0 — 2026-11-30

First release. A starship-style ambient display driven by real data, in plain HTML/CSS/JS.

### Screens
- **01 Operations** — live sky dome (stars, constellations, Sun, Moon, planets, ISS), chronometry,
  Sun and Moon panels with rise/set and 24 h altitude profile, planetary tracking, local weather
  with observing conditions, space weather (Kp, solar wind, IMF Bz), ISS tracking, event log.
- **02 Stellar Cartography** — automatic camera tour across four scales in true 3D: inner system,
  outer system, heliosphere with Voyager 1/2, Pioneer 10/11 and New Horizons, and the 31 nearest
  stars; target cards; upcoming oppositions, conjunctions, elongations and perihelion.
- **03 Main Engineering** — your PC as the engine room via the optional local helper: CPU core,
  per-core load, memory, NVIDIA GPU, temperatures, disks, network, top processes.
- **04 Long Range Sensors** — live Sun from NASA SDO in four channels, GOES X-ray and proton flux,
  NOAA R/S/G scales and probabilities, SOHO coronagraph, recent flares, sunspot cycle, aurora
  forecast with the probability at your location; M/X flare warnings.
- **05 Ship Schematic** — systems overview on the original ARGO-7 design, each section lit by real
  status; 24 h mission timeline incl. ISS visible passes (SGP4); diagnostics; active advisories.
- **06 Deep Space Comms** — live NASA Deep Space Network: antennas, targets, data rates, range and
  light time, AOS/LOS log; relayed by the helper when the browser blocks the feed.

### Shell & features
- Offline ephemeris engine validated against astronomy-engine (≤ 2.4′ positions, rise/set ≤ 6 s).
- Screen rotation (configurable), calm / busy activity modes, low-power mode, night dimming,
  whole-pixel burn-in shift, keep-screen-awake (Wake Lock API).
- Alert condition green / yellow / red: manual (Y / R / G, sidebar button), real conditions from
  the helper (with hold times and history), simulated anomalies.
- Optional Python helper (`helper/stellar_helper.py`): read-only localhost telemetry and a
  fixed-address relay for NASA's DSN feed; auto-exits when the display closes.
- Kiosk launchers for Linux (`run.sh`) and Windows (`run.bat`).

[Unreleased]: https://github.com/jsiwu458/stellar-ops/compare/v2.1.3...develop
[2.1.3]: https://github.com/jsiwu458/stellar-ops/compare/v2.1.2...v2.1.3
[2.1.2]: https://github.com/jsiwu458/stellar-ops/releases/tag/v2.1.2
