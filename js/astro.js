/* Stellar Ops — offline astronomy engine.
 * Low-precision orbital-element method (after Paul Schlyter's "How to compute
 * planetary positions"), good to roughly 1-2 arcminutes for planets and a few
 * arcminutes for the Moon — far more than enough for a sky display.
 */
(function (global) {
  'use strict';
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const sind = x => Math.sin(x * D2R), cosd = x => Math.cos(x * D2R);
  const atan2d = (y, x) => Math.atan2(y, x) * R2D;
  const asind = x => Math.asin(Math.max(-1, Math.min(1, x))) * R2D;
  const rev = x => ((x % 360) + 360) % 360;
  const SYNODIC = 29.530588853;
  const EARTH_RADIUS_KM = 6378.137;
  const AU_KM = 149597870.7;

  const julian = date => date.getTime() / 86400000 + 2440587.5;
  const dayNum = date => julian(date) - 2451543.5;          // Schlyter epoch
  const obliquity = d => 23.4393 - 3.563e-7 * d;

  function gmst(date) {
    const d = julian(date) - 2451545.0, T = d / 36525;
    return rev(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - T * T * T / 38710000);
  }

  function kepler(M, e) {
    let E = M + R2D * e * sind(M) * (1 + e * cosd(M));
    for (let k = 0; k < 10; k++) {
      const dE = (E - R2D * e * sind(E) - M) / (1 - e * cosd(E));
      E -= dE;
      if (Math.abs(dE) < 1e-7) break;
    }
    return E;
  }

  const ELEMENTS = {
    mercury: d => ({ N: 48.3313 + 3.24587e-5 * d, i: 7.0047 + 5.0e-8 * d, w: 29.1241 + 1.01444e-5 * d, a: 0.387098, e: 0.205635 + 5.59e-10 * d, M: 168.6562 + 4.0923344368 * d }),
    venus:   d => ({ N: 76.6799 + 2.46590e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.8910 + 1.38374e-5 * d, a: 0.723330, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d }),
    mars:    d => ({ N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d }),
    jupiter: d => ({ N: 100.4542 + 2.76854e-5 * d, i: 1.3030 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.8950 + 0.0830853001 * d }),
    saturn:  d => ({ N: 113.6634 + 2.38980e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.9670 + 0.0334442282 * d }),
    uranus:  d => ({ N: 74.0005 + 1.3978e-5 * d, i: 0.7733 + 1.9e-8 * d, w: 96.6612 + 3.0565e-5 * d, a: 19.18171 - 1.55e-8 * d, e: 0.047318 + 7.45e-9 * d, M: 142.5905 + 0.011725806 * d }),
    neptune: d => ({ N: 131.7806 + 3.0173e-5 * d, i: 1.7700 - 2.55e-7 * d, w: 272.8461 - 6.027e-6 * d, a: 30.05826 + 3.313e-8 * d, e: 0.008606 + 2.15e-9 * d, M: 260.2471 + 0.005995147 * d }),
  };

  // Bodies on J2000-referred elements: precess the node so longitudes are of-date like the rest.
  const PRECESS = 3.8246e-5;  // degrees per day
  const minor = (m) => d => { const t = d - 1.5; const n = 0.9856076686 / Math.pow(m.a, 1.5);
    return { N: m.N + PRECESS * t, i: m.i, w: m.w, a: m.a, e: m.e, M: m.M0 + n * (t - m.ep) }; };
  // Ceres and Vesta: osculating elements with mean anomaly calibrated on observed oppositions (2023-2025).
  ELEMENTS.ceres = minor({ a: 2.7675, e: 0.0785, i: 10.594, N: 80.305 - PRECESS * 9406, w: 73.597, M0: 220.82, ep: 9406.0 });
  ELEMENTS.vesta = minor({ a: 2.3615, e: 0.0887, i: 7.142, N: 103.81 - PRECESS * 9253, w: 150.73, M0: 332.76, ep: 9253.0 });
  // Pluto: JPL approximate Keplerian elements (Standish), J2000 frame.
  ELEMENTS.pluto = d => { const t = (d - 1.5) / 36525;
    const L = 238.92903833 + 145.20780515 * t, wbar = 224.06891629 - 0.04062942 * t, N = 110.30393684 - 0.01183482 * t;
    return { N: N + PRECESS * (d - 1.5), i: 17.14001206 + 0.00004818 * t, w: wbar - N, a: 39.48211675 - 0.00031596 * t,
      e: 0.24882730 + 0.00005170 * t, M: L - wbar }; };

  const PLANETS = [
    { id: 'mercury', name: 'MERCURY', color: '#c9b8a6', mag: (r, R, FV) => -0.36 + 5 * Math.log10(r * R) + 0.027 * FV + 2.2e-13 * FV ** 6 },
    { id: 'venus',   name: 'VENUS',   color: '#fff1c2', mag: (r, R, FV) => -4.34 + 5 * Math.log10(r * R) + 0.013 * FV + 4.2e-7 * FV ** 3 },
    { id: 'mars',    name: 'MARS',    color: '#ff7a52', mag: (r, R, FV) => -1.51 + 5 * Math.log10(r * R) + 0.016 * FV },
    { id: 'jupiter', name: 'JUPITER', color: '#ffd29a', mag: (r, R, FV) => -9.25 + 5 * Math.log10(r * R) + 0.014 * FV },
    { id: 'saturn',  name: 'SATURN',  color: '#f3dc8e', mag: (r, R, FV) => -9.0 + 5 * Math.log10(r * R) + 0.044 * FV },
    { id: 'uranus',  name: 'URANUS',  color: '#9fe8ef', mag: (r, R, FV) => -7.15 + 5 * Math.log10(r * R) + 0.001 * FV },
    { id: 'neptune', name: 'NEPTUNE', color: '#7f9cff', mag: (r, R, FV) => -6.90 + 5 * Math.log10(r * R) + 0.001 * FV },
  ];

  function sunEcliptic(d) {
    const w = 282.9404 + 4.70935e-5 * d;
    const e = 0.016709 - 1.151e-9 * d;
    const M = rev(356.0470 + 0.9856002585 * d);
    const E = kepler(M, e);
    const xv = cosd(E) - e, yv = Math.sqrt(1 - e * e) * sind(E);
    const v = atan2d(yv, xv), r = Math.hypot(xv, yv);
    const lon = rev(v + w);
    return { lon, lat: 0, r, M, w, x: r * cosd(lon), y: r * sind(lon), z: 0 };
  }

  function heliocentric(id, d) {
    const el = ELEMENTS[id](d);
    const M = rev(el.M), E = kepler(M, el.e);
    const xv = el.a * (cosd(E) - el.e), yv = el.a * Math.sqrt(1 - el.e * el.e) * sind(E);
    const v = atan2d(yv, xv), r = Math.hypot(xv, yv);
    const vw = v + el.w;
    const xh = r * (cosd(el.N) * cosd(vw) - sind(el.N) * sind(vw) * cosd(el.i));
    const yh = r * (sind(el.N) * cosd(vw) + cosd(el.N) * sind(vw) * cosd(el.i));
    const zh = r * sind(vw) * sind(el.i);
    return { lon: rev(atan2d(yh, xh)), lat: atan2d(zh, Math.hypot(xh, yh)), r };
  }

  function perturb(id, h, d) {
    const Mj = rev(19.8950 + 0.0830853001 * d);
    const Ms = rev(316.9670 + 0.0334442282 * d);
    const Mu = rev(142.5905 + 0.011725806 * d);
    if (id === 'jupiter') {
      h.lon += -0.332 * sind(2 * Mj - 5 * Ms - 67.6) - 0.056 * sind(2 * Mj - 2 * Ms + 21)
        + 0.042 * sind(3 * Mj - 5 * Ms + 21) - 0.036 * sind(Mj - 2 * Ms) + 0.022 * cosd(Mj - Ms)
        + 0.023 * sind(2 * Mj - 3 * Ms + 52) - 0.016 * sind(Mj - 5 * Ms - 69);
    } else if (id === 'saturn') {
      h.lon += 0.812 * sind(2 * Mj - 5 * Ms - 67.6) - 0.229 * cosd(2 * Mj - 4 * Ms - 2)
        + 0.119 * sind(Mj - 2 * Ms - 3) + 0.046 * sind(2 * Mj - 6 * Ms - 69) + 0.014 * sind(Mj - 3 * Ms + 32);
      h.lat += -0.020 * cosd(2 * Mj - 4 * Ms - 2) + 0.018 * sind(2 * Mj - 6 * Ms - 49);
    } else if (id === 'uranus') {
      h.lon += 0.040 * sind(Ms - 2 * Mu + 6) + 0.035 * sind(Ms - 3 * Mu + 33) - 0.015 * sind(Mj - Mu + 20);
    }
    return h;
  }

  function eclToEq(x, y, z, ecl) {
    const xe = x, ye = y * cosd(ecl) - z * sind(ecl), ze = y * sind(ecl) + z * cosd(ecl);
    return { ra: rev(atan2d(ye, xe)), dec: atan2d(ze, Math.hypot(xe, ye)), dist: Math.hypot(xe, ye, ze) };
  }

  function moonEcliptic(d) {
    const N = 125.1228 - 0.0529538083 * d, i = 5.1454, w = 318.0634 + 0.1643573223 * d;
    const a = 60.2666, e = 0.054900, Mm = rev(115.3654 + 13.0649929509 * d);
    const E = kepler(Mm, e);
    const xv = a * (cosd(E) - e), yv = a * Math.sqrt(1 - e * e) * sind(E);
    const v = atan2d(yv, xv);
    let r = Math.hypot(xv, yv);
    const vw = v + w;
    const xh = r * (cosd(N) * cosd(vw) - sind(N) * sind(vw) * cosd(i));
    const yh = r * (sind(N) * cosd(vw) + cosd(N) * sind(vw) * cosd(i));
    const zh = r * sind(vw) * sind(i);
    let lon = atan2d(yh, xh), lat = atan2d(zh, Math.hypot(xh, yh));
    const sun = sunEcliptic(d);
    const Ms = sun.M, Ls = sun.M + sun.w, Lm = Mm + w + N;
    const D = Lm - Ls, F = Lm - N;
    lon += -1.274 * sind(Mm - 2 * D) + 0.658 * sind(2 * D) - 0.186 * sind(Ms)
      - 0.059 * sind(2 * Mm - 2 * D) - 0.057 * sind(Mm - 2 * D + Ms) + 0.053 * sind(Mm + 2 * D)
      + 0.046 * sind(2 * D - Ms) + 0.041 * sind(Mm - Ms) - 0.035 * sind(D)
      - 0.031 * sind(Mm + Ms) - 0.015 * sind(2 * F - 2 * D) + 0.011 * sind(Mm - 4 * D);
    lat += -0.173 * sind(F - 2 * D) - 0.055 * sind(Mm - F - 2 * D) - 0.046 * sind(Mm + F - 2 * D)
      + 0.033 * sind(F + 2 * D) + 0.017 * sind(2 * Mm + F);
    r += -0.58 * cosd(Mm - 2 * D) - 0.46 * cosd(2 * D);
    return { lon: rev(lon), lat, r };
  }

  /** Equatorial -> horizontal. Returns geometric altitude and azimuth (N=0, E=90). */
  function altAz(ra, dec, lst, lat) {
    const H = lst - ra;
    const alt = asind(sind(lat) * sind(dec) + cosd(lat) * cosd(dec) * cosd(H));
    const az = rev(atan2d(-sind(H) * cosd(dec), sind(dec) * cosd(lat) - cosd(dec) * sind(lat) * cosd(H)));
    return { alt, az };
  }

  /** Approximate atmospheric refraction (degrees) to add to a geometric altitude. */
  function refraction(alt) {
    if (alt < -1.5) return 0;
    const h = Math.max(alt, -1);
    return (1.02 / Math.tan((h + 10.3 / (h + 5.11)) * D2R)) / 60;
  }

  function sunState(date, lat, lon) {
    const d = dayNum(date), ecl = obliquity(d);
    const s = sunEcliptic(d);
    const eq = eclToEq(s.x, s.y, 0, ecl);
    const lst = rev(gmst(date) + lon);
    const h = altAz(eq.ra, eq.dec, lst, lat);
    return { lon: s.lon, r: s.r, ra: eq.ra, dec: eq.dec, alt: h.alt, az: h.az };
  }

  function moonState(date, lat, lon) {
    const d = dayNum(date), ecl = obliquity(d);
    const m = moonEcliptic(d);
    const x = m.r * cosd(m.lon) * cosd(m.lat), y = m.r * sind(m.lon) * cosd(m.lat), z = m.r * sind(m.lat);
    const eq = eclToEq(x, y, z, ecl);
    const lst = rev(gmst(date) + lon);
    const h = altAz(eq.ra, eq.dec, lst, lat);
    const parallax = asind(1 / m.r);
    return { lon: m.lon, lat: m.lat, rEarth: m.r, distKm: m.r * EARTH_RADIUS_KM, ra: eq.ra, dec: eq.dec,
      alt: h.alt, az: h.az, altTopo: h.alt - parallax * cosd(h.alt), parallax };
  }

  /** Full sky snapshot for an observer. */
  function snapshot(date, lat, lon) {
    const d = dayNum(date), ecl = obliquity(d);
    const lst = rev(gmst(date) + lon);
    const sunE = sunEcliptic(d);
    const sunEq = eclToEq(sunE.x, sunE.y, 0, ecl);
    const sunH = altAz(sunEq.ra, sunEq.dec, lst, lat);
    const sun = /** @type {SnapshotSun} */ ({ name: 'SOL', lon: sunE.lon, r: sunE.r, ra: sunEq.ra, dec: sunEq.dec, alt: sunH.alt, az: sunH.az });
    sun.altApp = sun.alt + refraction(sun.alt);

    const moon = /** @type {SnapshotMoon} */ (moonState(date, lat, lon));
    moon.name = 'LUNA';
    moon.altApp = moon.altTopo + refraction(moon.altTopo);
    const dl = rev(moon.lon - sun.lon);
    const elong = Math.acos(cosd(moon.lon - sun.lon) * cosd(moon.lat)) * R2D;
    moon.elongation = elong;
    moon.illum = (1 - cosd(elong)) / 2;
    moon.waxing = dl < 180;
    moon.phaseAngleDeg = dl;          // 0 new, 90 first quarter, 180 full, 270 last quarter
    moon.age = dl / 360 * SYNODIC;
    moon.phaseName = phaseName(dl);

    const planets = PLANETS.map(p => {
      const h = perturb(p.id, heliocentric(p.id, d), d);
      const xh = h.r * cosd(h.lon) * cosd(h.lat), yh = h.r * sind(h.lon) * cosd(h.lat), zh = h.r * sind(h.lat);
      const xg = xh + sunE.x, yg = yh + sunE.y, zg = zh;
      const eq = eclToEq(xg, yg, zg, ecl);
      const hz = altAz(eq.ra, eq.dec, lst, lat);
      const R = eq.dist, r = h.r, s = sunE.r;
      const FV = Math.acos(Math.max(-1, Math.min(1, (r * r + R * R - s * s) / (2 * r * R)))) * R2D;
      const elongSun = Math.acos(Math.max(-1, Math.min(1, (s * s + R * R - r * r) / (2 * s * R)))) * R2D;
      return { id: p.id, name: p.name, color: p.color, ra: eq.ra, dec: eq.dec, dist: R, helioDist: r,
        alt: hz.alt, az: hz.az, altApp: hz.alt + refraction(hz.alt), mag: p.mag(r, R, FV), elongation: elongSun,
        lightMin: R * AU_KM / 299792.458 / 60 };
    });

    return { date, jd: julian(date), lst, gmst: gmst(date), obliquity: ecl, sun, moon, planets };
  }

  function phaseName(dl) {
    if (dl < 6 || dl >= 354) return 'NEW MOON';
    if (dl < 84) return 'WAXING CRESCENT';
    if (dl < 96) return 'FIRST QUARTER';
    if (dl < 174) return 'WAXING GIBBOUS';
    if (dl < 186) return 'FULL MOON';
    if (dl < 264) return 'WANING GIBBOUS';
    if (dl < 276) return 'LAST QUARTER';
    return 'WANING CRESCENT';
  }

  /** Find threshold crossings of fn(t) between t0 and t1 (ms), sampled at stepMs, refined by bisection. */
  function crossings(fn, t0, t1, stepMs, threshold) {
    const out = [];
    let tPrev = t0, vPrev = fn(t0) - threshold;
    for (let t = t0 + stepMs; t <= t1; t += stepMs) {
      const v = fn(t) - threshold;
      if ((vPrev < 0) !== (v < 0)) {
        let a = tPrev, b = t, va = vPrev;
        for (let k = 0; k < 18; k++) {
          const m = (a + b) / 2, vm = fn(m) - threshold;
          if ((va < 0) === (vm < 0)) { a = m; va = vm; } else { b = m; }
        }
        out.push({ t: new Date((a + b) / 2), rising: v > vPrev });
      }
      tPrev = t; vPrev = v;
    }
    return out;
  }

  /** Rise/set/twilight events for the Sun and Moon, from `from` over the next `hours`. */
  function riseSetEvents(from, lat, lon, hours) {
    const t0 = from.getTime(), t1 = t0 + hours * 3600e3;
    const sunAlt = t => sunState(new Date(t), lat, lon).alt;
    const moonAlt = t => moonState(new Date(t), lat, lon).alt;
    const step = 6 * 60e3;
    const sunEv = crossings(sunAlt, t0, t1, step, -0.833);
    const civil = crossings(sunAlt, t0, t1, step, -6);
    const astro = crossings(sunAlt, t0, t1, step, -18);
    const moonEv = crossings(moonAlt, t0, t1, step, 0.125);
    const first = (list, rising) => (list.find(e => e.rising === rising) || {}).t || null;
    return {
      sunrise: first(sunEv, true), sunset: first(sunEv, false),
      civilDawn: first(civil, true), civilDusk: first(civil, false),
      astroDawn: first(astro, true), astroDusk: first(astro, false),
      moonrise: first(moonEv, true), moonset: first(moonEv, false),
    };
  }

  /** Altitude profile of Sun and Moon for a 24h window (for charting). */
  function altitudeProfile(start, lat, lon, samples) {
    const out = [];
    const span = 24 * 3600e3;
    for (let k = 0; k <= samples; k++) {
      const t = new Date(start.getTime() + span * k / samples);
      out.push({ t, sun: sunState(t, lat, lon).alt, moon: moonState(t, lat, lon).altTopo });
    }
    return out;
  }

  /** Next time the Sun-Moon elongation in longitude reaches `target` degrees. */
  function nextLunarPhase(from, target) {
    const f = t => {
      const d = dayNum(new Date(t));
      return rev(moonEcliptic(d).lon - sunEcliptic(d).lon - target + 180) - 180;
    };
    const t0 = from.getTime(), step = 6 * 3600e3;
    let prev = f(t0);
    for (let t = t0 + step; t < t0 + 32 * 86400e3; t += step) {
      const v = f(t);
      if (prev < 0 && v >= 0 && v - prev < 90) {
        let a = t - step, b = t;
        for (let k = 0; k < 25; k++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; }
        return new Date((a + b) / 2);
      }
      prev = v;
    }
    return null;
  }

  /** Next equinox or solstice (Sun's ecliptic longitude crossing a multiple of 90°). */
  function nextSeasonMarker(from) {
    const lonAt = t => sunEcliptic(dayNum(new Date(t))).lon;
    const now = lonAt(from.getTime());
    const target = (Math.floor(now / 90) + 1) * 90 % 360;
    const f = t => rev(lonAt(t) - target + 180) - 180;
    const t0 = from.getTime(), step = 86400e3;
    for (let t = t0; t < t0 + 100 * 86400e3; t += step) {
      if (f(t) < 0 && f(t + step) >= 0) {
        let a = t, b = t + step;
        for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; }
        const names = { 0: 'MARCH EQUINOX', 90: 'JUNE SOLSTICE', 180: 'SEPTEMBER EQUINOX', 270: 'DECEMBER SOLSTICE' };
        return { t: new Date((a + b) / 2), name: names[target] };
      }
    }
    return null;
  }

  /** Topocentric look angles from an observer to a point above the Earth (e.g. the ISS). */
  function lookAngles(obsLat, obsLon, obsAltKm, tgtLat, tgtLon, tgtAltKm) {
    const ecef = (la, lo, h) => {
      const a = 6378.137, f = 1 / 298.257223563, e2 = f * (2 - f);
      const N = a / Math.sqrt(1 - e2 * sind(la) ** 2);
      return [(N + h) * cosd(la) * cosd(lo), (N + h) * cosd(la) * sind(lo), (N * (1 - e2) + h) * sind(la)];
    };
    const o = ecef(obsLat, obsLon, obsAltKm), p = ecef(tgtLat, tgtLon, tgtAltKm);
    const dx = p[0] - o[0], dy = p[1] - o[1], dz = p[2] - o[2];
    const e = -sind(obsLon) * dx + cosd(obsLon) * dy;
    const n = -sind(obsLat) * cosd(obsLon) * dx - sind(obsLat) * sind(obsLon) * dy + cosd(obsLat) * dz;
    const u = cosd(obsLat) * cosd(obsLon) * dx + cosd(obsLat) * sind(obsLon) * dy + sind(obsLat) * dz;
    const range = Math.hypot(e, n, u);
    return { range, alt: asind(u / range), az: rev(atan2d(e, n)) };
  }

  /** Points along the ecliptic, as RA/Dec, for drawing. */
  function eclipticPoints(date, stepDeg) {
    const ecl = obliquity(dayNum(date));
    const pts = [];
    for (let l = 0; l <= 360; l += stepDeg) {
      const eq = eclToEq(cosd(l), sind(l), 0, ecl);
      pts.push({ ra: eq.ra, dec: eq.dec });
    }
    return pts;
  }

  /** Fictional stardate: 1000 units per calendar year (UTC), counted from 0.0 on 1 January 1987.
   *  - 1000 per year is the rate The Next Generation's scheme implies (one season = one year =
   *    1000 units); Star Trek has no exact formula beyond that.
   *  - 1987 is the year TNG premiered. TNG's own anchor (41000 ≈ 2364, so year zero 2323) would give
   *    negative values today, so only the rate is taken over.
   *  - UTC so every display agrees; each calendar year is split into exactly 1000 units.
   *  1 January 2026 = 39000.0. Full reasoning and the alternatives considered: README, "Stardate".
   *  Changing the anchor changes every displayed stardate: document it in the changelog. */
  function stardate(date) {
    const y = date.getUTCFullYear();
    const start = Date.UTC(y, 0, 1), end = Date.UTC(y + 1, 0, 1);
    const frac = (date.getTime() - start) / (end - start);
    return (y - 1987 + frac) * 1000;
  }

  /* ---------- 3D heliocentric geometry (ecliptic of date, AU) ---------- */
  function helioXYZ(id, date) {
    const d = dayNum(date);
    if (id === 'earth') { const s = sunEcliptic(d); return { x: -s.x, y: -s.y, z: 0, r: s.r, lon: rev(s.lon + 180), lat: 0 }; }
    const h = perturb(id, heliocentric(id, d), d);
    return { x: h.r * cosd(h.lon) * cosd(h.lat), y: h.r * sind(h.lon) * cosd(h.lat), z: h.r * sind(h.lat), r: h.r, lon: rev(h.lon), lat: h.lat };
  }

  function orbitElements(id, date) {
    const d = dayNum(date);
    if (id === 'earth') return { N: 0, i: 0, w: rev(282.9404 + 4.70935e-5 * d + 180), a: 1.000001, e: 0.016709 - 1.151e-9 * d, M: rev(356.0470 + 0.9856002585 * d) };
    const el = ELEMENTS[id](d);
    return Object.assign({}, el, { M: rev(el.M) });
  }

  function orbitPoints(id, date, n) {
    const el = orbitElements(id, date), pts = [];
    for (let k = 0; k <= n; k++) {
      const E = 360 * k / n;
      const xv = el.a * (cosd(E) - el.e), yv = el.a * Math.sqrt(1 - el.e * el.e) * sind(E);
      const v = atan2d(yv, xv), r = Math.hypot(xv, yv), vw = v + el.w;
      pts.push({ x: r * (cosd(el.N) * cosd(vw) - sind(el.N) * sind(vw) * cosd(el.i)),
        y: r * (sind(el.N) * cosd(vw) + cosd(el.N) * sind(vw) * cosd(el.i)), z: r * sind(vw) * sind(el.i) });
    }
    return pts;
  }

  /* ---------- upcoming sky events (oppositions, conjunctions, elongations, apsides) ---------- */
  // eslint-disable-next-line complexity -- older function (CC 27), split it when it is next changed
  function upcomingEvents(from, days) {
    days = days || 400;
    const DAY = 86400e3, t0 = from.getTime(), t1 = t0 + days * DAY, out = [];
    const H = (id, t) => helioXYZ(id, new Date(t));
    const lonOf = v => rev(atan2d(v.y, v.x));
    const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
    const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y + a.z * b.z) / (Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z))))) * R2D;
    const geo = (id, t) => sub(H(id, t), H('earth', t));
    const sunGeo = t => { const e = H('earth', t); return { x: -e.x, y: -e.y, z: -e.z }; };
    const elong = (id, t) => ang(geo(id, t), sunGeo(t));
    const NAMES = { mercury: 'MERCURY', venus: 'VENUS', mars: 'MARS', jupiter: 'JUPITER', saturn: 'SATURN', uranus: 'URANUS', neptune: 'NEPTUNE' };
    const magAt = (id, t) => { const p = snapshot(new Date(t), 0, 0).planets.find(q => q.id === id); return p ? p.mag : NaN; };
    const sky = (id, t) => { const g = geo(id, t), s = sunGeo(t); return rev(lonOf(g) - lonOf(s)) < 180 ? 'EVENING SKY' : 'MORNING SKY'; };
    const bisect = (f, a, b) => { let fa = f(a); for (let k = 0; k < 40; k++) { const m = (a + b) / 2, fm = f(m); if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m; } return (a + b) / 2; };
    const extremum = (f, a, b, max) => { for (let k = 0; k < 50; k++) { const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3; if ((f(m1) < f(m2)) === max) a = m1; else b = m2; } return (a + b) / 2; };
    const firstCrossing = (f, step) => {
      let prev = f(t0);
      for (let t = t0 + step; t <= t1; t += step) { const v = f(t); if ((prev < 0) !== (v < 0) && Math.abs(v - prev) < 90) return bisect(f, t - step, t); prev = v; }
      return null;
    };
    const rel = (id, target) => t => rev(lonOf(H(id, t)) - lonOf(H('earth', t)) - target + 180) - 180;

    for (const id of ['mars', 'jupiter', 'saturn', 'uranus', 'neptune']) {
      const t = firstCrossing(rel(id, 0), DAY * 2);
      if (t) { const g = Math.hypot(...Object.values(geo(id, t))); out.push({ t: new Date(t), kind: 'OPPOSITION', body: id, title: NAMES[id] + ' AT OPPOSITION', detail: `MAG ${magAt(id, t).toFixed(1)} · ${g.toFixed(2)} AU · VISIBLE ALL NIGHT` }); }
    }
    for (const id of ['mercury', 'venus']) {
      const ti = firstCrossing(rel(id, 0), DAY);
      if (ti) out.push({ t: new Date(ti), kind: 'CONJUNCTION', body: id, title: NAMES[id] + ' INFERIOR CONJUNCTION', detail: 'PASSES BETWEEN EARTH AND SUN' });
      const ts = firstCrossing(rel(id, 180), DAY);
      if (ts) out.push({ t: new Date(ts), kind: 'CONJUNCTION', body: id, title: NAMES[id] + ' SUPERIOR CONJUNCTION', detail: 'BEHIND THE SUN · NOT OBSERVABLE' });
      let a = elong(id, t0 - DAY), b = elong(id, t0);
      for (let t = t0 + DAY; t <= t1; t += DAY) {
        const c = elong(id, t);
        if (b > a && b >= c) {
          const te = extremum(tt => elong(id, tt), t - 2 * DAY, t, true);
          const s = sky(id, te);
          out.push({ t: new Date(te), kind: 'ELONGATION', body: id, title: `${NAMES[id]} GREATEST ELONGATION ${s === 'EVENING SKY' ? 'EAST' : 'WEST'}`, detail: `${elong(id, te).toFixed(1)}° FROM SUN · ${s}` });
          break;
        }
        a = b; b = c;
      }
    }
    // planet-planet conjunctions (geocentric separation minima)
    const naked = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];
    for (let i = 0; i < naked.length; i++) for (let j = i + 1; j < naked.length; j++) {
      const A = naked[i], B = naked[j];
      const sep = t => ang(geo(A, t), geo(B, t));
      let a = sep(t0 - DAY), b = sep(t0);
      for (let t = t0 + DAY; t <= t1; t += DAY) {
        const c = sep(t);
        if (b < a && b <= c && b < 3) {
          const tc = extremum(sep, t - 2 * DAY, t, false), sv = sep(tc);
          const e = Math.min(elong(A, tc), elong(B, tc));
          if (e > 12) out.push({ t: new Date(tc), kind: 'PAIR', body: A, title: `${NAMES[A]}–${NAMES[B]} CONJUNCTION`, detail: `${sv.toFixed(1)}° APART · ${sky(A, tc)}` });
        }
        a = b; b = c;
      }
    }
    // Earth perihelion / aphelion
    {
      const r = t => H('earth', t).r;
      let a = r(t0 - DAY), b = r(t0), donePeri = false, doneAp = false;
      for (let t = t0 + DAY; t <= t1 && !(donePeri && doneAp); t += DAY) {
        const c = r(t);
        if (!donePeri && b < a && b <= c) { const tp = extremum(r, t - 2 * DAY, t, false); out.push({ t: new Date(tp), kind: 'APSIS', body: 'earth', title: 'EARTH AT PERIHELION', detail: `${r(tp).toFixed(5)} AU · CLOSEST TO THE SUN` }); donePeri = true; }
        if (!doneAp && b > a && b >= c) { const tp = extremum(r, t - 2 * DAY, t, true); out.push({ t: new Date(tp), kind: 'APSIS', body: 'earth', title: 'EARTH AT APHELION', detail: `${r(tp).toFixed(5)} AU · FARTHEST FROM THE SUN` }); doneAp = true; }
        a = b; b = c;
      }
    }
    return out.filter(e => e.t >= from).sort((p, q) => +p.t - +q.t);
  }

  global.Astro = { helioXYZ, orbitElements, orbitPoints, upcomingEvents, snapshot, sunState, moonState, altAz, riseSetEvents, altitudeProfile, nextLunarPhase,
    nextSeasonMarker, lookAngles, eclipticPoints, stardate, julian, gmst, refraction, rev, SYNODIC, PLANETS };
})(typeof window !== 'undefined' ? window : globalThis);
