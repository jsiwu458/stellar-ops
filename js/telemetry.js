/* Optional local telemetry (see helper/stellar_helper.py) and real-condition alert rules.
 * The helper serves the display itself; telemetry is read same-origin from /stats. When the display
 * is opened as a local file it does not contact the helper at all (the helper allows no other origin). */
(function (global) {
  'use strict';
  const HIST = 150;
  /** @type {TelemetryState} */
  const T = {
    status: 'wait', data: null, enabled: true, url: '/stats', served: /^https?:$/.test(location.protocol),
    hist: { cpu: [], rx: [], tx: [], gpu: [] }, listeners: [], timer: null, fails: 0,
  };

  // eslint-disable-next-line complexity -- older function (CC 17), split it when it is next changed
  async function poll() {
    clearTimeout(T.timer);
    if (!T.enabled) { T.status = 'off'; emit(); return; }
    if (!T.served) { T.status = 'file'; T.data = null; emit(); return; }   // file:// page: helper not reachable by design
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 1800);
    try {
      const res = await fetch(T.url, { signal: ctl.signal, cache: 'no-store' });
      if (res.status === 503) {          // helper runs, psutil missing: keep polling in case it gets installed
        T.status = 'nopsutil'; T.data = null; T.fails = 0;
      } else {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const d = await res.json();
        T.data = d; T.status = 'ok'; T.fails = 0;
        push('cpu', d.cpu ? d.cpu.percent : 0);
        push('rx', d.io && isFinite(d.io.net_rx) ? d.io.net_rx : 0);
        push('tx', d.io && isFinite(d.io.net_tx) ? d.io.net_tx : 0);
        push('gpu', d.gpus && d.gpus[0] && isFinite(d.gpus[0].util) ? d.gpus[0].util : 0);
      }
    } catch {
      T.fails++;
      // tolerate one dropped poll while connected; report a missing helper straight away
      if (T.status !== 'ok' || T.fails >= 2) { T.status = 'err'; T.data = null; }
    } finally { clearTimeout(to); }
    emit();
    T.timer = setTimeout(poll, T.status === 'ok' ? 2000 : 10000);
  }
  function push(k, v) { const a = T.hist[k]; a.push(v); if (a.length > HIST) a.shift(); }
  function emit() { T.listeners.forEach(fn => { try { fn(T); } catch (e) { console.error(e); } }); }

  /** Best guess at the CPU package temperature from psutil's sensor list. */
  function cpuTemp(d) {
    if (!d || !d.temps || !d.temps.length) return null;
    const t = d.temps;
    const pick = f => t.find(f);
    const e = pick(x => x.chip === 'coretemp' && /package/i.test(x.label)) ||
      pick(x => /k10temp|zenpower/.test(x.chip) && /tctl|tdie/i.test(x.label)) ||
      pick(x => /k10temp|zenpower|coretemp|cpu_thermal|cpu-thermal|soc_thermal/.test(x.chip)) ||
      pick(x => x.chip === 'acpitz');
    return e || null;
  }

  /* ---------- real alert rules (with hold times, a clear delay and hourly re-alerting) ---------- */
  const RULES = [
    { id: 'cpu', hold: 180, test: d => d.cpu && d.cpu.percent > 90, msg: d => `CORE SATURATION · CPU ${Math.round(d.cpu.percent)}% FOR 3+ MIN` },
    { id: 'mem', hold: 120, test: d => d.memory && d.memory.percent > 92, msg: d => `CONTAINMENT CRITICAL · MEMORY ${Math.round(d.memory.percent)}%` },
    { id: 'disk', hold: 0, test: d => (d.disks || []).some(x => x.percent >= 95),
      msg: d => { const x = d.disks.find(k => k.percent >= 95); return `CARGO BAY ${x.mount} AT ${Math.round(x.percent)}% CAPACITY`; } },
    { id: 'ctemp', hold: 60, test: d => { const c = cpuTemp(d); return c && c.current >= Math.min(90, c.critical ? c.critical - 5 : 90); },
      msg: d => `COOLANT ALERT · CPU ${Math.round(cpuTemp(d).current)}°C` },
    // red: extreme conditions only
    { id: 'ctemp-red', level: 'red', hold: 30, test: d => { const c = cpuTemp(d); return c && c.current >= 95; }, msg: d => `COOLANT FAILURE IMMINENT · CPU ${Math.round(cpuTemp(d).current)}°C` },
    { id: 'gtemp-red', level: 'red', hold: 30, test: d => (d.gpus || []).some(g => g.temp >= 92), msg: d => `AUX CORE CRITICAL · GPU ${Math.round(Math.max(...d.gpus.map(g => g.temp || 0)))}°C` },
    { id: 'mem-red', level: 'red', hold: 60, test: d => d.memory && d.memory.percent >= 98, msg: d => `CONTAINMENT BREACH · MEMORY ${Math.round(d.memory.percent)}%` },
    { id: 'disk-red', level: 'red', hold: 0, test: d => (d.disks || []).some(x => x.percent >= 99),
      msg: d => { const x = d.disks.find(k => k.percent >= 99); return `CARGO BAY ${x.mount} FULL · ${Math.round(x.percent)}%`; } },
    { id: 'gtemp', hold: 60, test: d => (d.gpus || []).some(g => g.temp >= 85), msg: d => `AUX CORE OVERHEAT · GPU ${Math.round(Math.max(...d.gpus.map(g => g.temp || 0)))}°C` },
  ];
  // Caution levels: close to an alert threshold. Shown on the ship schematic and as advisories,
  // never as an alert, toast or log entry.
  const CAUTIONS = [
    { id: 'ctemp-warn', test: d => { const c = cpuTemp(d); return c && c.current >= 80; },
      msg: d => `ENGINEERING CAUTION · RUNNING HOT · CPU ${Math.round(cpuTemp(d).current)}°C` },
    { id: 'gtemp-warn', test: d => (d.gpus || []).some(g => g.temp >= 78),
      msg: d => `ENGINEERING CAUTION · RUNNING HOT · GPU ${Math.round(Math.max(...d.gpus.map(g => g.temp || 0)))}°C` },
    { id: 'cpu-warn', test: d => d.cpu && d.cpu.percent > 85, msg: d => `ENGINEERING CAUTION · HIGH LOAD · CPU ${Math.round(d.cpu.percent)}%` },
    { id: 'mem-warn', test: d => d.memory && d.memory.percent > 88, msg: d => `ENGINEERING CAUTION · MEMORY ${Math.round(d.memory.percent)}%` },
    { id: 'disk-warn', test: d => (d.disks || []).some(x => x.percent >= 85),
      msg: d => { const x = d.disks.reduce((a, b) => b.percent > a.percent ? b : a); return `CARGO CAUTION · BAY ${x.mount} AT ${Math.round(x.percent)}%`; } },
  ].map(r => Object.assign(r, { level: 'caution', hold: 0 }));
  /** Seconds a condition must stay below its limit before it counts as ended. Sensor readings
   *  jitter: without this, a value hovering at a limit would raise and clear over and over. */
  const CLEAR_HOLD = 30;
  const ruleState = {};

  /** One rule, condition met: becomes active after its hold time; alerts raise once, then hourly. */
  function ruleHit(r, s, d, now, out) {
    s.offSince = null;
    if (s.since === null) s.since = now;
    if (!s.active && (now - s.since) / 1000 < r.hold) return;
    s.msg = r.msg(d);
    report(r, s, now, out, !s.active || now - s.lastAlert > 3600e3);
    s.active = true;
  }
  /** One rule, condition not met: an active rule ends only after CLEAR_HOLD seconds in a row. */
  function ruleMiss(r, s, now, out) {
    s.since = null;
    if (!s.active) return;
    if (s.offSince === null) s.offSince = now;
    if ((now - s.offSince) / 1000 < CLEAR_HOLD) { report(r, s, now, out, false); return; }   // still active, last reading's message
    s.active = false; s.offSince = null;
    if (r.level !== 'caution') out.cleared.push(r.id);
  }
  function report(r, s, now, out, raise) {
    const hit = { id: r.id, msg: s.msg, level: r.level || 'yellow' };
    if (r.level === 'caution') { out.cautionRules.push(hit); return; }
    out.active.push(s.msg); out.activeRules.push(hit);
    if (raise) { out.raised.push(s.msg); out.raisedRules.push(hit); s.lastAlert = now; }
  }
  /** Evaluate all rules against the latest data: alerts raised, cleared and active, and active cautions. */
  function evaluate(now) {
    const d = T.data, out = { raised: [], cleared: [], active: [], raisedRules: [], activeRules: [], cautionRules: [] };
    for (const r of [...RULES, ...CAUTIONS]) {
      const s = ruleState[r.id] || (ruleState[r.id] = { since: null, active: false, lastAlert: 0, offSince: null, msg: '' });
      if (d && r.test(d)) ruleHit(r, s, d, now, out); else ruleMiss(r, s, now, out);
    }
    return out;
  }

  /** Uniform wording for the helper state: [chip, headline, hint, status-dot]. */
  const HELPER_URL = 'HTTP://127.0.0.1:47827/';
  function describe() {
    return ({
      ok: ['LIVE', 'LOCAL TELEMETRY LINKED', '', 'ok'],
      wait: ['LINKING', 'LINKING TO LOCAL HELPER', '', ''],
      off: ['DISABLED', 'LOCAL TELEMETRY DISABLED IN CONFIG', 'ENABLE IT WITH S → LOCAL TELEMETRY HELPER', 'off'],
      file: ['FILE MODE', 'LIVE TELEMETRY NEEDS THE LOCAL HELPER', 'RUN PYTHON3 HELPER/STELLAR_HELPER.PY, THEN OPEN ' + HELPER_URL, 'off'],
      nopsutil: ['NO PSUTIL', 'HELPER RUNNING · PSUTIL NOT INSTALLED', 'INSTALL PSUTIL (PIP INSTALL PSUTIL OR PYTHON3-PSUTIL), RESTART THE HELPER', 'err'],
      err: ['OFFLINE', 'LOCAL HELPER NOT RESPONDING', 'RESTART IT: PYTHON3 HELPER/STELLAR_HELPER.PY', 'err'],
    })[T.status] || ['—', '', '', ''];
  }

  global.Telemetry = Object.assign(T, {
    describe, HELPER_URL,
    start(enabled) { T.enabled = enabled; T.fails = 0; T.status = enabled ? 'wait' : 'off'; poll(); },
    on(fn) { T.listeners.push(fn); },
    cpuTemp, evaluate,
  });
})(window);
