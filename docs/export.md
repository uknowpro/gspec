# Exporting game assets

**Export Assets** builds a ZIP with transparent PNG, a frame manifest, and WAV when the effect has audio. The project edition saves it in the configured output directory. The browser edition also supports downloading it directly without an open project.

| Output | Contents |
| --- | --- |
| Sheet | Equal-size frames packed left to right, row by row into one or more PNG pages. |
| Strip | Horizontal PNG strips named `effect_stripN.png`, where `N` is the number of frames. |
| Frames | One transparent PNG per sampled frame. |
| `*.frames.json` | Frame page, rectangle, timestamp, display duration, shared pixel pivot, scheduled markers, and active motion pivots and attachments for each frame. |
| `*.wav` | 16-bit PCM at 44.1 kHz. The mix is stereo when an audible layer has nonzero pan. |
| `*.vfx.json` | Cue definitions, timing, variants, and the baked selection. Version 3 stores typed controls, formulas, or parameter-bound motion and markers. Existing projects keep version 2 output. |
| `audio/stems/*.wav` | Optional per-layer contributions at the same offset, pan, and output scale as the main mix. |
| `audio/groups/*.wav` | Optional audio bus contributions with the same mix gain, panning, and ducking as the full WAV. |
| `media/` | Sprite PNG pages and source WAV files. Runtime maps resolve project references to ZIP paths. |

Each sheet is limited to 4096 pixels per side. For a single-sheet import, choose a smaller cell or lower FPS when multiple pages are generated. Camera shake and preview scenery stay out of the materialized images.

The file stem includes any selected variant, preset, material, and event. The manifest records that selection and a pixel pivot at the preview origin. Each frame can include `motionPivots` keyed by motion name and `attachments` keyed by joint name. Positions use cell-local pixels from the top-left corner and follow the exported pose, including during a hit stop. Cue audio solo affects preview playback. WAV exports contain the full mix for the selected variant.

## Batch export

Run `GSpec --batch-export jobs.json` with the desktop executable. On macOS, use the executable inside `GSpec.app/Contents/MacOS`. The project path is relative to the jobs file. Each entry uses the same renderer as the editor and writes a ZIP to the project output folder.

```json
{
  "project": "./my-game",
  "jobs": [
    {"file": "effects/signal_relay.gspec", "width": 360, "height": 200, "fps": 30},
    {"file": "effects/signal_relay.gspec", "variant": "backup", "mode": "sheet", "stems": true, "groupStems": true}
  ]
}
```

Jobs can also specify `material` and `trigger`. Existing ZIPs are preserved. The command reports each output or error as JSON and exits with status 1 if any job failed.

Set `"preset": "reinforced"` on a job for a spec that defines the named preset. An explicit job `variant` overrides the preset's variant while keeping its input settings.

## Runtime events

Use [runtime.mjs](../runtime/runtime.mjs) with the other modules in [runtime/](../runtime/) in a JavaScript game. The Go host serves the module at `/runtime/runtime.mjs` and preserves the original `/runtime.mjs` URL. The planner also reads version 1 runtime files. It returns scheduled events in milliseconds and logical scene pixels. The default call reproduces the selection baked into the archive. A game can provide a fresh scene and choose a different variant. Read `spriteClips` for frame data and `spriteFiles` and `audioFiles` for bundled media paths.

```js
import { planRuntime } from './runtime/runtime.mjs';

const plan = planRuntime(payload, {
  variant: 'steel',
  scene: {
    width: 640, height: 360,
    event: 'hit', material: 'metal', direction: 15, strength: 42,
    origin: { x: 60, y: 105 }, impact: { x: 250, y: 150 },
    target: { id: 'actor-1', x: 250, y: 150 },
    entities: [{ id: 'actor-1', x: 250, y: 150, active: true }],
  },
});
```

Scene angles are clockwise in screen coordinates. Pass optional `terrain` points for terrain cues. A cue with `target=attached` exposes its target ID and initial anchor. The Canvas renderer accepts updated positions in its `anchors` option. For other engines, use PNG and WAV directly or map the scheduled events to the engine's own effects and audio APIs.

