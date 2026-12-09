import type { GameData } from '../data/types';

export interface RngStep {
  state: number;
  value: number;
}

/** Mulberry32. Constants come from game data so the sim source stays free of them. */
export function nextUnit(state: number, rng: GameData['sim']['rng']): RngStep {
  const a = (state + rng.increment) | 0;
  let t = Math.imul(a ^ (a >>> rng.shiftA), 1 | a);
  t = (t + Math.imul(t ^ (t >>> rng.shiftB), rng.mixOr | t)) ^ t;
  const mixed = (t ^ (t >>> rng.shiftC)) >>> 0;
  return { state: a >>> 0, value: mixed / rng.divisor };
}
