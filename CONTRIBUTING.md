# Contributing & releases

Stellar Ops is a hobby project, looked after in spare time. Bug reports, ideas and pull requests
are welcome, but there is no promised response time and no support.

- **Bugs and ideas:** open an issue and pick *Bug report* or *Idea or feature request*; the form
  asks for what's needed (for bugs: what you did, expected and saw, version, browser, operating
  system and how you started the display). A screenshot helps.
- **Security problems:** please don't open a public issue; see [SECURITY.md](SECURITY.md).
- **Pull requests:** for anything larger than a small fix, open an issue first so we can agree on
  the approach. Branch from `develop` and target `develop`. Run the tests and checks below.
- **What the project keeps:** no build step and no runtime dependencies for the display; every
  network request optional and documented in the README; no tracking or analytics; real data and
  fiction kept apart (see *What's real* and *What's fiction* in the README).

The rest of this file describes how the project is developed and released.

## Branches

- **`main`** holds released versions only. Every commit on `main` is a release and is tagged.
- **`develop`** is where work happens. Changes are committed here and tested before they land.
- A release is a pull request from `develop` into `main`, followed by a tag.

## Version numbers

Stellar Ops uses [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.
For an application without a programming interface, this project defines the parts as:

| Part | Increase when a change … | Examples |
| --- | --- | --- |
| **MAJOR** | requires users to change how they run or configure it, or drops behaviour they rely on | new start-up address, removed or renamed URL parameters or keys, settings that no longer carry over, a helper that older displays cannot use |
| **MINOR** | adds features or screens and stays compatible | a new screen, a new setting, a new data source |
| **PATCH** | fixes bugs or improves quality without changing behaviour | wrong values, layout glitches, performance, refactoring, tests |

Security fixes use whichever part matches their effect on users. Pre-releases may be tagged
`2.0.0-rc.1` and so on. The version lives in one place in the code: `VERSION` in `js/app.js`.

## Tests

Run all automated tests before every commit:

```bash
./test.sh
```

`test.bat` on Windows. Needs Node 18+ and Python 3.8+ only; tests that need `psutil` adapt if it
is missing.

| Suite | Covers |
| --- | --- |
| `tests/js/astro.test.js` | Positions of Sun, Moon and planets (2000–2040, four latitudes incl. polar), rise/set times, lunar phases, equinoxes/solstices, oppositions, conjunctions, elongations, Pluto. Checked against an **independent reference** (accuracy) and against a **golden snapshot** of the engine's own output (any unintended change). |
| `tests/js/iss-pass.test.js` | ISS pass finding against a brute-force SGP4 search, visibility rule, Earth's shadow, TLE dates. |
| `tests/js/shared.test.js` | HTML escaping, flare classes, NOAA feed formats, real-alert rules and levels, CPU sensor selection, checking of saved settings. |
| `tests/python/test_probes.py` | The helper's system probes with recorded data: `nvidia-smi` parsing, disk filtering, I/O rates, temperature conversion, error fallbacks, structure of a real sample. |
| `tests/python/test_helper.py` | The helper's allow-list (traversal, symlinks, hidden files, fonts), Host check, methods, security headers and absence of CORS, `/stats` and `/health`, running without psutil, idle exit, closing stalled requests, and the launcher check (`--check`: own helper verified by its key, other programs on the port and replayed answers refused). |

**Static checks for the helper** (optional; the tools are not dependencies of the project):

```bash
mypy --strict helper/stellar_helper.py
ruff check --select E,F,W,B,BLE,S110,PL,ANN,D1 --line-length 120 helper/stellar_helper.py
```

**Lint and type check** (development tooling only; the display has no build step and no runtime
dependencies). Run both before every commit that touches `js/` or `css/`:

```bash
npm install
npm run lint
npm run check:types
```

`npm run lint` runs ESLint on `js/` and `tests/` (`eslint.config.mjs`) and stylelint on `css/`.
ESLint enforces `eqeqeq`, `prefer-const`, no unused variables, and a **complexity limit of 15**
per function. Some older functions are above it and carry an
`eslint-disable-next-line complexity` comment with their current value; split such a function
when you next change it, then remove the comment. Don't add new ones.

`npm run check:types` runs TypeScript over `js/` without emitting anything (`tsconfig.json`).
The shared objects each file attaches to `window` (`Astro`, `Feeds`, `Telemetry`, `ISSPass`,
`Fmt`, `OPS`, the screens) are described in `types/stellar.d.ts`; the check makes sure the files
that build them and the files that use them agree. When you change a shared object's API, update
its declaration there. Inside the files, type notes are JSDoc comments (`/** @type {…} */`), so
the code stays plain JavaScript. DOM lookups via `$()` are deliberately unchecked.

The stylelint configuration (`.stylelintrc.json`) is `stylelint-config-standard` with a few rules relaxed on
purpose: compact one-line rules are the house style (no limit on declarations per line, no blank
lines required between rules), colours keep the classic `rgba(r,g,b,.5)` notation, `grid-template`
longhands stay apart for readability, and `no-descending-specificity` is off because it only
compares unrelated components here.

**Colours.** Every solid colour is a named custom property in `:root` of `css/style.css`
(the alert themes redefine `--f1`…`--f4` in their own blocks). Use those names in rules instead
of writing hex values; add a new name if a colour is really new. Translucent tints
(`rgba(…, .05)` washes, glows) may stay inline. The canvas drawing code in `js/` still has its
own literal colours.

**Markup.** `index.html` has no `style="…"` attributes: panel placement uses the `area-*` classes
(one per name in the screens' `grid-template-areas`), bar proportions the `grow-*` classes. Keep
layout in the stylesheet. JavaScript templates still write data-driven inline styles (bar widths,
status colours), which is why the helper's Content-Security-Policy keeps `style-src 'unsafe-inline'`.

**Known issues.** Bugs that are understood but not fixed yet are listed in
[KNOWN-ISSUES.md](KNOWN-ISSUES.md).

**Fixtures.** `tests/fixtures/astro-reference.json` comes from the astronomy-engine library and only
changes if the reference cases change. `tests/fixtures/astro-golden.json` is a snapshot of our own
engine. After an **intentional** change to the astronomy, regenerate the snapshot and mention it in
the commit message; after an unintentional failure, fix the code instead:

```bash
node tests/tools/make-astro-golden.js
```

To regenerate the reference (rarely needed):

```bash
npm install --no-save astronomy-engine@2.1.19 && node tests/tools/make-astro-reference.js
```

**Browser checks** (not automated in the repo, as they need Playwright and a browser): all six
screens through the helper without JavaScript errors or CSP violations, the display opened as a
local file, layout at 1920×1080 and 1366×768, with the system's reduce-motion setting on, the
configuration dialog by keyboard only (S, Tab round, Escape), and anything visual that changed.

## Changelog

[CHANGELOG.md](CHANGELOG.md) follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/):

- Every user-visible change adds a line under **`[Unreleased]`** in the same commit, grouped as
  `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or `Security`. Mark breaking changes with
  **Breaking:**.
- Write for users: what changed and why it matters, not how the code changed.
- Purely internal changes (refactoring, tests) need no entry unless they affect users.

## Release checklist

1. On `develop`: decide the version from the `[Unreleased]` entries (any **Breaking:** → MAJOR,
   any `Added` → at least MINOR, otherwise PATCH).
2. Rename `[Unreleased]` to `[X.Y.Z] — YYYY-MM-DD`, add a new empty `[Unreleased]` section and
   update the comparison links at the bottom of the changelog.
3. Set `VERSION` in `js/app.js` (the config dialog and diagnostics show it) and the version line
   in `README.md`.
4. Run `./test.sh`, `npm run lint` and `npm run check:types`, then the browser checks (see *Tests*) and the launchers.
5. Commit as `Release X.Y.Z`, open a pull request `develop` → `main` and merge it.
6. On GitHub, *Releases → Draft a new release*: type `vX.Y.Z` as a new tag (GitHub creates it on
   publish), target `main` (its head is the merge commit), title `vX.Y.Z`, paste the changelog
   section as the description, and publish. Check that nothing else was merged into `main` after
   the release pull request, or the tag will point at that later commit.
7. Fast-forward `develop` to `main` (`git merge --ff-only origin/main` on `develop`, then push), so
   the next release pull request doesn't carry the old merge commit.
