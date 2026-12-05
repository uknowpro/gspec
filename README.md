# GSpec

GSpec is an offline authoring tool for 2D game effects. A `.gspec` file describes visuals, sound, and timing together. The prototype includes terrain impacts, a cinematic slash, and a multi-strike lightning storm.

## Run the prototype

```sh
node server.mjs
```

Open `http://127.0.0.1:4173`. Edit the sample, press play or `Ctrl+Enter`, and scrub to inspect a frame. Click the terrain to move the impact origin. The editor exports source and 44.1 kHz mono PCM WAV audio.

## Format

| Command | Purpose |
| --- | --- |
| `pulse` | Color, speed, duration, and width of a terrain pulse |
| `sound` | Waveform, pitch sweep, duration, and noise mix |
| `cinematic` | Optional windup, hit stop, shake, sparks, and afterglow |
| `storm` | Optional strike count, reach, interval, and branch count |

See [the lightning sample](thunder_domain.gspec) and [the delivery plan](docs/roadmap.md).
