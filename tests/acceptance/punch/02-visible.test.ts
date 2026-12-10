import { expect, it } from 'vitest';
import { neutralInput, step } from '../../../src/sim';
import { completed, json, put, run, withScratch } from '../helpers/scratch';
import { arcFields, quiet, relative, renderGeometry, simContract, start, type Geometry } from './helpers';

for (const [id, mode] of [['01', 'default'], ['02', 'up'], ['03', 'left'], ['04', 'violent'], ['05', 'fired']] as const) {
  it(`P2.${id} wedge and facing indicator share effective geometry in ${mode} state`, async () => {
    const geometry = simContract<Geometry>('punchGeometry');
    const render = await renderGeometry();
    const data = quiet();
    let state = start(data, mode === 'violent');
    if (mode === 'up' || mode === 'left') {
      state = step(state, { moveX: mode === 'left' ? -1 : 0, moveY: mode === 'up' ? -1 : 0, punch: false }, data);
    }
    if (mode === 'fired') state = step(state, neutralInput, data);
    // Non-origin coordinates expose render paths that forget the player centre.
    state.player.x += 19; state.player.y -= 23;
    const arc = geometry(state, data);
    expect([arc.x, arc.y]).toEqual([state.player.x, state.player.y]);
    expect([arc.facingX, arc.facingY]).toEqual([state.player.facingX, state.player.facingY]);
    expect(Math.abs(Math.hypot(arc.facingX, arc.facingY) - 1), 'punch facing must have unit length').toBeLessThanOrEqual(1e-9);
    const wedge = render.punchWedge(state, data);
    expect(arcFields(wedge), 'wedge geometry must deep-equal punchGeometry').toEqual(arc);
    expect(wedge.tint, 'wedge tint must be a data-compatible colour').toMatch(/^#[0-9a-f]{6}$/i);
    const indicator = render.facingIndicator(state, data);
    expect([indicator.x, indicator.y, indicator.facingX, indicator.facingY, indicator.halfArcRadians])
      .toEqual([arc.x, arc.y, arc.facingX, arc.facingY, arc.halfArcRadians]);
    const scale = indicator.scale ?? 1;
    expect(scale).toBeGreaterThan(0); expect(scale).toBeLessThanOrEqual(1);
    relative(indicator.range, arc.range * scale);
  });
}

it('P2.06 punch swing starts at the data duration and counts down on punch-free ticks', async () => {
  const { punchSwingTicksRemaining: remaining } = await renderGeometry(['punchSwingTicksRemaining']);
  const data = quiet();
  const duration = (data.punch as unknown as Record<string, number>).swingVisualTicks!;
  expect(Number.isInteger(duration) && duration > 0, 'swingVisualTicks must be a positive integer').toBe(true);
  data.punch.cooldownTicks = Math.max(data.punch.cooldownTicks, duration + 3);
  let state = start(data);
  expect(remaining(state, data), 'no swing exists before the first punch').toBe(0);
  state = step(state, neutralInput, data);
  expect(remaining(state, data), 'a fresh automatic punch must expose the full swing duration').toBe(duration);
  // The fixture cooldown leaves enough punch-free ticks to observe the full lifetime.
  for (let i = 1; i <= duration + 2; i++) {
    state = step(state, neutralInput, data);
    expect(remaining(state, data), `swing lifetime at ${i} punch-free ticks`).toBe(Math.max(0, duration - i));
  }
});

it('P2.07 swingVisualTicks is present and check:data requires a positive integer', async () => {
  const data = quiet();
  const value = (data.punch as unknown as Record<string, unknown>).swingVisualTicks;
  expect(Number.isInteger(value) && Number(value) > 0, 'data/punch.json must contain positive integer swingVisualTicks').toBe(true);
  await withScratch(async scratch => {
    const original = json(scratch.dir, 'data/punch.json') as Record<string, unknown>;
    const valid = await run(scratch.dir, ['run', 'check:data']); completed(valid);
    expect(valid.code, valid.output).toBe(0);
    for (const bad of [undefined, 0, -1, 1.5, '4']) {
      const row = { ...original, swingVisualTicks: bad };
      if (bad === undefined) delete row.swingVisualTicks;
      put(scratch.dir, 'data/punch.json', JSON.stringify(row));
      const result = await run(scratch.dir, ['run', 'check:data']); completed(result);
      expect(result.code, `check:data must reject swingVisualTicks=${String(bad)}`).not.toBe(0);
    }
  });
}, 30_000);
