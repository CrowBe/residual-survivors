import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadGameData, parseGameData } from '../../src/data/load';
import { GlossarySchema } from '../../schemas/glossary';

describe('game data', () => {
  it('accepts the committed data files', () => {
    const data = loadGameData();
    expect(data.verb.id).toBe('BURN');
    expect(data.verb.tiers.map((tier) => tier.id)).toEqual(['BURN']);
    expect(data.adverbs.offered).toEqual(['VIOLENTLY']);
    expect(data.adverbs.cap).toBe(1);
    expect(data.echoes.cap).toBe(3);
    expect(data.echoes.catalogue).toEqual([]);
    expect(data.run.seconds).toBe(900);
  });

  it('rejects a negative tickHz and names that field', () => {
    const fixture = JSON.parse(readFileSync('tests/fixtures/broken-data.json', 'utf8')) as { sim: { tickHz: number } };
    const valid = structuredClone(loadGameData());
    expect(fixture.sim.tickHz).toBe(-5);
    valid.sim.tickHz = -5;
    expect(fixture).toEqual(valid);
    expect(() => parseGameData(fixture)).toThrow(/sim\.tickHz/);
  });

  it('requires Verb and Adverb ids to exist in the glossary', () => {
    const data = loadGameData();
    const glossary = GlossarySchema.parse(JSON.parse(readFileSync('data/glossary.json', 'utf8')));
    expect(glossary.verbs).toContain(data.verb.id);
    for (const tier of data.verb.tiers) expect(glossary.verbs).toContain(tier.id);
    for (const id of data.adverbs.offered) expect(glossary.adverbs).toContain(id);
    expect(glossary.terms.some((term) => term.term === 'Residual')).toBe(true);
    expect(glossary.terms.some((term) => term.term === 'Assumption')).toBe(true);
  });
});
