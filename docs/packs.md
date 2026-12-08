# GSpec packs

A `pack "name"` document defines several separately playable assets in one file.

| Block | Purpose |
| --- | --- |
| `effect "strike"` | An inline effect with the same commands as a standalone effect file. |
| `sound "thunder"` | An inline audio timeline that can be used independently from an effect. |
| `asset "residue"` | A project-relative link to a standalone `.gspec`. Set `path` and optionally `kind = "sound"`. |
| `texture "glow"` | An RGBA gradient, procedural pattern, looping flipbook, or packed data texture. |
| `sprite "icon"` | A standalone image composed of rectangles, ellipses, and polygons. Includes a pixel pivot and optional nine-slice borders. |
| `mask "outline"` | A composited coverage image, signed distance map, normal map, or two-channel vector field. |

Use distinct asset names inside a pack. Each asset retains its own local cues and duration. The shared runtime can resolve an asset through `compileDocument` and `packAsset` in [pack.mjs](../runtime/pack.mjs).

## Standalone images and imports

A `.gspec` file can start with a `texture` or `sprite` block instead of a `pack`. The editor opens it as a single-asset workspace and batch export uses the same `asset` selector. A standalone image defines its appearance locally. Wrap multiple images and shared controls in a pack.

An `asset` block uses a project-relative `path` and the `source` name of an asset in that file. The block label becomes the local alias. Add `export "name"` blocks with empty bodies in the source pack to limit which assets other files may import. Packs without `export` blocks expose all asset names for compatibility. An imported image keeps its source textures and default inputs. An imported timed asset retains the generated images it uses, even when the receiving pack has images with the same names.

```gspec
gspec 1

pack "ui_preview" {
  asset "ready_icon" {
    path = "examples/ember_breath_kit.gspec"
    source = "breath_icon"
    kind = sprite
  }
}
```

The pack editor reports the local reference line and related source locations for invalid imports. Renaming a saved project asset can update references in other project source files in the same edit. The editor lists the affected files before saving and checks their revisions. Local-only renames remain editable until saved. Unversioned packs still use language version 1. The editor offers the exact `gspec 1` header before adding it, and block formatting preserves existing comments and line breaks.

[Thunder Kit example](../examples/thunder_kit.gspec)

## Generated images

See [Ember Breath Kit](../examples/ember_breath_kit.gspec) for a texture, icon, cast-gauge skin, and synchronized visual and sound effect in the same file. Switch to `blue_ember` to change the shared palette.

A texture sets `width` and `height` from 1 to 512. Choose a gradient (`linear`, `radial`, `angular`), seeded noise (`noise`, `cells`), or a pattern (`stripes`, `checker`, `dots`, `grid`, `ripples`). Set `from` and `to` or add 2–16 named `stop` blocks with percentage `at` and `color`. Colors accept hex, shared inputs, and palette entries. `angle` is in degrees. `cells` controls frequency, `detail` controls octaves, and noise modes accept `seed`, percentage `roughness`, and percentage `warp`. `thickness` sizes stripes, dots, and grids. Toggle `repeatX` and `repeatY` independently and use the tiled preview to inspect joins.

Set `loop = 2s`, optional `fps`, and whole cycles in `scrollX`, `scrollY`, or `turns`. Enable repeat on each scrolling axis. Rotation preserves the loop period, and rotating a tiled pattern can change its spatial seams. The image sidecar names a loop atlas and `.frames.json` relative to itself. The base PNG and sprite references use frame zero.

Use `mode = channels` with `r`, `g`, `b`, or `a` set to a texture channel such as `caustics.r` or a constant `0` or `1`. The inspector previews channels individually, including values hidden by alpha. Packed PNGs preserve straight RGBA and Unity imports them as linear data. [Prism Reef](../examples/prism_reef.gspec) demonstrates scrolling, rotation, and packing.

A sprite defines named `layer` blocks in back-to-front order. Set `shape` to `rect`, `ellipse`, or `polygon`. Rectangles and ellipses take `x`, `y`, `width`, and `height`; rectangles also take `radius`. A polygon takes `points` as quoted `"x,y x,y ..."` pairs. Each layer takes `fill` and may sample a pack `texture`. Set `pivot` as `"x,y"` from the top left and `border` as `"left,top,right,bottom"`. Borders mark a nine-slice skin. Use `sprite=pack-sprites/glow.sprite.json` inside a pack cue to display an authored `glow` image or use the same path on a mask cue to sample it.

Use `line` for an open path, `curve` for three quadratic control points, and `thickness` in pixels for a stroke. Use `outline` to keep the inner edge of a filled shape. A layer can read `png = "art/badge.png"` from the project and apply the same masks and palette controls as a generated texture. Layers and named `group` blocks accept `offsetX`, `offsetY`, `rotate`, `flipX`, `flipY`, axis alignment, `snap`, percentage `opacity`, and `blend`. A group composites its child layers in sprite space before applying its transform.

