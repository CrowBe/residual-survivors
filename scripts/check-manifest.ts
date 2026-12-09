import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

interface ManifestFile {
  path: string;
  sha256: string;
  bytes: number;
}

interface Manifest {
  sourceRepo: string;
  sourceSha: string;
  files: ManifestFile[];
}

function walk(dir: string, root: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, root, out);
    else if (entry.isFile()) out.push(relative(root, abs).split('\\').join('/'));
  }
}

export function checkManifestAt(root: string): string[] {
  const errors: string[] = [];
  const manifestPath = join(root, 'assets-manifest.json');
  if (!existsSync(manifestPath)) return ['assets-manifest.json is missing'];
  let manifest: Manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
  } catch {
    return ['assets-manifest.json is not valid JSON'];
  }
  if (!/^[0-9a-f]{40}$/.test(manifest.sourceSha ?? '')) {
    errors.push('sourceSha is not a 40-hex SHA');
  }
  if (!Array.isArray(manifest.files)) return [...errors, 'manifest files must be an array'];
  const listed = new Set<string>();
  for (const file of manifest.files) {
    if (!file?.path || typeof file.sha256 !== 'string') {
      errors.push('a manifest entry is missing path or sha256');
      continue;
    }
    listed.add(file.path);
    const abs = join(root, file.path);
    if (!existsSync(abs)) {
      errors.push(`missing ${file.path}`);
      continue;
    }
    const bytes = readFileSync(abs);
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (bytes.length !== file.bytes) errors.push(`${file.path} byte size ${bytes.length} !== ${file.bytes}`);
    if (hash !== file.sha256) errors.push(`${file.path} sha256 mismatch`);
  }
  const present = walkFiles(root);
  present.push('data/glossary.json');
  const required = [...new Set(present)];
  for (const path of required) {
    if (!existsSync(join(root, path))) errors.push(`required file missing on disk: ${path}`);
    if (!listed.has(path)) errors.push(`unlisted ${path}`);
  }
  for (const path of listed) {
    const allowed = path.startsWith('public/assets/verbendings/') || path === 'data/glossary.json';
    if (!allowed) errors.push(`unexpected manifest path ${path}`);
  }
  return errors;
}

function walkFiles(root: string): string[] {
  const out: string[] = [];
  walk(join(root, 'public/assets/verbendings'), root, out);
  return out;
}

function main(): void {
  const errors = checkManifestAt(process.cwd());
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  console.log('manifest ok');
}

if (process.argv[1] && process.argv[1].endsWith('check-manifest.ts')) main();
