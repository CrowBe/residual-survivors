import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { chromiumUnavailable, importArgs, importInputs, withSource } from './helpers/import-source';
import { readRenderData, renderProbeData, type ImportRenderData } from './helpers/render-data';
import { completed, json, put, repoRoot, run, withScratch } from './helpers/scratch';

const unavailable = await chromiumUnavailable();
if (unavailable) console.warn(`C4.06 silhouette render skipped: ${unavailable}`);

describe('C4 silhouette render data and provenance', () => {
  it('C4.01 data: import-render file has palette, proportions and camera clip planes', async () => {
    await withScratch(async (scratch) => {
      const data = readRenderData(scratch.dir);
      expect(Object.keys(data.silhouette.palette).length, 'silhouette palette must be non-empty').toBeGreaterThan(0);
      for (const value of Object.values(data.silhouette.palette)) expect(value, 'palette entries must be #rrggbb').toMatch(/^#[0-9a-f]{6}$/i);
      expect(Object.keys(data.silhouette.proportions).length, 'silhouette proportions must be non-empty').toBeGreaterThan(0);
      for (const value of Object.values(data.silhouette.proportions)) expect(Number.isFinite(value), 'proportions must be finite numbers').toBe(true);
      expect(Number.isFinite(data.camera.near) && Number.isFinite(data.camera.far), 'camera clip planes must be finite numbers').toBe(true);
      expect(data.camera.near, 'camera near must precede far').toBeLessThan(data.camera.far);
      const result = await run(scratch.dir, ['run', 'check:data']);
      completed(result);
      expect(result.code, `valid import render data must pass check:data: ${result.output}`).toBe(0);
    });
  }, 25_000);

  const corruptions: [string, string, (data: ImportRenderData) => void][] = [
    ['C4.02', 'invalid palette colour', (data) => { data.silhouette.palette[Object.keys(data.silhouette.palette)[0]!] = 'red'; }],
    ['C4.03', 'non-number proportion', (data) => { Object.assign(data.silhouette.proportions, { [Object.keys(data.silhouette.proportions)[0]!]: 'wide' }); }],
    ['C4.04', 'near at or beyond far', (data) => { data.camera.near = data.camera.far; }],
  ];

  it.each(corruptions)('%s check:data: rejects %s', async (id, _label, corrupt) => {
    await withScratch(async (scratch) => {
      const data = renderProbeData(scratch.dir);
      corrupt(data);
      put(scratch.dir, 'data/import-render.json', JSON.stringify(data));
      const result = await run(scratch.dir, ['run', 'check:data']);
      completed(result);
      expect(result.code, 'check:data must reject invalid import-render data').not.toBe(0);
      if (id === 'C4.04') {
        data.camera.near = data.camera.far + 1;
        put(scratch.dir, 'data/import-render.json', JSON.stringify(data));
        const beyond = await run(scratch.dir, ['run', 'check:data']);
        completed(beyond);
        expect(beyond.code, 'check:data must also reject near greater than far').not.toBe(0);
      }
    });
  }, 25_000);

  it('C4.05 check:data: rejects missing import-render file', async () => {
    await withScratch(async (scratch) => {
      rmSync(join(scratch.dir, 'data/import-render.json'), { force: true });
      const result = await run(scratch.dir, ['run', 'check:data']);
      completed(result);
      expect(result.code, 'check:data must reject missing import-render data').not.toBe(0);
    });
  }, 25_000);

  it.skipIf(Boolean(unavailable))('C4.06 importer: silhouette params copy changed palette, proportions and clip planes', async () => {
    await withScratch(async (scratch) => {
      const data = renderProbeData(scratch.dir);
      const colour = Object.keys(data.silhouette.palette)[0]!;
      const proportion = Object.keys(data.silhouette.proportions)[0]!;
      data.silhouette.palette[colour] = data.silhouette.palette[colour] === '#123456' ? '#654321' : '#123456';
      data.silhouette.proportions[proportion] = data.silhouette.proportions[proportion]! * 0.9;
      put(scratch.dir, 'data/import-render.json', JSON.stringify(data));
      await withSource(async (source) => {
        // GLB magic passes pointer classification; a truncated container cannot render.
        const result = await run(scratch.dir, importArgs(source), {}, 25_000);
        completed(result);
        expect(result.code, `silhouette fallback must complete: ${result.output}`).toBe(0);
        const manifest = json(scratch.dir, 'assets-manifest.json') as { files: { transformation: { kind: string; params?: Record<string, unknown> } }[] };
        const silhouettes = manifest.files.filter((entry) => entry.transformation.kind === 'silhouette');
        expect(silhouettes.length, 'unrenderable GLB must produce a silhouette manifest entry').toBeGreaterThan(0);
        for (const entry of silhouettes) {
          // Extra params (reason, size, etc.) are allowed. Contracted groups are exact copies.
          const params = entry.transformation.params;
          expect(params, 'silhouette params must record render data').toBeDefined();
          // The contract names groups, not a particular nesting within params. Accept
          // palette/proportions directly or under silhouette, as well as extra params.
          const silhouette = (params?.silhouette ?? params) as ImportRenderData['silhouette'] | undefined;
          expect(silhouette?.palette, 'manifest palette must deep-equal the changed data').toEqual(data.silhouette.palette);
          expect(silhouette?.proportions, 'manifest proportions must deep-equal the changed data').toEqual(data.silhouette.proportions);
          const camera = params?.camera as ImportRenderData['camera'] | undefined;
          expect(camera && { near: camera.near, far: camera.far }, 'manifest clip planes must deep-equal the data').toEqual({ near: data.camera.near, far: data.camera.far });
        }
      }, { path: importInputs[0], bytes: Buffer.from('glTF\x02\x00\x00\x00broken') });
    });
  }, 35_000);

  it('C4.07 static guard: silhouette and camera functions contain no render tunable literals', () => {
    const violations: string[] = [];
    const allowed = new Set([0, 1, 2, -1, 0.5]);
    for (const file of ['scripts/render-page.html', 'scripts/import-verbendings.ts']) {
      const source = readFileSync(join(repoRoot, file), 'utf8');
      for (const match of source.matchAll(/#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi)) violations.push(`${file}: colour ${match[0]}`);
      const script = file.endsWith('.html') ? [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]).join('\n') : source;
      const ast = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      // Scan entire function bodies that mention silhouettes or camera construction/clipping,
      // regardless of their names. Importer main contains the palette/fallback call sites.
      // AST traversal ignores comments, strings and digits embedded in identifiers. Unrelated
      // functions (SHA validation, I/O, etc.) are outside the scan. Pixel sizes inside selected
      // functions must also come from data; structural 0/1/2/-1/0.5 remain permitted.
      const numbers = (node: ts.Node): void => {
        if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
          if (!allowed.has(-Number(node.operand.text))) violations.push(`${file}: number ${node.getText(ast)}`);
          return;
        }
        if (ts.isNumericLiteral(node) && !allowed.has(Number(node.text))) violations.push(`${file}: number ${node.getText(ast)}`);
        ts.forEachChild(node, numbers);
      };
      const visit = (node: ts.Node): void => {
        if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) && /silhouette|(?:Orthographic|Perspective)Camera|\bcamera\b[\s\S]*\b(?:near|far)\b/i.test(node.getText(ast))) {
          numbers(node);
          return;
        }
        ts.forEachChild(node, visit);
      };
      visit(ast);
    }
    expect(violations, 'silhouette palette/proportions and camera tunables must come from data').toEqual([]);
  });
});
