# GSpec for web games

Plain ES modules for playing GSpec exports in a browser game. No bundler is needed. GSpec draws effects and plays their sounds. Your game decides when, where, and at which level they happen, and it handles damage, movement, and other rules.

| File | Purpose |
| --- | --- |
| `gspec-web.mjs` | `createGSpecWeb()`: catalog, preload, `play()`, `update()`, `draw()`, pooling, instance budget, levels, transforms, tint |
| `audio-mixer.mjs` | `createGSpecAudioMixer()`: Web Audio voice limits, global and per sound, with a minimum retrigger interval |
| `web-pack-player.mjs` | The shared frame loader and player (`runtime/web-pack-player.mjs`). In this repository it re-exports that file. |
| `build-catalog.mjs` | Node tool that extracts export ZIPs and `.levels.json` manifests into a folder with `catalog.json`. `gspec web` does the same without Node or a checkout. |
| `benchmark.mjs` | Measures how many concurrent instances fit in a frame budget |

## 1. Export and build a catalog

Export the effects as visual jobs. Atlas mode with `trim` keeps one image page per effect. Add `"levels"` to export one source at several levels (see [Level batches](../../docs/export.md#level-batches)). Add `"web"` to write the job's result straight into the game's web folder:

```json
{
  "project": "fx",
  "jobs": [
    {"file": "leveled_fireball.gspec", "mode": "atlas", "trim": true, "incremental": true, "fps": 30,
     "width": 256, "height": 256, "outputDir": "web", "levels": [1, 2, 3, 4, 5],
     "web": "public/fx"}
  ]
}
```

```sh
gspec export jobs.json
```

One command renders every level, then builds `public/fx` (relative to the jobs file) with `catalog.json`, the effect files and the three runtime modules. Set `"webRuntime": false` to leave the runtime files out. Keep `"incremental": true` so the command can run again: without it, a second export stops because its archives already exist. A job that fails to render, for example because of a source error, reports its diagnostic and leaves the web folder untouched, so no separate lint step is needed. Each JSON report line carries `path`, the absolute path of `output`, next to the project-relative `output`.

To build a catalog from archives you already have, run either command. Neither needs the editor's browser.

```sh
gspec web --output public/fx --runtime fx/gspec-output/web/leveled_fireball.levels.json fx/gspec-output/spark.zip
node integrations/web/build-catalog.mjs --output public/fx --runtime <same inputs>   # from a checkout or release archive
```

`public/fx/catalog.json` then lists every effect. Running the tool again merges new entries into the existing catalog. For a level manifest, the folder `public/fx/<effect>/` is rebuilt from scratch. Levels whose sound did not change share one file in that folder, named by a hash of its content (`fireball-3f2a…wav`), and each level's manifest refers to it as `../fireball-3f2a….wav`. You can add `priority`, `maxInstances`, `layer`, or `defaultLevel` to a catalog entry by hand.

`catalog.json` records the GSpec build in `"gspec": {"version", "commit", "modified"}`, and each copied runtime file starts with the same information in a comment, for example `// GSpec web runtime 0.5.8 (commit 63bebaa…)`. The commit is present when GSpec was built or run from a git checkout.

```json
{
  "version": 1,
  "kind": "gspec-web-catalog",
  "effects": {
    "spark": {"frames": "spark/spark.frames.json", "maxInstances": 64},
    "leveled_fireball": {"levels": {"1": "leveled_fireball/level-1/leveled_fireball.frames.json", "5": "..."}, "priority": 2}
  }
}
```

## 2. Play effects from the game loop

```html
<canvas id="game" width="960" height="540"></canvas>
<script type="module">
import { createGSpecAudioMixer, createGSpecWeb } from './fx/gspec-web.mjs';

const canvas = document.getElementById('game');
const context = canvas.getContext('2d');
const audio = createGSpecAudioMixer({ maxVoices: 24, maxPerSound: 4, minIntervalMs: 40 });
const fx = createGSpecWeb({ audio, maxInstances: 300, policy: 'lowest-priority', maxStartsPerUpdate: 64 });
await fx.loadCatalog('./fx/catalog.json');
await fx.preload();                                   // all effects, all levels, and their WAVs
// The mixer resumes Web Audio on the first pointerdown, keydown or touchend by itself.

let last = performance.now();
function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  // ... your game update; when something happens:
  // fx.play('leveled_fireball', { x: enemy.x, y: enemy.y, level: player.skillLevel, flipX: enemy.facing < 0,
  //   onMarker: (marker) => { if (marker.name === 'hit') game.applyHit(enemy); } });
  fx.update(dt);
  context.clearRect(0, 0, canvas.width, canvas.height);
  // ... draw the world
  fx.draw(context);                                   // pass { offsetX, offsetY } to follow a camera
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
```

`play(name, options)` returns a handle, or `null` when the budget drops the effect. Options:

| Option | Meaning |
| --- | --- |
| `x`, `y` | Pivot position in canvas pixels |
| `level` | Uses the highest exported level at or below this value. Below the lowest level, the lowest level plays. |
| `flipX`, `flipY`, `scale`, `scaleX`, `scaleY`, `rotation` | Draw transform around the pivot. `rotation` is in radians. |
| `alpha` | Opacity multiplier |
| `tint`, `tintAmount`, `tintMode` | `#RRGGBB` tint. `multiply` (default) keeps shading. `fill` paints the silhouette, which suits hit flashes. Tinted frames are cached in an offscreen canvas. |
| `blend` | Canvas composite operation, for example `lighter` |
| `priority`, `maxInstances`, `layer` | Override the catalog entry |
| `speed`, `lifetimeMs` | Playback rate. `lifetimeMs` stops a looping effect after that time. |
| `volume`, `pan` | Sound gain and stereo position for this instance |
| `offsetMs` | Start this far into the effect. Markers before it do not fire, and the sound starts at the same offset. |
| `startAt` | Time on the system's `clock` (default `performance.now()`) when the effect began. An event that arrived late shows only what is left of it. A time in the future waits, which lines an effect up with an interpolation delay. `fx.now()` reads the clock. |
| `earlierMarkers` | With `offsetMs` or `startAt`, still fire the markers before the start on the first update |
| `onMarker(marker, handle)`, `onEnd(reason, handle)` | Callbacks. `reason` is `finished`, `stopped`, `stolen`, or `skipped` (it would have started after its end). |

`play()` also returns `null` when `offsetMs` is already past the end of an effect that does not loop.

### Server events and timing

In a networked game, the server usually sends an event with its own time, and the client draws the world a little behind the server to interpolate. Convert the event time to the client clock and pass it as `startAt`:

```js
// serverOffsetMs: client clock minus server clock, estimated from snapshots; renderDelayMs: interpolation delay
socket.onmessage = ({ data }) => {
  const event = JSON.parse(data);
  if (event.type === 'fx') fx.play(event.name, { x: event.x, y: event.y, level: event.level,
    startAt: event.timeMs + serverOffsetMs + renderDelayMs });
};
```

The effect then starts when the interpolated world reaches the event, and an event that arrives after that point is shown part-way.

### Background tabs

Browsers stop `requestAnimationFrame` in a background tab, so `update()` is not called while events may still arrive. The `hidden` option of `createGSpecWeb` decides what `play()` does while `document.hidden` is true:

| `hidden` | Behaviour |
| --- | --- |
| `skip-late` (default) | The effect starts on the clock. When the tab returns, it shows only what is left, and effects that already ended are skipped without drawing or sound. |
| `drop` | The call is ignored and counted as `dropped`. |
| `keep` | The effect starts from the beginning when updates resume. |

While the page is hidden, at most `maxHiddenInstances` (default 32) effects are live; the budget `policy` decides which go. Markers of effects that run while the page is hidden are not reported.

Move a live effect with `handle.set({ x, y })` or by assigning `handle.x`. Handles are pooled. After an effect ends, its handle object is reused by a later `play()`, so keep `handle.id` if you hold handles across frames, and use `fx.isActive(id)` or `fx.stop(id)`.

## Many effects at once

- **Pooling.** Instance records and frame players are reused. After warm-up, `play()` allocates no new player. `fx.count` is the number of live instances, and `fx.stats()` also reports `created`, `playersCreated`, `stolen`, and `dropped`.
- **Budget.** `maxInstances` caps live instances. When it is reached, `policy` decides what happens: `oldest` stops the oldest instance, `lowest-priority` stops the lowest-priority instance and then the oldest among equals, and `drop-new` refuses the new effect. An instance with a higher priority than the new effect is never stopped. `maxStartsPerUpdate` limits starts between two `update()` calls. A per-effect `maxInstances` caps one effect.
- **Atlases.** Pages are decoded once per URL and shared by every effect that names them. A frame manifest may name one page with `"atlas": "effects.png"` and omit `file` on its frames. Manifests with per-frame `file` keep working.
- **Sound.** `createGSpecAudioMixer` limits voices globally (`maxVoices`) and per sound (`maxPerSound`), and ignores a sound retriggered within `minIntervalMs`. Priorities work as they do for effects. Use `audio.limit(url, { maxPerSound, minIntervalMs })` for a single sound. Browsers keep an `AudioContext` suspended until the user interacts with the page: the mixer resumes it on the first `pointerdown`, `keydown`, or `touchend` on `window`. Pass `autoUnlock: false` to call `audio.resume()` yourself, or `unlockTarget` (or `audio.unlockOn(element)`) to listen on another element.

## Pinning a GSpec version

The modules have no dependencies. Pin them by copying them from a fixed version:

- `gspec web --runtime`, or a job with `"web"`, copies `gspec-web.mjs`, `audio-mixer.mjs`, and `web-pack-player.mjs` from the `gspec` binary that runs it. Install the release you want to pin and commit the copied files to your game.
- `build-catalog.mjs --runtime` does the same from the checkout or release archive that runs it. Release archives include `integrations/web/` and `runtime/web-pack-player.mjs`.
- `catalog.json` (`"gspec"`) and the first line of each runtime file name the GSpec version and commit, so you can tell which build a game uses.

Re-export the effects when you upgrade. The frame manifest format is versioned, and the loader rejects versions it does not know.

## Benchmark

```sh
node integrations/web/benchmark.mjs
node --experimental-websocket integrations/web/benchmark.mjs --catalog public/fx [--browser <exe>] [--gpu]
```

The first command measures runtime bookkeeping with a no-op canvas. The second serves the catalog folder, draws real frames on a 1280×720 canvas in headless Chromium, Chrome, or Edge, and records both the update and draw time and the interval between `requestAnimationFrame` callbacks. `--counts 64,512` picks the instance counts, and `--gpu` asks headless Chromium for hardware rasterization. Results depend on the machine, GPU, browser, and the size of each effect. The numbers recorded in [docs/export.md](../../docs/export.md#web-games) were measured on one machine.
