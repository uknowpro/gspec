# GSpec

GSpec is an offline authoring tool for 2D game effects. A `.gspec` file describes visuals, sound, and timing together. The prototype includes terrain impacts, a cinematic slash, and a multi-strike lightning storm.

## Run locally

```sh
go run . serve
```

The editor opens at `http://127.0.0.1:4173`. Run `go build -o dist/gspec .` for a standalone binary (use `-o dist/gspec.exe` on Windows). Edit the sample, press play or `Ctrl+Enter`, and scrub to inspect a frame. Click the terrain to move the impact origin. The editor exports source and 44.1 kHz mono PCM WAV audio.

Use `go test ./...` and `node --test` to run the server and effect tests.

Run `gspec serve --project /path/to/game` to open and save project-relative `.gspec` files directly. The project output folder defaults to `gspec-output/`; set `{"output":"assets/generated"}` in the project root's `gspec.json` to change it.

## Format

| Command | Purpose |
| --- | --- |
| `pulse` | Color, speed, duration, and width of a terrain pulse |
| `sound` | Waveform, pitch sweep, duration, and noise mix |
| `cinematic` | Optional windup, hit stop, shake, sparks, and afterglow |
| `storm` | Optional strike count, reach, interval, and branch count |

See [the lightning sample](thunder_domain.gspec), [the language reference](docs/language.md), [engine export instructions](docs/export.md), and [the delivery plan](docs/roadmap.md).
