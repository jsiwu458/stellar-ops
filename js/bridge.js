/* Stellar Ops — screen 01: OPERATIONS (bridge ops station). */
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);
  const D2R = Math.PI / 180;
  const FONT = "Antonio, 'Arial Narrow', 'Roboto Condensed', sans-serif";

  /* ---------------- formatting helpers (shared) ---------------- */
  const pad2 = n => String(n).padStart(2, '0');
  const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const Fmt = {
    pad2,
    /** Escape text for use in HTML (element content or quoted attributes). Use for every value that
        comes from outside the app (URL/config, feeds, helper) before it goes into innerHTML. */
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    h12: () => global.OPS && OPS.settings.clock === '12',
    time(d, sec) {
      if (!d) return '—';
      let h = d.getHours();
      const s = sec ? ':' + pad2(d.getSeconds()) : '';
      if (Fmt.h12()) { const ap = h >= 12 ? ' PM' : ' AM'; h = h % 12 || 12; return h + ':' + pad2(d.getMinutes()) + s + ap; }
      return pad2(h) + ':' + pad2(d.getMinutes()) + s;
    },
    dayTime(d, now) {
      if (!d) return '—';
      const same = d.toDateString() === now.toDateString();
      const tmr = new Date(now.getTime() + 86400e3).toDateString() === d.toDateString();
      return Fmt.time(d) + (same ? '' : tmr ? ' +1D' : ' ' + DAYS[d.getDay()]);
    },
    dateLong: d => `${DAYS[d.getDay()]} ${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
    dateShort: d => d ? `${pad2(d.getDate())} ${MONTHS[d.getMonth()]}` : '—',
    deg: (x, p = 1) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(p) + '°',
    compass: az => COMPASS[Math.round(az / 22.5) % 16],
    az: az => Math.round(az).toString().padStart(3, '0') + '° ' + COMPASS[Math.round(az / 22.5) % 16],
    dur(ms) { const m = Math.round(Math.abs(ms) / 60000); return Math.floor(m / 60) + 'H ' + pad2(m % 60) + 'M'; },
    until(d, now) {
      const ms = d - now, m = Math.round(ms / 60000);
      if (m < 60) return m + 'M';
      if (m < 48 * 60) return Math.floor(m / 60) + 'H ' + pad2(m % 60) + 'M';
      return Math.round(m / 1440) + ' DAYS';
    },
    hours(deg) { const h = deg / 15; const hh = Math.floor(h), mm = Math.floor((h - hh) * 60), ss = Math.floor(((h - hh) * 60 - mm) * 60); return pad2(hh) + ':' + pad2(mm) + ':' + pad2(ss); },
    latlon: (lat, lon) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`,
    num: (x, p = 0) => (isFinite(x) ? Number(x).toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p }) : '—'),
  };
  global.Fmt = Fmt;

  function setText(id, text, flash) {
    const el = $(id); if (!el) return;
    if (el.textContent === text) return;
    el.textContent = text;
    if (flash) { el.classList.remove('upd'); void el.offsetWidth; el.classList.add('upd'); }
  }
  function chip(id, text, cls) {
    const el = $(id); if (!el) return;
    el.textContent = text; el.className = 'pc' + (cls ? ' ' + cls : '');
  }

  function fitCanvas(cv) {
    const dpr = Math.min(global.devicePixelRatio || 1, OPS.settings.power === 'low' ? 1 : 2);   // low power: no hi-DPI canvases
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }

  /* ---------------- state ---------------- */
  const S = {
    snap: null, events: null, profile: null, profileDay: null, iss: null, issLook: null, sw: null, wx: null,
    starPos: [], linePos: [], eclPos: [], bodies: [], pings: new Map(), sweepAz: 0, lastFrame: 0, mode: 'calm',
  };

  /* ---------------- moon renderer ---------------- */
  const CRATERS = (() => { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: 26 }, () => ({ a: rnd() * Math.PI * 2, r: Math.sqrt(rnd()) * .85, s: .04 + rnd() * .12, d: .05 + rnd() * .12 })); })();
  const MARIA = [[-.28, -.3, .26], [.05, -.38, .2], [.22, -.05, .22], [-.1, .1, .16], [.3, .3, .14], [-.35, .2, .12]];

  function drawMoon(ctx, cx, cy, R, illum, waxing, southern, glow = true) {
    ctx.save();
    ctx.translate(cx, cy);
    if (southern) ctx.rotate(Math.PI);
    if (!waxing) ctx.scale(-1, 1);
    // unlit disc with a hint of earthshine
    const dark = ctx.createRadialGradient(0, 0, R * .2, 0, 0, R);
    dark.addColorStop(0, '#1d1a2b'); dark.addColorStop(1, '#0e0c16');
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fillStyle = dark; ctx.fill();
    ctx.strokeStyle = 'rgba(160,150,220,.18)'; ctx.lineWidth = 1; ctx.stroke();
    // lit region
    const rx = R * Math.abs(1 - 2 * illum);
    ctx.beginPath();
    ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, false);
    if (illum > .5) ctx.ellipse(0, 0, Math.max(rx, .01), R, 0, Math.PI / 2, Math.PI * 1.5, false);
    else ctx.ellipse(0, 0, Math.max(rx, .01), R, 0, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
    if (glow) { ctx.shadowColor = 'rgba(255,236,200,.45)'; ctx.shadowBlur = R * .35; }
    const lit = ctx.createRadialGradient(-R * .3, -R * .3, R * .1, 0, 0, R * 1.05);
    lit.addColorStop(0, '#fff7e8'); lit.addColorStop(1, '#cdbfa6');
    ctx.fillStyle = lit; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(120,110,95,.28)';
    for (const [x, y, r] of MARIA) { ctx.beginPath(); ctx.ellipse(x * R, y * R, r * R, r * R * .8, x * 3, 0, Math.PI * 2); ctx.fill(); }
    for (const c of CRATERS) {
      ctx.beginPath(); ctx.arc(Math.cos(c.a) * c.r * R, Math.sin(c.a) * c.r * R, c.s * R * .5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(90,80,70,${c.d})`; ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  }

  /* ---------------- sky dome ---------------- */
  function projector(cx, cy, R) {
    return (alt, az) => {
      const r = (90 - alt) / 90 * R;
      return [cx - r * Math.sin(az * D2R), cy - r * Math.cos(az * D2R)];
    };
  }

  function recomputeSky() {
    const snap = S.snap; if (!snap) return;
    const { lat } = OPS.settings;
    S.starPos = STARS.map(st => { const h = Astro.altAz(st.ra, st.dec, snap.lst, lat); return { ...st, alt: h.alt + Astro.refraction(h.alt), az: h.az }; });
    const byName = Object.fromEntries(S.starPos.map(s => [s.name, s]));
    S.linePos = STAR_LINES.map(([a, b]) => [byName[a], byName[b]]).filter(([a, b]) => a && b);
    S.eclPos = Astro.eclipticPoints(snap.date, 4).map(p => Astro.altAz(p.ra, p.dec, snap.lst, lat));
    const bodies = [
      { id: 'sun', name: 'SOL', alt: snap.sun.altApp, az: snap.sun.az, kind: 'sun' },
      { id: 'moon', name: 'LUNA', alt: snap.moon.altApp, az: snap.moon.az, kind: 'moon' },
      ...snap.planets.map(p => ({ id: p.id, name: p.name, alt: p.altApp, az: p.az, kind: 'planet', color: p.color, mag: p.mag })),
    ];
    if (S.issLook) bodies.push({ id: 'iss', name: 'ISS', alt: S.issLook.alt, az: S.issLook.az, kind: 'iss' });
    S.bodies = bodies;
    S.domeDirty = true;
  }

  function domeGeometry(w, h) {
    const R = Math.min(w, h) / 2 - Math.max(22, Math.min(w, h) * .07);
    return { R, cx: w / 2, cy: h / 2 + 4, fs: Math.max(12, R * .058) };
  }

  /* Everything except the sweep changes only when positions are recomputed (every 5 s), so it is
     rendered once into an offscreen canvas and copied each frame. The stages share canvas state
     through ctx, so their order is part of the rendering. */
  function renderDomeStatic(w, h, dpr) {
    const cache = S.domeCache || (S.domeCache = document.createElement('canvas'));
    cache.width = Math.round(w * dpr); cache.height = Math.round(h * dpr);
    const ctx = cache.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { R, cx, cy, fs } = domeGeometry(w, h);
    const d = { ctx, w, h, R, cx, cy, fs, P: projector(cx, cy, R) };
    const sunAlt = S.snap.sun.alt;
    const dayness = Math.max(0, Math.min(1, (sunAlt + 12) / 18));
    const starVis = Math.max(.15, 1 - dayness);
    S.bodyScreen = [];

    drawSky(d, sunAlt, dayness);
    drawDomeGrid(d);
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();   // sky contents stay inside the dome
    drawEcliptic(d);
    drawConstellations(d, starVis);
    drawStars(d, starVis, S.mode === 'busy' ? 1.3 : 0.6);
    drawBodies(d);
    ctx.restore();
    drawDomeReadouts(d);
  }

  /** Sky background tinted by the Sun's altitude, plus a twilight glow towards the Sun. */
  function drawSky({ ctx, w, h, R, cx, cy, P }, sunAlt, dayness) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, `rgba(${20 + 30 * dayness},${18 + 50 * dayness},${40 + 90 * dayness},.55)`);
    g.addColorStop(1, `rgba(${30 + 70 * dayness},${22 + 60 * dayness},${50 + 80 * dayness},.75)`);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    if (!(sunAlt > -18 && sunAlt < 8)) return;
    const [sx, sy] = P(0, S.snap.sun.az);
    const tg = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 1.1);
    const a = .35 * (1 - Math.abs(sunAlt + 4) / 14);
    tg.addColorStop(0, `rgba(255,140,60,${Math.max(0, a)})`); tg.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = tg; ctx.fillRect(0, 0, w, h); ctx.restore();
  }

  /** Grid: altitude rings, azimuth spokes, horizon ring with ticks, compass labels. */
  function drawDomeGrid({ ctx, R, cx, cy, fs, P }) {
    ctx.lineWidth = 1;
    for (const alt of [30, 60]) {
      ctx.beginPath(); ctx.arc(cx, cy, (90 - alt) / 90 * R, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(159,179,255,.13)'; ctx.setLineDash([2, 5]); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = 'rgba(159,179,255,.4)'; ctx.font = `${fs * .8}px ${FONT}`;
      ctx.fillText(alt + '°', cx + 4, cy - (90 - alt) / 90 * R - 3);
    }
    for (let az = 0; az < 360; az += 30) {
      const [x, y] = P(0, az); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y);
      ctx.strokeStyle = 'rgba(159,179,255,.07)'; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,156,61,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    for (let az = 0; az < 360; az += 5) {
      const len = az % 30 === 0 ? R * .05 : az % 15 === 0 ? R * .03 : R * .015;
      const s = Math.sin(az * D2R), c = Math.cos(az * D2R);
      ctx.beginPath(); ctx.moveTo(cx - (R + 2) * s, cy - (R + 2) * c); ctx.lineTo(cx - (R + 2 + len) * s, cy - (R + 2 + len) * c);
      ctx.strokeStyle = az % 30 === 0 ? 'rgba(255,192,138,.7)' : 'rgba(255,192,138,.3)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [lab, az] of /** @type {[string, number][]} */ ([['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]])) {
      const rr = R + R * .05 + fs * 1.0;
      ctx.font = `${lab.length === 1 ? 600 : 400} ${lab.length === 1 ? fs * 1.25 : fs * .85}px ${FONT}`;
      ctx.fillStyle = lab.length === 1 ? '#ff9c3d' : 'rgba(255,192,138,.6)';
      ctx.fillText(lab, cx - rr * Math.sin(az * D2R), cy - rr * Math.cos(az * D2R));
    }
  }

  function drawEcliptic({ ctx, P }) {
    ctx.beginPath(); let pen = false;
    for (const p of S.eclPos) {
      if (p.alt < -2) { pen = false; continue; }
      const [x, y] = P(p.alt, p.az); pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.strokeStyle = 'rgba(255,207,74,.28)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
  }

  function drawConstellations({ ctx, P }, starVis) {
    ctx.strokeStyle = `rgba(159,179,255,${.2 * starVis})`; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [a, b] of S.linePos) {
      if (a.alt < 0 && b.alt < 0) continue;
      const [x1, y1] = P(a.alt, a.az), [x2, y2] = P(b.alt, b.az); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }

  /** Stars above the horizon; names for those brighter than labelLimit (magnitude). */
  function drawStars({ ctx, R, fs, P }, starVis, labelLimit) {
    for (const st of S.starPos) {
      if (st.alt < 0) continue;
      const [x, y] = P(st.alt, st.az);
      const rad = Math.max(.6, (3.6 - st.mag) * .55) * (R / 300);
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(235,235,255,${(.45 + .55 * Math.min(1, (3 - st.mag) / 3)) * starVis})`; ctx.fill();
      if (st.mag < labelLimit) {
        ctx.font = `${fs * .72}px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = `rgba(159,179,255,${.6 * starVis})`;
        ctx.fillText(st.name, x + rad + 4, y);
      }
    }
  }

  /** Label placer with simple collision avoidance: tries six spots around the point, first free one wins. */
  function labelPlacer(ctx, fs) {
    const placed = [];
    return (text, x, y, off, font, color) => {
      ctx.font = font;
      const tw = ctx.measureText(text).width, th = fs;
      const cands = [[off, -off - th / 2], [off, off + th / 2], [-off - tw, -off - th / 2], [-off - tw, off + th / 2], [off, 0], [-off - tw, 0]];
      let best = cands[0];
      for (const [dx, dy] of cands) {
        const r = [x + dx, y + dy - th / 2, tw, th];
        if (!placed.some(q => r[0] < q[0] + q[2] && r[0] + r[2] > q[0] && r[1] < q[1] + q[3] && r[1] + r[3] > q[1])) { best = [dx, dy]; break; }
      }
      placed.push([x + best[0], y + best[1] - th / 2, tw, th]);
      ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x + best[0], y + best[1]);
    };
  }

  /** Sun, Moon, ISS and planets; screen positions are kept in S.bodyScreen for the frame overlay. */
  function drawBodies(d) {
    const { ctx, fs, P } = d;
    const placeLabel = labelPlacer(ctx, fs);
    for (const b of S.bodies) {
      if (b.alt < -1) continue;
      const [x, y] = P(Math.max(0, b.alt), b.az);
      S.bodyScreen.push({ id: b.id, x, y, az: b.az });
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const draw = b.kind === 'sun' ? drawSunBody : b.kind === 'moon' ? drawMoonBody : b.kind === 'iss' ? drawIssBody : drawPlanetBody;
      draw(d, b, x, y, placeLabel);
    }
  }
  function drawSunBody({ ctx, R, fs }, b, x, y, placeLabel) {
    const sr = R * .045;
    const sg = ctx.createRadialGradient(x, y, 0, x, y, sr * 3.5);
    sg.addColorStop(0, 'rgba(255,230,150,.9)'); sg.addColorStop(.3, 'rgba(255,170,60,.35)'); sg.addColorStop(1, 'rgba(255,150,40,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(x, y, sr * 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(x, y, sr, 0, Math.PI * 2); ctx.fill();
    placeLabel('SOL', x, y, sr * 1.4, `600 ${fs * .9}px ${FONT}`, '#ffcf4a');
  }
  function drawMoonBody({ ctx, R, fs }, b, x, y, placeLabel) {
    const mr = R * .04, m = S.snap.moon;
    drawMoon(ctx, x, y, mr, m.illum, m.waxing, OPS.settings.lat < 0, false);
    placeLabel('LUNA ' + Math.round(m.illum * 100) + '%', x, y, mr * 1.3, `600 ${fs * .9}px ${FONT}`, '#e6dcff');
  }
  function drawIssBody({ ctx, fs }, b, x, y, placeLabel) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 1.5; ctx.strokeRect(-5, -5, 10, 10); ctx.restore();
    placeLabel('ISS', x, y, 9, `600 ${fs * .85}px ${FONT}`, '#ffcf4a');
  }
  function drawPlanetBody({ ctx, R, fs }, b, x, y, placeLabel) {
    const pr = Math.max(2.4, (2 - Math.min(b.mag, 6)) * .9 + 3) * (R / 320);
    ctx.shadowColor = b.color; ctx.shadowBlur = 8;
    ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    placeLabel(b.name, x, y, pr + 5, `${fs * .82}px ${FONT}`, b.color);
  }

  /** Corner readouts: observer, local sidereal time, contact count. */
  function drawDomeReadouts({ ctx, w, h, fs }) {
    const { lat, lon, name } = OPS.settings;
    const pad = 8, lh = Math.max(12, fs * .95) * 1.2;
    ctx.font = `${Math.max(12, fs * .95)}px ${FONT}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(159,179,255,.75)';
    ctx.fillText('OBSERVER', pad, pad); ctx.fillStyle = '#ffd3a3'; ctx.fillText(name, pad, pad + lh);
    ctx.fillText(Fmt.latlon(lat, lon), pad, pad + lh * 2);
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(159,179,255,.75)';
    ctx.fillText('LOCAL SIDEREAL', w - pad, pad); ctx.fillStyle = '#ffd3a3'; ctx.fillText(Fmt.hours(S.snap.lst), w - pad, pad + lh);
    ctx.textBaseline = 'bottom'; ctx.textAlign = 'left';
    const up = S.bodies.filter(b => b.alt > 0).length, starsUp = S.starPos.filter(s => s.alt > 0).length;
    ctx.fillStyle = 'rgba(159,179,255,.75)'; ctx.fillText('CONTACTS', pad, h - pad - lh);
    ctx.fillStyle = '#ffd3a3'; ctx.fillText(`${up} BODIES · ${starsUp} STARS`, pad, h - pad);
  }
  function drawDome(now) {
    const cv = $('dome'); if (!cv || !S.snap) return;
    const { ctx, w, h } = fitCanvas(cv);
    const dpr = cv.width / Math.max(1, w);
    const key = cv.width + 'x' + cv.height;
    if (S.domeDirty || S.domeKey !== key) { renderDomeStatic(w, h, dpr); S.domeKey = key; S.domeDirty = false; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(S.domeCache, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { R, cx, cy, fs } = domeGeometry(w, h);
    const P = projector(cx, cy, R);
    const busy = S.mode === 'busy';

    // sweep
    const sweepRate = busy && !OPS.reducedMotion() ? 36 : 9;   // degrees per second; reduced motion keeps the calm pace
    if (S.lastFrame) S.sweepAz = (S.sweepAz + sweepRate * (now - S.lastFrame) / 1000) % 360;
    const prevSweep = S.lastSweep ?? S.sweepAz;
    S.lastSweep = S.sweepAz;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    const theta = (-90 - S.sweepAz) * D2R;
    if (ctx.createConicGradient) {
      const cg = ctx.createConicGradient(theta, cx, cy);
      cg.addColorStop(0, 'rgba(198,156,242,.32)'); cg.addColorStop(.1, 'rgba(198,156,242,.06)'); cg.addColorStop(.2, 'rgba(198,156,242,0)'); cg.addColorStop(1, 'rgba(198,156,242,0)');
      ctx.fillStyle = cg; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    }
    const [ex, ey] = P(0, S.sweepAz);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.strokeStyle = 'rgba(220,190,255,.7)'; ctx.lineWidth = 1.5; ctx.stroke();

    // pings where the sweep passes a body
    const crossed = (a0, a1, t) => a0 <= a1 ? (t > a0 && t <= a1) : (t > a0 || t <= a1);
    for (const b of S.bodyScreen || []) {
      if (crossed(prevSweep, S.sweepAz, b.az)) S.pings.set(b.id, now);
      const pt = S.pings.get(b.id);
      if (pt && now - pt < 1400) {
        const p = (now - pt) / 1400;
        ctx.beginPath(); ctx.arc(b.x, b.y, 5 + p * R * .09, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,220,160,${1 - p})`; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
    ctx.restore();

    const pad = 8, lh = Math.max(12, fs * .95) * 1.2;
    ctx.font = `${Math.max(12, fs * .95)}px ${FONT}`; ctx.textBaseline = 'bottom';
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(159,179,255,.75)'; ctx.fillText('SWEEP BEARING', w - pad, h - pad - lh);
    ctx.fillStyle = '#ffd3a3'; ctx.fillText(Fmt.az(S.sweepAz), w - pad, h - pad);
    S.lastFrame = now;
  }

  /* ---------------- 24h altitude profile ---------------- */
  function drawProfile(now) {
    const cv = $('profile'); if (!cv || !S.profile) return;
    const { ctx, w, h } = fitCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const fs = Math.max(11, h * .09);
    const L = fs * 2.2, Rr = 4, T = fs * .6, B = fs * 1.5;
    const pw = w - L - Rr, ph = h - T - B;
    const t0 = S.profile[0].t.getTime(), span = 24 * 3600e3;
    const X = t => L + (t - t0) / span * pw;
    const Y = a => T + (90 - Math.max(-60, a)) / 150 * ph;
    // twilight bands
    const bands = [[0, -6, 'rgba(120,110,220,.16)'], [-6, -12, 'rgba(90,80,190,.12)'], [-12, -18, 'rgba(60,55,150,.1)']];
    for (const [a, b, c] of bands) { ctx.fillStyle = c; ctx.fillRect(L, Y(a), pw, Y(b) - Y(a)); }
    // grid
    ctx.font = `${fs}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.lineWidth = 1;
    for (const a of [60, 30, 0, -30]) {
      ctx.strokeStyle = a === 0 ? 'rgba(255,156,61,.6)' : 'rgba(159,179,255,.1)';
      ctx.beginPath(); ctx.moveTo(L, Y(a)); ctx.lineTo(L + pw, Y(a)); ctx.stroke();
      ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.fillText(a + '°', L - 4, Y(a));
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let hr = 0; hr <= 24; hr += 3) {
      const x = L + hr / 24 * pw;
      ctx.strokeStyle = 'rgba(159,179,255,.08)'; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke();
      ctx.fillStyle = 'rgba(159,179,255,.6)';
      const lab = Fmt.h12() ? ((hr % 12 || 12) + (hr % 24 < 12 ? 'A' : 'P')) : pad2(hr % 24);
      if (hr < 24) ctx.fillText(lab, x, T + ph + 3);
    }
    // curves
    const curve = (key, color, dash, fill) => {
      ctx.beginPath();
      S.profile.forEach((p, i) => { const x = X(p.t.getTime()), y = Y(p[key]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      if (fill) {
        ctx.save(); ctx.beginPath(); ctx.rect(L, T, pw, Y(0) - T); ctx.clip();
        ctx.beginPath(); ctx.moveTo(L, Y(0));
        S.profile.forEach(p => ctx.lineTo(X(p.t.getTime()), Y(p[key])));
        ctx.lineTo(L + pw, Y(0)); ctx.closePath();
        const g = ctx.createLinearGradient(0, T, 0, Y(0)); g.addColorStop(0, 'rgba(255,190,80,.35)'); g.addColorStop(1, 'rgba(255,190,80,.02)');
        ctx.fillStyle = g; ctx.fill(); ctx.restore();
      }
    };
    curve('moon', 'rgba(198,156,242,.85)', [4, 4], false);
    curve('sun', '#ffb347', [], true);
    // now marker
    const xn = X(now.getTime());
    if (xn >= L && xn <= L + pw) {
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xn, T); ctx.lineTo(xn, T + ph); ctx.stroke();
      const sa = S.snap ? S.snap.sun.alt : 0;
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(xn, Y(sa), 3.5, 0, Math.PI * 2); ctx.fill();
      const ma = S.snap ? S.snap.moon.altTopo : 0;
      ctx.fillStyle = '#e6dcff'; ctx.beginPath(); ctx.arc(xn, Y(ma), 3, 0, Math.PI * 2); ctx.fill();
    }
    // legend
    ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.font = `${fs}px ${FONT}`;
    ctx.fillStyle = '#ffb347'; ctx.fillText('SOL', L + pw - fs * 4, T + 2);
    ctx.fillStyle = 'rgba(198,156,242,.9)'; ctx.fillText('LUNA', L + pw - 2, T + 2);
  }

  /* ---------------- panels ---------------- */
  function tick(now) {
    const parts = Fmt.time(now, true);
    if (Fmt.h12()) {
      const [hm, ap] = parts.split(' ');
      setText('clock-hm', hm.slice(0, hm.lastIndexOf(':'))); setText('clock-s', hm.slice(hm.lastIndexOf(':') + 1)); setText('clock-ampm', ap);
    } else {
      setText('clock-hm', parts.slice(0, 5)); setText('clock-s', parts.slice(6)); setText('clock-ampm', '');
    }
    setText('dateline', Fmt.dateLong(now) + ' · DAY ' + dayOfYear(now));
    setText('utc', `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`);
    const sd = Astro.stardate(now).toFixed(2);
    setText('stardate', sd);
    setText('hdr-stardate', 'STARDATE ' + Astro.stardate(now).toFixed(1));
    setText('jd', Astro.julian(now).toFixed(4));
    const lst = Astro.rev(Astro.gmst(now) + OPS.settings.lon);
    setText('lst', Fmt.hours(lst));
    const off = -now.getTimezoneOffset();
    setText('tz-chip', 'UTC' + (off >= 0 ? '+' : '−') + pad2(Math.floor(Math.abs(off) / 60)) + (Math.abs(off) % 60 ? ':' + pad2(Math.abs(off) % 60) : ''));
  }

  function dayOfYear(d) { return Math.floor((+(new Date(d.getFullYear(), d.getMonth(), d.getDate())) - +(new Date(d.getFullYear(), 0, 1))) / 86400e3) + 1; }

  function updateCycles(now) {
    const host = $('cycles'); if (!host) return;
    const y0 = new Date(now.getFullYear(), 0, 1), y1 = new Date(now.getFullYear() + 1, 0, 1);
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1), m1 = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    /** @type {[string, number, string][]} */
    const items = [
      ['DAY', (now - +d0) / 86400e3, '--orange'],
      ['MONTH', (now - +m0) / (+m1 - +m0), '--peach'],
      ['YEAR', (now - +y0) / (+y1 - +y0), '--lilac'],
      ['LUNATION', S.snap ? S.snap.moon.age / Astro.SYNODIC : 0, '--blue'],
    ];
    if (!host.children.length) {
      host.innerHTML = items.map(([k, , c]) => `<div class="meter" style="--mc:var(${c})"><span class="mk">${k}</span><span class="track"><span class="fill"></span></span><span class="mv"></span></div>`).join('');
    }
    items.forEach(([, v], i) => {
      const row = host.children[i];
      row.querySelector('.fill').style.width = (v * 100).toFixed(2) + '%';
      row.querySelector('.mv').textContent = (v * 100).toFixed(1) + '%';
    });
  }

  function updateAstro(snap) {
    S.snap = snap;
    const now = snap.date, sun = snap.sun, moon = snap.moon;
    // Sol
    setText('sun-alt', Fmt.deg(sun.altApp), true); setText('sun-az', Fmt.az(sun.az), true);
    setText('sun-dist', sun.r.toFixed(5));
    const st = sunStateName(sun.alt);
    chip('sun-state', st.name, st.cls);
    // Luna
    chip('moon-phase', moon.phaseName, 'cool');
    setText('moon-age', moon.age.toFixed(1) + ' D');
    setText('moon-altaz', Fmt.deg(moon.altApp) + ' / ' + Math.round(moon.az).toString().padStart(3, '0') + '°', true);
    setText('moon-dist', Fmt.num(moon.distKm) + ' KM');
    setText('moon-illum', 'ILLUMINATION ' + (moon.illum * 100).toFixed(1) + '%');
    const mc = $('moon');
    if (mc) {
      const { ctx, w, h } = fitCanvas(mc); ctx.clearRect(0, 0, w, h);
      drawMoon(ctx, w / 2, h / 2, Math.min(w, h) / 2 * .78, moon.illum, moon.waxing, OPS.settings.lat < 0);
    }
    // planets
    const dark = sun.alt < -6;
    let vis = 0;
    const rowsHtml = snap.planets.map(p => {
      let s, cls;
      if (p.alt < 0) { s = 'BELOW HZN'; cls = 'dn'; }
      else if (p.elongation < 12) { s = 'SOLAR GLARE'; cls = 'day'; }
      else if (!dark) { s = p.mag < -3 ? 'DAY SKY' : 'TWILIGHT'; cls = 'day'; }
      else if (p.mag <= 6) { s = 'VISIBLE'; cls = 'vis'; vis++; }
      else { s = 'TELESCOPIC'; cls = 'up'; }
      return `<tr class="${p.alt < 0 ? 'below' : ''}"><td><span class="sw" style="background:${p.color};color:${p.color}"></span>${p.name}</td>` +
        `<td>${Fmt.deg(p.altApp)}</td><td>${Math.round(p.az).toString().padStart(3, '0')}°</td><td>${p.mag.toFixed(1)}</td>` +
        `<td>${p.dist.toFixed(2)}</td><td class="st ${cls}">${s}</td></tr>`;
    }).join('');
    const tb = document.querySelector('#planets tbody'); if (tb) tb.innerHTML = rowsHtml;
    chip('planets-chip', vis + ' NAKED-EYE', vis ? 'live' : 'mute');
    recomputeSky();
    updateObserving();
    updateISSPanel();
    updateCycles(now);   // progress bars move ~0.01%/s, so the 5 s astro refresh is plenty
  }

  function sunStateName(alt) {
    if (alt > -0.833) return { name: 'DAYLIGHT', cls: 'warn' };
    if (alt > -6) return { name: 'CIVIL TWILIGHT', cls: '' };
    if (alt > -12) return { name: 'NAUTICAL TWILIGHT', cls: '' };
    if (alt > -18) return { name: 'ASTRO TWILIGHT', cls: '' };
    return { name: 'NIGHT', cls: 'cool' };
  }

  function updateEvents(ev, now) {
    S.events = ev;
    setText('sunrise', ev.rs.sunrise ? Fmt.dayTime(ev.rs.sunrise, now) : 'NONE 48H');
    setText('sunset', ev.rs.sunset ? Fmt.dayTime(ev.rs.sunset, now) : 'NONE 48H');
    setText('moonrise', ev.rs.moonrise ? Fmt.dayTime(ev.rs.moonrise, now) : '—');
    setText('moonset', ev.rs.moonset ? Fmt.dayTime(ev.rs.moonset, now) : '—');
    setText('daylen', ev.dayLength != null ? Fmt.dur(ev.dayLength) : (S.snap && S.snap.sun.alt > 0 ? 'POLAR DAY' : 'POLAR NIGHT'));
    setText('next-full', ev.full ? Fmt.dateShort(ev.full) + ' ' + Fmt.time(ev.full) : '—');
    setText('next-new', ev.newm ? Fmt.dateShort(ev.newm) + ' ' + Fmt.time(ev.newm) : '—');
    const se = $('season');
    if (se && ev.season) se.innerHTML = `<b>${ev.season.name}</b> · ${Fmt.dateShort(ev.season.t)} ${Fmt.time(ev.season.t)} · T−${Fmt.until(ev.season.t, now)}`;
    S.profile = ev.profile;
    drawProfile(now);
  }

  function updateSpace(sw, status) {
    S.sw = sw;
    if (status !== 'ok' || !sw) { chip('sw-chip', status === 'off' ? 'FEEDS OFF' : 'NO SIGNAL', status === 'off' ? 'mute' : 'bad'); return; }
    chip('sw-chip', 'SWPC', 'live');
    const g = $('kp-gauge');
    if (g && !g.children.length) g.innerHTML = '<span></span>'.repeat(9);
    if (isFinite(sw.kp)) {
      setText('kp-val', 'KP ' + sw.kp.toFixed(2), true);
      const col = k => k >= 7 ? 'var(--red)' : k >= 5 ? 'var(--orange)' : k >= 4 ? 'var(--gold)' : '#6fe08f';
      [...g.children].forEach((s, i) => { s.style.background = i < Math.round(sw.kp) ? col(i + 1) : ''; });
      const names = ['QUIET', 'QUIET', 'QUIET', 'UNSETTLED', 'ACTIVE', 'G1 MINOR STORM', 'G2 MODERATE STORM', 'G3 STRONG STORM', 'G4 SEVERE STORM', 'G5 EXTREME STORM'];
      const lat = Math.abs(OPS.settings.lat);
      const auroraLat = 66 - 2.6 * sw.kp;
      const aur = lat >= auroraLat ? ' · AURORA POSSIBLE AT YOUR LATITUDE' : ` · AURORA ≳ ${Math.round(auroraLat)}° LAT`;
      setText('kp-note', names[Math.min(9, Math.floor(sw.kp))] + aur);
    }
    if (isFinite(sw.windSpeed)) setText('sw-speed', Math.round(sw.windSpeed) + ' KM/S', true);
    if (isFinite(sw.bz)) { setText('sw-bz', (sw.bz >= 0 ? '+' : '−') + Math.abs(sw.bz).toFixed(Number.isInteger(sw.bz) ? 0 : 1) + ' NT', true); $('sw-bz').style.color = sw.bz < -5 ? 'var(--red)' : ''; }
  }

  function updateISS(iss, look, status) {
    S.iss = iss; S.issLook = look;
    S.issStatus = status;
    updateISSPanel();
    recomputeSky();
  }
  function updateISSPanel() {
    const iss = S.iss, look = S.issLook, status = S.issStatus;
    if (!iss || !look) {
      setText('iss-state', status === 'off' ? 'FEED OFF' : status === 'err' ? 'NO SIGNAL' : 'ACQUIRING');
      return;
    }
    const dark = S.snap && S.snap.sun.alt < -6;
    let state = 'BELOW HORIZON';
    if (look.alt > 0) state = (iss.visibility === 'daylight' && dark && look.alt > 10) ? '◆ VISIBLE PASS' : 'ABOVE HORIZON';
    setText('iss-state', state);
    $('iss-state').style.color = look.alt > 0 ? 'var(--gold)' : '';
    setText('iss-altaz', Fmt.deg(look.alt, 0) + ' / ' + Math.round(look.az).toString().padStart(3, '0') + '°', true);
    setText('iss-range', Fmt.num(look.range) + ' KM', true);
    setText('iss-sub', Fmt.latlon(iss.lat, iss.lon));
    setText('iss-alt', Math.round(iss.altKm) + ' KM');
  }

  // eslint-disable-next-line complexity -- older function (CC 18), split it when it is next changed
  function updateWeather(wx, status) {
    S.wx = wx; S.wxStatus = status;
    if (status !== 'ok' || !wx) {
      chip('wx-chip', status === 'off' ? 'FEEDS OFF' : 'NO SIGNAL', status === 'off' ? 'mute' : 'bad');
      setText('wx-cond', status === 'off' ? 'TELEMETRY DISABLED' : 'TELEMETRY UNAVAILABLE');
      updateObserving();
      return;
    }
    const imp = OPS.settings.units === 'imperial';
    chip('wx-chip', 'OPEN-METEO', 'live');
    const t = imp ? wx.temp * 9 / 5 + 32 : wx.temp;
    setText('wx-temp', isFinite(t) ? t.toFixed(1) + (imp ? '°F' : '°C') : '—', true);
    setText('wx-cond', Feeds.WMO[wx.code] || '—');
    setText('wx-hum', isFinite(wx.humidity) ? Math.round(wx.humidity) + '%' : '—');
    setText('wx-press', isFinite(wx.pressure) ? (imp ? (wx.pressure * 0.02953).toFixed(2) + ' INHG' : Math.round(wx.pressure) + ' HPA') : '—');
    const ws = imp ? wx.wind * 0.621371 : wx.wind;
    setText('wx-wind', isFinite(ws) ? Math.round(ws) + (imp ? ' MPH ' : ' KM/H ') + Fmt.compass(wx.windDir) : '—');
    setText('wx-cloud', isFinite(wx.cloud) ? Math.round(wx.cloud) + '%' : '—');
    const fc = $('cloudfc');
    // cloud values come from the feed: force them to numbers 0–100 before they go into attributes
    if (fc) fc.innerHTML = wx.cloudForecast.slice(0, 12).map(Number).map(c => Number.isFinite(c) ? Math.max(0, Math.min(100, c)) : 0)
      .map(c => `<span style="height:${Math.max(4, c)}%" title="${Math.round(c)}%"></span>`).join('');
    updateObserving();
  }

  // eslint-disable-next-line complexity -- older function (CC 17), split it when it is next changed
  function updateObserving() {
    if (!S.snap) return;
    const sun = S.snap.sun.alt, moon = S.snap.moon;
    let score = 100, note;
    if (sun > -6) { score = 0; note = 'DAYLIGHT'; }
    else {
      if (sun > -12) score -= 35; else if (sun > -18) score -= 15;
      if (moon.altTopo > 0) score -= moon.illum * 30;
      if (S.wx && isFinite(S.wx.cloud)) score -= S.wx.cloud * .75;
      if (S.wx && S.wx.humidity > 90) score -= 8;
      score = Math.max(0, Math.min(100, score));
      note = score >= 80 ? 'EXCELLENT' : score >= 60 ? 'GOOD' : score >= 40 ? 'FAIR' : score >= 20 ? 'POOR' : 'NIL';
      if (!S.wx) note += ' (ASTRO ONLY)';
    }
    setText('obs-label', note + (sun > -6 ? '' : ' · ' + Math.round(score)));
    const f = $('obs-fill'); if (f) { f.style.width = Math.max(score, 1) + '%'; f.style.setProperty('--w', Math.max(score, 1)); }
  }

  function addLog(entry) {
    const ol = $('log'); if (!ol) return;
    const li = document.createElement('li');
    if (entry.fiction) li.className = 'fiction';
    li.innerHTML = `<span class="lt"></span><span class="lc"></span><span class="lm"></span>`;
    li.children[0].textContent = Fmt.time(entry.t, true);
    li.children[1].textContent = entry.cat;
    /** @type {HTMLElement} */ (li.children[1]).style.setProperty('--lc', entry.color || 'var(--violet)');
    li.children[2].textContent = entry.msg;
    ol.prepend(li);
    while (ol.children.length > 30) ol.lastChild.remove();
  }

  function setMode(mode) { S.mode = mode; S.domeDirty = true; }

  function frame(now) {
    drawDome(now);
  }

  function resize() { if (S.profile) drawProfile(OPS.now()); if (S.snap) updateAstro(S.snap); }

  global.Bridge = { tick, updateAstro, updateEvents, updateSpace, updateISS, updateWeather, addLog, setMode, frame, resize,
    redrawProfile: now => drawProfile(now), state: S };
})(window);
