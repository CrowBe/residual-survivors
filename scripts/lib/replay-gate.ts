import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { kitePolicy } from '../../src/bot/kite';
import { loadGameData } from '../../src/data/load';
import type { GameData } from '../../src/data/types';
import type { InputFrame, SimState } from '../../src/sim/types';
import { ReplaySchema, type ReplayFile } from '../../schemas/replay';
import { headSha } from './head-sha';
import { finalStateHash, runSim } from './run-sim';

export interface GateFinding {
  severity: string;
  summary: string;
  evidence: string;
}

interface CheckMap {
  [name: string]: 'pass' | 'fail';
}

export interface ReplayVerdict {
  file: string;
  seed: number;
  survivedSeconds: number;
  dps: number;
  burnShare: number;
  maxEntities: number;
  bossSpawnTicks: number[];
  nanFree: boolean;
  finalStateHash: string;
  checks: CheckMap;
}

export interface GateBody {
  verdict: 'pass' | 'fail';
  replays: ReplayVerdict[];
  findings: GateFinding[];
  evidence: string[];
}

function inputAt(replay: ReplayFile, data: GameData): (state: SimState) => InputFrame {
  if (replay.policy === 'kite') return (state) => kitePolicy(state, data);
  const spans = replay.inputs ?? [];
  return (state) => {
    let cursor = 0;
    for (const span of spans) {
      if (state.tick < cursor + span.n) {
        return { moveX: span.moveX, moveY: span.moveY, punch: span.punch };
      }
      cursor += span.n;
    }
    return { moveX: 0, moveY: 0, punch: false };
  };
}

function scheduledBossTicks(data: GameData, runSeconds: number): number[] {
  return data.enemies.boss.scheduleSeconds
    .filter((second) => second * data.sim.tickHz <= runSeconds * data.sim.tickHz)
    .map((second) => second * data.sim.tickHz);
}

function fullBossTicks(data: GameData): number[] {
  return data.enemies.boss.scheduleSeconds.map((second) => second * data.sim.tickHz);
}

