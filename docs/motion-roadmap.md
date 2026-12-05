# Motion authoring roadmap

Katana ZERO motivates the timing questions. GSpec verifies its own answers with an original maintenance-drone scene and reusable authoring features. The code-first review uses the installed package, public developer descriptions, and reproducible GSpec tests.

## Reference evidence

The Windows Steam manifest for app 460950 reported build 3889288. The install contained a Windows executable, `data.win`, audio groups, and standalone soundtrack files. A read-only container walk found 2,193 sprite records, 1,040 object records, 193 room records, and 883 sound records. It found a `SCPT` directory and no `CODE` chunk. The package exposes resource categories and counts through these records. It does not provide original GML project files or directly readable script bodies through a `CODE` chunk.

The PE header identifies a 32-bit x86 executable without a COFF symbol table. An ASCII scan found 4,673 distinct candidates starting with `gml_Object_`, `gml_Script_`, or `gml_GlobalScript_`. Substring searches returned 143 movement, 9 timing, 37 camera, and 27 audio candidates. The groups overlap and include unrelated names. For example, `gml_Script_freeze_player`, `gml_Script_player_freeze`, and `gml_Script_screen_freeze` provide separate player and screen freeze leads. The camera has distinct creation, drawing, and update identifiers. These are identifiers in the binary, with no timing measurements inferred from them.

Askiisoft describes close, fast action and acrobatic combat. Devolver identifies dashing, dodging, deflection, and time manipulation. Both are evidence of supported interactions. Windup, recovery, input delay, hit window, time scale, camera latency, and audio offsets remain unmeasured for this build. The demo timings are GSpec test parameters. [Askiisoft](https://askiisoft.com/games/) · [Devolver Digital](https://www.devolverdigital.com/games/katana-zero)

## Verification ledger

| Stage | Work | Evidence |
| --- | --- | --- |
| 01 | Reference inventory and timing evidence | Package inventory recorded. Timing evidence pending. |
| 02–03 | Ground movement, jumps, landing, and dashes | Motion curves cover displacement. Reference intervals pending. |
| 04–06 | Contact, defense, recoil, and failure | Contact marker proof implemented. Remaining cases pending. |
| 07–10 | Pixel motion, time, camera, and sound review | Existing sprite, hit stop, camera, and audio code inspected. Reference timing pending. |
| 11 | Motion language | Named motions, poses, contact markers, clip playback modes, and validation implemented. |
| 12–14 | Transitions, movement paths, and sprite attachments | Speed-qualified and buffered state transitions, pose transforms, cel selection, and moving joints implemented. Per-cel joint authoring pending. |
| 15–17 | Contact, time, and strike effects | Shared contact markers, zone overlays, and separate motion, visual, audio, and camera clock regions implemented. |
| 18–20 | Materials, large areas, and camera | Existing budgets, propagation, and camera shake are reusable. New authoring features pending. |
| 21–22 | Sound design and mixing | WAV trims, authored group gain and mute, group solo, audio rate ramps, and stems implemented. Full group metering and pitch preservation pending. |
| 23–25 | Timeline, reference analysis, and comparison | Pose rows, multi-cue time changes, undo and redo, and a code-derived timing CSV implemented. Clip splitting and reference comparisons pending. |
| 26–27 | Demo and genre validation | Signal Relay and Inspection Cycle are original motion samples. Additional contact branches and genre exercises pending. |
| 28 | Engine exports | Motion and timing JSON implemented. The same 23-frame ZIP passed Godot 4.7.2 and Unity 6000.6.8f1 import. Desktop batch export passed variant generation and atomic output protection. |
| 29–30 | Regression, cross-platform checks, and release | Go, Node, and Windows Electron export passed locally. The initial motion commit passed the Windows, macOS, and Linux CI matrix. Final release checks pending. [CI run](https://github.com/uknowpro/gspec/actions/runs/47534485908) |
