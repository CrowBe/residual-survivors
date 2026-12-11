import type { GameData } from '../data/types';
import { punchGeometry, type ArcGeometry, type CircleGeometry } from '../sim/geometry';
import type { SimState } from '../sim/types';

export interface BoundsRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HitboxShapes {
  player: CircleGeometry;
  hostiles: CircleGeometry[];
  arc: ArcGeometry;
  obstacles: CircleGeometry[];
  bounds: BoundsRect;
}

export function hitboxShapes(state: SimState, data: GameData): HitboxShapes {
  const width = data.sim.arena.width;
  const height = data.sim.arena.height;
  return {
    player: { x: state.player.x, y: state.player.y, radius: state.player.radius },
    hostiles: state.hostiles.map((hostile) => ({ x: hostile.x, y: hostile.y, radius: hostile.radius })),
    arc: punchGeometry(state, data),
    obstacles: state.obstacles.map((obstacle) => ({ x: obstacle.x, y: obstacle.y, radius: obstacle.radius })),
    bounds: { x: -width / 2, y: -height / 2, width, height },
  };
}
