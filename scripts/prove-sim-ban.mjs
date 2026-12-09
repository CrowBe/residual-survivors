import { spawnSync } from 'node:child_process';

const eslint = 'node_modules/.bin/eslint';
const result = spawnSync(
  eslint,
  ['-c', 'eslint.sim-ban.proof.config.js', 'tests/fixtures/sim-ban/src/sim/leak.ts'],
  { encoding: 'utf8' },
);

const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
if (result.status === 0) {
  console.error('sim ban proof failed: Math.random fixture was allowed');
  process.exit(1);
}
if (!output.includes('Math.random') && !output.includes('no-restricted-properties')) {
  console.error(output);
  console.error('sim ban proof failed: lint failed for an unexpected reason');
  process.exit(1);
}
console.log('sim ban proof: lint rejected Math.random');
