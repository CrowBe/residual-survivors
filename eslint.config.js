import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import { simRestrictionRules } from './tooling/sim-restrictions.js';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'artifacts/**',
      'verify-out/**',
      'public/**',
      'tests/fixtures/**',
      'playwright-report/**',
      'test-results/**',
      'node_modules/**',
    ],
  },
  eslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/sim/**/*.ts'],
    rules: simRestrictionRules,
  },
);
