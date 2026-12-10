import type { GameData } from '../data/types';
import { adverbMultipliers } from './stats';
import type { SimState } from './types';

export interface ArcGeometry {
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  range: number;
  halfArcRadians: number;
}

export interface CircleGeometry {
  x: number;
  y: number;
  radius: number;
}

/** Effective punch wedge: player centre, facing, and Adverb-scaled range and half-arc. */
export function punchGeometry(state: SimState, data: GameData): ArcGeometry {
  const adverb = adverbMultipliers(data, state.player.adverbs);
  return {
    x: state.player.x,
    y: state.player.y,
    facingX: state.player.facingX,
    facingY: state.player.facingY,
    range: data.punch.range * adverb.punchRange,
    halfArcRadians: data.punch.halfArcRadians * adverb.punchArc,
  };
}

/**
 * Filled finite circular sector. Touching the boundary counts.
 * The sector is convex for the arcs this game uses (half-angle at most a half-turn);
 * the closest point is the centre angle clamped into the wedge and the radius clamped into the segment.
 */
export function circleIntersectsArc(circle: CircleGeometry, arc: ArcGeometry): boolean {
  const dx = circle.x - arc.x;
  const dy = circle.y - arc.y;
  const radius = circle.radius;
  if (dx * dx + dy * dy <= radius * radius) return true;

  const localX = dx * arc.facingX + dy * arc.facingY;
  const localY = -dx * arc.facingY + dy * arc.facingX;
  let angle = Math.atan2(localY, localX);
  const half = arc.halfArcRadians;
  if (angle > half) angle = half;
  else if (angle < -half) angle = -half;

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  let along = localX * dirX + localY * dirY;
  if (along < 0) along = 0;
  else if (along > arc.range) along = arc.range;

  const nearestX = dirX * along;
  const nearestY = dirY * along;
  const ox = localX - nearestX;
  const oy = localY - nearestY;
  return ox * ox + oy * oy <= radius * radius;
}
