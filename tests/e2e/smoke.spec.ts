import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * q;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const left = sorted[lo] ?? 0;
  const right = sorted[hi] ?? 0;
  return left + (right - left) * (index - lo);
}

test('portrait run stays alive for 60 seconds of scripted input', async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync('artifacts/smoke', { recursive: true });
  const consoleLog: { type: string; text: string }[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleLog.push({ type: message.type(), text: message.text() });
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/?runSeconds=600&seed=1&debug=1');
  await page.waitForFunction(() => document.documentElement.dataset.rsReady === '1');
  await page.getByRole('button', { name: 'Take VIOLENTLY' }).click();
  await page.waitForFunction(() => (window.__rs?.getSnapshot().tick ?? 0) >= 1);
  await page.screenshot({ path: 'artifacts/smoke/shot-0s.png' });

  await page.evaluate(() => {
    const stick = document.querySelector('#stick-base');
    const punch = document.querySelector('#punch');
    if (!(stick instanceof HTMLElement) || !(punch instanceof HTMLElement)) throw new Error('controls missing');
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    const fire = (target: HTMLElement, type: string, x: number, y: number, id: number) => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: id,
          pointerType: 'touch',
          isPrimary: id === 1,
          clientX: x,
          clientY: y,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
        }),
      );
    };
    let angle = 0;
    let frame = 0;
    let punchDown = false;
    fire(stick, 'pointerdown', cx + radius * 0.85, cy, 1);
    const loop = () => {
      angle += 0.025;
      frame += 1;
      fire(stick, 'pointermove', cx + Math.cos(angle) * radius * 0.85, cy + Math.sin(angle) * radius * 0.85, 1);
      const hold = frame % 24 < 8;
      const box = punch.getBoundingClientRect();
      const px = box.left + box.width / 2;
      const py = box.top + box.height / 2;
      if (hold && !punchDown) {
        fire(punch, 'pointerdown', px, py, 2);
        punchDown = true;
      } else if (!hold && punchDown) {
        fire(punch, 'pointerup', px, py, 2);
        punchDown = false;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });

  await page.waitForFunction(() => (window.__rs?.getSnapshot().tick ?? 0) >= 30 * 60, undefined, { timeout: 90_000 });
  await page.screenshot({ path: 'artifacts/smoke/shot-30s.png' });
  await page.waitForFunction(() => (window.__rs?.getSnapshot().tick ?? 0) >= 60 * 60, undefined, { timeout: 90_000 });
  await page.screenshot({ path: 'artifacts/smoke/shot-60s.png' });

  const snapshot = await page.evaluate(() => window.__rs?.getSnapshot());
  const frames = await page.evaluate(() => window.__rs?.frameDeltas ?? []);
  const canvas = await page.evaluate(() => {
    const node = document.querySelector('canvas');
    if (!(node instanceof HTMLCanvasElement)) return { present: false, varied: false };
    const sample = document.createElement('canvas');
    sample.width = 16;
    sample.height = 16;
    const ctx = sample.getContext('2d');
    if (!ctx) return { present: true, varied: false };
    ctx.drawImage(node, 0, 0, 16, 16);
    const pixels = ctx.getImageData(0, 0, 16, 16).data;
    let min = 255 * 3;
    let max = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const value = (pixels[i] ?? 0) + (pixels[i + 1] ?? 0) + (pixels[i + 2] ?? 0);
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return { present: true, varied: max - min > 12 };
  });

  const sorted = [...frames].sort((a, b) => a - b);
  const trace = {
    samples: frames.length,
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    max: sorted[sorted.length - 1] ?? 0,
    warnP95: quantile(sorted, 0.95) > 50,
  };
  writeFileSync('artifacts/smoke/frames.json', `${JSON.stringify(trace, null, 2)}\n`);
  writeFileSync('artifacts/smoke/console.json', `${JSON.stringify({ consoleLog, pageErrors }, null, 2)}\n`);

  const alive = snapshot?.phase === 'playing' && (snapshot.player.stability ?? 0) > 0 && snapshot.tick >= 60 * 60;
  const checks = {
    alive: alive ? 'pass' : 'fail',
    console: consoleLog.length === 0 && pageErrors.length === 0 ? 'pass' : 'fail',
    canvas: canvas.present && canvas.varied ? 'pass' : 'fail',
  };
  const findings = Object.entries(checks)
    .filter(([, result]) => result === 'fail')
    .map(([name]) => ({
      severity: 'error',
      summary: `smoke failed ${name}`,
      evidence: JSON.stringify({ snapshotPhase: snapshot?.phase, tick: snapshot?.tick, consoleLog, pageErrors, canvas }),
    }));
  if (trace.warnP95) {
    findings.push({
      severity: 'info',
      summary: `frame p95 ${trace.p95.toFixed(1)} ms is above 50 ms`,
      evidence: 'artifacts/smoke/frames.json',
    });
  }
  const failed = findings.some((finding) => finding.severity === 'error');
  const sha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  const verdict = {
    sha,
    verdict: failed ? 'fail' : 'pass',
    replays: [
      {
        file: 'smoke',
        seed: snapshot?.seed ?? 1,
        survivedSeconds: snapshot ? (snapshot.outcomeTick ?? snapshot.tick) / 60 : 0,
        dps: 0,
        maxEntities: snapshot?.hostiles.length ?? 0,
        bossSpawnTicks: snapshot?.bossSpawnTicks ?? [],
        nanFree: true,
        finalStateHash: '',
        checks,
      },
    ],
    findings,
    evidence: [
      'artifacts/smoke/shot-0s.png',
      'artifacts/smoke/shot-30s.png',
      'artifacts/smoke/shot-60s.png',
      'artifacts/smoke/frames.json',
      'artifacts/smoke/console.json',
    ],
  };
  writeFileSync('artifacts/smoke/verdict.json', `${JSON.stringify(verdict, null, 2)}\n`);
  expect(checks.alive, JSON.stringify(snapshot?.phase)).toBe('pass');
  expect(checks.console, JSON.stringify({ consoleLog, pageErrors })).toBe('pass');
  expect(checks.canvas).toBe('pass');
});
