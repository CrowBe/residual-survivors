import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { kitePolicy } from '../src/bot/kite';
import { loadGameData } from '../src/data/load';
import { classifyBaselineError, errorText } from './lib/baseline';
import { runSim } from './lib/run-sim';

function readRuns(): number {
  const index = process.argv.indexOf('--runs');
  const raw = index >= 0 ? process.argv[index + 1] : '50';
  const runs = Number(raw);
  if (!Number.isInteger(runs) || runs <= 0) {
    console.error('balance: --runs requires a positive integer');
    process.exit(1);
  }
  return runs;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * q;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const left = sorted[lo];
  const right = sorted[hi];
  if (left === undefined || right === undefined) return 0;
  return left + (right - left) * (index - lo);
}

function summarise(values: number[]): { mean: number; p10: number; p90: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return { mean, p10: quantile(sorted, 0.1), p90: quantile(sorted, 0.9) };
}

function main(): void {
  const runs = readRuns();
  const data = loadGameData();
  const time: number[] = [];
  const killRate: number[] = [];
  const dps: number[] = [];
  let crashes = 0;
  let nanRuns = 0;
  let wins = 0;
  for (let i = 0; i < runs; i += 1) {
    try {
      const summary = runSim(data, data.run.defaultSeed + i, data.run.seconds, (state) => kitePolicy(state, data));
      if (!summary.nanFree || !Number.isFinite(summary.dps) || !Number.isFinite(summary.survivedSeconds)) {
        nanRuns += 1;
        continue;
      }
      if (summary.state.phase === 'won') wins += 1;
      const minutes = summary.survivedSeconds / data.loop.secondsPerMinute;
      time.push(summary.survivedSeconds);
      killRate.push(minutes > 0 ? summary.state.kills / minutes : 0);
      dps.push(summary.dps);
    } catch (error) {
      crashes += 1;
      console.error(error instanceof Error ? error.message : 'balance run crashed');
    }
  }
  const report = {
    runs,
    seed0: data.run.defaultSeed,
    runSeconds: data.run.seconds,
    wins,
    crashes,
    nanRuns,
    metrics: {
      timeToDeathSeconds: summarise(time),
      killRatePerMin: summarise(killRate),
      dps: summarise(dps),
    },
  };
  mkdirSync('artifacts/balance', { recursive: true });
  writeFileSync('artifacts/balance/report.json', `${JSON.stringify(report, null, 2)}\n`);
  const lines = [
    '# Balance',
    '',
    `${runs} kite runs from seed ${data.run.defaultSeed}. Wins are censored at the run length.`,
    '',
    `- Time survived mean ${report.metrics.timeToDeathSeconds.mean.toFixed(1)}s, p10 ${report.metrics.timeToDeathSeconds.p10.toFixed(1)}, p90 ${report.metrics.timeToDeathSeconds.p90.toFixed(1)}`,
    `- Destabilisations per minute mean ${report.metrics.killRatePerMin.mean.toFixed(2)}, p10 ${report.metrics.killRatePerMin.p10.toFixed(2)}, p90 ${report.metrics.killRatePerMin.p90.toFixed(2)}`,
    `- DPS mean ${report.metrics.dps.mean.toFixed(2)}, p10 ${report.metrics.dps.p10.toFixed(2)}, p90 ${report.metrics.dps.p90.toFixed(2)}`,
    `- Wins ${wins}, crashes ${crashes}, NaN runs ${nanRuns}`,
    '',
  ];
  let baselineFailed = false;
  try {
    execSync('git fetch --no-tags origin main', { encoding: 'utf8', stdio: 'pipe' });
  } catch (error) {
    baselineFailed = true;
    lines.push(`Could not fetch origin/main: ${errorText(error)}`);
  }
  if (!baselineFailed) {
    try {
      const baseline = execSync('git show origin/main:balance/baseline.json', { encoding: 'utf8', stdio: 'pipe' });
      const previous = JSON.parse(baseline) as typeof report;
      const delta = (label: string, next: number, prev: number) => {
        const change = next - prev;
        lines.push(
          `${label}: ${change >= 0 ? '+' : ''}${change.toFixed(2)} (this ${next.toFixed(2)}, baseline ${prev.toFixed(2)})`,
        );
      };
      lines.push('Delta against origin/main balance/baseline.json:');
      delta('Time survived mean', report.metrics.timeToDeathSeconds.mean, previous.metrics.timeToDeathSeconds.mean);
      delta('Kill rate mean', report.metrics.killRatePerMin.mean, previous.metrics.killRatePerMin.mean);
      delta('DPS mean', report.metrics.dps.mean, previous.metrics.dps.mean);
    } catch (error) {
      const message = errorText(error);
      if (classifyBaselineError(message) === 'missing') lines.push('No balance/baseline.json on origin/main.');
      else {
        baselineFailed = true;
        lines.push(`Could not read origin/main:balance/baseline.json: ${message}`);
      }
    }
  }
  writeFileSync('artifacts/balance/summary.md', `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  if (crashes > 0 || nanRuns > 0 || time.length === 0 || baselineFailed) process.exit(1);
}

main();
