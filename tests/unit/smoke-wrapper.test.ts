import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { headSha } from '../../scripts/lib/head-sha';

describe('smoke wrapper', () => {
  it('replaces a passing verdict when the browser cannot launch', () => {
    const verdictPath = join(mkdtempSync(join(tmpdir(), 'smoke-verdict-')), 'verdict.json');
    mkdirSync(join(tmpdir(), 'missing-playwright-browsers'), { recursive: true });
    writeFileSync(
      verdictPath,
      `${JSON.stringify({ sha: 'seed', verdict: 'pass', findings: [{ severity: 'info', summary: 'seeded pass' }] }, null, 2)}\n`,
    );
    const result = spawnSync(process.execPath, ['scripts/gate-launch.mjs', 'smoke', '--config', 'tests/fixtures/playwright-missing-browser.config.ts'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        SMOKE_VERDICT_PATH: verdictPath,
        PLAYWRIGHT_BROWSERS_PATH: join(tmpdir(), 'missing-playwright-browsers'),
      },
      timeout: 60_000,
    });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    expect(result.status, output).not.toBe(0);
    const verdict = JSON.parse(readFileSync(verdictPath, 'utf8')) as {
      sha: string;
      verdict: string;
      findings: { summary: string; evidence?: string }[];
    };
    expect(verdict.verdict).toBe('fail');
    expect(verdict.sha).toBe(headSha());
    expect(verdict.findings.length).toBeGreaterThan(0);
    expect(verdict.findings.some((finding) => finding.summary === 'seeded pass')).toBe(false);
    expect(verdict.findings.some((finding) => finding.summary === 'pending')).toBe(false);
    expect(verdict.findings[0]?.evidence).toMatch(/exit/);
  }, 45_000);
});
