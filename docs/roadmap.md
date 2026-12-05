# Delivery plan

The browser and Electron editions share one parser, timeline, editor, and audiovisual pipeline. Both run offline with the same Go executable. The core targets 2D games across genres.

| Stage | Delivery | Acceptance |
| --- | --- | --- |
| 01 | Scope and quality baseline | Preserve the three working samples and record release gates. |
| 02 | Go browser edition | Serve the editor and samples offline from the Go binary. |
| 03 | Projects and files | Open and save a real project with revision checks and relative paths. |
| 04 | Language and compatibility | Support existing scripts and validate shared, versioned definitions. |
| 05 | Timeline and runtime | Schedule reusable audiovisual cues and select targets from scene inputs. |
| 06 | 2D visual rendering | Render reusable effect layers on transparent backgrounds. |
| 07 | Sound synthesis | Mix and export synchronized sound layers with bounded output. |
| 08 | Authoring experience | Edit, inspect, scrub, and validate effects in the workspace. |
| 09 | Game-ready exports | Produce PNG sheets/frames, frame JSON, and WAV with import instructions. |
| 10 | Sample library | Demonstrate combat, puzzle chains, and weather with the shared runtime. |
| 11 | Desktop and verification | Package Electron with Go and verify both editions across target OSes. |
| 12 | Open-source delivery | Finish English documentation, verify assets, and publish one release. |

## Quality gates

- Design for point, moving target, multi-target, terrain, area, and scene-scale effects. Demonstrate combat, puzzle, and environmental effects for the first release.
- Preserve frame pivots, alpha edges, and audio cue timestamps. Verify sequencing with a fixed seed.
- Provide PNG and frame metadata for Unity, Godot, and GameMaker. Terrain-aware effects require a game adapter.
- Verify launch, project edits, playback, and export on Windows, macOS, and Ubuntu. Report checks by environment.

3D rendering, adaptive music, additional engine adapters, and video previews are follow-up enhancements.
