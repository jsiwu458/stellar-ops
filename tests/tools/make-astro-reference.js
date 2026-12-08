/* Generates tests/fixtures/astro-reference.json from an independent ephemeris library, so the
 * astronomy tests compare our engine against outside values rather than against itself.
 *
 * Only needed to regenerate the fixture, not to run the tests:
 *   npm install --no-save astronomy-engine@2.1.19
 *   node tests/tools/make-astro-reference.js
 */
'use strict';
const A = require('astronomy-engine');
const fs = require('fs');
const path = require('path');

const LOCATIONS = { vienna: [48.21, 16.37], sydney: [-33.87, 151.21], quito: [-0.18, -78.47], tromso: [69.65, 18.96] };
const TIMES = ['2000-01-01T12:00:00Z', '2015-07-14T11:49:00Z', '2025-03-14T06:58:00Z', '2026-11-30T20:00:00Z', '2030-07-01T02:00:00Z', '2040-01-01T00:00:00Z'];
const BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const iso = d => (d ? d.toISOString() : null);

const positions = [];
for (const t of TIMES) for (const [loc, [lat, lon]] of Object.entries(LOCATIONS)) {
  const obs = new A.Observer(lat, lon, 0), date = new Date(t);
  for (const b of BODIES) {
    const eq = A.Equator(A.Body[b], date, obs, true, true);          // topocentric, of date, aberration
    const hor = A.Horizon(date, obs, eq.ra, eq.dec, null);             // no refraction
    positions.push({ t, loc, body: b.toLowerCase(), alt: +hor.altitude.toFixed(5), az: +hor.azimuth.toFixed(5) });
  }
}

const riseSet = [];
for (const [loc, [lat, lon]] of Object.entries(LOCATIONS)) for (const t of ['2026-11-30T12:00:00Z', '2026-06-21T00:00:00Z']) {
  const obs = new A.Observer(lat, lon, 0), date = new Date(t);
  const find = (body, dir) => { const r = A.SearchRiseSet(A.Body[body], obs, dir, date, 2); return r ? r.date : null; };
  riseSet.push({ t, loc, sunrise: iso(find('Sun', +1)), sunset: iso(find('Sun', -1)), moonrise: iso(find('Moon', +1)), moonset: iso(find('Moon', -1)) });
}

const phases = [];
for (const t of ['2026-11-30T12:00:00Z', '2027-06-01T00:00:00Z', '2031-02-15T00:00:00Z']) {
  const d = new Date(t);
  phases.push({ t, full: iso(A.SearchMoonPhase(180, d, 40).date), new: iso(A.SearchMoonPhase(0, d, 40).date) });
}

const seasons = [2026, 2030].map(y => { const s = A.Seasons(y); return { year: y, mar: iso(s.mar_equinox.date), jun: iso(s.jun_solstice.date), sep: iso(s.sep_equinox.date), dec: iso(s.dec_solstice.date) }; });

const start = new Date('2026-11-30T12:00:00Z');
const events = { start: iso(start), opposition: {}, inferior: {}, superior: {}, elongation: {} };
for (const b of ['Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) events.opposition[b.toLowerCase()] = iso(A.SearchRelativeLongitude(A.Body[b], 0, start).date);
for (const b of ['Mercury', 'Venus']) {
  events.inferior[b.toLowerCase()] = iso(A.SearchRelativeLongitude(A.Body[b], 0, start).date);
  events.superior[b.toLowerCase()] = iso(A.SearchRelativeLongitude(A.Body[b], 180, start).date);
  const e = A.SearchMaxElongation(A.Body[b], start);
  events.elongation[b.toLowerCase()] = { t: iso(e.time.date), deg: +e.elongation.toFixed(2), sky: e.visibility };
}

const pluto = ['2000-01-01T12:00:00Z', '2015-07-14T11:49:00Z', '2026-11-30T12:00:00Z', '2040-01-01T00:00:00Z'].map(t => {
  const v = A.HelioVector(A.Body.Pluto, new Date(t)); return { t, lon: +A.Ecliptic(v).elon.toFixed(4), r: +v.Length().toFixed(4) };
});

const out = { source: 'astronomy-engine 2.1.19', generated: new Date().toISOString().slice(0, 10), locations: LOCATIONS, positions, riseSet, phases, seasons, events, pluto };
fs.writeFileSync(path.join(__dirname, '..', 'fixtures', 'astro-reference.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${positions.length} positions, ${riseSet.length} rise/set sets, ${phases.length} phase sets, ${seasons.length} season sets, events, ${pluto.length} Pluto points`);
