/* Stellar Ops — screen 06: COMMS. Live NASA Deep Space Network activity. */
(function (global) {
  'use strict';
  /** @type {(id: string) => any} element lookup (the DOM types are not checked) */
  const $ = id => document.getElementById(id);
  const FONT = "Antonio, 'Arial Narrow', 'Roboto Condensed', sans-serif";
  const AU_KM = 149597870.7, LS_KM = 299792.458;
  const DOWN = '#63d2ff', UP = '#ff9c3d';

  const S = { active: false, mode: 'calm', timer: null, prevKeys: null, log: [], cache: null, cacheKey: '', beams: [], lastT: 0 };

  /* ---------------- formatting ---------------- */
  function fmtRate(bps) {
    if (!isFinite(bps) || bps <= 0) return '—';
    if (bps < 1e3) return Math.round(bps) + ' B/S';
    if (bps < 1e6) return (bps / 1e3).toFixed(bps < 1e4 ? 1 : 0) + ' KB/S';
    return (bps / 1e6).toFixed(bps < 1e7 ? 2 : 1) + ' MB/S';
  }
  function fmtRange(km) {
    if (!isFinite(km) || km <= 0) return '—';
    if (km < 1e6) return Fmt.num(Math.round(km)) + ' KM';
    if (km < 3e7) return (km / 1e6).toFixed(2) + ' M KM';
    return (km / AU_KM).toFixed(km / AU_KM < 10 ? 3 : 1) + ' AU';
  }
  function fmtLT(sec) {   // one-way light time
    if (!isFinite(sec) || sec <= 0) return '—';
    if (sec < 120) return sec.toFixed(1) + ' S';
    if (sec < 7200) return (sec / 60).toFixed(1) + ' MIN';
    return (sec / 3600).toFixed(1) + ' H';
  }
  const oneWay = l => isFinite(l.rtlt) && l.rtlt > 0 ? l.rtlt / 2 : isFinite(l.range) ? l.range / LS_KM : NaN;

  function stationClock(st, now) {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: st.tz, hour: '2-digit', minute: '2-digit', hour12: OPS.settings.clock === '12' }).format(now).toUpperCase(); }
    catch { return '—'; }
  }

  /* ---------------- lifecycle ---------------- */
  function init() {}
  function show() { S.active = true; S.cacheKey = ''; tick(); }
  function hide() { S.active = false; clearTimeout(S.timer); }
  function setMode(m) { S.mode = m; }
  function resize() { S.cacheKey = ''; }

  async function tick() {
    clearTimeout(S.timer);
    if (!S.active || S.busy) return;           // one poll at a time
    S.busy = true;
    if (OPS.settings.feeds) {
      const had = DSN.status;
      const snap = await DSN.poll().then(() => DSN.status === 'ok' ? DSN.data : null);
      if (snap) diffLinks(snap);
      if (DSN.status !== had && DSN.status === 'ok') OPS.log('COMMS', `DEEP SPACE NETWORK LINK ESTABLISHED · ${DSN.route === 'helper' ? 'VIA LOCAL HELPER' : 'DIRECT'}`);
      if (DSN.status !== had && DSN.status === 'err' && had === 'ok') OPS.log('COMMS', 'DEEP SPACE NETWORK FEED LOST');
    }
    S.busy = false;
    renderPanels();
    S.cacheKey = '';
    if (S.active) S.timer = setTimeout(tick, OPS.settings.power === 'low' ? 15000 : 5000);
  }

  // Compare with the previous snapshot to log acquisitions and losses of signal.
  function diffLinks(data) {
    const links = data.links.filter(l => l.down || l.up);
    const keys = new Map(links.map(l => [l.dish + '|' + l.sc, l]));
    if (S.prevKeys) {
      for (const [k, l] of keys) if (!S.prevKeys.has(k)) addLog('AOS', `${l.station} ${l.dish} · ACQUIRED ${l.name}${l.down ? ' · ↓ ' + fmtRate(l.down.rate) : ''}${l.up ? ' · ↑ UPLINK' : ''}`, l);
      for (const [k, l] of S.prevKeys) if (!keys.has(k)) addLog('LOS', `${l.station} ${l.dish} · LOSS OF SIGNAL · ${l.name}`, l);
    } else {
      for (const l of links) addLog('TRK', `${l.station} ${l.dish} · TRACKING ${l.name}${l.down ? ' · ↓ ' + fmtRate(l.down.rate) : ''}`, l, true);
    }
    S.prevKeys = keys;
  }
  function addLog(kind, msg, l, quiet) {
    S.log.unshift({ t: new Date(), kind, msg });
    S.log.length = Math.min(S.log.length, 40);
    if (!quiet && (l.sc === 'VGR1' || l.sc === 'VGR2' || kind === 'AOS' && S.mode === 'busy')) OPS.log('COMMS', 'DSN · ' + msg);
  }

  /* ---------------- hero canvas ---------------- */
  function fitCanvas(cv) {
    const dpr = Math.min(global.devicePixelRatio || 1, OPS.settings.power === 'low' ? 1 : 2);
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return { ctx: cv.getContext('2d'), w: r.width, h: r.height, dpr };
  }

  function drawStatic(w, h, dpr) {
    const c = S.cache || (S.cache = document.createElement('canvas'));
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    S.beams = [];
    const fs = Math.max(11, Math.min(h * .034, w * .0125));
    const data = DSN.data;
    const order = ['gdscc', 'mdscc', 'cdscc'];
    const stations = order.map(id => (data && data.stations.find(s => s.id === id)) || Object.assign({ id, dishes: [] }, DSN.STATIONS[id]));
    const colW = w / 3, groundY = h * .74, labelY = h * .2, now = new Date();
    stations.forEach((st, i) => {
      const x0 = i * colW, cx = x0 + colW / 2;
      // separators and header
      if (i) { ctx.strokeStyle = 'rgba(159,179,255,.12)'; ctx.beginPath(); ctx.moveTo(x0, fs); ctx.lineTo(x0, h - fs); ctx.stroke(); }
      const sun = Astro.sunState(now, st.lat, st.lon).alt, day = sun > -0.833;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.font = `600 ${fs * 1.5}px ${FONT}`; ctx.fillStyle = '#ffc08a'; ctx.fillText(st.name, cx, fs * .4);
      ctx.font = `${fs * .85}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.8)';
      ctx.fillText(`${st.country} · ${stationClock(st, now)} LOCAL · ${day ? 'DAY' : 'NIGHT'}`, cx, fs * 2.1);
      // ground
      ctx.strokeStyle = 'rgba(255,156,61,.45)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x0 + fs, groundY); ctx.lineTo(x0 + colW - fs, groundY); ctx.stroke();
      const dishes = st.dishes.length ? st.dishes : [];
      if (!dishes.length) {
        ctx.font = `${fs}px ${FONT}`; ctx.fillStyle = 'rgba(108,101,132,.9)'; ctx.textBaseline = 'middle';
        ctx.fillText(data ? 'NO ANTENNAS REPORTING' : DSN.status === 'err' ? 'NO SIGNAL' : 'ACQUIRING', cx, h * .5);
        return;
      }
      const slot = (colW - fs * 2) / dishes.length;
      // eslint-disable-next-line complexity -- older function (CC 26), split it when it is next changed
      dishes.forEach((d, k) => {
        const dx = x0 + fs + slot * (k + .5);
        const links = data.links.filter(l => l.dish === d.label && (l.down || l.up || true));
        const live = links.filter(l => l.down || l.up);
        const r = (d.big ? 1.35 : 1) * Math.min(slot * .32, fs * 2.4);
        drawDish(ctx, dx, groundY, r, isFinite(d.el) ? d.el : 90, (d.az || 0) > 180, live.length ? '#ffc08a' : 'rgba(159,179,255,.45)');
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.font = `600 ${fs * .9}px ${FONT}`; ctx.fillStyle = live.length ? '#ffd3a3' : 'rgba(159,179,255,.6)';
        ctx.fillText(d.label + (d.big ? ' · 70M' : ''), dx, groundY + fs * .5);
        ctx.font = `${fs * .75}px ${FONT}`; ctx.fillStyle = 'rgba(159,179,255,.7)';
        ctx.fillText(isFinite(d.el) ? `EL ${Math.round(d.el)}° · AZ ${Math.round(d.az)}°` : '—', dx, groundY + fs * 1.6);
        if (d.array || d.ddor) { ctx.fillStyle = '#c69cf2'; ctx.fillText(d.array ? 'ARRAYED' : 'DELTA-DOR', dx, groundY + fs * 2.6); }
        // target label + beam
        const tgt = links[0];
        if (!tgt) { ctx.font = `${fs * .75}px ${FONT}`; ctx.fillStyle = 'rgba(108,101,132,.9)'; ctx.fillText('IDLE', dx, labelY + fs * .6); return; }
        const tx = dx, ty = labelY + fs * 2.9;
        ctx.textBaseline = 'top'; ctx.font = `600 ${fs * .95}px ${FONT}`; ctx.fillStyle = live.length ? '#ffcf4a' : 'rgba(159,179,255,.7)';
        ctx.fillText(fitText(ctx, tgt.name, slot - 6), tx, labelY);
        ctx.font = `${fs * .75}px ${FONT}`;
        const dn = tgt.down, up = tgt.up;
        ctx.fillStyle = DOWN; ctx.fillText(dn ? `↓ ${fmtRate(dn.rate)}${dn.band ? ' · ' + dn.band : ''}` : '↓ —', tx, labelY + fs * 1.15);
        ctx.fillStyle = up ? UP : 'rgba(108,101,132,.9)'; ctx.fillText(up ? `↑ ${up.type === 'carrier' ? 'CARRIER' : fmtRate(up.rate)}${up.band ? ' · ' + up.band : ''}` : '↑ —', tx, labelY + fs * 2);
        const top = dishTop(dx, groundY, r, isFinite(d.el) ? d.el : 90, (d.az || 0) > 180);
        ctx.strokeStyle = live.length ? 'rgba(255,192,138,.25)' : 'rgba(159,179,255,.12)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(tx, ty + fs * .2); ctx.stroke(); ctx.setLineDash([]);
        if (live.length) S.beams.push({ x0: top[0], y0: top[1], x1: tx, y1: ty + fs * .2, down: !!dn, up: !!up, rate: dn ? dn.rate : up ? up.rate : 1, seed: k + i * 7 });
        if (links.length > 1) { ctx.fillStyle = 'rgba(198,156,242,.85)'; ctx.fillText(`+${links.length - 1} MORE`, tx, labelY + fs * 2.85); }
      });
    });
    // legend
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.font = `${fs * .8}px ${FONT}`;
    ctx.fillStyle = DOWN; ctx.fillText('● DOWNLINK', fs, h - fs * .3);
    ctx.fillStyle = UP; ctx.fillText('● UPLINK', fs * 7.5, h - fs * .3);
    ctx.fillStyle = 'rgba(159,179,255,.6)'; ctx.textAlign = 'right';
    ctx.fillText(DSN.at ? `NASA DSN NOW · ${Fmt.time(new Date(DSN.at), true)}` : 'NASA DSN NOW', w - fs, h - fs * .3);
  }
  function fitText(ctx, t, max) { t = String(t); if (ctx.measureText(t).width <= max) return t; while (t.length > 3 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; }

  // Dish glyph: pedestal plus a reflector tilted to the real elevation, mirrored by azimuth half.
  // Dish glyph: base, post and a reflector whose axis points at the real elevation (mirrored for
  // azimuths in the western half so the dishes don't all lean the same way).
  const hubY = (gy, r) => gy - r * .95;
  const tiltOf = (elev, mirror) => (90 - Math.max(0, Math.min(90, elev))) * Math.PI / 180 * (mirror ? -1 : 1);
  function drawDish(ctx, x, gy, r, elev, mirror, color) {
    const hy = hubY(gy, r), tilt = tiltOf(elev, mirror);
    ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - r * .5, gy); ctx.lineTo(x - r * .22, gy - r * .32); ctx.lineTo(x + r * .22, gy - r * .32); ctx.lineTo(x + r * .5, gy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, gy - r * .32); ctx.lineTo(x, hy); ctx.stroke();
    ctx.save(); ctx.translate(x, hy); ctx.rotate(tilt);
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-r, -r * .32); ctx.quadraticCurveTo(0, r * .3, r, -r * .32); ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-r * .62, -r * .12); ctx.lineTo(0, -r * .78); ctx.lineTo(r * .62, -r * .12); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, -r * .8, Math.max(1.6, r * .08), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function dishTop(x, gy, r, elev, mirror) {
    const tilt = tiltOf(elev, mirror), hy = hubY(gy, r);
    return [x + Math.sin(tilt) * r * .8, hy - Math.cos(tilt) * r * .8];
  }

  function frame(now) {
    if (!S.active) return;
    const cv = $('dsn-cv'); if (!cv) return;
    const { ctx, w, h, dpr } = fitCanvas(cv);
    const key = w + 'x' + h + 'x' + dpr;
    if (S.cacheKey !== key) { drawStatic(w, h, dpr); S.cacheKey = key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(S.cache, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // data packets travelling along each active beam; faster links move faster (log scale)
    const t = now / 1000;
    for (const b of S.beams) {
      const speed = .12 + Math.min(.5, Math.log10(Math.max(10, b.rate)) * .06) * (S.mode === 'busy' ? 1.6 : 1);
      const n = OPS.settings.power === 'low' ? 2 : 4;
      for (let k = 0; k < n; k++) {
        const ph = (t * speed + k / n + b.seed * .13) % 1;
        if (b.down) dot(ctx, b.x1 + (b.x0 - b.x1) * ph, b.y1 + (b.y0 - b.y1) * ph, DOWN);
        if (b.up) dot(ctx, b.x0 + (b.x1 - b.x0) * ((ph + .5) % 1), b.y0 + (b.y1 - b.y0) * ((ph + .5) % 1), UP);
      }
    }
  }
  function dot(ctx, x, y, c) { ctx.fillStyle = c; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }

  /* ---------------- side panels ---------------- */
  function chip(id, text, cls) { const el = $(id); if (el) { el.textContent = text; el.className = 'pc' + (cls ? ' ' + cls : ''); } }
  function setText(id, t) { const el = $(id); if (el && el.textContent !== t) el.textContent = t; }

  // eslint-disable-next-line complexity -- older function (CC 28), split it when it is next changed
  function renderPanels() {
    const d = DSN.data, feeds = OPS.settings.feeds;
    const st = !feeds ? ['FEEDS OFF', 'mute'] : DSN.status === 'ok' ? [DSN.route === 'helper' ? 'LIVE · VIA HELPER' : 'LIVE', 'live'] : DSN.status === 'err' ? ['NO SIGNAL', 'bad'] : ['ACQUIRING', ''];
    chip('dsn-chip', st[0], st[1]);
    const nos = $('dsn-nosig');
    if (nos) nos.hidden = !(feeds && DSN.status === 'err' && !d);
    setText('dsn-nosig-hint', DSN.served
      ? 'NEITHER THE BROWSER NOR THE LOCAL HELPER COULD REACH NASA · CHECK THE INTERNET CONNECTION'
      : `THE BROWSER MAY BLOCK NASA'S FEED ON A LOCAL FILE · OPEN THE DISPLAY THROUGH THE LOCAL HELPER AT ${Telemetry.HELPER_URL}`);
    // links table
    const tb = document.querySelector('#dsn-links tbody');
    if (tb) {
      const links = d ? d.links.filter(l => l.down || l.up).sort((a, b) => (b.range || 0) - (a.range || 0)) : [];
      tb.innerHTML = links.length ? links.map(l =>
        `<tr><td><b>${esc(l.name)}</b><small>${esc(l.desc || l.sc)}</small></td><td>${esc(l.station.slice(0, 3))} ${esc(l.dish.replace('DSS-', ''))}</td>` +
        `<td class="dn">${l.down ? fmtRate(l.down.rate) : '—'}</td><td class="upr">${l.up ? (l.up.type === 'carrier' ? 'CARR' : fmtRate(l.up.rate)) : '—'}</td>` +
        `<td>${fmtRange(l.range)}<small>${fmtLT(oneWay(l))} LIGHT</small></td></tr>`).join('')
        : `<tr><td colspan="5" class="nodata-td">${!feeds ? 'FEEDS DISABLED' : d ? 'NO ACTIVE LINKS' : 'NO DATA'}</td></tr>`;
      while (tb.children.length > 1 && $('dsn-links-wrap').scrollHeight > $('dsn-links-wrap').clientHeight + 1) tb.lastChild.remove();
      chip('links-chip', d ? links.length + ' ACTIVE' : '—', d ? 'cool' : 'mute');
    }
    // network status
    if (d) {
      const all = d.stations.flatMap(s => s.dishes), busy = all.filter(x => d.links.some(l => l.dish === x.label && (l.down || l.up)));
      const live = d.links.filter(l => l.down || l.up);
      setText('dsn-dishes', `${busy.length} / ${all.length}`);
      setText('dsn-down', String(live.filter(l => l.down).length));
      setText('dsn-up', String(live.filter(l => l.up).length));
      setText('dsn-total', fmtRate(live.reduce((a, l) => a + (l.down && isFinite(l.down.rate) ? l.down.rate : 0), 0)));
      const far = live.filter(l => isFinite(l.range)).sort((a, b) => b.range - a.range)[0];
      setText('dsn-far', far ? far.name : '—');
      setText('dsn-far-d', far ? `${fmtRange(far.range)} · LIGHT ${fmtLT(oneWay(far))} ONE-WAY` : '—');
      setText('dsn-age', DSN.at ? 'UPDATED ' + Math.max(0, Math.round((Date.now() - DSN.at) / 1000)) + ' S AGO' : '—');
    }
    const sun = $('dsn-sun');
    if (sun) sun.innerHTML = Object.values(DSN.STATIONS).map(s => {
      const a = Astro.sunState(new Date(), s.lat, s.lon).alt;
      return `<span class="${a > -0.833 ? 'day' : 'night'}">${s.name} ${a > -0.833 ? '☀' : '☾'} ${stationClock(s, new Date())}</span>`;
    }).join('');
    // comms log
    const ol = $('dsn-log');
    if (ol) {
      ol.innerHTML = S.log.length ? S.log.map(e => `<li class="${e.kind.toLowerCase()}"><span>${Fmt.time(e.t, true)}</span><b>${e.kind}</b><em>${esc(e.msg)}</em></li>`).join('')
        : `<li class="none">${feeds ? 'AWAITING TRAFFIC' : 'FEEDS DISABLED'}</li>`;
      while (ol.children.length > 1 && ol.scrollHeight > ol.clientHeight + 1) ol.lastChild.remove();
    }
  }
  const esc = s => Fmt.esc(s);

  global.Comms = { init, show, hide, frame, setMode, resize, title: 'COMMS', code: 'COM 06', state: S, _fmt: { fmtRate, fmtRange, fmtLT } };
})(window);
