/* Stellar Ops — screen 05: SHIP SCHEMATIC. Systems overview of the whole display, drawn on an
 * original vessel design (ARGO-7). Each ship section is lit by the real data behind another screen.
 */
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);
  const FONT = "Antonio, 'Arial Narrow', 'Roboto Condensed', sans-serif";
  const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
  const COL = { ok: '#6fe08f', warn: '#ffcf4a', crit: '#ff5a4f', off: '#5b556e', info: '#c69cf2' };
  const LINE = 'rgba(255,192,138,.75)', DIM = 'rgba(159,179,255,.28)';

  /* ---------------- ship geometry (ship units; bow at x≈20, stern at x≈990) ---------------- */
  const TOP = {
    hull: new Path2D('M20,0 C60,-30 200,-100 380,-118 C450,-124 520,-108 548,-70 L560,-34 L900,-24 Q932,-20 942,0 Q932,20 900,24 L560,34 L548,70 C520,108 450,124 380,118 C200,100 60,30 20,0 Z'),
    nacU: new Path2D('M620,-167 L975,-165 Q992,-150 975,-135 L620,-133 Q600,-150 620,-167 Z'),
    nacL: new Path2D('M620,133 L975,135 Q992,150 975,165 L620,167 Q600,150 620,133 Z'),
    pyU: new Path2D('M650,-30 L720,-30 L812,-134 L742,-134 Z'),
    pyL: new Path2D('M650,30 L720,30 L812,134 L742,134 Z'),
  };
  const SIDE = {
    hull: new Path2D('M20,6 C90,-6 220,-28 318,-34 L330,-46 Q350,-54 370,-46 L382,-34 C470,-32 530,-24 562,-14 L900,-12 Q940,-10 946,4 Q940,18 900,20 L650,30 Q600,48 540,50 Q500,50 470,36 C380,34 200,28 70,18 Q34,14 20,6 Z'),
    nac: new Path2D('M618,62 L976,64 Q992,74 976,84 L618,86 Q600,74 618,62 Z'),
    pylon: new Path2D('M660,30 L730,27 L806,63 L736,63 Z'),
    mast: new Path2D('M800,-12 L842,-12 L866,-34 L834,-34 Z'),
  };
  // Sections: where they sit, which side their label goes, and where the callout points.
  const SECTIONS = [
    { id: 'bridge', name: 'BRIDGE', side: 'L', view: 'side', anchor: [350, -50] },
    { id: 'sensors', name: 'SENSOR ARRAY', side: 'L', view: 'side', anchor: [36, 6] },
    { id: 'navigation', name: 'NAVIGATION', side: 'L', view: 'side', anchor: [540, 54] },
    { id: 'environment', name: 'ENVIRONMENTAL', side: 'L', view: 'top', anchor: [300, -78] },
    { id: 'comms', name: 'COMMS ARRAY', side: 'R', view: 'side', anchor: [852, -34] },
    { id: 'engineering', name: 'ENGINEERING', side: 'R', view: 'side', anchor: [612, -10] },
    { id: 'cargo', name: 'CARGO BAYS', side: 'R', view: 'top', anchor: [888, -18] },
    { id: 'shields', name: 'SHIELDS', side: 'R', view: 'top', anchor: [1036, 30] },
  ];

  const S = { active: false, mode: 'calm', status: {}, sig: '', cache: null, cacheKey: '', scan: 0, lastT: 0, panelAt: 0, timeline: [], tlAt: 0, weekEvents: [], weekAt: 0 };

  /* ---------------- status from the rest of the display ---------------- */
  const agoText = t => { const a = ago(t); return a === 'NOW' ? 'JUST NOW' : a + ' AGO'; };
  const ago = t => { if (!t) return '—'; const m = Math.round((Date.now() - t) / MIN); return m < 1 ? 'NOW' : m < 120 ? m + ' MIN' : m < 2880 ? Math.round(m / 60) + ' H' : Math.round(m / 1440) + ' D'; };
  /** Status of every ship section: { id: { level: ok|warn|crit|off|info, value } }. */
  function computeStatus() {
    const c = { st: OPS.state(), set: OPS.settings, T: Telemetry.data, B: Bridge.state, now: OPS.now() };
    return {
      bridge: bridgeStatus(c), sensors: sensorsStatus(c), shields: shieldsStatus(c), comms: commsStatus(c),
      environment: environmentStatus(c), navigation: navigationStatus(c), engineering: engineeringStatus(c), cargo: cargoStatus(c),
    };
  }

  /** Bridge: local time and the Sun's phase of the day. */
  function bridgeStatus({ B, now }) {
    const sunAlt = B.snap ? B.snap.sun.alt : null;
    const sunName = sunAlt === null ? '—' : sunAlt > -0.833 ? 'DAYLIGHT' : sunAlt > -6 ? 'CIVIL TWILIGHT' : sunAlt > -12 ? 'NAUTICAL TWILIGHT' : sunAlt > -18 ? 'ASTRO TWILIGHT' : 'NIGHT';
    return { level: 'info', value: `${Fmt.time(now)} · ${sunName}` };
  }

  /** Sensor array: latest solar flare; warning while a solar advisory runs (critical for X class). */
  function sensorsStatus({ st, set }) {
    if (!set.feeds) return { level: 'off', value: 'FEEDS DISABLED' };
    if (!st.flareAt) return { level: 'off', value: 'AWAITING NOAA' };
    const solarOn = st.solarAdvisory && Date.now() < st.solarAdvisory.until;
    const f = st.latestFlare;
    const lvl = solarOn ? (/^X/.test(f && f.cls) ? 'crit' : 'warn') : 'ok';
    return { level: lvl, value: f ? `LAST FLARE ${f.cls} · ${agoText(f.max || f.begin)}` : 'SOLAR ACTIVITY QUIET' };
  }

  /** Shields: geomagnetic Kp index and solar wind Bz. */
  function shieldsStatus({ st, set, B }) {
    const kp = st.lastKp, bz = B.sw && B.sw.bz;
    if (!set.feeds) return { level: 'off', value: 'FEEDS DISABLED' };
    if (!Number.isFinite(kp)) return { level: 'off', value: 'NO MAGNETOSPHERE DATA' };
    return { level: kp >= 7 ? 'crit' : kp >= 5 ? 'warn' : 'ok', value: `KP ${kp.toFixed(1)}${Number.isFinite(bz) ? ` · BZ ${bz >= 0 ? '+' : '−'}${Math.abs(bz).toFixed(Number.isInteger(bz) ? 0 : 1)} NT` : ''}` };
  }

  /** Comms array: how many of the enabled data links are working. */
  function commsStatus({ st, set }) {
    const links = [];
    if (set.feeds) links.push(st.feedStatus.swpc, st.feedStatus.iss, st.feedStatus.met, st.flareAt ? 'ok' : 'wait', ISSPass.tle ? 'ok' : ISSPass.status);
    if (set.helper && Telemetry.served) links.push(Telemetry.status === 'nopsutil' ? 'err' : Telemetry.status);
    const okN = links.filter(x => x === 'ok').length, errN = links.filter(x => x === 'err').length;
    return !links.length ? { level: 'off', value: 'ALL LINKS DISABLED' } : { level: errN ? 'warn' : 'ok', value: `${okN}/${links.length} LINKS NOMINAL` };
  }

  /** Environmental: local weather; warning for severe weather codes or gale-force wind. */
  function environmentStatus({ set, B }) {
    const wx = B.wx;
    if (!wx) return { level: 'off', value: set.feeds ? 'NO ATMOSPHERIC DATA' : 'FEEDS DISABLED' };
    const imp = set.units === 'imperial', t = imp ? wx.temp * 9 / 5 + 32 : wx.temp;
    const severe = wx.code >= 95 || wx.wind >= 62 || [65, 67, 75, 82, 86].includes(wx.code);
    return { level: severe ? 'warn' : 'ok', value: `${t.toFixed(0)}°${imp ? 'F' : 'C'} · ${Feeds.WMO[wx.code] || '—'}` };
  }

  /** Navigation: the next event on the mission timeline. */
  function navigationStatus({ now }) {
    const next = S.timeline.find(e => e.t > now);
    return { level: 'info', value: next ? `${next.short || next.title} ${Fmt.time(next.t)}` : '—' };
  }

  // Real alerts (same rules as the yellow alert): active -> ALERT with the alert text; cleared within
  // the last 15 min -> CAUTION "CLEARED …"; approaching a threshold -> CAUTION before the alert fires.
  const ENG_RULES = ['cpu', 'mem', 'ctemp', 'gtemp', 'ctemp-red', 'gtemp-red', 'mem-red'], DISK_RULES = ['disk', 'disk-red'], RECENT = 15 * MIN;
  const ENG_CAUTIONS = ['ctemp-warn', 'gtemp-warn', 'cpu-warn', 'mem-warn'], DISK_CAUTIONS = ['disk-warn'];
  /** Alerts that make a caution redundant: the same reading, past its alert limit. */
  const COVERED_BY = { 'ctemp-warn': ['ctemp', 'ctemp-red'], 'gtemp-warn': ['gtemp', 'gtemp-red'], 'cpu-warn': ['cpu'], 'mem-warn': ['mem', 'mem-red'], 'disk-warn': ['disk', 'disk-red'] };
  const activeOf = (st, ids) => (st.realActive || []).filter(a => ids.includes(a.id));
  const cautionsOf = (st, ids) => (st.realCautions || []).filter(c => ids.includes(c.id));
  const recentOf = (st, ids) => (st.realHistory || []).find(h => ids.includes(h.id) && h.cleared && Date.now() - h.cleared < RECENT);
  const shortMsg = m => m.replace(/^[A-Z ]+ · /, '');          // "AUX CORE OVERHEAT · GPU 88°C" -> "GPU 88°C"
  const clearedText = rec => `CLEARED · ${shortMsg(rec.msg)} · ${agoText(rec.cleared)}`;

  /** Engineering: CPU/GPU load and temperatures from local telemetry. */
  function engineeringStatus({ st, T }) {
    if (!T) return { level: 'off', value: Telemetry.describe()[1] };
    const { temps, load } = engineeringReadings(T);
    const act = activeOf(st, ENG_RULES), cau = cautionsOf(st, ENG_CAUTIONS), rec = recentOf(st, ENG_RULES);
    if (act.length) return { level: 'crit', value: act.map(a => shortMsg(a.msg) + (/temp/.test(a.id) ? ' · OVERHEAT' : '')).join(' · ') };
    // "RUNNING HOT · CPU 82°C · RUNNING HOT · GPU 80°C" -> "RUNNING HOT · CPU 82°C · GPU 80°C"
    if (cau.length) return { level: 'warn', value: cau.map(c => shortMsg(c.msg)).join(' · ').replace(/ · RUNNING HOT/g, '') };
    if (rec) return { level: 'warn', value: clearedText(rec) };
    return { level: 'ok', value: temps ? `${load} · ${temps}` : `${load} · MEM ${Math.round(T.memory.percent)}%` };
  }
  /** Temperature and load texts. */
  function engineeringReadings(T) {
    const g = T.gpus && T.gpus[0], ct = Telemetry.cpuTemp(T);
    const cT = ct ? ct.current : null, gT = g && isFinite(g.temp) ? g.temp : null;
    return {
      temps: [cT !== null ? `CPU ${Math.round(cT)}°C` : '', gT !== null ? `GPU ${Math.round(gT)}°C` : ''].filter(Boolean).join(' · '),
      load: `CPU ${Math.round(T.cpu.percent)}%${g && isFinite(g.util) ? ` · GPU ${Math.round(g.util)}%` : ''}`,
    };
  }

  /** Cargo bays: disk usage. */
  function cargoStatus({ st, T }) {
    if (!T) return { level: 'off', value: Telemetry.describe()[1] };
    const worst = T.disks.length ? Math.max(...T.disks.map(d => d.percent)) : 0;
    const act = activeOf(st, DISK_RULES), rec = recentOf(st, DISK_RULES);
    if (act.length) return { level: 'crit', value: act[0].msg.replace(/^CARGO BAY /, '') };
    if (cautionsOf(st, DISK_CAUTIONS).length) return { level: 'warn', value: `FULLEST BAY ${Math.round(worst)}%` };
    if (rec) return { level: 'warn', value: clearedText(rec) };
    return { level: 'ok', value: `${T.disks.length} BAY${T.disks.length === 1 ? '' : 'S'} · FULLEST ${Math.round(worst)}%` };
  }

  /* ---------------- mission timeline ---------------- */
  // eslint-disable-next-line complexity -- older function (CC 27), split it when it is next changed
  function buildTimeline() {
    const now = OPS.now(), { lat, lon } = OPS.settings, ev = [];
    const rs = Astro.riseSetEvents(now, lat, lon, 24);
    const add = (t, kind, title, detail, short) => { if (t && t > now && t - +now <= DAY) ev.push({ t, kind, title, detail, short }); };
    add(rs.astroDawn, 'twi', 'ASTRONOMICAL DAWN', 'SUN −18° · DARK SKY ENDS', 'DAWN');
    add(rs.civilDawn, 'twi', 'CIVIL DAWN', 'SUN −6°', 'DAWN');
    add(rs.sunrise, 'sun', 'SUNRISE', null, 'SUNRISE');
    add(rs.sunset, 'sun', 'SUNSET', null, 'SUNSET');
    add(rs.civilDusk, 'twi', 'CIVIL DUSK', 'SUN −6°', 'DUSK');
    add(rs.astroDusk, 'twi', 'ASTRONOMICAL DUSK', 'SUN −18° · FULL DARKNESS', 'DARKNESS');
    add(rs.moonrise, 'moon', 'MOONRISE', B_moon(), 'MOONRISE');
    add(rs.moonset, 'moon', 'MOONSET', null, 'MOONSET');
    for (const e of ev) if (e.kind === 'sun') e.detail = 'AZIMUTH ' + Fmt.az(Astro.sunState(e.t, lat, lon).az);
    // naked-eye planets rising / setting (10-minute sampling, interpolated)
    const step = 10 * MIN, samples = [];
    for (let t = now.getTime(); t <= now.getTime() + DAY; t += step) samples.push(Astro.snapshot(new Date(t), lat, lon));
    for (const id of ['mercury', 'venus', 'mars', 'jupiter', 'saturn']) {
      for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1].planets.find(p => p.id === id), b = samples[i].planets.find(p => p.id === id);
        if ((a.altApp < 0) === (b.altApp < 0)) continue;
        const t = new Date(samples[i - 1].date.getTime() + step * (a.altApp / (a.altApp - b.altApp)));
        ev.push({ t, kind: 'planet', title: `${a.name} ${b.altApp > 0 ? 'RISES' : 'SETS'}`, detail: `MAG ${b.mag.toFixed(1)} · AZ ${Fmt.az(b.az)}`, short: `${a.name} ${b.altApp > 0 ? 'RISES' : 'SETS'}` });
      }
    }
    // ISS passes
    for (const p of ISSPass.passes || []) {
      if (p.los < now || +p.aos - +now > DAY) continue;
      if (p.visible) ev.push({ t: p.visStart, kind: 'iss', title: 'ISS VISIBLE PASS', short: 'ISS PASS',
        detail: `${Fmt.compass(p.aosAz)} → ${Fmt.compass(p.losAz)} · MAX ${Math.round(p.maxEl)}° · MAG ≈${p.mag.toFixed(1)} · ${Math.max(1, Math.round((+p.visEnd - +p.visStart) / MIN))} MIN` });
      else if (p.maxEl >= 40) ev.push({ t: p.aos, kind: 'iss-dim', title: 'ISS OVERHEAD (NOT VISIBLE)', short: 'ISS OVERHEAD', detail: `MAX ${Math.round(p.maxEl)}° · ${sunlitWhy(p)}` });
    }
    ev.sort((a, b) => +a.t - +b.t);
    S.timeline = ev;
    // further ahead: lunar phases, season marker, sky events (≤ 10 days)
    if (Date.now() - S.weekAt > HOUR) {
      const later = [], lim = +now + 10 * DAY;
      const full = Astro.nextLunarPhase(now, 180), nw = Astro.nextLunarPhase(now, 0), fq = Astro.nextLunarPhase(now, 90), lq = Astro.nextLunarPhase(now, 270);
      for (const [t, n] of [[full, 'FULL MOON'], [nw, 'NEW MOON'], [fq, 'FIRST QUARTER'], [lq, 'LAST QUARTER']]) if (t && +t - +now > DAY && +t < lim) later.push({ t, kind: 'moon', title: n, detail: n === 'NEW MOON' ? 'DARKEST SKIES OF THE MONTH' : null });
      const se = Astro.nextSeasonMarker(now); if (se && +se.t - +now > DAY && +se.t < lim + 20 * DAY) later.push({ t: se.t, kind: 'sun', title: se.name, detail: null });
      for (const e of Astro.upcomingEvents(now, 30)) if (+e.t - +now > DAY && +e.t < lim + 20 * DAY) later.push({ t: e.t, kind: 'sky', title: e.title, detail: e.detail });
      S.weekEvents = later.sort((a, b) => +a.t - +b.t);
      S.weekAt = Date.now();
    }
    S.tlAt = Date.now();
  }
  function B_moon() { const m = Bridge.state.snap && Bridge.state.snap.moon; return m ? `${m.phaseName} · ${Math.round(m.illum * 100)}%` : null; }
  function sunlitWhy(p) { const a = Astro.sunState(p.maxT, OPS.settings.lat, OPS.settings.lon).alt; return a > -6 ? 'DAYLIGHT SKY' : 'IN EARTH\'S SHADOW'; }

  /* ---------------- lifecycle ---------------- */
  function init() {}
  function show() { S.active = true; buildTimeline(); S.status = computeStatus(); S.cacheKey = ''; renderPanels(); }
  function hide() { S.active = false; }
  function setMode(m) { S.mode = m; }
  function resize() { S.cacheKey = ''; if (S.active) renderPanels(); }

  /* ---------------- drawing ---------------- */
  function fitCanvas(cv) {
    const dpr = Math.min(global.devicePixelRatio || 1, OPS.settings.power === 'low' ? 1 : 2);
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return { ctx: cv.getContext('2d'), w: r.width, h: r.height, dpr };
  }

  function layout(w, h) {
    const fs = Math.max(12, Math.min(h * .036, w * .016));
    const colW = Math.max(160, fs * 14);
    const availW = w - 2 * colW - fs * 3, availH = h - fs * 2;
    const s = Math.min(availW / 1080, availH / 620);
    const cx = w / 2 - 505 * s;
    const sideY = (h - 620 * s) / 2 + 80 * s;          // side view origin (y=0 line)
    const topY = sideY + 140 * s + 40 * s + 200 * s;    // top view centreline
    return { fs, colW, s, side: (x, y) => [cx + x * s, sideY + y * s], top: (x, y) => [cx + x * s, topY + y * s], cx, sideY, topY };
  }

  function drawStatic(w, h, dpr) {
    const c = S.cache || (S.cache = document.createElement('canvas'));
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const L = layout(w, h), st = S.status, col = id => COL[(st[id] || {}).level || 'off'];

    const view = (origin, fn) => { ctx.save(); ctx.translate(L.cx, origin); ctx.scale(L.s, L.s); fn(); ctx.restore(); };
    const lw = 1.3 / L.s;

    // shield bubbles
    for (const [org, rx, ry, cxv] of [[L.sideY, 525, 105, 495], [L.topY, 540, 196, 505]]) {
      view(org, () => {
        ctx.beginPath(); ctx.ellipse(cxv, org === L.sideY ? 28 : 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.setLineDash([6 / L.s, 7 / L.s]); ctx.strokeStyle = col('shields'); ctx.globalAlpha = .55; ctx.lineWidth = lw; ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = .035; ctx.fillStyle = col('shields'); ctx.fill(); ctx.globalAlpha = 1;
      });
    }

    // ---- side profile
    view(L.sideY, () => {
      ctx.lineWidth = lw; ctx.lineJoin = 'round';
      for (const p of [SIDE.pylon, SIDE.nac, SIDE.hull, SIDE.mast]) { ctx.fillStyle = 'rgba(20,16,32,.9)'; ctx.fill(p); ctx.strokeStyle = LINE; ctx.stroke(p); }
      // windows
      ctx.fillStyle = 'rgba(255,220,170,.55)';
      for (let x = 130; x <= 520; x += 13) { ctx.fillRect(x, -16 + (x - 130) * .02, 4, 2.2); if (x > 160 && x < 470) ctx.fillRect(x, 4, 4, 2.2); }
      for (let x = 660; x <= 880; x += 16) ctx.fillRect(x, 2, 5, 2.2);
      // sections
      sect(ctx, col('bridge'), () => { ctx.beginPath(); ctx.arc(350, -44, 9, Math.PI, 0); ctx.closePath(); });
      sect(ctx, col('sensors'), () => { ctx.beginPath(); ctx.ellipse(62, 8, 30, 8, -.08, 0, Math.PI * 2); });
      sect(ctx, col('navigation'), () => { ctx.beginPath(); ctx.ellipse(540, 44, 14, 9, 0, 0, Math.PI * 2); }, true);
      sect(ctx, col('engineering'), () => { ctx.beginPath(); ctx.rect(604, -10, 16, 40); });
      sect(ctx, col('comms'), () => { ctx.beginPath(); ctx.moveTo(806, -14); ctx.lineTo(838, -14); ctx.lineTo(858, -31); ctx.lineTo(835, -31); ctx.closePath(); });
      sect(ctx, col('cargo'), () => { ctx.beginPath(); ctx.rect(860, -4, 56, 16); });
      // nacelle collector + glow strip, tinted by engineering status
      sect(ctx, col('engineering'), () => { ctx.beginPath(); ctx.rect(612, 66, 26, 16); }, true);
      ctx.fillStyle = col('engineering'); ctx.globalAlpha = .45; ctx.fillRect(650, 72, 310, 3); ctx.globalAlpha = 1;
      ctx.font = `600 ${12}px ${FONT}`; ctx.fillStyle = 'rgba(255,192,138,.8)'; ctx.fillText('ARGO-7', 410, -6);
    });

    // ---- top view
    view(L.topY, () => {
      ctx.lineWidth = lw; ctx.lineJoin = 'round';
      for (const p of [TOP.pyU, TOP.pyL, TOP.nacU, TOP.nacL, TOP.hull]) { ctx.fillStyle = 'rgba(20,16,32,.9)'; ctx.fill(p); ctx.strokeStyle = LINE; ctx.stroke(p); }
      // inner contours & deck lines
      ctx.save(); ctx.translate(330, 0); ctx.scale(.8, .72); ctx.translate(-330, 0); ctx.strokeStyle = DIM; ctx.lineWidth = lw / .76; ctx.stroke(TOP.hull); ctx.restore();
      ctx.save(); ctx.translate(330, 0); ctx.scale(.58, .46); ctx.translate(-330, 0); ctx.strokeStyle = DIM; ctx.lineWidth = lw / .52; ctx.stroke(TOP.hull); ctx.restore();
      ctx.strokeStyle = DIM; ctx.lineWidth = lw; ctx.setLineDash([5 / L.s, 5 / L.s]); ctx.beginPath(); ctx.moveTo(60, 0); ctx.lineTo(930, 0); ctx.stroke(); ctx.setLineDash([]);
      for (let x = 640; x <= 890; x += 25) { ctx.beginPath(); ctx.moveTo(x, -26); ctx.lineTo(x, -18); ctx.moveTo(x, 18); ctx.lineTo(x, 26); ctx.stroke(); }
      // sections
      sect(ctx, col('environment'), () => { ctx.beginPath(); ctx.ellipse(300, 0, 150, 66, 0, 0, Math.PI * 2); }, false, .12);
      sect(ctx, col('bridge'), () => { ctx.beginPath(); ctx.arc(340, 0, 13, 0, Math.PI * 2); });
      sect(ctx, col('sensors'), () => { ctx.beginPath(); ctx.ellipse(62, 0, 30, 12, 0, 0, Math.PI * 2); });
      sect(ctx, col('engineering'), () => { ctx.beginPath(); ctx.arc(612, 0, 11, 0, Math.PI * 2); });
      sect(ctx, col('comms'), () => { ctx.beginPath(); ctx.rect(806, -7, 40, 14); });
      sect(ctx, col('cargo'), () => { ctx.beginPath(); ctx.rect(860, -18, 56, 36); });
      for (const y of [-150, 150]) sect(ctx, col('engineering'), () => { ctx.beginPath(); ctx.rect(608, y - 12, 30, 24); }, true);
      ctx.font = `600 ${15}px ${FONT}`; ctx.fillStyle = 'rgba(255,192,138,.8)'; ctx.textAlign = 'center'; ctx.fillText('ARGO-7', 230, 6);
    });

    // view captions
    ctx.font = `${L.fs * .8}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const [sx, sy] = L.side(20, -78); ctx.fillText('PROFILE · PORT', sx, sy);
    const [tx, ty] = L.top(20, -182); ctx.fillText('PLAN · DORSAL', tx, ty);

    // callouts
    for (const side of ['L', 'R']) {
      const list = SECTIONS.filter(x => x.side === side);
      const top = L.fs * 1.2, gap = (h - top * 2) / list.length;
      list.forEach((sec, i) => {
        const bx = side === 'L' ? L.fs : w - L.fs - L.colW, by = top + gap * i + gap / 2 - L.fs * 1.7, bh = L.fs * 3.4;
        const [ax, ay] = (sec.view === 'side' ? L.side : L.top)(...sec.anchor);
        const status = st[sec.id] || { level: 'off', value: '—' }, c = COL[status.level];
        // leader line
        const ex = side === 'L' ? bx + L.colW : bx, ey = by + bh / 2, kx = ex + (side === 'L' ? 1 : -1) * L.fs * 1.5;
        ctx.strokeStyle = c; ctx.globalAlpha = .7; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(kx, ey); ctx.lineTo(ax, ay); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(ax, ay, 3, 0, Math.PI * 2); ctx.fill();
        // label box
        ctx.fillStyle = 'rgba(255,255,255,.03)'; ctx.fillRect(bx, by, L.colW, bh);
        ctx.fillStyle = c; ctx.fillRect(side === 'L' ? bx : bx + L.colW - 5, by, 5, bh);
        const tx2 = side === 'L' ? bx + 12 : bx + L.colW - 12;
        ctx.textAlign = side === 'L' ? 'left' : 'right'; ctx.textBaseline = 'top';
        ctx.font = `600 ${L.fs * 1.05}px ${FONT}`; ctx.fillStyle = '#ffc08a'; ctx.fillText(sec.name, tx2, by + L.fs * .35);
        const lvl = { ok: 'NOMINAL', warn: 'CAUTION', crit: 'ALERT', off: 'OFFLINE', info: '' }[status.level];
        ctx.font = `600 ${L.fs * 1.05}px ${FONT}`;
        const nameW = ctx.measureText(sec.name).width;
        ctx.font = `${L.fs * .7}px ${FONT}`;
        const fits = lvl && nameW + ctx.measureText(lvl).width + 36 < L.colW;   // the colour bar shows status anyway
        if (fits) {   // status word on the opposite end of the title line
          ctx.font = `${L.fs * .7}px ${FONT}`; ctx.fillStyle = c; ctx.textAlign = side === 'L' ? 'right' : 'left';
          ctx.fillText(lvl, side === 'L' ? bx + L.colW - 10 : bx + 10, by + L.fs * .55);
          ctx.textAlign = side === 'L' ? 'left' : 'right';
        }
        ctx.font = `${L.fs * .9}px ${FONT}`; ctx.fillStyle = '#ffd3a3';
        ctx.fillText(fit(ctx, status.value, L.colW - 24), tx2, by + L.fs * 1.85);
      });
    }
  }
  function sect(ctx, color, path, ring, alpha) {
    path(); ctx.fillStyle = color; ctx.globalAlpha = alpha || (ring ? .55 : .35); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = color; ctx.stroke();
  }
  function fit(ctx, text, max) { text = String(text); if (ctx.measureText(text).width <= max) return text; while (text.length > 3 && ctx.measureText(text + '…').width > max) text = text.slice(0, -1); return text + '…'; }

  function frame(now) {
    if (!S.active) return;
    const dt = S.lastT ? Math.min(.1, (now - S.lastT) / 1000) : 0; S.lastT = now;
    if (now - S.panelAt > 2000) {
      S.panelAt = now;
      if (Date.now() - S.tlAt > 5 * MIN || ISSPass.computedAt !== S.issAt) { S.issAt = ISSPass.computedAt; buildTimeline(); }
      S.status = computeStatus();
      renderPanels();
    }
    const cv = $('ship'); if (!cv) return;
    const { ctx, w, h, dpr } = fitCanvas(cv);
    const sig = JSON.stringify(S.status) + w + 'x' + h + dpr;
    if (sig !== S.cacheKey) { drawStatic(w, h, dpr); S.cacheKey = sig; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(S.cache, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // diagnostic scan along the hull
    const period = S.mode === 'busy' ? 6 : 12;
    S.scan = (S.scan + dt / period) % 1;
    const L = layout(w, h);
    const x = L.cx + (-20 + S.scan * 1060) * L.s;
    const g = ctx.createLinearGradient(x - 60 * L.s, 0, x, 0);
    g.addColorStop(0, 'rgba(126,166,255,0)'); g.addColorStop(1, 'rgba(126,166,255,.22)');
    ctx.fillStyle = g; ctx.fillRect(x - 60 * L.s, L.sideY - 110 * L.s, 60 * L.s, (L.topY - L.sideY) + 310 * L.s);
    ctx.strokeStyle = 'rgba(160,190,255,.75)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, L.sideY - 110 * L.s); ctx.lineTo(x, L.topY + 200 * L.s); ctx.stroke();
    ctx.font = `${L.fs * .75}px ${FONT}`; ctx.fillStyle = 'rgba(160,190,255,.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('DIAGNOSTIC SWEEP · FRAME ' + String(Math.floor(S.scan * 60) + 1).padStart(2, '0'), x, L.sideY - 112 * L.s);
  }

  /* ---------------- side panels ---------------- */
  function renderPanels() {
    renderTimeline(); renderDiag(); renderAdvisories();
    const worst = Object.values(S.status).map(s => s.level);
    const lvl = OPS.state().alertLevel;
    const cond = lvl === 'red' ? ['RED ALERT', 'bad'] : lvl === 'yellow' ? ['YELLOW ALERT', 'warn'] : worst.includes('crit') ? ['CONDITION RED', 'bad'] : worst.includes('warn') ? ['CAUTION', 'warn'] : ['ALL SYSTEMS NOMINAL', 'live'];
    const c = $('ship-chip'); if (c) { c.textContent = cond[0]; c.className = 'pc ' + cond[1]; }
  }

  const KIND = { sun: '#ffcf4a', twi: '#9c89f2', moon: '#e6dcff', planet: '#ffc08a', iss: '#6fe08f', 'iss-dim': '#5b556e', sky: '#63d2ff' };
  function renderTimeline() {
    const ol = $('timeline'); if (!ol) return;
    const now = OPS.now();   // the display clock (follows ?t= previews), not the computer's
    const item = (e, later) => `<li style="--kc:${KIND[e.kind] || '#9fb3ff'}"><span class="tt">${later ? Fmt.dateShort(e.t) : Fmt.time(e.t)}</span>` +
      `<span class="tl">${e.title}${e.detail ? `<small>${e.detail}</small>` : ''}</span><span class="tc">${countdown(e.t - +now)}</span></li>`;
    const soon = S.timeline.filter(e => e.t > now);
    const html = soon.map(e => item(e)).join('') +
      (S.weekEvents.length ? `<li class="sep">COMING UP</li>` + S.weekEvents.map(e => item(e, true)).join('') : '');
    if (ol.dataset.h !== html) { ol.innerHTML = html; ol.dataset.h = html; while (ol.children.length > 2 && ol.scrollHeight > ol.clientHeight + 1) ol.lastChild.remove(); }
    const vis = (ISSPass.passes || []).filter(p => p.visible && p.visEnd > now && +p.visStart - +now < DAY).length;
    const c = $('tl-chip'); if (c) { c.textContent = `${soon.length} EVENTS · ${vis} ISS`; c.className = 'pc cool'; }
    drawStrip();
  }
  const countdown = ms => { const m = Math.round(ms / MIN); return m < 60 ? `T−${m}M` : m < 2880 ? `T−${Math.floor(m / 60)}H${String(m % 60).padStart(2, '0')}` : `T−${Math.round(m / 1440)}D`; };

  function drawStrip() {
    const cv = $('tl-strip'); if (!cv) return;
    const { ctx, w, h, dpr } = fitCanvas(cv);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const t0 = +OPS.now(), X = t => (t - t0) / DAY * w;
    const { lat, lon } = OPS.settings;
    for (let i = 0; i < 96; i++) {
      const t = new Date(t0 + i * DAY / 96), a = Astro.sunState(t, lat, lon).alt;
      const day = Math.max(0, Math.min(1, (a + 12) / 18));
      ctx.fillStyle = `rgb(${Math.round(18 + 60 * day)},${Math.round(16 + 70 * day)},${Math.round(40 + 80 * day)})`;
      ctx.fillRect(X(t.getTime()), 0, w / 96 + 1, h * .62);
    }
    for (const e of S.timeline) { ctx.fillStyle = KIND[e.kind] || '#9fb3ff'; ctx.fillRect(X(e.t.getTime()) - 1, 0, 2, h * .62); }
    for (const p of ISSPass.passes || []) if (p.visible) { ctx.fillStyle = '#6fe08f'; ctx.fillRect(X(p.visStart.getTime()), h * .62 - 4, Math.max(3, X(p.visEnd.getTime()) - X(p.visStart.getTime())), 4); }
    ctx.font = `${Math.max(9, h * .3)}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.7)'; ctx.textBaseline = 'bottom';
    for (let k = 0; k <= 4; k++) { ctx.textAlign = k === 0 ? 'left' : k === 4 ? 'right' : 'center'; ctx.fillText(k === 0 ? 'NOW' : '+' + k * 6 + 'H', k * w / 4, h); }
  }

  // eslint-disable-next-line complexity -- older function (CC 37), split it when it is next changed
  function renderDiag() {
    const ol = $('diag'); if (!ol) return;
    const st = OPS.state(), set = OPS.settings, fs = st.feedStatus;
    const lvl = s => s === 'ok' ? 'ok' : s === 'err' ? 'crit' : s === 'off' ? 'off' : s === 'stale' ? 'warn' : 'warn';
    const feeds = set.feeds;
    const rows = [
      ['ASTROMETRICS · EPHEMERIS', 'ok', 'LOCAL · OFFLINE CAPABLE'],
      ['NOAA SPACE WEATHER', feeds ? lvl(fs.swpc) : 'off', feeds ? (st.feedAt.swpc ? 'UPDATED ' + agoText(st.feedAt.swpc) : 'NO DATA') : 'DISABLED'],
      ['NOAA FLARE MONITOR', feeds ? (st.flareAt ? 'ok' : 'warn') : 'off', feeds ? (st.flareAt ? 'CHECKED ' + agoText(st.flareAt) : 'NO DATA') : 'DISABLED'],
      ['ISS LIVE TRACKING', feeds ? lvl(fs.iss) : 'off', feeds ? (st.feedAt.iss ? 'UPDATED ' + agoText(st.feedAt.iss) : 'NO DATA') : 'DISABLED'],
      ['ISS ORBIT ELEMENTS', ISSPass.tle ? (Date.now() - +ISSPass.epoch > 4 * DAY ? 'warn' : 'ok') : feeds ? 'crit' : 'off', ISSPass.tle ? `${ISSPass.source} · EPOCH ${agoText(ISSPass.epoch)}` : 'NO ELEMENTS'],
      ['NASA DEEP SPACE NETWORK', !feeds ? 'off' : DSN.status === 'ok' ? 'ok' : DSN.status === 'err' ? 'warn' : 'info', !feeds ? 'DISABLED' : DSN.at ? `${DSN.route === 'helper' ? 'VIA HELPER' : 'DIRECT'} · ${agoText(DSN.at)}` : DSN.status === 'err' ? 'UNREACHABLE · SEE COMMS' : 'POLLED ON SCREEN 06'],
      ['LOCAL WEATHER', feeds ? lvl(fs.met) : 'off', feeds ? (st.feedAt.met ? 'UPDATED ' + agoText(st.feedAt.met) : 'NO DATA') : 'DISABLED'],
      ['LOCAL HELPER', { ok: 'ok', err: 'crit', nopsutil: 'warn', wait: 'warn' }[Telemetry.status] || 'off', { ok: 'LINKED · SAME ORIGIN', err: 'NOT RESPONDING', nopsutil: 'RUNNING · PSUTIL MISSING', file: 'NOT USED · FILE MODE', off: 'DISABLED', wait: 'LINKING' }[Telemetry.status] || '—'],
      ['DISPLAY', 'info', `V${OPS.version} · UP ${ago(st.bootAt) === 'NOW' ? '< 1 MIN' : ago(st.bootAt)} · ${set.mode.toUpperCase()} · ${set.power === 'low' ? 'LOW POWER' : 'NORMAL POWER'}${set.wake ? (st.wakeState === 'on' ? ' · AWAKE' : ' · WAKE ' + String(st.wakeState).toUpperCase()) : ''}`],
    ];
    const html = rows.map(([n, l, d]) => `<li><i style="background:${COL[l]}"></i><span>${Fmt.esc(n)}</span><small>${Fmt.esc(d)}</small></li>`).join('');
    if (ol.dataset.h !== html) { ol.innerHTML = html; ol.dataset.h = html; }
    const bad = rows.filter(r => r[1] === 'crit').length;
    const c = $('diag-chip'); if (c) { c.textContent = bad ? bad + ' FAULT' + (bad > 1 ? 'S' : '') : 'NOMINAL'; c.className = 'pc ' + (bad ? 'warn' : 'live'); }
  }

  /** Advisories panel: alerts, conditions and sky events, most important first. */
  function renderAdvisories() {
    const ol = $('advisories'); if (!ol) return;
    const st = OPS.state();
    const list = [...alertAdvisories(st), ...conditionAdvisories(st), ...skyAdvisories(OPS.now())];
    const html = list.length ? list.map(([l, t]) => `<li style="--ac:${COL[l]}">${Fmt.esc(t)}</li>`).join('')
      : '<li class="green"><b>CONDITION GREEN</b><small>NO ACTIVE ADVISORIES</small></li>';
    if (ol.dataset.h !== html) { ol.innerHTML = html; ol.dataset.h = html; }
    const live = list.filter(x => x[0] !== 'off').length;
    const c = $('adv-chip'); if (c) { c.textContent = live ? live + ' ACTIVE' : list.length ? 'RESOLVED' : 'NONE'; c.className = 'pc ' + (list.some(x => x[0] === 'crit') ? 'bad' : list.some(x => x[0] === 'warn') ? 'warn' : 'live'); }
  }
  /** Operator and simulated alerts. A real condition's alert is listed with the condition instead. */
  function alertAdvisories(st) {
    if (st.manualAlert !== 'green') return [[st.manualAlert === 'red' ? 'crit' : 'warn', `${st.manualAlert.toUpperCase()} ALERT · SET BY OPERATOR · PRESS G TO STAND DOWN`]];
    if (st.simulatedAlert !== 'green') return [['warn', `${st.simulatedAlert.toUpperCase()} ALERT · SIMULATED ANOMALY`]];
    return [];
  }
  /** Real conditions from the helper (active, cautions, recently resolved) and space weather. */
  function conditionAdvisories(st) {
    const list = [];
    if (st.solarAdvisory && Date.now() < st.solarAdvisory.until) list.push(['warn', st.solarAdvisory.text]);
    for (const m of st.realAdvisories) list.push(['crit', 'REAL CONDITION · ' + m]);
    for (const c of st.realCautions || []) if (!activeOf(st, COVERED_BY[c.id] || []).length) list.push(['warn', c.msg]);
    for (const h of st.realHistory || []) if (h.cleared && Date.now() - h.cleared < RECENT) list.push(['off', `RESOLVED ${agoText(h.cleared)} · ${h.msg}`]);
    if (Number.isFinite(st.lastKp) && st.lastKp >= 5) list.push(['warn', `GEOMAGNETIC STORM · KP ${st.lastKp.toFixed(1)} · AURORA POSSIBLE AT HIGH LATITUDES`]);
    return list;
  }
  /** The next visible ISS pass within 3 hours. */
  function skyAdvisories(now) {
    const pass = (ISSPass.passes || []).find(p => p.visible && p.visEnd > now && +p.visStart - +now < 3 * HOUR);
    return pass ? [['info', `ISS VISIBLE ${pass.visStart <= now ? 'NOW' : 'IN ' + Math.round((+pass.visStart - +now) / MIN) + ' MIN'} · LOOK ${Fmt.compass(pass.aosAz)} · MAX ${Math.round(pass.maxEl)}°`]] : [];
  }

  function refresh() { if (!S.active) return; S.status = computeStatus(); renderPanels(); }
  global.Schematic = { init, show, hide, frame, setMode, resize, refresh, title: 'SCHEMATIC', code: 'SCH 05', state: S, buildTimeline };
})(window);
