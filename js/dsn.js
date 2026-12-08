/* NASA Deep Space Network "DSN Now" feed: fetch (direct, or via the optional local helper) and parse. */
(function (global) {
  'use strict';
  const DIRECT = 'https://eyes.nasa.gov/dsn/data/dsn.xml';
  const DIRECT_CFG = 'https://eyes.nasa.gov/dsn/config.xml';
  // The helper's relay is same-origin when the display is served by the helper; a file:// page can't use it.
  const SERVED = /^https?:$/.test(location.protocol);

  const STATIONS = {
    gdscc: { name: 'GOLDSTONE', country: 'USA', lat: 35.4267, lon: -116.89, tz: 'America/Los_Angeles' },
    mdscc: { name: 'MADRID', country: 'SPAIN', lat: 40.4314, lon: -4.2481, tz: 'Europe/Madrid' },
    cdscc: { name: 'CANBERRA', country: 'AUSTRALIA', lat: -35.4014, lon: 148.9817, tz: 'Australia/Sydney' },
  };
  const BIG_DISHES = new Set(['DSS14', 'DSS43', 'DSS63']);   // the three 70 m antennas

  // Spacecraft codes as they appear in the feed -> [name, description]. NASA's config.xml (when
  // reachable) adds more; anything unknown is shown by its code.
  const NAMES = {
    VGR1: ['VOYAGER 1', 'INTERSTELLAR PROBE · 1977'], VGR2: ['VOYAGER 2', 'INTERSTELLAR PROBE · 1977'],
    NHPC: ['NEW HORIZONS', 'KUIPER BELT PROBE'], JWST: ['JAMES WEBB', 'SPACE TELESCOPE · SUN–EARTH L2'],
    M20: ['PERSEVERANCE', 'MARS ROVER'], MSL: ['CURIOSITY', 'MARS ROVER'], MRO: ['MARS RECON ORBITER', 'MARS ORBITER'],
    MVN: ['MAVEN', 'MARS ORBITER'], ODY: ['MARS ODYSSEY', 'MARS ORBITER'], MEX: ['MARS EXPRESS', 'ESA MARS ORBITER'],
    TGO: ['TRACE GAS ORBITER', 'ESA MARS ORBITER'], EMM: ['HOPE', 'UAE MARS ORBITER'], JNO: ['JUNO', 'JUPITER ORBITER'],
    EURC: ['EUROPA CLIPPER', 'EN ROUTE TO JUPITER'], ECM: ['EUROPA CLIPPER', 'EN ROUTE TO JUPITER'], JUCE: ['JUICE', 'ESA · EN ROUTE TO JUPITER'],
    JUICE: ['JUICE', 'ESA · EN ROUTE TO JUPITER'], PSYC: ['PSYCHE', 'ASTEROID MISSION'], LUCY: ['LUCY', 'TROJAN ASTEROID MISSION'],
    ORX: ['OSIRIS-APEX', 'ASTEROID MISSION'], ORXA: ['OSIRIS-APEX', 'ASTEROID MISSION'], SPP: ['PARKER SOLAR PROBE', 'SOLAR PROBE'],
    PSP: ['PARKER SOLAR PROBE', 'SOLAR PROBE'], SOHO: ['SOHO', 'SOLAR OBSERVATORY · L1'], ACE: ['ACE', 'SOLAR WIND MONITOR · L1'],
    WIND: ['WIND', 'SOLAR WIND MONITOR · L1'], STA: ['STEREO-A', 'SOLAR OBSERVATORY'], SOLO: ['SOLAR ORBITER', 'ESA SOLAR PROBE'],
    BEPI: ['BEPICOLOMBO', 'EN ROUTE TO MERCURY'], LRO: ['LUNAR RECON ORBITER', 'LUNAR ORBITER'], KPLO: ['DANURI', 'KOREAN LUNAR ORBITER'],
    CH2: ['CHANDRAYAAN-2', 'INDIAN LUNAR ORBITER'], CAPS: ['CAPSTONE', 'LUNAR CUBESAT'], THB: ['ARTEMIS P1', 'LUNAR ORBIT'],
    THC: ['ARTEMIS P2', 'LUNAR ORBIT'], TESS: ['TESS', 'EXOPLANET SURVEY'], CHDR: ['CHANDRA', 'X-RAY OBSERVATORY'],
    EUCL: ['EUCLID', 'ESA TELESCOPE · L2'], GAIA: ['GAIA', 'ESA ASTROMETRY · L2'], HYB2: ['HAYABUSA2', 'JAXA ASTEROID MISSION'],
    DSCO: ['DSCOVR', 'EARTH OBSERVATORY · L1'], MMS1: ['MMS', 'MAGNETOSPHERE MISSION'], ORION: ['ORION', 'ARTEMIS CREW VEHICLE'],
    EM2: ['ORION', 'ARTEMIS II'], ART2: ['ORION', 'ARTEMIS II'], PUNC: ['PUNCH', 'SOLAR MISSION'], IMAP: ['IMAP', 'HELIOSPHERE · L1'],
    SPHX: ['SPHEREX', 'ALL-SKY SURVEY'], ESCP: ['ESCAPADE', 'MARS MISSION'], LGRA: ['LUNAR GATEWAY', 'LUNAR STATION'],
    HERA: ['HERA', 'ESA ASTEROID MISSION'], NSYT: ['INSIGHT', 'MARS LANDER (ENDED)'], DART: ['DART', 'PLANETARY DEFENSE'],
  };
  const IGNORE = new Set(['DSN', 'TEST', 'DSS', 'NONE', '']);
  const configNames = {};

  const S = { route: null, status: 'wait', data: null, at: 0, error: null };

  async function fetchText(url, ms) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms || 9000);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
    finally { clearTimeout(to); }
  }

  /** Try NASA directly; if the browser blocks it, use the local helper's fixed relay. Remembers what worked. */
  async function load(path, direct) {
    const order = !SERVED ? ['direct'] : S.route === 'direct' ? ['direct', 'helper'] : ['helper', 'direct'];
    let lastErr;
    for (const r of order) {
      if (r === 'helper' && !OPS.settings.helper) continue;
      try {
        const txt = await fetchText(r === 'direct' ? direct + (path === '/dsn.xml' ? '?r=' + Date.now() : '') : path);
        if (path === '/dsn.xml') S.route = r;
        return txt;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('unavailable');
  }

  const num = v => { const n = parseFloat(v); return isFinite(n) && n >= 0 ? n : NaN; };
  const attr = (el, ...names) => { for (const n of names) { const v = el.getAttribute(n); if (v !== null) return v; } return null; };

  function band(freqRaw) {
    let f = num(freqRaw); if (!isFinite(f) || f === 0) return '';
    if (f < 1e6) f *= 1e6;          // uplink frequencies are reported in MHz, downlink in Hz
    const g = f / 1e9;
    return g < 3 ? 'S' : g < 12 ? 'X' : g < 20 ? 'KU' : g < 40 ? 'KA' : '';
  }

  // eslint-disable-next-line complexity -- older function (CC 27), split it when it is next changed
  function parse(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('bad XML');
    const root = doc.documentElement, stations = [];
    let cur = null;
    for (const el of Array.from(root.children)) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'station') {
        const id = (attr(el, 'name') || '').toLowerCase();
        cur = Object.assign({ id, friendly: attr(el, 'friendlyName'), dishes: [] }, STATIONS[id] || { name: (attr(el, 'friendlyName') || id).toUpperCase() });
        stations.push(cur);
      } else if (tag === 'dish' && cur) {
        const name = attr(el, 'name') || '?';
        const dish = {
          name, label: name.replace(/^DSS(\d+)/i, 'DSS-$1'), big: BIG_DISHES.has(name.toUpperCase()),
          az: num(attr(el, 'azimuthAngle')), el: num(attr(el, 'elevationAngle')), wind: num(attr(el, 'windSpeed')),
          activity: (attr(el, 'activity') || '').toUpperCase(), array: attr(el, 'isArray') === 'true', ddor: attr(el, 'isDDOR') === 'true', mspa: attr(el, 'isMSPA') === 'true',
          up: [], down: [], targets: [],
        };
        for (const c of Array.from(el.children)) {
          const t = c.tagName.toLowerCase();
          if (t === 'upsignal' || t === 'downsignal') {
            const sc = (attr(c, 'spacecraft') || '').toUpperCase();
            if (IGNORE.has(sc)) continue;
            dish[t === 'upsignal' ? 'up' : 'down'].push({ sc, active: attr(c, 'active') === 'true', type: (attr(c, 'signalType') || '').toLowerCase(),
              rate: num(attr(c, 'dataRate')), band: band(attr(c, 'frequency')), power: parseFloat(attr(c, 'power')) });
          } else if (t === 'target') {
            const sc = (attr(c, 'name') || '').toUpperCase();
            if (IGNORE.has(sc)) continue;
            dish.targets.push({ sc, range: num(attr(c, 'downlegRange')) || num(attr(c, 'uplegRange')), rtlt: num(attr(c, 'rtlt')) });
          }
        }
        cur.dishes.push(dish);
      }
    }
    if (!stations.length) throw new Error('no stations in feed');
    // one row per dish ↔ spacecraft connection
    const links = [];
    for (const st of stations) for (const d of st.dishes) {
      const ids = new Set([...d.targets.map(t => t.sc), ...d.down.map(s => s.sc), ...d.up.map(s => s.sc)]);
      for (const sc of ids) {
        const tgt = d.targets.find(t => t.sc === sc) || {};
        const dn = d.down.filter(s => s.sc === sc && s.active), up = d.up.filter(s => s.sc === sc && s.active);
        const best = arr => arr.reduce((a, b) => (isFinite(b.rate) && (!a || b.rate > a.rate)) ? b : a, null) || arr[0] || null;
        links.push({ station: st.name, stationId: st.id, dish: d.label, big: d.big, sc, name: nameOf(sc), desc: descOf(sc),
          down: best(dn), up: best(up), range: tgt.range, rtlt: tgt.rtlt, activity: d.activity });
      }
    }
    return { stations, links, at: Date.now() };
  }

  const nameOf = sc => (NAMES[sc] && NAMES[sc][0]) || configNames[sc] || sc;
  const descOf = sc => (NAMES[sc] && NAMES[sc][1]) || '';

  async function loadConfig() {
    try {
      const doc = new DOMParser().parseFromString(await load('/dsn-config.xml', DIRECT_CFG), 'application/xml');
      for (const el of Array.from(doc.getElementsByTagName('spacecraft'))) {
        const code = (el.getAttribute('name') || '').toUpperCase(), fn = el.getAttribute('friendlyName');
        if (code && fn) configNames[code] = fn.toUpperCase();
      }
    } catch { /* bundled names are enough */ }
  }

  async function poll() {
    try {
      S.data = parse(await load('/dsn.xml', DIRECT));
      S.status = 'ok'; S.at = Date.now(); S.error = null;
      if (!S.configTried) { S.configTried = true; loadConfig(); }
    } catch (e) { S.status = 'err'; S.error = e.message; }
    return S;
  }

  global.DSN = Object.assign(S, { poll, parse, STATIONS, nameOf, band, served: SERVED });
})(window);
