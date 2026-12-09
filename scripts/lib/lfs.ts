/** First line of a Git LFS pointer, after a BOM, blank lines and trailing header whitespace. */
export const LFS_POINTER_HEADER = 'version https://git-lfs.github.com/spec/v1';

const MAX_LEADING = 64 * 1024;
const MAX_LINE = 256;

function isSpace(byte: number): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d;
}

/**
 * A pointer is text whose first non-empty line is the LFS header.
 * Line endings may be LF, CRLF or CR. A UTF-8 BOM, blank lines and trailing
 * spaces or tabs on the header do not make it a model.
 */
export function isLfsPointer(bytes: Buffer): boolean {
  let index = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) index = 3;
  const leadingLimit = Math.min(bytes.length, index + MAX_LEADING);
  while (index < leadingLimit && isSpace(bytes[index] ?? 0)) index += 1;
  if (index >= bytes.length || isSpace(bytes[index] ?? 0)) return false;
  let end = index;
  const lineLimit = Math.min(bytes.length, index + MAX_LINE);
  while (end < lineLimit && bytes[end] !== 0x0a && bytes[end] !== 0x0d) end += 1;
  if (end === lineLimit && end < bytes.length && bytes[end] !== 0x0a && bytes[end] !== 0x0d) return false;
  const line = bytes.subarray(index, end).toString('utf8').replace(/[ \t]+$/, '');
  return line === LFS_POINTER_HEADER;
}

export function assertNotLfsPointer(bytes: Buffer, path: string): void {
  if (isLfsPointer(bytes)) throw new Error(`${path} is still a Git LFS pointer`);
}
