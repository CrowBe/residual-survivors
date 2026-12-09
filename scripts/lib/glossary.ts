import type { Glossary } from '../../schemas/glossary';

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function parseGlossary(
  markdown: string,
  meta: { sourceRepo: string; sourceSha: string; sourcePath: string },
): Glossary {
  const terms = new Map<string, string>();
  for (const line of markdown.split('\n')) {
    if (!line.includes('**')) continue;
    const cleaned = line
      .replace(/^\s*[-*]\s*/, '')
      .replace(/\*\*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;
    for (const match of line.matchAll(/\*\*([^*]+)\*\*/g)) {
      const term = match[1]?.trim();
      if (!term) continue;
      const existing = terms.get(term);
      if (!existing || cleaned.length > existing.length) terms.set(term, cleaned);
    }
  }
  const caps = markdown.match(/\b[A-Z]{4,}\b/g) ?? [];
  const unique = [...new Set(caps)].sort(compareText);
  const adverbs = unique.filter((word) => word.endsWith('LY'));
  const verbs = unique.filter((word) => !word.endsWith('LY'));
  const termRows = [...terms.entries()]
    .map(([term, definition]) => ({ term, definition }))
    .sort((a, b) => compareText(a.term, b.term));
  return {
    sourceRepo: meta.sourceRepo,
    sourceSha: meta.sourceSha,
    sourcePath: meta.sourcePath,
    terms: termRows,
    verbs,
    adverbs,
  };
}
