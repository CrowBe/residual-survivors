import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ReplaySchema } from '../../../schemas/replay';
import { neutralInput, step } from '../../../src/sim';
import { git, passVerdict, repoRoot, run, withScratch } from '../helpers/scratch';
import { addHostile, quiet, start } from './helpers';

it('P1.01 neutral input automatically damages ahead at exactly the configured cadence', () => {
  const data = quiet();
  let state = start(data);
  addHostile(state, data, data.punch.range * 0.7, 0);
  const ticks: number[] = [];
  for (let i = 0; i < data.punch.cooldownTicks * 4 + 2; i++) {
    // Hold the high-Stability target in place to isolate cadence from knockback.
    for (const hostile of state.hostiles) {
      hostile.x = state.player.x + data.punch.range * 0.7; hostile.y = state.player.y;
      hostile.knockVx = 0; hostile.knockVy = 0;
    }
    const next = step(state, neutralInput, data);
    if (next.damageDealt > state.damageDealt) ticks.push(next.tick);
    state = next;
  }
  expect(ticks.length, 'neutral input must fire repeatedly without a punch input').toBeGreaterThanOrEqual(4);
  expect(ticks[0], 'first automatic hit must occur within cooldownTicks + 2').toBeLessThanOrEqual(data.punch.cooldownTicks + 2);
  expect(ticks.slice(1).map((tick, i) => tick - ticks[i]!), 'automatic punch intervals must equal cooldownTicks')
    .toEqual(Array(ticks.length - 1).fill(data.punch.cooldownTicks));
});

it('P1.02 automatic punch follows the last upward move and misses right after neutral input', () => {
  const data = quiet();
  let state = start(data);
  state.player.punchCooldown = data.punch.cooldownTicks;
  state = step(state, { moveX: 0, moveY: -1, punch: false }, data);
  state = step(state, neutralInput, data);
  state.player.punchCooldown = 0;
  const above = addHostile(state, data, state.player.x, state.player.y - data.punch.range * 0.8, { radius: 1 });
  const right = addHostile(state, data, state.player.x + data.punch.range * 0.8, state.player.y, { radius: 1 });
  const next = step(state, neutralInput, data);
  expect(next.hostiles.find(h => h.id === above.id)?.stability, 'automatic punch must hit above after turning up').toBeLessThan(above.stability);
  expect(next.hostiles.find(h => h.id === right.id)?.stability, 'automatic punch must miss right while facing up').toBe(right.stability);
});

it('P1.03 true and false punch fields produce deeply identical states each tick', () => {
  const data = quiet();
  let a = start(data); let b = start(data);
  addHostile(a, data, 40, 0); addHostile(b, data, 40, 0);
  for (let i = 0; i < data.punch.cooldownTicks * 3 + 2; i++) {
    const move = { moveX: i % 3 === 0 ? -0.3 : 0, moveY: i % 4 === 0 ? 0.7 : 0 };
    a = step(a, { ...move, punch: true }, data);
    b = step(b, { ...move, punch: false }, data);
    expect(a, `punch field must be ignored at tick ${i + 1}`).toEqual(b);
  }
});

it('P1.04 control: true — initial facing right, normalised movement and zero-move persistence', () => {
  const data = quiet();
  let state = start(data);
  expect([state.player.facingX, state.player.facingY]).toEqual([1, 0]);
  state = step(state, { moveX: -3, moveY: -4, punch: false }, data);
  expect(state.player.facingX).toBeCloseTo(-0.6, 12);
  expect(state.player.facingY).toBeCloseTo(-0.8, 12);
  const facing = [state.player.facingX, state.player.facingY];
  state = step(state, neutralInput, data);
  expect([state.player.facingX, state.player.facingY]).toEqual(facing);
});

it('P1.05 control: true — ReplaySchema reads legacy true and false punch fields', () => {
  const replay = { seed: 1, runSeconds: 60, inputs: [
    { n: 1, moveX: 0, moveY: 0, punch: true }, { n: 1, moveX: 0, moveY: 0, punch: false },
  ] };
  expect(ReplaySchema.safeParse(replay).success).toBe(true);
  expect(ReplaySchema.parse(replay).inputs).toEqual(replay.inputs);
});

it('P1.06 control: true — committed replays still pass the real replay gate in scratch', async () => {
  await withScratch(async scratch => passVerdict(scratch, 'replay', await run(scratch.dir, ['run', 'gate:replay'], {}, 55_000)));
}, 60_000);

it('P1.07 committed replay inputs contain no true punch fields', () => {
  const files = git(repoRoot, 'ls-files', 'replays/*.json').split('\n').filter(Boolean);
  expect(files.length, 'committed replay controls must exist').toBeGreaterThan(0);
  const offenders = files.filter(file => /"punch"\s*:\s*true\b/.test(readFileSync(join(repoRoot, file), 'utf8')));
  expect(offenders, 'committed replays must no longer request punches').toEqual([]);
});
