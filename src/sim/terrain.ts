import type { GameData } from '../data/types';
import { nextUnit } from './rng';
import type { ObstacleState } from './types';

export interface RngCursor {
  state: number;
}

const two = 1 + 1;

export function arenaHalf(data: GameData): { halfWidth: number; halfHeight: number } {
  return {
    halfWidth: data.sim.arena.width / two,
    halfHeight: data.sim.arena.height / two,
  };
}

function separation(ax: number, ay: number, ar: number, bx: number, by: number, br: number): number {
  return Math.hypot(ax - bx, ay - by) - ar - br;
}

function pull(cursor: RngCursor, data: GameData): number {
  const next = nextUnit(cursor.state, data.sim.rng);
  cursor.state = next.state;
  return next.value;
}

function signed(cursor: RngCursor, data: GameData, magnitude: number): number {
  const gate = pull(cursor, data);
  const sample = pull(cursor, data);
  const sign = gate > sample ? 1 : -1;
  return sign * sample * magnitude;
}

/**
 * Seeded rocks. Count, radii and positions come only from terrain data and the cursor.
 * A failed attempt is skipped; parameters are chosen so seeds 1..30 still fill the count.
 */
export function buildObstacles(data: GameData, rngState: number): { obstacles: ObstacleState[]; rngState: number } {
  const cursor: RngCursor = { state: rngState };
  const cfg = data.terrain.obstacles;
  const span = cfg.countMax - cfg.countMin;
  const count = cfg.countMin + (span > 0 ? Math.floor(pull(cursor, data) * (span + 1)) : 0);
  const { halfWidth, halfHeight } = arenaHalf(data);
  const obstacles: ObstacleState[] = [];
  let placed = 0;
  while (placed < count) {
    let attempt = 0;
    let rock: ObstacleState | null = null;
    while (attempt < cfg.placementAttempts && !rock) {
      attempt += 1;
      const radius = cfg.radiusMin + pull(cursor, data) * (cfg.radiusMax - cfg.radiusMin);
      const limitX = halfWidth - cfg.edgeInset - radius;
      const limitY = halfHeight - cfg.edgeInset - radius;
      if (limitX <= 0 || limitY <= 0) continue;
      const x = signed(cursor, data, limitX);
      const y = signed(cursor, data, limitY);
      if (separation(x, y, radius, 0, 0, data.player.radius) < cfg.startClearRadius) continue;
      let clear = true;
      for (const other of obstacles) {
        if (separation(x, y, radius, other.x, other.y, other.radius) < cfg.spacing) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      rock = { x, y, radius };
    }
    if (!rock) break;
    obstacles.push(rock);
    placed += 1;
  }
  return { obstacles, rngState: cursor.state };
}

export function separateCircle(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly ObstacleState[],
  passes: number,
  epsilon: number,
): { x: number; y: number } {
  let cx = x;
  let cy = y;
  let pass = 0;
  while (pass < passes) {
    pass += 1;
    for (const rock of obstacles) {
      let dx = cx - rock.x;
      let dy = cy - rock.y;
      let dist = Math.hypot(dx, dy);
      const minDist = radius + rock.radius;
      if (dist >= minDist) continue;
      if (dist <= epsilon) {
        dx = 1;
        dy = 0;
        dist = 1;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      cx = rock.x + nx * minDist;
      cy = rock.y + ny * minDist;
    }
  }
  return { x: cx, y: cy };
}

function overlaps(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly ObstacleState[],
  epsilon: number,
): boolean {
  for (const rock of obstacles) {
    if (separation(x, y, radius, rock.x, rock.y, rock.radius) < -epsilon) return true;
  }
  return false;
}

/**
 * Walk toward the target. When the next step would enter a rock, take the free tangent
 * that ends closer to the target. A centred rock then sheds the hostile to one side.
 */
export function steerAround(
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  radius: number,
  obstacles: readonly ObstacleState[],
  step: number,
  epsilon: number,
): { x: number; y: number } {
  let dx = targetX - x;
  let dy = targetY - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= epsilon) return { x: 0, y: 0 };
  dx /= dist;
  dy /= dist;
  if (!overlaps(x + dx * step, y + dy * step, radius, obstacles, epsilon)) return { x: dx, y: dy };
  const leftX = -dy;
  const leftY = dx;
  const rightX = dy;
  const rightY = -dx;
  const leftFree = !overlaps(x + leftX * step, y + leftY * step, radius, obstacles, epsilon);
  const rightFree = !overlaps(x + rightX * step, y + rightY * step, radius, obstacles, epsilon);
  if (leftFree && !rightFree) return { x: leftX, y: leftY };
  if (rightFree && !leftFree) return { x: rightX, y: rightY };
  if (leftFree && rightFree) {
    const lx = x + leftX * step - targetX;
    const ly = y + leftY * step - targetY;
    const rx = x + rightX * step - targetX;
    const ry = y + rightY * step - targetY;
    if (lx * lx + ly * ly <= rx * rx + ry * ry) return { x: leftX, y: leftY };
    return { x: rightX, y: rightY };
  }
  return { x: dx, y: dy };
}
