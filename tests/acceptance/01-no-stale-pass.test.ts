import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failVerdict, fakePlaywright, json, passVerdict, put, run, seedPass, smokePass, withScratch, writeFakeVerdict } from './helpers/scratch';

describe('C1 no stale or vacuous pass', () => {
  const replayCases = [
    ['C1.01', 'syntax error in gate entry', (dir: string) => put(dir, 'scripts/gate-replay.ts', 'const = ;')],
    ['C1.02', 'syntax error in imported module', (dir: string) => put(dir, 'scripts/lib/replay-gate.ts', 'const = ;')],
    ['C1.03', 'malformed data JSON', (dir: string) => put(dir, 'data/sim.json', '{')],
    ['C1.04', 'schema-invalid tickHz', (dir: string) => put(dir, 'data/sim.json', JSON.stringify({ ...json(dir, 'data/sim.json') as object, tickHz: -1 }))],
    ['C1.05', 'missing replays directory', (dir: string) => rmSync(join(dir, 'replays'), { recursive: true })],
    ['C1.06', 'empty replays directory', (dir: string) => { rmSync(join(dir, 'replays'), { recursive: true }); put(dir, 'replays/.keep', ''); }],
    ['C1.07', 'corrupt replay JSON during gate run', (dir: string) => put(dir, 'replays/survive-60s.json', '{')],
  ] as const;

  it.each(replayCases)('%s replay: %s leaves verdict fail', async (_id, _name, corrupt) => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'replay');
      corrupt(scratch.dir);
      failVerdict(scratch, 'replay', await run(scratch.dir, ['run', 'gate:replay']));
    });
  }, 25_000);

  // Also C3(c): the whole-gate wall must bound a CPU loop before any simulation result.
  it('C1.08 replay: endless run-sim is killed with a timeout finding (also C3c)', async () => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'replay');
      put(scratch.dir, 'scripts/lib/run-sim.ts', 'for (;;) {}\nexport function runSim() {}\nexport function finalStateHash() {}\n');
      const result = await run(scratch.dir, ['run', 'gate:replay'], { GATE_TIMEOUT_MS: '3000' });
      const verdict = failVerdict(scratch, 'replay', result);
      expect(result.elapsedMs, 'replay timeout must finish within 20 seconds').toBeLessThan(20_000);
      expect(JSON.stringify(verdict.findings), 'timeout must have a timeout finding').toMatch(/tim(?:e|ed)[ -]?out|deadline/i);
    });
  }, 25_000);

  const smokeCases = [
    ['C1.09', 'missing Playwright binary', () => undefined],
    ['C1.10', 'Playwright crashes', () => 'process.exit(1);'],
    ['C1.11', 'zero exit with a fail verdict', (sha: string) => writeFakeVerdict({ ...smokePass(sha), verdict: 'fail', findings: [{ summary: 'fixture failure' }] })],
    ['C1.12', 'zero exit without writing a verdict', () => ''],
    ['C1.13', 'zero exit after removing the verdict', () => "require('node:fs').rmSync('artifacts/smoke/verdict.json', {force:true});"],
    ['C1.14', 'zero exit with stale sha', () => writeFakeVerdict(smokePass('0'.repeat(40)))],
    ['C1.15', 'zero exit with empty evidence', (sha: string) => writeFakeVerdict({ ...smokePass(sha), evidence: [] })],
    ['C1.16', 'zero exit with null finding', (sha: string) => writeFakeVerdict({ ...smokePass(sha), findings: [null] })],
    ['C1.17', 'Playwright terminates itself with a signal', () => "process.kill(process.pid, 'SIGTERM');"],
    ['C1.18', 'Playwright hangs', () => 'setInterval(() => {}, 1000);'],
    ['C1.19', 'more than 2 MiB output then failure', () => "require('node:fs').writeSync(1, 'x'.repeat(3 * 1024 * 1024)); process.exit(1);"],
  ] as const;

  it.each(smokeCases)('%s smoke: %s leaves verdict fail', async (id, _name, script) => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'smoke');
      fakePlaywright(scratch.dir, script(scratch.sha));
      const result = await run(scratch.dir, ['run', 'smoke'], { GATE_TIMEOUT_MS: id === 'C1.18' ? '3000' : '12000' });
      const verdict = failVerdict(scratch, 'smoke', result);
      if (id === 'C1.18') {
        expect(result.elapsedMs, 'smoke timeout must finish within 20 seconds').toBeLessThan(20_000);
        expect(JSON.stringify(verdict.findings), 'timeout must have a timeout finding').toMatch(/tim(?:e|ed)[ -]?out|deadline/i);
      }
    });
  }, 25_000);

  it('C1.20 control: real replay gate produces a fresh evidenced pass', async () => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'replay');
      passVerdict(scratch, 'replay', await run(scratch.dir, ['run', 'gate:replay']));
    });
  }, 25_000);

  it('C1.21 control: fake smoke produces a fresh complete pass', async () => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'smoke');
      fakePlaywright(scratch.dir, writeFakeVerdict(smokePass(scratch.sha)));
      passVerdict(scratch, 'smoke', await run(scratch.dir, ['run', 'smoke']));
    });
  }, 25_000);

  it('C1.22 control: more than 2 MiB output and a fresh pass succeeds', async () => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'smoke');
      fakePlaywright(scratch.dir, `require('node:fs').writeSync(1, 'x'.repeat(3 * 1024 * 1024)); ${writeFakeVerdict(smokePass(scratch.sha))}`);
      passVerdict(scratch, 'smoke', await run(scratch.dir, ['run', 'smoke']));
    });
  }, 25_000);
});
