import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { headSha } from '../../scripts/lib/head-sha';
import {
  writePendingSmoke,
  writeSmokeFailure,
  stampMatches,
  writeSmokeVerdict,
  type SmokeChecks,
  type SmokeVerdict,
} from '../../scripts/lib/smoke-verdict';

const verdictPath = 'artifacts/smoke/verdict.json';

function quantile(sorted: number[], q: number): number {
  const index = (sorted.length - 1) * q;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const left = sorted[lo] ?? 0;
  const right = sorted[hi] ?? 0;
  return left + (right - left) * (index - lo);
}

function mark(ok: boolean): 'pass' | 'fail' {
  return ok ? 'pass' : 'fail';
}

test('portrait run stays alive for 60 seconds of scripted input', async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync('artifacts/smoke', { recursive: true });
  const sha = headSha();
  writePendingSmoke(verdictPath, sha);
  let wrote = false;
  const consoleLog: { type: string; text: string }[] = [];
  const pageErrors: string[] = [];
  try {
    page.on('console', (message) => {
      if (message.type() === 'error') consoleLog.push({ type: message.type(), text: message.text() });
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/?runSeconds=600&seed=1&debug=1');
    await page.waitForFunction(() => document.documentElement.dataset.rsReady === '1');
    await page.getByRole('button', { name: 'Take VIOLENTLY' }).click();
    await page.waitForFunction(() => (window.__rs?.getSnapshot().tick ?? 0) >= 1);
    await page.screenshot({ path: 'artifacts/smoke/shot-0s.png' });
    const started = Date.now();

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
    const elapsedMs = Date.now() - started;

    const measured = await page.evaluate(() => {
      const rs = window.__rs;
      const snapshot = rs?.getSnapshot();
      const meta = document.querySelector('meta[name="build-sha"]')?.getAttribute('content') ?? '';
      const finite = (value: number) => Number.isFinite(value);
      let positionsFinite = false;
      let live = 0;
      if (snapshot) {
        positionsFinite = [snapshot.player.x, snapshot.player.y, snapshot.player.vx, snapshot.player.vy, snapshot.player.stability].every(finite);
        for (const hostile of snapshot.hostiles) {
          if (![hostile.x, hostile.y, hostile.vx, hostile.vy, hostile.stability].every(finite)) positionsFinite = false;
        }
        for (const pickup of snapshot.pickups) {
          if (![pickup.x, pickup.y].every(finite)) positionsFinite = false;
        }
        live = 1 + snapshot.hostiles.length + snapshot.pickups.length;
      }
      return {
        snapshot,
        meta,
        positionsFinite,
        live,
        frames: rs?.frameDeltas ?? [],
        nanFree: rs?.nanFree === true,
        observedTicks: rs?.observedTicks ?? 0,
        maxEntities: rs?.maxEntities ?? 0,
        entityCap: rs?.entityCap ?? 0,
        entityCapRespected: rs?.entityCapRespected === true,
        frameSampleCap: rs?.frameSampleCap ?? 0,
        buildSha: rs?.buildSha ?? '',
      };
    });

    const snapshot = measured.snapshot;
    const frames = measured.frames.filter((value) => Number.isFinite(value) && value > 0);
    const sorted = [...frames].sort((a, b) => a - b);
    const p50 = sorted.length > 0 ? quantile(sorted, 0.5) : 0;
    const p95 = sorted.length > 0 ? quantile(sorted, 0.95) : 0;
    const max = sorted.length > 0 ? (sorted[sorted.length - 1] ?? 0) : 0;
    const minSamples = Math.min(measured.frameSampleCap, Math.floor(elapsedMs / 100));
    const frameTracePlausible =
      frames.length > 0 && frames.length <= measured.frameSampleCap && frames.length >= minSamples;
    const trace = {
      deltas: frames,
      count: frames.length,
      elapsedMs,
      frameSampleCap: measured.frameSampleCap,
      p50,
      p95,
      max,
      warnP95: p95 > 50,
    };
    writeFileSync('artifacts/smoke/frames.json', `${JSON.stringify(trace, null, 2)}\n`);
    writeFileSync('artifacts/smoke/console.json', `${JSON.stringify({ consoleLog, pageErrors }, null, 2)}\n`);

    const observedSha = measured.meta;
    const expectedSha = process.env.EXPECT_SHA ?? '';
    const buildShaMatches = stampMatches({
      smokeUrl: process.env.SMOKE_URL,
      expectedSha: process.env.EXPECT_SHA,
      meta: observedSha,
      debugSha: measured.buildSha,
      snapshotSha: snapshot?.buildSha,
    });
    const aliveAt60s = snapshot?.phase === 'playing' && snapshot.player.stability > 0 && snapshot.tick >= 60 * 60;
    const nanFree = measured.observedTicks > 0 && measured.nanFree && measured.positionsFinite;
    const entityCapRespected =
      measured.observedTicks > 0 &&
      measured.entityCapRespected &&
      measured.entityCap > 0 &&
      measured.maxEntities <= measured.entityCap &&
      measured.live <= measured.entityCap;
    const checks: SmokeChecks = {
      aliveAt60s: mark(aliveAt60s),
      noConsoleErrors: mark(consoleLog.length === 0),
      noPageErrors: mark(pageErrors.length === 0),
      canvasNonBlank: mark(await canvasDrawn(page)),
      nanFree: mark(nanFree),
      entityCapRespected: mark(entityCapRespected),
      buildShaMatches: mark(buildShaMatches),
      frameTracePlausible: mark(frameTracePlausible),
    };
    const findings = (Object.entries(checks) as [keyof SmokeChecks, 'pass' | 'fail'][])
      .filter(([, result]) => result === 'fail')
      .map(([name]) => ({
        severity: 'error',
        summary: `smoke failed ${name}`,
        evidence: JSON.stringify({
          phase: snapshot?.phase,
          tick: snapshot?.tick,
          observedSha,
          expectedSha,
          consoleLog,
          pageErrors,
          observedTicks: measured.observedTicks,
          maxEntities: measured.maxEntities,
          live: measured.live,
          entityCap: measured.entityCap,
          frameCount: frames.length,
          elapsedMs,
        }),
      }));
    if (trace.warnP95) {
      findings.push({
        severity: 'info',
        summary: `frame p95 ${p95.toFixed(1)} ms is above 50 ms`,
        evidence: 'artifacts/smoke/frames.json',
      });
    }
    const failed = findings.some((finding) => finding.severity === 'error');
    const verdict: SmokeVerdict = {
      sha,
      verdict: failed ? 'fail' : 'pass',
      buildSha: observedSha,
      checks,
      findings,
      evidence: [
        'artifacts/smoke/shot-0s.png',
        'artifacts/smoke/shot-30s.png',
        'artifacts/smoke/shot-60s.png',
        'artifacts/smoke/frames.json',
        'artifacts/smoke/console.json',
      ],
    };
    writeSmokeVerdict(verdictPath, verdict);
    wrote = true;
    expect(checks.aliveAt60s).toBe('pass');
    expect(checks.noConsoleErrors, JSON.stringify({ consoleLog, pageErrors })).toBe('pass');
    expect(checks.noPageErrors).toBe('pass');
    expect(checks.canvasNonBlank).toBe('pass');
    expect(checks.nanFree).toBe('pass');
    expect(checks.entityCapRespected).toBe('pass');
    expect(checks.buildShaMatches, JSON.stringify({ observedSha, expectedSha, debugSha: measured.buildSha })).toBe('pass');
    expect(checks.frameTracePlausible, JSON.stringify({ count: frames.length, elapsedMs, cap: measured.frameSampleCap })).toBe('pass');
  } catch (error) {
    if (!wrote) {
      const message = error instanceof Error ? error.message : String(error);
      writeSmokeFailure(verdictPath, sha, message);
    }
    throw error;
  }
});

async function canvasDrawn(page: import('@playwright/test').Page): Promise<boolean> {
  return page.evaluate(() => {
    const node = document.querySelector('canvas');
    if (!(node instanceof HTMLCanvasElement)) return false;
    const sample = document.createElement('canvas');
    sample.width = 16;
    sample.height = 16;
    const ctx = sample.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(node, 0, 0, 16, 16);
    const pixels = ctx.getImageData(0, 0, 16, 16).data;
    let min = 255 * 3;
    let max = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const value = (pixels[i] ?? 0) + (pixels[i + 1] ?? 0) + (pixels[i + 2] ?? 0);
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return max - min > 12;
  });
}
