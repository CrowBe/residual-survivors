import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const SMOKE_CHECKS = [
  'aliveAt60s',
  'noConsoleErrors',
  'noPageErrors',
  'canvasNonBlank',
  'nanFree',
  'entityCapRespected',
  'buildShaMatches',
  'frameTracePlausible',
] as const;

export type SmokeCheckName = (typeof SMOKE_CHECKS)[number];
export type SmokeChecks = Record<SmokeCheckName, 'pass' | 'fail'>;

export interface SmokeFinding {
  severity: string;
  summary: string;
  evidence: string;
}

export interface SmokeVerdict {
  sha: string;
  verdict: 'pass' | 'fail';
  buildSha: string;
  checks: SmokeChecks;
  findings: SmokeFinding[];
  evidence: string[];
}

function write(path: string, body: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`);
}

export function pendingSmokeChecks(): SmokeChecks {
  return {
    aliveAt60s: 'fail',
    noConsoleErrors: 'fail',
    noPageErrors: 'fail',
    canvasNonBlank: 'fail',
    nanFree: 'fail',
    entityCapRespected: 'fail',
    buildShaMatches: 'fail',
    frameTracePlausible: 'fail',
  };
}

export function writePendingSmoke(path: string, sha: string): void {
  const verdict: SmokeVerdict = {
    sha,
    verdict: 'fail',
    buildSha: '',
    checks: pendingSmokeChecks(),
    findings: [{ severity: 'error', summary: 'smoke pending', evidence: 'not finished' }],
    evidence: [path],
  };
  write(path, verdict);
}

export function writeSmokeFailure(path: string, sha: string, message: string): void {
  const verdict: SmokeVerdict = {
    sha,
    verdict: 'fail',
    buildSha: '',
    checks: pendingSmokeChecks(),
    findings: [{ severity: 'error', summary: message, evidence: message }],
    evidence: [path],
  };
  write(path, verdict);
}

/** True when the preview stamp is the one this smoke was asked to prove. */
export function stampMatches(input: {
  smokeUrl: string | undefined;
  expectedSha: string | undefined;
  meta: string;
  debugSha: string;
  snapshotSha: string | undefined;
}): boolean {
  const agrees = input.meta.length > 0 && input.meta === input.debugSha && input.meta === input.snapshotSha;
  if (!input.smokeUrl) return agrees;
  const expected = input.expectedSha ?? '';
  return agrees && expected.length > 0 && input.meta === expected;
}

export function writeSmokeVerdict(path: string, verdict: SmokeVerdict): void {
  write(path, { ...verdict, evidence: verdict.evidence.length > 0 ? verdict.evidence : [path] });
}
