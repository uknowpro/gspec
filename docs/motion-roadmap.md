# Motion authoring roadmap

Katana ZERO motivates the timing questions. GSpec verifies its own answers with an original maintenance-drone scene and reusable authoring features. The code-first review uses the installed package, public developer descriptions, and reproducible GSpec tests.

## Reference evidence

The Windows Steam manifest for app 460950 reported build 3889288. The install contained a Windows executable, `data.win`, audio groups, and standalone soundtrack files. A read-only container walk found 2,193 sprite records, 1,040 object records, 193 room records, and 883 sound records. It found a `SCPT` directory and no `CODE` chunk. The package exposes resource categories and counts through these records. It does not provide original GML project files or directly readable script bodies through a `CODE` chunk.

The PE header identifies a 32-bit x86 executable without a COFF symbol table. An ASCII scan found 4,673 distinct candidates starting with `gml_Object_`, `gml_Script_`, or `gml_GlobalScript_`. Substring searches returned 143 movement, 9 timing, 37 camera, and 27 audio candidates. The groups overlap and include unrelated names. For example, `gml_Script_freeze_player`, `gml_Script_player_freeze`, and `gml_Script_screen_freeze` provide separate player and screen freeze leads. The camera has distinct creation, drawing, and update identifiers. These are identifiers in the binary, with no timing measurements inferred from them.

The executable and container can be matched to this review by their SHA-256 digests.

| File | SHA-256 |
| --- | --- |
| `Katana ZERO.exe` | `74e2f7f54d81b8e8bdaf1db9c182fb46427b4803dd443dac8ef9576e183ccfec` |
| `data.win` | `7485cc6f40befa7795f0eb58d144a4f2e37b1d2ff7709bef0d3d8c80fd286968` |

