import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect } from 'vitest';

export const repoRoot = resolve(process.cwd());

export function git(cwd: string, ...args: string[]): string {
  const result = spawnSync('git', args, {
    cwd, encoding: 'utf8', timeout: 10_000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  });
  if (result.error || result.status !== 0) throw new Error(`fixture git ${args.join(' ')}: ${result.error?.message ?? result.stderr}`);
  return result.stdout.trim();
}

export function commitFixture(cwd: string): string {
  git(cwd, 'init', '--quiet');
  git(cwd, 'config', 'user.name', 'Acceptance fixture');
  git(cwd, 'config', 'user.email', 'acceptance@example.invalid');
  git(cwd, 'config', 'core.hooksPath', '/dev/null');
  // A directory-only gitignore pattern does not exclude a node_modules symlink.
  git(cwd, 'add', '--all', '--', '.', ':!node_modules');
  git(cwd, '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'acceptance fixture');
  return git(cwd, 'rev-parse', 'HEAD');
}

export function put(cwd: string, path: string, contents: string | Buffer): void {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), contents);
}

export interface Scratch { dir: string; sha: string }

export async function withScratch<T>(probe: (scratch: Scratch) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'rs-acceptance-'));
  try {
    // Only tracked files, including the acceptance suite once staged/committed.
    const files = git(repoRoot, 'ls-files', '-z').split('\0').filter(Boolean);
    for (const file of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(join(repoRoot, file), join(dir, file));
    }
    symlinkSync(join(repoRoot, 'node_modules'), join(dir, 'node_modules'), 'dir');
    const sha = commitFixture(dir);
    return await probe({ dir, sha });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface ProcessResult { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; elapsedMs: number; output: string }

export async function run(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}, timeoutMs = 18_000): Promise<ProcessResult> {
  return runProgram(cwd, 'npm', args, env, timeoutMs);
}

export async function runProgram(cwd: string, command: string, args: string[], env: NodeJS.ProcessEnv = {}, timeoutMs = 18_000): Promise<ProcessResult> {
  const started = performance.now();
  return await new Promise((resolveResult, reject) => {
    // A separate process group lets the harness kill npm, its shell and grandchildren.
    const child = spawn(command, args, {
      cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, SMOKE_URL: '', EXPECT_SHA: '', SMOKE_VERDICT_PATH: '', GATE_TIMEOUT_MS: '12000', ...env },
    });
    let output = '';
    let timedOut = false;
    const capture = (chunk: Buffer): void => {
      // Drain all output, retaining a bounded diagnostic tail; no maxBuffer trap.
      output = (output + chunk.toString()).slice(-32_768);
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    const killGroup = (): void => {
      if (child.pid) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* The group has already exited. */ }
      }
    };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, timeoutMs);
    child.once('error', (error) => { clearTimeout(timer); killGroup(); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      killGroup();
      resolveResult({ code, signal, timedOut, elapsedMs: performance.now() - started, output });
    });
  });
}

export function completed(result: ProcessResult): void {
  expect(result.timedOut, 'gate exceeded the harness hard deadline (whole-gate timeout was ineffective)').toBe(false);
  expect(result.signal, `npm terminated by signal ${result.signal}: ${result.output.slice(-1500)}`).toBeNull();
}

export function json(cwd: string, path: string): unknown {
  return JSON.parse(readFileSync(join(cwd, path), 'utf8')) as unknown;
}

export const verdictPath = (gate: 'replay' | 'smoke'): string => `artifacts/${gate}/verdict.json`;

export function smokePass(sha: string): Record<string, unknown> {
  return {
    sha, verdict: 'pass', buildSha: sha,
    checks: Object.fromEntries(['aliveAt60s', 'noConsoleErrors', 'noPageErrors', 'canvasNonBlank', 'nanFree', 'entityCapRespected', 'buildShaMatches', 'frameTracePlausible'].map((key) => [key, 'pass'])),
    findings: [], evidence: ['artifacts/smoke/frame-trace.json'],
  };
}

export function seedPass(scratch: Scratch, gate: 'replay' | 'smoke'): void {
  put(scratch.dir, verdictPath(gate), JSON.stringify(smokePass('0'.repeat(40))));
}

export function failVerdict(scratch: Scratch, gate: 'replay' | 'smoke', result: ProcessResult): Record<string, unknown> {
  completed(result);
  expect(result.code, 'non-pass gate must exit non-zero').not.toBe(0);
  const verdict = json(scratch.dir, verdictPath(gate)) as Record<string, unknown>;
  expect(verdict.verdict, 'on-disk verdict must replace the seeded pass with fail').toBe('fail');
  expect(verdict.sha, 'fail verdict must name the scratch HEAD').toBe(scratch.sha);
  expect(Array.isArray(verdict.evidence), 'verdict evidence must be an array').toBe(true);
  expect(Array.isArray(verdict.findings) && verdict.findings.some((finding: unknown) => (
    typeof finding === 'object' && finding !== null && 'summary' in finding && typeof finding.summary === 'string' && finding.summary.trim().length > 0
  )), 'fail verdict must contain a finding object with a non-empty summary').toBe(true);
  return verdict;
}

export function passVerdict(scratch: Scratch, gate: 'replay' | 'smoke', result: ProcessResult): void {
  completed(result);
  const verdict = json(scratch.dir, verdictPath(gate)) as Record<string, unknown>;
  expect(result.code, `valid ${gate} must exit zero; findings=${JSON.stringify(verdict.findings).slice(0, 240)}`).toBe(0);
  expect(verdict.verdict, 'valid gate must write pass').toBe('pass');
  expect(verdict.sha, 'pass verdict must name the scratch HEAD').toBe(scratch.sha);
  expect(Array.isArray(verdict.evidence) && verdict.evidence.length > 0, 'pass evidence must be non-empty').toBe(true);
}

export function fakePlaywright(cwd: string, body?: string): void {
  // Private overlay: never write through the shared node_modules symlink.
  rmSync(join(cwd, 'node_modules'));
  mkdirSync(join(cwd, 'node_modules/.bin'), { recursive: true });
  for (const entry of readdirSync(join(repoRoot, 'node_modules'))) {
    if (entry !== '.bin') symlinkSync(join(repoRoot, 'node_modules', entry), join(cwd, 'node_modules', entry));
  }
  for (const entry of readdirSync(join(repoRoot, 'node_modules/.bin'))) {
    if (entry !== 'playwright') symlinkSync(join(repoRoot, 'node_modules/.bin', entry), join(cwd, 'node_modules/.bin', entry));
  }
  if (body !== undefined) {
    writeFileSync(join(cwd, 'node_modules/.bin/playwright'), `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
  }
}

export function writeFakeVerdict(value: unknown): string {
  return `require('node:fs').writeFileSync(process.env.SMOKE_VERDICT_PATH || 'artifacts/smoke/verdict.json', ${JSON.stringify(JSON.stringify(value))});`;
}

export function assetSnapshot(cwd: string): Record<string, string> {
  const result: Record<string, string> = {};
  const visit = (path: string): void => {
    for (const entry of readdirSync(join(cwd, path), { withFileTypes: true })) {
      const child = `${path}/${entry.name}`;
      if (entry.isDirectory()) visit(child);
      else result[child] = createHash('sha256').update(readFileSync(join(cwd, child))).digest('hex');
    }
  };
  visit('public/assets/verbendings');
  result['assets-manifest.json'] = readFileSync(join(cwd, 'assets-manifest.json'), 'utf8');
  return result;
}
