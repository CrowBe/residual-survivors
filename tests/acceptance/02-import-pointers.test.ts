import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chromiumUnavailable, importArgs, importInputs, withSource } from './helpers/import-source';
import { assetSnapshot, completed, run, withScratch } from './helpers/scratch';

const header = 'version https://git-lfs.github.com/spec/v1';
const tail = `oid sha256:${'a'.repeat(64)}\nsize 123\n`;
const forms = [
  ['LF', `${header}\n${tail}`],
  ['CRLF', `${header}\n${tail}`.replaceAll('\n', '\r\n')],
  ['CR-only', `${header}\n${tail}`.replaceAll('\n', '\r')],
  ['UTF-8 BOM + LF', `\ufeff${header}\n${tail}`],
  ['leading blank line + LF', `\n${header}\n${tail}`],
  ['header trailing spaces and tab', `${header}  \t\n${tail}`],
  ['header after >1024 blank bytes', `${'\n'.repeat(2048)}${header}\n${tail}`],
] as const;
const cases = importInputs.flatMap((path, inputIndex) => forms.map(([form, bytes], formIndex) => [
  `C2.${String(inputIndex * forms.length + formIndex + 1).padStart(2, '0')}`, form, path, bytes,
] as const));
const unavailable = await chromiumUnavailable();
if (unavailable) console.warn(`C2.36 render control skipped: ${unavailable}`);

describe('C2 pointer classification at every importer input', () => {
  it.each(cases)('%s importer: refuses %s at %s before output', async (_id, _form, path, bytes) => {
    await withScratch(async (scratch) => {
      const before = assetSnapshot(scratch.dir);
      await withSource(async (source) => {
        // An unavailable browser makes accidental progress to rendering observable even on CI.
        const result = await run(scratch.dir, importArgs(source), { PLAYWRIGHT_BROWSERS_PATH: join(scratch.dir, 'no-browsers') });
        completed(result);
        expect(result.code, `pointer input must be refused: ${result.output}`).not.toBe(0);
        expect(result.output, `pointer refusal must name offending input ${path}`).toContain(path);
        expect(result.output, 'input must be refused for pointer reasons before Chromium/rendering').toMatch(/(?:git\s*lfs|lfs\s*pointer|pointer)/i);
        expect(assetSnapshot(scratch.dir), 'pointer refusal must leave manifest and output assets unchanged').toEqual(before);
      }, { path, bytes: Buffer.from(bytes) });
    });
  }, 25_000);

  it.skipIf(Boolean(unavailable))('C2.36 control: real GLB headers reach rendering without pointer refusal', async () => {
    await withScratch(async (scratch) => {
      await withSource(async (source) => {
        const result = await run(scratch.dir, importArgs(source), {}, 25_000);
        completed(result);
        expect(result.code, `real GLB input must be accepted: ${result.output}`).toBe(0);
        expect(result.output, 'real GLBs must not be classified as pointers').not.toMatch(/pointer/i);
      });
    });
  }, 35_000);

  it('C2.37 control: source at a different SHA is refused without output', async () => {
    await withScratch(async (scratch) => {
      const before = assetSnapshot(scratch.dir);
      await withSource(async (source) => {
        const result = await run(scratch.dir, importArgs({ ...source, sha: '0'.repeat(40) }));
        completed(result);
        expect(result.code, 'source HEAD mismatch must exit non-zero').not.toBe(0);
        expect(assetSnapshot(scratch.dir), 'SHA mismatch must leave manifest and output assets unchanged').toEqual(before);
      });
    });
  }, 25_000);
});
