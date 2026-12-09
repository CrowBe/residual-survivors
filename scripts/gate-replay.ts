import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { kitePolicy } from '../src/bot/kite';
import { loadGameData } from '../src/data/load';
import type { GameData } from '../src/data/types';
import type { InputFrame, SimState } from '../src/sim/types';
import { ReplaySchema, type ReplayFile } from '../schemas/replay';
import { finalStateHash, runSim } from './lib/run-sim';

interface CheckMap {
  [name: string]: 'pass' | 'fail';
}

interface ReplayVerdict {
  file: string;
  seed: number;
  survivedSeconds: number;
  dps: number;
  maxEntities: number;
  bossSpawnTicks: number[];
  nanFree: boolean;
  finalStateHash: string;
  checks: CheckMap;
}

function headSha(): string {
  return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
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

function expectedBossTicks(data: GameData, runSeconds: number): number[] {
  return data.enemies.boss.scheduleSeconds
    .filter((second) => second * data.sim.tickHz <= runSeconds * data.sim.tickHz)
    .map((second) => second * data.sim.tickHz);
}

function sameTicks(left: number[], right: number[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((tick, index) => tick === right[index]);
}

function main(): void {
  const data = loadGameData();
  const findings: { severity: string; summary: string; evidence: string }[] = [];
  const files = readdirSync('replays')
    .filter((file) => file.endsWith('.json'))
    .sort();
  const expectations = new Map(data.gates.replays.map((row) => [row.file, row]));
  for (const file of files) {
    if (!expectations.has(file)) findings.push({ severity: 'error', summary: `No expectations for ${file}`, evidence: file });
  }
  for (const row of data.gates.replays) {
    if (!files.includes(row.file)) {
      findings.push({ severity: 'error', summary: `Missing replay ${row.file}`, evidence: 'replays/' });
    }
  }

  const replays: ReplayVerdict[] = [];
  for (const file of files) {
    const expectation = expectations.get(file);
    const rawPath = join('replays', file);
    let parsed: ReplayFile | null = null;
    const loaded = ReplaySchema.safeParse(JSON.parse(readFileSync(rawPath, 'utf8')));
    if (!loaded.success) {
      findings.push({
        severity: 'error',
        summary: `${file} is not a valid replay`,
        evidence: loaded.error.message,
      });
      continue;
    }
    parsed = loaded.data;
    if (!expectation || !parsed) continue;
    const first = runSim(data, parsed.seed, parsed.runSeconds, inputAt(parsed, data));
    const second = runSim(data, parsed.seed, parsed.runSeconds, inputAt(parsed, data));
    const hash = finalStateHash(first.state);
    const checks: CheckMap = {
      survival: 'pass',
      dps: 'pass',
      nanFree: first.nanFree ? 'pass' : 'fail',
      entityCap: first.maxEntities <= data.spawn.entityCap ? 'pass' : 'fail',
      bossSchedule: sameTicks(first.bossSpawnTicks, expectedBossTicks(data, parsed.runSeconds)) ? 'pass' : 'fail',
      determinism: hash === finalStateHash(second.state) ? 'pass' : 'fail',
    };
    if (expectation.requirePhase && first.state.phase !== expectation.requirePhase) checks.survival = 'fail';
    if (expectation.minSurvivedSeconds !== undefined && first.survivedSeconds < expectation.minSurvivedSeconds) {
      checks.survival = 'fail';
    }
    if (expectation.maxSurvivedSeconds !== undefined && first.survivedSeconds > expectation.maxSurvivedSeconds) {
      checks.survival = 'fail';
    }
    if (first.dps < expectation.dpsMin || first.dps > expectation.dpsMax || !Number.isFinite(first.dps)) checks.dps = 'fail';
    if (!first.nanFree || !second.nanFree) checks.nanFree = 'fail';
    for (const [name, result] of Object.entries(checks)) {
      if (result === 'fail') {
        findings.push({
          severity: 'error',
          summary: `${file} failed ${name}`,
          evidence: JSON.stringify({
            phase: first.state.phase,
            survivedSeconds: first.survivedSeconds,
            dps: first.dps,
            maxEntities: first.maxEntities,
            bossSpawnTicks: first.bossSpawnTicks,
          }),
        });
      }
    }
    replays.push({
      file,
      seed: parsed.seed,
      survivedSeconds: first.survivedSeconds,
      dps: first.dps,
      maxEntities: first.maxEntities,
      bossSpawnTicks: first.bossSpawnTicks,
      nanFree: first.nanFree && second.nanFree,
      finalStateHash: hash,
      checks,
    });
  }

  const verdict = {
    sha: headSha(),
    verdict: findings.length === 0 ? 'pass' : 'fail',
    replays,
    findings,
    evidence: ['artifacts/replay/verdict.json'],
  };
  mkdirSync('artifacts/replay', { recursive: true });
  writeFileSync('artifacts/replay/verdict.json', `${JSON.stringify(verdict, null, 2)}\n`);
  console.log(JSON.stringify({ verdict: verdict.verdict, replays: replays.map((row) => ({ file: row.file, survivedSeconds: row.survivedSeconds, dps: row.dps, checks: row.checks })) }, null, 2));
  if (verdict.verdict !== 'pass') process.exit(1);
}

main();
