# Assets

Sprites and the glossary are generated. Do not edit `public/assets/verbendings/` or `data/glossary.json` by hand. Change the source, or the render parameters in `data/render.json`, and run the import.

```bash
npm run import:verbendings -- --sha eea26b6f102fb1388e981f5efad7fd9497a79dd0
```

`--source <path>` uses a local VerbEndings checkout. The script refuses the run unless `git rev-parse HEAD` is exactly that SHA. Without `--source` it shallow-fetches `https://github.com/CrowBe/VerbEndings` at the SHA. It pulls Git LFS only for the files it reads, and it stops if any of those files is still an LFS pointer.

The pinned commit for this slice is `eea26b6f102fb1388e981f5efad7fd9497a79dd0`.

## What is imported

| Output | Source in VerbEndings | Transform |
|---|---|---|
| `residual-idle.png` | `assets/exports/residuals/residual.glb` | Orthographic three-quarter render, nearest-neighbour to 64 px. Player, common Residual, and the powered-up tint. |
| `subject-idle.png` | `assets/exports/subjects/shared_subject/droplet.glb` | Same camera. Static Subject. Fallback when the walk frames are missing. |
| `subject-walk-0.png` … `subject-walk-3.png` | `assets/exports/subjects/shared_subject/shared_subject_meshy6_chain_walk.glb` | Four samples of the walk clip. The boss plays these. |
| `burn-0.png` … `burn-2.png` | `assets/exports/vfx/droplet_expressions.png` | Crops of the flame row, then the same downscale. |
| `data/glossary.json` | `GLOSSARY.md` | Bold spans become terms. The definition is the longest source line that contains the span, with the markers removed. All-caps words of four or more letters become Verbs, except those ending in `LY`, which become Adverbs. |

The camera is orthographic, elevation 32°, yaw 36°, with a fixed directional light. Parameters are in `data/render.json` and copied onto each manifest entry. Walk frames lock the hip bone's horizontal position to the first sample so the cycle stays inside the frame. The animated idle GLB is not imported. The walk clip already supplies the motion frames.

These are downscaled renders of the source models, not hand-painted sprites. No silhouette fallback was needed for this SHA. A model that fails to render, or that produces almost no opaque pixels, falls back to a flat silhouette and is marked `silhouette` in the manifest. An unresolved Git LFS pointer is refused and is not rendered.

## Manifest

`assets-manifest.json` records `sourceRepo`, `sourceSha`, and for each output its path, sha256, byte size, the VerbEndings path, the git blob, the LFS oid when the git object is a pointer, the sha256 of the real file bytes, the transformation, and a provenance line. VerbEndings has no licence file at this SHA. The provenance line says which repo, commit and path the file came from.

`npm run check:manifest` reads the committed files only. It does not fetch VerbEndings and it does not re-render. It fails when a listed file is missing or its hash differs, when a file under `public/assets/verbendings/` or `data/glossary.json` is unlisted, or when `sourceSha` is not 40 hex digits. Renders are not expected to be byte-identical on another machine. CI checks the files that were committed.
