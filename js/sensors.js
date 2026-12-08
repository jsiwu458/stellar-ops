/* Stellar Ops — screen 04: LONG RANGE SENSORS (live solar observatory).
 * Images: NASA SDO (AIA/HMI) and SOHO LASCO. Data: NOAA SWPC. All public, no keys.
 */
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);
  const FONT = "Antonio, 'Arial Narrow', 'Roboto Condensed', sans-serif";
  const MIN = 60e3;

  const CHANNELS = [
    { id: '0171', name: 'AIA 171 Å', temp: '≈ 600,000 K', what: 'QUIET CORONA · CORONAL LOOPS', color: '#ffcf4a' },
    { id: '0193', name: 'AIA 193 Å', temp: '≈ 1.2 MILLION K', what: 'CORONA · CORONAL HOLES', color: '#e0a46c' },
    { id: '0304', name: 'AIA 304 Å', temp: '≈ 50,000 K', what: 'CHROMOSPHERE · PROMINENCES', color: '#ff5a4f' },
    { id: 'HMIIC', name: 'HMI CONTINUUM', temp: '≈ 5,800 K', what: 'PHOTOSPHERE · SUNSPOTS', color: '#ff9c3d' },
  ];
  const sdoUrl = (id, size) => `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_${size}_${id}.jpg`;
  const lascoUrl = size => `https://soho.nascom.nasa.gov/data/realtime/c3/${size}/latest.jpg`;
  const auroraUrl = south => `https://services.swpc.noaa.gov/images/animations/ovation/${south ? 'south' : 'north'}/latest.jpg`;

  const S = {
    active: false, mode: 'calm', ch: 0, chAt: 0,
    data: { xray: null, protons: null, flares: null, scales: null, cycle: null, aurora: null },
    at: {}, status: {}, imgAt: 0,
  };
  const INTERVALS = { xray: 10 * MIN, protons: 15 * MIN, flares: 15 * MIN, scales: 15 * MIN, cycle: 6 * 60 * MIN, aurora: 30 * MIN };
  const low = () => OPS.settings.power === 'low';
  const bust = () => '?t=' + Math.floor(Date.now() / (10 * MIN));   // browser cache works within a 10-minute window

  /* ---------------- lifecycle ---------------- */
  function init() {
    const stage = $('sun-stage');
    if (stage) stage.insertAdjacentHTML('afterbegin', CHANNELS.map((c, i) => `<img data-i="${i}" alt="" class="${i === 0 ? 'on' : ''}">`).join(''));
    stage && stage.querySelectorAll('img').forEach(img => {
      img.onload = () => { img.dataset.ok = '1'; img.dataset.loaded = Date.now(); paintSunCaption(); };
      img.onerror = () => { img.dataset.ok = '0'; paintSunCaption(); };
    });
    for (const [id, url] of /** @type {[string, () => string][]} */ ([['corona-img', () => lascoUrl(low() ? 512 : 1024)], ['aurora-img', () => auroraUrl(OPS.settings.lat < 0)]])) {
      const img = $(id); if (!img) continue;
      img.onload = () => { img.dataset.ok = '1'; img.dataset.loaded = Date.now(); img.parentElement.classList.remove('nosig'); updateImageMeta(); };
      img.onerror = () => { img.dataset.ok = '0'; img.parentElement.classList.add('nosig'); updateImageMeta(); };
      img._url = url;
    }
  }

  function show() { S.active = true; refreshImages(false); poll(true); renderAll(); }
  function hide() { S.active = false; }
  function setMode(m) { S.mode = m; }

  function refreshImages(force) {
    if (!OPS.settings.feeds) return;
    if (!force && Date.now() - S.imgAt < 15 * MIN && S.imgAt) return;
    S.imgAt = Date.now();
    const size = low() ? 512 : 1024;
    /** @type {NodeListOf<HTMLImageElement>} */ (document.querySelectorAll('#sun-stage img')).forEach(img => { img.src = sdoUrl(CHANNELS[+img.dataset.i].id, size) + bust(); });
    for (const id of ['corona-img', 'aurora-img']) { const img = $(id); if (img) img.src = img._url() + bust(); }
  }

  /* ---------------- data polling (only while the screen is shown) ---------------- */
  async function poll(initial) {
    if (!S.active) return;
    if (!OPS.settings.feeds) { renderAll(); return; }
    const jobs = {
      xray: () => Feeds.xrays(), protons: () => Feeds.protons(), flares: () => Feeds.flares7d(),
      scales: () => Feeds.scales(), cycle: () => Feeds.solarCycle(), aurora: () => Feeds.auroraAt(OPS.settings.lat, OPS.settings.lon),
    };
    await Promise.all(Object.entries(jobs).map(async ([k, fn]) => {
      if (S.at[k] && Date.now() - S.at[k] < INTERVALS[k]) return;
      S.at[k] = Date.now();
      try { S.data[k] = await fn(); S.status[k] = 'ok'; }
      catch { S.status[k] = 'err'; if (!S.data[k]) S.at[k] = Date.now() - INTERVALS[k] + 2 * MIN; }   // retry sooner
    }));
    renderAll();
    if (initial) OPS.log('SENSORS', 'LONG RANGE SENSORS · SOLAR OBSERVATORY LINK ' + (S.status.xray === 'ok' ? 'ESTABLISHED' : 'DEGRADED'));
  }

  /* ---------------- per-frame (cheap): channel cycling + countdowns ---------------- */
  let lastPanel = 0;
  function frame(now) {
    if (!S.active) return;
    const period = (S.mode === 'busy' ? 30 : 60) * 1000;
    if (!S.chAt) S.chAt = now;
    if (now - S.chAt > period) { S.chAt = now; nextChannel(); }
    if (now - lastPanel > 1000) {
      lastPanel = now;
      const bar = $('sun-progress'); if (bar) bar.style.transform = `scaleX(${Math.min(1, (now - S.chAt) / period).toFixed(3)})`;
      if (Date.now() - (S.lastPoll || 0) > MIN) { S.lastPoll = Date.now(); poll(false); refreshImages(false); }
    }
  }
  function nextChannel() {
    const imgs = [.../** @type {NodeListOf<HTMLImageElement>} */ (document.querySelectorAll('#sun-stage img'))];
    if (!imgs.length) return;
    for (let k = 1; k <= CHANNELS.length; k++) {           // skip channels whose image failed to load
      const n = (S.ch + k) % CHANNELS.length;
      if (imgs[n].dataset.ok !== '0') { S.ch = n; break; }
    }
    imgs.forEach((im, i) => im.classList.toggle('on', i === S.ch));
    paintSunCaption();
  }

  /* ---------------- rendering ---------------- */
  function renderAll() {
    paintSunCaption(); renderXray(); renderProtons(); renderScales(); renderCycle(); renderFlares(); renderAurora(); updateImageMeta();
  }

  const ago = t => { if (!t) return '—'; const m = Math.round((Date.now() - t) / MIN); return m < 1 ? 'JUST NOW' : m < 120 ? m + ' MIN AGO' : Math.round(m / 60) + ' H AGO'; };
  function chip(id, text, cls) { const el = $(id); if (el) { el.textContent = text; el.className = 'pc' + (cls ? ' ' + cls : ''); } }
  function setText(id, t) { const el = $(id); if (el && el.textContent !== t) el.textContent = t; }
  const feedChip = (id, k, okText) => {
    if (!OPS.settings.feeds) return chip(id, 'FEEDS OFF', 'mute');
    if (S.data[k]) return chip(id, okText, S.status[k] === 'err' ? 'warn' : 'live');
    chip(id, S.status[k] === 'err' ? 'NO SIGNAL' : 'LINKING', S.status[k] === 'err' ? 'bad' : '');
  };

  function paintSunCaption() {
    const c = CHANNELS[S.ch];
    /** @type {HTMLImageElement | null} */
    const img = document.querySelector(`#sun-stage img[data-i="${S.ch}"]`);
    setText('sun-ch', c.name); setText('sun-temp', c.temp); setText('sun-what', c.what);
    const el = $('sun-ch'); if (el) el.style.color = c.color;
    const ok = img && img.dataset.ok === '1';
    $('sun-stage') && $('sun-stage').classList.toggle('nosig', !OPS.settings.feeds || (img && img.dataset.ok === '0'));
    chip('sun-chip', !OPS.settings.feeds ? 'FEEDS OFF' : ok ? 'NASA SDO' : img && img.dataset.ok === '0' ? 'NO SIGNAL' : 'LINKING', !OPS.settings.feeds ? 'mute' : ok ? 'live' : img && img.dataset.ok === '0' ? 'bad' : '');
    setText('sun-loaded', ok ? 'RECEIVED ' + ago(+img.dataset.loaded) : '—');
    document.querySelectorAll('#sun-dots i').forEach((d, i) => d.classList.toggle('on', i === S.ch));
  }

  function updateImageMeta() {
    for (const [id, chipId, label] of [['corona-img', 'corona-chip', 'SOHO LASCO C3'], ['aurora-img', 'aurora-chip', 'NOAA OVATION']]) {
      const img = $(id); if (!img) continue;
      if (!OPS.settings.feeds) { chip(chipId, 'FEEDS OFF', 'mute'); img.parentElement.classList.add('nosig'); continue; }
      chip(chipId, img.dataset.ok === '1' ? label : img.dataset.ok === '0' ? 'NO SIGNAL' : 'LINKING', img.dataset.ok === '1' ? 'live' : img.dataset.ok === '0' ? 'bad' : '');
    }
    setText('corona-age', $('corona-img') && $('corona-img').dataset.ok === '1' ? 'RECEIVED ' + ago(+$('corona-img').dataset.loaded) : '');
  }

  function fitCanvas(cv) {
    const dpr = Math.min(global.devicePixelRatio || 1, low() ? 1 : 2);
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
    // A canvas keeps its drawing state between redraws: start each one at the default line width,
    // or grid and threshold lines inherit the width of the previous draw's last data series.
    ctx.lineWidth = 1;
    return { ctx, w: r.width, h: r.height };
  }

  /** Generic log-scale time chart. */
  // eslint-disable-next-line complexity -- older function (CC 17), split it when it is next changed
  function logChart(cvId, series, opt) {
    const cv = $(cvId); if (!cv) return;
    const { ctx, w, h } = fitCanvas(cv);
    const fs = Math.max(10, h * .075);
    const L = fs * 2.2, R = 4, T = 4, B = fs * 1.4, pw = w - L - R, ph = h - T - B;
    const lmin = Math.log10(opt.min), lmax = Math.log10(opt.max);
    const now = Date.now(), t0 = now - 24 * 3600e3;
    const X = t => L + (t - t0) / (now - t0) * pw;
    const Y = v => T + (1 - (Math.log10(Math.max(v, opt.min)) - lmin) / (lmax - lmin)) * ph;
    // bands
    for (const b of opt.bands || []) {
      const y0 = Y(b.to), y1 = Y(b.from);
      ctx.fillStyle = b.fill; ctx.fillRect(L, y0, pw, y1 - y0);
      ctx.strokeStyle = 'rgba(159,179,255,.15)'; ctx.beginPath(); ctx.moveTo(L, y1); ctx.lineTo(L + pw, y1); ctx.stroke();
      ctx.font = `600 ${fs}px ${FONT}`; ctx.fillStyle = b.label; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(b.name, L - 5, (y0 + y1) / 2);
    }
    for (const th of opt.thresholds || []) {
      ctx.strokeStyle = th.color; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(L, Y(th.v)); ctx.lineTo(L + pw, Y(th.v)); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = th.color; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(th.name, L + 4, Y(th.v) - 2);
    }
    // time axis
    ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let k = 0; k <= 4; k++) { const tt = t0 + k * 6 * 3600e3; ctx.textAlign = k === 4 ? 'right' : k === 0 ? 'left' : 'center'; ctx.fillText(k === 4 ? 'NOW' : '−' + (24 - k * 6) + 'H', X(tt), T + ph + 3); }
    for (const s of series) {
      if (!s.data || s.data.length < 2) continue;
      ctx.beginPath(); let pen = false;
      for (const p of s.data) { if (p.t < t0) continue; const x = X(p.t), y = Y(p.flux); pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true; }
      ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 1.5; ctx.stroke();
    }
  }

  function renderXray() {
    feedChip('xray-chip', 'xray', 'GOES');
    const d = S.data.xray;
    logChart('xray-cv', d ? [{ data: d.short, color: 'rgba(126,166,255,.55)', width: 1 }, { data: d.long, color: '#ff9c3d', width: 1.8 }] : [], {
      min: 1e-9, max: 1e-3,
      bands: [
        { name: 'A', from: 1e-9, to: 1e-7 * .1, fill: 'rgba(0,0,0,0)', label: 'rgba(159,179,255,.5)' },
        { name: 'B', from: 1e-7, to: 1e-6, fill: 'rgba(126,166,255,.04)', label: 'rgba(159,179,255,.6)' },
        { name: 'C', from: 1e-6, to: 1e-5, fill: 'rgba(111,224,143,.05)', label: '#6fe08f' },
        { name: 'M', from: 1e-5, to: 1e-4, fill: 'rgba(255,207,74,.07)', label: '#ffcf4a' },
        { name: 'X', from: 1e-4, to: 1e-3, fill: 'rgba(255,90,79,.09)', label: '#ff5a4f' },
      ],
    });
    if (d) {
      const cur = d.long[d.long.length - 1], max = d.long.reduce((a, b) => b.flux > a.flux ? b : a, d.long[0]);
      setText('xray-now', Feeds.flareClass(cur.flux)); setText('xray-max', Feeds.flareClass(max.flux) + ' · ' + Fmt.time(max.t));
      const el = $('xray-now'); if (el) el.style.color = classColor(Feeds.flareClass(cur.flux));
    } else { setText('xray-now', '—'); setText('xray-max', '—'); }
  }
  const classColor = c => ({ X: '#ff5a4f', M: '#ffcf4a', C: '#6fe08f' }[String(c)[0]] || '#9fb3ff');

  function renderProtons() {
    feedChip('proton-chip', 'protons', 'GOES');
    const d = S.data.protons;
    logChart('proton-cv', d ? [{ data: d, color: '#c69cf2', width: 1.8 }] : [], {
      min: .01, max: 1e4,
      thresholds: [{ v: 10, name: 'S1 · 10 PFU', color: 'rgba(255,207,74,.7)' }, { v: 1000, name: 'S3', color: 'rgba(255,90,79,.6)' }],
    });
    setText('proton-now', d ? `${d[d.length - 1].flux.toFixed(2)} PFU` : '—');
  }

  // eslint-disable-next-line complexity -- older function (CC 20), split it when it is next changed
  function renderScales() {
    const d = S.data.scales;
    feedChip('scales-chip', 'scales', 'NOAA SWPC');
    for (const k of ['R', 'S', 'G']) {
      const el = $('scale-' + k); if (!el) continue;
      const v = d && isFinite(d[k].scale) ? d[k].scale : null;
      el.querySelector('b').textContent = v === null ? '—' : k + v;
      el.querySelector('small').textContent = v === null ? '' : (d[k].text ? String(d[k].text).toUpperCase() : 'NONE');
      el.className = 'scale lv' + (v === null ? 'x' : Math.min(5, v));
      el.querySelectorAll('i').forEach((s, i) => s.classList.toggle('on', v !== null && i < v));
    }
    const f = d && d.forecast && d.forecast[0];
    setText('prob-m', f && isFinite(f.rMinor) ? f.rMinor + '%' : '—');
    setText('prob-x', f && isFinite(f.rMajor) ? f.rMajor + '%' : '—');
    setText('prob-s', f && isFinite(f.s) ? f.s + '%' : '—');
    setText('prob-g', f && isFinite(f.g) ? (f.g > 0 ? 'G' + f.g : 'NONE') : '—');
  }

  function renderCycle() {
    feedChip('cycle-chip', 'cycle', 'CYCLE 25');
    const cv = $('cycle-cv'); if (!cv) return;
    const { ctx, w, h } = fitCanvas(cv);
    const d = S.data.cycle; if (!d) return;
    const fs = Math.max(10, h * .075);
    const x0 = 2008, x1 = 2032, L = fs * 2, R = 4, T = 4, B = fs * 1.4, pw = w - L - R, ph = h - T - B;
    const obs = d.observed.filter(p => p.x >= x0), pred = d.predicted.filter(p => p.x >= x0 && p.x <= x1);
    const ymax = Math.max(50, ...obs.map(p => p.ssn || 0), ...pred.map(p => p.hi || p.ssn || 0)) * 1.08;
    const X = x => L + (x - x0) / (x1 - x0) * pw, Y = v => T + (1 - v / ymax) * ph;
    ctx.font = `${fs * .9}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let y = 2010; y <= 2030; y += 5) { ctx.fillText(y, X(y), T + ph + 3); ctx.strokeStyle = 'rgba(159,179,255,.08)'; ctx.beginPath(); ctx.moveTo(X(y), T); ctx.lineTo(X(y), T + ph); ctx.stroke(); }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let v = 0; v <= ymax; v += 50) { ctx.fillText(v, L - 4, Y(v)); ctx.strokeStyle = 'rgba(159,179,255,.08)'; ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(L + pw, Y(v)); ctx.stroke(); }
    // cycle 24/25 boundary (minimum Dec 2019)
    ctx.strokeStyle = 'rgba(255,207,74,.35)'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(X(2019.95), T); ctx.lineTo(X(2019.95), T + ph); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgba(255,207,74,.7)'; ctx.fillText('CYCLE 25', X(2020.2), T + 2); ctx.fillText('CYCLE 24', X(2008.3), T + 2);
    // predicted band
    const band = pred.filter(p => isFinite(p.hi) && isFinite(p.lo));
    if (band.length > 1) {
      ctx.beginPath(); band.forEach((p, i) => i ? ctx.lineTo(X(p.x), Y(p.hi)) : ctx.moveTo(X(p.x), Y(p.hi)));
      [...band].reverse().forEach(p => ctx.lineTo(X(p.x), Y(p.lo))); ctx.closePath(); ctx.fillStyle = 'rgba(198,156,242,.15)'; ctx.fill();
    }
    const line = (pts, key, color, width, dash) => {
      ctx.beginPath(); let pen = false;
      for (const p of pts) { if (!isFinite(p[key])) { pen = false; continue; } pen ? ctx.lineTo(X(p.x), Y(p[key])) : ctx.moveTo(X(p.x), Y(p[key])); pen = true; }
      ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); ctx.setLineDash([]);
    };
    line(obs, 'ssn', 'rgba(255,192,138,.45)', 1);
    line(obs, 'smooth', '#ff9c3d', 2.2);
    line(pred, 'ssn', '#c69cf2', 1.6, [5, 4]);
    const last = obs[obs.length - 1];
    if (last) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X(last.x), Y(last.ssn), 3, 0, Math.PI * 2); ctx.fill();
      setText('cycle-now', `${Math.round(last.ssn)} (${Math.floor(last.x)}-${String(Math.round((last.x % 1) * 12 + .5)).padStart(2, '0')})`);
    }
  }

  function renderFlares() {
    feedChip('flares-chip', 'flares', '7 DAYS');
    const ol = $('flare-list'); if (!ol) return;
    const list = (S.data.flares || []).filter(f => /^[CMX]/.test(f.cls)).sort((a, b) => b.max - a.max);
    const big = list.filter(f => /^[MX]/.test(f.cls)).length;
    setText('flares-sum', S.data.flares ? `${list.length} C+ · ${big} M/X` : '—');
    ol.innerHTML = list.length ? list.slice(0, 12).map(f =>
      `<li><b style="color:${classColor(f.cls)}">${Fmt.esc(f.cls)}</b><span>${Fmt.dateShort(f.max)} ${Fmt.time(f.max)}</span><small>${f.begin && f.end ? Math.round((f.end - f.begin) / MIN) + ' MIN' : ''}</small></li>`).join('')
      : `<li class="none">${S.data.flares ? 'NO C-CLASS OR LARGER FLARES IN 7 DAYS' : 'NO DATA'}</li>`;
    while (ol.children.length > 1 && ol.scrollHeight > ol.clientHeight + 1) ol.lastChild.remove();
  }

  function renderAurora() {
    const a = S.data.aurora;
    setText('aurora-local', a ? Math.round(a.prob) + '%' : '—');
    setText('aurora-where', `${OPS.settings.name} · ${Fmt.latlon(OPS.settings.lat, OPS.settings.lon)}`);
  }

  function resize() { if (S.active) renderAll(); }

  global.Sensors = { init, show, hide, frame, setMode, resize, title: 'SENSORS', code: 'LRS 04', state: S };
})(window);
