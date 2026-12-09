/** First line of a Git LFS pointer. The header is longer than 40 bytes. */
export const LFS_POINTER_HEADER = 'version https://git-lfs.github.com/spec/v1';

export function isLfsPointer(bytes: Buffer): boolean {
  const line = bytes.subarray(0, LFS_POINTER_HEADER.length + 1).toString('utf8').split(/\r?\n/, 1)[0] ?? '';
  return line === LFS_POINTER_HEADER;
}

export function assertNotLfsPointer(bytes: Buffer, path: string): void {
  if (isLfsPointer(bytes)) throw new Error(`${path} is still a Git LFS pointer`);
}
