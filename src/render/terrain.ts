import type { GameData } from '../data/types';

/** Checkerboard colour. Even col+row uses colourA, including negative coordinates. */
export function tileColourAt(col: number, row: number, data: GameData): string {
  const tile = data.terrain.tile;
  if ((col + row) % 2 === 0) return tile.colourA;
  return tile.colourB;
}
