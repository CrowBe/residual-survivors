import { expect, it } from 'vitest';
import { neutralInput, step } from '../../../src/sim';
import { addHostile, hitboxes, moduleContract, quiet, simContract, start, type Arc, type Geometry, type Intersection } from './helpers';

// Known analytic sector, translated away from the origin. No production algorithm is reimplemented.
const arc: Arc = { x: 7, y: -3, facingX: 1, facingY: 0, range: 10, halfArcRadians: Math.PI / 4 };
const cases = [
  ['01', 'centre inside', 4, 0, 0.5, true],
  ['02', 'circle overlaps edge ray with centre outside angle', 4, 5, 1, true],
  ['03', 'circle overlaps curved arc with centre beyond range', 10.5, 0, 1, true],
  ['04', 'apex-side circle contains apex', -1, 0, 1.1, true],
  ['05', 'circle fully outside by a margin', -3, 0, 1, false],
  ['06', 'circle just touches outer arc', 11, 0, 1, true],
  ['07', 'zero-radius point inside', 5, 0, 0, true],
  ['08', 'zero-radius point outside', 5, 6, 0, false],
  ['09', 'zero-radius point at apex', 0, 0, 0, true],
  ['10', 'circle beyond the finite ray endpoint', 9, 9, 1, false],
] as const;
for (const [id, label, x, y, radius, expected] of cases) {
  it(`P3.${id} circleIntersectsArc: ${label}`, () => {
    const intersects = simContract<Intersection>('circleIntersectsArc');
    const circle = { x: arc.x + x, y: arc.y + y, radius };
    expect(intersects(circle, arc), label).toBe(expected);
    // The same case rotated left rules out a hard-coded rightward sector.
    expect(intersects({ x: arc.x - x, y: arc.y - y, radius }, { ...arc, facingX: -1 }), `${label}, rotated`).toBe(expected);
  });
}

it('P3.11 step hits an overlapping circle outside the angle and misses a separated circle', () => {
  const data = quiet(); const state = start(data);
  const distance = data.punch.range * 0.75;
  const radius = 4;
  const angle = data.punch.halfArcRadians + Math.asin(radius / distance) * 0.5;
  const overlap = addHostile(state, data, distance * Math.cos(angle), distance * Math.sin(angle), { radius });
  const outside = addHostile(state, data, -data.punch.range, 0, { radius });
  const next = step(state, neutralInput, data);
  expect(next.hostiles.find(h => h.id === overlap.id)?.stability, 'step must hit a circle overlapping the sector edge').toBeLessThan(overlap.stability);
  expect(next.hostiles.find(h => h.id === outside.id)?.stability, 'step must miss a circle separated from the sector').toBe(outside.stability);
});

for (const [id, offset, control] of [['12', -0.0001, true], ['13', 0.0001, true], ['14', 0, false]] as const) {
  it(`P3.${id} ${control ? 'control: true — ' : ''}contact at sum of radii ${offset < 0 ? 'just inside' : offset > 0 ? 'just outside' : 'exactly touching'}`, () => {
    const data = quiet(); let state = start(data);
    state.player.punchCooldown = 100;
    const hostile = addHostile(state, data, -(state.player.radius + data.enemies.common.radius + offset), 0, { contactDamage: 8 });
    const initial = state.player.stability;
    state = step(state, neutralInput, data);
    expect(state.player.stability, 'contact damage requires strict circle overlap').toBe(initial - (offset < 0 ? hostile.contactDamage : 0));
    if (offset < 0) {
      expect(state.player.invulnTicks).toBeGreaterThan(0);
      expect(step(state, neutralInput, data).player.stability, 'existing iframes prevent repeated contact damage').toBe(state.player.stability);
    }
  });
}

it('P3.15 hitbox shapes copy player and common, powered-up and boss circles and shared arc', async () => {
  const { hitboxShapes } = await hitboxes();
  const geometry = simContract<Geometry>('punchGeometry');
  const data = quiet(); const state = start(data, true);
  state.player.x = 31; state.player.y = -29; state.player.radius += 0.5;
  for (const [i, kind] of (['common', 'powered', 'boss'] as const).entries()) {
    addHostile(state, data, 100 + i * 50, -50 - i * 10, { radius: data.enemies[kind].radius + i + 0.25 }, kind);
  }
  const shapes = hitboxShapes(state, data);
  expect(shapes.player).toEqual(expect.objectContaining({ x: state.player.x, y: state.player.y, radius: state.player.radius }));
  expect(shapes.hostiles).toHaveLength(state.hostiles.length);
  expect(shapes.hostiles).toEqual(expect.arrayContaining(state.hostiles.map(h => expect.objectContaining({ x: h.x, y: h.y, radius: h.radius }))));
  expect(shapes.arc, 'overlay arc must deep-equal punchGeometry').toEqual(geometry(state, data));
});

it('P3.16 debug query enables hitboxes exactly for debug=1', async () => {
  const { isHitboxOverlayEnabled: enabled } = await moduleContract<{ isHitboxOverlayEnabled: (search: string) => boolean }>('src/app/debug.ts', ['isHitboxOverlayEnabled']);
  for (const search of ['?debug=1', '?seed=3&debug=1']) expect(enabled(search), search).toBe(true);
  for (const search of ['', '?debug=0', '?debug=10', '?xdebug=1']) expect(enabled(search), search).toBe(false);
});
