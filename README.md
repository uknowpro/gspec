# GSpec

GSpec is an offline authoring tool for 2D game effects. A `.gspec` file describes procedural visuals, imported sprites, sound, and timing. Both editions share the same editor and project format.

**[Download GSpec](https://github.com/uknowpro/gspec/releases)**. Run the Windows `-setup.exe` to install GSpec Desktop for your account and add it to the Start menu. Extract the portable ZIP or tar archive to use the editor in a local browser. On Ubuntu 24.04, install the desktop `.deb` with `sudo apt install ./<package>.deb`.

## Run locally

```sh
go run . serve
```

The editor opens at `http://127.0.0.1:4173`. Run `go build -o dist/gspec .` for a standalone binary (use `-o dist/gspec.exe` on Windows). Pick a sample by category, select a layer from the timeline, and edit its properties alongside the preview. Compare a variant with its base at the same frame, then review the files before exporting a ZIP with transparent PNGs, a mixed WAV, optional audio stems, and runtime JSON with source media.

Use `Ctrl`/`Cmd` + `Enter` to play or pause, `Shift` + `←`/`→` to step one frame outside input fields, and `Ctrl`/`Cmd` + `S` to save the code. The editor remembers the last file, selected layer, timeline zoom, and panel widths.

Use `go test ./...` and `node --test` to run the server and effect tests.

Run `gspec serve --project /path/to/game` to edit project-relative `.gspec` files and import PNGs, sprite-gen strips, or atlas states. Archives go to `gspec-output/` by default. Use `{"output":"assets/generated"}` in `gspec.json` to change the location. [Sprite import and editing](docs/sprite-assets.md)

Run `gspec export jobs.json` for incremental batch exports with Chromium, Chrome, or Edge. Use `--watch` to rebuild on changes and `gspec verify archive.zip` to check an output. Export padded atlases and WAV in PCM16, PCM24, or Float32. [Batch format and engine playback](docs/export.md)

## Desktop

With Go and Node.js 24 installed, run:

```sh
npm --prefix desktop ci
npm --prefix desktop run package
npm --prefix desktop run smoke
```

Packages appear under `desktop/out/`. The app bundles the local host and the shared editor. Use **File → Open Project** to work directly in a game directory. On Windows, `npm --prefix desktop run installer` builds the Setup EXE with Inno Setup 6.

Windows desktop checks for stable updates at startup, at most once per day. **Help → Download Updates in Background** is optional. When the verified download is ready, save your edits and choose **Restart and update**. GSpec keeps the previous version for recovery and restores the last project and editor preferences.

## Format

| Command | Purpose |
| --- | --- |
| `timeline`, `input`, `cue` | Schedule reusable visual and audio layers with typed controls. |
| `flight`, `derive`, `use` | Plan projectile paths, derive values, and compose reusable components. |
| `key`, `impact`, `variant`, `preset` | Animate layers, time impacts, and reuse named settings. |
| `pulse`, `sound`, `cinematic`, `storm` | Author terrain pulses and cinematic area effects. |
| `pack`, `effect`, `sound`, `sequence`, `pool` | Group reusable assets and trigger them with markers, game events, and material-specific sound choices. |
| `texture`, `sprite` | Generate standalone textures, icons, and nine-slice skins in a pack. |

## Cue-based examples

The editor includes the files in [examples/](examples/).

- [Thunder Kit](examples/thunder_kit.gspec) uses a visual and sound pack with independent asset previews, sequences, and presets. [Pack authoring and engine playback](docs/packs.md)
- [Ember Breath Kit](examples/ember_breath_kit.gspec) shares a palette across a flame effect, textures, an icon, and a cast-gauge skin. [Generated images](docs/packs.md#generated-images)
- The spell presets cover [Fire Arrow](examples/guided_fire_arrow.gspec), [Fireball](examples/guided_fireball.gspec), [Blizzard](examples/frost_spell.gspec), [Fire Breath](examples/flame_breath_spell.gspec), and [Lightning](examples/storm_patterns.gspec).
- Visual-only templates include [Snowfall](examples/snowfall_environment.gspec), [Ricochet](examples/shooter_ricochet.gspec), [Platform Contacts](examples/platform_contacts.gspec), and [Reward Reveal](examples/reward_reveal.gspec).
- [Element Sound Lab](examples/element_sound_lab.gspec) compares staged force, fire, frost, and lightning recipes and exports them to WAV.
- [Projectile lab](examples/projectile_lab.gspec) layers imported sprite effects, procedural motion, and material audio. [Projectile patterns](examples/range_patterns.gspec) demonstrates burst, piercing, and area variants.
- [Counter step](examples/counter_step.gspec) uses marker-synced parries and combo timing. [Crowd pulse](examples/crowd_pulse.gspec) budgets overlapping effects and sound.
- [Mine resonance](examples/mine_resonance.gspec) follows connected terrain. [Load test](examples/load_test.gspec) layers contact, load, and break feedback.
- [Screen alert](examples/screen_alert.gspec) and [Board feedback](examples/board_feedback.gspec) demonstrate UI and board coordinates. [Window hours](examples/window_hours.gspec) crossfades ambient audio.
- [Relay Intercept](examples/relay_intercept.gspec) combines a material-specific landing, a redirected pulse, and a four-node cascade with normal and slowed variants.
- [Signal Relay](examples/signal_relay.gspec) links pose and impact timing. [Recovery Drill](examples/recovery_drill.gspec) schedules defense, recoil, failure, and success cues from motion states. [Pressure Front](examples/pressure_front.gspec) covers wide areas and camera keys. [Landing Profile](examples/landing_profile.gspec) compares surface responses.
- [Prism Repeater](examples/prism_repeater.gspec), [Aurora Bastion](examples/aurora_bastion.gspec), [Dusk Rainline](examples/dusk_rainline.gspec), and [Soft UI Sound](examples/soft_ui_sound.gspec) cover burst effects, staged area spells, weather, and sound-only workflows.

The shared editor lives in [web/](web/). The reusable JavaScript modules live in [runtime/](runtime/).

See the [language reference](docs/language.md), [engine export and game events](docs/export.md), and [contribution guide](CONTRIBUTING.md).
