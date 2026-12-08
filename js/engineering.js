/* Stellar Ops — screen 03: MAIN ENGINEERING. Driven by the optional local telemetry helper. */
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);
  const FONT = "Antonio, 'Arial Narrow', 'Roboto Condensed', sans-serif";
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

  const S = { active: false, mode: 'calm', load: 0.05, target: 0.05, phase: 0, ring: 0, lastT: 0, particles: [], lastPanel: 0 };

  /* ---------------- formatting ---------------- */
  function fmtBytes(b, p = 1) {
    if (!isFinite(b)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']; let i = 0;
    while (Math.abs(b) >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return b.toFixed(i === 0 ? 0 : p) + ' ' + u[i];
  }
  const fmtRate = b => fmtBytes(b) + '/S';
  /** "382 / 931 GB" when both share a unit, else "950 GB / 1.8 TB". */
  function fmtPair(a, b) {
    const ua = fmtBytes(a, 0).split(' '), ub = fmtBytes(b, 0).split(' ');
    return ua[1] === ub[1] ? `${ua[0]} / ${ub[0]} ${ub[1]}` : `${ua.join(' ')} / ${ub.join(' ')}`;
  }
  function fmtUptime(s) {
    s = Math.floor(s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    return (d ? d + 'D ' : '') + Fmt.pad2(h) + ':' + Fmt.pad2(m) + ':' + Fmt.pad2(ss);
  }
  const pct = x => isFinite(x) ? Math.round(x) + '%' : '—';
  function loadColor(L) {
    /** @type {[number, number[]][]} */
    const stops = [[0, [126, 166, 255]], [.4, [198, 156, 242]], [.72, [255, 156, 61]], [1, [255, 90, 79]]];
    for (let i = 1; i < stops.length; i++) if (L <= stops[i][0]) {
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (L - a) / (b - a);
      return ca.map((c, j) => Math.round(c + (cb[j] - c) * k));
    }
    return stops[stops.length - 1][1];
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // Glow sprites cached per (quantised) colour: far cheaper than building radial gradients each frame.
  const GLOWS = {};
  function glow(col, hot) {
    const key = col.join(',') + (hot ? 'h' : '');
    if (GLOWS[key]) return GLOWS[key];
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    if (hot) { gr.addColorStop(0, 'rgba(255,250,240,1)'); gr.addColorStop(.3, rgba(col, 1)); gr.addColorStop(1, rgba(col, 0)); }
    else { gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(1, rgba(col, 0)); }
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const keys = Object.keys(GLOWS); if (keys.length > 60) delete GLOWS[keys[0]];
    return (GLOWS[key] = c);
  }
  function setText(id, t) { const el = $(id); if (el && el.textContent !== t) el.textContent = t; }
  function chip(id, text, cls) { const el = $(id); if (el) { el.textContent = text; el.className = 'pc' + (cls ? ' ' + cls : ''); } }
  function bar(pctv, cls) { return `<span class="bar ${cls || ''}"><i style="width:${clamp(pctv / 100) * 100}%"></i></span>`; }
  function sevClass(p, warn, crit) { return p >= crit ? 'crit' : p >= warn ? 'warn' : ''; }

  function fitCanvas(cv) {
    const dpr = Math.min(global.devicePixelRatio || 1, OPS.settings.power === 'low' ? 1 : 2);   // low power: no hi-DPI canvases
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }

  /* ---------------- lifecycle ---------------- */
  function init() {
    for (let k = 0; k < 90; k++) S.particles.push({ y: Math.random(), x: Math.random() * 2 - 1, v: .5 + Math.random(), top: Math.random() < .5 });
    Telemetry.on(() => { if (S.active) updatePanels(); });
  }
  function show() { S.active = true; updatePanels(); }
  function hide() { S.active = false; }
  function setMode(m) { S.mode = m; }

  /* ---------------- core visual ---------------- */
  function frame(now) {
    if (!S.active) return;
    const dt = S.lastT ? clamp((now - S.lastT) / 1000, 0, .1) : 0; S.lastT = now;
    const d = Telemetry.data;
    S.target = d && d.cpu ? clamp(d.cpu.percent / 100) : 0.06;
    S.load += (S.target - S.load) * clamp(dt * 2.5);
    const L = S.load, online = !!d;
    const freq = .35 + L * 2.4 + (S.mode === 'busy' ? .25 : 0);
    S.phase = (S.phase + dt * freq) % 1;
    S.ring = (S.ring + dt * (.4 + L * 3)) % (Math.PI * 2);
    drawCore(now, L, online);
    if (OPS.settings.power !== 'low' || now - (S.netAt || 0) > 1000) { S.netAt = now; drawNet(); }
  }

  // eslint-disable-next-line complexity -- older function (CC 28), split it when it is next changed
  function drawCore(now, L, online) {
    const cv = $('core'); if (!cv) return;
    const { ctx, w, h } = fitCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const col = loadColor(Math.round(L * 40) / 40), dim = online ? 1 : .45;
    const cx = w / 2, y0 = h * .06, y1 = h * .94, cy = (y0 + y1) / 2;
    const cw = Math.min(w * .13, h * .11), chH = cw * 1.9;
    const fs = Math.max(12, h * .028);

    // backdrop glow
    ctx.globalAlpha = clamp(.16 * dim * (.6 + L));
    ctx.drawImage(glow(col), cx - h * .55, cy - h * .55, h * 1.1, h * 1.1);
    ctx.globalAlpha = 1;

    // side scales with load indicator
    for (const side of [-1, 1]) {
      const x = cx + side * cw * 2.3, s0 = h * .18, s1 = h * .82;
      ctx.strokeStyle = 'rgba(126,166,255,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, s0); ctx.lineTo(x, s1); ctx.stroke();
      for (let k = 0; k <= 20; k++) {
        const y = s1 - (s1 - s0) * k / 20, len = k % 5 === 0 ? 12 : 6;
        ctx.strokeStyle = k / 20 <= L ? rgba(col, .9) : 'rgba(126,166,255,.3)';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - side * len, y); ctx.stroke();
        if (k % 5 === 0) {
          ctx.font = `${fs * .7}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.textBaseline = 'middle';
          ctx.textAlign = side < 0 ? 'right' : 'left'; ctx.fillText(k * 5, x + side * 6, y);
        }
      }
      const yi = s1 - (s1 - s0) * L;
      ctx.fillStyle = rgba(col, 1); ctx.beginPath();
      ctx.moveTo(x - side * 16, yi); ctx.lineTo(x - side * 26, yi - 6); ctx.lineTo(x - side * 26, yi + 6); ctx.closePath(); ctx.fill();
    }

    // column segments with pulses travelling toward the central chamber
    const N = 9, gap = 4;
    const halfLen = (cy - chH / 2) - y0 - gap;
    const sh = (halfLen - gap * (N - 1)) / N;
    for (const top of [true, false]) {
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1);                     // 0 at the outer end, 1 next to the chamber
        let dPh = Math.abs(t - S.phase); dPh = Math.min(dPh, 1 - dPh);
        const pulse = Math.exp(-dPh * dPh / .012);
        const inten = (.18 + .5 * L + .55 * pulse * (.35 + L)) * dim;
        const y = top ? y0 + i * (sh + gap) : y1 - (i + 1) * sh - i * gap;
        const segW = cw * (1 - .08 * Math.abs(t - .5));
        roundRect(ctx, cx - segW / 2, y, segW, sh, Math.min(6, sh / 3));
        ctx.fillStyle = rgba(col, clamp(inten * .45)); ctx.fill();
        ctx.strokeStyle = rgba(col, .35 * dim); ctx.lineWidth = 1; ctx.stroke();
        // bright inner core strip, whiter as the pulse passes
        ctx.fillStyle = rgba([255, 255, 255].map((v, j) => Math.round(col[j] + (v - col[j]) * pulse * .5)), clamp(inten));
        ctx.fillRect(cx - segW * .22, y + 1, segW * .44, sh - 2);
      }
    }
    // particles flowing toward the centre
    const pN = Math.round(S.particles.length * (S.mode === 'busy' ? 1 : .6) * (online ? 1 : .3) * (OPS.settings.power === 'low' ? .35 : 1));
    for (let k = 0; k < pN; k++) {
      const p = S.particles[k];
      p.y = (p.y + (.002 + L * .02) * p.v) % 1;
      const y = p.top ? y0 + p.y * halfLen : y1 - p.y * halfLen;
      ctx.fillStyle = rgba([255, 240, 220], (.2 + .6 * L) * (1 - p.y * .5) * dim);
      ctx.fillRect(cx + p.x * cw * .35, y, 1.6, 3);
    }
    // central chamber
    const beat = .5 + .5 * Math.sin(S.phase * Math.PI * 2);
    ctx.globalAlpha = clamp((.6 + .3 * L + .1 * beat * L) * dim);
    ctx.drawImage(glow(col, true), cx - chH * 1.1, cy - chH * 1.1, chH * 2.2, chH * 2.2);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = rgba(col, (.7 - k * .18) * dim);
      ctx.beginPath(); ctx.ellipse(cx, cy, cw * (1.25 + k * .38), cw * (.32 + k * .1), Math.sin(S.ring + k * 2.1) * .25, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = rgba(col, .8 * dim); ctx.lineWidth = 2;
    roundRect(ctx, cx - cw * .62, cy - chH / 2, cw * 1.24, chH, cw * .4); ctx.stroke();

    // readouts
    const d = Telemetry.data;
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.85)';
    ctx.fillText('PRIMARY CORE · CPU', 12, 10);
    ctx.font = `600 ${fs * 3.2}px ${FONT}`; ctx.fillStyle = rgba(col, 1);
    ctx.fillText(online ? Math.round(L * 100) + '%' : 'STBY', 12, 10 + fs * 1.2);
    ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.85)';
    ctx.fillText('CORE OUTPUT', 12, 10 + fs * 4.6);
    ctx.textAlign = 'right';
    ctx.fillText('CORE STATUS', w - 12, 10);
    const status = !online ? 'NO TELEMETRY' : L > .9 ? 'MAXIMUM OUTPUT' : L > .6 ? 'HIGH OUTPUT' : L > .25 ? 'NOMINAL · ACTIVE' : 'NOMINAL · IDLE';
    ctx.font = `600 ${fs * 1.3}px ${FONT}`; ctx.fillStyle = rgba(col, 1); ctx.fillText(status, w - 12, 10 + fs * 1.2);
    if (online) {
      ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = '#ffd3a3';
      const f = d.cpu.freq && d.cpu.freq.current ? (d.cpu.freq.current / 1000).toFixed(2) + ' GHZ' : '';
      const la = d.cpu.load ? 'LOAD ' + d.cpu.load.map(x => x.toFixed(2)).join(' ') : '';
      ctx.fillText(f, w - 12, 10 + fs * 3); ctx.fillText(la, w - 12, 10 + fs * 4.1);
      ctx.textBaseline = 'bottom'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(159,179,255,.85)';
      ctx.fillText('CONTINUOUS OPERATION', 12, h - 10 - fs * 1.4);
      ctx.font = `${fs * 1.3}px ${FONT}`; ctx.fillStyle = '#ffd3a3'; ctx.fillText(fmtUptime(d.uptime), 12, h - 10);
      ctx.textAlign = 'right'; ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.85)';
      ctx.fillText('HOST SYSTEM', w - 12, h - 10 - fs * 1.4);
      ctx.font = `${fs * 1.0}px ${FONT}`; ctx.fillStyle = '#ffd3a3'; ctx.fillText(String(d.os || '').toUpperCase().slice(0, 40), w - 12, h - 10);
    } else {
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.font = `600 ${fs * 1.1}px ${FONT}`; ctx.fillStyle = '#ffcf4a';
      const desc = Telemetry.describe();
      ctx.fillText(desc[1], cx, h - 10 - fs * 1.4);
      ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.85)';
      ctx.fillText(desc[2], cx, h - 10);
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* ---------------- network graph ---------------- */
  function drawNet() {
    const cv = $('netgraph'); if (!cv) return;
    const { ctx, w, h } = fitCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const rx = Telemetry.hist.rx, tx = Telemetry.hist.tx, n = 150;
    const max = Math.max(100 * 1024, ...rx, ...tx) * 1.15;
    const X = i => w - (n - 1 - i) * w / (n - 1), Y = v => h - 2 - v / max * (h - 14);
    ctx.strokeStyle = 'rgba(126,166,255,.12)'; ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, h * k / 4); ctx.lineTo(w, h * k / 4); ctx.stroke(); }
    const series = (arr, color, fill) => {
      if (arr.length < 2) return;
      const off = n - arr.length;
      ctx.beginPath(); arr.forEach((v, i) => { const x = X(i + off), y = Y(v); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
      if (fill) { ctx.lineTo(X(n - 1), h); ctx.lineTo(X(off), h); ctx.closePath(); const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, fill); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fill(); }
    };
    series(rx, '#63d2ff', 'rgba(99,210,255,.28)');
    series(tx, '#ff9c3d', null);
    ctx.font = `${Math.max(10, h * .1)}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('SCALE ' + fmtRate(max), 4, 2);
    // flow particles along the conduit line
    const t = performance.now() / 1000, last = rx.length ? rx[rx.length - 1] : 0;
    const speed = 30 + Math.min(400, last / 1024 / 10);
    ctx.fillStyle = 'rgba(99,210,255,.8)';
    for (let k = 0; k < 14; k++) { const x = ((k / 14) * w + t * speed) % w; ctx.fillRect(x, h - 3, 6, 2); }
  }

  /* ---------------- side panels ---------------- */
  /** Refresh every side panel from the latest telemetry (or show why there is none). */
  function updatePanels() {
    const d = Telemetry.data, g = d && d.gpus && d.gpus[0];
    const desc = Telemetry.describe();
    const offChip = [desc[0], { off: 'mute', file: 'mute', wait: '', nopsutil: 'warn' }[Telemetry.status] ?? 'bad'];
    chip('core-chip', d ? 'LIVE' : offChip[0], d ? 'live' : offChip[1]);
    panelCores(d, offChip);
    panelMemory(d, offChip);
    panelGpu(d, g, offChip);
    panelCoolant(d, g, offChip);
    panelDisks(d, offChip);
    panelNetwork(d, offChip);
    panelProcesses(d, offChip);
  }

  /** Injector array: one bar per logical core, plus CPU model and overall load. */
  function panelCores(d, offChip) {
    const cores = d ? d.cpu.per_core : Array(navigator.hardwareConcurrency || 4).fill(0);
    const host = $('cores');
    if (host) {
      if (host.children.length !== cores.length) {
        host.innerHTML = cores.map(() => '<span class="cb"><i></i></span>').join('');
        host.style.setProperty('--n', cores.length);
      }
      cores.forEach((v, i) => { const el = host.children[i].firstChild; el.style.transform = `scaleY(${clamp(v / 100).toFixed(3)})`; el.style.background = rgba(loadColor(clamp(v / 100)), .9); });
    }
    if (d) {
      setText('cpu-model', String(d.cpu_model).toUpperCase().replace(/\(R\)|\(TM\)|CPU|PROCESSOR/g, '').replace(/\s+/g, ' ').trim());
      setText('cpu-cores', `${d.cores_physical || '?'} CORES · ${d.cores_logical} THREADS`);
      chip('inj-chip', pct(d.cpu.percent), d.cpu.percent > 90 ? 'bad' : d.cpu.percent > 60 ? 'warn' : 'live');
    } else {
      setText('cpu-model', 'NO TELEMETRY'); setText('cpu-cores', `${navigator.hardwareConcurrency || '?'} LOGICAL CORES (BROWSER)`);
      chip('inj-chip', offChip[0], offChip[1]);
    }
  }

  /** Containment: memory figures and the memory/swap ring. */
  function panelMemory(d, offChip) {
    if (d) {
      const m = d.memory;
      setText('mem-used', fmtBytes(m.used)); setText('mem-total', fmtBytes(m.total));
      setText('mem-free', fmtBytes(m.total - m.used));
      setText('mem-swap', m.swap_total ? `${fmtBytes(m.swap_used)} / ${fmtBytes(m.swap_total)}` : 'NONE');
      chip('mem-chip', pct(m.percent), m.percent > 92 ? 'bad' : m.percent > 80 ? 'warn' : 'live');
    } else { ['mem-used', 'mem-total', 'mem-free', 'mem-swap'].forEach(id => setText(id, '—')); chip('mem-chip', offChip[0], offChip[1]); }
    drawRing(d ? d.memory.percent : 0, d && d.memory.swap_total ? d.memory.swap_percent : 0, !!d);
  }

  /** Auxiliary core: the first NVIDIA GPU. */
  function panelGpu(d, g, offChip) {
    const gp = $('gpu-body');
    if (!gp) return;
    if (g) {
      gp.innerHTML = gpuHtml(g);
      chip('gpu-chip', pct(g.util), g.temp >= 85 ? 'bad' : 'live');
    } else {
      gp.innerHTML = `<div class="nodata">${d ? 'NO NVIDIA DEVICE DETECTED<small>REQUIRES AN NVIDIA GPU WITH NVIDIA-SMI ON PATH</small>' : 'NO TELEMETRY'}</div>`;
      chip('gpu-chip', d ? 'NONE' : offChip[0], d ? 'mute' : offChip[1]);
    }
  }
  function gpuHtml(g) {
    const vram = g.mem_total ? g.mem_used / g.mem_total * 100 : 0;
    return `<div class="gname">${Fmt.esc(String(g.name).toUpperCase().replace('NVIDIA ', ''))}</div>` +
      `<div class="kvbar"><span class="k">LOAD</span>${bar(g.util, sevClass(g.util, 80, 97))}<span class="v">${pct(g.util)}</span></div>` +
      `<div class="kvbar"><span class="k">VRAM</span>${bar(vram, sevClass(vram, 85, 95))}<span class="v">${(g.mem_used / 1024).toFixed(1)} / ${(g.mem_total / 1024).toFixed(1)} GB</span></div>` +
      `<div class="kvbar"><span class="k">TEMP</span>${bar(g.temp, sevClass(g.temp, 75, 85))}<span class="v">${isFinite(g.temp) ? Math.round(g.temp) + '°C' : '—'}</span></div>` +
      `<div class="kvbar"><span class="k">POWER</span>${bar(g.power_limit ? g.power / g.power_limit * 100 : 0)}<span class="v">${isFinite(g.power) ? Math.round(g.power) + (g.power_limit ? ' / ' + Math.round(g.power_limit) : '') + ' W' : '—'}</span></div>` +
      `<div class="kvgrid"><div class="kv"><span class="k">FAN</span><span class="v">${isFinite(g.fan) ? Math.round(g.fan) + '%' : 'N/A'}</span></div>` +
      `<div class="kv"><span class="k">CLOCK</span><span class="v">${isFinite(g.clock) ? Math.round(g.clock) + ' MHZ' : '—'}</span></div></div>`;
  }

  /** Coolant: CPU and GPU temperature first, then up to six sensors in total; battery last. */
  function panelCoolant(d, g, offChip) {
    const cool = $('cool-body');
    if (!cool) return;
    if (!d) { cool.innerHTML = '<div class="nodata">NO TELEMETRY</div>'; chip('cool-chip', offChip[0], offChip[1]); return; }
    const rows = coolantRows(d, g);
    cool.innerHTML = rows.length ? rows.map(([k, v, hi, cr]) =>
      `<div class="kvbar"><span class="k">${Fmt.esc(k)}</span>${bar(v / Math.max(cr, 1) * 100, v >= cr - 5 ? 'crit' : v >= hi ? 'warn' : 'cool')}<span class="v">${Math.round(v)}°C</span></div>`).join('')
      : `<div class="nodata">NO TEMPERATURE SENSORS EXPOSED<small>ON WINDOWS, CPU TEMPERATURES NEED EXTRA TOOLS</small></div>`;
    const hot = rows.length ? Math.max(...rows.map(r => r[1])) : null;
    chip('cool-chip', hot !== null ? 'PEAK ' + Math.round(hot) + '°C' : 'NO SENSORS', hot === null ? 'mute' : hot >= 85 ? 'bad' : hot >= 75 ? 'warn' : 'live');
    if (d.battery) cool.insertAdjacentHTML('beforeend', `<div class="kvbar"><span class="k">BATTERY</span>${bar(d.battery.percent, d.battery.percent < 15 ? 'crit' : '')}<span class="v">${Math.round(d.battery.percent)}%${d.battery.plugged ? ' AC' : ''}</span></div>`);
  }
  /** Temperature rows as [label, current, high, critical]; per-core and duplicate labels skipped. */
  function coolantRows(d, g) {
    const rows = [];
    const c = Telemetry.cpuTemp(d);
    if (c) rows.push(['CPU', c.current, c.high || 85, c.critical || 100]);
    if (g && isFinite(g.temp)) rows.push(['GPU', g.temp, 80, 90]);
    const seen = new Set(rows.map(r => r[0]));
    for (const t of d.temps) {
      if (rows.length >= 6) break;
      if (c && t === c) continue;
      const lab = t.chip === 'nvme' ? 'NVME' : String(t.label).toUpperCase();
      if (seen.has(lab) || /^core \d+$/i.test(t.label)) continue;
      seen.add(lab); rows.push([lab, t.current, t.high || 80, t.critical || 100]);
    }
    return rows;
  }

  /** Cargo bays: up to five disks plus disk I/O rates. */
  function panelDisks(d, offChip) {
    const disk = $('disk-body');
    if (!disk) return;
    if (!d) { disk.innerHTML = '<div class="nodata">NO TELEMETRY</div>'; chip('disk-chip', offChip[0], offChip[1]); return; }
    disk.innerHTML = d.disks.slice(0, 5).map(x =>
      `<div class="kvbar"><span class="k">${Fmt.esc(String(x.mount).toUpperCase().slice(0, 14))}</span>${bar(x.percent, sevClass(x.percent, 85, 95))}<span class="v">${fmtPair(x.used, x.total)}</span></div>`).join('') +
      `<div class="kvgrid"><div class="kv"><span class="k">READ</span><span class="v">${fmtRate(d.io.disk_read)}</span></div><div class="kv"><span class="k">WRITE</span><span class="v">${fmtRate(d.io.disk_write)}</span></div></div>`;
    const worst = d.disks.length ? Math.max(...d.disks.map(x => x.percent)) : 0;
    chip('disk-chip', d.disks.length + (d.disks.length === 1 ? ' BAY' : ' BAYS'), worst >= 95 ? 'bad' : worst >= 85 ? 'warn' : 'live');
  }

  /** Plasma conduits: network rates and totals (the graph itself is drawn per frame). */
  function panelNetwork(d, offChip) {
    if (d) {
      setText('net-rx', fmtRate(d.io.net_rx)); setText('net-tx', fmtRate(d.io.net_tx));
      setText('net-trx', fmtBytes(d.net_total.rx)); setText('net-ttx', fmtBytes(d.net_total.tx));
      chip('net-chip', 'FLOW ACTIVE', 'live');
    } else { ['net-rx', 'net-tx', 'net-trx', 'net-ttx'].forEach(id => setText(id, '—')); chip('net-chip', offChip[0], offChip[1]); }
  }

  /** Subsystem load: the top seven processes. */
  function panelProcesses(d, offChip) {
    const tb = document.querySelector('#procs tbody');
    if (!tb) return;
    tb.innerHTML = d ? d.processes.slice(0, 7).map(p =>
      `<tr><td>${Fmt.esc(String(p.name).toUpperCase().slice(0, 22))}</td><td>${p.cpu.toFixed(1)}%</td><td>${fmtBytes(p.mem, 0)}</td></tr>`).join('')
      : '<tr><td colspan="3" class="nodata-td">NO TELEMETRY</td></tr>';
    chip('proc-chip', d ? 'TOP ' + Math.min(7, d.processes.length) : offChip[0], d ? 'live' : offChip[1]);
  }

  function drawRing(p, swap, online) {
    const cv = $('memring'); if (!cv) return;
    const { ctx, w, h } = fitCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const R = Math.min(w, h) / 2 - 8, cx = w / 2, cy = h / 2;
    const a0 = Math.PI * .75, span = Math.PI * 1.5;
    const col = loadColor(clamp(p / 100));
    ctx.lineCap = 'round';
    ctx.lineWidth = R * .16; ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, a0 + span); ctx.stroke();
    if (online) { ctx.strokeStyle = rgba(col, 1); ctx.shadowColor = rgba(col, .8); ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(cx, cy, R, a0, a0 + span * clamp(p / 100)); ctx.stroke(); ctx.shadowBlur = 0; }
    ctx.lineWidth = R * .07; ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.beginPath(); ctx.arc(cx, cy, R * .78, a0, a0 + span); ctx.stroke();
    if (online && swap > 0) { ctx.strokeStyle = 'rgba(198,156,242,.9)'; ctx.beginPath(); ctx.arc(cx, cy, R * .78, a0, a0 + span * clamp(swap / 100)); ctx.stroke(); }
    ctx.lineCap = 'butt';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `600 ${R * .42}px ${FONT}`; ctx.fillStyle = online ? rgba(col, 1) : 'rgba(159,179,255,.5)';
    ctx.fillText(online ? Math.round(p) + '%' : '—', cx, cy - R * .02);
    ctx.font = `${R * .15}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.8)'; ctx.fillText('FIELD LOAD', cx, cy + R * .36);
  }

  global.Engineering = { init, show, hide, frame, setMode, title: 'ENGINEERING', code: 'ENG 03' };
})(window);
