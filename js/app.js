/* Stellar Ops — application shell. */
// eslint-disable-next-line complexity -- older function (CC 24), split it when it is next changed
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);

  /* ---------------- settings ---------------- */
  /** @type {Settings} */
  const DEFAULTS = { name: 'GREENWICH', lat: 51.4779, lon: -0.0015, clock: '24', units: 'metric', mode: 'calm', dim: 'auto', feeds: true, located: false, rotate: 5, helper: true, power: 'normal', wake: false };
  const store = {
    get() { try { return JSON.parse(localStorage.getItem('stellar-ops') || '{}'); } catch { return {}; } },
    set(v) { try { localStorage.setItem('stellar-ops', JSON.stringify(v)); } catch { /* storage unavailable */ } },
  };
  const settings = StoredSettings.clean(store.get(), DEFAULTS);
  const q = new URLSearchParams(location.search);
  if (q.has('lat') && q.has('lon')) { settings.lat = +q.get('lat'); settings.lon = +q.get('lon'); settings.located = true; settings.name = 'CUSTOM'; }
  if (q.has('name')) settings.name = q.get('name').toUpperCase().slice(0, 24);
  if (q.has('mode')) settings.mode = q.get('mode') === 'busy' ? 'busy' : 'calm';
  if (q.has('clock')) settings.clock = q.get('clock') === '12' ? '12' : '24';
  if (q.has('units')) settings.units = q.get('units').startsWith('imp') || q.get('units') === 'f' ? 'imperial' : 'metric';
  if (q.has('feeds')) settings.feeds = q.get('feeds') !== '0';
  if (q.has('dim') && StoredSettings.CHOICES.dim.includes(q.get('dim') || '')) settings.dim = /** @type {Settings['dim']} */ (q.get('dim'));
  if (q.has('wake')) settings.wake = q.get('wake') !== '0';
  if (q.has('power')) settings.power = q.get('power') === 'low' ? 'low' : 'normal';
  if (q.has('helper')) settings.helper = q.get('helper') !== '0';
  if (q.has('rotate')) settings.rotate = Math.max(0, +q.get('rotate') || 0);
  const startScreen = q.get('screen');
  const fixedNow = q.has('t') ? new Date(q.get('t')) : null;   // ?t=2026-12-14T22:00:00Z for previewing a moment
  const t0Real = Date.now();
  const now = () => fixedNow ? new Date(fixedNow.getTime() + (Date.now() - t0Real)) : new Date();

  /* ---------------- log ---------------- */
  const CAT_COLORS = { SYSTEM: 'var(--orange)', SENSORS: 'var(--lilac)', ASTRO: 'var(--peach)', COMMS: 'var(--blue)',
    NOAA: 'var(--sky)', ISS: 'var(--gold)', ALERT: 'var(--red)', CHRONO: 'var(--tan)', ENV: 'var(--sky)', OPS: 'var(--violet)', NAV: 'var(--blue)' };
  let logCount = 0;
  function log(cat, msg, fiction) {
    Bridge.addLog({ t: now(), cat, msg, fiction, color: CAT_COLORS[cat] });
    $('log-chip').textContent = String(++logCount).padStart(4, '0');
  }

  let toastTimer = null;
  function toast(msg, ms = 2600) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  const VERSION = '2.1.2';
  const bootAt = Date.now();
  // System setting "reduce motion" (live: follows changes without a reload). CSS handles its own
  // animations; canvas screens ask OPS.reducedMotion() before drawing fast or pulsing effects.
  const motionQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
  // Shared status for the systems overview (screen 05). Values are read lazily.
  global.OPS = { settings, log, toast, now, rotateRemaining: () => rotateRemaining(),
    version: VERSION, reducedMotion: () => !!(motionQuery && motionQuery.matches),
    state: () => ({ alertLevel: alertLevel(), simulatedAlert: simulatedLevel(), manualAlert, wakeState, feedStatus, feedAt, lastKp, solarAdvisory, realAdvisories, realActive, realCautions, realHistory, latestFlare, flareAt, bootAt }) };

  /* ---------------- mode ---------------- */
  function applyMode() {
    document.body.classList.toggle('mode-busy', settings.mode === 'busy');
    document.body.classList.toggle('mode-calm', settings.mode !== 'busy');
    document.body.classList.toggle('low-power', settings.power === 'low');
    $('mode-label').textContent = settings.mode === 'busy' ? 'BUSY' : 'CALM';
    Bridge.setMode(settings.mode); Cartography.setMode(settings.mode); Engineering.setMode(settings.mode); Sensors.setMode(settings.mode); Schematic.setMode(settings.mode); Comms.setMode(settings.mode);
    scheduleChatter();
  }
  /* ---------------- keep screen awake (Screen Wake Lock API) ---------------- */
  // The OS would otherwise blank or sleep the display after its idle timeout. The browser releases
  // the lock whenever the tab is hidden, so it is requested again when the tab becomes visible.
  let wakeLock = null, wakeState = 'off';   // off | on | unsupported | denied
  async function applyWake() {
    if (!settings.wake) {
      if (wakeLock) { try { await wakeLock.release(); } catch { /* already released */ } }
      wakeLock = null; wakeState = 'off'; statusLine(); return;
    }
    if (!('wakeLock' in navigator)) { wakeState = 'unsupported'; statusLine(); return; }
    if (wakeLock || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeState = 'on';
      wakeLock.addEventListener('release', () => { wakeLock = null; if (settings.wake) wakeState = 'paused'; statusLine(); });
    } catch { wakeState = 'denied'; }
    statusLine();
  }
  function toggleWake() {
    settings.wake = !settings.wake; store.set(settings);
    applyWake().then(() => {
      const msg = !settings.wake ? 'KEEP SCREEN AWAKE · OFF' : wakeState === 'on' ? 'KEEP SCREEN AWAKE · ON' : wakeState === 'unsupported' ? 'SCREEN WAKE LOCK NOT SUPPORTED BY THIS BROWSER' : 'SCREEN WAKE LOCK REFUSED BY THE BROWSER';
      toast(msg); log('OPS', msg);
    });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') applyWake(); });
  // some browsers only grant the lock after user interaction: retry on the next input if refused
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { if (settings.wake && !wakeLock && wakeState !== 'unsupported') applyWake(); }, true);

  function togglePower() {
    settings.power = settings.power === 'low' ? 'normal' : 'low';
    store.set(settings); applyMode(); statusLine();
    Bridge.resize();
    toast(settings.power === 'low' ? 'LOW POWER MODE · ENGAGED' : 'LOW POWER MODE · OFF');
    log('OPS', settings.power === 'low' ? 'LOW POWER MODE ENGAGED · REDUCED FRAME RATE' : 'NORMAL POWER RESTORED');
  }
  function toggleMode() {
    settings.mode = settings.mode === 'busy' ? 'calm' : 'busy';
    store.set(settings); applyMode();
    toast('ACTIVITY LEVEL · ' + settings.mode.toUpperCase());
    log('OPS', 'DISPLAY ACTIVITY LEVEL SET TO ' + settings.mode.toUpperCase());
  }

  /* ---------------- astronomy loop ---------------- */
  let prevAlt = {}, prevSunState = null, lastEventsAt = 0, lastHour = null;
  function astroUpdate() {
    const t = now();
    const snap = Astro.snapshot(t, settings.lat, settings.lon);
    Bridge.updateAstro(snap);
    // horizon crossings
    /** @type {[string, number, number][]} */
    const bodies = [['SOL', snap.sun.altApp, snap.sun.az], ['LUNA', snap.moon.altApp, snap.moon.az], ...snap.planets.map(p => /** @type {[string, number, number]} */ ([p.name, p.altApp, p.az]))];
    for (const [name, alt, az] of bodies) {
      const was = prevAlt[name];
      if (was !== undefined && (was < 0) !== (alt < 0)) {
        log('SENSORS', `${name} ${alt >= 0 ? 'RISING' : 'SETTING'} · BEARING ${Fmt.az(az)}`);
        lastEventsAt = 0;
      }
      prevAlt[name] = alt;
    }
    const sst = sunPhase(snap.sun.alt);
    if (prevSunState && sst !== prevSunState) log('ASTRO', 'SOLAR STATE TRANSITION · ' + sst);
    prevSunState = sst;
    // night dimming
    const dimOn = settings.dim === 'on' || (settings.dim === 'auto' && snap.sun.alt < -6);
    dimWanted = dimOn; updateDim();
    if (Date.now() - lastEventsAt > 5 * 60e3) { lastEventsAt = Date.now(); eventsUpdate(t); }
    statusLine();
  }
  let dimWanted = false;
  function updateDim() { $('dim').style.opacity = dimWanted && alertLevel() !== 'red' ? '0.38' : '0'; }   // a red alert is never dimmed
  function sunPhase(a) { return a > -0.833 ? 'DAYLIGHT' : a > -6 ? 'CIVIL TWILIGHT' : a > -12 ? 'NAUTICAL TWILIGHT' : a > -18 ? 'ASTRONOMICAL TWILIGHT' : 'NIGHT'; }

  function eventsUpdate(t) {
    const { lat, lon } = settings;
    const rs = Astro.riseSetEvents(t, lat, lon, 48);
    // today's day length from local midnight
    const mid = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    // day length: most recent sunrise (within 24h back) paired with the sunset that follows it
    const back = Astro.riseSetEvents(new Date(t.getTime() - 24 * 3600e3), lat, lon, 24);
    const rise = back.sunrise || rs.sunrise;
    const after = rise ? Astro.riseSetEvents(rise, lat, lon, 24).sunset : null;
    const dayLength = rise && after ? +after - +rise : null;
    const ev = {
      rs, dayLength,
      full: Astro.nextLunarPhase(t, 180), newm: Astro.nextLunarPhase(t, 0),
      season: Astro.nextSeasonMarker(t),
      profile: Astro.altitudeProfile(mid, lat, lon, 144),
    };
    Bridge.updateEvents(ev, t);
  }

  /* ---------------- feeds ---------------- */
  /** @type {OpsState['feedStatus']} */
  const feedStatus = { swpc: 'wait', iss: 'wait', met: 'wait' };
  /** @type {Record<string, number>} */
  const feedAt = {};
  let latestFlare = null, flareAt = 0;
  let lastKp = null, issWasUp = null;
  async function pollSpace() {
    if (!settings.feeds) { feedStatus.swpc = 'off'; Bridge.updateSpace(null, 'off'); return; }
    try {
      const sw = await Feeds.spaceWeather();
      const first = feedStatus.swpc !== 'ok';
      feedStatus.swpc = 'ok'; feedAt.swpc = Date.now(); Bridge.updateSpace(sw, 'ok');
      if (first) log('NOAA', `SPACE WEATHER LINK ESTABLISHED · KP ${isFinite(sw.kp) ? sw.kp.toFixed(2) : '—'}`);
      if (isFinite(sw.kp) && lastKp !== null && Math.floor(sw.kp) !== Math.floor(lastKp)) log('NOAA', `GEOMAGNETIC K-INDEX NOW ${sw.kp.toFixed(2)}`);
      if (isFinite(sw.kp) && sw.kp >= 5 && (lastKp === null || lastKp < 5)) log('ALERT', `GEOMAGNETIC STORM IN PROGRESS · KP ${sw.kp.toFixed(1)}`);
      lastKp = sw.kp;
    } catch {
      if (feedStatus.swpc !== 'err') log('COMMS', 'SPACE WEATHER RELAY NOT RESPONDING · RETRYING');
      feedStatus.swpc = 'err'; Bridge.updateSpace(null, 'err');
    }
    statusLine();
  }
  async function pollISS() {
    if (!settings.feeds) { feedStatus.iss = 'off'; Bridge.updateISS(null, null, 'off'); return; }
    try {
      const iss = await Feeds.iss();
      const look = Astro.lookAngles(settings.lat, settings.lon, 0, iss.lat, iss.lon, iss.altKm);
      if (feedStatus.iss !== 'ok') log('ISS', `ORBITAL TRACK ACQUIRED · SUB-POINT ${Fmt.latlon(iss.lat, iss.lon)}`);
      feedStatus.iss = 'ok'; feedAt.iss = Date.now();
      const up = look.alt > 0;
      if (issWasUp !== null && up !== issWasUp) log('ISS', up ? `ISS ABOVE HORIZON · AZ ${Fmt.az(look.az)} · RANGE ${Fmt.num(look.range)} KM` : 'ISS LOSS OF SIGNAL · BELOW HORIZON');
      issWasUp = up;
      Bridge.updateISS(iss, look, 'ok');
    } catch {
      if (feedStatus.iss !== 'err') log('COMMS', 'ISS TRACKING RELAY NOT RESPONDING');
      feedStatus.iss = 'err'; Bridge.updateISS(null, null, 'err');
    }
    statusLine();
  }
  async function pollWeather() {
    if (!settings.feeds) { feedStatus.met = 'off'; Bridge.updateWeather(null, 'off'); return; }
    try {
      const wx = await Feeds.weather(settings.lat, settings.lon);
      if (feedStatus.met !== 'ok') log('ENV', `ATMOSPHERIC TELEMETRY ONLINE · ${Feeds.WMO[wx.code] || 'CONDITIONS'} · CLOUD ${Math.round(wx.cloud)}%`);
      feedStatus.met = 'ok'; feedAt.met = Date.now(); Bridge.updateWeather(wx, 'ok');
    } catch {
      if (feedStatus.met !== 'err') log('COMMS', 'ATMOSPHERIC TELEMETRY UNAVAILABLE');
      feedStatus.met = 'err'; Bridge.updateWeather(null, 'err');
    }
    statusLine();
  }
  const timers = [];
  function startFeeds() {
    timers.forEach(clearInterval); timers.length = 0;
    pollSpace(); pollISS(); pollWeather();
    timers.push(setInterval(pollSpace, 10 * 60e3), setInterval(pollISS, 20e3), setInterval(pollWeather, 15 * 60e3));
  }

  let shownHelperStatus;   // helper status the status line last showed
  function statusLine() {
    const dot = s => `<span class="dot ${s === 'ok' ? 'ok' : s === 'err' ? 'err' : s === 'off' ? 'off' : ''}"></span>`;
    let adv = manualAlert !== 'green' ? `<span class="s-sep">◆</span><span class="adv ${manualAlert}">${manualAlert.toUpperCase()} ALERT · OPERATOR</span>` : '';
    adv += lastKp >= 5 ? `<span class="s-sep">◆</span><span class="adv">GEOMAGNETIC STORM ADVISORY · KP ${lastKp.toFixed(1)}</span>` : '';
    if (solarAdvisory && Date.now() < solarAdvisory.until) adv += `<span class="s-sep">◆</span><span class="adv">${Fmt.esc(solarAdvisory.text)}</span>`;
    for (const m of realAdvisories) adv += `<span class="s-sep">◆</span><span class="adv">${Fmt.esc(m)}</span>`;
    $('statusline').innerHTML =
      `OBSERVER ${Fmt.esc(settings.name)} · ${Fmt.latlon(settings.lat, settings.lon)}<span class="s-sep">◆</span>` +
      `SWPC${dot(feedStatus.swpc)} ISS${dot(feedStatus.iss)} MET${dot(feedStatus.met)} HLP${dot(Telemetry.describe()[3])}<span class="s-sep">◆</span>` +
      `ACTIVITY ${Fmt.esc(settings.mode.toUpperCase())}${settings.power === 'low' ? ' · LOW POWER' : ''}${settings.wake ? ` · ${{ on: 'SCREEN AWAKE', unsupported: 'WAKE LOCK UNSUPPORTED', denied: 'WAKE LOCK REFUSED', paused: 'WAKE LOCK PAUSED' }[wakeState] || 'SCREEN AWAKE'}` : ''}${adv}`;
    $('hdr-loc').textContent = settings.name + ' ' + Fmt.latlon(settings.lat, settings.lon);
  }

  /* ---------------- ambient chatter (clearly fictional flavour) ---------------- */
  const SYS = ['ENVIRONMENTAL', 'NAVIGATION', 'SENSOR PALLET 2', 'COMMS ARRAY', 'AUX POWER', 'COOLANT LOOP B', 'HYDROPONICS', 'INERTIAL DAMPERS', 'DEFLECTOR GRID', 'COMPUTER CORE 3', 'LIFE SUPPORT', 'DOCKING CLAMPS'];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const CHATTER = [
    () => ['OPS', `DIAGNOSTIC LEVEL ${ri(3, 5)} · ${pick(SYS)} · PASSED`],
    () => ['SENSORS', `SENSOR PALLET ${ri(1, 4)} RECALIBRATED · DRIFT 0.00${ri(1, 9)}%`],
    () => ['COMMS', `LONG-RANGE RELAY ${ri(2, 19)} HANDSHAKE ACK · LATENCY ${ri(12, 90)} MS`],
    () => ['OPS', `DECK ${ri(1, 14)} ENVIRONMENTAL CYCLE COMPLETE`],
    () => ['OPS', `AUX POWER COUPLING ${ri(1, 8)} SYNCHRONIZED`],
    () => ['SYSTEM', `MEMORY CORE DEFRAG ${ri(2, 99)}% · NO ERRORS`],
    () => ['OPS', `HYDROPONICS BAY HUMIDITY ${ri(58, 71)}%`],
    () => ['SENSORS', `PASSIVE SCAN SECTOR ${ri(100, 499)}-${ri(10, 99)} · NO CONTACTS`],
    () => ['OPS', `COOLANT LOOP ${pick(['A', 'B', 'C'])} PRESSURE NOMINAL · ${ri(98, 104)} KPA`],
    () => ['COMMS', `SUBSPACE BEACON ${ri(1, 9)}${pick(['A', 'B', 'C'])} CARRIER LOCKED`],
    () => ['SYSTEM', `STRUCTURAL FIELD STABLE · ${ri(97, 100)}.${ri(0, 9)}%`],
  ];
  let chatterTimer = null;
  function scheduleChatter() {
    clearTimeout(chatterTimer);
    const delay = settings.mode === 'busy' ? ri(5, 14) * 1000 : ri(60, 150) * 1000;
    chatterTimer = setTimeout(() => {
      const [cat, msg] = pick(CHATTER)(); log(cat, msg, true);
      if (settings.mode === 'busy') blinkPill();
      scheduleChatter();
    }, delay);
  }
  function blinkPill() {
    const pills = [...document.querySelectorAll('.side .pill')];
    const p = pick(pills); p.classList.remove('blink'); void p.offsetWidth; p.classList.add('blink');
  }

  /* ---------------- alert condition (busy mode only, fictional) ---------------- */
  const ALERT_REASONS = [
    () => `SENSOR ANOMALY · BEARING ${ri(0, 359)} MARK ${ri(0, 90)}`,
    () => `UNIDENTIFIED SIGNAL · ${ri(1, 9)}.${ri(10, 99)} GHZ BAND`,
    () => `GRAVIMETRIC FLUCTUATION · SECTOR ${ri(100, 499)}`,
    () => `POWER FLUCTUATION · EPS JUNCTION ${ri(1, 40)}`,
  ];
  let alertTimer = null, alertActive = false;
  function scheduleAlert() {
    clearTimeout(alertTimer);
    alertTimer = setTimeout(() => { if (settings.mode === 'busy') triggerAlert(); scheduleAlert(); }, ri(12, 30) * 60e3);
  }
  /* Alert condition. Sources: a manual alert set by the operator (stays until cancelled), real
     conditions from the local helper, and the simulated busy-mode alerts. The highest level wins. */
  const LEVEL = { green: 0, yellow: 1, red: 2 };
  /** @type {'green' | Level} */
  let manualAlert = 'green';
  let shownLevel = 'green';
  const timedAlerts = [];   // { level, until, real }
  /** @returns {'green' | Level} */
  function alertLevel() {
    const now = Date.now();
    for (let i = timedAlerts.length - 1; i >= 0; i--) if (timedAlerts[i].until <= now) timedAlerts.splice(i, 1);
    let lvl = manualAlert;
    for (const a of timedAlerts) if (LEVEL[a.level] > LEVEL[lvl]) lvl = a.level;
    return lvl;
  }
  /** Level of the simulated busy-mode alerts alone (real conditions are listed separately).
   *  @returns {'green' | Level} */
  function simulatedLevel() {
    /** @type {'green' | Level} */
    let lvl = 'green';
    for (const a of timedAlerts) if (!a.real && a.until > Date.now() && LEVEL[a.level] > LEVEL[lvl]) lvl = a.level;
    return lvl;
  }
  function applyAlert() {
    const lvl = alertLevel();
    document.body.classList.toggle('alert', lvl === 'yellow');
    document.body.classList.toggle('alert-red', lvl === 'red');
    $('title').textContent = lvl === 'red' ? 'RED ALERT' : lvl === 'yellow' ? 'YELLOW ALERT' : SCREENS[current].title;
    const btn = $('btn-alert');
    if (btn) { btn.dataset.level = manualAlert; $('alert-label').textContent = manualAlert === 'green' ? 'ALERT' : manualAlert.toUpperCase(); }
    if (lvl !== shownLevel) { shownLevel = lvl; statusLine(); updateDim(); Schematic.refresh(); }
  }
  function raiseAlert(ms, level, real = false) {
    timedAlerts.push({ level: level || 'yellow', until: Date.now() + ms, real });
    applyAlert(); setTimeout(applyAlert, ms + 30);
  }
  function setManualAlert(level) {
    if (level === manualAlert) return;
    const prev = manualAlert; manualAlert = level;
    if (level === 'green') { log('ALERT', `CONDITION GREEN · ${prev.toUpperCase()} ALERT CANCELLED BY OPERATOR`); toast('CONDITION GREEN · ALERT CANCELLED'); }
    else { log('ALERT', `${level.toUpperCase()} ALERT · SET BY OPERATOR`); toast(`${level.toUpperCase()} ALERT · ALL HANDS`); }
    applyAlert();
  }
  const toggleManual = level => setManualAlert(manualAlert === level ? 'green' : level);
  const cycleAlert = () => setManualAlert({ green: 'yellow', yellow: 'red', red: 'green' }[manualAlert]);
  function triggerAlert() {
    if (alertActive) return;
    alertActive = true;
    const reason = pick(ALERT_REASONS)();
    raiseAlert(22000);
    log('ALERT', 'YELLOW ALERT · ' + reason);
    setTimeout(() => log('SENSORS', 'FOCUSING SENSOR SWEEP · ANALYSIS IN PROGRESS', true), 6000);
    setTimeout(() => {
      log('OPS', 'ANOMALY RESOLVED · ' + pick(['SENSOR ECHO', 'COSMIC RAY EVENT', 'CALIBRATION ARTIFACT', 'MICROMETEOROID']) + ' · CONDITION GREEN');
      alertActive = false;
    }, 22000);
  }

  /* ---------------- solar flare warnings (NOAA GOES) ---------------- */
  // M- and X-class flares get a warning message and a status-bar advisory (not the yellow alert).
  let solarAdvisory = null;
  const warnedFlares = new Set();
  function rScale(cls) {
    const c = cls[0], v = parseFloat(cls.slice(1)) || 0;
    return c === 'X' ? (v >= 20 ? 5 : v >= 10 ? 4 : 3) : c === 'M' ? (v >= 5 ? 2 : 1) : 0;
  }
  async function pollFlares() {
    if (!settings.feeds) return;
    try {
      const f = await Feeds.flaresLatest();
      latestFlare = f; flareAt = Date.now();
      if (!f || !/^[MX]/.test(f.cls)) return;
      const peak = f.max || f.begin, key = (f.begin ? f.begin.getTime() : 0) + f.cls[0];
      if (!peak || Date.now() - +peak > 3 * 3600e3 || warnedFlares.has(key)) return;
      warnedFlares.add(key);
      const r = rScale(f.cls), ongoing = !f.end;
      const text = `SOLAR FLARE WARNING · ${f.cls} · ${ongoing ? 'IN PROGRESS' : 'PEAK ' + Fmt.pad2(peak.getUTCHours()) + ':' + Fmt.pad2(peak.getUTCMinutes()) + ' UTC'} · R${r} RADIO BLACKOUT`;
      solarAdvisory = { text, until: peak.getTime() + 3 * 3600e3 };
      toast(`SOLAR FLARE WARNING · ${f.cls} · R${r} RADIO BLACKOUT`, 9000);
      log('NOAA', `${text} · HF RADIO DEGRADED ON EARTH'S DAYLIT SIDE`);
      statusLine();
      setTimeout(statusLine, solarAdvisory.until - Date.now() + 1000);
    } catch { /* feed unavailable; try again later */ }
  }

  /* ---------------- ISS pass predictions + heads-up 10 minutes before visible passes ---------------- */
  const announcedPasses = new Set();
  let issRefreshAt = 0;
  async function issPasses(force) {
    if (force || Date.now() - issRefreshAt > 30 * 60e3 || (ISSPass.tle && (ISSPass.lat !== settings.lat || ISSPass.lon !== settings.lon))) {
      issRefreshAt = Date.now();
      const hadTle = !!ISSPass.tle;
      await ISSPass.refresh(settings.lat, settings.lon, { feeds: settings.feeds, force: true });
      if (ISSPass.tle && !hadTle) log('ISS', `ORBITAL ELEMENTS LOADED · ${ISSPass.source} · ${ISSPass.passes.filter(p => p.visible).length} VISIBLE PASSES IN 48 H`);
    }
    const now = Date.now();
    for (const p of ISSPass.passes || []) {
      if (!p.visible) continue;
      const lead = +p.visStart - now, key = p.visStart.getTime();
      if (lead > 0 && lead <= 10 * 60e3 && !announcedPasses.has(key)) {
        announcedPasses.add(key);
        const msg = `ISS VISIBLE PASS IN ${Math.max(1, Math.round(lead / 60e3))} MIN · LOOK ${Fmt.compass(p.aosAz)} · MAX ${Math.round(p.maxEl)}°`;
        toast(msg, 9000); log('ISS', `${msg} · MAG ≈${p.mag.toFixed(1)} · ${Fmt.compass(p.aosAz)} → ${Fmt.compass(p.losAz)}`);
      }
    }
  }

  /* ---------------- real conditions from local telemetry ---------------- */
  let realAdvisories = [], realActive = [], realCautions = [], lastHelperStatus = null;
  const realHistory = [];
  // eslint-disable-next-line complexity -- older function (CC 22), split it when it is next changed
  function onTelemetry(T) {
    if (T.status !== lastHelperStatus && T.status !== 'wait') {
      if (T.status === 'ok') log('SYSTEM', `ENGINEERING TELEMETRY LINK ESTABLISHED · ${String(T.data.os || '').toUpperCase()}`);
      else if (T.status === 'err' && lastHelperStatus === 'ok') log('COMMS', 'ENGINEERING TELEMETRY LINK LOST');
      else if (T.status === 'err') log('SYSTEM', 'LOCAL HELPER NOT RESPONDING · ENGINEERING TELEMETRY OFFLINE');
      else if (T.status === 'file') log('SYSTEM', `FILE MODE · LIVE TELEMETRY VIA LOCAL HELPER AT ${Telemetry.HELPER_URL}`);
      else if (T.status === 'nopsutil') log('SYSTEM', 'LOCAL HELPER LINKED · PSUTIL NOT INSTALLED · NO SYSTEM DATA');
      lastHelperStatus = T.status;
    }
    const r = Telemetry.evaluate(Date.now());
    for (const a of r.raisedRules) {
      raiseAlert(30000, a.level, true);
      log('ALERT', `${a.level === 'red' ? 'RED' : 'YELLOW'} ALERT · REAL CONDITION · ${a.msg}`); toast('REAL CONDITION · ' + a.msg, 6000);
    }
    if (r.activeRules.some(a => a.level === 'red')) raiseAlert(6000, 'red', true);   // red holds while the condition lasts
    for (const id of r.cleared) log('SYSTEM', `CONDITION RESOLVED · ${{ cpu: 'CPU LOAD', mem: 'MEMORY', disk: 'STORAGE', ctemp: 'CPU TEMPERATURE', gtemp: 'GPU TEMPERATURE', 'ctemp-red': 'CPU TEMPERATURE (CRITICAL)', 'gtemp-red': 'GPU TEMPERATURE (CRITICAL)', 'mem-red': 'MEMORY (CRITICAL)', 'disk-red': 'STORAGE (CRITICAL)' }[id]} NOMINAL`);
    const changed = r.active.join('|') !== realAdvisories.join('|');
    realAdvisories = r.active; realActive = r.activeRules; realCautions = r.cautionRules;
    for (const a of r.raisedRules) {
      const open = realHistory.find(h => h.id === a.id && !h.cleared);
      if (open) open.msg = a.msg; else realHistory.unshift({ id: a.id, msg: a.msg, at: Date.now(), cleared: null });
    }
    for (const id of r.cleared) for (const h of realHistory) if (h.id === id && !h.cleared) h.cleared = Date.now();
    realHistory.length = Math.min(realHistory.length, 20);
    if (changed || T.status !== shownHelperStatus) { shownHelperStatus = T.status; statusLine(); }
  }

  /* ---------------- header data cascade ---------------- */
  function initCascade() {
    const host = $('cascade'); const cols = 18, rows = 5;
    const cells = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const s = document.createElement('span');
      s.className = 'c' + (c % 4); s.textContent = randNum(c); host.appendChild(s); cells.push(s);
    }
    function step() {
      const low = settings.power === 'low', n = settings.mode === 'busy' && !low ? 6 : 1;
      for (let k = 0; k < n; k++) {
        const s = cells[Math.floor(Math.random() * cells.length)];
        s.textContent = randNum(cells.indexOf(s) / rows | 0); s.classList.add('hot');
        setTimeout(() => s.classList.remove('hot'), settings.mode === 'busy' ? 200 : 900);
      }
      setTimeout(step, low ? (settings.mode === 'busy' ? 700 : 5000) : settings.mode === 'busy' ? 160 : 1800);
    }
    step();
  }
  function randNum(c) {
    const len = [2, 4, 3, 5, 2, 6][c % 6];
    return String(Math.floor(Math.random() * 10 ** len)).padStart(len, '0');
  }

  /* ---------------- burn-in protection ---------------- */
  // The frame (elbows, bars, sidebar, panel headers) is identical on every screen, so screen rotation
  // alone does not protect it. Shift the whole layout by whole pixels only (fractional offsets blur
  // text), in a jump rather than a slide, timed with screen changes so the cross-fade hides it.
  // Offsets walk a 9 x 7 grid (±4 px horizontally, ±3 px vertically) and visit every position.
  let driftStep = 0, driftAt = 0;
  function drift() {
    driftStep++; driftAt = Date.now();
    const x = (driftStep * 2) % 9 - 4, y = (driftStep * 3) % 7 - 3;
    $('drift').style.transform = `translate(${x}px, ${y}px)`;
  }

  /* ---------------- settings UI ---------------- */
  function openSettings() {
    const f = $('settings-form');
    f.name.value = settings.name; f.lat.value = settings.lat; f.lon.value = settings.lon;
    f.clock.value = settings.clock; f.units.value = settings.units; f.mode.value = settings.mode;
    f.dim.value = settings.dim; f.feeds.checked = !!settings.feeds; f.rotate.value = String(settings.rotate); f.helper.checked = !!settings.helper; f.power.value = settings.power; f.wake.checked = !!settings.wake;
    // native modal dialog: the rest of the page is inert, Tab stays inside, Escape closes it,
    // and focus returns to where it was when it closes
    if (!$('settings').open) $('settings').showModal();
    document.body.classList.remove('hide-cursor');
    f.name.focus();
  }
  function closeSettings() { if ($('settings').open) $('settings').close(); }
  function applySettings(e) {
    e.preventDefault();
    const f = $('settings-form');
    const lat = parseFloat(f.lat.value), lon = parseFloat(f.lon.value);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) { toast('INVALID COORDINATES'); return; }
    const moved = lat !== settings.lat || lon !== settings.lon;
    const feedsChanged = !!f.feeds.checked !== settings.feeds;
    const helperChanged = !!f.helper.checked !== !!settings.helper;
    Object.assign(settings, { name: (f.name.value || 'LOCAL').toUpperCase().slice(0, 24), lat, lon, clock: f.clock.value,
      units: f.units.value, mode: f.mode.value, dim: f.dim.value, feeds: f.feeds.checked, located: true, rotate: +f.rotate.value, helper: f.helper.checked, power: f.power.value, wake: f.wake.checked });
    applyWake();
    if (helperChanged) Telemetry.start(settings.helper);
    lastSwitch = Date.now();
    store.set(settings); closeSettings(); applyMode();
    if (moved) { prevAlt = {}; log('SYSTEM', `OBSERVER POSITION UPDATED · ${Fmt.latlon(lat, lon)}`); issPasses(true).then(() => Schematic.buildTimeline()); }
    lastEventsAt = 0; astroUpdate(); Bridge.tick(now());
    if (moved || feedsChanged) startFeeds(); else { Bridge.updateWeather(Bridge.state.wx, feedStatus.met); }
    toast('CONFIGURATION APPLIED');
  }
  function useGeo(fromDialog) {
    if (!navigator.geolocation) { toast('GEOLOCATION UNAVAILABLE'); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      const { latitude, longitude } = pos.coords;
      if (fromDialog) {
        const f = $('settings-form'); f.lat.value = latitude.toFixed(4); f.lon.value = longitude.toFixed(4);
        if (!f.name.value || f.name.value === 'GREENWICH') f.name.value = 'LOCAL';
      } else {
        Object.assign(settings, { lat: +latitude.toFixed(4), lon: +longitude.toFixed(4), name: 'LOCAL', located: true });
        store.set(settings); prevAlt = {}; lastEventsAt = 0;
        log('SYSTEM', `OBSERVER POSITION FIXED · ${Fmt.latlon(settings.lat, settings.lon)}`);
        astroUpdate(); startFeeds();
      }
    }, () => { if (fromDialog) toast('LOCATION PERMISSION DENIED'); else toast('PRESS S TO SET YOUR LOCATION', 6000); },
    { timeout: 10000, maximumAge: 3600e3 });
  }

  /* ---------------- input ---------------- */
  const SCREENS = {
    bridge:      { title: 'OPERATIONS', long: 'OPERATIONS', code: 'OPS 01', mod: () => Bridge },
    cartography: { title: 'CARTOGRAPHY', long: 'STELLAR CARTOGRAPHY', code: 'CRT 02', mod: () => Cartography },
    engineering: { title: 'ENGINEERING', long: 'MAIN ENGINEERING', code: 'ENG 03', mod: () => Engineering },
    sensors:     { title: 'SENSORS', long: 'LONG RANGE SENSORS', code: 'LRS 04', mod: () => Sensors },
    schematic:   { title: 'SCHEMATIC', long: 'SHIP SCHEMATIC', code: 'SCH 05', mod: () => Schematic },
    comms:       { title: 'COMMS', long: 'DEEP SPACE COMMS', code: 'COM 06', mod: () => Comms },
  };
  const installed = () => Object.keys(SCREENS).filter(k => SCREENS[k].mod);
  let current = 'bridge', lastSwitch = Date.now();
  function rotateRemaining() { return settings.rotate > 0 ? Math.max(0, settings.rotate * 60e3 - (Date.now() - lastSwitch)) : null; }
  function gotoScreen(id, quiet) {
    const sc = SCREENS[id]; if (!sc) return;
    if (!sc.mod) {
      toast(sc.long + ' · MODULE NOT YET INSTALLED');
      log('SYSTEM', `${sc.long} MODULE OFFLINE · AWAITING INSTALLATION`);
      return;
    }
    lastSwitch = Date.now();
    if (id === current) return;
    const prev = SCREENS[current];
    if (prev.mod().hide) prev.mod().hide();
    document.querySelectorAll('.screen').forEach(el => el.classList.toggle('off', el.id !== 'screen-' + id));
    current = id;
    applyAlert();
    $('elbow-label').innerHTML = `ARGO-7<br><b>${sc.code}</b>`;
    $('hdr-bar-txt').textContent = sc.code.slice(0, 3);
    /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-screen]')).forEach(b => b.classList.toggle('active', b.dataset.screen === id));
    drift();
    if (sc.mod().show) sc.mod().show();
    if (id === 'bridge') setTimeout(() => Bridge.resize(), 50);
    if (!quiet) toast(sc.long);
    log('SYSTEM', `DISPLAY · ${sc.code} ${sc.long} ACTIVE`);
  }
  function nextScreen(quiet) { const list = installed(); gotoScreen(list[(list.indexOf(current) + 1) % list.length], quiet); }
  function bindInput() {
    document.addEventListener('keydown', e => {
      if ($('settings').open) return;   // typing in the dialog; Escape is handled by the dialog itself
      const k = e.key.toLowerCase();
      if (k === 'm') toggleMode();
      else if (k === 's') { e.preventDefault(); openSettings(); }
      else if (k === 'f') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }
      else if (k === 'a') triggerAlert();
      else if (k === 'r') toggleManual('red');
      else if (k === 'y') toggleManual('yellow');
      else if (k === 'g') setManualAlert('green');
      else if (k === 'n') nextScreen();
      else if (k === 'p') togglePower();
      else if (k === 'w') toggleWake();
      else if (k >= '1' && k <= '6') gotoScreen(Object.keys(SCREENS)[+k - 1]);
    });
    $('btn-mode').onclick = toggleMode;
    $('btn-settings').onclick = openSettings;
    $('btn-alert').onclick = cycleAlert;
    $('btn-cancel').onclick = closeSettings;
    $('btn-geo').onclick = () => useGeo(true);
    $('settings-form').onsubmit = applySettings;
    /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-screen]')).forEach(b => b.onclick = () => gotoScreen(b.dataset.screen));
    let idle;
    const wake = () => { document.body.classList.remove('hide-cursor'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('hide-cursor'), 3000); };
    document.addEventListener('mousemove', wake); wake();
    let rz; global.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { Bridge.resize(); Sensors.resize(); Schematic.resize(); Comms.resize(); }, 150); });
  }

  /* ---------------- main loops ---------------- */
  function loop() {
    let lastDraw = 0;
    function raf(ts) {
      const low = settings.power === 'low';
      const interval = 1000 / (settings.mode === 'busy' ? (low ? 12 : 30) : (low ? 8 : 20));   // ample for slow ambient motion
      if (ts - lastDraw >= interval - 1) { lastDraw = ts; SCREENS[current].mod().frame(performance.now()); }
      requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
    setInterval(() => {
      const t = now(); Bridge.tick(t);
      const hr = t.getHours();
      if (lastHour !== null && hr !== lastHour) log('CHRONO', `CHRONOMETER MARK ${Fmt.time(t)} · STARDATE ${Astro.stardate(t).toFixed(1)}`);
      lastHour = hr;
      if (settings.rotate > 0 && rotateRemaining() === 0) nextScreen(true);
    }, 1000);
    setInterval(astroUpdate, 5000);
    setInterval(() => Bridge.redrawProfile(now()), 60e3);
    setInterval(() => { if (Date.now() - driftAt > 10 * 60e3) drift(); }, 60e3);   // also when rotation is off or slow
  }

  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    $('version').textContent = VERSION;
    Cartography.init(); Engineering.init(); Telemetry.on(onTelemetry); Telemetry.start(settings.helper); bindInput(); applyMode(); initCascade();
    log('SYSTEM', `STELLAR OPS ${VERSION} · ASTROMETRICS CORE ONLINE · EPHEMERIS ENGINE NOMINAL`);
    const t = now(); Bridge.tick(t); astroUpdate();
    log('SENSORS', `OBSERVER ${settings.name} · ${Fmt.latlon(settings.lat, settings.lon)}`);
    startFeeds(); scheduleAlert(); loop(); drift();
    applyWake();
    Sensors.init(); pollFlares(); setInterval(pollFlares, 5 * 60e3);
    issPasses(); setInterval(issPasses, 60e3);
    if (!settings.located) useGeo(false);
    if (startScreen && SCREENS[startScreen]) gotoScreen(startScreen, true);
  }
  // wait briefly for the web font so canvas text uses it; never block on it (offline is fine)
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot);
  setTimeout(boot, 1500);
})(window);
