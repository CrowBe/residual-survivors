import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headSha } from '../../scripts/lib/head-sha';
import { stampMatches, writePendingSmoke, writeSmokeFailure } from '../../scripts/lib/smoke-verdict';

describe('smoke verdict', () => {
  it('does not hardcode a passing smoke verdict', () => {
    const source = readFileSync('tests/e2e/smoke.spec.ts', 'utf8');
    expect(source).not.toContain('nanFree: true');
    expect(source).not.toContain('finalStateHash');
    expect(source).not.toContain('dps: 0');
    expect(source).toContain('observedTicks');
    expect(source).toContain('deltas: frames');
  });

  it('rejects a preview whose build stamp is not EXPECT_SHA', () => {
    const observed = 'a'.repeat(40);
    expect(
      stampMatches({
        smokeUrl: 'https://preview.example',
        expectedSha: 'b'.repeat(40),
        meta: observed,
        debugSha: observed,
        snapshotSha: observed,
      }),
    ).toBe(false);
    expect(
      stampMatches({
        smokeUrl: 'https://preview.example',
        expectedSha: undefined,
        meta: observed,
        debugSha: observed,
        snapshotSha: observed,
      }),
    ).toBe(false);
    expect(
      stampMatches({
        smokeUrl: 'https://preview.example',
        expectedSha: observed,
        meta: observed,
        debugSha: observed,
        snapshotSha: observed,
      }),
    ).toBe(true);
  });

  it('records a fail verdict when the smoke URL cannot be opened', async () => {
    const url = 'http://127.0.0.1:9';
    let message = '';
    try {
      await fetch(url, { signal: AbortSignal.timeout(2000) });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message.length).toBeGreaterThan(0);
    const dir = mkdtempSync(join(tmpdir(), 'smoke-'));
    const path = join(dir, 'verdict.json');
    const sha = headSha();
    writePendingSmoke(path, sha);
    writeSmokeFailure(path, sha, `unreachable ${url}: ${message}`);
    const verdict = JSON.parse(readFileSync(path, 'utf8')) as {
      sha: string;
      verdict: string;
      findings: { summary: string }[];
    };
    expect(verdict.verdict).toBe('fail');
    expect(verdict.sha).toBe(sha);
    expect(verdict.findings.length).toBeGreaterThan(0);
    expect(verdict.findings[0]?.summary).toContain(url);
    expect(verdict.findings.some((finding) => finding.summary === 'smoke pending')).toBe(false);
  });
});
