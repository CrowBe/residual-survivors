import { expect } from 'vitest';
import * as sim from '../../../src/sim';
import { loadGameData } from '../../../src/data/load';
import type { GameData } from '../../../src/data/types';
import type { HostileKind, HostileState, SimState } from '../../../src/sim';
import { repoRoot } from '../helpers/scratch';

export interface Arc {
  x: number; y: number; facingX: number; facingY: number; range: number; halfArcRadians: number;
}
export interface Circle { x: number; y: number; radius: number }
export type Geometry = (state: SimState, data: GameData) => Arc;
export type Intersection = (circle: Circle, arc: Arc) => boolean;
export interface RenderGeometry {
  punchWedge: (state: SimState, data: GameData) => Arc & { tint: string };
  facingIndicator: (state: SimState, data: GameData) => Arc & { scale?: number };
  punchSwingTicksRemaining: (state: SimState, data: GameData) => number;
}
export interface Hitboxes { hitboxShapes: (state: SimState, data: GameData) => { player: Circle; hostiles: Circle[]; arc: Arc } }

// Missing contracts report assertions instead of preventing collection of the suite.
export function simContract<T>(name: string): T {
  const value = (sim as unknown as Record<string, unknown>)[name];
  expect(typeof value, `src/sim/index.ts must export ${name}`).toBe('function');
  return value as T;
}
export async function moduleContract<T>(relative: string, names: string[]): Promise<T> {
  let exports: Record<string, unknown> = {};
  try { exports = await import(/* @vite-ignore */ `${repoRoot}/${relative}`) as Record<string, unknown>; }
  catch { /* The assertions below name the missing public contract. */ }
  for (const name of names) expect(typeof exports[name], `${relative} must export ${name}`).toBe('function');
  return exports as T;
}
export const renderGeometry = (names = ['punchWedge', 'facingIndicator']): Promise<RenderGeometry> =>
  moduleContract<RenderGeometry>('src/render/geometry.ts', names);
export const hitboxes = (): Promise<Hitboxes> => moduleContract<Hitboxes>('src/render/hitboxes.ts', ['hitboxShapes']);

export function quiet(): GameData {
  const data = structuredClone(loadGameData());
  data.spawn.samples = [{ t: 0, perSecond: 0, count: 0 }];
  data.enemies.boss.scheduleSeconds = [];
  return data;
}
export function start(data: GameData, violent = false): SimState {
  const state = sim.createState(data, 17, 180);
  // createState grants offered Adverbs: explicitly isolate the unmodified punch.
  state.player.adverbs = [];
  if (violent) expect(sim.grantAdverb(state, data, 'VIOLENTLY')).toBe(true);
  return state;
}
export function addHostile(state: SimState, data: GameData, x: number, y: number,
  patch: Partial<HostileState> = {}, kind: HostileKind = 'common'): HostileState {
  const stats = data.enemies[kind];
  const hostile: HostileState = {
    id: state.nextId++, kind, x, y, vx: 0, vy: 0, radius: stats.radius,
    stability: 1_000_000, maxStability: 1_000_000, speed: 0, contactDamage: 0,
    knockVx: 0, knockVy: 0, ...patch,
  };
  state.hostiles.push(hostile);
  return hostile;
}
export function arcFields(arc: Arc): Arc {
  return { x: arc.x, y: arc.y, facingX: arc.facingX, facingY: arc.facingY,
    range: arc.range, halfArcRadians: arc.halfArcRadians };
}
export function relative(actual: number, expected: number): void {
  expect(Number.isFinite(actual), 'geometry value must be finite').toBe(true);
  expect(Math.abs(actual - expected), `expected ${actual} to equal ${expected} within relative 1e-9`)
    .toBeLessThanOrEqual(Math.abs(expected) * 1e-9);
}
export function onePunch(data: GameData, violent: boolean, distance: number, angle = 0, radius = data.enemies.common.radius): number {
  const state = start(data, violent);
  addHostile(state, data, distance * Math.cos(angle), distance * Math.sin(angle), { radius });
  return sim.step(state, sim.neutralInput, data).damageDealt;
}
export function violentRow(data: GameData): Record<string, unknown> {
  const row = data.adverbs.modifiers.find(row => row.id === 'VIOLENTLY');
  expect(row, 'VIOLENTLY data entry must exist').toBeDefined();
  return row as unknown as Record<string, unknown>;
}
