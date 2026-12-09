import { mkdtempSync, readFileSync, writeFileSync, cpSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkManifestAt } from '../../scripts/check-manifest';

describe('asset manifest', () => {
  it('matches the committed files', () => {
    expect(checkManifestAt(process.cwd())).toEqual([]);
  });

  it('fails when a listed file is tampered, then the tree is left untouched', () => {
    const root = mkdtempSync(join(tmpdir(), 'manifest-'));
    cpSync('public/assets/verbendings', join(root, 'public/assets/verbendings'), { recursive: true });
    mkdirSync(join(root, 'data'), { recursive: true });
    cpSync('data/glossary.json', join(root, 'data/glossary.json'));
    cpSync('assets-manifest.json', join(root, 'assets-manifest.json'));
    const target = join(root, 'public/assets/verbendings/residual-idle.png');
    const bytes = readFileSync(target);
    const flipped = Buffer.from(bytes);
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    writeFileSync(target, flipped);
    const errors = checkManifestAt(root);
    expect(errors.some((error) => error.includes('residual-idle.png'))).toBe(true);
    expect(checkManifestAt(process.cwd())).toEqual([]);
  });
});
