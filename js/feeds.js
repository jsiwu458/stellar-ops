/* Live data feeds. Every feed is optional; the display degrades gracefully when offline.
 * All requests go directly from your browser to public, key-less APIs:
 *   NOAA SWPC (space weather), wheretheiss.at (ISS position), Open-Meteo (local weather).
 */
(function (global) {
  'use strict';

  async function getJSON(url, timeoutMs = 12000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  // NOAA "products" endpoints have used both array-of-arrays (header row first) and arrays of objects.
  function rows(json) {
    if (!Array.isArray(json) || !json.length) return [];
    if (Array.isArray(json[0])) {
      const head = json[0].map(h => String(h).toLowerCase());
      return json.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
    }
    return json.map(o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v])));
  }
  const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));

  /**
   * Latest solar wind speed (km/s) and magnetic field (Bt, Bz in nT, GSM) from NOAA's summary products.
   * @param {any} speedJson products/summary/solar-wind-speed.json
   * @param {any} magJson products/summary/solar-wind-mag-field.json
   * @returns {{ windSpeed?: number, bz?: number, bt?: number }}
   */
  function solarWind(speedJson, magJson) {
    /** @type {{ windSpeed?: number, bz?: number, bt?: number }} */
    const out = {};
    const s = rows(speedJson).filter(r => !isNaN(num(r.proton_speed ?? r.speed))).pop();
    if (s) out.windSpeed = num(s.proton_speed ?? s.speed);
    const m = rows(magJson).filter(r => !isNaN(num(r.bz_gsm))).pop();
    if (m) { out.bz = num(m.bz_gsm); if (!isNaN(num(m.bt))) out.bt = num(m.bt); }
    return out;
  }

  async function spaceWeather() {
    const base = 'https://services.swpc.noaa.gov';
    // Solar wind: NOAA's summary products hold just the latest real-time value. The former
    // products/solar-wind/*-2-hour.json files answer 404 (noticed December 2026), and the full
    // real-time series (json/rtsw/) are several megabytes per request.
    const [kpRes, speedRes, magRes] = await Promise.allSettled([
      getJSON(base + '/products/noaa-planetary-k-index.json'),
      getJSON(base + '/products/summary/solar-wind-speed.json'),
      getJSON(base + '/products/summary/solar-wind-mag-field.json'),
    ]);
    const out = { ok: false };
    if (kpRes.status === 'fulfilled') {
      const kp = rows(kpRes.value).map(r => ({ t: r.time_tag, kp: num(r.kp ?? r.kp_index) })).filter(r => !isNaN(r.kp));
      if (kp.length) { out.kpHistory = kp.slice(-8); out.kp = kp[kp.length - 1].kp; out.ok = true; }
    }
    Object.assign(out, solarWind(speedRes.status === 'fulfilled' ? speedRes.value : null, magRes.status === 'fulfilled' ? magRes.value : null));
    if (Number.isFinite(out.windSpeed) || Number.isFinite(out.bz)) out.ok = true;
    if (!out.ok) throw new Error('no space weather data');
    return out;
  }

  async function iss() {
    const j = await getJSON('https://api.wheretheiss.at/v1/satellites/25544', 8000);
    return { lat: num(j.latitude), lon: num(j.longitude), altKm: num(j.altitude), velKmh: num(j.velocity),
      visibility: j.visibility, footprintKm: num(j.footprint), t: new Date(num(j.timestamp) * 1000) };
  }

  async function weather(lat, lon) {
    const q = new URLSearchParams({
      latitude: lat.toFixed(2), longitude: lon.toFixed(2),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m,weather_code,visibility',
      hourly: 'cloud_cover', forecast_hours: '12', timezone: 'auto', wind_speed_unit: 'kmh',
    });
    const j = await getJSON('https://api.open-meteo.com/v1/forecast?' + q);
    const c = j.current || {};
    return { temp: num(c.temperature_2m), feels: num(c.apparent_temperature), humidity: num(c.relative_humidity_2m),
      pressure: num(c.pressure_msl), cloud: num(c.cloud_cover), wind: num(c.wind_speed_10m), windDir: num(c.wind_direction_10m),
      code: num(c.weather_code), visibility: num(c.visibility),
      cloudForecast: (j.hourly && j.hourly.cloud_cover) || [] };
  }

  const WMO = {
    0: 'CLEAR', 1: 'MAINLY CLEAR', 2: 'PARTLY CLOUDY', 3: 'OVERCAST', 45: 'FOG', 48: 'RIME FOG',
    51: 'LIGHT DRIZZLE', 53: 'DRIZZLE', 55: 'HEAVY DRIZZLE', 56: 'FREEZING DRIZZLE', 57: 'FREEZING DRIZZLE',
    61: 'LIGHT RAIN', 63: 'RAIN', 65: 'HEAVY RAIN', 66: 'FREEZING RAIN', 67: 'FREEZING RAIN',
    71: 'LIGHT SNOW', 73: 'SNOW', 75: 'HEAVY SNOW', 77: 'SNOW GRAINS', 80: 'RAIN SHOWERS', 81: 'RAIN SHOWERS',
    82: 'VIOLENT SHOWERS', 85: 'SNOW SHOWERS', 86: 'SNOW SHOWERS', 95: 'THUNDERSTORM', 96: 'THUNDERSTORM + HAIL', 99: 'THUNDERSTORM + HAIL',
  };

  /* ---------- solar observatory (screen 04) ---------- */
  const SWPC = 'https://services.swpc.noaa.gov';
  const t = v => new Date(String(v).replace(' ', 'T').replace(/(\d)$/, '$1Z').replace(/ZZ$/, 'Z'));

  /** GOES X-ray flux, last 24 h: { long: [{t, flux}], short: [...] } (long = 0.1–0.8 nm, used for flare class). */
  async function xrays() {
    const j = rows(await getJSON(SWPC + '/json/goes/primary/xrays-1-day.json', 20000));
    const out = { long: [], short: [] };
    for (const r of j) {
      const f = num(r.flux); if (!(f > 0)) continue;
      const e = String(r.energy || '');
      (e.startsWith('0.1') ? out.long : e.startsWith('0.05') ? out.short : []).push({ t: t(r.time_tag), flux: f });
    }
    if (!out.long.length) throw new Error('no x-ray data');
    return out;
  }
  /** GOES >=10 MeV integral proton flux, last 24 h. */
  async function protons() {
    const j = rows(await getJSON(SWPC + '/json/goes/primary/integral-protons-1-day.json', 20000));
    const list = j.filter(r => /^>=\s*10\s*MeV/i.test(String(r.energy || ''))).map(r => ({ t: t(r.time_tag), flux: num(r.flux) })).filter(r => r.flux > 0);
    if (!list.length) throw new Error('no proton data');
    return list;
  }
  const flareOf = r => ({ begin: r.begin_time ? t(r.begin_time) : null, max: r.max_time ? t(r.max_time) : null, end: r.end_time ? t(r.end_time) : null,
    cls: String(r.max_class || r.current_class || r.begin_class || '').trim(), current: String(r.current_class || '').trim() });
  async function flaresLatest() {
    const j = await getJSON(SWPC + '/json/goes/primary/xray-flares-latest.json');
    const list = (Array.isArray(j) ? j : [j]).map(flareOf).filter(f => f.cls);
    return list.length ? list[list.length - 1] : null;
  }
  async function flares7d() {
    const j = await getJSON(SWPC + '/json/goes/primary/xray-flares-7-day.json', 20000);
    return (Array.isArray(j) ? j : []).map(flareOf).filter(f => f.cls && f.max);
  }
  /** NOAA space weather scales: current (0) and the next three days. */
  async function scales() {
    const j = await getJSON(SWPC + '/products/noaa-scales.json');
    const day = k => j[k] || {};
    const sc = o => ({ scale: num(o && o.Scale), text: (o && o.Text) || '' });
    const cur = day('0'), f = ['1', '2', '3'].map(day);
    return {
      R: sc(cur.R), S: sc(cur.S), G: sc(cur.G),
      forecast: f.map(d => ({ date: d.DateStamp, rMinor: num(d.R && d.R.MinorProb), rMajor: num(d.R && d.R.MajorProb), s: num(d.S && d.S.Prob), g: num(d.G && d.G.Scale) })),
    };
  }
  /** Monthly sunspot numbers (observed + NOAA prediction). */
  async function solarCycle() {
    const [obs, pred] = await Promise.all([
      getJSON(SWPC + '/json/solar-cycle/observed-solar-cycle-indices.json', 30000),
      getJSON(SWPC + '/json/solar-cycle/predicted-solar-cycle.json', 30000).catch(() => []),
    ]);
    const ym = s => { const [y, m] = String(s).split('-').map(Number); return y + (m - 0.5) / 12; };
    const g = (r, ...k) => { for (const x of k) if (r[x] !== undefined && r[x] !== null && num(r[x]) >= 0) return num(r[x]); return NaN; };
    return {
      observed: obs.map(r => ({ x: ym(r['time-tag']), ssn: g(r, 'ssn'), smooth: g(r, 'smoothed_ssn') })).filter(r => isFinite(r.x)),
      predicted: pred.map(r => ({ x: ym(r['time-tag']), ssn: g(r, 'predicted_ssn'), hi: g(r, 'high_ssn'), lo: g(r, 'low_ssn') })).filter(r => isFinite(r.x)),
    };
  }
  /** OVATION aurora model: probability (%) at a location, plus forecast time. */
  async function auroraAt(lat, lon) {
    const j = await getJSON(SWPC + '/json/ovation_aurora_latest.json', 30000);
    const L = Math.round(((lon % 360) + 360) % 360) % 360, B = Math.round(lat);
    let p = 0, best = 1e9;
    for (const c of j.coordinates || []) {
      const d = Math.abs(c[0] - L) + Math.abs(c[1] - B);
      if (d < best) { best = d; p = c[2]; if (d === 0) break; }
    }
    return { prob: num(p), forecast: j['Forecast Time'] ? new Date(j['Forecast Time']) : null };
  }
  /** Flare class from 0.1–0.8 nm flux (W/m²), e.g. 2.3e-6 -> "C2.3". */
  function flareClass(f) {
    if (!(f > 0)) return '—';
    /** @type {[string, number][]} */
    const cls = [['X', 1e-4], ['M', 1e-5], ['C', 1e-6], ['B', 1e-7], ['A', 1e-8]];
    const fmt = x => (Math.floor(x * 10 + 1e-9) / 10).toFixed(1);   // NOAA truncates: 9.99e-5 is M9.9
    for (const [c, base] of cls) if (f >= base) return c + fmt(f / base);
    return 'A' + fmt(f / 1e-8);
  }

  global.Feeds = { spaceWeather, iss, weather, WMO, _rows: rows, _solarWind: solarWind, xrays, protons, flaresLatest, flares7d, scales, solarCycle, auroraAt, flareClass };
})(typeof window !== 'undefined' ? window : globalThis);
