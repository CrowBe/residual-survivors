# Residual Survivors

A mobile-first 2.5D pixel survivors-like that runs in the browser, set in the [VerbEndings](https://github.com/CrowBe/VerbEndings) world.

You play solo as a Residual. Pick the Adverb **VIOLENTLY**, move with the thumbstick or by dragging, and tap **Punch**. Common Residuals walk in and deal contact Impact. Destabilising the Subject boss assumes **BURN**, which then pulses around you. Survive 15 minutes. If Stability reaches zero, you are Destabilised.

## Play

Portrait layout, aimed at a 390×844 screen.

- Thumbstick, bottom left, or drag anywhere on the arena.
- **Punch**, bottom right. It repeats while held, on a cooldown.
- Keyboard, for desktop testing: WASD or arrows, and Space.
- A URL can shorten a run or pin the seed: `?runSeconds=60&seed=1`. Add `?debug=1` for `window.__rs.getSnapshot()`.

Swipe to Express is a later slice. It is not in this build.

## Run

Node 22 or newer.

```bash
npm i
npm run dev
```

`npm run build` writes `dist/` for the Vite preset on Vercel. No extra project settings are required.

## Gates

| Script | What it checks |
|---|---|
| `npm run typecheck` | TypeScript `strict` and `noUncheckedIndexedAccess` |
| `npm run lint` | ESLint, including a proof that `Math.random` is rejected under a sim path |
| `npm run test` | Vitest unit tests |
| `npm run check:data` | Every `data/*.json` file against its schema, and Verb/Adverb ids against the glossary |
| `npm run check:manifest` | Committed VerbEndings files against `assets-manifest.json` |
| `npm run gate:replay` | Headless seeded replays: survival, DPS band, entity cap, boss schedule, no NaN, determinism |
| `npm run balance -- --runs 50` | Kite-bot distribution. Fails only on crashes or NaN |
| `npm run smoke` | Playwright, 390×844, touch on. Passes the Adverb card and plays 60 seconds |
| `npm run verify` | typecheck, lint, test, data, manifest, replay gate, and build |

`npm run import:verbendings -- --sha <40-hex>` refreshes sprites and `data/glossary.json` from [VerbEndings](https://github.com/CrowBe/VerbEndings). See `docs/ASSETS.md`.

Domain words are defined in `GLOSSARY.md`. Simulation rules are in `docs/ARCHITECTURE.md`. The Verb tier list, Adverb cap and echo-Verb cap are described in `docs/PROGRESSION.md`.
