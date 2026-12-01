// ESLint flat config for Node.js + TypeScript (NestJS backend)

// Toggle strict mode (warn -> error)
const STRICT = false;
const level = (rule) => (STRICT ? 'error' : rule);

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default [
  // -----------------------------
  // Ignore files
  // -----------------------------
  {
    ignores: ['node_modules', 'dist', 'build'],
  },

  // -----------------------------
  // Base JS rules
  // -----------------------------
  js.configs.recommended,

  // -----------------------------
  // TypeScript rules
  // -----------------------------
  ...tseslint.configs.recommended,

  // -----------------------------
  // Disable formatting conflicts (Prettier)
  // -----------------------------
  prettier,

  // -----------------------------
  // Backend rules (Node / NestJS)
  // -----------------------------
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
    },
    rules: {
      // Use TS version instead
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': level('warn'),

      // Allow console for backend logging
      'no-console': 'off',

      // NestJS commonly allows this
      '@typescript-eslint/no-explicit-any': 'off',

      // Often too strict for controllers/services
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
];
