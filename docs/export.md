# Exporting game assets

**Export Assets** builds a ZIP with transparent PNG, a frame manifest, and WAV when the effect has audio. The project edition saves it in the configured output directory. The browser edition also supports downloading it directly without an open project.

| Output | Contents |
| --- | --- |
| Sheet | Equal-size frames packed left to right, row by row into one or more PNG pages. |
| Strip | Horizontal PNG strips named `effect_stripN.png`, where `N` is the number of frames. |
| Frames | One transparent PNG per sampled frame. |
| `*.frames.json` | Frame page, rectangle, timestamp, display duration, shared pixel pivot, and scheduled sprite and timeline markers. |
| `*.wav` | 16-bit PCM at 44.1 kHz. The mix is stereo when an audible layer has nonzero pan. |
| `*.vfx.json` | Version 2 cue definitions, keys, impacts, variants, optional motion layers and poses, and the preview selection used for the baked assets. |
| `audio/stems/*.wav` | Optional per-layer contributions at the same offset, pan, and output scale as the main mix. |
| `media/` | Sprite PNG pages and source WAV files. Runtime maps resolve project references to ZIP paths. |

Each sheet is limited to 4096 pixels per side. For a single-sheet import, choose a smaller cell or lower FPS when multiple pages are generated. Camera shake and preview scenery stay out of the materialized images.

The file stem includes any selected variant, material, and event. The manifest records that selection and a pixel pivot at the preview origin. Cue audio solo affects preview playback. WAV exports contain the full mix for the selected variant.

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

## Engine import

- **Unity** — Import a sheet as a multiple sprite texture at its original pixel dimensions. Disable non-power-of-two resizing, slice it with the selected cell width and height, and build a sprite animation at the exported FPS. Import WAV as an audio clip.
- **Godot** — Add frames from the sheet to a SpriteFrames resource. Use the manifest for the grid and timing, and play the WAV with an audio player.
- **GameMaker** — Use the horizontal strip output, import the `_stripN.png` file as a sprite, and set its playback speed. Import WAV as a sound resource.
