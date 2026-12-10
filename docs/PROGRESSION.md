# Progression

Slice 1 plays one Adverb and the first tier of one Verb. The player state already stores a tier index, a list of Adverbs and a list of echo Verbs. This data fills only the first of each.

## Main Verb

`data/verb.json` holds one Verb family. `tiers` is an ordered list. `player.verb.tier` is the 1-based index into that list. This file has one tier, BURN.

`player.verb` is `null` or `{ id, tier, cooldown }`. Assumption sets the family id and tier 1. A power-up advances `tier` by one when `tier` is below `tiers.length`. On the last tier, a power-up adds `powerStacks`, which increases that tier's damage and radius by `data/powerup.json`. Banked power-ups go through the same rule when a Verb is assumed. With one tier, every power-up is a stack.

## Adverbs

`player.adverbs` is a list of modifier ids. `data/adverb.json` holds `cap` (1), the ids offered at the start of a run (`VIOLENTLY`), and one modifier record per id. Movement, Punch damage, Punch range, Punch arc, Punch knockback and Verb damage multiply every held Adverb together. The Punch tint comes from the last held Adverb that has one. `grantAdverb` refuses an id that is unknown, already held, or past the cap.

## Echo Verbs

`player.echoVerbs` uses the same `{ id, tier, cooldown }` shape. `data/echoes.json` holds `cap` 3 and an empty `catalogue`. This slice never grants an echo and does not fire one. Bosses grant the main Verb by Assumption, or a power-up when that Verb is already held.
