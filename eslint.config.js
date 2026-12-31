// Finds mistakes, not style: names that don't exist or are never used, code that can't run, and the like.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['model/', 'shots/', 'supabase/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true }] } }, // `const { gone, ...rest } = piece` is how a field is left out here
  { files: ['js/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['js/cutout.worker.js'], languageOptions: { globals: globals.worker } },
  { files: ['sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['tests/*.mjs', 'eslint.config.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }, // a test also holds code that runs in the page
];
