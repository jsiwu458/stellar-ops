/* Astronomy engine (js/astro.js) against an independent reference (tests/fixtures, from
 * astronomy-engine). Tolerances are what a sky display needs, with margin over measured errors. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reference: REF } = require('./load');

const D2R = Math.PI / 180;
const sepArcmin = (a1, z1, a2, z2) => {
  const c = Math.sin(a1 * D2R) * Math.sin(a2 * D2R) + Math.cos(a1 * D2R) * Math.cos(a2 * D2R) * Math.cos((z1 - z2) * D2R);
  return Math.acos(Math.min(1, Math.max(-1, c))) / D2R * 60;
};
const minutes = (a, b) => Math.abs(new Date(a) - new Date(b)) / 60e3;

test('positions: Sun, Moon and planets within 3 arcminutes (2000–2040, 4 locations)', () => {
  let worst = 0, where = '';
  for (const r of REF.positions) {
    const [lat, lon] = REF.locations[r.loc];
    const s = Astro.snapshot(new Date(r.t), lat, lon);
    const b = r.body === 'sun' ? s.sun : r.body === 'moon' ? { alt: s.moon.altTopo, az: s.moon.az } : s.planets.find(p => p.id === r.body);
    const e = sepArcmin(b.alt, b.az, r.alt, r.az);
    if (e > worst) { worst = e; where = `${r.body} ${r.loc} ${r.t}`; }
  }
  assert.ok(worst < 3, `worst error ${worst.toFixed(2)}′ (${where})`);
});

test('rise and set times: Sun within 1 min, Moon within 1.5 min; polar day/night detected', () => {
  for (const r of REF.riseSet) {
    const [lat, lon] = REF.locations[r.loc];
    const ev = Astro.riseSetEvents(new Date(r.t), lat, lon, 48);
    for (const [k, tol] of [['sunrise', 1], ['sunset', 1], ['moonrise', 1.5], ['moonset', 1.5]]) {
      const ours = ev[k] && ev[k].toISOString(), ref = r[k];
      const label = `${k} ${r.loc} from ${r.t}`;
      if (!ref) { assert.equal(ours, null, `${label}: reference has none, we have ${ours}`); continue; }
      assert.ok(ours, `${label}: we found none, reference ${ref}`);
      assert.ok(minutes(ours, ref) < tol, `${label}: ${ours} vs ${ref}`);
    }
  }
});

test('lunar phases: next full and new moon within 15 minutes', () => {
  for (const r of REF.phases) {
    const t = new Date(r.t);
    assert.ok(minutes(Astro.nextLunarPhase(t, 180), r.full) < 15, `full moon after ${r.t}`);
    assert.ok(minutes(Astro.nextLunarPhase(t, 0), r.new) < 15, `new moon after ${r.t}`);
  }
});

test('equinoxes and solstices within 15 minutes, with the right names', () => {
  const names = { mar: 'MARCH EQUINOX', jun: 'JUNE SOLSTICE', sep: 'SEPTEMBER EQUINOX', dec: 'DECEMBER SOLSTICE' };
  for (const s of REF.seasons) for (const k of ['mar', 'jun', 'sep', 'dec']) {
    const m = Astro.nextSeasonMarker(new Date(new Date(s[k]) - 5 * 86400e3));
    assert.equal(m.name, names[k]);
    assert.ok(minutes(m.t, s[k]) < 15, `${names[k]} ${s.year}: ${m.t.toISOString()} vs ${s[k]}`);
  }
});

test('upcoming events: oppositions, conjunctions and greatest elongations', () => {
  const ev = Astro.upcomingEvents(new Date(REF.events.start), 400);
  const find = (title) => ev.find(e => e.title === title);
  for (const [body, t] of Object.entries(REF.events.opposition)) {
    const e = find(`${body.toUpperCase()} AT OPPOSITION`);
    if (minutes(t, REF.events.start) > 400 * 1440) continue;
    assert.ok(e, `${body} opposition missing`);
    assert.ok(minutes(e.t, t) < 120, `${body} opposition ${e.t.toISOString()} vs ${t}`);
  }
  for (const kind of ['inferior', 'superior']) for (const [body, t] of Object.entries(REF.events[kind])) {
    if (minutes(t, REF.events.start) > 400 * 1440) continue;
    const e = find(`${body.toUpperCase()} ${kind.toUpperCase()} CONJUNCTION`);
    assert.ok(e && minutes(e.t, t) < 120, `${body} ${kind} conjunction ${e && e.t.toISOString()} vs ${t}`);
  }
  for (const [body, r] of Object.entries(REF.events.elongation)) {
    const e = ev.find(x => x.title.startsWith(`${body.toUpperCase()} GREATEST ELONGATION`));
    assert.ok(e && minutes(e.t, r.t) < 360, `${body} elongation ${e && e.t.toISOString()} vs ${r.t}`);
    assert.ok(e.title.endsWith(r.sky === 'evening' ? 'EAST' : 'WEST'), `${body} elongation side: ${e.title} vs ${r.sky}`);
    assert.ok(Math.abs(parseFloat(e.detail) - r.deg) < 0.3, `${body} elongation angle: ${e.detail} vs ${r.deg}°`);
  }
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].t >= ev[i - 1].t, 'events are sorted by time');
});

test('Pluto heliocentric longitude within 0.05° and distance within 0.01 AU', () => {
  for (const r of REF.pluto) {
    const p = Astro.helioXYZ('pluto', new Date(r.t));
    const dl = Math.abs(((p.lon - r.lon + 540) % 360) - 180);
    assert.ok(dl < 0.05, `${r.t}: longitude ${p.lon.toFixed(3)} vs ${r.lon}`);
    assert.ok(Math.abs(p.r - r.r) < 0.01, `${r.t}: distance ${p.r.toFixed(3)} vs ${r.r}`);
  }
});

test('stardate: fixed formula, increases with time', () => {
  assert.equal(Astro.stardate(new Date('2026-01-01T00:00:00Z')).toFixed(1), '39000.0');
  assert.equal(Astro.stardate(new Date('1987-01-01T00:00:00Z')).toFixed(1), '0.0', 'year zero: TNG premiered in 1987');
  assert.ok(Astro.stardate(new Date('2026-07-01T00:00:00Z')) > Astro.stardate(new Date('2026-06-30T00:00:00Z')));
});

// ---- golden snapshot: catches ANY change to the engine's numbers, not just loss of accuracy ----
const GOLD = require('../fixtures/astro-golden.json');
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs snapshot ${b}`);

test('golden snapshot: positions unchanged (within 0.001°)', () => {
  for (const g of GOLD.snapshots) {
    const [lat, lon] = REF.locations[g.loc];
    const s = Astro.snapshot(new Date(g.t), lat, lon), at = `${g.loc} ${g.t}`;
    close(s.lst, g.lst, 1e-3, `LST ${at}`);
    [s.sun.ra, s.sun.dec, s.sun.alt, s.sun.az].forEach((v, i) => close(v, g.sun[i], 1e-3, `sun[${i}] ${at}`));
    [s.moon.ra, s.moon.dec, s.moon.altTopo, s.moon.az, s.moon.illum].forEach((v, i) => close(v, g.moon[i], 1e-3, `moon[${i}] ${at}`));
    close(s.moon.distKm, g.moon[5], 1, `moon distance ${at}`);
    for (const p of s.planets) [p.ra, p.dec, p.alt, p.az, p.mag, p.dist, p.elongation].forEach((v, i) => close(v, g.planets[p.id][i], 1e-3, `${p.id}[${i}] ${at}`));
    for (const [id, xyz] of Object.entries(g.helio)) { const h = Astro.helioXYZ(id, new Date(g.t)); [h.x, h.y, h.z].forEach((v, i) => close(v, xyz[i], 1e-6, `${id} helio[${i}] ${at}`)); }
  }
});

test('golden snapshot: rise/set times, events and phases unchanged (within 1 s)', () => {
  const start = new Date('2026-11-30T12:00:00Z');
  for (const g of GOLD.riseSet) {
    const [lat, lon] = REF.locations[g.loc];
    const e = Astro.riseSetEvents(start, lat, lon, 48);
    for (const k of Object.keys(e)) {
      if (g[k] === null) { assert.equal(e[k], null, `${k} ${g.loc}`); continue; }
      assert.ok(Math.abs(e[k] - new Date(g[k])) <= 1000, `${k} ${g.loc}: ${e[k] && e[k].toISOString()} vs ${g[k]}`);
    }
  }
  const ev = Astro.upcomingEvents(start, 400);
  assert.deepEqual(ev.map(e => e.title), GOLD.events.map(e => e.title), 'same events in the same order');
  ev.forEach((e, i) => { assert.ok(Math.abs(e.t - new Date(GOLD.events[i].t)) <= 1000, `${e.title}`); assert.equal(e.detail, GOLD.events[i].detail, `${e.title} detail`); });
  assert.ok(Math.abs(Astro.nextLunarPhase(start, 180) - new Date(GOLD.fullMoon)) <= 1000, 'next full moon');
  assert.equal(Astro.nextSeasonMarker(start).name, GOLD.season.name);
});
