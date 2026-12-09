import type { GameData } from '../data/types';

export interface SpawnRate {
  perSecond: number;
  count: number;
}

/**
 * Piecewise-linear bursts-per-second and a stepwise hostile count.
 * At a sample time the rate and count are that sample. Between samples the
 * rate is linear and the count stays on the left sample until the next one.
 */
export function spawnRateAt(samples: GameData['spawn']['samples'], t: number): SpawnRate {
  const first = samples[0];
  if (!first) throw new Error('Spawn curve is empty');
  if (t <= first.t) return { perSecond: first.perSecond, count: first.count };
  const last = samples[samples.length - 1];
  if (!last) throw new Error('Spawn curve is empty');
  if (t >= last.t) return { perSecond: last.perSecond, count: last.count };
  for (let i = 0; i < samples.length - 1; i += 1) {
    const left = samples[i];
    const right = samples[i + 1];
    if (!left || !right) continue;
    if (t >= left.t && t < right.t) {
      const span = right.t - left.t;
      const u = span === 0 ? 0 : (t - left.t) / span;
      return {
        perSecond: left.perSecond + (right.perSecond - left.perSecond) * u,
        count: left.count,
      };
    }
  }
  return { perSecond: last.perSecond, count: last.count };
}
