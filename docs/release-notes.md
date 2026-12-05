# GSpec 0.3.0

GSpec authoring is available as a lightweight browser edition and an Electron desktop edition. Both use the same local Go host and `.gspec` language.

- Import PNG sequences, sprite-gen strips, and atlas states. Reorder and trim frames, edit pivots and timing, and compare alpha blends over light and dark backgrounds.
- Connect sprite markers to visual layers, sound and impact holds. Choose seeded audio takes, duck ambience, and preserve priority cues in crowded scenes.
- Bind game events to terrain propagation, contact speed and normals, board coordinates, and dialogue anchors.
- Ship transparent PNGs, WAV and optional stems with runtime media and metadata. Projectile Lab was checked in Unity and Godot.
- The optional sprite-gen launcher uses a separately configured executable. The shared project format works in both editions.

Existing `.gspec` files and version 1 runtime JSON remain readable. Download the package for your OS and architecture and compare it with `SHA256SUMS`. Ubuntu desktop uses a `.deb` installer. Desktop builds are unsigned.
