import { expect, it } from 'vitest';
import { completed, json, put, run, withScratch } from '../helpers/scratch';
import { onePunch, quiet, relative, renderGeometry, simContract, start, violentRow, type Geometry } from './helpers';

it('P4.01 VIOLENTLY data supplies exact damage, range, arc multipliers and a tint', () => {
  const row = violentRow(quiet());
  expect(row.punchDamageMultiplier, 'VIOLENTLY punchDamageMultiplier must be 2.0').toBe(2);
  expect(row.punchRangeMultiplier).toBe(1.2); expect(row.punchArcMultiplier).toBe(1.15);
  expect(row.punchTint).toMatch(/^#[0-9a-f]{6}$/i);
});

it('P4.02 control: true — VIOLENTLY keeps its main knockbackMultiplier', () => {
  expect(violentRow(quiet()).knockbackMultiplier).toBe(1.5);
});

it('P4.03 effective geometry applies VIOLENTLY range and half-arc multipliers', () => {
  const geometry = simContract<Geometry>('punchGeometry'); const data = quiet();
  const base = geometry(start(data), data); const violent = geometry(start(data, true), data);
  relative(base.range, data.punch.range); relative(base.halfArcRadians, data.punch.halfArcRadians);
  relative(violent.range, data.punch.range * 1.2); relative(violent.halfArcRadians, data.punch.halfArcRadians * 1.15);
});

it('P4.04 one VIOLENTLY automatic punch deals exactly twice the unmodified damage', () => {
  const data = quiet(); const base = onePunch(data, false, data.punch.range * 0.7);
  const violent = onePunch(data, true, data.punch.range * 0.7);
  expect(base, 'unmodified automatic punch must deal base data damage').toBe(data.punch.damage);
  expect(violent, 'VIOLENTLY automatic punch must deal twice base damage').toBe(data.punch.damage * 2);
  relative(violent / base, 2);
});

it('P4.05 a target beyond base range is hit only with VIOLENTLY', () => {
  const data = quiet(); const distance = data.punch.range * 1.1;
  expect(onePunch(data, false, distance, 0, 1), 'base punch must miss beyond its circle reach').toBe(0);
  expect(onePunch(data, true, distance, 0, 1), 'VIOLENTLY must hit inside its extended range').toBeGreaterThan(0);
});

it('P4.06 VIOLENTLY hits between base and widened angles and misses beyond the widened edge', () => {
  const data = quiet(); const distance = data.punch.range * 0.8; const radius = 0.01;
  const between = data.punch.halfArcRadians * 1.075;
  const outside = data.punch.halfArcRadians * 1.15 + 0.01;
  expect(onePunch(data, false, distance, between, radius), 'base angle must miss').toBe(0);
  expect(onePunch(data, true, distance, between, radius), 'widened angle must hit').toBeGreaterThan(0);
  expect(onePunch(data, true, distance, outside, radius), 'circle beyond widened edge must miss').toBe(0);
});

it('P4.07 VIOLENTLY wedge uses the effective range, arc and data tint', async () => {
  const { punchWedge } = await renderGeometry(['punchWedge']); const data = quiet();
  const wedge = punchWedge(start(data, true), data);
  relative(wedge.range, data.punch.range * 1.2); relative(wedge.halfArcRadians, data.punch.halfArcRadians * 1.15);
  expect(wedge.tint).toBe(violentRow(data).punchTint);
});

it('P4.08 check:data requires the new VIOLENTLY fields', async () => {
  await withScratch(async scratch => {
    const original = json(scratch.dir, 'data/adverb.json') as { modifiers: Record<string, unknown>[] };
    for (const field of ['punchDamageMultiplier', 'punchRangeMultiplier', 'punchArcMultiplier', 'knockbackMultiplier', 'punchTint']) {
      const candidate = structuredClone(original);
      const row = candidate.modifiers.find(row => row.id === 'VIOLENTLY')!;
      delete row[field];
      put(scratch.dir, 'data/adverb.json', JSON.stringify(candidate));
      const result = await run(scratch.dir, ['run', 'check:data']); completed(result);
      expect(result.code, `check:data must require VIOLENTLY.${field}`).not.toBe(0);
    }
  });
}, 30_000);

it('P4.09 check:data accepts the new fields and rejects invalid multiplier types, values and tint', async () => {
  await withScratch(async scratch => {
    const original = json(scratch.dir, 'data/adverb.json') as { modifiers: Record<string, unknown>[] };
    const valid = structuredClone(original);
    Object.assign(valid.modifiers.find(row => row.id === 'VIOLENTLY')!, {
      punchDamageMultiplier: 2, punchRangeMultiplier: 1.2, punchArcMultiplier: 1.15, punchTint: '#12abef',
    });
    put(scratch.dir, 'data/adverb.json', JSON.stringify(valid));
    const accepted = await run(scratch.dir, ['run', 'check:data']); completed(accepted);
    expect(accepted.code, 'check:data must accept valid VIOLENTLY range, arc and tint fields').toBe(0);
    const corruptions: [string, unknown][] = [];
    for (const key of ['punchDamageMultiplier', 'punchRangeMultiplier', 'punchArcMultiplier', 'knockbackMultiplier']) {
      for (const value of ['2', 0, -1]) corruptions.push([key, value]);
    }
    for (const value of ['red', '#abc', '#12345g', 123]) corruptions.push(['punchTint', value]);
    for (const [key, value] of corruptions) {
      const candidate = structuredClone(valid);
      candidate.modifiers.find(row => row.id === 'VIOLENTLY')![key] = value;
      put(scratch.dir, 'data/adverb.json', JSON.stringify(candidate));
      const result = await run(scratch.dir, ['run', 'check:data']); completed(result);
      expect(result.code, `check:data must reject ${key}=${JSON.stringify(value)}`).not.toBe(0);
    }
  });
}, 45_000);
