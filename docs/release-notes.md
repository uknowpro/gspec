# Motion, effects, and sound authoring

GSpec authoring is available as a lightweight browser edition and an Electron desktop edition. Both use the same local Go host and `.gspec` language.

- Author motion states, interruption windows, sprite cels, and attached points. Compare authored movement with in-place playback and align both previews on a shared marker.
- Coordinate motion, effects, sound, and camera cues with independent clocks. Edit tracks together, isolate comparison layers, and reuse named presets in the editor or batch exports.
- Hold individual motions on impact, vary debris by surface, route waves through linked terrain, and composite offscreen fields behind foreground masks.
- Choose audio takes and filters by distance, lower selected audio groups during priority cues, and export matched WAV stems.
- Review local clips with timestamp-indexed frame stepping and CSV annotations. Try the original Relay Intercept demo for an end-to-end example.
- Export transparent PNGs, attachment and frame data, WAV, and runtime JSON. The same Relay Intercept archive was imported in Unity and Godot.

Existing `.gspec` files and version 1 runtime JSON remain readable. Download the package for your OS and architecture and compare it with `SHA256SUMS`. Ubuntu desktop uses a `.deb` installer. Desktop builds are unsigned.

The [motion roadmap](https://github.com/uknowpro/gspec/blob/main/docs/motion-roadmap.md) records the reference measurements and cross-platform checks.