The read-only call analysis mapped PE32 virtual addresses to disk offsets, matched the routine-name and code-pointer records, and followed direct x86 branches and calls from each mapped entry. The resulting edges show possible code paths. Runtime state, timing, and indirect calls are outside these observations. [Capstone 5.0.6](https://pypi.org/project/capstone/5.0.6/)

| Area | Directly observed calls |
| --- | --- |
| State dispatch | The player step calls input, hurt, physics, and ragdoll routines. Input dispatch reaches ground and air movement, wall jump, roll, air dodge, hurt, recovery, and death routines. |
| Attack and evasion | The attack check calls a pressed-input check, collision queries, attack direction, momentum, sound, and shake. Attack, roll, and air dodge each call the motion-trail routine. |
| Damage and failure | The hurt routine checks bullet and slash hits and calls a death handler. The handler calls corpse creation, sound, and ragdoll physics. Ground and falling hurt routines have pressed-input checks. |
| Pause and shake | The input routine calls the player-freeze handler. The physics routine calls a player-freeze setter. Player animation, the electromagnet, and a secondary ability call screen freeze. Bullet hit calls directional shake, which calls the common shake routine. |
| Animation and material audio | Player animation calls animation setup, ground queries, and sound routines. The material bounce sound routine calls the extended sound routine. |

The confirmed calls to screen freeze carry one numeric argument each. The electromagnet call supplies 10, the secondary ability supplies 22, and the three animation calls supply 18, 8, and 10. These are stored call arguments. Their units, activation frequency, and wall-clock duration remain unverified.

The `SCPT` directory has 587 script names with distinct code IDs, including `player_attack`, `player_rolling`, `player_airdodge`, `player_animation`, `screen_shake`, `screen_freeze`, and `play_sound_materialbounce`. The `SPRT` table stores separate unarmed running clips. Its frame-count and playback-rate fields report the following values. The time values use only the stored frame count divided by nominal asset FPS. Actual gameplay can override playback or leave a clip before it finishes. [Reference parser](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleSprite.cs#L551)

| Unarmed clip | Frames | Stored rate | Nominal asset length |
| --- | --- | --- | --- |
| Idle | 11 | 15 FPS | 733 ms |
| Run entry | 4 | 15 FPS | 267 ms |
| Run loop | 10 | 15 FPS | 667 ms |
| Run exit | 5 | 15 FPS | 333 ms |
| Roll | 7 | 1 frame per game step | Depends on game-step timing |
| Jump | 4 | 1 frame per game step | Depends on game-step timing |

| Static lead | GSpec implementation | Evidence gap |
| --- | --- | --- |
| Player dispatch and trails on attack, roll, and air dodge | Speed and event conditions, state locks, replayable input, and pose-driven afterimages | Frame duration, speed, recovery, and actual transitions |
| Attack input, collision, recoil and failure paths | Marker-bound poses, contact zones, and state-relative motion, visual, audio, and impact cues | Per-action contact, recovery, and invulnerability windows |
| Separate player and screen freeze calls | Hit stop and independently adjustable motion, visual, camera, and audio clocks | Activation conditions and measured time per action |
| Camera update, fixed camera, and directional shake labels | Clocked camera keys, directional pan, zoom, tint, layers, and user-controlled strength | Camera delay, easing, and shake parameters |
| Sound, positional sound, floor sound, and surface-bounce sound labels | Material-filtered cues, surface-dependent particles, positional pan, and editable audio buses | Source waveforms and the relative audio onset of individual attacks |

Askiisoft describes close, fast action and acrobatic combat. Devolver identifies dashing, dodging, deflection, and time manipulation. Both are evidence of supported interactions. Windup, recovery, input delay, hit window, time scale, camera latency, and audio offsets remain unmeasured for this build. The demo timings are GSpec test parameters. [Askiisoft](https://askiisoft.com/games/) · [Devolver Digital](https://www.devolverdigital.com/games/katana-zero)

## Verification ledger

| Stage | Work | Evidence |
| --- | --- | --- |
| 01 | Reference inventory and timing evidence | Package inventory, script IDs, code pointers, and stored sprite counts and rates recorded. Runtime timing remains open. |
| 02–03 | Ground movement, jumps, landing, and dashes | Static entry, loop, exit, roll, and jump assets identified. Actual state durations and displacement remain open. |
| 04–06 | Contact, defense, recoil, and failure | Signal Relay couples contact timing to pose, visuals, sound, and hit stop. Recovery Drill tests repeated defense, recoil, power loss, reset, and success with state-relative cues. Reference timing remains open. |
| 07–10 | Pixel motion, time, camera, and sound review | Existing sprite, hit stop, camera, and audio code inspected. Reference timing pending. |
| 11 | Motion language | Named motions, poses, contact markers, clip playback modes, and validation implemented. |
| 12–14 | Transitions, movement paths, and sprite attachments | Speed-qualified and buffered transitions, pose transforms, cel selection, onion skinning, and per-cel attachments are implemented. Tests shift input timing and verify that state-relative effects and zones follow it. |
| 15–17 | Contact, time, and strike effects | Shared markers, contact-zone points and normals, pose-driven afterimages, separate rate clocks, and reverse preview with audio are implemented. |
| 18–20 | Materials, large areas, and camera | Particle floor bounce and friction, tile propagation, oriented sectors, boxes and concave polygons, camera keys, layer ordering, parallax, area light, and a preview strength control are implemented. |
| 21–22 | Sound design and mixing | WAV trims, per-group gain, mute, solo and standalone peak meters, audio clocks with optional pitch preservation, and stems are implemented. |
| 23–25 | Timeline, reference analysis, and comparison | Pose rows, tracks per state visit, multi-cue edits, clip splitting, undo and redo, timing CSV, marker-aligned A/B, and annotated local video sync are implemented. |
| 26–27 | Demo and genre validation | Signal Relay, Inspection Cycle, Recovery Drill, Pressure Front, and Landing Profile cover synchronized contact, conditional states, branch-specific audio and visuals, wide areas, and material-dependent landings. The genre regression also exercises projectiles, board feedback, environmental transitions, and physical contact. |
| 28 | Engine exports | The archive includes motion and timing JSON, baked per-frame pivots and joints, and optional group and cue WAVs. One 23-frame ZIP passed Godot 4.7.2 and Unity 6000.6.8f1 import, including a group WAV in Unity. Desktop batch export verified variant generation and existing-file protection. |
| 29–30 | Regression, cross-platform checks, and release | Go, 64 Node tests, Windows Electron, and the Edge state track check passed locally. The preceding motion expansion passed Windows, macOS, and Linux CI. Final release checks pending. [CI run](https://github.com/uknowpro/gspec/actions/runs/47537972093) |

In the default Recovery Drill scene, Edge displayed the two shield visits at 390–650 ms and 2180–2400 ms. Selecting the second visit moved the playhead to 2180 ms. Replacing the signals changed the shield track to one visit at 520–800 ms.

One local Windows Node run measured seven iterations after a warmup, including planning, a 44.1 kHz mix, and visibility evaluation at 60 samples per second over each timeline. Crowd Pulse scheduled 116 events with 32 visible cues and seven voices at peak. Pressure Front scheduled 83 events with 38 visible cues and two voices at peak. Their median whole-timeline CPU times were 21.7 ms and 13.0 ms, respectively. These are code-path measurements for GSpec, separate from browser frame time and the game's runtime.