For a procedural flight, pass `event.flightContacts` with up to 64 distinct timestamps in timeline milliseconds. Each entry has `at`, a `point`, and `kind=impact|bounce|pierce`. A bounce requires a nonzero `normal`. The first actual impact ends the flight, moves the landing marker and impact cues, and cuts layers marked `flightOnly`. Use `target=flight-contacts` to show intermediate contacts and `flightContact=bounce` or `flightContact=pierce` to select among them.

```js
const plan = planRuntime(payload, { event: { origin: { x: 60, y: 120 }, target: { x: 250, y: 100 },
  flightContacts: [{ at: 620, kind: 'impact', point: { x: 145, y: 110 }, normal: { x: -1, y: 0 } }],
} });
```

Call `planRuntime(payload, { preset: 'reinforced', event })` to select a reusable setup. An explicit `variant` or named `inputs` override the corresponding preset setting. Other values can still come from the scene or game event.

For a motion graph, pass `event.motionSignals` as a list of `{ at, event, speed? }` records to `planRuntime`. State-relative cues, impacts, and zones follow the supplied entries. Each event from a state-relative cue carries `stateStart`. A cue with `stopWithState=true` also carries the wall-clock cutoff `stateEnd`. Baked PNG and WAV assets use the signals from the exported selection.

Pass `event.rootMotion` as `inPlace` when the host supplies movement separately. Poses then use zero translation relative to their motion origin. Rotation, scale, cel selection, joint transforms, and timing still apply. Exports made with this event option include `in-place` in their filename and replay the same mode from the saved scene.

Pass `event.listener: { x, y }` to set the listening position for cues with `audioDistance`. The scene camera supplies the fallback position, followed by the scene origin. Runtime planning uses the distance from each cue's emission point. The export WAV uses the saved listener, and the runtime ZIP includes any referenced near and distant takes for replanning.

For terrain propagation, pass `terrainGraph` with tile IDs, positions, and optional `col`, `row`, `level`, `material`, and `blocked` values. `terrainLevel` selects the starting level and defaults to zero. Grid neighbors share a level. Use `links` on a tile to add directed neighbors, such as a stairway. A link that crosses levels requires `throughLevels=true` on the cue. A tile can still override its grid neighbors with `neighbors`. `throughWalls` controls blocked tiles, and `tileMaterial` selects where the wave emits.

Set `event.occluders` to rectangles with `x`, `y`, `width`, `height`, and optional `layer` and `parallax`. Coordinates use the top-left corner. The default depth is layer 1 at 100% parallax. The renderer clips lower layers and bakes the same mask into transparent PNG frames. The scene or engine draws the foreground artwork.

Set `event.worldBounds` to a rectangle with `x`, `y`, `width`, and `height` for `target=world-field`. It defaults to the logical canvas. Planned field positions stay in world coordinates. Pass `projectView: true` with `view: { x, y, scale }` to `drawCueEffects` to draw a moving viewport. Baked PNGs show the fixed export viewport, and runtime JSON retains the bounds for drawing other parts of the field.

## Engine import

- **Unity** — Copy [GSpecFramesImporter.cs](../integrations/unity/GSpecFramesImporter.cs) into `Assets/Editor` and the unpacked export into `Assets`. Select the `.frames.json` file and choose **Assets → GSpec → Import Frame Manifest**. The generated animation uses the imported atlas sprites and pivot on a `SpriteRenderer`. The clip uses Unity's export-FPS grid, so read `durationMs` from the manifest when a shortened final frame needs subframe precision. Import the WAV as a separate audio clip. [Unity Sprite API](https://docs.unity3d.com/ScriptReference/Sprite.Create.html)
- **Godot** — Copy [gspec_frames.gd](../integrations/godot/gspec_frames.gd) into the project and call `GSpecFrames.load_frames("res://effects/effect.frames.json", animated_sprite)`. It loads atlas regions with their individual durations and sets the sprite offset from the pivot. Read `animated_sprite.get_meta("gspec_markers")` for scheduled markers. Include `*.frames.json` in the export preset's non-resource filter and include the imported atlas textures. Play the WAV with a separate audio player. [Godot export options](https://docs.godotengine.org/en/stable/tutorials/export/exporting_projects.html#resource-options)
- **GameMaker** — Use the horizontal strip output, import the `_stripN.png` file as a sprite, and set its playback speed. Import WAV as a sound resource.
