# Exporting game assets

**Export Assets** builds a ZIP with visual assets, sound, or both. The project edition saves it in the configured output directory. The browser edition also supports downloading it directly without an open project.

Open the project's recent exports to see the last 30 write results. The project stores their timestamps, filenames, and outcomes in `.gspec-export-log.jsonl` inside its output directory and reads the log when reopened.

| Output | Contents |
| --- | --- |
| Sheet | Equal-size frames packed left to right, row by row into one or more PNG pages. |
| Strip | Horizontal PNG strips named `effect_stripN.png`, where `N` is the number of frames. |
| Frames | One transparent PNG per sampled frame. |
| Atlas | Cropped rectangles packed by size with optional edge padding. Frame order stays chronological in the manifest. |
| `*.frames.json` | Frame page, rectangle, timestamp, duration, pixel pivot, scheduled markers, and active motion and attachment points. Version 2 adds the trim offsets within the original cell. |
| `*.wav` | PCM16, PCM24, or Float32 at 44.1 kHz. Pan and preserved stereo source samples both produce a stereo mix. |
| `*.vfx.json` | Cue definitions, timing, variants, and the baked selection. Version 3 stores typed controls, formulas, or parameter-bound motion and markers. Existing projects keep version 2 output. |
| `audio/stems/*.wav` | Optional per-layer contributions at the same offset, pan, and output scale as the main mix. |
| `audio/groups/*.wav` | Optional audio bus contributions with the same mix gain, panning, and ducking as the full WAV. |
| `media/` | Sprite PNG pages and source WAV files. Runtime maps resolve project references to ZIP paths. |

Each sheet is limited to 4096 pixels per side. For a single-sheet import, choose a smaller cell or lower FPS when multiple pages are generated. Choose a named scene under **Cast in PNG** to bake the authored cast and effects onto the same transparent frames. The editor and web player use the same frame times and markers. By default, the images contain the effects and their authored motion layers. Preview backgrounds are excluded. Camera motion is optional.

Atlas padding copies edge pixels into a gutter outside each frame rectangle. For manual or variable timing, list frame starts in milliseconds beginning at zero. Set an alpha threshold to discard faint pixels, or supply a matte color to composite each frame against a flat background.

The file stem includes any selected variant, preset, material, and event. Set a pixel pivot in the export panel or leave the preview origin as its default. Trim transparent margins for compact atlases with `offsetX` and `offsetY` per frame. `motionPivots`, `attachments`, and the equivalent `points` array stay in original cell coordinates. WAV exports contain the full mix for the selected variant.

## Batch export

Run `gspec export jobs.json` with the portable executable and an installed Chromium, Chrome, or Edge. Set `--browser` before `jobs.json` to choose its executable. The desktop equivalent is `GSpec --batch-export jobs.json`. Each entry uses the editor renderer and writes a ZIP to the project output folder. The project path is relative to the jobs file.

```json
{
  "project": "./my-game",
  "jobs": [
    {"file": "effects/signal_relay.gspec", "fps": 30, "trim": true,
     "resolutions": [{"width": 360, "height": 200}, {"width": 720, "height": 400}], "incremental": true},
    {"file": "effects/guided_fireball.gspec", "channels": "audio", "inputs": {"silent": false}, "stems": true}
  ]
}
```

Jobs can also specify `material`, `trigger`, `event`, `variant`, `preset`, and `pivot` with `x` and `y` in output pixels. `channels` accepts `both`, `visual`, or `audio`. Incremental jobs reuse a verified output for the same renderer, source, settings, and media. Changed dependencies produce a new archive with a content hash in its filename. The command reports each output or error as JSON and exits with status 1 if any job failed.

Use `"sceneCast": "woodland"` on a visual job to include that named scene's cast in a playback archive. The `.frames.json` selection records the scene name. Changes to cast sprites invalidate that export's cache.

`mode: "atlas"` accepts `padding` from 0 to 16. All modes accept `frameTimesMs`, `alphaThreshold` from 0 to 254, an optional hex `matte`, and `wavFormat` set to `pcm16`, `pcm24`, or `float32`. Use `explainCache: true` to include a cache reason on each result. `gspec export --watch jobs.json` rebuilds on source, media, or job changes. With `incremental: true`, it reuses verified archives for unaffected jobs.

Set `"outfits": true` on an actor job to bake all named outfits into a shared atlas with identical pixels stored once. The `.outfits.json` file lists each outfit's frame order, exposure and markers, and the atlas manifest contains its frame pivots and trim offsets. The actor inspector can also download the atlas or create jobs for separate PNG, WAV, and runtime exports. Place a downloaded jobs file next to the project root's GSpec files.

