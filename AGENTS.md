# GSpec agent guide

Read this file before working in this repository. It is written to keep agent sessions short: it tells you what to read, what to skip, and how to check your own work without screenshots.

GSpec is an offline tool for authoring game effects, sound, sprites and animation as code. A `.gspec` file is the single source; the editor previews it and exports transparent PNGs, WAV, runtime JSON, and Unity, Godot and GameMaker packages. GSpec does not implement game rules (movement, AI, damage). Those stay in the game engine.

## Read only what you need

| Need | Where | How |
| --- | --- | --- |
| A starting point for a new effect | `examples/*.gspec` | Copy the closest example (table below), then edit. This is the cheapest path. |
| Whether a setting exists, and in which block | `docs/block-schema.md` | `grep -n 'fieldName' docs/block-schema.md`. Never read the whole file. |
| A setting's allowed range or unit | `runtime/spec.mjs` | `grep -n 'fieldName' runtime/spec.mjs`. The validator also reports the range. |
| How a feature behaves | `docs/language.md` (85 KB) | Find the heading with `grep -n '^#' docs/language.md`, then read that section only. |
| Engine export and runtime JSON | `docs/export.md` | Read the relevant section. |
| Browser games: playing exports, many effects, levels | `integrations/web/README.md`, `docs/export.md` (`## Web games`, `### Level batches`) | Read those sections. Test with `node --test test/web-game.test.mjs`. |
| Sprites, characters, import | `docs/sprite-assets.md`, `docs/demo-characters.md` | Read the relevant section. |

Skip these unless the task is about them: `docs/motion-roadmap.md` (108 KB), `docs/upgrade-progress.md`, `web/app.mjs` (300 KB), `runtime/spec.mjs` beyond grep, `sprite-samples/*.sprite.json` (embedded image data, up to 1.3 MB each).

## Repository map

| Path | Contents |
| --- | --- |
| `*.go` (root) | CLI and local server: `serve`, `export`, `fmt`, `lint`, `inspect`, `migrate`, `verify`, `web`, `builds`, `unity`, `library` |
| `runtime/` | Parser (`spec.mjs`), timeline, renderers, audio synthesis. Shared by the browser and desktop editions. |
| `web/` | Editor UI |
| `desktop/` | Electron desktop edition, installers, smoke and quality runners |
| `integrations/` | Unity, Godot and GameMaker importers and players; `integrations/web/` is the browser game runtime (catalog, pooling, budgets, audio mixer, level selection) |
| `examples/` | Built-in `.gspec` samples and `examples/media/*.wav` |
| `sprite-samples/` | Built-in character and effect sprite packages |
| `test/` | `node --test` suites and visual baselines |

## Commands

```sh
go test ./...                      # Go tests
node --test                        # runtime and editor tests
go run . serve --project .         # editor at http://127.0.0.1:4173
go build -o dist/gspec .           # CLI binary (dist/gspec.exe on Windows)
```

Source checks run the real parser and renderer in headless Chromium. Pass the browser with `--browser <chrome|edge|chromium>` or set `GSPEC_BROWSER`. Flags must come **before** the file name, and the file must be relative to `--project`.

```sh
gspec lint --json --project . effects/slash.gspec   # {"valid":true|false,"diagnostics":[{message,line,column}]}
gspec fmt --write --project . effects/slash.gspec   # canonical block formatting; --check fails if it would change
gspec inspect --project . effects/slash.gspec       # resolved inputs, presets, markers, JSON Schema
gspec export --dry-run jobs.json                    # resolved batch settings; drop --dry-run to build
gspec verify gspec-output/<archive>.zip
gspec web --output public/fx --runtime gspec-output/web/fx.levels.json   # web catalog + runtime for a browser game
```

Use `lint --json` after every edit. Its message names the wrong field and suggests the closest valid name, so you rarely need to read the docs to fix an error. Do not render images to check syntax.

## File structure

