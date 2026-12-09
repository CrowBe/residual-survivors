import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { loadGameData } from '../src/data/load';
import type { GameData } from '../src/data/types';
import { GlossarySchema } from '../schemas/glossary';
import { ImportRenderSchema, type ImportRender } from '../schemas/import-render';
import { parseGlossary } from './lib/glossary';
import { sha256 } from './lib/hash';
import { assertNotLfsPointer, isLfsPointer } from './lib/lfs';

const SOURCE_REPO = 'https://github.com/CrowBe/VerbEndings';
const PINNED_PROVENANCE = 'CrowBe/VerbEndings';
const INPUTS = [
  'GLOSSARY.md',
  'assets/exports/residuals/residual.glb',
  'assets/exports/subjects/shared_subject/droplet.glb',
  'assets/exports/subjects/shared_subject/shared_subject_meshy6_chain_walk.glb',
  'assets/exports/vfx/droplet_expressions.png',
];

interface SourceRecord {
  path: string;
  gitBlob: string;
  lfsOid: string | null;
  contentSha256: string;
}

interface ManifestFile {
  path: string;
  sha256: string;
  bytes: number;
  sources: SourceRecord[];
  transformation: { kind: string; params?: unknown };
  provenance: string;
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function git(repo: string, args: string[], encoding: 'utf8'): string;
function git(repo: string, args: string[]): Buffer;
function git(repo: string, args: string[], encoding?: 'utf8'): string | Buffer {
  return execFileSync('git', args, { cwd: repo, encoding, maxBuffer: 64 * 1024 * 1024 });
}

function assertNotPointer(bytes: Buffer, path: string): void {
  assertNotLfsPointer(bytes, path);
}

function sourceRecord(repo: string, path: string): SourceRecord {
  const gitBlob = git(repo, ['rev-parse', `HEAD:${path}`], 'utf8').trim();
  const object = git(repo, ['cat-file', '-p', `HEAD:${path}`]);
  const header = object.subarray(0, 1024).toString('utf8');
  let lfsOid: string | null = null;
  if (isLfsPointer(object)) {
    lfsOid = header.match(/oid (sha256:[0-9a-f]{64})/)?.[1] ?? null;
    if (!lfsOid) throw new Error(`Could not read the LFS oid for ${path}`);
  }
  const bytes = readFileSync(join(repo, path));
  assertNotPointer(bytes, path);
  return { path, gitBlob, lfsOid, contentSha256: sha256(bytes) };
}

function obtain(sha: string, source: string | undefined): string {
  if (source) {
    const head = git(source, ['rev-parse', 'HEAD'], 'utf8').trim();
    if (head !== sha) throw new Error(`--source HEAD ${head} does not equal ${sha}`);
    return source;
  }
  const dir = mkdtempSync(join(tmpdir(), 'verbendings-'));
  execFileSync('git', ['clone', '--filter=blob:none', '--no-checkout', `${SOURCE_REPO}.git`, dir], {
    stdio: 'inherit',
  });
  execFileSync('git', ['fetch', '--depth', '1', 'origin', sha], { cwd: dir, stdio: 'inherit' });
  execFileSync('git', ['checkout', 'FETCH_HEAD'], { cwd: dir, stdio: 'inherit' });
  const include = INPUTS.filter((path) => path !== 'GLOSSARY.md').join(',');
  execFileSync('git', ['lfs', 'pull', `--include=${include}`], { cwd: dir, stdio: 'inherit' });
  const head = git(dir, ['rev-parse', 'HEAD'], 'utf8').trim();
  if (head !== sha) throw new Error(`checked out ${head}, expected ${sha}`);
  return dir;
}

function dataUrlBytes(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  return Buffer.from(dataUrl.slice(comma + 1), 'base64');
}

async function serve(repoRoot: string, html: string): Promise<{ server: Server; port: number }> {
  const threeRoot = join(process.cwd(), 'node_modules/three');
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.glb': 'model/gltf-binary',
  };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname.includes('..')) {
        res.writeHead(400);
        res.end();
        return;
      }
      let file = html;
      if (pathname.startsWith('/three/')) file = join(threeRoot, pathname.slice('/three/'.length));
      else if (pathname.startsWith('/source/')) file = join(repoRoot, pathname.slice('/source/'.length));
      else if (pathname !== '/render.html') {
        res.writeHead(404);
        res.end();
        return;
      }
      const bytes = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(bytes);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { server, port };
}