Run `gspec verify rendered.zip` to validate entry checksums, image dimensions, frame rectangles and timing, and required audio. `gspec-contents.json` lists each file's byte count and SHA-256 along with the GSpec version and renderer. `gspec-provenance.json` records the source, dependencies and optional pack attribution. The verification report includes the number of files and frames and the build fingerprint when available.

Enable `measure: true` to record rendered alpha coverage in the frame manifest and detected audio onsets in the runtime payload. Coverage uses the original logical cell after the alpha threshold and before matte compositing.

Set `"preset": "reinforced"` on a job for a spec that defines the named preset. An explicit job `variant` overrides the preset's variant while keeping its input settings.

### Level batches

Add `levels` to a job to export one source at several game-side levels in one run. Each number sets the input named by `levelInput` (default `level`) on top of the job's `inputs`. A level written as an object can name a `preset`, `variant`, `material`, `trigger`, or `event`, or set more `inputs`. A level that names a preset takes its inputs from that preset. A job can list up to 16 levels. It cannot be combined with `resolutions`.

```json
{"file": "examples/leveled_fireball.gspec", "mode": "atlas", "trim": true, "outputDir": "web",
 "levels": [1, 2, 3, {"level": 4, "inputs": {"tint": "#FF4A2E"}}, {"level": 5, "preset": "level_5"}]}
```

Each level is written to `<outputDir>/level-<n>/` (`outputDir` defaults to `levels`). After every level succeeds, the job writes `<outputDir>/<effect>.levels.json`. The job's result names that manifest, and its `out` lists each level's archive. The manifest's archive paths are relative to the manifest:

```json
{"version": 1, "kind": "gspec-levels", "effect": "leveled_fireball", "source": "examples/leveled_fireball.gspec",
 "input": "level", "levels": [{"level": 1, "archive": "level-1/leveled_fireball.zip"}]}
```

Incremental jobs keep their fingerprinted archive names, and the manifest records those names. [Leveled Fireball](../examples/leveled_fireball.gspec) grows its glow, ring, and spark count from level 1 to 5. Add `"web": "<folder>"` to the job, or run `gspec web`, to turn the manifest into a web catalog, and pass `level` to `play()`.

Every report line has `output`, relative to the project, and `path`, the same file as an absolute path. Entries in `out` have both as well.

## Unity source inspection

Run `gspec unity inspect <project>` or append an `Assets/path` to report one entry. The inspector reads the Unity project's `Assets` tree, reports GUID paths and conversion limits, and can save a GSpec sprite from PNG rectangles, pivots, and a single sprite animation curve. Supported AnimationEvent names and times become sprite markers. Constant lifetime, speed, size, and gravity from the first prefab emitter produce an editable GSpec draft at 100 pixels per Unity unit. Author Unity callback arguments, Animator graphs, transform tracks, shader behavior, and additional particle modules in the engine.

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

