# Glossary

Canonical definitions live in [VerbEndings `GLOSSARY.md`](https://github.com/CrowBe/VerbEndings/blob/eea26b6f102fb1388e981f5efad7fd9497a79dd0/GLOSSARY.md). This file is the slice of that language the game uses. The imported terms, Verbs and Adverbs are in `data/glossary.json`.

- **Residual.** A previous-generation Droplet that survived disposal and lives in the Compound. The player is a Residual. Common hostiles are Residuals.
- **Subject.** A living entity that holds a facility-issued Verb. The boss is a Subject.
- **Verb.** A single-word capability, always written in capitals. This slice has **BURN**, tier 1 of the main Verb. Later tiers and echo Verbs are slots in the data, not content in this slice. See `docs/PROGRESSION.md`.
- **Assumption.** A Residual taking the Verb of a Subject it Destabilises. That is how the player gains BURN. A Residual holds at most one assumed Verb.
- **Adverb.** An unsanctioned modifier the Residual develops itself, written in capitals. This slice offers **VIOLENTLY**. It modifies movement, Punch and the assumed Verb. The player holds a list of Adverbs, capped in data. The cap in this slice is 1.
- **Stability.** An entity's capacity to keep its form. The bar on screen is Stability.
- **Impact.** An external force that reduces Stability. Punch, contact and BURN are Impacts.
- **Destabilisation.** Stability reaching zero.
- **Material.** The resource shed on Impact. It is counted. It cannot be spent yet.

Enemy and hostile describe a gameplay relationship only. Express, the swipe that manifests a Verb, is not in this slice.
