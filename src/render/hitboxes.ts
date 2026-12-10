import type { GameData } from '../data/types';
import { punchGeometry, type ArcGeometry, type CircleGeometry } from '../sim/geometry';
import type { SimState } from '../sim/types';

export interface HitboxShapes {
  player: CircleGeometry;
  hostiles: CircleGeometry[];
  arc: ArcGeometry;
}

export function hitboxShapes(state: SimState, data: GameData): HitboxShapes {
  return {
    player: { x: state.player.x, y: state.player.y, radius: state.player.radius },
    hostiles: state.hostiles.map((hostile) => ({ x: hostile.x, y: hostile.y, radius: hostile.radius })),
    arc: punchGeometry(state, data),
  };
}
