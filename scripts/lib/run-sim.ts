import type { GameData } from '../../src/data/types';
import { assumeMainVerb, createState, liveEntityCount, step } from '../../src/sim';
import type { InputFrame, SimState } from '../../src/sim/types';
import { hashState } from './hash';

export interface RunSummary {
  state: SimState;
  survivedSeconds: number;
  dps: number;
  maxEntities: number;
  nanFree: boolean;
  bossSpawnTicks: number[];
  burnShare: number;
}

function finiteNumber(value: number): boolean {
  return Number.isFinite(value);
}

function stateIsFinite(state: SimState): boolean {
  const player = state.player;
  if (![player.x, player.y, player.vx, player.vy].every(finiteNumber)) return false;
  for (const hostile of state.hostiles) {
    if (![hostile.x, hostile.y, hostile.vx, hostile.vy, hostile.knockVx, hostile.knockVy].every(finiteNumber)) {
      return false;
    }
  }
  for (const pickup of state.pickups) {
    if (![pickup.x, pickup.y].every(finiteNumber)) return false;
  }
  return true;
}

export function runSim(
  data: GameData,
  seed: number,
  runSeconds: number,
  inputAt: (state: SimState) => InputFrame,
  options?: { assumeVerb?: boolean },
): RunSummary {
  let state = createState(data, seed, runSeconds);
  if (options?.assumeVerb) assumeMainVerb(state, data);
  const steps = runSeconds * data.sim.tickHz;
  let maxEntities = 0;
  let nanFree = true;
  for (let i = 0; i < steps; i += 1) {
    state = step(state, inputAt(state), data);
    maxEntities = Math.max(maxEntities, liveEntityCount(state));
    if (!stateIsFinite(state)) nanFree = false;
  }
  const survivedTicks = state.outcomeTick ?? state.tick;
  const survivedSeconds = survivedTicks / data.sim.tickHz;
  const dps = survivedSeconds > 0 ? state.damageDealt / survivedSeconds : 0;
  const burnShare = state.damageDealt > 0 ? state.burnDamageDealt / state.damageDealt : 0;
  return {
    state,
    survivedSeconds,
    dps,
    maxEntities,
    nanFree,
    bossSpawnTicks: state.bossSpawnTicks,
    burnShare,
  };
}

export function finalStateHash(state: SimState): string {
  return hashState(state);
}
