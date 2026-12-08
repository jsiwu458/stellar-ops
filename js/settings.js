/* Stellar Ops — checks the settings saved in the browser (localStorage) before the display uses them. */
(function (global) {
  'use strict';
  /** Allowed values of the settings that are a choice between fixed options. */
  const CHOICES = { clock: ['24', '12'], units: ['metric', 'imperial'], mode: ['calm', 'busy'], dim: ['auto', 'off', 'on'], power: ['normal', 'low'] };
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const isFlag = v => typeof v === 'boolean';
  /** A test per setting (latitude and longitude are checked together, below). */
  const VALID = Object.assign(
    Object.fromEntries(Object.entries(CHOICES).map(([k, options]) => [k, v => options.includes(v)])),
    { name: v => typeof v === 'string', rotate: v => finite(v) && v >= 0, feeds: isFlag, located: isFlag, helper: isFlag, wake: isFlag });
  /** @param {any} raw */
  const validCoords = raw => finite(raw.lat) && finite(raw.lon) && Math.abs(raw.lat) <= 90 && Math.abs(raw.lon) <= 180;

  /**
   * Saved settings, keeping only values the settings dialog or the URL parameters could have produced.
   * Anything else (a wrong type, an unknown option, an unknown key) falls back to the default,
   * so a tampered or outdated entry can neither break the display nor carry markup into it.
   * @param {any} raw parsed localStorage entry (may be anything)
   * @param {Settings} defaults
   * @returns {Settings}
   */
  function clean(raw, defaults) {
    const s = /** @type {Settings} */ (Object.assign({}, defaults));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
    /** @type {Record<string, any>} */ const out = s;
    for (const [k, valid] of Object.entries(VALID)) if (Object.prototype.hasOwnProperty.call(raw, k) && valid(raw[k])) out[k] = raw[k];
    s.name = s.name.toUpperCase().slice(0, 24);
    if (validCoords(raw)) { s.lat = raw.lat; s.lon = raw.lon; } else s.located = defaults.located;   // no fixed position without valid coordinates
    return s;
  }

  global.StoredSettings = { clean, CHOICES };
})(window);
