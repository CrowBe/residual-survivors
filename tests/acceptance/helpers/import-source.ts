import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitFixture, put, repoRoot, runProgram } from './scratch';

// Fixed input set from the brief and the base importer's INPUTS, including its chain GLB.
export const importInputs = [
  'assets/exports/residuals/residual.glb',
  'assets/exports/subjects/shared_subject/droplet.glb',
  'assets/exports/subjects/shared_subject/shared_subject_meshy6_chain_walk.glb',
  'assets/exports/vfx/droplet_expressions.png',
  'GLOSSARY.md',
] as const;

function realGlb(): Buffer {
  // A valid GLB 2 container with an empty scene. No LFS-like text; rendering may fall back.
  const raw = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] });
  const body = Buffer.from(raw.padEnd(Math.ceil(raw.length / 4) * 4, ' '));
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + body.length, 8);
  header.writeUInt32LE(body.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, body]);
}

export async function withSource<T>(probe: (source: { dir: string; sha: string }) => Promise<T>, replacement?: { path: string; bytes: Buffer }): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'rs-verbendings-source-'));
  try {
    for (const path of importInputs) {
      let bytes = realGlb();
      if (path.endsWith('.png')) bytes = readFileSync(join(repoRoot, 'public/assets/verbendings/burn-0.png'));
      if (path === 'GLOSSARY.md') bytes = Buffer.from('**Residual**: a survivor.\n**Subject**: holds a Verb. BURN GROW FREEZE VIOLENTLY\n');
      put(dir, path, replacement?.path === path ? replacement.bytes : bytes);
    }
    return await probe({ dir, sha: commitFixture(dir) });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export function importArgs(source: { dir: string; sha: string }): string[] {
  return ['run', 'import:verbendings', '--', '--sha', source.sha, '--source', source.dir];
}

export async function chromiumUnavailable(): Promise<string> {
  const probe = `import { chromium } from '@playwright/test';
    try {
      const browser = await chromium.launch({headless:true, timeout:8000, args:['--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
      await browser.close();
    } catch (error) { console.error(String(error)); process.exit(1); }`;
  const result = await runProgram(repoRoot, process.execPath, ['--input-type=module', '-e', probe], {}, 10_000);
  return result.code === 0 && !result.timedOut ? '' : `Chromium cannot be launched (${result.timedOut ? 'probe deadline' : result.code}): ${result.output}`;
}
