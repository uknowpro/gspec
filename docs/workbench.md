# Author and verify a game asset

## Edit and rehearse

1. Open a project, search for its `.gspec` file and open the code panel. Use the outline to fold blocks, jump to declarations, list references and rename symbols. Component marker renames also update saved project files that directly reference the component. Review both versions when the project reports an external change.
2. Use the code tools menu to format the whole file or a selection. Enable format on save for a consistent block layout. In the source editor, use `Ctrl`/`Cmd` + `Shift` + `L` to select the current block, `Ctrl`/`Cmd` + `Shift` + `D` to duplicate it, and `Alt` + `↑` or `↓` to move it among siblings.
3. In the layer inspector, choose a parameter binding, restore its field default, or freeze a binding at its current preview value. For placement, choose a joint or set preview clicks to move or aim the current cue. Undo restores the previous source in that tab.
4. Drag a timeline bar to move an authored cue. Drag the right edge of a visual bar to adjust its lifetime. Enable frame, marker or waveform peak snapping, or use the numeric time controls. To retime linked layers together, enable the shared marker option. For a curve edit, select keys and apply a time shift, value delta or easing.
5. Save a replay with the current inputs, scene event, selected preset, equipment and playhead. Compare two styles by timeline time, progress or a shared marker. Use frame review to check alternate aspect ratios and reduced flashing. The output comparison samples the nearest export frame and measures pixel changes and WAV onset offsets.

## Build and import

```sh
gspec lint --project path/to/game effects/cast.gspec
gspec fmt --project path/to/game --write effects/cast.gspec
gspec inspect --project path/to/game effects/cast.gspec
gspec export --dry-run path/to/game/jobs.json
gspec export path/to/game/jobs.json
gspec verify path/to/game/gspec-output/cast.zip
```

The source commands and batch renderer use Chromium, Chrome or Edge. Use `--browser` to select an executable. `fmt` prints formatted source. `fmt --write` updates the file, and `fmt --check` exits with an error if the file needs formatting. `lint --json` reports validation status and diagnostic ranges on standard output. Its exit status indicates validation failure. `inspect` prints JSON with authored inputs, cues or pack items and their known dependencies. The dry run resolves profile options and checks job file paths before rendering.

Use the breath example to adjust cone spread and tip width separately. The fire arrow exposes travel speed, maximum range, arc height, and spiral radius. The weather example uses separate controls for gust speed, snow veil opacity, and accumulation. [Breath](../examples/refracted_breath.gspec) · [Fire arrow](../examples/guided_fire_arrow.gspec) · [Weather](../examples/stormglass_weather.gspec)

For imported tiles, `flipX` mirrors the source horizontally before `rotate` applies a clockwise quarter-turn. The preview and export apply the same transformation to the tile image, connection mask, and collision polygon.

Import the unpacked PNG and WAV directly or load the frame manifest with the Unity, Godot, GameMaker or web adapter to preserve frame timing, trim offsets and markers. Coordinates are pixels with Y increasing downward and timestamps in milliseconds. The engine adapters apply their native origin, axis and angle conventions. [Engine import and playback](export.md#engine-import)

For web playback, use `createGSpecAnimationCache()` from `runtime/web-pack-player.mjs` to share decoded pages between players. Keep the lease returned by `prefetch()` until the corresponding animation is acquired. Call `release()` on each lease when its last player stops using it.

## Examples

| Capability | Sample | Controls to try |
| --- | --- | --- |
| Breath | `flame_breath_spell` | Quick, sweeping and procedural presets. Key `breathDensity` independently of plume width, length and direction. |
| Blizzard | `blizzard_front_kit` | Whiteout preset with a moving frost front, snow veil and ground rime. |
| Projectiles | `guided_fireball`, `guided_fire_arrow`, `ballistics_range_pack` | Split, ricochet, volley, piercing, and material-triggered feedback. |
| Sprite and terrain | `bastion_tiles`, `torchtrap_room` | Preview collision and lighting and paint a tile region by picking opposite corners. Import an irregular PNG sheet with automatic slicing and a transparent gutter. |
| Actors | `expedition_wardrobe`, `signal_relay` | Inherited outfits, slot blockers, shared atlases and a marker that drives motion and audio together. |
| Game UI | `relay_console` | Localized labels, 9-slice scaling, and pointer, keyboard or gamepad rehearsal. |
| Sound | `surface_audio_lab`, `reservoir_loop`, `relay_score` | Surface takes, loop diagnostics, audio buses, and beat and bar cues. |

For a moving particle emitter, use a steady cue attached to a motion joint, set `every` for the sampling interval and set `minTravel` for the minimum distance between emissions. Add `areaStencil` to restrict where particles spawn. Use `follow = false` to leave emitted particles at their sampled world positions.