For live event planning, copy [engine-plan.mjs](../runtime/engine-plan.mjs) with the runtime modules and expose `window.GSpecRuntime = { planEngineJSON }` before launching the game in a browser. Pass the exported VFX JSON and live event options to [GSpecLivePlan for Godot](../integrations/godot/gspec_live_plan.gd) or [GSpecLivePlan for Unity](../integrations/unity/GSpecLivePlan.cs). Place [the Unity plug-in](../integrations/unity/GSpecLivePlan.jslib) under `Assets/Plugins/WebGL`. For native builds, supply a host callable or delegate that executes the same planner and returns its JSON. The adapters expose the schedule so games can map events to emitters and audio sources. [Godot JavaScriptBridge](https://docs.godotengine.org/en/stable/classes/class_javascriptbridge.html) · [Unity browser scripting](https://docs.unity3d.com/2023.2/Documentation/Manual/webgl-interactingwithbrowserscripting.html)

For a procedural flight, pass up to 64 `event.flightContacts` with distinct timestamps per track in timeline milliseconds. Each entry has `at`, a `point`, and `kind=impact|bounce|pierce`. A bounce requires a nonzero `normal`. The first primary impact ends the flight, moves the landing marker and impact cues, and cuts layers marked `flightOnly`. A contact with a `branch` motion name changes that branch's landing independently. Use `target=flight-contacts` to show intermediate contacts and `flightContact=bounce` or `flightContact=pierce` to select among them.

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

Use `profile: 'balanced'` or `'economy'` with `drawCueEffects` to cap blur and render fewer layers and particles. The editor can sample all three profiles and report p95 draw time, peak layer count, and decoded media size. The selected preview profile stays local to rendering. ZIP exports use the authored settings.

### Attack rehearsals

Pass an `event.attack` object to plan contact feedback from a game-supplied result. Supply `start`, `release`, `recovery`, and `end` in milliseconds. Each `contacts` entry provides its time, point, and outcome of `miss`, `hit`, `block`, `parry`, or `immune`. A contact can also provide a target ID, surface normal, impact speed or area, and a before/after displacement for inspection.

```json
{
  "direction": 0,
  "attack": {
    "start": 100, "release": 350, "recovery": 800, "end": 1120,
    "fullCharge": 525, "minTargetInterval": 100, "impactWindow": 240, "maxConcurrent": 2,
    "contacts": [{"at": 485, "outcome": "hit", "target": "receiver", "point": {"x": 210, "y": 105}}]
  }
}
```

Use `attackPhase = prepare|release|contact|recovery|cancel` in a cue's timing block or on an impact. Use `attackOutcome` on contact reactions to select one result. The phase limits keep ongoing cues inside their intended windows. `stop` and `stopReason` end the attack early. The defeat reason retires the attack without emitting a cancellation reaction. The planner calculates charge `strength` from the time held and uses the game event's contact point and normal.

Open the [Combat Exchange example](../examples/combat_exchange.gspec) and edit **Attack phases** to move the timeline markers and their linked actions. The gameplay host supplies the actual hit outcome, damage, and movement.

### Moving anchors and beam duels

`event.anchorTracks` maps each named anchor to ordered points with `at`, `x`, and `y`. A cue with `anchorTo` follows the midpoint of its two anchors. `anchorSpan` sets the reference distance for effect scale. Beam endpoints use the same tracked coordinates. A rectangle in `event.beamObstacles` can supply a `track` for its upper-left point. `beamResponse` delays the beam's trace against that tracked geometry in milliseconds. Pass ordered `beamHits` with a unique `name`, `at`, `kind`, and `point` for reactions from the game. A cue with `onBeamContact` selects `pass`, `reflect`, or `stop`.

Use the [Energy Arena](../examples/energy_arena.gspec) connection JSON as a host example. A `beamDuel` includes `left` and `right` emitter points, `start`, `stop`, `fade`, and power `samples`. A sample supplies `at`, `leftPower`, and `rightPower`. An explicit sample `point` overrides the position inferred from relative power. Set `duringDuel=true` on related cues. Two beams ending at `duel-contact` share the same position. Pass `sampleAtMs` to the live engine planner for sampled beam paths, width profiles, and opacity. Engine audio events also carry their fade boundaries.

### Animated area effects

Use `event.domains` for moving regions, keyed by name. Each entry has a space and ordered `frames` with `at` and `shapes`. Supply normalized viewport coordinates for the `screen` space, logical pixels for `world`, or local pixels relative to `anchor` in `actor` space. Use stable shape IDs and polygon vertex counts for transitions. A shape added or removed under a unique ID grows from or collapses into its center.

Reference a domain in a cue's `timing` block. `visual=boundary` draws an edge in the selected order and `clipArea=true` uses the same geometry for pixels. Attach residual particles with `domainFollow` or let them stay in world coordinates. Assign priorities and a `replace` or `add` blend where the areas overlap. `domainRoutes` activate linked rooms with a configurable time per link.

Supply sampled projectile or listener paths in `domainPaths`. Enter and exit reactions use the estimated boundary contact, and listener cues can fade in the tint and audio. Start from the [Violet Enclosure](../examples/violet_enclosure.gspec) connection JSON for all three spaces.

## Engine import

- **Unity** — Place [GSpecFramesImporter.cs](../integrations/unity/GSpecFramesImporter.cs) and [GSpecPlaybackImporter.cs](../integrations/unity/GSpecPlaybackImporter.cs) in `Assets/Editor`. Place `GSpecPlayback.cs`, `GSpecImportProfile.cs`, `GSpecMarkerRelay.cs` and the unpacked export in `Assets`. Enable the built-in Audio, Animation, JSON Serialization and Particle System modules. Select the `.frames.json` file and choose **Assets → GSpec → Import Playback Prefab**. Add the prefab to a scene, call `Play()`, subscribe to `MarkerReached`, and read motion and joint positions through `TryGetPoint`. Projects that animate a UI Image also use the Unity UI package. [Unity adapter files](../integrations/unity) · [Unity Sprite API](https://docs.unity3d.com/ScriptReference/Sprite.Create.html)
- **Godot** — Copy [gspec_frames.gd](../integrations/godot/gspec_frames.gd) and [gspec_playback.gd](../integrations/godot/gspec_playback.gd) into the project. Set the `sprite` on `GSpecPlayback`, call `load_effect("res://effects/effect.frames.json")`, and call `play()`. The player loads the WAV named by the manifest and emits `marker_reached`. Use `frame_point` for current motion or joint positions. Include the JSON in the export preset's non-resource filter and include imported audio and textures. [Godot export options](https://docs.godotengine.org/en/stable/tutorials/export/exporting_projects.html#resource-options)
- **GameMaker** — Run `gspec builds gamemaker --output gamemaker.zip effect.zip` for ordered PNG frames, the origin, relative durations, markers, WAV, and `gspec_import.gml`. Extract the bundle and follow its `GSpec-GameMaker.md` to load the clip. For a simple fixed-rate animation, import the `_stripN.png` output as a sprite and set its playback speed.
- **Web** — Build a catalog with `node integrations/web/build-catalog.mjs` and play it with `integrations/web/gspec-web.mjs`. See [Web games](#web-games).

## Web games

[integrations/web](../integrations/web/README.md) plays exported effects in a browser game. It uses plain ES modules and needs no bundler.

1. Export visual jobs, for example with `"mode": "atlas", "trim": true`. Add `levels` for effects that grow with a game level ([Level batches](#level-batches)). Add `"web": "public/fx"` (relative to the jobs file) so `gspec export jobs.json` also builds the game's web folder; `"webRuntime": false` leaves out the runtime modules.
2. Or build the folder from existing archives: `gspec web --output public/fx --runtime <archive.zip|effect.levels.json>...` (or `node integrations/web/build-catalog.mjs` with the same arguments). The command extracts each frame manifest with its pages and sound, and merges the effects into `public/fx/catalog.json`. Levels of one effect share a sound file when it did not change. `--runtime` copies `gspec-web.mjs`, `audio-mixer.mjs`, and `web-pack-player.mjs` next to it so the game pins that GSpec version, and `catalog.json` and each runtime file record the GSpec version and commit.
3. In the game, call `createGSpecWeb({ audio: createGSpecAudioMixer() })`, then `loadCatalog('fx/catalog.json')` and `preload()`. Call `play(name, { x, y, level, flipX, rotation, scale, alpha, tint, priority, onMarker })` when the game decides an effect happens. Pass `startAt` (client clock time of the event) or `offsetMs` to start an effect part-way, for server events and interpolation delays. Call `update(dtMs)` and `draw(context)` once per frame.

The module reuses instance records and players, caps live instances with `maxInstances` and a `policy` of `oldest`, `lowest-priority`, or `drop-new`, and limits starts per update. It decodes each page once per URL, so effects that share an atlas share one image. A frame manifest may name a single page with `"atlas"` and omit `file` on its frames. The audio mixer limits Web Audio voices globally and per sound, and ignores a sound retriggered within a minimum interval. Markers are reported through `onMarker`, and the game applies its own rules.

Effects played while the page is hidden follow the `hidden` option: `skip-late` (default) starts them on the clock so ended ones are skipped when the tab returns, `drop` ignores them, and `keep` starts them when updates resume. The audio mixer resumes Web Audio on the first user gesture unless `autoUnlock: false` is passed.

`runtime/web-pack-player.mjs` keeps its existing exports. It adds `createGSpecImageCache()` and `isLoopingGSpecAnimation()`, accepts `images` and `sharedAudio` options in `loadGSpecAnimation()`, accepts single-atlas manifests, and `player.start({ at })` starts part-way.

### Measured capacity

`node integrations/web/benchmark.mjs` keeps a fixed number of instances alive. Finished instances are replaced every frame, and 5 to 50 percent of them are drawn with flip, rotation, scale, alpha, or tint. The benchmark reports update and draw time per frame. With `--catalog`, it also draws real frames on a 1280×720 canvas in headless Chromium and records the interval between `requestAnimationFrame` callbacks. Sound is not included.

Measured on 2026-12-09 on an Intel Core i9-12900K with Intel UHD Graphics 770 (ANGLE Direct3D 11), Windows 10, Node 20.19.0, and headless Edge 158. The catalog was `leveled_fireball` at levels 1–5, exported as 256×256 atlas frames at 30 fps with trim. Each instance uses a randomly chosen level. Times are in milliseconds per frame.

| Instances | Node CPU mean / p95 (no-op canvas) | Browser CPU mean / p95 | Browser frame interval mean / p95 |
| ---: | ---: | ---: | ---: |
| 64 | 0.06 / 0.14 | 0.29 / 0.50 | 17.24 / 16.80 |
| 256 | 0.09 / 0.18 | 0.54 / 0.90 | 16.68 / 16.80 |
| 512 | 0.14 / 0.32 | 0.77 / 1.10 | 16.68 / 16.80 |
| 1024 | 0.28 / 0.63 | 1.53 / 2.50 | 16.68 / 16.80 |
| 2048 | 0.51 / 0.95 | 2.75 / 3.40 | 16.68 / 16.70 |
| 4096 | 1.07 / 1.55 | 18.34 / 21.60 | 20.42 / 33.40 |

On this machine, 2048 simultaneous instances held 60 fps, and 4096 did not. Larger effects, slower GPUs, mobile browsers, and game rendering of its own all lower this limit. Headless frame intervals may not include every display cost, so run the benchmark in your target browser and set `maxInstances` below the measured limit.
