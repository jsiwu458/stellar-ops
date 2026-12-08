/* ISS pass predictions: current orbital elements (TLE) + SGP4 propagation (satellite.js, MIT). */
(function (global) {
  'use strict';
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const KEY = 'stellar-ops-iss-tle';
  const RE = 6378.137;

  /** @type {IssPassState} */
  const P = { tle: null, status: 'wait', passes: [], computedAt: 0, fetchedAt: 0, source: null };

  function loadCached() {
    try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.line1 && c.line2) { P.tle = c; P.source = c.source + ' (CACHED)'; } } catch { /* no storage */ }
  }
  function save(t) { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* no storage */ } }

  async function fetchText(url, json) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return json ? r.json() : r.text(); }
    finally { clearTimeout(to); }
  }
  /** Get fresh elements: CelesTrak first, wheretheiss.at as fallback. */
  async function fetchTLE() {
    try {
      const txt = await fetchText('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE');
      const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const l1 = lines.find(l => l.startsWith('1 ')), l2 = lines.find(l => l.startsWith('2 '));
      if (l1 && l2) return { line1: l1, line2: l2, source: 'CELESTRAK', at: Date.now() };
    } catch { /* try fallback */ }
    const j = await fetchText('https://api.wheretheiss.at/v1/satellites/25544/tles', true);
    if (j && j.line1 && j.line2) return { line1: j.line1, line2: j.line2, source: 'WHERETHEISS.AT', at: Date.now() };
    throw new Error('no TLE');
  }

  function epochOf(line1) {
    const yy = +line1.slice(18, 20), day = +line1.slice(20, 32);
    const y = yy < 57 ? 2000 + yy : 1900 + yy;
    return new Date(Date.UTC(y, 0, 1) + (day - 1) * 86400e3);
  }

  /** Is the satellite (ECI km) in Earth's shadow? Cylindrical shadow model. */
  function inShadow(r, sunUnit) {
    const s = r.x * sunUnit.x + r.y * sunUnit.y + r.z * sunUnit.z;
    if (s > 0) return false;
    const px = r.x - s * sunUnit.x, py = r.y - s * sunUnit.y, pz = r.z - s * sunUnit.z;
    return Math.hypot(px, py, pz) < RE;
  }
  function sunUnitAt(t) {
    const s = Astro.sunState(t, 0, 0);
    const ra = s.ra * D2R, dec = s.dec * D2R;
    return { x: Math.cos(dec) * Math.cos(ra), y: Math.cos(dec) * Math.sin(ra), z: Math.sin(dec) };
  }

  /** Predict passes above minEl for the next `hours`. */
  function predict(lat, lon, from, hours, minEl) {
    const sat = global.satellite;
    if (!P.tle || !sat) return [];
    const rec = sat.twoline2satrec(P.tle.line1, P.tle.line2);
    const obs = { latitude: lat * D2R, longitude: lon * D2R, height: 0.2 };
    const look = t => {
      const pv = sat.propagate(rec, t);
      if (!pv || !pv.position || typeof pv.position === 'boolean') return null;
      const ecf = sat.eciToEcf(pv.position, sat.gstime(t));
      const la = sat.ecfToLookAngles(obs, ecf);
      return { el: la.elevation * R2D, az: ((la.azimuth * R2D) % 360 + 360) % 360, range: la.rangeSat, eci: pv.position };
    };
    const STEP = 20e3, t0 = from.getTime(), t1 = t0 + hours * 3600e3;
    const passes = [];
    let prev = look(new Date(t0));
    /** @type {any} pass in progress: aos, aosAz, max, maxT, samples; los and losAz are added when it ends */
    let cur = null;
    const edge = (ta, a, tb, b) => ta + (tb - ta) * (a.el / (a.el - b.el));   // linear interpolation to el = 0
    for (let t = t0 + STEP; t <= t1; t += STEP) {
      const l = look(new Date(t)); if (!l || !prev) { prev = l; continue; }
      if (prev.el < 0 && l.el >= 0) cur = { aos: new Date(edge(t - STEP, prev, t, l)), aosAz: l.az, max: l, maxT: new Date(t), samples: [] };
      if (cur) {
        if (l.el > cur.max.el) { cur.max = l; cur.maxT = new Date(t); }
        cur.samples.push({ t: new Date(t), l });
        if (l.el < 0) {
          cur.los = new Date(edge(t - STEP, prev, t, l)); cur.losAz = prev.az;
          if (cur.max.el >= minEl) passes.push(finish(cur, lat, lon));
          cur = null;
        }
      }
      prev = l;
    }
    return passes;
  }

  function finish(p, lat, lon) {
    // visible when the station is sunlit, above 10° and the observer's sky is dark (Sun below −6°)
    let visStart = null, visEnd = null;
    for (const s of p.samples) {
      if (s.l.el < 10) continue;
      const sunAlt = Astro.sunState(s.t, lat, lon).alt;
      const lit = !inShadow(s.l.eci, sunUnitAt(s.t));
      if (lit && sunAlt < -6) { visStart = visStart || s.t; visEnd = s.t; }
    }
    const mag = -1.3 + 5 * Math.log10(p.max.range / 1000);   // rough: standard magnitude at 1000 km, mid phase
    return { aos: p.aos, los: p.los, aosAz: p.aosAz, losAz: p.losAz, maxT: p.maxT, maxEl: p.max.el, maxAz: p.max.az,
      range: p.max.range, visible: !!visStart, visStart, visEnd, mag: Math.max(-4, Math.min(2, mag)) };
  }

  /** Background refresh: TLE every 12 h, passes every 30 min (or when forced). */
  // eslint-disable-next-line complexity -- older function (CC 17), split it when it is next changed
  async function refresh(lat, lon, opts) {
    opts = opts || {};
    if (!P.tle) loadCached();
    const stale = !P.tle || Date.now() - (P.tle.at || 0) > 12 * 3600e3;
    if (opts.feeds !== false && (stale || opts.forceTle)) {
      try { P.tle = await fetchTLE(); P.source = P.tle.source; save(P.tle); P.status = 'ok'; }
      catch { P.status = P.tle ? 'stale' : 'err'; }
    } else if (P.tle && P.status === 'wait') P.status = 'ok';
    if (!P.tle) { P.passes = []; return P; }
    if (opts.force || Date.now() - P.computedAt > 30 * 60e3 || P.lat !== lat || P.lon !== lon) {
      P.passes = predict(lat, lon, new Date(Date.now() - 15 * 60e3), 48, 10);
      P.computedAt = Date.now(); P.lat = lat; P.lon = lon;
    }
    P.epoch = epochOf(P.tle.line1);
    return P;
  }

  global.ISSPass = Object.assign(P, { refresh, predict, epochOf, _inShadow: inShadow });
})(window);
