import { describe, expect, it } from 'vitest';
import { assertNotLfsPointer, isLfsPointer } from '../../scripts/lib/lfs';

const pointer = Buffer.from(
  'version https://git-lfs.github.com/spec/v1\noid sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\nsize 12\n',
  'utf8',
);

describe('LFS pointer refusal', () => {
  it('rejects a pointer whose header is longer than 40 bytes', () => {
    expect(pointer.length).toBeGreaterThan(40);
    expect(pointer.subarray(0, 40).toString('utf8').startsWith('version https://git-lfs.github.com/spec/v1')).toBe(false);
    expect(isLfsPointer(pointer)).toBe(true);
    expect(() => assertNotLfsPointer(pointer, 'residual.glb')).toThrow(/residual\.glb is still a Git LFS pointer/);
  });

  it('accepts a GLB magic header', () => {
    const glb = Buffer.alloc(64);
    glb.write('glTF', 0, 'utf8');
    glb.writeUInt32LE(2, 4);
    expect(isLfsPointer(glb)).toBe(false);
    expect(() => assertNotLfsPointer(glb, 'residual.glb')).not.toThrow();
  });
});
