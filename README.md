# GSpec

GSpec is an offline tool for authoring game assets as code. A `.gspec` file describes effects, sound, sprites, animation, and reusable game data. Both editions share the editor and file format.

**[Download GSpec](https://github.com/uknowpro/gspec/releases)**. Run the Windows `-setup.exe` to install GSpec Desktop for your account and add it to the Start menu. Extract the portable ZIP or tar archive to use the editor in a local browser. On Ubuntu 24.04, install the desktop `.deb` with `sudo apt install ./<package>.deb`.

## Run locally

```sh
go run . serve
```

The editor opens at `http://127.0.0.1:4173`. Run `go build -o dist/gspec .` for a standalone binary (use `-o dist/gspec.exe` on Windows). Pick a sample by category, select a layer from the timeline, and edit its properties alongside the preview. Compare a variant with its base at the same frame, then review the files before exporting a ZIP with transparent PNGs, a mixed WAV, optional audio stems, and runtime JSON with source media.

After extracting a portable build, run `./gspec serve --project .` on macOS or Linux. In Windows PowerShell, run `.\gspec.exe serve --project .`. Run the command from the extracted directory and replace `.` with your game directory to save assets there.

## Share a versioned library

```sh
gspec library pack --id spells --version 1.0.0 --origin "Your studio" --license MIT --redistribution "Keep the license" --requires frames --output spells.zip opening.gspec media/impact.wav
gspec library preview spells.zip
gspec library install spells.zip
gspec library affected components/contact.gspec
gspec library relink --output opening-relinked.gspec opening.gspec C:/Old/impact.wav media/impact.wav
```

Install packs under `gspec-library/<id>/<version>/` and use that directory as the project root to preserve shared paths. Preview lists each file and its install status before it is written. Use the workspace settings menu to move recent files, themes, and export size profiles between the desktop and browser editions.

Use `Ctrl`/`Cmd` + `Enter` to play or pause, `Shift` + `←`/`→` to step one frame outside input fields, and `Ctrl`/`Cmd` + `S` to save the code. The editor remembers the last file, selected layer, timeline zoom, and panel widths.

Use `go test ./...` and `node --test` to run the server and effect tests.

Run `gspec serve --project /path/to/game` to edit project-relative `.gspec` files and import PNGs, sprite-gen strips, or atlas states. Archives go to `gspec-output/` by default. Use `{"output":"assets/generated"}` in `gspec.json` to change the location. [Sprite import and editing](docs/sprite-assets.md)

Run `gspec fmt`, `gspec lint`, and `gspec inspect` on project sources. Use `gspec export jobs.json` for incremental builds, `gspec export --dry-run jobs.json` to review resolved settings, and `gspec verify archive.zip` to verify a build. [Authoring workflow](docs/workbench.md) · [Batch format and engine playback](docs/export.md)

## Desktop

With Go and Node.js 24 installed, run:

```sh
npm --prefix desktop ci
npm --prefix desktop run package
npm --prefix desktop run smoke
```

Packages appear under `desktop/out/`. The app bundles the local host and the shared editor. Use **File → Open Project** to work directly in a game directory. On Windows, `npm --prefix desktop run installer` builds the Setup EXE with Inno Setup 6.

Windows desktop checks for stable updates at startup, at most once per day. **Help → Download Updates in Background** is optional. When the verified download is ready, save your edits and choose **Restart and update**. GSpec restores your project and preferences, then removes the previous program files after the new editor opens. A failed installer leaves the existing version active.

The update button identifies a download failure separately from an installer verification failure. Open it to retry, or choose **Release notes** to download the installer manually. For the portable build, extract the new archive to a separate directory and open your existing project from there.

## Web games

[integrations/web](integrations/web) plays exported effects in a browser game with plain ES modules. Load a catalog, call `play(name, { x, y, level })` from game code, and call `update()` and `draw()` every frame. The module pools instances, caps concurrent effects and sound voices, shares atlas pages, and draws with flip, scale, rotation, alpha, and tint. Add `"levels": [1, 2, 3, 4, 5]` to a batch job to export one source at each growth level, and `"web": "public/fx"` to have `gspec export` write the game's catalog and runtime in the same run. Server events can start effects part-way with `startAt`, and effects played in a background tab are skipped once they have ended. [Web export](docs/export.md#web-games) · [Leveled fireball](examples/leveled_fireball.gspec)

## Format

Use named blocks with one setting per line. The editor writes nested blocks when you add layers, variants, keyframes, or components. [Language reference](docs/language.md#nested-blocks)

| Block | Purpose |
| --- | --- |
| `timeline`, `input`, `cue` | Schedule reusable visual and audio layers with typed controls. |
| `flight`, `derive`, `use` | Plan projectile paths, derive values, and compose reusable components. |
| `key`, `impact`, `variant`, `preset` | Animate layers, time impacts, and reuse named settings. |
| `pulse`, `sound`, `cinematic`, `storm` | Author terrain pulses and cinematic area effects. |
| `pack`, `effect`, `sound`, `sequence`, `pool` | Group reusable assets and trigger them with markers, game events, and material-specific sound choices. |
| `texture`, `sprite` | Generate standalone textures, icons, and nine-slice skins in a pack. |
| `material`, `tileset`, `environment`, `gamekit` | Build sprite materials, connected terrain, parallax scenes, and reusable game data. |

## Cue-based examples

The featured packs cover spells, shooting, platforming, puzzles, weather, and interactive props. The production examples cover a [frost gate](examples/frost_gate_workbench.gspec), [character wardrobe](examples/expedition_wardrobe.gspec), and [dungeon room](examples/torchtrap_room.gspec). [Example packs and export walkthrough](docs/example-packs.md) · [Full library](examples/)

Open **Combat skills** in the sample picker for [Tide Katana](examples/tide_katana.gspec) and [Violet Piercer](examples/violet_piercer.gspec). Preview the featured interval, apply a close-range, long-range, boss, or economy preset, then export the editable project or the game connection data.

Swap the caster or target in effect previews with the built-in characters or your own sprite frames. [Demo characters and import workflow](docs/demo-characters.md)

Generated assets can be used in Unity, Godot, GameMaker, and the web. [Unity import](docs/language.md#unity-import) · [Godot, GameMaker, and web import](docs/language.md#godot-gamemaker-and-web-import)

The shared editor lives in [web/](web/). The reusable JavaScript modules live in [runtime/](runtime/).

See the [language reference](docs/language.md), [engine export and game events](docs/export.md), and [contribution guide](CONTRIBUTING.md).