Name attachment points with `anchor "emitter" { at = "32,17" }`, with the field on its own line. Anchors stay in source coordinates across presets and use the same sprite anchor convention as timed cues.

An `atlas` has named `cell` blocks with a `sprite` field. It exports PNG pages and `.atlas.json` with each cell's source dimensions, trimmed offset, pivot, anchors, and border. Turn on `trim` for transparent margins, set `padding` to extrude edge pixels, and leave `alphaThreshold` at 0 to preserve soft pixels. Identical regions share storage by default. The atlas preview reports soft pixels removed by the threshold, possible filtering bleed with zero padding, and sprites kept whole for nine-slice. Select an atlas in the editor or use `"atlas":"relay_hud"` in a batch job. [Relay Tokens](../examples/relay_tokens.gspec) combines a project PNG, grouped strokes, and an atlas shared by multiple uses.

Export a single image to get its PNG and `.image.json` sidecar. A bundle puts those files in `images/` and lists them in the pack inventory. Preview and export use the same pixel renderer. The live event planner schedules timed assets, while games can load generated images from the inventory.

In Unity, copy [GSpecImageImporter.cs](../integrations/unity/GSpecImageImporter.cs) to an `Editor` folder and place the PNG and `.image.json` together under `Assets`. Select the descriptor and choose **Assets → GSpec → Configure Generated Image**. In Godot, place both files under `res://` and call `load_asset()` on [gspec_image.gd](../integrations/godot/gspec_image.gd) with the sidecar path. It returns a `Texture2D`, a `Sprite2D`, or a `NinePatchRect` for a bordered sprite.

## Masks and compositing

A `mask` can stand alone or live in a pack. Layer geometry matches sprites. Start with a `union` layer and set later layers to `union`, `subtract`, or `intersect` as needed. Sample the selected `channel` from a `texture` or another mask. Channels include alpha, RGB components, luma, and color. Select a hex color or palette value with `select` and set percentage `tolerance`. A layer without a source image uses its geometry and fill opacity.

Use signed pixel `expand` and pixel `feather` to adjust the edge. `mode = distance` writes distance to grayscale, with 0.5 at the boundary and `spread` defining the range in pixels. `normal` generates an RGB tangent-space normal, and `vector` stores signed horizontal and vertical gradients in R and G. Set `strength` with a percentage. Sample luma from a height texture to produce either derivative map. Unity imports the normal as a normal map and the other mask modes as linear textures.

On a sprite layer, set `mask` to multiply its alpha by a full-canvas stencil. `brightness`, `hue`, and `saturation` can apply to the whole layer or to colors selected by `select` and `tolerance`. Set `silhouette = true` and `emission = mask_name` on a sprite to export corresponding alpha PNGs and links in the image sidecar. Compare light and dark backgrounds side by side in the pack editor. [Furnace Seal](../examples/furnace_seal.gspec) combines these settings.

## Sequence playback

A named `sequence` has a total `length` and named `play` blocks. Each play chooses an `asset` and one start rule. Use `at = 120ms` for an absolute time, `after = warning.charged` to follow a mark on a named play, or `on = "impact"` to start once per matching game signal. Use `offset` for a delay and `material` to restrict when the play runs.

Pass `signals: [{ name: "impact", at: 420, data: { impact: { x: 155, y: 99 } } }]` to `planPackSequence` in [pack-runtime.mjs](../runtime/pack-runtime.mjs). Signal times are absolute in milliseconds. Position, normal, direction, and material data go to the spawned asset and its downstream marker-dependent plays. Set `stop = "cancel"` on a play to stop it when that signal arrives, including while waiting through its start offset. The plan exposes actual instances, marker times, and scheduling decisions.

Sequence `visualLimit` and `particleLimit` apply across simultaneously active plays. Cue `priority` decides which effects keep their layers and particles when the sequence budget is full. Local cue budgets and camera falloff still apply within each play. The browser's render measurement samples 60 frames and reports call time, the highest particle count, and how many particles were skipped. [Particle Pressure](../examples/particle_pressure.gspec) exercises concurrent emissions and a shared budget.

Particle emitters support line, circular area, sector, polygon, and image-mask targets. Set `emitterTime` and optional `emitterCurve` for a sustained release. `particleHeading` points emissions outward, inward, clockwise, or counterclockwise relative to their anchor. `speedBias` favors the high or low end of the speed range. Drag sets the percentage of velocity lost per second; `windX` and `windY` specify acceleration independently of gravity and vortices. `surfaceResponses` accepts pairs such as `stone:bounce/metal:stick/water:vanish`. Contact and expiration can each emit child particles.

