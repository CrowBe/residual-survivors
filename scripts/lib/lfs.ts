/** First line of a Git LFS pointer. The header is longer than 40 bytes. */
export const LFS_POINTER_HEADER = 'version https://git-lfs.github.com/spec/v1';

/**
 * Read the first line in full. A CRLF pointer keeps `\r` inside a window that
 * stops one byte after the header, so the newline is cut off and the comparison misses.
 */
export function isLfsPointer(bytes: Buffer): boolean {
  const scan = bytes.subarray(0, Math.min(bytes.length, 1024));
  const newline = scan.indexOf(0x0a);
  const slice = newline < 0 ? scan : scan.subarray(0, newline);
  const line = slice.toString('utf8').replace(/\r$/, '');
  return line === LFS_POINTER_HEADER;
}

export function assertNotLfsPointer(bytes: Buffer, path: string): void {
  if (isLfsPointer(bytes)) throw new Error(`${path} is still a Git LFS pointer`);
}
