# GSpec packs

A `pack "name"` document defines several separately playable assets in one file.

| Block | Purpose |
| --- | --- |
| `effect "strike"` | An inline effect with the same commands as a standalone effect file. |
| `sound "thunder"` | An inline audio timeline that can be used independently from an effect. |
| `asset "residue"` | A project-relative link to a standalone `.gspec`. Set `path` and optionally `kind = "sound"`. |

Use distinct asset names inside a pack. Each asset retains its own local cues and duration. The shared runtime can resolve an asset through `compileDocument` and `packAsset` in [pack.mjs](../runtime/pack.mjs).

[Thunder Kit example](../examples/thunder_kit.gspec)
