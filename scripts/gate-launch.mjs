import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const mode = process.argv[2];
if (mode !== 'replay' && mode !== 'smoke') {
  console.error('usage: node scripts/gate-launch.mjs <replay|smoke> [args]');
  process.exit(1);
}

const extra = process.argv.slice(3);
const verdictPath = mode === 'smoke'
  ? (process.env.SMOKE_VERDICT_PATH || 'artifacts/smoke/verdict.json')
  : 'artifacts/replay/verdict.json';

function headSha() {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : 'unknown';
}

function writeVerdict(body) {
  mkdirSync(dirname(verdictPath), { recursive: true });
  writeFileSync(verdictPath, `${JSON.stringify(body, null, 2)}\n`);
}

function readVerdict() {
  try {
    return JSON.parse(readFileSync(verdictPath, 'utf8'));
  } catch {
    return null;
  }
}

function findingOk(finding) {
  return Boolean(finding)
    && typeof finding === 'object'
    && typeof finding.summary === 'string'
    && finding.summary.trim().length > 0;
}

function isValidPass(verdict, sha) {
  if (!verdict || verdict.verdict !== 'pass' || verdict.sha !== sha) return false;
  if (!Array.isArray(verdict.evidence) || verdict.evidence.length === 0) return false;
  if (!Array.isArray(verdict.findings)) return false;
  return verdict.findings.every(findingOk);
}

const PLACEHOLDER = new Set(['pending', 'smoke pending', 'replay gate pending']);

function isPreservedFail(verdict, sha) {
  if (!verdict || verdict.verdict !== 'fail' || verdict.sha !== sha) return false;
  if (!Array.isArray(verdict.evidence) || !Array.isArray(verdict.findings)) return false;
  return verdict.findings.some((finding) => findingOk(finding) && !PLACEHOLDER.has(finding.summary.trim()));
}

const sha = headSha();
writeVerdict({
  sha,
  verdict: 'fail',
  findings: [{ severity: 'fail', summary: 'pending' }],
  evidence: [verdictPath],
});

const timeoutRaw = process.env.GATE_TIMEOUT_MS;
const timeoutMs = timeoutRaw ? Number(timeoutRaw) : 0;
const command = mode === 'smoke' ? 'node_modules/.bin/playwright' : 'node_modules/.bin/tsx';
const args = mode === 'smoke' ? ['test', ...extra] : ['scripts/gate-replay.ts', ...extra];
const child = spawn(command, args, {
  env: process.env,
  detached: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});

function killChild() {
  if (!child.pid) return;
  try { process.kill(-child.pid, 'SIGKILL'); } catch { /* The group has already exited. */ }
  try { child.kill('SIGKILL'); } catch { /* The process has already exited. */ }
}

let tail = '';
let timedOut = false;
let spawnError = '';
let finished = false;

function forward(chunk, stream) {
  tail = (tail + chunk.toString()).slice(-4000);
  if (!stream.write(chunk)) {
    child.stdout.pause();
    child.stderr.pause();
    stream.once('drain', () => {
      child.stdout.resume();
      child.stderr.resume();
    });
  }
}

child.stdout.on('data', (chunk) => forward(chunk, process.stdout));
child.stderr.on('data', (chunk) => forward(chunk, process.stderr));

const timer = Number.isFinite(timeoutMs) && timeoutMs > 0
  ? globalThis.setTimeout(() => {
    timedOut = true;
    killChild();
  }, timeoutMs)
  : null;

function finish(code, signal) {
  if (finished) return;
  finished = true;
  if (timer) globalThis.clearTimeout(timer);
  killChild();
  child.stdout.destroy();
  child.stderr.destroy();
  const verdict = readVerdict();
  if (timedOut) {
    writeVerdict({
      sha,
      verdict: 'fail',
      findings: [{ severity: 'fail', summary: `gate timed out after ${timeoutMs} ms`, evidence: 'deadline' }],
      evidence: [verdictPath],
    });
    process.exit(1);
  }
  if (code === 0 && signal == null && isValidPass(verdict, sha)) process.exit(0);
  if (isPreservedFail(verdict, sha)) process.exit(code && code !== 0 ? code : 1);
  const summary = (spawnError || tail || `gate exited ${code ?? signal ?? 'unknown'}`).trim().slice(-2000) || 'gate failed';
  writeVerdict({
    sha,
    verdict: 'fail',
    findings: [{ severity: 'fail', summary, evidence: `exit ${code ?? signal ?? 1}` }],
    evidence: [verdictPath],
  });
  process.exit(code && code !== 0 ? code : 1);
}

child.once('error', (error) => {
  spawnError = error instanceof Error ? error.message : String(error);
  finish(1, null);
});
child.once('exit', (code, signal) => finish(code, signal));
child.once('close', (code, signal) => finish(code, signal));
