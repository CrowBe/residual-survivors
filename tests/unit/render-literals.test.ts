import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ALLOWED = new Set(['0', '1', '-1', '2']);

function literals(source: string): string[] {
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/'(?:\\.|[^'\\])*'/g, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, ' ')
    .replace(/`(?:\\.|[^`\\])*`/g, ' ');
  const found: string[] = [];
  const pattern = /(?<![A-Za-z0-9_])(-?\d+(?:\.\d+)?|0x[0-9a-fA-F]+)(?![A-Za-z0-9_])/g;
  for (const match of stripped.matchAll(pattern)) {
    const token = match[1];
    if (token && !ALLOWED.has(token)) found.push(token);
  }
  return found;
}

describe('render tunables', () => {
  it('keeps numeric literals in src/render to 0, 1, -1 and 2', () => {
    const root = 'src/render';
    const files = readdirSync(root).filter((file) => file.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const found = literals(readFileSync(join(root, file), 'utf8'));
      expect(found, `${file} has tunable literals ${found.join(', ')}`).toEqual([]);
    }
  });
});
