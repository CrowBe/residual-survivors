import { spawnSync } from 'node:child_process';

const eslint = 'node_modules/.bin/eslint';

function lintStdin(filename, source) {
  return spawnSync(eslint, ['-c', 'eslint.config.js', '--stdin', '--stdin-filename', filename], {
    input: source,
    encoding: 'utf8',
  });
}

function assertRejected(filename, source, expected) {
  const result = lintStdin(filename, source);
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  if (result.status === 0) {
    console.error(`sim ban proof failed: ${filename} was allowed`);
    console.error(output);
    process.exit(1);
  }
  if (!expected.some((token) => output.includes(token))) {
    console.error(output);
    console.error(`sim ban proof failed: ${filename} was rejected for an unexpected reason`);
    process.exit(1);
  }
}

assertRejected('src/sim/__proof.ts', 'export const roll = Math.random();\n', ['Math.random', 'no-restricted-properties']);
assertRejected('src/sim/__proof.ts', "export const loaded = import('pixi.js');\n", [
  'Dynamic import()',
  'no-restricted-syntax',
]);
console.log('sim ban proof: production config rejected Math.random and import()');
