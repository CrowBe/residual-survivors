# Progression

Slice 1 plays one Adverb and the first tier of one Verb. The data files and the player state already have the slots a later slice fills. Nothing in this slice grants a second Adverb, a second tier, or an echo Verb.

## Main Verb

`data/verb.json` is one Verb family. `tiers` is an ordered list. The position in that list is the tier, starting at 1. Slice 1 contains only BURN.

`player.verb` is `null` or `{ id, tier, cooldown }`. Assumption sets the family id and tier 1. A power-up advances `tier` by one when a later entry exists. On the last tier, a power-up adds a stack, which increases that tier's damage and radius. Banked power-ups go through the same rule when a Verb is assumed. With one tier, every power-up is a stack. That is the slice 1 behaviour.

A later slice appends tiers. The intended line is BURN, then SCORCH, then IMMOLATE. Those later names are not in the VerbEndings glossary at the pinned SHA, so they are not in the data.

## Adverbs

`player.adverbs` is a list of modifier ids. `data/adverb.json` holds `cap`, the ids offered at the start of a run, and one modifier record per id. Movement, Punch and Verb damage multiply every held Adverb together.

Slice 1 offers VIOLENTLY and sets the cap to 1. That matches the VerbEndings rule that a Residual holds at most one Adverb. A later slice raises `cap` and adds modifier records. The same grant path refuses an id that is unknown, already held, or past the cap.

## Echo Verbs

`player.echoVerbs` uses the same `{ id, tier, cooldown }` shape. `data/echoes.json` holds `cap` and `catalogue`. The cap is 3. The catalogue is empty.

Slice 1 never grants an echo and does not fire one. Bosses still grant the main Verb by Assumption, or a power-up when that Verb is already held. A later slice adds weaker auto-firing Verbs to the catalogue and grants them from bosses, up to the cap. Each catalogue entry has its own tier list, so an echo can grow the same way as the main Verb without a new state shape.
