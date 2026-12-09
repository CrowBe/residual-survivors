import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitePolicy } from '../../src/bot/kite';
import { loadGameData } from '../../src/data/load';
import { ReplaySchema } from '../../schemas/replay';
import { headSha } from '../../scripts/lib/head-sha';
import { evaluateReplays, runReplayGate } from '../../scripts/lib/replay-gate';
import { runSim } from '../../scripts/lib/run-sim';

describe('replay gate', () => {
  it('fails a shortened full-run replay before any boss is due', () => {
    const dir = mkdtempSync(join(tmpdir(), 'replays-'));
    const verdictPath = join(dir, 'verdict.json');
    writeFileSync(join(dir, 'full-run-bot.json'), `${JSON.stringify({ seed: 3, runSeconds: 60, policy: 'kite' })}\n`);
    const code = runReplayGate({ replaysDir: dir, verdictPath, sha: headSha() });
    const verdict = JSON.parse(readFileSync(verdictPath, 'utf8')) as {
      sha: string;
      verdict: string;
      findings: { summary: string }[];
    };
    expect(code).not.toBe(0);
    expect(verdict.verdict).toBe('fail');
    expect(verdict.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(verdict.findings.some((finding) => finding.summary === 'full-run-bot.json failed fullRun')).toBe(true);
    expect(verdict.findings.some((finding) => finding.summary === 'full-run-bot.json failed bossSchedule')).toBe(true);
  });

  it('writes a fail verdict when a replay file is corrupt', () => {
    const dir = mkdtempSync(join(tmpdir(), 'replays-'));
    const verdictPath = join(dir, 'verdict.json');
    writeFileSync(join(dir, 'survive-60s.json'), '{');
    const code = runReplayGate({ replaysDir: dir, verdictPath });
    const verdict = JSON.parse(readFileSync(verdictPath, 'utf8')) as {
      sha: string;
      verdict: string;
      findings: { summary: string; evidence: string }[];
    };
    expect(code).not.toBe(0);
    expect(verdict.verdict).toBe('fail');
    expect(verdict.sha).toBe(headSha());
    expect(verdict.findings.some((finding) => finding.summary.includes('not a valid replay') && finding.evidence.length > 0)).toBe(
      true,
    );
    expect(verdict.findings.some((finding) => finding.summary === 'replay gate pending')).toBe(false);
  });

  it('leaves the burn replay outside its band when BURN damage is 1000', () => {
    const data = structuredClone(loadGameData());
    const tier = data.verb.tiers[0];
    if (!tier) throw new Error('missing BURN tier');
    tier.damage = 1000;
    const replay = ReplaySchema.parse(JSON.parse(readFileSync('replays/burn-assumed.json', 'utf8')));
    const expectation = data.gates.replays.find((row) => row.file === 'burn-assumed.json');
    if (!expectation) throw new Error('missing burn expectation');
    const summary = runSim(data, replay.seed, replay.runSeconds, (state) => kitePolicy(state, data), {
      assumeVerb: replay.assumeVerb === true,
    });
    const inside = summary.dps >= expectation.dpsMin && summary.dps <= expectation.dpsMax;
    const shareInside =
      summary.burnShare >= (expectation.burnShareMin ?? 0) && summary.burnShare <= (expectation.burnShareMax ?? 1);
    expect(inside && shareInside).toBe(false);
  });

  it('accepts the committed burn replay inside its band', () => {
    const dir = mkdtempSync(join(tmpdir(), 'replays-'));
    copyFileSync('replays/burn-assumed.json', join(dir, 'burn-assumed.json'));
    const data = structuredClone(loadGameData());
    data.gates.replays = data.gates.replays.filter((row) => row.file === 'burn-assumed.json');
    const body = evaluateReplays(dir, data);
    const burn = body.replays.find((row) => row.file === 'burn-assumed.json');
    expect(body.verdict).toBe('pass');
    expect(burn?.checks.dps).toBe('pass');
    expect(burn?.checks.burnShare).toBe('pass');
    expect(burn?.checks.entityCap).toBe('pass');
  });
});