```gspec
gspec 1
// comment

effect "name" {
  timeline { ... }      // length, seed, fps (default 60), loop, limits
  input "x" { ... }     // editor control: default, min, max, unit, type, label, group
  derive "y" { ... }    // computed value: unit, value = "formula"
  marker "hit" { ... }  // named time: at
  cue "a" { ... }       // one visual and/or sound event
  motion "actor" { ... }// moving sprite or probe with pose rows
  impact { ... }        // hit-stop and shake
  camera { ... }        // camera key
  variant "v" { ... }   // overrides for named cues
  preset "p" { ... }    // saved inputs and variant
  use "alias" { ... }   // reusable component
}
```

Rules:

- One setting per line inside a block: `name = value`. Blocks nest with braces. Run `gspec fmt --write` instead of aligning by hand.
- Units are part of the value: `ms`, `s`, `f` (frames), `px`, `px/s`, `px/s2`, `deg`, `deg/s`, `%`, `Hz`, `st`, `tiles`, `tiles/s`. Colors are `#RRGGBB`.
- References: `input.power`, `input.area.min`, `input.origin.x`, `derived.radius`, `marker.hit`. Inside a formula string use `$power`, for example `value = "map($power,0%,100%,24px,96px)"`.
- Input types: number (default), `integer`, `range` (`40:140`), `vector` (`12:-24`), `color`, `choice` (`choices = dot,streak`), `boolean`, `palette`, `curve`, `theme`.
- Lists use `[a, b]` or comma lists where the schema allows. Triple-quoted strings keep line breaks.

## Two ways to write an effect

**Quick preset blocks** for a single preset effect. Each block has a few settings.

| Block | Settings |
| --- | --- |
| `pulse` | `color`, `speed`, `duration`, `width` |
| `sound` | `wave`, `from`, `to`, `duration`, `noise` |
| `cinematic` | `windup`, `hitstop`, `shake`, `sparks`, `afterglow` |
| `storm` | `bolts`, `reach`, `stagger`, `forks` |

See `examples/ground_impact.gspec` and `examples/thunder_domain.gspec`.

**Cue-based effects** for anything timed, layered or parameterized. A cue holds `timing`, `placement`, `visual "<type>"`, and `audio "<type>"` blocks. Emitter settings go in `visual → particles`.

| Part | Common values |
| --- | --- |
| `timing` | `at`, `sync = marker.x`, `lifetime`, `count`, `every`, `offset` |
| `placement` | `target = origin, impact, line, area, nearest, attached, screen, terrain`; `anchor` (with `attached`), `spread`, `offsetX`, `offsetY`, `facing` |
| `visual` types | `ring`, `flash`, `glow`, `particles`, `trail`, `tracer`, `arc`, `bolt`, `rain`, `ribbon`, `flame` |
| `visual` settings | `color`, `size`, `opacity`, `blend = add`, `thickness`, `bloom`, `trailLength`, `endColor`, `endScale`, `endOpacity` |
| `particles` | `amount`, `direction`, `cone`, `speedMin`, `speedMax`, `gravity`, `spin`, `lifeSpread`, `shape = dot, streak, square` |
| `audio` types | `impact`, `whoosh`, `thunder`, `bell`, `rain`, `sample` (16-bit PCM WAV via `sample = audio/x.wav`), designed `force`, `fire`, `frost`, `lightning` |
| `audio` settings | `gain`, `pitch`, `delay`, `pan`, `filter`, `cutoff`, `tune`; envelope in `audio → envelope` (`attack`, `release`) |

Other building blocks, each with a full example in `docs/language.md`:

