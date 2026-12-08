# Known issues

Bugs that are understood but not fixed yet, and known limitations that are kept on purpose. When
a bug is fixed, remove it here and add a `Fixed` line to the changelog.

## Helper exits while the display is open if local telemetry is switched off

**Screens:** all (served through the helper, started by `run.sh` / `run.bat`)
**Found:** 2026-12-03, while checking the helper's idle exit
**Severity:** minor, only with *LOCAL TELEMETRY HELPER* off

**What you see.** With *LOCAL TELEMETRY HELPER* off in the configuration (or `?helper=0`), the
helper started by a launcher exits about 3 minutes after the display loads, although the display
is still open. The display keeps running, but from then on the DSN relay is gone (screen 06
falls back to NASA's feed directly, which the browser may block), switching telemetry back on
shows OFFLINE, and reloading the page fails because nothing serves it any more.

**Cause.** The launchers start the helper with `--idle-exit 180`: it exits after 180 s without
any request. With telemetry on, the display polls `/stats` every 2 s, which keeps it alive. With
telemetry off, `poll()` in `js/telemetry.js` returns before fetching anything, so the only
requests left are the DSN relay's, and those only while screen 06 is shown. A helper started by
hand has no idle exit (`--idle-exit` defaults to 0) and is not affected.

**Fix.** When the display is served by the helper (`Telemetry.served`), send a small request to
`/health` about once a minute regardless of the telemetry setting, so the helper lives exactly as
long as a tab is open. Closing the tab must still let it exit after 180 s.

**Check.** Start the helper with a short timeout (`python3 helper/stellar_helper.py
--idle-exit 15`), open `http://127.0.0.1:47827/?helper=0` and leave the tab open on screen 01
for a minute: today the helper exits after about 15 s; with the fix it keeps running, and exits
about 15 s after the tab is closed.

## Ship schematic shows a yellow real alert as red

**Screen:** 05 SHIP SCHEMATIC
**Found:** 2026-12-03, while testing the caution advisories
**Severity:** cosmetic, but misleading

**What you see.** While a *yellow* real condition lasts (e.g. CPU ≥ 90 °C), the header shows
YELLOW ALERT for its first 30 s and then returns to normal, as documented. The ship schematic
instead treats it as red the whole time: the ENGINEERING or CARGO section is drawn red and
labelled ALERT, and once the 30 s yellow alert is over the ship's status chip reads
**CONDITION RED**. The advisory line (`REAL CONDITION · …`) is red too. A *red* real condition looks
the same, so the schematic can't tell the two levels apart.

**Cause.** In `js/schematic.js`, `engineeringStatus()` and `cargoStatus()` return level `crit` for
any active real alert, whatever its `level` (`yellow` or `red`), and `conditionAdvisories()` lists
every real condition as `crit`. `renderPanels()` then shows CONDITION RED whenever any section is
`crit` and no timed alert is running.

**Fix.** Map the alert's level: `red` → `crit`, `yellow` → `warn`, both in the section status and
in the advisory. Decide what the status chip should say for a section in yellow real alert (e.g.
CONDITION YELLOW rather than CAUTION, so it stays distinguishable from a mere caution), and check
the section label drawn on the ship (`ALERT` for both today).

**Check.** Feed CPU 92 °C for 2 min (yellow), then 96 °C (red). Today the chip reads CONDITION RED
in both cases once the timed alert ends; with the fix it must differ.

## Text can't be enlarged with browser zoom (WCAG 1.4.4) — by design

**Screens:** all
**Found:** 2026-12-03, code-quality review
**Severity:** accessibility limitation, kept on purpose

**What you see.** Browser zoom (Ctrl +, up to 200 %) and the OS display scaling don't change the
size of anything on the display. A smaller window makes the text smaller. Measured on a 1920×1080
screen: body text 18.9 px and smallest labels 13 px, the same at 100 % and at 200 % zoom; in a
1366×768 window 13.4 px and 9.2 px.

**Cause.** All sizes derive from one layout unit, `--u: min(1vh, 0.5625vw)` in `css/style.css`,
so the 16:9 panel always fills the window. Zooming in shrinks the viewport in CSS pixels by the
same factor it enlarges each CSS pixel, so the two cancel out. WCAG 2.2 success criterion 1.4.4
(*Resize text*) asks that text can be enlarged to 200 % without assistive technology; the display
doesn't meet it.

**Why it stays.** Stellar Ops is an ambient display meant to fill a screen and be read from a
distance; a fixed layout that looks the same everywhere is part of the design. Making zoom work
would mean a reflowing layout or text that outgrows its fixed panels.
The README section *Text size and zoom* lists what does work (full screen, a bigger screen, the
system magnifier).

**If it is ever addressed.** The least invasive route is a *Text size* option in the
configuration dialog (e.g. 100 / 115 / 130 %) that scales the font sizes but not the layout,
checked for clipping on every screen at 1920×1080 and 1366×768.

**Check.** Open the display at 1920×1080, measure the body text, zoom to 200 %, measure again:
today both are the same.
