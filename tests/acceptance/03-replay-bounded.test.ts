import { describe, expect, it } from 'vitest';
import { ReplaySchema } from '../../schemas/replay';
import { failVerdict, put, run, seedPass, withScratch } from './helpers/scratch';

describe('C3 bounded replays', () => {
  // One day is the documented outer acceptance budget; 86401 seconds must never be accepted.
  it('C3.01 schema: rejects non-finite, non-positive and absurd durations', () => {
    const durations = [JSON.parse('1e309') as number, NaN, -1, 0, 1e9, 86400 + 1];
    const accepted = durations.filter((runSeconds) => ReplaySchema.safeParse({ seed: 1, runSeconds, policy: 'kite' }).success);
    expect(accepted.map(String), 'schema accepted unsafe runSeconds values').toEqual([]);
  });

  it('C3.02 schema: rejects non-integer, negative and NaN seeds', () => {
    const accepted = [0.5, -1, NaN].filter((seed) => ReplaySchema.safeParse({ seed, runSeconds: 60, policy: 'kite' }).success);
    expect(accepted.map(String), 'schema accepted invalid seeds').toEqual([]);
  });

  it.each([['C3.03', 60], ['C3.04', 900]] as const)('%s control: schema accepts %s seconds', (_id, runSeconds) => {
    expect(ReplaySchema.safeParse({ seed: 1, runSeconds, policy: 'kite' }).success, 'normal replay duration must be accepted').toBe(true);
  });

  it('C3.05 replay: JSON overflow duration fails promptly and names the replay', async () => {
    await withScratch(async (scratch) => {
      seedPass(scratch, 'replay');
      // JSON.stringify(Infinity) would produce null and fail to exercise the real defect.
      put(scratch.dir, 'replays/survive-60s.json', '{"seed":1,"runSeconds":1e309,"policy":"kite"}');
      const result = await run(scratch.dir, ['run', 'gate:replay']);
      const verdict = failVerdict(scratch, 'replay', result);
      expect(result.elapsedMs, 'overflow replay must fail within 20 seconds').toBeLessThan(20_000);
      expect(JSON.stringify(verdict.findings), 'overflow failure must name the replay').toContain('survive-60s.json');
    });
  }, 25_000);

  // C3(c) is exercised once, by C1.08, rather than duplicating a three-second hang.
});
