# GSpec packs

A `pack "name"` document defines several separately playable assets in one file.

| Block | Purpose |
| --- | --- |
| `effect "strike"` | An inline effect with the same commands as a standalone effect file. |
| `sound "thunder"` | An inline audio timeline that can be used independently from an effect. |
| `asset "residue"` | A project-relative link to a standalone `.gspec`. Set `path` and optionally `kind = "sound"`. |

Use distinct asset names inside a pack. Each asset retains its own local cues and duration. The shared runtime can resolve an asset through `compileDocument` and `packAsset` in [pack.mjs](../runtime/pack.mjs).

[Thunder Kit example](../examples/thunder_kit.gspec)

## Sequence playback

A named `sequence` has a total `length` and named `play` blocks. Each play chooses an `asset` and one start rule. Use `at = 120ms` for an absolute time, `after = warning.charged` to follow a mark on a named play, or `on = "impact"` to start once per matching game signal. Use `offset` for a delay and `material` to restrict when the play runs.

Pass `signals: [{ name: "impact", at: 420, data: { impact: { x: 155, y: 99 } } }]` to `planPackSequence` in [pack-runtime.mjs](../runtime/pack-runtime.mjs). Signal times are absolute in milliseconds. Position, normal, direction, and material data go to the spawned asset and its downstream marker-dependent plays. Set `stop = "cancel"` on a play to stop it when that signal arrives, including while waiting through its start offset. The plan exposes actual instances, marker times, and scheduling decisions.

## Shared settings

Declare `input`, `derive`, or `require` at pack level to use a setting in multiple assets. A declaration inside an asset can supply its own defaults. Inputs supplied to a sequence change every applicable asset. A pack `preset` can set shared `inputs` and apply an `override "asset"` with a different input or a variant on just that asset. An explicit per-asset override takes final precedence.

`resolvePackAsset` returns the selected asset, variant, and resolved input settings. The sequence plan also includes `parameterBindings` with an asset and step on each resolved parameter occurrence.

## Sound selection and mixing

Use a named `pool` with `take` blocks to select among sound assets. Each take can specify a `weight`, a matching `material`, and a minimum collision speed in `minImpact`. `recent` skips the specified number of recently chosen takes when alternatives are available. Pass the same `soundHistory` map to successive plans to keep that memory during play.

A play can set `gain` and `tune` for that instance. The sequence's `voiceLimit` and named pack `bus` blocks control arbitration across voices from different assets. `mixPackSequence` in [pack-audio.mjs](../runtime/pack-audio.mjs) renders the shared mix and optional stems through the same mixer as standalone effects.

## Editor

Open a pack through the project browser or the Thunder Kit example. Filter the asset list, switch between a single effect, sound, or sequence, and apply a pack preset. The preview shows actual play starts, markers, and resolved parameter bindings. Use the event panel to preview live signals. The rename action updates play, sound-pool, and preset references in one editable change.

## Export and games

Use **Export selection** for one asset or sequence, or **Export pack** for the cue-based assets and sequences together. A full bundle contains `assets/`, `sequences/`, and a `.pack.json` inventory. Identical source textures and WAVs share one entry under `media/`. Rendered frames and mixes remain separate outputs. Run `gspec verify archive.zip` to check the inventory, files, and timing metadata.

A batch job selects `asset: "thunder"`, `sequence: "storm"`, or `bundle: true`. It also accepts `signals`, `scene`, shared `inputs`, a pack `preset`, `wavFormat`, `stems`, and `incremental`.

Pass the exported `.pack.json` to the Godot or Unity live adapter with `{"asset":"thunder"}` or `{"sequence":"storm","signals":[...]}` as its options. Returned events carry the asset and step names and markers use `step.marker` names. Pass the returned `soundHistory` back on later calls to preserve take selection history across plays. Native hosts use the same JSON planner as the web adapters.
