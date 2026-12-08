/* Shared helpers: HTML escaping, flare classes, NOAA feed formats, real-alert rules. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./load');

test('Fmt.esc escapes everything that could start markup or leave an attribute', () => {
  assert.equal(Fmt.esc('<img src=x onerror="a()">'), '&lt;img src=x onerror=&quot;a()&quot;&gt;');
  assert.equal(Fmt.esc("O'Brien & Co"), 'O&#39;Brien &amp; Co');
  assert.equal(Fmt.esc('&lt;'), '&amp;lt;', 'already-escaped text is shown literally');
  assert.equal(Fmt.esc(null), ''); assert.equal(Fmt.esc(undefined), ''); assert.equal(Fmt.esc(42), '42');
  assert.equal(Fmt.esc('VIENNA · 48.21°N'), 'VIENNA · 48.21°N', 'normal text is unchanged');
});

test('flare class from X-ray flux, truncated like NOAA', () => {
  const cases = [[3e-9, 'A0.3'], [2.3e-6, 'C2.3'], [1e-5, 'M1.0'], [9.99e-5, 'M9.9'], [3.2e-4, 'X3.2'], [0, '—'], [NaN, '—']];
  for (const [f, want] of cases) assert.equal(Feeds.flareClass(f), want, `flux ${f}`);
});

test('NOAA "products" feeds: header-row arrays and object arrays parse the same way', () => {
  const a = Feeds._rows([['time_tag', 'Kp'], ['2026-12-01 00:00:00', '3.33']]);
  const b = Feeds._rows([{ time_tag: '2026-12-01 00:00:00', Kp: '3.33' }]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, [{ time_tag: '2026-12-01 00:00:00', kp: '3.33' }]);
  assert.deepEqual(Feeds._rows([]), []); assert.deepEqual(Feeds._rows(null), []);
});

test('solar wind from NOAA summary products, also with one feed missing', () => {
  // as served in December 2026
  const speed = [{ proton_speed: 450, time_tag: '2026-12-08T12:36:00Z' }];
  const mag = [{ bt: 3, bz_gsm: -4, time_tag: '2026-12-08T12:35:00Z' }];
  assert.deepEqual(Feeds._solarWind(speed, mag), { windSpeed: 450, bz: -4, bt: 3 });
  assert.deepEqual(Feeds._solarWind(null, mag), { bz: -4, bt: 3 });
  assert.deepEqual(Feeds._solarWind(speed, null), { windSpeed: 450 });
  assert.deepEqual(Feeds._solarWind([{ proton_speed: null }], [{ bz_gsm: '' }]), {});
});

// ---- real-alert rules (js/telemetry.js) ----
const base = () => ({ cpu: { percent: 10 }, memory: { percent: 40 }, disks: [{ mount: '/', percent: 50 }], temps: [], gpus: [] });
const T0 = Date.parse('2026-12-01T00:00:00Z'), at = s => T0 + s * 1000;
const feed = patch => { Telemetry.data = Object.assign(base(), patch); };

test('alert rules: hold times, single raise, hourly repeat, clearing', () => {
  feed({ cpu: { percent: 97 } });
  assert.deepEqual(Telemetry.evaluate(at(0)).raised, [], 'not before the 3-minute hold');
  assert.deepEqual(Telemetry.evaluate(at(170)).raised, []);
  assert.equal(Telemetry.evaluate(at(181)).raised.length, 1, 'raised after 3 minutes');
  assert.equal(Telemetry.evaluate(at(600)).raised.length, 0, 'not raised again while it persists');
  assert.equal(Telemetry.evaluate(at(600)).active.length, 1, 'but still active');
  assert.equal(Telemetry.evaluate(at(3800)).raised.length, 1, 'raised again after an hour');
  feed({});
  assert.deepEqual(Telemetry.evaluate(at(3810)).cleared, [], 'not cleared on the first good reading');
  assert.equal(Telemetry.evaluate(at(3830)).active.length, 1, 'still active during the 30 s clear delay');
  assert.deepEqual(Telemetry.evaluate(at(3841)).cleared, ['cpu'], 'cleared after 30 s below the limit');
  feed({ cpu: { percent: 95 } }); Telemetry.evaluate(at(4000));
  feed({}); assert.deepEqual(Telemetry.evaluate(at(4060)).cleared, [], 'a short spike never raises or clears');
});

test('alert rules: readings dipping below the limit neither clear nor re-raise an alert', () => {
  const cpu = c => feed({ temps: [{ chip: 'k10temp', label: 'Tctl', current: c }], gpus: [] });
  cpu(91); Telemetry.evaluate(at(20000));
  assert.equal(Telemetry.evaluate(at(20061)).raisedRules.filter(x => x.id === 'ctemp').length, 1, 'raised after the 1-minute hold');
  let raised = 0, cleared = 0;
  for (let s = 20063, k = 0; s < 20663; s += 2, k++) {          // 10 min at ~91 °C, every 4th reading 89 °C
    cpu(k % 4 === 3 ? 89 : 91.5);
    const r = Telemetry.evaluate(at(s));
    raised += r.raisedRules.filter(x => x.id === 'ctemp').length; cleared += r.cleared.filter(id => id === 'ctemp').length;
    assert.ok(r.activeRules.some(x => x.id === 'ctemp'), 'stays active through the dips (t+' + (s - 20000) + ' s)');
  }
  assert.deepEqual([raised, cleared], [0, 0], 'no repeated raise, no clear');
  cpu(91.5); Telemetry.evaluate(at(20663));
  cpu(70); let t = 20665; while (Telemetry.evaluate(at(t)).activeRules.some(x => x.id === 'ctemp')) t += 2;
  assert.ok(t - 20665 >= 30 && t - 20665 <= 32, 'clears 30 s after it really cooled down: ' + (t - 20665) + ' s');
});

test('caution rules: near a limit, advisory only, with the same clear delay', () => {
  const cpu = c => feed({ temps: [{ chip: 'k10temp', label: 'Tctl', current: c }], gpus: [] });
  cpu(70); for (let s = 30000; s < 30100; s += 2) Telemetry.evaluate(at(s));   // settle: no earlier state
  cpu(82);
  const r = Telemetry.evaluate(at(30100));
  assert.deepEqual(r.cautionRules.map(c => [c.id, c.level, c.msg]), [['ctemp-warn', 'caution', 'ENGINEERING CAUTION · RUNNING HOT · CPU 82°C']], 'immediately, no hold');
  assert.deepEqual([r.raised, r.active], [[], []], 'never an alert');
  let flips = 0, was = true;
  for (let s = 30102, k = 0; s < 30400; s += 2, k++) {        // cooling through 80 °C with ±1.5 °C noise
    cpu(80 - (s - 30102) / 60 + (k % 2 ? 1.5 : -1.5));
    const on = Telemetry.evaluate(at(s)).cautionRules.length > 0;
    if (on !== was) flips++; was = on;
  }
  assert.equal(flips, 1, 'one change from caution to normal, no flickering');
  feed({ disks: [{ mount: '/', percent: 50 }, { mount: '/data', percent: 87.4 }] });
  assert.deepEqual(Telemetry.evaluate(at(31000)).cautionRules.map(c => c.msg), ['CARGO CAUTION · BAY /data AT 87%'], 'fullest disk named');
  feed({ cpu: { percent: 88 }, memory: { percent: 90 }, gpus: [{ temp: 79 }] });
  assert.deepEqual(Telemetry.evaluate(at(31002)).cautionRules.map(c => c.id).sort(), ['cpu-warn', 'disk-warn', 'gtemp-warn', 'mem-warn'], 'load, memory, GPU; disk still in its clear delay');
});

test('alert rules: temperatures and disks, yellow and red levels', () => {
  feed({ temps: [{ chip: 'coretemp', label: 'Package id 0', current: 92, high: 80, critical: 100 }] });
  Telemetry.evaluate(at(5000));
  const r = Telemetry.evaluate(at(5061));
  assert.deepEqual(r.raisedRules.map(x => [x.id, x.level]), [['ctemp', 'yellow']]);
  feed({ temps: [{ chip: 'k10temp', label: 'Tctl', current: 96 }] });
  Telemetry.evaluate(at(6000));
  const red = Telemetry.evaluate(at(6031));
  assert.ok(red.raisedRules.some(x => x.id === 'ctemp-red' && x.level === 'red'), 'CPU ≥ 95 °C for 30 s is red');
  feed({ gpus: [{ temp: 93 }] }); Telemetry.evaluate(at(7000));
  assert.ok(Telemetry.evaluate(at(7031)).raisedRules.some(x => x.id === 'gtemp-red'), 'GPU ≥ 92 °C for 30 s is red');
  feed({ disks: [{ mount: '/data', percent: 99.5 }] });
  const disk = Telemetry.evaluate(at(8000));
  assert.ok(disk.raisedRules.some(x => x.id === 'disk' && /\/data/.test(x.msg)) && disk.raisedRules.some(x => x.id === 'disk-red'), 'full disk: yellow and red at once');
});

test('CPU temperature sensor selection across common Linux drivers', () => {
  const pick = temps => (Telemetry.cpuTemp({ temps }) || {}).label;
  assert.equal(pick([{ chip: 'acpitz', label: 'acpitz' }, { chip: 'coretemp', label: 'Package id 0' }, { chip: 'coretemp', label: 'Core 0' }]), 'Package id 0');
  assert.equal(pick([{ chip: 'k10temp', label: 'Tccd1' }, { chip: 'k10temp', label: 'Tctl' }]), 'Tctl');
  assert.equal(pick([{ chip: 'acpitz', label: 'acpitz' }]), 'acpitz');
  assert.equal(pick([]), undefined);
});

test('stored settings: only values the dialog or URL could produce survive', () => {
  const D = { name: 'GREENWICH', lat: 51.4779, lon: -0.0015, clock: '24', units: 'metric', mode: 'calm', dim: 'auto', feeds: true, located: false, rotate: 5, helper: true, power: 'normal', wake: false };
  const clean = raw => StoredSettings.clean(raw, /** @type {any} */ (D));
  // a normal saved entry is kept as it is
  const saved = { name: 'VIENNA', lat: 48.21, lon: 16.37, clock: '12', units: 'imperial', mode: 'busy', dim: 'on', feeds: false, located: true, rotate: 0, helper: false, power: 'low', wake: true };
  assert.deepEqual(clean(saved), saved);
  // tampered values fall back to the defaults; markup never reaches the display
  const bad = clean({ mode: '<img src=x onerror=alert(1)>', dim: 'x', clock: 12, units: null, power: 'turbo', feeds: 'no',
    rotate: -3, name: 42, lat: 'NaN', lon: 16, located: true, extra: 'dropped', __proto__: { polluted: true } });
  assert.deepEqual(bad, D);
  assert.equal(/** @type {any} */ ({}).polluted, undefined);
  assert.deepEqual(clean({ lat: 95, lon: 0 }), D, 'latitude out of range');
  assert.deepEqual(clean({ lat: Infinity, lon: 0 }), D);
  assert.equal(clean({ name: 'a very long observer name indeed' }).name, 'A VERY LONG OBSERVER NAM', 'cut to 24 characters like the URL parameter');
  // not an object at all
  for (const raw of [null, 'x', 7, [1, 2], undefined]) assert.deepEqual(clean(raw), D);
});
