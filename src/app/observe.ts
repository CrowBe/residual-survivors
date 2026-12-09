import { liveEntityCount } from '../sim';
import type { SimState } from '../sim/types';
import type { RsDebug } from './debug';

function finite(value: number): boolean {
  return Number.isFinite(value);
}

export function stateIsFinite(state: SimState): boolean {
  const player = state.player;
  if (![player.x, player.y, player.vx, player.vy, player.stability].every(finite)) return false;
  for (const hostile of state.hostiles) {
    if (![hostile.x, hostile.y, hostile.vx, hostile.vy, hostile.stability].every(finite)) return false;
  }
  for (const pickup of state.pickups) {
    if (![pickup.x, pickup.y].every(finite)) return false;
  }
  return true;
}

/** Record one simulated tick into the debug hook. An unobserved run stays a failure. */
export function observeSim(debug: RsDebug, state: SimState): void {
  debug.observedTicks += 1;
  const live = liveEntityCount(state);
  if (live > debug.maxEntities) debug.maxEntities = live;
  if (!stateIsFinite(state)) debug.nanFree = false;
  if (live > debug.entityCap) debug.entityCapRespected = false;
}