- `motion "name"` with `pose` rows (`at` or `sync`+`offset`, `x`, `y`, `angle`, `scale`, `frame`, `ease`). Add `sprite = sprite-samples/<name>.sprite.json` to show a character. `joint` adds attachment points for `target = attached`.
- `flight` generates a projectile path between `launch` and `land` markers (`flightPath = straight, arc, curve, homing, spiral`).
- `impact` adds hit-stop (`hold`) and `shake` at a marker. `clock` changes the rate of motion, visual, camera or audio (slow motion).
- `key` animates a cue property over time (`size`, `opacity`, `bloom`, `direction`, `gain`, `pitch`).
- Growth levels: give the effect an `integer` input named `level` and drive sizes and amounts with `derive` formulas, as in `examples/leveled_fireball.gspec`. A batch job with `"levels": [1, 2, 3]` exports each level and writes a `.levels.json` manifest. Add `"web": "public/fx"` to the job and `gspec export jobs.json` also writes the game's web catalog and runtime; `gspec web --output <dir> --runtime <inputs>` does it for existing archives.
- `use "alias"` inserts a component file (`path`, `sync`, `anchor`, `inputs`). Components declare `template phase = cast|flight|impact|tail`.

## Template

This file passes `gspec lint` and is already in `gspec fmt` form. Change the names, times and values rather than starting from an empty file.

```gspec
gspec 1

effect "demon_slash" {
  timeline {
    length = 900ms
    seed   = 7
  }

  input "power" {
    default = 60
    min     = 0
    max     = 100
    unit    = %
    label   = "Power"
  }

  input "tint" {
    type    = color
    default = #FF4A6A
  }

  derive "radius" {
    unit  = px
    value = "map($power,0%,100%,24px,96px)"
  }

  marker "hit" {
    at = 180ms
  }

  cue "arc" {
    timing {
      at       = 60ms
      lifetime = 160ms
    }
    placement {
      target = origin
    }
    visual "arc" {
      color     = input.tint
      size      = derived.radius
      thickness = 4px
      blend     = add
      bloom     = 8px
    }
    audio "whoosh" {
      gain = 60%
    }
  }

  cue "sparks" {
    timing {
      at       = 0ms
      sync     = marker.hit
      lifetime = 420ms
    }
    placement {
      target = impact
    }
    visual "particles" {
      color = input.tint

      particles {
        amount   = 24
        cone     = 70deg
        speedMin = 80px/s
        speedMax = 260px/s
        shape    = streak
      }
    }
    audio "impact" {
      gain = input.power
    }
  }

  impact {
    at    = 0ms
    sync  = marker.hit
    hold  = 40ms
    shake = 4px
  }

  preset "heavy" {
    inputs = power:95
  }
}
```

## Example index

| Want | Start from |
| --- | --- |
| Sword slashes, dashes, afterimages | `tide_katana`, `crossing_slash`, `scabbard_flash`, `blink_cut` |
| Beams and beam clashes | `violet_piercer`, `energy_arena` |
| Projectiles | `guided_fireball`, `guided_fire_arrow`, `projectile_lab` |
| Area and domain skills | `violet_enclosure`, `thunder_domain` |
| Elements (fire, ice, water, lightning, poison) | `elemental_proving_ground`, `water_glacier`, `frost_spell`, `flame_breath_spell` |
| Weather and environment | `snowfall_environment`, `stormglass_weather`, `after_the_rain` |
| Sound design | `sound_palette_lab`, `element_sound_lab`, `sound_sync_studio` |
| Characters and movement | `courier_steps`, `ranger_split_rig`, `air_recovery`, `patrol_scene` |
| Camera and boss sequences | `boss_camera_sequence` |
| Components, presets, recipes | `component_lab`, `recipe_workbench`, `parameter_lab` |
| UI feedback | `soft_ui_sound`, `screen_alert`, `reward_reveal` |
| Effects that grow with a game level | `leveled_fireball` |

## Working agreements

- Edit `.gspec` sources, not exported archives. Exports go to `gspec-output/` (ignored).
- Keep the parser and timeline shared between browser and desktop editions. Add a focused test when changing source compatibility, project writes, timing or export.
- Use only original or properly licensed assets and record attribution.
- New binary assets (png, wav, ogg, mp4, zip, psd, aseprite and similar) are stored with Git LFS through `.gitattributes`. Run `git lfs install` once per machine. Do not commit build outputs; releases are published through GitHub Releases.
- Releases: bump the patch number (`v0.5.8` → `v0.5.9`; after `.99` bump the minor). Keep `VERSION`, `desktop/package.json` and `desktop/package-lock.json` in sync before tagging.
