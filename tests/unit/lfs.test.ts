import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertNotLfsPointer, isLfsPointer, LFS_POINTER_HEADER } from '../../scripts/lib/lfs';

const oid = `sha256:${'a'.repeat(64)}`;
const lfPointer = Buffer.from(`version https://git-lfs.github.com/spec/v1\noid ${oid}\nsize 12\n`, 'utf8');
const crlfPointer = Buffer.from(`version https://git-lfs.github.com/spec/v1\r\noid ${oid}\r\nsize 12\r\n`, 'utf8');

function git(dir: string, args: string[]): void {
  const result = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'git failed');
}

describe('LFS pointer refusal', () => {
  it('rejects an LF pointer and a CRLF pointer, and accepts a GLB header', () => {
    expect(lfPointer.subarray(0, 40).toString('utf8').startsWith(LFS_POINTER_HEADER)).toBe(false);
    const crlfWindow = crlfPointer.subarray(0, LFS_POINTER_HEADER.length + 1).toString('utf8');
    expect(crlfWindow.endsWith('\n')).toBe(false);
    expect(crlfWindow.endsWith('\r')).toBe(true);
    expect(isLfsPointer(lfPointer)).toBe(true);
    expect(isLfsPointer(crlfPointer)).toBe(true);
    expect(() => assertNotLfsPointer(crlfPointer, 'residual.glb')).toThrow(/residual\.glb is still a Git LFS pointer/);

    const glb = Buffer.alloc(64);
    glb.write('glTF', 0, 'utf8');
    glb.writeUInt32LE(2, 4);
    expect(isLfsPointer(glb)).toBe(false);
    expect(() => assertNotLfsPointer(glb, 'residual.glb')).not.toThrow();
  });

  it('the importer exits non-zero on a CRLF pointer instead of rendering it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lfs-pointer-'));
    git(dir, ['init', '-b', 'main']);
    git(dir, ['config', 'user.email', 'pointer@example.com']);
    git(dir, ['config', 'user.name', 'Pointer Test']);
    writeFileSync(join(dir, 'GLOSSARY.md'), 'Residual\n');
    const glbDir = join(dir, 'assets/exports/residuals');
    mkdirSync(glbDir, { recursive: true });
    writeFileSync(join(glbDir, 'residual.glb'), crlfPointer);
    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'pointer']);
    const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
    const result = spawnSync(
      'node_modules/.bin/tsx',
      ['scripts/import-verbendings.ts', '--sha', sha, '--source', dir],
      { encoding: 'utf8', timeout: 20_000 },
    );
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    expect(result.status, output).not.toBe(0);
    expect(output).toMatch(/residual\.glb is still a Git LFS pointer/);
    expect(output).not.toMatch(/silhouette fallback/);
  });
});
