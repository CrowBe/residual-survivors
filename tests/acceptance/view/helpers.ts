import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect } from 'vitest';
import type { GameData } from '../../../src/data/types';
import type { SimState, HostileState } from '../../../src/sim/types';
import { repoRoot, withScratch, run, put, completed } from '../helpers/scratch';

export { repoRoot, withScratch, run, put, completed };
// Import product modules only inside checks, so missing contracts name an assertion.
export async function moduleContract<T>(relative: string, names: string[]): Promise<T> {
  let exports: Record<string, unknown> = {};
  try { exports = await import(/* @vite-ignore */ `${repoRoot}/${relative}`) as Record<string, unknown>; }
  catch { /* Assertions below name missing contracts. */ }
  for (const name of names) expect(typeof exports[name], `${relative} must export ${name}`).toBe('function');
  return exports as T;
}
export interface Circle { x: number; y: number; radius: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Terrain {
  tile: { size: number; colourA: string; colourB: string };
  obstacles: { countMin: number; countMax: number; radiusMin: number; radiusMax: number; startClearRadius: number; spacing: number; edgeInset: number };
}
export type Data = GameData & { sim: { arena: { width: number; height: number } }; spawn: { edgeMargin: number }; view: { hudScale: number }; terrain: Terrain };
export type State = SimState & { obstacles: Circle[] };
export interface Layout { scale: number; originX: number; originY: number; arena: Rect }
export type ComputeLayout = (viewport: { width: number; height: number }, data: Data) => Layout;
export interface Shapes { player: Circle; hostiles: Circle[]; arc: unknown; obstacles: Circle[]; bounds: Rect }
export const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');
export const raw = (path: string): Record<string, unknown> => JSON.parse(read(path)) as Record<string, unknown>;
export function files(dir: string): string[] {
  return readdirSync(join(repoRoot, dir), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]);
}
export function identifiers(path: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => { if (ts.isIdentifier(node)) found.push(node.text); ts.forEachChild(node, visit); };
  visit(ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true));
  return found;
}
export async function sim() { return moduleContract<typeof import('../../../src/sim')>('src/sim/index.ts', ['createState', 'step', 'cloneState', 'punchGeometry', 'liveEntityCount']); }
export async function data(): Promise<Data> {
  const loader = await moduleContract<{ loadGameData: () => Data }>('src/data/load.ts', ['loadGameData']);
  return structuredClone(loader.loadGameData());
}
export function arena(d: Data): { width: number; height: number } {
  expect(d.sim.arena, 'rectangle contract: data.sim.arena must exist').toBeDefined();
  expect(d.sim.arena.width, 'arena.width must be positive').toBeGreaterThan(0);
  expect(d.sim.arena.height, 'arena.height must be positive').toBeGreaterThan(0);
  return d.sim.arena;
}
export async function quiet(): Promise<Data> {
  const d = await data(); d.spawn.samples = [{ t: 0, perSecond: 0, count: 0 }]; d.enemies.boss.scheduleSeconds = []; return d;
}
export async function start(d: Data, seed = 17, seconds = 180): Promise<State> {
  const s = (await sim()).createState(d, seed, seconds) as State;
  s.player.adverbs = []; return s;
}
export function obstacles(s: State): Circle[] {
  expect(Array.isArray(s.obstacles), 'terrain contract: SimState.obstacles must be an array').toBe(true); return s.obstacles;
}
export const input = (moveX = 0, moveY = 0) => ({ moveX, moveY, punch: false });
export function gap(a: Circle, b: Circle): number { return Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius; }
export function noOverlap(a: Circle, b: Circle, label: string): void { expect(gap(a, b), label).toBeGreaterThanOrEqual(-1e-6); }
export function immortal(s: State): void { s.player.stability = 1e9; s.player.punchCooldown = 1e9; }
export async function layout(): Promise<ComputeLayout> {
  return (await moduleContract<{ computeLayout: ComputeLayout }>('src/render/layout.ts', ['computeLayout'])).computeLayout;
}
export async function terrain(d: Data): Promise<Terrain> {
  expect(d.terrain, 'terrain contract: data.terrain must be loaded from data/terrain.json').toBeDefined(); return d.terrain;
}
export async function schemaProbe(file: string, change: (value: Record<string, unknown>) => void): Promise<void> {
  await withScratch(async ({ dir }) => {
    const valid = await run(dir, ['run', 'check:data']); completed(valid);
    expect(valid.code, `valid data must pass check:data: ${valid.output}`).toBe(0);
    const value = raw(file); change(value); put(dir, file, JSON.stringify(value));
    const invalid = await run(dir, ['run', 'check:data']); completed(invalid);
    expect(invalid.code, `check:data must reject invalid ${file}: ${invalid.output}`).not.toBe(0);
  });
}
export function hostile(s: State, d: Data, x: number, y: number, patch: Partial<HostileState> = {}): HostileState {
  const h: HostileState = { id: s.nextId++, kind: 'common', x, y, radius: d.enemies.common.radius,
    vx: 0, vy: 0, stability: 1e9, maxStability: 1e9, speed: 0, contactDamage: 0, knockVx: 0, knockVy: 0, ...patch };
  s.hostiles.push(h); return h;
}
