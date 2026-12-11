# Architecture

The browser is a view of a pure simulation. Rendering and input never write into `SimState`.

```
data/*.json  ->  schemas  ->  GameData
input        ->  InputFrame
GameData + InputFrame + SimState  ->  step()  ->  SimState
SimState     ->  Pixi view, HUD
```

## Simulation

`src/sim` has no DOM, no Pixi, no timers and no `Math.random`. `step(state, input, data)` returns a new state one tick later and does not mutate the state it was given. `SimState` is plain data. The mulberry32 counter lives on `state.rngState`.

The tick length is `1 / data.sim.tickHz` seconds (60 Hz). A run lasts `runSeconds * tickHz` ticks. The browser reads `data.run.seconds`. `?runSeconds=` and `createState(data, seed, runSeconds)` override it for tests and replays.

The arena is an axis-aligned rectangle centred on the origin, `data.sim.arena.width` by `data.sim.arena.height`. The player circle is clamped inside it. Hostiles are not. `createState` rolls `SimState.obstacles` from `data/terrain.json` and the seed: a count and radii inside the configured bounds, each circle inset from the rectangle, clear of the start, and separated from the others. `step` never changes those rocks. Movement that would overlap a rock is pushed out along the surface. A hostile whose next step would enter a rock takes a free tangent toward the player, so a rock in the way does not stop the chase.

Order inside a tick:

1. Advance `tick`. Stop once `tick` passes the run length. A finished run does not move.
2. While the Residual is still playing, count down invulnerability.
3. Move the player from the input vector, or clear their velocity, then separate them from rocks and clamp them to the rectangle. Hostiles steer toward the player, add any leftover knockback to that step, decay the knockback, then separate from rocks. They are not pulled back inside the rectangle.
4. Spawn a scheduled boss, then common Residuals from the spawn curve. Every hostile is created just outside the rectangle, within `spawn.edgeMargin` of an edge, on a side chosen by the seeded RNG.
5. Count down the visible punch swing, then punch when the cooldown is ready. `input.punch` is not read. A punch that connects sets the cooldown and the swing timer from data.
6. Pulse BURN when it is held and ready.
7. Resolve Destabilisation, drops and Assumption.
8. Magnet and collect pickups, then apply contact Impact, only while the player is still playing.
9. Set the outcome when Stability is 0, or when the run length is reached.

After Destabilisation, further calls to `step` still advance the clock, spawns and hostiles. The player no longer moves, punches, burns, picks up or takes contact. The browser stops calling `step` when the phase leaves `playing`, so the lose screen stays on that moment. The replay gate keeps stepping for the whole file so a lost run can still be checked against the boss schedule.

Punch hits a hostile when that hostile's circle intersects the filled arc. `punchGeometry` is the wedge: the Residual's centre, unit facing, and the range and half-arc after held Adverb multipliers. `circleIntersectsArc` is the intersection, and touching the boundary counts. The same geometry is what the view fills. Knockback is an impulse applied after movement, so it shows on the next tick. Contact Impact lands only when the distance between centres is strictly less than the sum of the two radii, using those same radii. BURN hits every hostile inside its radius. Held Adverbs multiply together onto move speed, punch damage, punch range, punch arc, punch knockback and Verb damage. VIOLENTLY also carries the punch tint. The main Verb reads its current tier from `data/verb.json`. A power-up advances that tier when a later tier exists, and otherwise adds a stack to the current tier's damage and radius. See `docs/PROGRESSION.md`.

The camera does not follow the Residual. `computeLayout` contain-fits the whole rectangle in the viewport and centres it; leftover viewport is the plain background, and hostiles whose circles miss the rectangle are not drawn. The ground is a checkerboard of `terrain.tile` colours. Rocks are filled from `view.obstacle`. `data.view.hudScale` is written to the CSS variable `--hud-scale`.

The view reads `punchWedge`, `facingIndicator` and `punchSwingTicksRemaining`. The swing is the full wedge for `punch.swingVisualTicks`, fading as those ticks run out. The facing indicator is the same wedge scaled by `punch.facingIndicatorScale`, drawn whenever a run is on screen. `?debug=1` also strokes `hitboxShapes`: the player circle, each hostile circle, the punch arc, the obstacle circles, and the arena rectangle.

A common Residual rolls the seeded RNG for a Material drop. A powered-up Residual always drops a power-up. A boss grants BURN by Assumption the first time, and spends any banked power-ups onto that Verb. A later boss grants one power-up instead. A power-up pickup is banked when no Verb is held.

The spawn curve is piecewise linear in bursts per second and stepwise in hostiles per burst. `liveEntityCount` is the player, the hostiles and the pickups. Spawns and drops both refuse to pass `spawn.entityCap`. `pickupAtCap` is `discard`: a drop may take the slot the dying hostile frees, and any further drop is not created. A due boss that would pass the cap removes the furthest non-boss hostile, then a pickup, until one slot is free. If the cap is already full of bosses, that spawn is skipped and not recorded. The replay gate records the same count on every tick.

## Fixed timestep

`src/app/boot.ts` accumulates wall-clock time and calls `step` a whole number of times per frame, capped by `data.loop.maxSubsteps`. Leftover time past the cap is dropped. The view draws the latest state. There is no interpolation.

## Input

`InputFrame` is `{ moveX, moveY, punch }`. The thumbstick wins over a drag, and a drag wins over the keyboard. The vector is normalised when its length is above 1. Facing becomes that direction when the vector is non-zero, and it stays put when the vector is zero. It starts as `player.initialFacingX/Y` (right). `punch` is still on the frame so older replays parse, and `step` ignores it. The punch fires from cooldown alone, so there is no punch button and no punch key. The kite bot returns `punch: false` and does not read `bot.punchPadding`. Express is not a field yet. Add it when that slice exists.

## Data

Each file in `data/` has a Zod schema in `schemas/`. `loadGameData` parses them into one `GameData` and throws on the first invalid file, which the boot screen prints. `data/glossary.json` has its own schema. `npm run check:data` also requires the configured Verb and Adverb ids to exist in the glossary.

Numbers that change feel or balance belong in those files. `src/sim` may use `0`, `1` and `-1` as arithmetic identities only.

## Replays

`replays/*.json` is `{ seed, runSeconds, inputs? , policy? }`. `inputs` is a run-length list of `{ n, moveX, moveY, punch }`. Committed tapes keep `punch` readable and set it false; the sim does not branch on it. `policy: "kite"` uses the deterministic bot in `src/bot` instead of a tape. `npm run gate:replay` runs every file twice and writes `artifacts/replay/verdict.json`. Expectations (phase, survival window, DPS band) live in `data/gates.json`. The boss ticks are derived from `data/enemies.json`, not copied into the replay. A file with no expectation, a bad shape, or a failed check exits non-zero.
