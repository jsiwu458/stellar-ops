// ESLint (flat config): npm run lint:js
import js from '@eslint/js';
import globals from 'globals';

// Modules of the display: each file attaches one object to window and reads the others from there.
const APP = ['Astro', 'STARS', 'STAR_LINES', 'Feeds', 'Space', 'Telemetry', 'Bridge', 'Cartography', 'Engineering',
  'Sensors', 'ISSPass', 'Schematic', 'DSN', 'Comms', 'OPS', 'Fmt', 'StoredSettings', 'satellite'];

export default [
  { ignores: ['js/vendor/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    files: ['js/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser, ...Object.fromEntries(APP.map(n => [n, 'readonly'])) } },
    rules: {
      // keep functions small enough to follow; the few older ones above the limit are marked in place
      complexity: ['error', 15],
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'all' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    files: ['tests/**/*.js'],
    // the tests load the display's modules (tests/js/load.js) and use them as globals
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node, ...Object.fromEntries(APP.map(n => [n, 'readonly'])) } },
  },
];
