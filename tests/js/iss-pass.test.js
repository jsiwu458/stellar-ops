/* ISS pass prediction (js/iss-pass.js): pass finding against a brute-force SGP4 search, shadow model,
 * TLE epoch parsing. Uses a synthetic but well-formed ISS orbit, so no network is needed. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./load');

const D2R = Math.PI / 180;
const checksum = l => { let s = 0; for (const c of l) s += c === '-' ? 1 : /\d/.test(c) ? +c : 0; return l + (s % 10); };
const LINE1 = checksum('1 25544U 98067A   26334.50000000  .00016717  00000-0  30306-3 0  999');
const LINE2 = checksum('2 25544  51.6400 120.0000 0002000  90.0000 270.0000 15.50000000 12345');
const LAT = 48.21, LON = 16.37, FROM = new Date('2026-11-30T12:00:00Z');

ISSPass.tle = { line1: LINE1, line2: LINE2, source: 'TEST', at: Date.now() };
const passes = ISSPass.predict(LAT, LON, FROM, 48, 10);

test('finds a realistic set of passes: 3–7 per day above 10°, each 2–12 minutes horizon to horizon', () => {
  assert.ok(passes.length >= 6 && passes.length <= 14, `${passes.length} passes in 48 h`);
  for (const p of passes) {
    const min = (p.los - p.aos) / 60e3;
    assert.ok(min > 2 && min < 12, `pass at ${p.aos.toISOString()} lasts ${min.toFixed(1)} min`);
    assert.ok(p.maxEl >= 10 && p.maxEl <= 90 && p.maxT >= p.aos && p.maxT <= p.los);
  }
});

test('rise and set times agree with a 1-second brute-force SGP4 search within 3 seconds', () => {
  const rec = satellite.twoline2satrec(LINE1, LINE2), obs = { latitude: LAT * D2R, longitude: LON * D2R, height: 0.2 };
  const el = t => satellite.ecfToLookAngles(obs, satellite.eciToEcf(satellite.propagate(rec, new Date(t)).position, satellite.gstime(new Date(t)))).elevation;
  for (const p of passes) for (const [t, rising] of [[p.aos, true], [p.los, false]]) {
    let s = t.getTime() - 60e3;
    while ((el(s) > 0) !== rising) s += 1000;
    assert.ok(Math.abs(s - t) <= 3000, `${rising ? 'rise' : 'set'} ${t.toISOString()} vs brute force ${new Date(s).toISOString()}`);
  }
});

test('visibility: only passes with a dark sky and a sunlit station count as visible', () => {
  for (const p of passes.filter(x => x.visible)) {
    assert.ok(p.visStart <= p.visEnd);
    assert.ok(Astro.sunState(p.visStart, LAT, LON).alt < -6, `visible pass at ${p.visStart.toISOString()} in a light sky`);
  }
  for (const p of passes) if (Astro.sunState(p.maxT, LAT, LON).alt > 0) assert.equal(p.visible, false, `daytime pass ${p.maxT.toISOString()} marked visible`);
});

test("Earth's shadow: cylindrical model", () => {
  const sun = { x: 1, y: 0, z: 0 };
  assert.equal(ISSPass._inShadow({ x: -7000, y: 0, z: 0 }, sun), true, 'directly behind the Earth');
  assert.equal(ISSPass._inShadow({ x: 7000, y: 0, z: 0 }, sun), false, 'sunward side');
  assert.equal(ISSPass._inShadow({ x: -7000, y: 6500, z: 0 }, sun), false, 'behind, but outside the shadow cylinder');
});

test('TLE epoch parsing (two-digit years, day of year with fraction)', () => {
  assert.equal(ISSPass.epochOf(LINE1).toISOString(), '2026-11-30T12:00:00.000Z');
  assert.equal(ISSPass.epochOf('1 25544U 98067A   99001.00000000').toISOString(), '1999-01-01T00:00:00.000Z');
});
