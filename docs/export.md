# Exporting game assets

**Export Assets** builds a ZIP with transparent PNG, a frame manifest, and WAV when the effect has audio. The project edition saves it in the configured output directory. The browser edition also supports downloading it directly without an open project.

| Output | Contents |
| --- | --- |
| Sheet | Equal-size frames packed left to right, row by row into one or more PNG pages. |
| Strip | Horizontal PNG strips named `effect_stripN.png`, where `N` is the number of frames. |
| Frames | One transparent PNG per sampled frame. |
| `*.frames.json` | Frame page, rectangle, timestamp, display duration, and shared pixel pivot. |
| `*.wav` | Mono 16-bit PCM at 44.1 kHz. |
| `*.vfx.json` | Shared cue definitions and timeline metadata for cue-based effects. Game code supplies world inputs and playback. |

Each sheet is limited to 4096 pixels per side. For a single-sheet import, choose a smaller cell or lower FPS when multiple pages are generated. Camera shake and preview scenery stay out of the materialized images.

## Engine import

- **Unity** — Import a sheet as a multiple sprite texture, slice it with the selected cell width and height, and build a sprite animation at the exported FPS. Import WAV as an audio clip.
- **Godot** — Add frames from the sheet to a SpriteFrames resource. Use the manifest for the grid and timing, and play the WAV with an audio player.
- **GameMaker** — Use the horizontal strip output, import the `_stripN.png` file as a sprite, and set its playback speed. Import WAV as a sound resource.
