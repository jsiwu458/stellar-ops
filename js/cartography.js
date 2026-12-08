/* Stellar Ops — screen 02: STELLAR CARTOGRAPHY.
 * An automatic camera tour across four scales, from the inner planets to the nearest stars,
 * all at their real current positions (heliocentric ecliptic frame), always in real time.
 */
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);
  const D2R = Math.PI / 180;
  const FONT = "Antonio, 'Arial Narrow', 'Roboto Condensed', sans-serif";
  const LY = Space.AU_PER_LY;
  const DAY = 86400e3;
  const LIGHT_S_PER_AU = 499.00478;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

  const BODIES = {
    mercury: { name: 'MERCURY', cls: 'TERRESTRIAL PLANET', color: '#c9b8a6', size: 3 },
    venus:   { name: 'VENUS',   cls: 'TERRESTRIAL PLANET', color: '#fff1c2', size: 4.2 },
    earth:   { name: 'EARTH',   cls: 'HOME WORLD',         color: '#6fb6ff', size: 4.4 },
    mars:    { name: 'MARS',    cls: 'TERRESTRIAL PLANET', color: '#ff7a52', size: 3.6 },
    ceres:   { name: 'CERES',   cls: 'DWARF PLANET',       color: '#bfb3a6', size: 2.2, note: 'LARGEST BODY IN THE MAIN BELT' },
    vesta:   { name: 'VESTA',   cls: 'ASTEROID',           color: '#d9cbbb', size: 2.0, note: 'PROTOPLANET · BRIGHTEST ASTEROID' },
    jupiter: { name: 'JUPITER', cls: 'GAS GIANT',          color: '#ffd29a', size: 7.0 },
    saturn:  { name: 'SATURN',  cls: 'GAS GIANT',          color: '#f3dc8e', size: 6.2, ring: true },
    uranus:  { name: 'URANUS',  cls: 'ICE GIANT',          color: '#9fe8ef', size: 5.0 },
    neptune: { name: 'NEPTUNE', cls: 'ICE GIANT',          color: '#7f9cff', size: 5.0 },
    pluto:   { name: 'PLUTO',   cls: 'DWARF PLANET',       color: '#d9c3b0', size: 2.6, note: 'KUIPER BELT OBJECT' },
  };
  const BODY_IDS = Object.keys(BODIES);
  const CRAFT = Object.fromEntries(Space.CRAFT.map(c => [c.id, c]));
  const STARS = Object.fromEntries(Space.NEAR.map(s => [s.id, s]));

  const STAGES = [
    { id: 'inner', title: 'INNER SYSTEM', D: 4.3, el: 32, targets: ['earth', 'mercury', 'venus', 'mars', 'ceres', 'vesta'] },
    { id: 'outer', title: 'OUTER SYSTEM', D: 112, el: 36, targets: ['jupiter', 'saturn', 'uranus', 'neptune', 'pluto'] },
    { id: 'deep', title: 'HELIOSPHERE · DEEP SPACE', D: 400, el: 24, targets: Space.CRAFT.map(c => c.id) },
    { id: 'stellar', title: 'STELLAR NEIGHBOURHOOD', D: 34 * LY, el: 30,
      targets: ['proxima-centauri', 'alpha-centauri', 'barnard-s-star', 'sirius', 'wolf-359', 'epsilon-eridani', 'tau-ceti', 'procyon', '61-cygni', 'altair'] },
  ];
  const DURATION = { calm: [78, 78, 70, 74], busy: [55, 55, 48, 52] };
  const TRANS = 7;                               // seconds for camera transitions between stages

  const S = {
    active: false, mode: 'calm', stageIdx: 0, stageStart: 0, from: null, az: 35, lastT: 0,
    D: STAGES[0].D, el: STAGES[0].el,
    orbits: {}, belt: [], kuiper: [], bg: [], events: [], eventsAt: 0, panelAt: 0, targetId: null,
  };

  /* ---------------- setup ---------------- */
  function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

  function init() {
    const r = rng(42);
    // Illustrative particle belts (statistical, not individual objects)
    for (let k = 0; k < 1400; k++) {
      const a = 2.15 + Math.pow(r(), 1.3) * 1.15;
      S.belt.push({ a, n: 0.9856076686 / Math.pow(a, 1.5), M0: r() * 360, i: (r() - .5) * 2 * 12 * D2R, N: r() * 360 });
    }
    for (let k = 0; k < 900; k++) {
      const a = 39 + r() * 9;
      S.kuiper.push({ a, n: 0.9856076686 / Math.pow(a, 1.5), M0: r() * 360, i: (r() - .5) * 2 * 18 * D2R, N: r() * 360 });
    }
    for (let k = 0; k < 900; k++) {
      const u = r() * 2 - 1, t = r() * Math.PI * 2, q = Math.sqrt(1 - u * u);
      S.bg.push({ x: q * Math.cos(t), y: q * Math.sin(t), z: u, b: Math.pow(r(), 3) });
    }
    const tour = $('tour');
    if (tour) tour.innerHTML = STAGES.map((st, i) => `<li data-i="${i}"><span class="tn">0${i + 1}</span><span class="tt">${st.title}</span><span class="tb"><i></i></span></li>`).join('');
  }

  function simDate() { return OPS.now(); }

  function computeOrbits() {
    const t = OPS.now();
    for (const id of BODY_IDS) S.orbits[id] = Astro.orbitPoints(id, t, id === 'pluto' ? 240 : 160);
  }

  function computeEvents() {
    S.events = Astro.upcomingEvents(OPS.now(), 400);
    S.eventsAt = Date.now();
    renderEvents();
  }

  function show() {
    S.active = true;
    computeOrbits();
    if (Date.now() - S.eventsAt > 3600e3) computeEvents(); else renderEvents();
    startStage(0, true);
  }
  function hide() { S.active = false; }
  function setMode(m) { S.mode = m; }

  function startStage(i, snap) {
    S.stageIdx = i % STAGES.length;
    const st = STAGES[S.stageIdx];
    S.from = snap ? null : { D: S.D, el: S.el };
    S.stageStart = performance.now();
    if (snap) { S.D = st.D; S.el = st.el; }
    if (S.active) OPS.log('NAV', `CARTOGRAPHY · SECTOR 0${S.stageIdx + 1} · ${st.title} · RANGE ${fmtDist(st.D)}`);
    document.querySelectorAll('#tour li').forEach((li, k) => li.classList.toggle('on', k === S.stageIdx));
  }

  /* ---------------- formatting ---------------- */
  function fmtDist(au) {
    if (au >= 0.3 * LY) return (au / LY).toFixed(au / LY < 10 ? 2 : 1) + ' LY';
    if (au >= 1000) return Fmt.num(au) + ' AU';
    if (au >= 10) return au.toFixed(1) + ' AU';
    return au.toFixed(3) + ' AU';
  }
  function fmtLight(au) {
    const s = au * LIGHT_S_PER_AU;
    if (s < 3600) return (s / 60).toFixed(1) + ' MIN';
    if (s < 86400 * 2) return (s / 3600).toFixed(2) + ' H';
    return (s / 86400).toFixed(1) + ' DAYS';
  }
  const utcStamp = d => `${d.getUTCFullYear()}-${Fmt.pad2(d.getUTCMonth() + 1)}-${Fmt.pad2(d.getUTCDate())} ${Fmt.pad2(d.getUTCHours())}:${Fmt.pad2(d.getUTCMinutes())} UTC`;

  /* ---------------- camera ---------------- */
  function makeCam(w, h) {
    const ce = Math.cos(S.el * D2R), se = Math.sin(S.el * D2R), ca = Math.cos(S.az * D2R), sa = Math.sin(S.az * D2R);
    const C = { x: S.D * ce * ca, y: S.D * ce * sa, z: S.D * se };
    const fl = Math.hypot(C.x, C.y, C.z);
    const f = { x: -C.x / fl, y: -C.y / fl, z: -C.z / fl };
    let r = { x: f.y, y: -f.x, z: 0 };
    const rl = Math.hypot(r.x, r.y) || 1; r = { x: r.x / rl, y: r.y / rl, z: 0 };
    const u = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
    const F = h / (2 * Math.tan(22 * D2R));
    return { C, f, r, u, F, cx: w / 2, cy: h / 2 + h * .03, near: S.D * 0.02, w, h };
  }
  function P(cam, p) {
    const vx = p.x - cam.C.x, vy = p.y - cam.C.y, vz = p.z - cam.C.z;
    const z = vx * cam.f.x + vy * cam.f.y + vz * cam.f.z;
    if (z < cam.near) return null;
    const x = vx * cam.r.x + vy * cam.r.y + vz * cam.r.z, y = vx * cam.u.x + vy * cam.u.y + vz * cam.u.z;
    return [cam.cx + x * cam.F / z, cam.cy - y * cam.F / z, z];
  }
  function Pdir(cam, d) {
    const z = d.x * cam.f.x + d.y * cam.f.y + d.z * cam.f.z;
    if (z <= 0.05) return null;
    const x = d.x * cam.r.x + d.y * cam.r.y + d.z * cam.r.z, y = d.x * cam.u.x + d.y * cam.u.y + d.z * cam.u.z;
    return [cam.cx + x / z * cam.F, cam.cy - y / z * cam.F];
  }

  /* ---------------- frame ---------------- */
  function frame(now) {
    if (!S.active) return;
    const dt = S.lastT ? clamp((now - S.lastT) / 1000, 0, .1) : 0;
    S.lastT = now;
    const st = STAGES[S.stageIdx];
    const dur = DURATION[S.mode][S.stageIdx];
    let tS = (now - S.stageStart) / 1000;
    if (tS > dur) { startStage(S.stageIdx + 1); tS = 0; }

    // camera path
    const wob = 5 * Math.sin(now / 1000 / 23);
    if (S.from && tS < TRANS) {
      const k = ease(tS / TRANS);
      S.D = Math.exp(Math.log(S.from.D) + (Math.log(st.D) - Math.log(S.from.D)) * k);
      S.el = S.from.el + (st.el + wob - S.from.el) * k;
    } else { S.D = st.D; S.el = st.el + wob; }
    S.az = (S.az + (S.mode === 'busy' ? 2.2 : 0.8) * dt) % 360;

    const ti = Math.max(0, tS - TRANS * .6);
    const interval = Math.max(8, (dur - TRANS) / st.targets.length);
    S.targetId = st.targets[Math.floor(ti / interval) % st.targets.length];

    draw(now, st);
    if (now - S.panelAt > 500) { S.panelAt = now; updatePanels(st, tS, dur); }
  }

  /* ---------------- per-second world cache ---------------- */
  // Real-time positions barely move between frames; only the camera does. Recompute the world
  // (bodies, orbit trails, spacecraft, belt particles) once a second and just re-project per frame.
  function world(sim) {
    if (S.world && Date.now() - S.worldAt < 1000) return S.world;
    const days = (sim.getTime() - Date.UTC(2000, 0, 1, 12)) / DAY;
    const W = { bodies: {}, craft: {}, belt: belt(S.belt, days), kuiper: belt(S.kuiper, days) };
    for (const id of BODY_IDS) {
      const el = Astro.orbitElements(id, sim), period = 365.25 * Math.pow(el.a, 1.5), N = 18, trail = [];
      for (let k = N; k >= 0; k--) trail.push(Astro.helioXYZ(id, new Date(sim.getTime() - period * .1 * k / N * DAY)));
      W.bodies[id] = { p: Astro.helioXYZ(id, sim), el, trail };
    }
    for (const c of Space.CRAFT) W.craft[c.id] = Space.craftPosition(c, sim);
    S.world = W; S.worldAt = Date.now();
    return W;
  }
  function belt(list, days) {
    return list.map(b => { const th = (b.M0 + b.n * days) * D2R; return { x: b.a * Math.cos(th), y: b.a * Math.sin(th), z: b.a * Math.sin(b.i) * Math.sin(th - b.N * D2R) }; });
  }

  // Pre-rendered glow sprites replace per-frame gradients and shadowBlur (both costly on canvas).
  const SPRITES = {};
  function glow(color, sun) {
    const key = sun ? 'sun' : color;
    if (SPRITES[key]) return SPRITES[key];
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (sun) { gr.addColorStop(0, 'rgba(255,236,170,1)'); gr.addColorStop(.2, 'rgba(255,180,70,.5)'); gr.addColorStop(1, 'rgba(255,150,40,0)'); }
    else { gr.addColorStop(0, color); gr.addColorStop(.25, hexA(color, .35)); gr.addColorStop(1, hexA(color, 0)); }
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (SPRITES[key] = c);
  }
  const blit = (ctx, img, x, y, r) => ctx.drawImage(img, x - r, y - r, r * 2, r * 2);

  /* ---------------- drawing ---------------- */
  function fitCanvas(cv) {
    const dpr = Math.min(global.devicePixelRatio || 1, OPS.settings.power === 'low' ? 1 : 2);   // low power: no hi-DPI canvases
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }

  function niceStep(D) {
    const steps = [];
    for (const m of [1, 2, 5]) for (let e = -1; e < 5; e++) steps.push(m * 10 ** e);
    for (const m of [1, 2, 5, 10, 20]) steps.push(m * LY);
    steps.sort((a, b) => a - b);
    return steps.find(s => D / s <= 4.4) || steps[steps.length - 1];
  }

  /* ---------------- frame rendering ----------------
   * draw() builds one frame context and runs the stages back to front. The stages share canvas
   * state (line width, font, alpha) through ctx, so their order is part of the rendering. */
  function draw(now, st) {
    const cv = $('carto'); if (!cv) return;
    const { ctx, w, h } = fitCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const cam = makeCam(w, h);
    const sim = simDate();
    const fs = Math.max(12, Math.min(w, h) * .022);
    const f = {
      ctx, cam, now, fs, Wd: world(sim), busy: S.mode === 'busy', labels: [], pos: {},
      sunP: P(cam, { x: 0, y: 0, z: 0 }),
      screenR: au => au * cam.F / S.D,               // approx pixel radius of a heliocentric distance
      // Objects farther from the Sun than the orbiting camera would swing past it and streak across
      // the screen; fade them out so each stage only shows what it can frame.
      far: r => 1 - clamp((r / S.D - 0.6) / 0.2),
    };
    drawStarfield(f);
    const step = drawGridRings(f);
    drawSpokes(f, step);
    drawBelts(f);
    drawShells(f);
    drawOrbits(f);
    drawSun(f);
    drawPlanets(f);
    drawSpacecraft(f);
    drawNearStars(f);
    drawTargetLine(f);
    drawTargetBracket(f);
    placeLabels(ctx, f.labels, fs);
    drawOverlay(ctx, w, h, fs, st, sim, cam);
  }

  /** Background star field. */
  function drawStarfield({ ctx, cam }) {
    for (const s of S.bg) {
      const q = Pdir(cam, s); if (!q) continue;
      ctx.fillStyle = `rgba(220,225,255,${.12 + s.b * .55})`;
      ctx.fillRect(q[0], q[1], s.b > .6 ? 1.6 : 1, s.b > .6 ? 1.6 : 1);
    }
  }

  /** Ecliptic reference grid: distance rings with labels. Returns the ring spacing. */
  function drawGridRings({ ctx, cam, fs }) {
    const step = niceStep(S.D);
    ctx.lineWidth = 1;
    for (let k = 1; k <= 5; k++) {
      const R = step * k; if (R > S.D * 1.7) break;
      ctx.beginPath(); let pen = false, lab = null;
      for (let j = 0; j <= 120; j++) {
        const a = j / 120 * Math.PI * 2, q = P(cam, { x: R * Math.cos(a), y: R * Math.sin(a), z: 0 });
        if (!q) { pen = false; continue; }
        pen ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); pen = true;
        if (j === Math.round(((S.az + 200) % 360) / 3)) lab = q;
      }
      ctx.strokeStyle = 'rgba(126,166,255,.14)'; ctx.setLineDash([3, 6]); ctx.stroke(); ctx.setLineDash([]);
      if (lab) { ctx.font = `${fs * .72}px ${FONT}`; ctx.fillStyle = 'rgba(126,166,255,.55)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(fmtDist(R).replace(/\.0+ /, ' ').replace(/\.000 /, ' '), lab[0], lab[1]); }
    }
    return step;
  }

  /** Spokes every 30° of ecliptic longitude; the 0° one marks the vernal equinox direction. */
  function drawSpokes({ ctx, cam, fs }, step) {
    const Rmax = Math.min(step * 5, S.D * 1.6);
    for (let a = 0; a < 360; a += 30) {
      const q1 = P(cam, { x: 0, y: 0, z: 0 }), q2 = P(cam, { x: Rmax * Math.cos(a * D2R), y: Rmax * Math.sin(a * D2R), z: 0 });
      if (!q1 || !q2) continue;
      ctx.beginPath(); ctx.moveTo(q1[0], q1[1]); ctx.lineTo(q2[0], q2[1]);
      ctx.strokeStyle = a === 0 ? 'rgba(255,207,74,.25)' : 'rgba(126,166,255,.05)'; ctx.stroke();
      if (a === 0 && q2[1] > cam.h * .16 && q2[0] < cam.w * .8) { ctx.font = `${fs * .7}px ${FONT}`; ctx.fillStyle = 'rgba(255,207,74,.6)'; ctx.textAlign = 'left'; ctx.fillText('0° ECLIPTIC LONGITUDE', q2[0] + 4, q2[1]); }
    }
  }

  /** Particle belts (illustrative), faded in only while they have a sensible size on screen. */
  function drawBelts({ ctx, cam, Wd, screenR }) {
    const belt = (pts, fade, peak, rgb) => {
      if (!(fade > 0.01)) return;
      ctx.fillStyle = `rgba(${rgb},${peak * fade})`;
      const stride = OPS.settings.power === 'low' ? 3 : 1;
      for (let i = 0; i < pts.length; i += stride) { const q = P(cam, pts[i]); if (q) ctx.fillRect(q[0], q[1], 1.2, 1.2); }
    };
    belt(Wd.belt, clamp((screenR(2.7) - 25) / 60) * (1 - clamp((screenR(2.7) - 900) / 600)), .45, '214,200,180');
    belt(Wd.kuiper, clamp((screenR(44) - 30) / 80) * (1 - clamp((screenR(44) - 1400) / 800)), .35, '150,190,255');
  }

  /** One spherical shell drawn as one or three great circles, with a label at its top. */
  function drawShell({ ctx, cam, fs, screenR }, R, color, label, alphaBase, full) {
    const px = screenR(R), a = clamp((px - 12) / 40) * (1 - clamp((px - cam.h * .55) / (cam.h * .35))) * alphaBase;
    if (a < .01) return;
    const rings = full ? [[1, 0, 0, 0, 1, 0], [1, 0, 0, 0, 0, 1], [0, 1, 0, 0, 0, 1]] : [[1, 0, 0, 0, 1, 0]];
    ctx.strokeStyle = color.replace('A', a.toFixed(3)); ctx.lineWidth = 1;
    let top = null;
    for (const [ax, ay, az, bx, by, bz] of rings) {
      ctx.beginPath(); let pen = false;
      for (let j = 0; j <= 120; j++) {
        const t = j / 120 * Math.PI * 2, c = Math.cos(t) * R, s = Math.sin(t) * R;
        const q = P(cam, { x: ax * c + bx * s, y: ay * c + by * s, z: az * c + bz * s });
        if (!q) { pen = false; continue; }
        pen ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); pen = true;
        if (!top || q[1] < top[1]) top = q;
      }
      ctx.stroke();
    }
    if (top && label) {
      ctx.font = `${fs * .75}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = color.replace('A', (a * 1.6).toFixed(3)); ctx.fillText(label, top[0], top[1] - 4);
    }
  }

  /** Heliosphere & Oort cloud shells. */
  function drawShells(f) {
    drawShell(f, 90, 'rgba(126,166,255,A)', 'TERMINATION SHOCK ≈90 AU', .35, false);
    drawShell(f, 121, 'rgba(198,156,242,A)', 'HELIOPAUSE ≈120 AU', .5, true);
    drawShell(f, 2000, 'rgba(160,190,255,A)', 'INNER OORT CLOUD ≈2,000 AU', .35, true);
  }

  /** Orbits, each with a brighter trailing arc (the past tenth of an orbit). */
  function drawOrbits({ ctx, cam, Wd, screenR, far }) {
    for (const id of BODY_IDS) {
      const b = BODIES[id], pts = S.orbits[id]; if (!pts) continue;
      const el = Wd.bodies[id].el;
      const px = screenR(el.a), a = clamp((px - 10) / 30) * (1 - clamp((px - cam.h * 3) / cam.h)) * far(el.a * (1 + el.e));
      if (a < .02) continue;
      ctx.beginPath(); let pen = false;
      for (const p of pts) { const q = P(cam, p); if (!q) { pen = false; continue; } pen ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); pen = true; }
      ctx.strokeStyle = hexA(b.color, .16 * a); ctx.lineWidth = 1; ctx.stroke();
      drawTrail(ctx, cam, Wd.bodies[id].trail, b.color, a);
    }
  }
  function drawTrail(ctx, cam, trail, color, a) {
    const N = trail.length - 1;
    let prev = null;
    for (let k = N; k >= 0; k--) {
      const q = P(cam, trail[N - k]);
      if (q && prev) { ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.strokeStyle = hexA(color, a * .75 * (1 - k / N)); ctx.lineWidth = 1.6; ctx.stroke(); }
      prev = q;
    }
  }

  function drawSun({ ctx, cam, sunP, labels }) {
    if (!sunP) return;
    const core = clamp(cam.F / S.D * .05, 2.5, 13);
    blit(ctx, glow(null, true), sunP[0], sunP[1], core * 5);
    ctx.fillStyle = '#fff1c4'; ctx.beginPath(); ctx.arc(sunP[0], sunP[1], core, 0, Math.PI * 2); ctx.fill();
    labels.push({ x: sunP[0], y: sunP[1], off: core + 4, text: 'SOL', color: '#ffcf4a', pri: 3 });
  }

  /** Planets & minor bodies; records every body's position in f.pos. */
  function drawPlanets({ ctx, cam, Wd, sunP, labels, pos, far }) {
    for (const id of BODY_IDS) {
      const b = BODIES[id], p = Wd.bodies[id].p; pos[id] = p;
      const q = P(cam, p); if (!q || !sunP) continue;
      const sep = Math.hypot(q[0] - sunP[0], q[1] - sunP[1]);
      const a = clamp((sep - 5) / 10) * far(p.r); if (a < .05) continue;
      const sz = b.size * (S.D < 20 ? 1.15 : 1);
      ctx.globalAlpha = a;
      blit(ctx, glow(b.color), q[0], q[1], sz * 3.2);
      ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(q[0], q[1], sz, 0, Math.PI * 2); ctx.fill();
      if (b.ring) { ctx.strokeStyle = hexA(b.color, .8); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(q[0], q[1], sz * 2.3, sz * .75, -.35, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (a > .5 && (sep > 24 || id === S.targetId)) labels.push({ x: q[0], y: q[1], off: sz + 5, text: b.name, color: b.color, pri: id === S.targetId ? 4 : 2 });
      if (id === S.targetId) S.targetScreen = q;
    }
  }

  /** Spacecraft: diamond marker, dashed line from the Sun, pulse ring when busy or targeted (not with reduced motion). */
  function drawSpacecraft({ ctx, cam, Wd, sunP, labels, pos, far, busy, now }) {
    for (const c of Space.CRAFT) {
      const p = Wd.craft[c.id]; pos[c.id] = p;
      const q = P(cam, p); if (!q || !sunP) continue;
      const sep = Math.hypot(q[0] - sunP[0], q[1] - sunP[1]);
      const a = clamp((sep - 8) / 30) * far(p.r); if (a < .05) continue;
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.moveTo(sunP[0], sunP[1]); ctx.lineTo(q[0], q[1]);
      ctx.strokeStyle = hexA(c.color, .35); ctx.setLineDash([2, 5]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = c.color; ctx.fillRect(-3.2, -3.2, 6.4, 6.4); ctx.restore();
      if ((busy || c.id === S.targetId) && !OPS.reducedMotion()) {   // expanding pulse ring
        const pulse = (now / 1400 + c.r0) % 1;
        ctx.strokeStyle = hexA(c.color, (1 - pulse) * .8); ctx.beginPath(); ctx.arc(q[0], q[1], 4 + pulse * 16, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (a > .5) labels.push({ x: q[0], y: q[1], off: 8, text: `${c.name} · ${p.r.toFixed(1)} AU`, color: c.color, pri: c.id === S.targetId ? 4 : 2 });
      if (c.id === S.targetId) S.targetScreen = q;
    }
  }

  /** Nearby stars with a drop line to the ecliptic plane (blue above, orange below). */
  function drawNearStars({ ctx, cam, labels, far }) {
    const sA = clamp((Math.log10(S.D) - 4.6) / 1.1);
    if (!(sA > .02)) return;
    for (const s of Space.NEAR) {
      const fa = far(s.ly * LY); if (fa < .05) continue;
      const q = P(cam, s); if (!q) continue;
      const foot = P(cam, { x: s.x, y: s.y, z: 0 });
      const col = Space.starColor(s.type);
      ctx.globalAlpha = sA * fa;
      if (foot) {
        ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(foot[0], foot[1]);
        ctx.strokeStyle = s.z >= 0 ? 'rgba(126,166,255,.35)' : 'rgba(255,140,90,.3)'; ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.ellipse(foot[0], foot[1], 3, 1.3, 0, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(126,166,255,.35)'; ctx.stroke();
      }
      const big = /^[AF]/.test(s.type) ? 4 : /^[GK]/.test(s.type) ? 3.2 : 2.3;
      blit(ctx, glow(col), q[0], q[1], big * 4);
      ctx.globalAlpha = 1;
      if (sA > .5) labels.push({ x: q[0], y: q[1], off: big + 4, text: `${s.name} ${s.ly.toFixed(1)}`, color: hexA(col, .9), pri: s.id === S.targetId ? 4 : 1, small: true });
      if (s.id === S.targetId) S.targetScreen = q;
    }
  }

  /** Earth → target line with light-time. */
  function drawTargetLine({ ctx, cam, labels, pos, now }) {
    const tgt = S.targetId;
    if (!tgt || tgt === 'earth' || !(BODIES[tgt] || CRAFT[tgt]) || !pos.earth || !pos[tgt]) return;
    const qe = P(cam, pos.earth), qt = P(cam, pos[tgt]);
    if (!qe || !qt || !(Math.hypot(qe[0] - qt[0], qe[1] - qt[1]) > 30)) return;
    ctx.beginPath(); ctx.moveTo(qe[0], qe[1]); ctx.lineTo(qt[0], qt[1]);
    ctx.strokeStyle = 'rgba(255,156,61,.55)'; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -now / 60; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    const dE = Math.hypot(pos[tgt].x - pos.earth.x, pos[tgt].y - pos.earth.y, pos[tgt].z - pos.earth.z);
    labels.push({ x: (qe[0] + qt[0]) / 2, y: (qe[1] + qt[1]) / 2, off: 6, text: `◆ ${fmtLight(dE)}`, color: '#ffb347', pri: 3, small: true });
  }

  /** Corner brackets (pulsing unless reduced motion) around the current target (position recorded by the body stages). */
  function drawTargetBracket({ ctx, now }) {
    const tq = S.targetScreen;
    if (!tq) return;
    const s = OPS.reducedMotion() ? 13 : 13 + 2.5 * Math.sin(now / 300), L = 6;   // fixed size with reduced motion
    ctx.strokeStyle = '#ff9c3d'; ctx.lineWidth = 1.6;
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath(); ctx.moveTo(tq[0] + dx * s, tq[1] + dy * (s - L)); ctx.lineTo(tq[0] + dx * s, tq[1] + dy * s); ctx.lineTo(tq[0] + dx * (s - L), tq[1] + dy * s); ctx.stroke();
    }
    S.targetScreen = null;
  }

  function placeLabels(ctx, labels, fs) {
    labels.sort((a, b) => b.pri - a.pri);
    const placed = [];
    for (const l of labels) {
      ctx.font = `${l.pri >= 4 ? 600 : 400} ${(l.small ? .74 : .86) * fs}px ${FONT}`;
      const tw = ctx.measureText(l.text).width, th = fs * .9;
      const c = [[l.off, -l.off - th / 2], [l.off, l.off + th / 2], [-l.off - tw, -l.off - th / 2], [-l.off - tw, l.off + th / 2], [l.off + 2, 0], [-l.off - tw - 2, 0]];
      let ok = null;
      for (const [dx, dy] of c) {
        const r = [l.x + dx, l.y + dy - th / 2, tw, th];
        if (!placed.some(q => r[0] < q[0] + q[2] && r[0] + r[2] > q[0] && r[1] < q[1] + q[3] && r[1] + r[3] > q[1])) { ok = [dx, dy, r]; break; }
      }
      if (!ok) { if (l.pri < 3) continue; ok = [c[0][0], c[0][1], [l.x + c[0][0], l.y + c[0][1] - th / 2, tw, th]]; }
      placed.push(ok[2]);
      ctx.fillStyle = l.color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(l.text, l.x + ok[0], l.y + ok[1]);
    }
  }

  function drawOverlay(ctx, w, h, fs, st, sim, cam) {
    const pad = 12;
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.font = `${fs * .85}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.8)';
    ctx.fillText(`SECTOR 0${S.stageIdx + 1} · HELIOCENTRIC ECLIPTIC FRAME`, pad, pad);
    ctx.font = `600 ${fs * 1.7}px ${FONT}`; ctx.fillStyle = '#ffc08a';
    ctx.fillText(st.title, pad, pad + fs * 1.1);
    ctx.textAlign = 'right'; ctx.font = `${fs * .85}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.8)';
    ctx.fillText('CAMERA RANGE', w - pad, pad);
    ctx.fillStyle = '#ffd3a3'; ctx.fillText(fmtDist(S.D), w - pad, pad + fs * 1.05);
    ctx.fillStyle = 'rgba(159,179,255,.8)';
    ctx.fillText(`AZ ${Math.round(S.az).toString().padStart(3, '0')}° · EL ${Math.round(S.el)}°`, w - pad, pad + fs * 2.1);

    // scale bar
    const target = w * .16, perPx = S.D / cam.F;
    let val = niceStep(target * perPx * 1.6); while (val / perPx > target * 1.25 && val > 1e-3) val = niceStep(val * 0.6);
    const len = val / perPx, y = h - pad - fs * .2;
    ctx.strokeStyle = '#ffc08a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pad, y - 5); ctx.lineTo(pad, y); ctx.lineTo(pad + len, y); ctx.lineTo(pad + len, y - 5); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillStyle = '#ffd3a3'; ctx.font = `${fs * .85}px ${FONT}`;
    ctx.fillText(fmtDist(val).replace(/\.0+ /, ' ').replace(/\.000 /, ' '), pad, y - 8);

    // time readout
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd3a3'; ctx.font = `${fs * 1.0}px ${FONT}`;
    ctx.fillText(utcStamp(sim), w - pad, h - pad - fs * 1.25);
    ctx.font = `600 ${fs * .9}px ${FONT}`;
    ctx.fillStyle = '#6fe08f'; ctx.fillText('● REAL TIME', w - pad, h - pad);
  }

  function hexA(hex, a) {
    if (hex.startsWith('rgba')) return hex;
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${clamp(a).toFixed(3)})`;
  }

  /* ---------------- side panels ---------------- */
  function rows(list) {
    return list.map(([k, v]) => `<div class="kv"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');
  }

  // eslint-disable-next-line complexity -- older function (CC 19), split it when it is next changed
  function updatePanels(st, tS, dur) {
    const sim = simDate(), id = S.targetId;
    let name = '—', cls = '', sub = '', list = [];
    if (BODIES[id]) {
      const b = BODIES[id], p = Astro.helioXYZ(id, sim), e = Astro.helioXYZ('earth', sim), el = Astro.orbitElements(id, sim);
      const dE = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
      const period = Math.pow(el.a, 1.5);
      const speed = 29.7847 * Math.sqrt(2 / p.r - 1 / el.a);
      name = b.name; cls = b.cls; sub = b.note || `HELIOCENTRIC LONGITUDE ${p.lon.toFixed(1)}°`;
      list = [['SUN DISTANCE', p.r.toFixed(3) + ' AU']];
      if (id === 'earth') list.push(['SUNLIGHT AGE', fmtLight(p.r)]);
      else list.push(['EARTH DISTANCE', dE.toFixed(3) + ' AU'], ['LIGHT TIME', fmtLight(dE)]);
      list.push(['ORBITAL SPEED', speed.toFixed(2) + ' KM/S'],
        ['ORBITAL PERIOD', period < 2 ? (period * 365.25).toFixed(1) + ' D' : period.toFixed(2) + ' YR'],
        ['SINCE PERIHELION', (el.M / 360 * 100).toFixed(1) + '%'],
        ['ECCENTRICITY', el.e.toFixed(4)], ['INCLINATION', el.i.toFixed(2) + '°']);
    } else if (CRAFT[id]) {
      const c = CRAFT[id], p = Space.craftPosition(c, sim), e = Astro.helioXYZ('earth', sim);
      const dE = Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
      name = c.name; cls = 'SPACECRAFT'; sub = c.status;
      list = [['SUN DISTANCE', p.r.toFixed(2) + ' AU'], ['EARTH DISTANCE', dE.toFixed(2) + ' AU'],
        ['SIGNAL TIME', fmtLight(dE) + ' ONE-WAY'], ['SPEED (SUN)', c.kms.toFixed(1) + ' KM/S'],
        ['HEADING', c.heading], ['LAUNCHED', String(c.launched)],
        ['MISSION AGE', ((sim.getTime() - Date.UTC(c.launched, 6, 1)) / (365.25 * DAY)).toFixed(1) + ' YR'],
        ['POSITION', 'EXTRAPOLATED']];
    } else if (STARS[id]) {
      const s = STARS[id];
      const v1 = s.ly * LY / (16.9 / Space.KMS_PER_AUYR);
      name = s.name; cls = 'STAR · ' + s.type; sub = s.note;
      list = [['DISTANCE', s.ly.toFixed(2) + ' LY'], ['PARSECS', (s.ly / 3.26156).toFixed(2) + ' PC'],
        ['LIGHT YOU SEE LEFT', '≈ ' + Math.round(sim.getUTCFullYear() - s.ly)],
        ['AT VOYAGER 1 SPEED', '≈ ' + Fmt.num(Math.round(v1 / 1000) * 1000) + ' YR'],
        ['RA / DEC', `${Fmt.hours(s.ra).slice(0, 5)} / ${Fmt.deg(s.dec)}`], ['SPECTRAL CLASS', s.type]];
    }
    const nm = $('t-name'); if (nm && nm.textContent !== name) { nm.textContent = name; nm.classList.remove('upd'); void nm.offsetWidth; nm.classList.add('upd'); }
    const tc = $('t-class'); if (tc) tc.textContent = cls;
    const ts = $('t-sub'); if (ts) ts.textContent = sub;
    const tr = $('t-rows'), html = rows(list); if (tr && tr.dataset.h !== html) { tr.innerHTML = html; tr.dataset.h = html; }

    const chip = $('carto-chip');
    if (chip) {
      chip.textContent = 'REAL TIME'; chip.className = 'pc live';
    }
    document.querySelectorAll('#tour li').forEach((li, k) => {
      const bar = li.querySelector('i');
      bar.style.width = k < S.stageIdx ? '100%' : k === S.stageIdx ? clamp(tS / dur) * 100 + '%' : '0%';
    });
    const foot = $('tour-foot');
    if (foot) {
      const rem = OPS.rotateRemaining ? OPS.rotateRemaining() : null;
      foot.textContent = rem == null ? 'SCREEN ROTATION OFF · TOUR LOOPS' : `NEXT SCREEN IN ${Math.floor(rem / 60000)}:${Fmt.pad2(Math.floor(rem / 1000) % 60)}`;
    }
    if (Date.now() - S.eventsAt > 3600e3) computeEvents();
    else if (now10s()) renderEvents();
  }
  let lastEv = 0;
  function now10s() { if (Date.now() - lastEv > 10e3) { lastEv = Date.now(); return true; } return false; }

  function renderEvents() {
    const ol = $('events'); if (!ol) return;
    const now = OPS.now();
    const list = S.events.filter(e => e.t > now).slice(0, 7);
    ol.innerHTML = list.map(e => {
      const days = Math.max(0, (e.t - +now) / DAY);
      const cd = days < 1 ? Math.round(days * 24) + ' H' : Math.round(days) + ' D';
      const kindCls = { OPPOSITION: 'opp', CONJUNCTION: 'conj', ELONGATION: 'elong', PAIR: 'pair', APSIS: 'aps' }[e.kind] || '';
      return `<li class="${kindCls}"><span class="ed">${Fmt.dateShort(e.t)}<small>${e.t.getFullYear()}</small></span>` +
        `<span class="et">${e.title}<small>${e.detail}</small></span><span class="ec">T−${cd}</span></li>`;
    }).join('');
    // show only as many as fit the panel
    while (ol.children.length > 1 && ol.scrollHeight > ol.clientHeight + 1) ol.lastChild.remove();
    const c = $('ev-chip'); if (c) c.textContent = 'NEXT 13 MONTHS';
  }

  global.Cartography = { init, show, hide, frame, setMode, state: S, jump: i => startStage(i, true), title: 'CARTOGRAPHY', code: 'CRT 02' };
})(window);