function writeOut(path: string, bytes: Buffer): { sha256: string; bytes: number } {
  mkdirSync(join(process.cwd(), path, '..'), { recursive: true });
  writeFileSync(path, bytes);
  return { sha256: sha256(bytes), bytes: bytes.length };
}

function loadPaint(): ImportRender {
  return ImportRenderSchema.parse(JSON.parse(readFileSync('data/import-render.json', 'utf8')));
}

type PushFile = (
  path: string,
  bytes: Buffer,
  sources: SourceRecord[],
  transformation: ManifestFile['transformation'],
  provenance: string,
) => void;

async function renderModel(
  repo: string,
  page: Page,
  push: PushFile,
  sha: string,
  render: GameData['render'],
  paint: ImportRender,
  sourcePath: string,
  fractions: number[],
  outPaths: string[],
  bodyKey: string,
  markKey: string,
): Promise<void> {
  const source = sourceRecord(repo, sourcePath);
  const provenance = `from ${PINNED_PROVENANCE} at ${sha}, path ${sourcePath}`;
  const renderParams = {
    elevationDeg: render.elevationDeg,
    yawDeg: render.yawDeg,
    outputPx: render.outputPx,
    renderPx: render.renderPx,
    padding: render.padding,
    alphaCutoff: render.alphaCutoff,
    ambient: render.ambient,
    directional: render.directional,
    lightYawDeg: render.lightYawDeg,
    lightElevDeg: render.lightElevDeg,
    recenter: render.recenter,
    lockHipXZ: render.lockHipXZ,
    clearColour: paint.clearColour,
    lightColour: paint.lightColour,
    halfTurnDegrees: paint.halfTurnDegrees,
    cameraFit: paint.cameraFit,
    camera: paint.camera,
  };
  const recorded = {
    palette: { ...paint.silhouette.palette },
    proportions: { ...paint.silhouette.proportions },
    near: paint.camera.near,
    far: paint.camera.far,
  };
  try {
    const frames = await page.evaluate(
      async (options) => window.__renderGlb(options),
      {
        url: `/source/${sourcePath}`,
        fractions,
        ...renderParams,
      },
    );
    if (frames.length !== outPaths.length) throw new Error(`expected ${outPaths.length} frames, got ${frames.length}`);
    if (frames.some((frame) => frame.opaque < paint.minOpaque)) throw new Error('render was blank');
    frames.forEach((frame, index) => {
      const path = outPaths[index];
      if (!path) return;
      push(path, dataUrlBytes(frame.url), [source], { kind: 'render', params: { ...renderParams, fraction: fractions[index] ?? 0 } }, provenance);
    });
    console.log(`rendered ${sourcePath}`);
  } catch (error) {
    const onDisk = readFileSync(join(repo, sourcePath));
    if (isLfsPointer(onDisk)) throw new Error(`${sourcePath} is still a Git LFS pointer`);
    const message = error instanceof Error ? error.message : 'render failed';
    console.warn(`flat fallback for ${sourcePath}: ${message}`);
    const body = paint.silhouette.palette[bodyKey] ?? '';
    const mark = paint.silhouette.palette[markKey] ?? '';
    if (!body || !mark) throw new Error(`missing paint colour ${bodyKey}`);
    const blank = await page.evaluate((options) => window.__silhouette(options), {
      outputPx: render.outputPx,
      body,
      mark,
      proportions: recorded.proportions,
    });
    for (const path of outPaths) {
      push(
        path,
        dataUrlBytes(blank.url),
        [source],
        {
          kind: 'silhouette',
          params: {
            reason: message,
            outputPx: render.outputPx,
            silhouette: { palette: recorded.palette, proportions: recorded.proportions },
            camera: { near: recorded.near, far: recorded.far },
          },
        },
        `${provenance}. Flat placeholder because rendering failed: ${message}`,
      );
    }
  }
}

