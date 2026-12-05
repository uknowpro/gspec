# GSpec

GSpec is an offline authoring tool for 2D game effects. A `.gspec` file describes visuals, sound, and timing together. Both editions share the same editor and project format.

**[Download GSpec](https://github.com/uknowpro/gspec/releases)**. Choose a portable archive for the local browser editor, or the desktop package for an Electron window. Extract ZIP and tar archives before running them. On Ubuntu 24.04, install the desktop `.deb` with `sudo apt install ./<package>.deb`.

## Run locally

```sh
go run . serve
```

The editor opens at `http://127.0.0.1:4173`. Run `go build -o dist/gspec .` for a standalone binary (use `-o dist/gspec.exe` on Windows). Edit the sample, press play or `Ctrl+Enter`, and scrub to inspect a frame. Click the terrain to move the impact origin. The editor exports source and 44.1 kHz mono PCM WAV audio.

Use `go test ./...` and `node --test` to run the server and effect tests.

Run `gspec serve --project /path/to/game` to open and save project-relative `.gspec` files directly. The project output folder defaults to `gspec-output/`; set `{"output":"assets/generated"}` in the project root's `gspec.json` to change it.

## Desktop

With Go and Node.js 24 installed, run:

```sh
npm --prefix desktop ci
npm --prefix desktop run package
npm --prefix desktop run smoke
```

Packages appear under `desktop/out/`. The app bundles the local host and the shared editor. Use **File → Open Project** to work directly in a game directory.

## Format

| Command | Purpose |
| --- | --- |
| `pulse` | Color, speed, duration, and width of a terrain pulse |
| `sound` | Waveform, pitch sweep, duration, and noise mix |
| `cinematic` | Optional windup, hit stop, shake, sparks, and afterglow |
| `storm` | Optional strike count, reach, interval, and branch count |

## Cue-based examples

- [Chain circuit](arc_circuit.gspec) selects and connects nearby targets.
- [Puzzle chain](puzzle_chain.gspec) sequences feedback from a combo count.
- [After the rain](after_the_rain.gspec) layers rain, puddles, and changing light.

See the [language reference](docs/language.md), [engine export instructions](docs/export.md), [delivery plan](docs/roadmap.md), and [contribution guide](CONTRIBUTING.md).

See the [customization roadmap](docs/customization-roadmap.md) for the next release.
