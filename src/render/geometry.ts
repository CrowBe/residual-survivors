import type { GameData } from '../data/types';
import { punchGeometry, type ArcGeometry } from '../sim/geometry';
import type { SimState } from '../sim/types';

export interface PunchWedge extends ArcGeometry {
  tint: string;
}

export interface FacingIndicator extends ArcGeometry {
  scale: number;
}

/** Last held Adverb tint wins. With no tinted Adverb, the punch's own tint is used. */
export function punchTint(state: SimState, data: GameData): string {
  let tint = data.punch.tint;
  for (const id of state.player.adverbs) {
    const modifier = data.adverbs.modifiers.find((row) => row.id === id);
    if (modifier) tint = modifier.punchTint;
  }
  return tint;
}

export function punchWedge(state: SimState, data: GameData): PunchWedge {
  return { ...punchGeometry(state, data), tint: punchTint(state, data) };
}

export function facingIndicator(state: SimState, data: GameData): FacingIndicator {
  const arc = punchGeometry(state, data);
  const scale = data.punch.facingIndicatorScale;
  return { ...arc, range: arc.range * scale, scale };
}

export function punchSwingTicksRemaining(state: SimState, data: GameData): number {
  const remaining = state.player.punchSwingTicks;
  if (remaining < 0) return 0;
  const cap = data.punch.swingVisualTicks;
  if (remaining > cap) return cap;
  return remaining;
}