async function main(): Promise<void> {
  const sha = arg('--sha');
  if (!sha || !/^[0-9a-f]{40}$/.test(sha)) {
    console.error('usage: npm run import:verbendings -- --sha <40-hex> [--source <checkout>]');
    process.exit(1);
  }
  const repo = obtain(sha, arg('--source'));
  for (const path of INPUTS) assertNotPointer(readFileSync(join(repo, path)), path);
  const render = loadGameData().render;
  const paint = loadPaint();
  const glossary = GlossarySchema.parse(
    parseGlossary(readFileSync(join(repo, 'GLOSSARY.md'), 'utf8'), {
      sourceRepo: SOURCE_REPO,
      sourceSha: sha,
      sourcePath: 'GLOSSARY.md',
    }),
  );
  const glossaryPath = 'data/glossary.json';
  const glossaryBytes = Buffer.from(`${JSON.stringify(glossary, null, 2)}\n`);
  writeFileSync(glossaryPath, glossaryBytes);

  const { server, port } = await serve(repo, join(process.cwd(), 'scripts/render-page.html'));
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: render.renderPx, height: render.renderPx } });
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/render.html`);
  await page.waitForFunction(() => window.__ready === true);

  const files: ManifestFile[] = [];
  const push = (
    path: string,
    bytes: Buffer,
    sources: SourceRecord[],
    transformation: ManifestFile['transformation'],
    provenance: string,
  ): void => {
    const written = writeOut(path, bytes);
    files.push({ path, ...written, sources, transformation, provenance });
  };

  await renderModel(repo, page, push, sha, render, paint, 'assets/exports/residuals/residual.glb', [0], ['public/assets/verbendings/residual-idle.png'], 'residualBody', 'residualMark');
  await renderModel(repo, page, push, sha, render, paint, 'assets/exports/subjects/shared_subject/droplet.glb', [0], ['public/assets/verbendings/subject-idle.png'], 'subjectBody', 'subjectMark');
  await renderModel(
    repo,
    page,
    push,
    sha,
    render,
    paint,
    'assets/exports/subjects/shared_subject/shared_subject_meshy6_chain_walk.glb',
    render.walkFractions,
    render.walkFractions.map((_, index) => `public/assets/verbendings/subject-walk-${index}.png`),
    'walkBody',
    'walkMark',
  );

  const sheet = sourceRecord(repo, 'assets/exports/vfx/droplet_expressions.png');
  const cellW = render.expression.cellWidth;
  const cellH = render.expression.cellHeight;
  for (const [index, column] of render.expression.burnColumns.entries()) {
    const cropped = await page.evaluate(
      (options) => window.__crop(options),
      {
        url: '/source/assets/exports/vfx/droplet_expressions.png',
        x: column * cellW,
        y: render.expression.burnRow * cellH,
        sw: cellW,
        sh: cellH,
        outputPx: render.outputPx,
        alphaCutoff: render.alphaCutoff,
      },
    );
    const path = `public/assets/verbendings/burn-${index}.png`;
    push(
      path,
      dataUrlBytes(cropped.url),
      [sheet],
      {
        kind: 'crop',
        params: { x: column * cellW, y: render.expression.burnRow * cellH, cellWidth: cellW, cellHeight: cellH, outputPx: render.outputPx },
      },
      `from ${PINNED_PROVENANCE} at ${sha}, path assets/exports/vfx/droplet_expressions.png`,
    );
  }

  push(
    glossaryPath,
    glossaryBytes,
    [sourceRecord(repo, 'GLOSSARY.md')],
    { kind: 'parse', params: { terms: glossary.terms.length, verbs: glossary.verbs, adverbs: glossary.adverbs } },
    `from ${PINNED_PROVENANCE} at ${sha}, path GLOSSARY.md`,
  );

  const manifest = {
    sourceRepo: SOURCE_REPO,
    sourceSha: sha,
    files,
  };
  writeFileSync('assets-manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
  await browser.close();
  server.close();
  if (pageErrors.length > 0) console.warn(pageErrors.join('\n'));
  console.log(`wrote ${files.length} manifest entries`);
}

declare global {
  interface Window {
    __ready?: boolean;
    __renderGlb: (options: Record<string, unknown>) => Promise<{ url: string; opaque: number }[]>;
    __crop: (options: Record<string, unknown>) => Promise<{ url: string; opaque: number }>;
    __silhouette: (options: Record<string, unknown>) => { url: string; opaque: number };
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
