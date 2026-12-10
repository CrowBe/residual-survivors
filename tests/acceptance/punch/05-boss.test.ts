import { expect, it } from 'vitest';
import { loadGameData } from '../../../src/data/load';
import { createState, neutralInput, step } from '../../../src/sim';
import { completed, json, passVerdict, run, withScratch } from '../helpers/scratch';

it('P5.01 committed boss schedule is exactly 120, 600 and 840 seconds', () => {
  expect(loadGameData().enemies.boss.scheduleSeconds, 'first boss must be scheduled at 120 seconds').toEqual([120, 600, 840]);
});

it('P5.02 control: true — committed game data passes check:data in scratch', async () => {
  await withScratch(async scratch => {
    const result = await run(scratch.dir, ['run', 'check:data']); completed(result);
    expect(result.code, result.output).toBe(0);
  });
});

it('P5.03 seeded idle simulation spawns its first boss exactly at 120 seconds', () => {
  const data = loadGameData(); const tick = 120 * data.sim.tickHz;
  let state = createState(data, 17, 123);
  for (let i = 0; i < tick - 1; i++) {
    state = step(state, neutralInput, data);
    expect(state.bossSpawnTicks, `no boss before tick ${tick}`).toEqual([]);
    expect(state.hostiles.some(h => h.kind === 'boss')).toBe(false);
  }
  state = step(state, neutralInput, data);
  expect(state.bossSpawnTicks, 'first boss must appear on tick 120 * tickHz').toEqual([tick]);
  expect(state.hostiles.some(h => h.kind === 'boss'), 'scheduled boss must exist in the sim').toBe(true);
  state = step(state, neutralInput, data); state = step(state, neutralInput, data);
  expect(state.bossSpawnTicks, 'boss must spawn only once at 120 seconds').toEqual([tick]);
});

it('P5.04 replay gate pass records all three new boss ticks for every full-run replay', async () => {
  await withScratch(async scratch => {
    const result = await run(scratch.dir, ['run', 'gate:replay'], {}, 55_000);
    passVerdict(scratch, 'replay', result);
    const verdict = json(scratch.dir, 'artifacts/replay/verdict.json') as {
      replays: { file: string; bossSpawnTicks: number[] }[];
    };
    const data = loadGameData();
    const fullRuns = data.gates.replays.filter(row => row.requiresFullRun);
    expect(fullRuns.length, 'at least one full-run replay must be exercised').toBeGreaterThan(0);
    for (const fullRun of fullRuns) {
      const record = verdict.replays.find(row => row.file === fullRun.file);
      expect(record, `verdict must record ${fullRun.file}`).toBeDefined();
      expect(record!.bossSpawnTicks, 'full-run replay must record the new boss schedule').toEqual([120, 600, 840].map(s => s * data.sim.tickHz));
    }
  });
}, 60_000);