function sameTicks(left: number[], right: number[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((tick, index) => tick === right[index]);
}

export function evaluateReplays(replaysDir: string, data: GameData = loadGameData()): GateBody {
  const findings: GateFinding[] = [];
  const files = readdirSync(replaysDir)
    .filter((file) => file.endsWith('.json'))
    .sort();
  const expectations = new Map(data.gates.replays.map((row) => [row.file, row]));
  for (const file of files) {
    if (!expectations.has(file)) findings.push({ severity: 'error', summary: `No expectations for ${file}`, evidence: file });
  }
  for (const row of data.gates.replays) {
    if (!files.includes(row.file)) {
      findings.push({ severity: 'error', summary: `Missing replay ${row.file}`, evidence: replaysDir });
    }
  }

  const replays: ReplayVerdict[] = [];
  for (const file of files) {
    const expectation = expectations.get(file);
    const raw = readFileSync(`${replaysDir}/${file}`, 'utf8');
    let parsed: ReplayFile;
    try {
      const loaded = ReplaySchema.safeParse(JSON.parse(raw));
      if (!loaded.success) {
        findings.push({
          severity: 'error',
          summary: `${file} is not a valid replay`,
          evidence: loaded.error.message,
        });
        continue;
      }
      parsed = loaded.data;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      findings.push({ severity: 'error', summary: `${file} is not a valid replay`, evidence: message });
      continue;
    }
    if (!expectation) continue;
    const first = runSim(data, parsed.seed, parsed.runSeconds, inputAt(parsed, data), {
      assumeVerb: parsed.assumeVerb === true,
    });
    const second = runSim(data, parsed.seed, parsed.runSeconds, inputAt(parsed, data), {
      assumeVerb: parsed.assumeVerb === true,
    });
    const hash = finalStateHash(first.state);
    const expectedBosses = expectation.requiresFullRun
      ? fullBossTicks(data)
      : scheduledBossTicks(data, parsed.runSeconds);
    const checks: CheckMap = {
      survival: 'pass',
      dps: 'pass',
      nanFree: first.nanFree && second.nanFree ? 'pass' : 'fail',
      entityCap: first.maxEntities <= data.spawn.entityCap ? 'pass' : 'fail',
      bossSchedule: sameTicks(first.bossSpawnTicks, expectedBosses) ? 'pass' : 'fail',
      determinism: hash === finalStateHash(second.state) ? 'pass' : 'fail',
    };
    if (expectation.requiresFullRun) {
      checks.fullRun = parsed.runSeconds === data.run.seconds ? 'pass' : 'fail';
    }
    if (expectation.burnShareMin !== undefined || expectation.burnShareMax !== undefined) {
      const share = first.burnShare;
      const low = expectation.burnShareMin ?? 0;
      const high = expectation.burnShareMax ?? 1;
      checks.burnShare = Number.isFinite(share) && share >= low && share <= high ? 'pass' : 'fail';
    }
    if (expectation.requirePhase && first.state.phase !== expectation.requirePhase) checks.survival = 'fail';
    if (expectation.minSurvivedSeconds !== undefined && first.survivedSeconds < expectation.minSurvivedSeconds) {
      checks.survival = 'fail';
    }
    if (expectation.maxSurvivedSeconds !== undefined && first.survivedSeconds > expectation.maxSurvivedSeconds) {
      checks.survival = 'fail';
    }
    if (first.dps < expectation.dpsMin || first.dps > expectation.dpsMax || !Number.isFinite(first.dps)) checks.dps = 'fail';
    for (const [name, result] of Object.entries(checks)) {
      if (result === 'fail') {
        findings.push({
          severity: 'error',
          summary: `${file} failed ${name}`,
          evidence: JSON.stringify({
            phase: first.state.phase,
            survivedSeconds: first.survivedSeconds,
            dps: first.dps,
            burnShare: first.burnShare,
            maxEntities: first.maxEntities,
            bossSpawnTicks: first.bossSpawnTicks,
            runSeconds: parsed.runSeconds,
          }),
        });
      }
    }
    replays.push({
      file,
      seed: parsed.seed,
      survivedSeconds: first.survivedSeconds,
      dps: first.dps,
      burnShare: first.burnShare,
      maxEntities: first.maxEntities,
      bossSpawnTicks: first.bossSpawnTicks,
      nanFree: first.nanFree && second.nanFree,
      finalStateHash: hash,
      checks,
    });
  }

  return {
    verdict: findings.length === 0 ? 'pass' : 'fail',
    replays,
    findings,
    evidence: ['artifacts/replay/verdict.json'],
  };
}

function writeVerdict(path: string, body: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`);
}

export function runReplayGate(options?: { replaysDir?: string; verdictPath?: string; sha?: string }): number {
  const replaysDir = options?.replaysDir ?? 'replays';
  const verdictPath = options?.verdictPath ?? 'artifacts/replay/verdict.json';
  const sha = options?.sha ?? headSha();
  writeVerdict(verdictPath, {
    sha,
    verdict: 'fail',
    replays: [],
    findings: [{ severity: 'error', summary: 'replay gate pending', evidence: 'not finished' }],
    evidence: [verdictPath],
  });
  try {
    const body = evaluateReplays(replaysDir);
    const verdict = { sha, ...body, evidence: [verdictPath] };
    writeVerdict(verdictPath, verdict);
    console.log(
      JSON.stringify(
        {
          verdict: verdict.verdict,
          replays: verdict.replays.map((row) => ({
            file: row.file,
            survivedSeconds: row.survivedSeconds,
            dps: row.dps,
            burnShare: row.burnShare,
            checks: row.checks,
          })),
        },
        null,
        2,
      ),
    );
    return verdict.verdict === 'pass' ? 0 : 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeVerdict(verdictPath, {
      sha,
      verdict: 'fail',
      replays: [],
      findings: [{ severity: 'error', summary: message, evidence: message }],
      evidence: [verdictPath],
    });
    console.error(message);
    return 1;
  }
}
