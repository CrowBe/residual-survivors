import { describe, expect, it } from 'vitest';
import { parseGlossary } from '../../scripts/lib/glossary';

describe('glossary parser', () => {
  it('collects bold terms, Verbs and Adverbs', () => {
    const markdown = [
      '- A **Residual** is a previous-generation Droplet.',
      '- **BURN** is written in capitals, alongside GROW and FREEZE.',
      'The oldest Residual developed the Adverb VIOLENTLY.',
      'PVP and SAD stay out because they are shorter than four letters.',
    ].join('\n');
    const glossary = parseGlossary(markdown, {
      sourceRepo: 'https://github.com/CrowBe/VerbEndings',
      sourceSha: 'eea26b6f102fb1388e981f5efad7fd9497a79dd0',
      sourcePath: 'GLOSSARY.md',
    });
    expect(glossary.terms.map((term) => term.term)).toContain('Residual');
    expect(glossary.verbs).toEqual(['BURN', 'FREEZE', 'GROW']);
    expect(glossary.adverbs).toEqual(['VIOLENTLY']);
  });
});
