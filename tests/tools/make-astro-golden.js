/* Writes tests/fixtures/astro-golden.json: a snapshot of OUR engine's own output. The golden test
 * fails on any change to these numbers, so unintended changes (e.g. during refactoring) are caught.
 * After an intentional change to the astronomy, regenerate and commit the new snapshot:
 *   node tests/tools/make-astro-golden.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { reference: REF } = require('../js/load');

const r6 = x => +x.toFixed(6);
const snap = [];
for (const t of [...new Set(REF.positions.map(p => p.t))]) for (const [loc, [lat, lon]] of Object.entries(REF.locations)) {
  const s = Astro.snapshot(new Date(t), lat, lon);
  snap.push({ t, loc, lst: r6(s.lst), sun: [r6(s.sun.ra), r6(s.sun.dec), r6(s.sun.alt), r6(s.sun.az)],
    moon: [r6(s.moon.ra), r6(s.moon.dec), r6(s.moon.altTopo), r6(s.moon.az), r6(s.moon.illum), r6(s.moon.distKm)],
    planets: Object.fromEntries(s.planets.map(p => [p.id, [r6(p.ra), r6(p.dec), r6(p.alt), r6(p.az), r6(p.mag), r6(p.dist), r6(p.elongation)]])),
    helio: Object.fromEntries(['earth', 'ceres', 'vesta', 'pluto'].map(id => { const h = Astro.helioXYZ(id, new Date(t)); return [id, [r6(h.x), r6(h.y), r6(h.z)]]; })) });
}
const iso = d => (d ? d.toISOString() : null);
const start = new Date('2026-11-30T12:00:00Z');
const rs = Object.entries(REF.locations).map(([loc, [lat, lon]]) => { const e = Astro.riseSetEvents(start, lat, lon, 48); return { loc, ...Object.fromEntries(Object.entries(e).map(([k, v]) => [k, iso(v)])) }; });
const events = Astro.upcomingEvents(start, 400).map(e => ({ t: iso(e.t), title: e.title, detail: e.detail }));
const out = { note: 'Snapshot of js/astro.js output; regenerate with tests/tools/make-astro-golden.js after intentional changes.',
  snapshots: snap, riseSet: rs, events, fullMoon: iso(Astro.nextLunarPhase(start, 180)), season: { ...Astro.nextSeasonMarker(start), t: iso(Astro.nextSeasonMarker(start).t) } };
fs.writeFileSync(path.join(__dirname, '..', 'fixtures', 'astro-golden.json'), JSON.stringify(out) + '\n');
console.log(`wrote ${snap.length} snapshots, ${rs.length} rise/set sets, ${events.length} events`);