Use `densityCurve` on an area or sector cue to set relative density from the center at 0 to the edge at 1. Use `particleHeading = mask-normal` to emit along the local gradient of an image mask. Rotate and scale the mask through the cue's placement settings. [Particle Emitter Study](../examples/particle_emitter_study.gspec)

Set `lightStrength` and `shadowStrength` on an environment to adjust light intensity and how much occluders darken the light. Both are percentages. [Aurora Switchyard](../examples/aurora_switchyard.gspec)

Use `particleScaleCurve`, `particleOpacityCurve`, `particleColorCurve`, and `particleSpinCurve` for independent size, alpha, color progress, and spin rate over each particle's life. `lodCoverage` is the percentage of the viewport an effect of diameter twice its authored size should occupy for full density. Smaller projections reduce the admitted count in addition to the timeline's distance-based falloff.

## Shared settings

Declare `input`, `derive`, or `require` at pack level to use a setting in multiple assets. A declaration inside an asset can supply its own defaults. Inputs supplied to a sequence change every applicable asset. A pack `preset` can set shared `inputs` and apply an `override "asset"` with a different input or a variant on just that asset. An explicit per-asset override takes final precedence.

`resolvePackAsset` returns the selected asset, variant, and resolved input settings. The sequence plan also includes `parameterBindings` with an asset and step on each resolved parameter occurrence.

Use a `palette` block in a pack or a standalone `.gspec` to share an ordered color table. `colors` accepts `name:#RRGGBB` pairs separated by `/`. Set `base` to seed a slot named `base`. A named `shade` mixes `from` into `to` by `amount`. A named `ramp` defines `from`, `to`, and `steps`, with optional comma-separated percentage `positions` from zero to 100 percent. Choose a hex color or an earlier slot for either endpoint. Import a palette as an asset and reference `$alias.slot` in images or timed cues. Presets preserve the declared slot order and report missing slots before export.

Layers can remap exact source texture colors with `mapFrom` and `mapTo` palette names that share the same slot names. Alpha stays independent. Export a palette as a one-row swatch PNG with an ordered table in the `.image.json` sidecar. Open **Preset Image Comparison** on a static asset to inspect sizes and the available color themes side by side. The parameter inspector shows shared and asset-specific overrides.

Use separate `key` blocks with `property=color`, `property=opacity`, and `property=bloom` to animate color, alpha, and glow independently. [Palette Foundry](../examples/palette_foundry.gspec) combines a shared palette, exact texture recoloring, keyframes, and a sound preset.

## Sound selection and mixing

Use a named `pool` with `take` blocks to select among sound assets. Each take can specify a `weight`, a matching `material`, and a minimum collision speed in `minImpact`. `recent` skips the specified number of recently chosen takes when alternatives are available. Pass the same `soundHistory` map to successive plans to keep that memory during play.

A play can set `gain` and `tune` for that instance. The sequence's `voiceLimit` and named pack `bus` blocks control arbitration across voices from different assets. `mixPackSequence` in [pack-audio.mjs](../runtime/pack-audio.mjs) renders the shared mix and optional stems through the same mixer as standalone effects.

## Editor

Open a pack through the project browser or the Thunder Kit example. Filter the asset list, switch between a single effect, sound, or sequence, and apply a pack preset. The preview shows actual play starts, markers, and resolved parameter bindings. Use the event panel to preview live signals. The rename action updates play, sound-pool, and preset references in one editable change.

## Export and games

Use **Export selection** for one asset or sequence, or **Export pack** for the cue-based assets and sequences together. A full bundle contains `assets/`, `sequences/`, and a `.pack.json` inventory. Identical source textures and WAVs share one entry under `media/`. Rendered frames and mixes remain separate outputs. Run `gspec verify archive.zip` to check the inventory, files, and timing metadata.

A batch job selects `asset: "thunder"`, `sequence: "storm"`, or `bundle: true`. It also accepts `signals`, `scene`, shared `inputs`, a pack `preset`, `wavFormat`, `stems`, and `incremental`. Set `"texture":{"asset":"caustics","width":96,"height":64,"seed":42}` to override an existing texture's dimensions or noise seed for this job. Texture overrides use fingerprinted output names so variants can coexist.

Pass the exported `.pack.json` to the Godot or Unity live adapter with `{"asset":"thunder"}` or `{"sequence":"storm","signals":[...]}` as its options. Returned events carry the asset and step names and markers use `step.marker` names. Pass the returned `soundHistory` back on later calls to preserve take selection history across plays. Native hosts use the same JSON planner as the web adapters.
