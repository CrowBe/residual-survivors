import type { GameData } from '../data/types';

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ArenaLayout {
  scale: number;
  originX: number;
  originY: number;
  arena: ScreenRect;
}

/** Contain-fit the arena in the viewport. World origin maps to the arena centre. */
export function computeLayout(viewport: { width: number; height: number }, data: GameData): ArenaLayout {
  const worldW = data.sim.arena.width;
  const worldH = data.sim.arena.height;
  const scale = Math.min(viewport.width / worldW, viewport.height / worldH);
  const width = worldW * scale;
  const height = worldH * scale;
  const x = (viewport.width - width) / 2;
  const y = (viewport.height - height) / 2;
  return {
    scale,
    originX: x + width / 2,
    originY: y + height / 2,
    arena: { x, y, width, height },
  };
}
