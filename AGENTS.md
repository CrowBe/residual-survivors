# Residual Survivors

Domain language comes from VerbEndings `GLOSSARY.md`, imported into `data/glossary.json`. Use Residual, Subject, Verb, Adverb, Assumption, Stability, Impact, Destabilisation and Material. Do not call these a character, unit, avatar or blob.

`src/sim` is a pure fixed-timestep simulation. It must not read the clock, the DOM, Pixi, or `Math.random`. The only randomness is the seeded RNG stored on `SimState`. Same seed, inputs and data must reproduce the same state.

Every tunable number lives in `data/*.json` and is checked by a schema. Do not add magic numbers under `src/sim` other than `0`, `1` and `-1`.

The main Verb is a tier list. The player holds `adverbs[]` and `echoVerbs[]`, each with a cap in data. Slice 1 fills only VIOLENTLY and BURN tier 1. Do not add further tiers, Adverbs or echo Verbs without a glossary id. See `docs/PROGRESSION.md`.

Before pushing, run `npm run verify`. Before merge, follow `.agents/skills/verify-residual-survivors/SKILL.md` on the PR head. A gate that cannot run is a fail.

Write Australian English in prose and docs. Docs describe the repo as it is. Planned work goes in GitHub issues, not changelogs.
