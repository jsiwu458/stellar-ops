/* Loads the display's browser scripts into Node for unit testing. They attach themselves to
 * `window`; the few browser globals they read at load time are provided here. */
'use strict';
const path = require('path');
const store = new Map();
global.window = globalThis;
global.location = { protocol: 'file:' };
global.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
global.OPS = { settings: { clock: '24', units: 'metric', lat: 48.21, lon: 16.37 } };
global.satellite = require(path.join(__dirname, '..', '..', 'js', 'vendor', 'satellite-5.0.0.min.js'));
for (const f of ['astro', 'stars', 'feeds', 'space', 'telemetry', 'bridge', 'iss-pass', 'settings']) require(path.join(__dirname, '..', '..', 'js', f + '.js'));
module.exports = { reference: require(path.join(__dirname, '..', 'fixtures', 'astro-reference.json')) };
