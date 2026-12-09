---
name: verify-residual-survivors
description: Verify a Residual Survivors pull request from a clean checkout of its head SHA. Run every local gate, the Vercel preview smoke, CI, and the negative probes. Use before merge, and only for a SHA this skill pins itself.
---

# Verify Residual Survivors

Run this on a pull request you did not write. The verdict is about one commit. If any later step is not on that commit, the verdict is invalid. Do not skip a gate. A gate that cannot run is a fail, with the reason in `findings`.

Write outputs to `verify-out/` in the worktree. That directory is git-ignored. Do not commit it.

## 1. Pin the head

```bash
gh pr view <n> --json headRefOid,headRefName,baseRefName
git ls-remote origin <branch>
```

`headRefOid` and the remote branch must be the same 40-hex SHA. Record it. In a clean worktree, check out that SHA only:

```bash
git fetch origin <branch>
git worktree add --detach ../rs-verify <sha>
cd ../rs-verify
git rev-parse HEAD
```

Stop if `HEAD` is not the pinned SHA. Every command below runs in this worktree.

## 2. Local gates

```bash
npm ci
npm run verify
npm run balance -- --runs 20
npm run smoke
```

`verify` is typecheck, lint (including the sim-ban proof), unit tests, `check:data`, `check:manifest`, `gate:replay` and `build`. Collect:

- `artifacts/replay/verdict.json` — `verdict` must be `pass` for every replay
- `artifacts/balance/report.json` and `artifacts/balance/summary.md`
- `artifacts/smoke/verdict.json`, the three screenshots, `frames.json`, `console.json`

`balance` may report drift. It fails the verdict only on a crash, a NaN, or a non-zero exit.

## 3. Vercel preview

```bash
gh api repos/CrowBe/residual-survivors/commits/<sha>/status
gh api repos/CrowBe/residual-survivors/commits/<sha>/deployments
gh api repos/CrowBe/residual-survivors/deployments/<id>/statuses
```

Find the deployment whose SHA is the pinned SHA and whose status is `READY`. A missing preview, a preview for a different SHA, or a deployment that is not READY is a fail.

```bash
SMOKE_URL=<preview> npm run smoke
```

Keep this smoke's `artifacts/smoke/` separately from the local one (copy the directory first). Both must pass.

## 4. CI

```bash
gh run list --commit <sha> --json databaseId,name,conclusion,headSha,status
gh run view <id>
```

Required jobs, all green on this SHA: `typecheck`, `lint`, `test`, `check-data`, `check-manifest`, `gate-replay`, `balance`, `build`, `smoke`. A pending, skipped or failing job is a fail.

## 5. Negative probes

Confirm each probe fails, then put the tree back. `git status --short` must be empty afterwards.

- Under `src/sim`, add `export const leak = Math.random();` to a file. `npx eslint src/sim` must exit non-zero and mention `Math.random`. Restore the file.
- In `data/sim.json`, set `tickHz` to `-5`. `npm run check:data` must exit non-zero. Restore the file.
- Flip one byte of `public/assets/verbendings/residual-idle.png`. `npm run check:manifest` must exit non-zero and name that file. Restore the file (`git checkout --` the path).

## 6. Architecture

Read the diff from `main` to this SHA (`git diff main...<sha>`).

- `src/sim` must not import `pixi.js`, `src/render` or `src/input`, and must not use `Date`, `performance`, `Math.random`, `setTimeout`, `setInterval`, `requestAnimationFrame` or `crypto`.
- Tunable numbers live in `data/`. A new numeric literal in `src/sim` other than `0`, `1` or `-1` is a finding.
- Rendering and input must not write `SimState` except by passing an `InputFrame` into `step`.

## 7. Verdict

Write `verify-out/verdict.json`:

```json
{
  "sha": "<40-hex>",
  "verdict": "pass",
  "findings": [{ "severity": "fail", "summary": "...", "evidence": "..." }],
  "evidence": ["artifacts/replay/verdict.json"]
}
```

`verdict` is `pass` only when every gate above passed and `findings` has no `fail` severity. `info` is allowed for warnings such as frame-time p95. Write a short `verify-out/report.md` with the SHA, each gate's result, and the preview URL.

If you are no longer on the pinned SHA, write `fail` and say so. Do not mark a skipped gate as a pass.
