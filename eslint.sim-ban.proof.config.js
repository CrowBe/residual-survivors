import tseslint from 'typescript-eslint';
import { simRestrictionRules } from './tooling/sim-restrictions.js';

export default [
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      globals: {
        Math: 'readonly',
      },
    },
    rules: simRestrictionRules,
  },
];
