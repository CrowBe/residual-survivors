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

If `npm ci` fails because the default npm cache is read-only, give it a writable cache outside the worktree and run again. A fresh verifier does this whenever the default cache cannot be written. Do not skip the install. Do not put the cache inside the checkout: a later `git status --short` must stay empty.

```bash
npm ci --cache /tmp/rs-npm-cache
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

Do not list GitHub deployments for the commit. That route returns HTTP 422. Do not treat `READY` as a GitHub deployment-status state. Vercel posts a commit status and a check. Do not read the preview URL from the pull request body.

1. Find the Vercel check for this SHA:

```bash
gh api repos/CrowBe/residual-survivors/commits/<sha>/status
gh api repos/CrowBe/residual-survivors/commits/<sha>/check-runs
```

The status context is `Vercel` and `state` must be `success`. `target_url` is the deployment inspector (the deployment id is the last path segment, for example `2Ga4818HRsFmc9KeFWqqrUvxmZPk`). A missing Vercel status, or any state other than `success`, is a fail.

2. Resolve the preview hostname from the pull request, not from the pull request body. Read the `vercel[bot]` comment on the PR, or a `deployment_status` environment URL when one is present:

```bash
gh api repos/CrowBe/residual-survivors/issues/<n>/comments \
  --jq '.[] | select(.user.login=="vercel[bot]") | .body'
```

Take the preview link from that comment (the `*.vercel.app` host for this branch). If several comments exist, use the one whose inspector URL contains the deployment id from step 1.

3. Prove the preview is this SHA. The built page has `<meta name="build-sha" content="...">`, set at build time from `VERCEL_GIT_COMMIT_SHA`, then `GITHUB_SHA`, then `dev`. Fetch it:

```bash
curl -fsS -o /tmp/rs-preview.html -w '%{http_code}' https://<preview>/
```

HTTP must be 200. The meta content must equal the pinned SHA. `?debug=1` also puts that stamp on `window.__rs.buildSha` and on the debug snapshot. A missing preview, a non-200, or a stamp that is not the pinned SHA is a fail.

4. Smoke that preview. `EXPECT_SHA` is required whenever `SMOKE_URL` is set. The smoke fails if it is unset or if the stamp differs. Copy `artifacts/smoke/` aside first so the local smoke is not overwritten.

```bash
EXPECT_SHA=<sha> SMOKE_URL=https://<preview> npm run smoke
```

`artifacts/smoke/verdict.json` records the observed `buildSha`. Both the local smoke and this one must pass.

READY means the Vercel check state is `success` and the preview returns HTTP 200 with a matching build stamp. If a Vercel API token is available, `npx vercel inspect <preview-host>` can confirm the same deployment id and `githubCommitSha`. The steps above are enough without that token.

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

A detached clone has no local `main`. Fetch it, then diff against `origin/main`:

```bash
git fetch origin main
git diff origin/main...<sha>
```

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
