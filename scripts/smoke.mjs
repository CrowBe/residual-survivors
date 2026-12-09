import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const verdictPath = process.env.SMOKE_VERDICT_PATH || 'artifacts/smoke/verdict.json';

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

function isPending(verdict) {
  if (!verdict || !Array.isArray(verdict.findings)) return true;
  return verdict.findings.some((finding) => finding.summary === 'pending' || finding.summary === 'smoke pending');
}

const sha = headSha();
writeVerdict({
  sha,
  verdict: 'fail',
  findings: [{ severity: 'fail', summary: 'pending' }],
});

const playwright = 'node_modules/.bin/playwright';
const result = spawnSync(playwright, ['test', ...process.argv.slice(2)], {
  encoding: 'utf8',
  env: process.env,
});
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

const exitCode = result.status === null || result.status === undefined ? 1 : result.status;
const spawnError = result.error instanceof Error ? result.error.message : '';
const output = [spawnError, result.stderr, result.stdout].filter(Boolean).join('\n').trim();
const verdict = readVerdict();
const pending = isPending(verdict);
if (exitCode !== 0 || pending) {
  if (pending || !verdict || verdict.verdict !== 'fail') {
    const summary = output || `playwright exited ${exitCode}`;
    writeVerdict({
      sha: typeof verdict?.sha === 'string' && verdict.sha !== 'unknown' ? verdict.sha : sha,
      verdict: 'fail',
      buildSha: typeof verdict?.buildSha === 'string' ? verdict.buildSha : '',
      findings: [{ severity: 'fail', summary, evidence: `exit ${exitCode}` }],
      evidence: [verdictPath],
    });
  }
}

if (exitCode !== 0) process.exit(exitCode);
if (pending) process.exit(1);
