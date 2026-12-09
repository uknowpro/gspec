# GSpec for web games

Plain ES modules for playing GSpec exports in a browser game. No bundler is needed. GSpec draws effects and plays their sounds. Your game decides when, where, and at which level they happen, and it handles damage, movement, and other rules.

| File | Purpose |
| --- | --- |
| `gspec-web.mjs` | `createGSpecWeb()`: catalog, preload, `play()`, `update()`, `draw()`, pooling, instance budget, levels, transforms, tint |
| `audio-mixer.mjs` | `createGSpecAudioMixer()`: Web Audio voice limits, global and per sound, with a minimum retrigger interval |
| `web-pack-player.mjs` | The shared frame loader and player (`runtime/web-pack-player.mjs`). In this repository it re-exports that file. |
| `build-catalog.mjs` | Node tool that extracts export ZIPs and `.levels.json` manifests into a folder with `catalog.json` |
| `benchmark.mjs` | Measures how many concurrent instances fit in a frame budget |

## 1. Export and build a catalog

Export the effects as visual jobs. Atlas mode with `trim` keeps one image page per effect. Add `"levels"` to export one source at several levels (see [Level batches](../../docs/export.md#level-batches)).

```json
{
  "project": ".",
  "jobs": [
    {"file": "examples/leveled_fireball.gspec", "mode": "atlas", "trim": true, "fps": 30,
     "width": 256, "height": 256, "outputDir": "web", "levels": [1, 2, 3, 4, 5]}
  ]
}
```

```sh
gspec export jobs.json
node integrations/web/build-catalog.mjs --output public/fx --runtime \
  gspec-output/web/leveled_fireball.levels.json gspec-output/spark.zip
```

`public/fx/catalog.json` then lists every effect. Running the tool again merges new entries into the existing catalog. `--runtime` copies the three runtime modules next to it. You can add `priority`, `maxInstances`, `layer`, or `defaultLevel` to a catalog entry by hand.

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
canvas.addEventListener('pointerdown', () => audio.resume(), { once: true }); // browsers need a gesture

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
| `onMarker(marker, handle)`, `onEnd(reason, handle)` | Callbacks. `reason` is `finished`, `stopped`, or `stolen`. |

Move a live effect with `handle.set({ x, y })` or by assigning `handle.x`. Handles are pooled. After an effect ends, its handle object is reused by a later `play()`, so keep `handle.id` if you hold handles across frames, and use `fx.isActive(id)` or `fx.stop(id)`.

## Many effects at once

- **Pooling.** Instance records and frame players are reused. After warm-up, `play()` allocates no new player. `fx.count` is the number of live instances, and `fx.stats()` also reports `created`, `playersCreated`, `stolen`, and `dropped`.
- **Budget.** `maxInstances` caps live instances. When it is reached, `policy` decides what happens: `oldest` stops the oldest instance, `lowest-priority` stops the lowest-priority instance and then the oldest among equals, and `drop-new` refuses the new effect. An instance with a higher priority than the new effect is never stopped. `maxStartsPerUpdate` limits starts between two `update()` calls. A per-effect `maxInstances` caps one effect.
- **Atlases.** Pages are decoded once per URL and shared by every effect that names them. A frame manifest may name one page with `"atlas": "effects.png"` and omit `file` on its frames. Manifests with per-frame `file` keep working.
- **Sound.** `createGSpecAudioMixer` limits voices globally (`maxVoices`) and per sound (`maxPerSound`), and ignores a sound retriggered within `minIntervalMs`. Priorities work as they do for effects. Use `audio.limit(url, { maxPerSound, minIntervalMs })` for a single sound.

## Pinning a GSpec version

The modules have no dependencies. Pin them by copying them from a fixed version:

- With `--runtime`, `build-catalog.mjs` copies `gspec-web.mjs`, `audio-mixer.mjs`, and `web-pack-player.mjs` from the checkout that runs it. Check out a release tag first (`git checkout <tag>`, using a release that contains `integrations/web`), and commit the copied files to your game.
- Alternatively, download the source archive of a [GitHub release](https://github.com/uknowpro/gspec/releases) and copy `integrations/web/*.mjs` and `runtime/web-pack-player.mjs` into one folder. Use the runtime file in place of the re-export shim.

Re-export the effects when you upgrade. The frame manifest format is versioned, and the loader rejects versions it does not know.

## Benchmark

```sh
node integrations/web/benchmark.mjs
node --experimental-websocket integrations/web/benchmark.mjs --catalog public/fx [--browser <exe>] [--gpu]
```

The first command measures runtime bookkeeping with a no-op canvas. The second serves the catalog folder, draws real frames on a 1280×720 canvas in headless Chromium, Chrome, or Edge, and records both the update and draw time and the interval between `requestAnimationFrame` callbacks. `--counts 64,512` picks the instance counts, and `--gpu` asks headless Chromium for hardware rasterization. Results depend on the machine, GPU, browser, and the size of each effect. The numbers recorded in [docs/export.md](../../docs/export.md#web-games) were measured on one machine.
