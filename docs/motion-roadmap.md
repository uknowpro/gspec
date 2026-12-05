# Motion authoring roadmap

Katana ZERO motivates the timing questions. GSpec verifies its own answers with an original maintenance-drone scene and reusable authoring features. The review uses the installed package, publisher footage, and reproducible GSpec tests.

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

The pressed-input wrapper resolves to GameMaker's keyboard, gamepad, and mouse press checks. Their dispatch sites are `0x0057453a`, `0x0057468f`, and `0x0057394f`. In the airborne roll path, the same `player_air` call checks `key_roll` at `0x0043884f` and writes state 28 at `0x004388d3` when that branch accepts the press. The input dispatch reaches the air handler before the air-dodge handler at `0x0047da7b` and `0x0047dcd3`. This establishes the path from a sampled press to state entry. Device polling, presentation, and display response are outside this calculation. [Keyboard press check](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Game_Input/Keyboard_Input/keyboard_check_pressed.htm) · [Gamepad press check](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Game_Input/GamePad_Input/gamepad_button_check_pressed.htm)

The confirmed calls to screen freeze carry one numeric argument each. The electromagnet call supplies 10, the secondary ability supplies 22, and the three animation calls supply 18, 8, and 10. These are stored call arguments. Their units, activation frequency, and wall-clock duration remain unverified.

The executable's variable and function registration records resolve the state accesses and audio calls below. Instruction addresses are PE virtual addresses for the hashed executable above. The equations describe selected native branches.

| Path | Static observation | Instruction addresses |
| --- | --- | --- |
| Screen freeze | When `obj_master` exists and its `freeze_timer` is inactive, `screen_freeze` sets the timer to the requested value times `hitpause_scaler` and clears `freeze_spd`. The bullet step has a separate path that writes `2 × hitpause_scaler` to the same timer after a shake call. | `0x0054a0f8`, `0x0054a14a`, `0x0054a27f`, `0x0054a2c3`, `0x00f64428`, `0x00f6447c` |
| Slash hit stop | The accepted enemy slash path reaches `slash_hit`, which writes `19 × hitpause_scaler` directly to `obj_master.freeze_timer` and sets `freeze_spd` to zero. The initializer sets the scaler to 1, and the options menu can copy its hit-pause control value into that scaler. | `0x005c25da`, `0x0048db78`–`0x0048dc39`, `0x00a27e4a`–`0x00a27e72`, `0x016a45d0`–`0x016a45ef` |
| Freeze precedence | The master step sets the shared `fr` value to zero and subtracts one from `freeze_timer` on its positive-timer branch. It reaches the branch that uses the `slowdown` value after the timer is inactive, subject to the other stage checks. This shows how the code handles the two effects together. | `0x00e0e555`, `0x00e0e6a5`, `0x00e10396`, `0x00e1048a`, `0x00e105da` |
| Actor, projectile, and particles | The player adds `fr` to `master_timer` and the bullet adds `fr` to `alive_time`. The movement and scale terms below use the same shared rate. | `0x01371e60`, `0x01371e6a`, `0x00f5f060` |
| Music and effects | A music step branch passes `1 − 0.6 × (1 − slowdown) / 0.9` to `audio_sound_pitch` for `current_song`. This evaluates to 1 at a slowdown value of 1 and 0.4 at 0.1. There is also a pitch override branch. The music step has separate gain calls. The effect cue path reaches `audio_play_sound`, and the two slowdown cues use that effect path. | `0x00e4b77f`–`0x00e4b88b`, `0x00e4acf4`, `0x00e48172`, `0x006013a3` |

Justin Stander described the soundtrack slowing with the player's perception and changing when the character removes an earpiece. The code and interview establish a soundtrack response alongside separate effect cues. The capture-free review leaves filtering and the relative levels of consecutive effects over music open. [Justin Stander interview](https://www.gamerevolution.com/originals/520685-katana-zero-interview)

The moving-ground routine has two direct call sites for the motion-trail creator. The airborne, attack, roll, and air-dodge routines have one each. The creator checks `new_frame` before spawning a trail. One initialization branch copies the actor's `motion_alpha` into the trail. The trail step subtracts 0.1 from `alpha` and requests instance removal at zero or below. These observations establish a spawn gate and an opacity curve. The intervals between visible trail poses still depend on the action and the scene. The bullet draw event calls both a circle routine and a width-controlled line routine, in addition to the default sprite assigned in the object table.

### Slowdown and return to normal speed

The ordinary branches of `player_bullettime_check` use the shared `slowdown` value and its change per call, `slow_sp`. While bullet time is active with the override off, each call above 0.15 discards any positive change, subtracts 0.02 from the change, and adds it to the current speed. At or below the threshold the branch sets the speed to 0.15 and the change to zero. When bullet time is inactive, each call below 1 discards any negative change, adds 0.005 to the change, and adds it to the current speed. At or above that threshold it sets the speed to 1 and the change to zero. Comparisons use a tolerance of `1e-10`. The thresholds are checked before the addition, so a single update can pass either threshold.

| Branch and initial speed | Computed speed after selected consecutive calls | Native anchors |
| --- | --- | --- |
| Engage from 1 with zero change | Call 1 → 0.98, 5 → 0.70, 8 → 0.28, 9 → 0.10, 10 → 0.15 | `0x00439fe4`, `0x0043a090`–`0x0043a0d4`, `0x0043a0e3`–`0x0043a1b8` |
| Release from 0.15 with zero change | Call 1 → 0.155, 10 → 0.425, 17 → 0.915, 18 → 1.005, 19 → 1 | `0x0043a432`–`0x0043a52b`, `0x0043a53d`–`0x0043a636` |

The values replay the two arithmetic branches independently from the stated initial conditions. They are script-call counts. A release handled within an otherwise active call can reach both branches, and the master step can set the effective rate `fr` to zero independently. Displayed frames and elapsed time depend on the executed event sequence.

### Time rates by subsystem

The table compares individual horizontal position additions and the spark's scale decrement at the same effective rate. The position columns are fractions of the current horizontal velocity `hsp`. The player entry uses one of two physics substeps, the projectile entry uses its pre-contact movement addition, and the dust entry uses its default `fr_scale` of 1. The result is a like-for-like rate comparison with velocity held fixed. Collision and friction can change the velocity used by later additions.

| Native operation | Update term | At `fr = 1` | At `fr = 0.15` | At `fr = 0` | Native anchors |
| --- | --- | ---: | ---: | ---: | --- |
| Player horizontal position | `hsp × fr / 2` | 0.5 | 0.075 | 0 | `0x013723a8`, `0x00490fdf`, `0x00498e09`–`0x00498e97` |
| Bullet horizontal position | `hsp × fr / 2` | 0.5 | 0.075 | 0 | `0x00f5ea91`, `0x00f5fd7c`–`0x00f5fe1b` |
| Dust horizontal position | `hsp × fr × fr_scale` | 1 | 0.15 | 0 | `0x012cf577`–`0x012cf5b7`, `0x012cf93d`, `0x012d00cc`–`0x012d0131` |
| Spark scale decrease | `0.1 × fr` | 0.1 | 0.015 | 0 | `0x0133af5b`–`0x0133afa0` |

The HUD reads both `slowdown` and `fr`. One drawing branch sets its display index to 1 when `slowdown` is below 1. The hidden-icon animation adds `0.05 × fr` to its index when the corresponding drawing flag is active. That increment goes from 0.05 at full rate to 0.0075 at the steady slowdown rate of 0.15, and to zero during a rate freeze. The camera's directional shake advances by `speed / 3` on an active camera update, with fixed speed decrements. Its integration term has no `fr` operand. The music branch reads `slowdown`, giving a pitch multiplier of approximately 0.433 at 0.15. A freeze of `fr` alone contributes no change to that multiplier. [GameMaker step events](https://manual.gamemaker.io/lts/en/The_Asset_Editors/Object_Properties/Object_Events.htm) · [GameMaker pitch multiplier](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Asset_Management/Audio/audio_sound_pitch.htm)

| Evidence | Native anchors |
| --- | --- |
| HUD slowdown threshold and scaled hidden-icon index | `0x00ecc7d0`, `0x00ece44c`–`0x00ece4ee`, `0x00eccb0f`, `0x00ed83d8`–`0x00ed840e` |
| Camera integration and fixed speed decrements | `0x00e9bb10`–`0x00e9bb40`, `0x00e9bbf4`–`0x00e9bc73` |
| Music pitch call | `0x00e4b77f`–`0x00e4b88b` |

### Slowdown overlay during published action

The slowdown overlay draws a black rectangle at opacity `1 − slowdown` when the shared slowdown value falls below 1 by more than the comparison tolerance. The draw routine reads `slowdown` directly. The master step can independently set `fr` to zero, so the overlay can remain active while the rate passed to movement is frozen. The slowdown read, threshold, alpha, and rectangle call are at `0x01702a80`, `0x01702b5c`–`0x01702b78`, `0x01702b89`–`0x01702bce`, and `0x01702d0f`.

A published gameplay clip credited to Justin Stander contains 264 frames at 421 × 237, each with an 80 ms delay, in the April 2022 GIF edit. On frames 21–22 (1.680–1.760 s), median 8-bit luma falls from 15.12 to 3.08 across each of four upper-wall patches. The wall remains dark at frame 24 (1.920 s), when a bright trail and red impact appear on the right. In a later dark passage, the cyan character mask stays in the same screen region on frames 224–225 (17.920–18.000 s). The two unshifted masks have a 0.737 intersection-over-union score. The right-wall patch also registers zero shift over the pair. These are impact and pose observations during visible slowdown. With 80 ms between samples and no timer overlay, the clip leaves the exact presence and duration of a freeze at either impact unresolved. [Published gameplay clip and attribution](https://en.wikipedia.org/wiki/File:Katana_Zero_Gameplay.gif)

Luma uses `(54R + 183G + 19B) / 256`. The half-open wall patches in source pixels are `(15,20)–(65,49)`, `(95,23)–(150,48)`, `(230,24)–(290,52)`, and `(315,20)–(385,60)`. The character mask uses `R < 120`, `G >= 110`, `B >= 140`, `G − R >= 42`, and `B − R >= 62` within `(248,130)–(301,157)`. The right-wall patch `(348,96)–(392,129)` is registered by minimum absolute RGB difference within an 8 px horizontal and 4 px vertical search. The GIF has SHA-256 `31dc0c894cd08bc52336ca6e9a2469c6e469e9a5b937ebe980cb5f1ab35f2c4d`.

The GameSpot recording shows a sword clash while the hotel scene is dark and the music is pitched down. An orange arc meets the cyan swing, yellow sparks appear, and the mix matches the first 370 ms of the pitch-adjusted cue 48 (`sound_swordclash`) at 149.859 s, correlation 0.524 at a fitted pitch of 0.265. The 180 ms and 290 ms templates give the same alignment. The installed deadly-slash collision branch requests the same cue and writes `10 × hitpause_scaler` to the master's `freeze_timer`. The sound call, cue table, and timer write are at `0x013863c7`, `0x01b87d98`, and `0x01386492`–`0x013864fe`. [GameSpot playthrough at 2:29](https://www.youtube.com/watch?v=s6ITclZZhTc&t=149s) · [Public HLS rendition](https://cdn.jwplayer.com/manifests/j2fAQf05.m3u8)

From 149.896 to 149.979 s, the runner's white streak and the guard's red marker each span about one source pixel horizontally after registering the camera. The presentation timestamps are from the 960 × 540 H.264 rendition. Two wall patches agree on the camera translation throughout the sampled hold, despite horizontal shake from −5 to +7 px. At 150.179 s the guard marker is about 13 px farther right and the room remains dark. The observations establish a clash-associated hold during slowdown. The installed branch predicts ten zero-rate updates at a scaler of 1. The Switch recording leaves its configured scaler and exact internal timer values unknown.

Registration minimizes mean-centered grayscale squared error in the half-open patches `(335,242)–(404,303)` and `(713,245)–(800,319)`. The streak centroid uses pixels with all three channels above 210 in `(280,341)–(359,378)`. The guard-marker centroid uses `R > 150`, `G < 85`, and `B < 85` in `(406,330)–(447,365)`.

### Visible hit stop

From the default slash timer of 19, the master's positive-timer branch contributes 19 updates with zero effective rate if the timer counts down uninterrupted. At the stored 60 FPS target that corresponds to about 317 ms. The configured scaler, an intervening timer write, and presentation cadence can change the observed hold.

In the room 11 approach strike, frames 229 and 230 report identical player coordinates and velocities while the guard changes to the bright recoil silhouette. In the close strike, the player x coordinates on frames 259–262 are 1336.6125, 1348.4121, 1348.4121, and 1359.6118. The player y coordinate also repeats at 260–261. The motion holds for one sampled interval and resumes in the next sample. Both repeated pairs span one delivered 60 FPS interval, about 16.7 ms. The game-clock overlay advances 16.924 ms on the approach pair and 15.826 ms on the close pair. The filmed build, active scaler, and timer values are unknown. [Published hit-stop samples](https://www.youtube.com/watch?v=8C-fcKC_4yI&t=4s)

### Ground run entry and stop pose

On an unobstructed rightward input from idle, the idle routine sets state 1, direction +1, delay 10, and horizontal speed 0.5. The player input calls the moving-ground routine after the idle routine in the same update. While the delay is positive and the direction stays held, the moving-ground routine subtracts `fr` from the delay and adds `0.05 × fr` to horizontal speed. The player step calls physics after input. With `fr = 1` and no other velocity changes, the two flat-ground position additions each use half the resulting speed. The first accepted update therefore contributes +0.55 world units. At the tenth update the delay reaches zero and the one-shot push adds `max_hsp − 2` to the speed. The running branch adds `0.5 × fr` on subsequent held updates.

On release from rightward movement, the moving-ground routine clears the delay and subtracts `0.5 × fr` from speed before physics integrates position. A speed below zero by more than the comparison tolerance clears both the horizontal speed and the moving state. The table replays the flat-ground input and position terms at full rate. The release example starts at speed 4. Both examples assume no collision, slopes, or external momentum.

| Update | Entry speed | Entry displacement (cumulative) | Release speed | Release displacement (cumulative) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.55 | 0.55 | 3.50 | 3.50 |
| 3 | 0.65 | 1.80 | 2.50 | 9.00 |
| 6 | 0.80 | 4.05 | 1.00 | 13.50 |
| 9 | 0.95 | 6.75 | 0.00 | 14.00 |

The example release reaches zero speed on update 8 and returns to idle on update 9. These are model updates and world-coordinate amounts. The trailer samples below measure screen-space movement on its presentation clock.

The unarmed sprite setup assigns entry resource 152 and stop resource 151 to `sprite_prerun` and `sprite_postrun`. A ground movement branch arms `post_run`. The animation selects the assigned stop sprite when its post-run conditions pass, starts it with an animation speed of 0.3, and clears the post-run flag on completion. The code also selects the entry sprite on the pre-run branch, with speed arguments 0.30 and 0.335 in the two paths.

On a sprite change, the animation helper starts the index and its accumulator at zero. The advance routine adds `animation_speed × fr` per call. When it passes 1, it resets the accumulator to zero and advances one cel. The five-cel stop sequence reaches completion on call 20 with `fr = 1`. Each cel occupies four clock calls, including the final pose. At a constant `fr = 0.15`, each cel takes 23 calls and the sequence reaches completion on call 115. These counts describe uninterrupted playback from the moment the sprite is selected. Display cadence and player actions can change how long the stop pose is visible.

| Evidence | Native anchors |
| --- | --- |
| Rightward start, input order, and physics call | `0x0042244c`–`0x0042256e`, `0x0047d89b`, `0x0047d913`, `0x01371c46`, `0x013723a8` |
| Delay countdown, acceleration, and transition to running | `0x004252a3`–`0x00425318`, `0x004255ca`–`0x00425660`, `0x00425a38`–`0x00425a58`, `0x00425bf2`–`0x00425c14` |
| Release, zero-speed clamp, and idle state | `0x00425131`–`0x0042518d`, `0x0042572f`–`0x00425762`, `0x0042581a`–`0x004258de` |
| Unarmed entry and stop sprite IDs | `0x01376828`–`0x01376836`, `0x013768d8`–`0x013768e6` |
| Post-run flag, stop launch, and clear after completion | `0x00425031`–`0x0042503f`, `0x004a7297`–`0x004a72d9`, `0x004a72f7`–`0x004a73d4` |
| Entry sprite and playback speed arguments | `0x004a7c75`, `0x004a7cdf`, `0x004a7d58`, `0x004a7d9b`, `0x004a7ddd` |
| Animation setup, advance, and completion | `0x00421634`–`0x004216d2`, `0x004217cb`–`0x004217ee`, `0x00421a1f`–`0x00421a3a`, `0x00421bba`–`0x00421d3b` |

### Ground roll and impact recovery

The ground roll uses state 8. The unarmed setup assigns the seven-cel sprite 157 (`spr_player_nosword_roll`), which the state 8 animation requests at speed 0.5. From a fresh selection, the animation clock advances after three calls per cel at `fr = 1` and 14 calls per cel at a constant `fr = 0.15`. The finish flag is available after 21 or 98 calls, respectively, with uninterrupted playback. The normal recovery branch checks both the finish flag and the current roll sprite. With its other input conditions satisfied, the branch returns to state 7 with crouch held or state 1 when crouch is released. State 7 can select the crouch pose. The published room 10 run shows separate transitions into jump preparation and attack. State 73 uses a separate wall-jump sprite. A projectile damage branch in `player_hurt` skips damage in states 8 and 73.

On the flat movement branch, physics sets ground-roll friction to 0.5 and applies `frict × fr × timestep` toward zero before integrating position. At `fr = 1`, the two substeps reduce the launch speed magnitude from 16.5 by 0.25 each. Each substep then moves by half the updated speed. The model predicts 16.125, 15.625, 15.125, and 14.625 world units in the first four complete updates. This matches the `149–153` room 10 samples below. The simulated speed after those updates is 16.0, 15.5, 15.0, and 14.5. Slopes, momentum, and collision can change the trajectory.

The player ragdoll routine calls shared ragdoll physics. On its wall-contact branch, the routine restores the saved horizontal speed with opposite sign and 25% of its magnitude. A floor-contact branch applies the same operation to vertical speed with 50% of the magnitude when the saved vertical speed passes its threshold. The player ragdoll also has a ground-contact path that calls screen shake and a positional sound. These are branch-specific responses in the installed build. The first visible bounce and cue timing remain unmeasured.

| Evidence | Instruction addresses |
| --- | --- |
| Roll and alternate poses, animation-end check, recovery state writes | `0x004abf2e`, `0x004ac06a`, `0x004aab5a`, `0x0046518b`–`0x00465244`, `0x00466118`, `0x00466240` |
| Unarmed roll resource and selected speed | `0x013769e0`–`0x013769ee`, `0x004ac087`–`0x004ac0d0`, speed at `0x01cab5c0` |
| Ground-roll friction, position integration, projectile exclusions | `0x00494133`–`0x0049423d`, `0x004943e9`–`0x0049440f`, `0x00498e09`–`0x00498e97`, `0x00482412`, `0x00482499` |
| Wall and floor recoil, ground contact cues | `0x004a32a8`, `0x004d6d82`–`0x004d6e8b`, `0x004d6f87`–`0x004d70e5`, `0x004a39b8`, `0x004a3aa1`, `0x004a3ba2` |
| Trail spawn gate, initial opacity, per-step fade and removal | `0x00523c3c`–`0x00523d06`, `0x00524209`–`0x00524251`, `0x0131c375`–`0x0131c407` |

### Projectile reflection and action cues

A native bullet event checks `player_bullet` and `can_reverse`, then tests overlap with object 509 (`obj_slash`) through `place_meeting`. A successful branch calls positional sound 80 and spawns sparks, negates both projectile velocity components, creates `obj_bulletspark_reflect`, sets `player_bullet` to 1, and requests screen shake. The 180° reversal and feedback requests occur in the same event. Audio playback and screen presentation have their own timing. [GameMaker `place_meeting`](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Movement_And_Collisions/Collisions/place_meeting.htm)

| Evidence | Instruction addresses |
| --- | --- |
| Eligibility and slash overlap | `0x00f65115`–`0x00f652f5` |
| Sound and particle creation | `0x00f65742`, `0x00f659df` |
| Reversal, reflection spark, ownership, and camera cue | `0x00f65ef5`, `0x00f65f81`, `0x00f661b9`, `0x00f66594`, `0x00f667c0` |
| Ground-roll, air-dodge, and death cue lookups | `0x00464831`, `0x004648c5`, `0x0046701b`, `0x004670a4`, `0x0048bd46` |

Ground roll and air dodge each select between cues 76 and 77. The bullet reflection uses cue 80, and the death path uses cue 49. The WAVs are 16-bit PCM at 44.1 kHz. Spectral values use 1,024-sample Hann windows with 50% overlap and add channel powers before averaging. Onset marks the first 5 ms block whose power is within 30 dB of that file's strongest 5 ms block. These figures describe the embedded clips. The timing and relative levels in the delivered mix remain open.

| Cue | Channels | Duration (ms) | Spectral centroid (Hz) | Power at or above 4 kHz | Onset (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 76 `sound_player_roll` | 2 | 1,108.3 | 4,927 | 43.28% | 0 |
| 77 `sound_player_roll_real` | 2 | 549.6 | 372 | 0.03% | 10 |
| 80 `sound_slash_bullet` | 1 | 1,001.3 | 3,659 | 24.46% | 5 |
| 49 `sound_playerdie` | 1 | 2,612.4 | 1,513 | 3.41% | 5 |

### Run-up and foot-contact sound

The held-direction run-up requests cue 86 (`sound_player_prerun`) when the delay reaches zero, before adding the one-shot push to the horizontal speed. The right and left call sites pass the same cue and a second argument of 0.1. In the full-rate rightward entry model, the first displacement occurs on update 1 and the sound request on update 10. That is nine update intervals, or 150 ms at the stored 60 FPS target. The mono sample is 430.6 ms long and first reaches the −30 dB onset threshold at about 50 ms within the file.

The running animation requests a footstep at cel indices 3 and 8 when its animation accumulator is within tolerance of zero. It advances the accumulator by `0.000001` after a request. The regular player branch selects among cues 422–425. Their durations are 146–159 ms and their within-file onsets are 5–10 ms by the same threshold. The running speeds 0.325 and 0.33 each take four animation clock updates per cel at `fr = 1`, placing the two requests 20 updates apart during uninterrupted playback. These intervals describe scheduled requests and sample starts. An early search around the publisher's corridor retry found no strong run-up match. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

Two leftward runs in GameSpot's hotel playthrough contain both the run-up cue and a subsequent footstep waveform. The first passes the lit window and the second reaches the elevator. A coarse search over the public mix found both events, then a local search compared normalized first differences of 12 kHz mono audio with pitch increments of 0.001. The onset times add the first fitted 5 ms block within 30 dB of each template's peak energy to its alignment time. The reported footstep is the first strong match after the run-up in each window. [GameSpot playthrough](https://www.gamespot.com/videos/5-fast-frantic-minutes-of-katana-zero-on-nintendo/2300-6448984/) · [Public HLS rendition](https://cdn.jwplayer.com/manifests/j2fAQf05.m3u8)

| Run | Run-up onset and correlation | Footstep onset and correlation | Onset interval |
| --- | --- | --- | --- |
| Lit window | 258.120 s · 0.893, cue 86 | 258.403 s · 0.947, cue 423 | about 282 ms |
| Elevator | 262.132 s · 0.881, cue 86 | 262.475 s · 0.997, cue 425 | about 343 ms |

| Evidence | Native anchors |
| --- | --- |
| Run-up sound requests and paired arguments | `0x00425af9`–`0x00425b3a`, `0x00426a5a`–`0x00426a9b`, lookups at `0x01caa3b8` and `0x01caa3c8` |
| Running playback speeds and footstep cel checks | `0x004a7a74`–`0x004a7b00`, `0x004a7b96`–`0x004a8185`, `0x004a8218`–`0x004a859b` |
| Accumulator increment and regular-player cue list | `0x004a8218`, `0x004a863c`, table at `0x01b5a8f4` |

### Air dodge displacement

The installed build's player constructor sets `roll_delay` to 3 and `roll_spd` to 16.5. The airborne roll-input branch enters state 28 with `delay = 2 × roll_delay`. In `player_airdodge`, the positive-delay branch zeroes horizontal and vertical speed and arms a trigger. That timer subtracts `2 × fr` on each update. After the delay expires, the trigger sets horizontal speed to twice the roll speed with the facing sign, giving a magnitude of 33 with the constructor defaults. The first movement update in a model with `fr = 1` follows three air-dodge updates that count the delay down from 6 to 0. Once the timer is negative, the branch can emit a trail and clears both speeds when sprite 25 (`spr_airdodge`) reports animation completion.

The player step supplies two physics substeps, and the physics routine sets `timestep` to their reciprocal. A horizontal movement branch that passes the slope, state, and movement checks adds `hsp × fr × timestep` to `x`. For an active dodge with unchanged default speed, that term contributes ±16.5 world coordinate units per substep at `fr = 1` or ±8.25 at `fr = 0.5`. These are predictions for the identified branch. A full trajectory would also need the animation completion step, collision results, and actual speed and frame scale in the room.

The air-dodge animation branch selects the five-cel sprite with `animation_speed = 0.5`. The animation clock therefore reaches the completion flag after 15 consecutive calls at `fr = 1` from a fresh sprite selection. The separate input routine consumes that flag on the negative-delay path. This sets the animation endpoint for a model of the dodge. The public footage below supplies an observed screen-space trajectory through a hazard with room-world coordinates and the effective rate unmeasured.

| Evidence | Instruction addresses |
| --- | --- |
| Constructor defaults and airborne entry | `0x013710b1`, `0x01370e74`, `0x004388d3`, `0x00438955` |
| Direction, trail, and terminal speed reset | `0x0046716b`, `0x00467237`, `0x004675cd`, `0x00467340`, `0x00467402`, `0x00467480`, `0x004674d9` |
| Delay clock and physics displacement | `0x00467500`, `0x0046750c`, `0x013723a8`, `0x00490fdf`, `0x00498e09`–`0x00498e97` |
| Animation selection and parameters | `0x004ac11f`–`0x004ac1e8`, pointer table at `0x01b5a928`, `0x013742be` |

### Air-dodge afterimages

At full rate the first air-dodge update starts with a delay of 6 and lowers it by 2. Updates 1–3 hold the actor still on that branch. Update 4 begins at zero, launches the actor and skips trail creation. Update 5 is the first with a negative delay and attempts to spawn a trail before the next physics update. The creator places the trail at the actor's current coordinates and copies the animation index. Stable full-rate updates pass the spawn gate each time. Consecutive spawn positions are one movement update apart. For the unobstructed, unchanged launch-speed term, that is 33 world units from the two 16.5-unit substeps.

The spawn gate passes when `new_frame > 0.5`. On the ordinary master path, the gate value subtracts the effective rate and resets to 1 at zero or below. A value starting at 1 first loses 0.0001 before rate subtraction. At a steady rate of 0.5 this passes every second update after a reset. At 0.15 it passes four successive updates out of seven, counting the reset update. Trail opacity falls by 0.1 on each trail step. The removal threshold is effectively zero, so a trail initialized at alpha 1 lasts ten such steps on the fade branch. These results describe creation and fade timing in the identified branches.

| Evidence | Instruction addresses |
| --- | --- |
| Air-dodge gate and trail request | `0x004672a5`–`0x00467340` |
| Gate decrement and reset | `0x00e0ef2f`–`0x00e0ef91`, `0x00e0efbf`–`0x00e0f094` |
| Spawn threshold, position, and animation index | `0x00523c3c`–`0x00523d06`, `0x0052408c`–`0x005240d7` |
| Trail default alpha, fade, and removal | `0x0131bf1c`–`0x0131bf2a`, `0x0131c375`–`0x0131c407` |

### Failure playback and room restart

The player death handler can set `was_killed`. A separate path calls the death cue and writes state 16. The recording controller's rewind startup creates `obj_rewind` and requests cue 271, `sound_rewind`. The packaged cue lasts 958 ms at 44.1 kHz mono. The rewind object supplies wave amount, distortion, and speed to the draw shader.

The controller stores camera coordinates alongside the recorded frames and looks up those coordinates by playback frame while drawing the rewind. On its reverse playback branch, it increments `rewind_accel` by 0.007, adds `max(0.1, rewind_accel)` to the playback speed, subtracts that speed from the playback counter, and rounds the counter for the frame index. When the cursor reaches the start, or the skip branch qualifies, it calls `room_goto` with the current room. GameMaker applies the room change after that event. [GameMaker `room_goto`](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Asset_Management/Rooms/room_goto.htm)

A newly created player starts in state 0 with both velocity components zero. The player step skips its input call while a pause object or the restart blink object exists. The ordinary live-player branch calls the input routine in the first player step that passes those checks. On flat ground a held direction can then produce displacement within that same step. This establishes the input gate and the response after it opens. The first visible floor without distortion is frame 784 in the release-date trailer. Movement registers by frame 785, 35 delivered intervals after the first failure distortion. The footage leaves the exact native update on which the input gate opened unknown. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

The blink constructor starts with offset and speed zero, loop count zero, and distortion 5. With the fighting flag set it starts at loop 2 and distortion 110. While the loop count is below 3, the draw event adds 5 distortion and advances the offset by 0.1. Passing 1 by more than `1e-10` increments the loop count and subtracts 1 from the offset. The next phase adds the current speed to distortion, increases speed by 5, and removes the blink when distortion passes 600. Replaying these branches gives removal after 45 draw calls in the ordinary initialization and 25 in the fighting initialization. At one draw per step and 60 FPS, the modeled blink intervals are about 750 ms and 417 ms. These counts start with creation of the blink and assume uninterrupted draws and a valid shader path. A transition can suspend progression, and a separate branch removes the effect early when its draw prerequisites fail. Once the blink is gone, the next eligible player step can process input. The published retry gives a separate visible failure-to-movement interval of about 1.167 s. [GameMaker instance removal](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Asset_Management/Instances/instance_destroy.htm)

| Evidence | Instruction addresses |
| --- | --- |
| Death flag, death cue, and state write | `0x0048b223`, `0x0048bd46`, `0x0048bd9b` |
| Rewind object, start cue, and shader updates | `0x00e675ed`, `0x00e677bc`, `0x0160cada`–`0x0160cbe9` |
| Stored camera coordinates and rewind lookups | `0x00e64a0e`–`0x00e64bea`, `0x00e7cd5d`–`0x00e7ce88` |
| Acceleration, playback cursor, and room re-entry request | `0x00e7cf1e`–`0x00e7d0b1`, `0x00e700c8`, `0x00e701ce`, `0x00e702b4` |
| New player state and velocities | `0x0136da5b`–`0x0136da69`, `0x0136d063`–`0x0136d0c9` |
| Player input bypass for object IDs 247 (`obj_pause`) and 904 (`obj_blink`), then live input call | `0x01371a1f`–`0x01371a4a`, `0x01371c46` |
| Blink defaults, transition check, loop, and removal | `0x0160531e`–`0x016058ef`, `0x01605e8f`–`0x01605e9e`, `0x01606431`–`0x01606865`, `0x01606a2b`, `0x01606c78` |

Two consecutive retries of the same hotel room in GameSpot's playthrough show the full death, retry prompt, rewind, room re-entry, and resumed control. Waveform matches identify the death and rewind cues against the installed audio. The first clear room sample is the first with both fixed background patches within two 8-bit RGB levels of the later settled image by mean absolute difference. The first measurable input response is the onscreen `ZR` prompt moving left by more than 1 px from its stationary center and continuing left as Zero runs. The background patches stay aligned across that response. [GameSpot playthrough at 4:53](https://www.youtube.com/watch?v=s6ITclZZhTc&t=293s) · [Public HLS rendition](https://cdn.jwplayer.com/manifests/j2fAQf05.m3u8)

| Retry | Death cue onset | Rewind cue onset | First clear sample | First measurable leftward response | Rewind to response |
| --- | --- | --- | --- | --- | --- |
| First | 293.330 s | 294.512 s | 296.063 s | 296.129 s | 1.618 s |
| Second | 297.453 s | 298.214 s | 299.579 s | 299.679 s | 1.465 s |

The visible response follows the clear image by 67 ms and 100 ms. The corresponding total death-to-response intervals are 2.799 s and 2.226 s. The background patches are `(766,307)–(805,343)` and `(920,323)–(954,343)` in the 960 × 540 rendition. The prompt center uses pixels with all three channels above 196 in `(787,244)–(893,287)`. The table measures the filmed recovery of control. The installed code identifies the first input-eligible step after the gate clears. The recording leaves controller input timestamps and the first eligible update before the observed movement unknown.

### Camera response

The bullet-hit and slash-hit routines request directional shake with magnitudes 40 and 50. When a camera exists and its current directional shake speed is below the request, the setter adds 180° to the supplied impact direction. For a camera shake preference `p`, it uses `s = min(p, 1)`, initial offset `s`, and initial speed `magnitude × s / 3`. The common shake routine also receives the requested magnitude.

On each active camera update, the directional term adds `speed / 3` to its offset. It then subtracts 1.5 from nonnegative speed or 0.5 from negative speed. The camera projects the updated offset onto the reversed direction and adds that vector to the other shake offsets. If the offset has dropped to zero or below, the next update clears it and both directional components. A pause object skips the active update. The computed sequences below assume an isolated impulse and uninterrupted updates. They describe the camera position term in world units. [GameMaker horizontal projection](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Maths_And_Numbers/Angles_And_Distance/lengthdir_x.htm) · [GameMaker vertical projection](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Maths_And_Numbers/Angles_And_Distance/lengthdir_y.htm)

| Impulse | Shake preference | Offset after first update | Peak offset and update | First cleared update |
| --- | ---: | ---: | ---: | ---: |
| Bullet hit | 1.0 | 5.44 | 23.00 at 9 | 27 |
| Slash hit | 1.0 | 6.56 | 34.67 at 12 | 32 |
| Bullet hit | 0.5 | 2.72 | 6.61 at 5 | 14 |

The pointer look-around branch calculates a distance term from the center-to-pointer distance divided by five and capped at 100 world units. The camera target branch projects that term using the stored pointer direction and rounds the target coordinates. The horizontal smoothing path rounds the current `final_x`, compares it with `new_x`, and moves toward the target by one fifth of the absolute gap. Equal rounded coordinates require no correction on this path. An integer gap of one world unit gives a 0.2-unit internal correction. Locks, room edges, and special camera modes have separate rules, and the renderer determines when a fractional change becomes visible. [GameMaker rounding](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Maths_And_Numbers/Number_Functions/round.htm)

| Evidence | Instruction addresses |
| --- | --- |
| Bullet and slash direction cues | `0x0048f2fb`, `0x0048dd64` |
| Directional shake start, scale, and direction | `0x00549905`, `0x00549a18`–`0x00549bf9` |
| Offset integration, speed changes, projection, and position | `0x00e9b98d`–`0x00e9bea5`, `0x00ea3c47`–`0x00ea3d86` |
| Pointer distance cap, projected target, and smoothing | `0x00e9fd8b`, `0x00e9fedf`–`0x00e9ff40`, `0x00ea0d18`, `0x00ea0eb5`, `0x00ea29a2`–`0x00ea29e1`, `0x00ea2b69`–`0x00ea2df1` |

### Packaged motion and audio assets

The `SCPT` directory has 587 script names with distinct code IDs, including `player_attack`, `player_rolling`, `player_airdodge`, `player_animation`, `screen_shake`, `screen_freeze`, and `play_sound_materialbounce`. The `SPRT` table stores separate unarmed running clips. The following values use the stored playback rate and frame count. `GEN8` declares 60 FPS and all 193 room speed fields read zero. The nominal lengths for the two game-step clips use that 60 FPS setting. Gameplay can override playback or leave a clip before it finishes. [Sprite fields](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleSprite.cs#L551) · [General settings](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleGeneralInfo.cs#L596)

| Unarmed clip | Frames | Stored rate | Nominal asset length | Canvas and origin, in pixels |
| --- | --- | --- | --- | --- |
| Idle | 11 | 15 FPS | 733 ms | 36 × 35 at (18, 35) |
| Run entry | 4 | 15 FPS | 267 ms | 44 × 32 at (22, 32) |
| Run loop | 10 | 15 FPS | 667 ms | 44 × 32 at (22, 32) |
| Run exit | 5 | 15 FPS | 333 ms | 52 × 36 at (26, 36) |
| Roll | 7 | 1 frame per game step | 117 ms at 60 steps/s | 48 × 33 at (24, 33) |
| Jump | 4 | 1 frame per game step | 67 ms at 60 steps/s | 32 × 42 at (16, 42) |

The six origins sit at the center of the bottom edge. Their frame texture rectangles preserve that bottom edge across all 41 cels. [Texture page fields](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleTexturePageItem.cs#L97)

The object table also separates projectile and contact artwork from their default masks. The bullet resource is 34 × 2 pixels at pivot (0, 1). Its mask resource is 10 × 2 at pivot (10, 1). The slash resource has five 106 × 32 cels at one frame per game step, or a nominal 83 ms. Its default mask uses two 190 × 180 cels with texture rectangles 100–107 pixels wide. These are stored artwork and mask dimensions. The rendered projectile length, contact angle, screen coverage, and world-space trajectory still depend on runtime transforms. [Object sprite and mask fields](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleGameObject.cs)

The air-dodge sprite has five 46 × 40 cels at one frame per game step. The unarmed hurt assets separate flight entry, flight loop, ground contact, and recovery into 2, 4, 6, and 9 cels at the same stored rate. The bottom edges of their texture rectangles align to their pivots. The base recovery sprite also has nine cels and uses a stored rate of half a frame per step. Those records give the possible poses and nominal asset lengths. Input recovery and the direction and distance of displacement remain runtime questions.

A silhouette pass measured 96 cels across 13 movement and recovery clips. It aligned each atlas rectangle to its sprite pivot and counted pixels with alpha of at least 128 out of 255. Adjacent overlap is the intersection of two masks divided by their union. The bottom row is the last visible row relative to the pivot. These are asset measurements. Ground contact and foot sliding require the actor's world transform. [Atlas rectangles and offsets](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleTexturePageItem.cs#L97)

| Clip | Cels | Visible width × height ranges (px) | Adjacent overlap | Bottom row (px) |
| --- | ---: | --- | --- | --- |
| Unarmed idle | 11 | 31–32 × 33–35 | 87–99% | −1 |
| Unarmed run entry | 4 | 24–35 × 28–32 | 49–57% | −2 to −1 |
| Unarmed run loop | 10 | 36–39 × 27–32 | 48–65% | −5 to −1 |
| Unarmed run exit | 5 | 22–34 × 28–35 | 58–82% | −1 |
| Unarmed roll | 7 | 31–43 × 21–26 | 37–50% | −1 |
| Unarmed jump | 4 | 25 × 42 | 78–83% | −1 |
| Air dodge | 5 | 29–41 × 29–35 | 45–100% | −6 to −4 |
| Unarmed hurt recovery | 9 | 34–49 × 22–46 | 21–64% | −15 to −1 |

All 13 sampled sprites use `(canvas width / 2, canvas height)` as their origin. Aligning the 96 cels at a fixed drawing position gives zero pivot displacement for every cel and clip switch in this set. The lowest opaque row still moves with the pose. It stays one pixel above the pivot throughout the unarmed idle, roll, and run exit clips. It moves up as far as five pixels in the run loop and 15 pixels in hurt recovery. The unarmed recovery sequence goes from row −1 to −15 between adjacent cels, a 14 px change in the silhouette at the same anchor. [GameMaker sprite origin](https://manual.gamemaker.io/lts/en/The_Asset_Editors/Sprites.htm)

One player body draw path reads the animation index and actor coordinates independently. The coordinate arguments are converted to single precision and passed unchanged through that branch. The index is converted to an integer separately. The sampled pivot contribution is therefore zero at a fixed actor position, even though the outline can shift from one cel to the next. The published street sequence below also gives a six-frame visual check with a constant toe row after ground registration. [GameMaker sprite drawing](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Drawing/Sprites_And_Tiles/draw_sprite_ext.htm)

| Evidence | Native anchors |
| --- | --- |
| Animation index and actor coordinate reads | `0x004a48ee`, `0x004a4a0a`–`0x004a4a4d` |
| Coordinate arguments and separate frame index at the sprite draw | `0x004a4c4b`, `0x004a4c92`, `0x004a4d2a`–`0x004a4d6a` |

Of 193 rooms, 177 have an enabled view. In 168 of those, the view follows `obj_camera`. The stored horizontal and vertical follow borders are 640 × 360 pixels in 156 of those views and 639 × 360 in the other 12. The camera step has direct calls to controller and ground checks. A separate cutscene camera routine creates an instance, and the room transition routine creates a separate transition instance. These records identify the configured view and the code that can move it. The player's follow threshold and the framing before and after transitions remain unmeasured. [Room view fields](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleRoom.cs#L866)

The room files store 2,057 layers. A case-insensitive search for `foreground` or an `fg` prefix found 81 visible layers in 79 rooms. The stored depth is 200 for 74 of those layers, and all 2,057 stored horizontal and vertical layer speeds are zero. The scan records authored layer settings. Runtime occlusion and parallax can depend on drawing code. [Room layer fields](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleRoom.cs#L1409)

The 883 sound records use five groups. The default group has 510 entries, Ambience 44, Bosses 144, NPC 165, and Bikes 20. The two player-roll assets are 1,108 ms and 550 ms long at 44.1 kHz stereo. The rubble and glass bounce entries resolve to byte-identical 191 ms mono WAVs at 44.1 kHz. Their measured power-weighted spectral centroid is 3,380 Hz, using 1,024-sample Hann windows with 50% overlap. These figures describe embedded files. Event onset, runtime pitch, and mixing remain unmeasured. [Sound fields](https://github.com/UnderminersTeam/UndertaleModTool/blob/master/UndertaleModLib/Models/UndertaleSound.cs#L174)

The player time-manipulation check has two direct calls to the basic sound routine. Their first arguments resolve to sound table IDs 269 and 270, which are the engage and disengage cues. The source files are 2,993 ms and 935 ms long, both mono at 44.1 kHz. The clip measurements leave runtime filtering and the relative gain of those cues over music unmeasured.

The music path's coefficient is the double `0x3fe3333333333333` (0.6). The divide and multiply helpers reach `divsd` at `0x0042ae18` and `mulsd` at `0x00406ff5`. The ambient loop uses 0.8 as its divisor and passes `1 − 0.6 × (1 − slowdown) / 0.8`, giving 0.3625 at 0.15. One active sound-effects branch subtracts the same 0.6375 from its base pitch at 0.15. The pitch arguments establish separate behavior for music, loops, and effects. [GameMaker pitch multiplier](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Asset_Management/Audio/audio_sound_pitch.htm)

| Path | Instruction addresses |
| --- | --- |
| Music calculation and pitch call | `0x00e4b77f`–`0x00e4b88b` |
| Ambient loop calculation and pitch call | `0x016ca834`–`0x016ca940` |
| Active effect pitch adjustment | `0x00e21790`–`0x00e218a1` |

The GameSpot recording binds the slowdown cues to the music comparison. Waveform alignments place the engage cue at 149.477 s and the release cue at 150.578 s, near the visible darkening and brightening of the same room. The first 5 ms block within 30 dB of each cue's peak begins at approximately 149.532 s and 150.608 s. A separate fit against the installed `song_sneaky_driver.ogg` uses 220 ms stereo-difference windows at 24 kHz. The fit varies the source position and pitch and reports normalized correlation of first differences. [GameSpot playthrough](https://www.gamespot.com/videos/5-fast-frantic-minutes-of-katana-zero-on-nintendo/2300-6448984/) · [Public HLS rendition](https://cdn.jwplayer.com/manifests/j2fAQf05.m3u8)

| Video window start | Music source time | Fitted pitch | Correlation | Fitted gain at 100–350 Hz / 1.5–2.5 kHz |
| --- | --- | --- | --- | --- |
| 149.050 s | 72.379 s | 1.000 | 0.845 | −10.27 / −10.60 dB |
| 149.990 s | 73.073 s | 0.433 | 0.746 | −9.97 / −10.82 dB |
| 150.190 s | 73.160 s | 0.433 | 0.816 | −10.05 / −11.26 dB |
| 150.350 s | 73.229 s | 0.433 | 0.848 | −9.86 / −10.02 dB |
| 151.100 s | 73.738 s | 1.000 | 0.864 | −10.01 / −10.13 dB |

After pitch compensation, the 1.5–2.5 kHz band stays within 1.21 dB of the 100–350 Hz band across these samples, with source-to-mix spectral coherence of at least 0.848 in the upper band. Estimates above 2.5 kHz vary more during slowdown. The coherent band measurements show the pitch change with little additional frequency-selective attenuation in this mix. The effects, codec, and playback resampling all contribute to the delivered recording.

### Material clatter profiles

The material-bounce routine reads `material` at `0x0050d9c7`, starts with sound table ID 229, and evaluates ordered comparisons for codes 1–6 before calling `play_sound_ext` at `0x0050e3b1`. Each matched branch passes three sound IDs to the selection helper. Two independent comparisons use code 5, and the later wood branch replaces the earlier rock selection for that code. The table records both branches so the stored rock samples remain distinguishable from the effective code-5 sound. The default remains available when none of the comparisons match.

All 22 source WAVs are mono at 44.1 kHz. Length uses the stored PCM sample count. Spectral centroids and the energy fraction at or above 4 kHz use 1,024-sample Hann windows with 50% overlap. Ranges are across the source variants. Playback pitch and gain can change what is heard in a scene.

| Material code | Source family and sound table IDs | Length (ms) | Spectral centroid (Hz) | Energy at or above 4 kHz |
| --- | --- | ---: | ---: | ---: |
| Default | Generic · 229 | 104.1 | 4,930 | 74.0% |
| 1 | Brick · 226–228 | 268.8–477.1 | 508–950 | 2.0–6.4% |
| 2 | Glass · 230–232 | 90.6–291.7 | 3,571–13,003 | 26.0–99.5% |
| 3 | Pebble · 233–235 | 57.8–250.0 | 4,064–13,357 | 23.6–94.0% |
| 4 | Porcelain · 236–238 | 107.3–500.0 | 5,574–6,124 | 43.0–75.8% |
| 5, earlier comparison | Rock · 239–241 | 125.4–173.9 | 608–1,123 | 0.2–7.2% |
| 5, later comparison | Wood · 245–247 | 134.9–248.4 | 3,229–4,262 | 28.0–40.7% |
| 6 | Large wood · 242–244 | 194.8–395.9 | 4,060–4,354 | 29.1–47.9% |

| Static lead | GSpec implementation | Evidence gap |
| --- | --- | --- |
| Player dispatch and trails on attack, roll, and air dodge | Speed and event conditions, state locks, replayable input, and pose-driven afterimages | Frame duration, speed, recovery, and actual transitions |
| Attack input, collision, recoil and failure paths | Marker-bound poses, contact zones, and state-relative motion, visual, audio, and impact cues | Per-action contact, recovery, and invulnerability windows |
| Separate player and screen freeze calls | Hit stop and independently adjustable motion, visual, camera, and audio clocks | Activation conditions and measured time per action |
| Camera update, fixed camera, and directional shake labels | Clocked camera keys, directional pan, zoom, tint, layers, and user-controlled strength | Camera delay, easing, and shake parameters |
| Sound, positional sound, floor sound, and surface-bounce sound labels | Material-filtered cues, surface-dependent particles, positional pan, and editable audio buses | Source waveforms and the relative audio onset of individual attacks |

Askiisoft describes close, fast action and acrobatic combat. Devolver identifies dashing, dodging, deflection, and time manipulation. Both are evidence of supported interactions. Windup, recovery, input delay, hit window, time scale, camera latency, and audio offsets remain unmeasured for this build. The demo timings are GSpec test parameters. [Askiisoft](https://askiisoft.com/games/) · [Devolver Digital](https://www.devolverdigital.com/games/katana-zero)

## Published video observations

The publisher's 2019 launch trailer supplies edited footage with its own presentation timeline. The Steam H.264 rendition has 2,584 frames at 640 × 360, spaced at 1/30 second from 0 to 86.100 seconds. Decoding and comparing adjacent frames after downsampling to 160 × 90 found 92 pixel-identical pairs across the whole trailer, including title cards. The original capture rate, game input, and exact game build used in the trailer remain unknown. Frame numbers below are zero-based. [Devolver launch trailer](https://www.youtube.com/watch?v=-MvvmPKGEHA) · [Steam rendition manifest](https://video.fastly.steamstatic.com/store_trailers/460950/218947/bba8c4e016866bae99d0059e424a63997092ec6d/1750533916/dash_h264.mpd)

An uninterrupted sample from the room 11 TAS shows one new game-frame counter value for each delivered frame, from 258 through 264 in the 1080p60 rendition. The six successive clock intervals shown in the game overlay are 16.687, 16.798, 15.826, 16.559, 16.670, and 17.943 ms. The 100.483 ms total corresponds to 59.71 recorded game frames per second over this sample. The full image changes on every pair, including 260–261, when player coordinates repeat and the guard enters its bright recoil pose. This gives a recorded game-frame cadence and distinguishes a position hold from a duplicated video frame. The original recorder settings and cadence outside this sample remain unknown. The author's full TAS description identifies edits between individually recorded rooms. [Room 11 recording](https://www.youtube.com/watch?v=8C-fcKC_4yI&t=4s) · [Full TAS recording notes](https://www.youtube.com/watch?v=A4iU_7ahyoY)

| Shot | Timecode and frames | Observed in the delivered video |
| --- | --- | --- |
| Street run | 11.100–12.767 s, 333–383 | Registering the upper façade gives a 3 px rightward shift per frame. The runner's yellow accent stays between x=297.8 and 313.5 on the 640 px frame. This records one steady tracking span. |
| Diagonal attack | 15.733–16.133 s, 472–484 | The first cyan cluster appears at frame 473 with an 86 × 45 px bounding box and a principal axis angled 24.6° above horizontal. The selection peaks at 1,059 pixels on frame 475, about 0.46% of the picture. By frame 484 the cluster has cleared. |
| Corridor projectile | 31.800–32.033 s, 954–961 | The guard takes a warm, raised-weapon pose at frame 955. The first visible muzzle flash and yellow streak share frame 956. The streak spans 46, 59, 77, 66, and 69 px over frames 956–960. The flash near the runner is visible at frame 961, five presentation frame intervals after the muzzle flash. |

The tracked runner's yellow accent has a median contrast of 1.90:1 across the 51 street frames. The background estimate averages samples 36 pixels to the left and right at the same height. The diagonal measurement selects bright cyan pixels in the attack region and uses the preceding frame at the same coordinates to estimate background luminance. The median ratio at onset is 6.71:1. The projectile measurement follows the longest predominantly yellow horizontal run in the firing lane, allowing gaps of two pixels. Its median contrast against the rows three pixels above and below ranges from 2.14:1 to 2.93:1 in frames 956–960. These are measurements of the compressed trailer image. The edited footage establishes visible intervals and screen-space composition. Input response, hitbox timing, and game-world speeds require separate evidence.

The guard's pre-fire cue lands at frame 955 (31.833 s), one delivered frame interval before the flash and streak at 956 (31.867 s). The weapon is lifted toward the runner as the guard changes from cyan to gold. A 37 × 58 px region around the guard contains 195 cyan and 59 amber pixels at 954, then 13 cyan and 268 amber pixels at 955. The region spans columns 579–615 and 567–603 respectively, with rows 153–210 in both. The cyan mask requires green and blue of at least 130, both more than 1.32 times red. The amber mask requires red of at least 160, green of at least 110, and respective differences from blue of at least 55 and 22. This establishes when the combined pose and color cue appears in the published shot.

The same shot supports a distance comparison for the streak. Separation is the horizontal gap from the runner's headband to the left end of the streak, rounded to about 5 source pixels. At approximately 155, 45, and 10 px of separation (frames 956, 958, and 959), the median local contrast is 2.20:1, 2.22:1, and 2.93:1 respectively. The streak spans 46, 77, and 66 px at those points. On frame 960 the streak crosses the runner's horizontal range and the contrast falls to 2.14:1. The cue remains distinct over the corridor backdrop at the measured separations. This is a comparison of the delivered pixels within one shot.

The separate Steam release-date trailer has 1,861 frames at 640 × 360 and 30 FPS. Its corridor sequence shows a first approach, rewind distortion, and a second approach through the same room. Frame 749 shows an undistorted corridor. At frame 750 (25.000 s), the room geometry bends and the smear multiplies around the runner. Four small patches of fixed architecture register local shifts of 6–9 px horizontally and 7–9 px vertically relative to frame 749, giving a visible failure cue in that delivered frame. The last visible wavy floor is at 783. The room is clear at 784 (26.133 s), 34 presentation frame intervals after the first distortion. Rightward movement registers in the following delivered frame. The first input-enabled update and the repeatability of the interval remain open. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

### Published ground movement after the retry

Two fixed corridor patches register zero shift across frames 784–791, including the floor edge that is still distorted at 783. Matching the character within four pairs with comparable poses gives rightward shifts of 1, 1, 4, and 8 px at frames 784–785, 786–787, 788–789, and 790–791. The first measured shift is therefore visible at 785 (26.167 s), one delivered interval after the first clear floor. The centroid of the rightmost warm face cluster moves from x=73.1 to x=102.7 over the sequence. These observations establish visible acceleration in this shot. The rewind distortion and the absence of input timestamps leave the exact wall-clock response time open. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

Registration minimizes absolute RGB differences. The half-open corridor patches are `(165,128)–(235,153)` and `(95,192)–(182,200)`. The character comparisons use `(47,158)–(83,191)`, `(48,159)–(89,191)`, `(57,158)–(89,190)`, and `(68,159)–(97,189)` in the first frame of each pair. The face mask uses `R >= 145`, `G >= 102`, `G − B >= 24`, and `12 <= R − G <= 77` within `(47,157)–(108,181)`.

A second release-date shot follows a ground reversal and an airborne attack in the same building. The positions below come from reading the runner's headband and the room edges on a magnified grid, rounded to about 5 source pixels. The fixed doorway edge supplies the horizontal reference while the camera pans. The ground line supplies the vertical reference during the rise. Headband placement also varies with the pose. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

| Event | Delivered frames and timecode | Observation |
| --- | --- | --- |
| Ground reversal | 1425–1436, 47.500–47.867 s | The headband is about 0, 30, 50, 35, 30, and 20 px to the right of the doorway edge at frames 1425, 1428, 1430, 1432, 1434, and 1436. The last right-facing pose is at frame 1431, and the first left-facing pose is at 1432. The shot shows the approach and reversal while the camera is moving. |
| Airborne rise | 1435–1446, 47.833–48.200 s | Headband height above the ground line is about 25, 45, 65, 80, 85, and 85 px at frames 1435, 1438, 1440, 1442, 1444, and 1446. A pivot near the wall and then a bright aerial effect interrupt the shot's usefulness as a plain jump arc. |
| Visible attack response | 1474–1475, 49.133–49.167 s | A cyan attack arc appears in frame 1474. The adjacent figure's yellow flash and red particles appear in frame 1475, one delivered frame interval later. The collision itself is outside the evidence of the video frames. |

The concatenated video streams, each built from H.264 initialization and media segments for representation 3 in segment order, have these SHA-256 digests.

| Steam trailer | Stream SHA-256 |
| --- | --- |
| Launch trailer, 218947 | `f79897fc0c87b766fdda56f73cbb9aebbd8266f0ae2a0e2b094536477f2a8046` |
| Release-date trailer, 89164 | `409f16e63cad95429ae807914c6ce9bab8f51de3a96c67c861f81a0cd4d35265` |

### Published airborne laser crossing

The tutorial playthrough shows Zero wall-jump from the right side of a vertical shaft and evade left through the laser while still above the floor. The colored trail extends back toward the right wall. Three samples, three delivered frames apart at 60 FPS, track the upper yellow rim of the curled silhouette. The beam center gives the horizontal reference, and the top of the right platform gives the vertical reference during camera movement. Values are approximate and converted from the 2560 × 1440 view to 1920 × 1080 source pixels. [Northernlion tutorial at 4:25](https://www.youtube.com/watch?v=va8FmZSPYWU&t=265s)

| Playback time | Rim x relative to the laser (px) | Rim y below the right platform (px) | Visible cue |
| --- | --- | --- | --- |
| 265.378 s | +38 | 92 | Approaching from the right with a short colored trail |
| 265.428 s | −78 | 73 | Beam lit orange across the trailing side of the silhouette |
| 265.478 s | −136 | 48 | Entire silhouette to the left of the cyan beam |

The last two samples show the same curled pose about 58 source pixels farther left and 25 pixels higher over 50 ms, after camera registration. At 265.612 s the character is against the left wall and faces the other way. The changing first pose makes its rim displacement approximate. The footage brackets the visible crossing and resolves its two-axis path. The installed-code estimates above describe an identified movement branch with its own assumptions. The shot leaves the internal state ID, world-space scale, and `fr` unmeasured.

### Published street foot placement

The street shot shows the leading shoe extend ahead of the body by frame 336 (11.200 s). Its light toe patch reaches row 218 and stays there through frame 341 in the delivered image. Two independent sidewalk and curb patches register 3 px right and 0 px vertically on each adjacent pair from 333 through 346. A separate façade patch gives the same shifts. Subtracting the registered movement from the toe's horizontal centroid gives the apparent movement along the ground in source pixels. [Launch trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/218947/bba8c4e016866bae99d0059e424a63997092ec6d/1750533916/dash_h264.mpd)

| Delivered frames | Toe x in the image (px) | Toe x after registration to frame 336 (px) |
| --- | ---: | ---: |
| 336–337 | 291.2 → 291.2 | 291.2 → 288.2 |
| 338–339 | 293.8 → 293.8 | 287.8 → 284.8 |
| 340–341 | 297.5 → 297.5 | 285.5 → 282.5 |

The apparent planted shoe moves 3 px left relative to the ground within each repeated pose and 8.7 px left across the six samples. It briefly moves right as the cel advances from 339 to 340. The toe estimate uses bright beige pixels at columns 285–300 and rows 216–219. The video shows the visual contact and slide. The game's collision contact and world-coordinate scale remain open.

### Published TAS input and movement

The KaTas room script links a short public run with a frame counter and a debug overlay for room, state, position, and speed. The schedule was read as text from the first block of `10.py` at `9bd0f3e`. The helper advances its frame counter with `Wait` and schedules `Roll` at the current count. The comparison uses the printed frame numbers in room 10 of the clip. The frame-based script gives planned controller commands. The clip shows the resulting state and position. The exact game build and the engine's input-delivery timestamps remain unknown. [Public run](https://www.youtube.com/watch?v=OlK5oj9UB4k) · [Room script](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/10.py) · [Frame scheduler](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/katas.py)

| Scheduled roll frame | Published overlay observation |
| ---: | --- |
| 34 | The visible state stays at 3 on frames 34–35, becomes 6 on frame 36 and 73 on frame 37. The state changes leave a distinct ground-roll onset unclear. |
| 61 | The displayed horizontal speed changes from 0 on frame 61 to 16 on frame 62, and the state stays at 73. The x increments through frame 65 are 16.125, 15.625, 15.125, and 14.625 world units. The displayed horizontal speed falls by 0.5 each frame over that span. |
| 75 | State 3 at frame 75 is followed by states 1, 7, and 8 on frames 76–78. The last transition coincides with horizontal speed rising from about 3.80 to 16. |
| 98 | The character is already in state 8 on frame 97 and is still in state 8 on frame 100. |
| 149 | The state is 1 at frame 148, 7 at the scheduled frame, and 8 at frame 150. The x increment from frame 149 to 150 is 16.125 world units, followed by 15.625, 15.125, and 14.625 through frame 153. |

The 149–150 pair gives one displayed frame between the scheduled command and the first frame in state 8 for that ground roll. The inputs and movement at the other points have different starting states.

### Repeated roll and input timing

The frame-mode scheduler writes a one-frame right-trigger command for each `Roll()` call. Three recorded samples use Down and then Roll on consecutive scheduled frames. The first state 8 sample follows a crouch and advances x by 16.125 world units in all three cases, even though the two room 11 crouch samples show different initial horizontal speeds. [Frame scheduler](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/katas.py) · [Room 10 schedule](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/10.py#L55-L57) · [Room 11 schedule](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/11.py#L204-L227)

| Recorded sample | Scheduled Down → Roll | Crouch → first roll in overlay | Scheduled roll to first roll |
| --- | ---: | ---: | ---: |
| Room 10 · final sampled roll | 148 → 149 | 149 → 150 | 1 delivered interval |
| Room 11 · after approach strike | 234 → 235 | 234 → 235 | Same delivered frame |
| Room 11 · after close strike | 263 → 264 | 263 → 264 | Same delivered frame |

The room 11 close swing also changes from state 8 at 258 to the first broad arc and state 11 on the scheduled X frame 259. These comparisons measure the displayed response at 60 FPS against the supplied TAS input records. A same-frame result bounds the response to that recording interval. Physical button-to-screen latency remains unmeasured. [Room 10 run](https://www.youtube.com/watch?v=OlK5oj9UB4k) · [Room 11 run](https://www.youtube.com/watch?v=8C-fcKC_4yI&t=4s)

### Published roll recovery poses

Frame advance in the 1080p60 rendition gives the media times below. The room overlay identifies each sample as room 10. Near 2.130 s the character lowers into a forward roll. At 2.513 s the character has risen into the jump preparation pose, with feet still near the floor and colored afterimages behind. The roll entry and jump preparation are 23 delivered frame intervals apart, about 383 ms. The printed game clock advances by 383.926 ms between those two samples. Later, one delivered interval separates a roll state from an attack state. These are recovery paths shown in the published run. The ordinary crouch recovery timing above comes from the installed animation clock and its state checks. [Room 10 TAS at the roll sequence](https://www.youtube.com/watch?v=OlK5oj9UB4k&t=2s)

| Paused media time (s) | Displayed state | Observation |
| ---: | ---: | --- |
| 2.113 | 7 | Crouch before the roll |
| 2.130 | 8 | First forward roll pose in the sampled sequence |
| 2.497 | 8 | Low roll pose near the guard |
| 2.513 | 2 | First displayed jump preparation after the roll |
| 3.450 | 8 | Last roll state before the follow-up attack |
| 3.467 | 11 | First displayed attack state after that roll |

### Published jump and landing

A second TAS clip shows a stationary jump in room 11. The Factory-5 block in `11.py` starts at schedule frame 326 and places an A command at 626, giving local frame 300. The room overlay enters state 2 at frame 300 and first leaves the floor at frame 304. The measurements use the printed positions and vertical speed in the published 1080p60 rendition. Horizontal position stays at about 1,804.978 throughout the sampled jump. The exact build of the public run remains unknown. [Public run](https://www.youtube.com/watch?v=8C-fcKC_4yI) · [Room script](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/11.py#L244)

| Frame | World y | Displayed vertical speed | Observation |
| ---: | ---: | ---: | --- |
| 299 | 384.000 | 0.000 | Final frame before the jump preparation state |
| 300–303 | 384.000 | 0.000 | Four preparation frames in state 2 |
| 304 | 377.678 | −6.207 | First airborne frame in state 3 |
| 316 | 337.698 | −0.687 | Late ascent |
| 317 | 337.357 | −0.227 | Highest sampled position, 46.643 units above the starting floor |
| 318 | 337.485 | +0.253 | First sampled downward speed after the apex |
| 330 | 378.025 | +6.253 | Last airborne frame before floor contact |
| 331 | 384.000 | 0.000 | Floor contact and state 0 with a lower landing pose |

The first airborne frame and apex are 13 displayed frame intervals apart. Floor contact follows the apex by 14 intervals, for 27 total from first airborne frame to contact. The clip's elapsed-time overlay gives 216.027 ms, 233.153 ms, and 449.180 ms for those intervals. The character holds the lower landing pose through frame 337, rises into a recovery pose at 338, and shows the taller idle pose by 342. The reported position and speed stay fixed across the recovery samples. In a separate slope passage in the same clip, x increases by about 39.274 and y decreases by 39 units between frames 82 and 86. Both endpoint samples show zero vertical speed in the roll state.

### Published attack and recoil

The same room 11 clip shows a swing out of range and two strikes near a guard. The Factory-5 schedule places X commands at 421, 548, and 585. Subtracting the block start at 326 aligns them with the printed room frames below. Each scheduled command shares a frame with the first broad arc and entry into state 11. [Public run](https://www.youtube.com/watch?v=8C-fcKC_4yI) · [Slope swing](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/11.py#L151) · [Approach and close strikes](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/11.py#L206-L227)

| Room frame | Visible feedback | Player movement from attack entry |
| ---: | --- | --- |
| 95 | The arc is recognizable through 101 and breaks into colored fragments by 102. The distant guard stays upright. State 11 gives way to airborne state 3 at 106, 11 frame intervals after entry. | x advances 52.921 world units by frame 106. |
| 222 | A thin bright streak appears near the guard at 228. The guard leans at 229 and shows a bright recoil silhouette to the right at 230. The player remains in state 11 at 233, crouches in state 7 at 234, and enters roll state 8 at 235. | x advances 69.993 units by 229. Both coordinates repeat at 230. The overlay shows zero horizontal speed at 232, 80.592 units from entry, followed by movement at 233. |
| 259 | Frame 258 still shows a low roll pose. A broad arc appears at 259 and overlaps the guard at 260. A bright orange recoil silhouette appears to the right at 261. The player remains in state 11 at 262, crouches at 263, and enters roll state 8 at 264. | x advances 11.800 units by 260. Both coordinates repeat at 261 and x advances a further 11.200 units at 262. |

The first crouch after the approach strike is 12 delivered frame intervals from the first arc, or 200 ms at 60 FPS. The close strike returns to a crouch after four delivered intervals, or about 67 ms. The game-clock overlay gives about 199 ms and 66 ms for the same pairs. In each sequence the roll follows the crouch by one delivered interval and adds 16.125 world units on that first roll frame. The script schedules Down and then Roll at those respective frame numbers. These are recovery poses reached with the recorded follow-up inputs. The close swing's colored arc is still visible in the first rolling frame. [Attack sequence in the public run](https://www.youtube.com/watch?v=8C-fcKC_4yI&t=4s) · [Follow-up input schedule](https://github.com/DevCortez/KaTas/blob/9bd0f3e59e039f2e278b2ffbff0c7f1f3c0c9349/11.py#L204-L227)

In the approach strike, the guard's head moves about 140 display pixels to the right relative to the same wall switch between frames 228 and 237. This is about 14% of the 969-pixel-wide displayed view. The switch compensates for horizontal camera movement. The measurement includes pose changes, and the guard's world position is unmeasured. Each repeated player-position pair spans one delivered interval of about 16.7 ms in the 60 FPS rendition. The overlay establishes a position hold at each impact. It leaves the freeze timer and the recovery timing without follow-up input unmeasured.

For the close strike, frame 259 has a visible gap between the leading arc and the guard. The two overlap at 260, and the guard first shows the bright, displaced recoil pose at 261. The visible contact-to-recoil interval is one delivered frame, or about 16.7 ms. The game's clock in the overlay advances 15.826 ms between those samples. In the approach strike, the guard-adjacent burst at 228 precedes the lean at 229 by one delivered frame and the bright recoil at 230 by two. The overlay gives 16.714 ms and 33.638 ms for those two intervals. The approach burst is the first visible cue beside the guard. The actual collision timestamp within these frames remains unmeasured. [Contact and reaction frames](https://www.youtube.com/watch?v=8C-fcKC_4yI&t=4s)

On an accepted lethal-slash branch in the installed build, `enemy_hurt` calls `slash_hit` and then `create_corpse` within the same update. The `slash_hit` routine requests directional shake. These calls establish same-update reaction requests on that branch. The presentation can show the initial cue and the bright recoil on successive frames. Native anchors are `0x005c2556`–`0x005c25da`, `0x005c274f`, and `0x0048dd64`.

The installed attack routine arms `queue_attack_timeout` with 15 timing units at `0x00456759`, samples direction at `0x00456807`, and returns to the pending-input check in the same call. That check subtracts `fr` at `0x00455ffd` and clears the request once the remainder reaches zero. It can retain the queued direction through 14 positive checks at `fr = 1`, or 99 at a constant `fr = 0.15`, counting the check in the arming call. A zero rate leaves the timeout unchanged on this path.

One player setup sets the starting attack timer to 10 and the reattack threshold to −8. Starting a strike copies that initial timer, and the ordinary no-hit path subtracts `fr` before checking the queue. With a hit-success flag set, this branch skips the decrement. When the timer falls below zero by more than the comparison tolerance and the state is still 11, the exit path writes state 3 before running its ground checks. At full rate, the first eligible reattack check is 18 calls after the first strike on the no-hit path. With the other eligibility checks satisfied, a second command armed on calls 5–17 can reach that opening. A command armed on call 4 reaches zero before the action can start, and a fresh command on call 18 can pass the timer check directly. A buffered start uses the direction stored with the command. The published sequences do not identify a replayed command inside that window.

| Evidence | Native anchors |
| --- | --- |
| Attack timer defaults and initialization | `0x01377e95`, `0x01377eed`, `0x00457cfe`–`0x00457d05` |
| Attack advance, queue aging, and expiry | `0x00454725`–`0x0045477d`, `0x00455fdd`–`0x00456065`, `0x00456219`–`0x0045629b` |
| Hit-success test and negative-timer exit path | `0x004546b6`–`0x00454729`, `0x004547f6`–`0x0045480a`, `0x00454874`–`0x004548f9` |
| Rearm, readiness check, and stored direction | `0x00456759`–`0x00456819`, `0x00456853`–`0x0045686f`, `0x004569c4` |

### Published tutorial reflection

The public tutorial recording shows a guard on the left firing toward the character on the right. Frame advance changed the media time by 40 ms in the sampled sequence. The swing shows a green arc at 44.60 s and a gold flash at 44.64 s. A leftward streak is clearly separable by 44.72 s. Its leading edge is about 110, 160, and 195 display pixels left of the rooftop edge at 44.72, 44.76, and 44.80 s, respectively. The guard shows a bright impact flash at 44.84 s, five delivered intervals after the first gold flash. The rooftop edge serves as a fixed scene reference while the camera shifts. These timestamps describe the delivered video. [Vegathron's tutorial recording](https://www.youtube.com/watch?v=unYMzpy4Lew&t=42s)

### Published framing and parallax

In the release-date trailer's two-story room, the runner's headband is at about x=410 on the 640 px image in the last right-facing frame, 1431. That leaves 230 px of picture ahead. In the first left-facing frame, 1432, the headband is at about x=395 and there are 395 px ahead. The left-facing margin is about 375 px two frames later. These readings are approximate to 5 px and include pose changes. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

In the same shot, RGB patch matching places the distant city 64 px to the left and the near building 76 px to the left at frame 1434 relative to frame 1416, with zero vertical displacement. Absolute RGB error was minimized over integer shifts. Two patches per layer agreed, and direct endpoint matching reproduced the accumulated frame-by-frame shifts. The distant layer therefore traveled about 84% as far as the near building in this shot. Near-wall motion first registers at frame 1423, with a 3 px shift. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

Before the near building begins moving, the runner's face passes from about 75 to 87 px right of the picture center. At frame 1423 (47.433 s) it is about 92 px right of center and the two near patches first shift 3 px left. At frame 1424 it stays about 92 px from center while the wall shifts a further 5 px. The face measurement uses the rightmost cluster of warm pixels in columns 350–422 and rows 248–265. The far layer already shifts 1 px at 1422. The first measurable near-layer response in this shot is bracketed by face offsets of 87 and 92 source pixels. This is a screen-space observation from the delivered footage. Pointer offset, room limits, and the player's world-coordinate distance at onset remain unknown for this shot. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

At y=119–191, a strip of purple city sampled at x=342–349 in frame 1416 would land at x=278–285 after the distant layer's shift. The near wall covers that strip in frame 1434. A neighboring strip that remains visible has a mean absolute change of 2.0 RGB levels per channel after alignment, compared with 72.25 for the covered strip. This identifies foreground masking during the pan.

The corridor retry preserves orientation before the next framing change. Three wall patches match at a zero-pixel shift between frames 749 and 785. The wide frame at 785 places the returning runner on the left and the shielded guard along the same floor. Between 791 and 792 (26.367–26.400 s), the delivered trailer switches to a closer view of those two figures. The spacing between the two vertical red barriers grows from 32 to 48 source pixels, and the upper-right sentry and much of the lower corridor leave the frame. This records the framing change in the trailer edit. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

### Published failure cue mix

The same trailer's 48 kHz stereo audio carries the death cue and the rewind cue over a continuous excerpt of `song_bunker_1.ogg`. Cross-correlation against the installed source audio aligns the two cue starts to about 24.552 s and 25.068 s on the trailer timeline, 516 ms apart. The music match keeps the same source-time offset of 51.542 s across windows before death and during rewind. The stereo difference signal gives normalized correlations of 0.761 and 0.824 in the 1.1-second windows starting at 24.700 s and 25.220 s. [Release-date trailer rendition](https://video.fastly.steamstatic.com/store_trailers/460950/89164/9027144027cd307c0a2d80be7dc4951a71300fb0/1750533833/dash_h264.mpd)

| Delivered audio window | Fitted death cue relative to music | Fitted rewind cue relative to music |
| --- | ---: | ---: |
| 24.570–24.890 s | +10.0 dB | — |
| 25.100–25.510 s | +5.3 dB | −11.7 dB |
| 25.520–25.950 s | −6.2 dB | −13.1 dB |

The level estimates use the RMS of each aligned fitted component after resampling to 8 kHz and taking first differences. A three-source fit explains approximately 71–72% of the filtered signal energy in each channel during the middle window and 49–50% in the last. These are approximate cue-to-music levels in the edited trailer. In that mix, the death cue dominates early, the rewind starts under its tail, and the music becomes stronger than either cue. The concatenated audio initialization and representation-4 media segments 8–10 have SHA-256 `c5095451344a8d1bc90f2311cf3176c838a4b83357698632f84e8ad89c32ab97`.

## Verification ledger

| Stage | Work | Evidence |
| --- | --- | --- |
| 01 | Reference inventory and timing evidence | Package inventory, script IDs, and stored sprite rates recorded alongside delivered trailer cadence and measured adjacent repeats. A TAS sample gives a matching game-frame sequence at about 60 FPS, plus indexed command-to-state timing and three matching first-roll displacements. |
| 02–03 | Ground movement, jumps, landing, and dashes | Publisher footage supplies the first measurable step after the retry, a ground reversal, and a toe-slide measurement against the registered sidewalk. Public recordings supply world coordinates for a jump and a ground roll, and a registered airborne laser crossing. The installed code supplies the ground entry and release curves, stop pose hold, and air-dodge launch and displacement terms. |
| 04–06 | Contact, defense, recoil, and failure | Room 11 TAS samples show attack travel and recoil. The installed code gives the attack buffer window, rewind path, and input-return gate. Room 10 roll travel matches the static model. Published footage measures the first visible failure distortion and the return to movement in two full retries. |
| 07–10 | Pixel motion, time, camera, and sound review | Sprite contrast, cue spectra, layer motion, post-retry framing, and the published failure cue mix measured. Static analysis establishes slowdown and return curves, movement and HUD rates, camera and trail decay, freeze priority, and slowdown-dependent music pitch. |
| 11 | Motion language | Named motions, poses, contact markers, clip playback modes, and validation implemented. |
| 12–14 | Transitions, movement paths, and sprite attachments | Speed-qualified and buffered transitions, pose transforms, cel selection, onion skinning, and per-cel attachments are implemented. Tests shift input timing and verify that state-relative effects and zones follow it. |
| 15–17 | Contact, time, and strike effects | Shared markers, contact-zone points and normals, pose-driven afterimages, separate rate clocks, and reverse preview with audio are implemented. |
| 18–20 | Materials, large areas, and camera | Particle floor bounce and friction, tile propagation, oriented sectors, boxes and concave polygons, camera keys, layer ordering, parallax, area light, and a preview strength control are implemented. |
| 21–22 | Sound design and mixing | WAV trims, per-group gain, mute, solo and standalone peak meters, audio clocks with optional pitch preservation, and stems are implemented. |
| 23–25 | Timeline, reference analysis, and comparison | Motion, camera, visual, and sound tracks, tracks per state visit, multi-cue edits, clip splitting, undo and redo, timing CSV, marker snapping, marker-aligned A/B isolation, named presets, and annotated local video sync are implemented. |
| 26–27 | Demo and genre validation | Relay Intercept joins braking, three landing surfaces, a redirected pulse, and four linked relay nodes in one scene with normal and slowed playback. The genre regression also exercises projectiles, board feedback, environmental transitions, and physical contact. |
| 28 | Engine exports | The archive includes motion and timing JSON, baked per-frame pivots and joints, and optional group and cue WAVs. Signal Relay and Relay Intercept each passed Godot 4.7.2 and Unity 6000.6.8f1 import. Desktop batch export verified presets, variants, and existing-file protection. |
| 29–30 | Regression, cross-platform checks, and release | Go, Node, and packaged smoke checks passed on Windows, macOS, and Linux. The tagged run published v0.4.0 with six verified package digests. [Cross-platform CI](https://github.com/uknowpro/gspec/actions/runs/47569851764) · [Release CI](https://github.com/uknowpro/gspec/actions/runs/47569937907) |

In the default Recovery Drill scene, Edge displayed the two shield visits at 390–650 ms and 2180–2400 ms. Selecting the second visit moved the playhead to 2180 ms. Replacing the signals changed the shield track to one visit at 520–800 ms.

Relay Intercept uses 535 ms for braking, 800 ms for the three surface responses, and 1710 ms for pulse deflection. The cascade reaches the four nodes at 2380, 2522, 2664, and 2806 ms. The slowed variant changes interpolation and cue duration while preserving those authored marker times. The packaged editor smoke test checks three different landing renders and a marker-aligned comparison between the normal and slowed renders.

The slowed metal Relay Intercept export produced 66 frames at 15 FPS with 180 × 100 cells. Godot loaded the shared pivot, 1710 ms redirect marker, and baked pulse-core attachment. It also loaded the same animation from an exported project pack containing the imported texture and frame manifest. Unity loaded the 4.4-second clip with the correct atlas pivot and its stereo 44.1 kHz FX bus WAV. The shared source ZIP has SHA-256 `8a9d2ce5853370e8c47708e8ab0e6768fb047d94ba95640187d0b089ab2bbeeb2`.

Landing Profile plants footsteps at 130 ms and 1260 ms, with separate dirt and water visuals and sound. The repeated-step test confirms that each emission samples its own joint position while the actor continues moving. Dirt marks remain for 340 ms. The stop wave uses the final pose at 1490 ms.

One local Windows Node run measured seven iterations after a warmup, including planning, a 44.1 kHz mix, and visibility evaluation at 60 samples per second over each timeline. Crowd Pulse scheduled 116 events with 32 visible cues and seven voices at peak. Pressure Front scheduled 83 events with 38 visible cues and two voices at peak. Their median whole-timeline CPU times were 21.7 ms and 13.0 ms, respectively. These are code-path measurements for GSpec, separate from browser frame time and the game's runtime.

A Windows headless Edge 158 run sampled the 360 × 200 Canvas preview across 150 animation frames per scene after 12 warmup frames. Draw times include scene and effect calls. The frame interval is based on animation frame timestamps. The browser's JavaScript heap was sampled every 80 ms. GPU allocation and total process memory are outside the heap figures.

| Scene | Median draw | 95th-percentile draw | 95th-percentile frame interval | Baseline / peak JS heap | Peak visible cues / particles / voices |
| --- | ---: | ---: | ---: | ---: | ---: |
| Crowd Pulse | 0.4 ms | 0.9 ms | 16.8 ms | 1.14 / 2.49 MiB | 32 / 105 / 7 |
| Pressure Front | 0.3 ms | 0.6 ms | 16.8 ms | 1.13 / 3.15 MiB | 38 / 162 / 2 |

At a 390 px Edge viewport, Signal Relay drew with light and dark preview backgrounds. The flash slider reached zero while the other effects still drew. The right arrow raised the slider from zero using keyboard input. The renderer test verifies that flash removal retains the ring layer.

The 390 px preview check also sampled Relay Intercept, Projectile Lab, Pressure Front, Landing Profile, Board Feedback, and Window Hours over light and dark backgrounds. It counted pixels with alpha of at least 12% whose composited luminance reached a 2:1 ratio against the background. The contrast outline produced pixels above that threshold in all 12 checks. For example, Projectile Lab on light went from zero to 6,236 pixels, and Window Hours on dark went from zero to 288,000 pixels.

For migration and edition parity, a project was opened in a Windows portable build from the `v0.3.0` tag. Projectile Lab's material chime gain was changed from 64% to 63% and saved there. The saved Projectile Lab and Counter Step sources were reopened in the current Edge editor and exported again with Electron batch export at 120 × 70 and 20 FPS. The current browser used the light preview background with contrast outline enabled. The two current editions produced byte-identical ZIP entries. The v0.3.0 and current builds produced byte-identical media and frame manifests, and the replayed event IDs, timestamps, positions, visual types, and audio types matched.

| Export selection | Frames | Current browser and Electron entries matched | Previous and current PNG, WAV, and frame manifest entries matched |
| --- | ---: | ---: | ---: |
| Projectile Lab, steel, metal, hit | 25 | 8 | 7 |
| Counter Step, frost, parry | 30 | 6 | 5 |

The portable editor decoded a synthetic 400 ms variable-rate WebM in Edge. The frame-time JSON listed 0, 37, 138, and 260 ms. The editor stepped through the four distinct colors in both directions, and the decoded pixels matched at every seek.

The release packaging check built six archives without a release tag. Windows produced two ZIPs, macOS two tarballs, and Linux a portable tarball and a desktop `.deb`. The Ubuntu runner installed that `.deb` and passed the desktop editor smoke test with the installed launcher. The three platform artifacts are available from the run. [Release packaging check](https://github.com/uknowpro/gspec/actions/runs/47548436441)

The tagged `v0.4.0` run built the browser and Electron packages, ran Go and Node tests, and smoke-tested the packaged desktop editor on Windows x64, macOS arm64, and Ubuntu x64. It published one release with six packages and `SHA256SUMS`. All six GitHub asset digests match the downloaded manifest. A separately downloaded Windows portable ZIP also matches the manifest and contains `gspec.exe`, `README.md`, and `LICENSE`. [GSpec v0.4.0](https://github.com/uknowpro/gspec/releases/tag/v0.4.0) · [Tagged release checks](https://github.com/uknowpro/gspec/actions/runs/47569937907)

## Item-level verification

The five columns follow each stage's original item order. **Verified** means the item has a direct observation, a GSpec fixture, or a matching automated check. **Partial** means its evidence covers part of the item. **Open** marks an item awaiting evidence or implementation. Stages 01–10 refer to the installed reference build. Stages 11–30 refer to GSpec.

| Stage | Item 1 | Item 2 | Item 3 | Item 4 | Item 5 |
| --- | --- | --- | --- | --- | --- |
| 01 Reference method | Verified · Installed build hashes and publisher footage sources with scene timecodes | Verified · Compared 30 FPS trailer repeats with consecutive game-frame samples at about 60 FPS in the public TAS | Verified · Compared three recorded crouch-to-roll repetitions with matching first-roll travel | Verified · Aligned frame-indexed recorded commands with displayed roll and strike onset and measured their response intervals | Verified · Static, delivered-video, and unmeasured runtime values labeled |
| 02 Ground motion | Verified · Derived first displacement within the accepted input update and localized the first measurable forward step after the filmed retry | Verified · Measured increasing forward shifts against the corridor and replayed the installed flat-ground acceleration and release terms as world-coordinate distances | Verified · Derived per-cel hold and completion at standard and steady slowdown rates from the five-cel stop pose and native animation clock | Verified · Right-to-left pose change localized to frames 1431–1432 of the release-date trailer | Verified · Located visual sole contact and measured toe slide after registering the moving sidewalk and curb |
| 03 Jumps and mobility | Verified · Four grounded preparation frames before takeoff in the public room 11 jump | Verified · Ascent, apex, and descent located in the room 11 jump with world y and vertical speed | Verified · Floor contact, compressed landing pose, and recovery observed in room 11 with separate slope movement sampled | Verified · Measured ground-roll travel in world units and registered the airborne laser crossing on two axes | Verified · Traced the air-dodge trail start, spawn spacing at launch speed, rate-dependent gate cadence, and fade lifetime |
| 04 Attack and chaining | Verified · Located the preceding roll, first arc, contact, and return to crouch and roll after confirmed hits; measured the miss exit separately | Verified · Player displacement, repeated coordinates, and a zero-speed frame measured across three TAS swings | Verified · Measured cyan trail angle and peak screen coverage for one filmed strike | Verified · Compared a swing out of range with two hits and documented their different visual feedback | Verified · Derived the no-hit chain window, queue expiry, and saved direction while tracing separate attack eligibility checks |
| 05 Evasion and projectiles | Verified · Observed roll entry, recovery into a jump pose, and a separate attack transition; derived the unarmed roll clock and normal recovery state checks | Verified · Measured the guard's weapon pose and palette cue one delivered frame before the muzzle flash | Verified · Measured screen-space streak across five decoded frames, with separate sprite and mask dimensions | Verified · Native velocity reversal and same-event cues confirmed, leftward return and two flashes timed in the public tutorial | Verified · Matched the same approaching streak across near and far screen separations, with local contrast and length measured |
| 06 Recoil and failure | Verified · Measured one delivered interval from close visual contact to recoil, two from the approach burst to strong recoil, and traced native reaction requests in the same update | Verified · Rightward recoil and approximate displacement measured against a fixed wall switch | Verified · Derived velocity reversal factors for the installed wall and floor branches and identified floor-contact cues | Verified · First visible failure cue localized to trailer frame 750 using adjacent room geometry, with native rewind shader and cue identified | Verified · Traced the installed input gate and measured the first visible control response 1.618 s and 1.465 s after rewind started in two full retries |
| 07 Pixel motion | Verified · Pivot-aligned silhouette dimensions and overlap for 96 cels across 13 movement and recovery clips | Verified · Measured lower landing hold and shorter recovery transition in the public room 11 jump | Verified · Filmed cyan streak and lingering attack fragments, with a separate native trail spawn gate and 0.1 opacity decrement | Verified · Checked zero pivot displacement across 13 clips, measured outline changes at that anchor, and traced coordinate arguments in a body draw path | Verified · Screen-space character accent, flash, and projectile contrast measured against the scene |
| 08 Time effects | Verified · Derived the slowdown and return curves with their per-call acceleration and endpoint checks | Verified · Measured two one-frame visible holds and traced the slash timer, default scaler, and zero-rate countdown in the installed build | Verified · Compared player, bullet and dust horizontal movement terms and spark scale at normal, slowed, and frozen rates | Verified · Traced the HUD's two rate inputs, fixed camera shake increments, and slowdown-sensitive music pitch | Verified · Registered a sword-clash hold during slowdown and matched the cue to a native branch that starts hit stop |
| 09 Camera | Verified · Bracketed the first near-layer response at 87–92 source pixels from center in a published shot and derived the rounded target-gap response in the installed code | Verified · Screen margins measured before and after a ground reversal, pointer look-around projection confirmed in the installed code | Verified · Native opposite-direction impulse, two speed decrements, and peak and clearing updates computed for bullet and slash calls | Verified · Separate near and distant motion measured in the same shot and near-wall masking verified against a visible background control | Verified · Wide framing registered before and after the retry and the following tighter view measured across the trailer cut |
| 10 Sound | Verified · Matched run-up and footstep waveform onsets about 282 ms and 343 ms apart in two published runs | Verified · Material selector order, fallback, and cue IDs checked against 22 measured source WAVs and their length and spectral ranges | Verified · Reflection, evasion, and death cue identities linked to native calls, with measured differences in spectra, duration, and onset within each file | Verified · Timed the audible slowdown cues, measured the soundtrack's 1.000 → 0.433 → 1.000 pitch change, and compared pitch-compensated band gains | Verified · Matched successive death and rewind cues over a continuous soundtrack excerpt and estimated their relative levels in the published mix |
| 11 Motion language | Verified · Named motion and sprite | Verified · Per-cel duration | Verified · Named timeline and sprite markers | Verified · Once, loop, hold, ping-pong | Verified · Every bundled spec parses |
| 12 State conditions | Verified · States and transitions | Verified · Event and speed thresholds | Verified · Multiple interruption windows with tested opening and closing boundaries | Verified · Buffered signals and seekable timeline windows in Inspection Cycle | Verified · Two actors share the motion graph and use separate anchors and seeds |
| 13 Motion coordinates | Verified · Moving joints | Verified · In-place versus authored movement in the shared editor and runtime replay | Verified · Position, rotation, and scale | Verified · Joint-following effects | Verified · Mirrored cel and motion with a facing-relative joint offset |
| 14 Sprite attachments | Verified · Batch pivot presets | Verified · Onion skin | Verified · Per-cel anchors | Verified · Per-cel layer offsets and foreground masking at the frame boundary | Verified · Matching atlas frames retain edits on reimport |
| 15 Contact | Verified · Sensor/contact/receiver overlay | Verified · Regions follow pose transforms | Verified · Contact point and normal | Verified · Event and state-conditioned cues | Verified · Shared timing marker through runtime replay |
| 16 Timeline clocks | Verified · Main schedule plus independent channel clocks | Verified · Global holds and per-motion hit stop with a 1,710–1,746 ms pulse hold in Relay Intercept | Verified · Rate ramps | Verified · Reverse and seek use the timeline plan | Verified · Frame snap and explicit time input |
| 17 Strike and movement effects | Verified · Trail thickness and length | Verified · Pose-driven afterimages | Verified · Directional flash drawn along the authored contact angle | Verified · Ground waves at landing and at motion stop | Verified · Quiet, power, and shield feedback presets on the same motion |
| 18 Particle materials | Verified · Surface-oriented emission | Verified · Repeated floor contacts and friction determine secondary emission within the frame budget | Verified · Materials plus cue condition routing | Verified · Dirt marks stay at the foot plant and expire independently | Verified · Priority and distance budgets |
| 19 Wide areas | Verified · Area, sector, box, polygon | Verified · Pressure Front phases | Verified · Independent wall, level-link, and tile material rules in Mine Resonance | Verified · Nearest-target chains | Verified · World-bound mist persists outside the viewport and reappears as the camera pans |
| 20 Camera and light | Verified · Local light and scene backdrop | Verified · Foreground occluders with independent parallax and depth in preview and export | Verified · Directional shake, damped over time | Verified · Marker-aligned camera keys | Verified · Preview camera and flash strengths with independent controls |
| 21 Sound design | Verified · Independent layered cue timing | Verified · Input-bound gain and envelope | Verified · Material, direction, and pan plus listener-based samples, gain, and filtering | Verified · WAV trim, attack, and release | Verified · Seeded gain, pitch, and sample variation |
| 22 Mixing | Verified · FX, ambience, UI, and voice meters | Verified · Group solo, mute, and gain | Verified · Priority ducking of multiple selected groups and matching exported stems | Verified · Pitch follow and keep modes | Verified · Loop voice and summed stem checks |
| 23 Timeline editor | Verified · Separate motion, camera, visual, and sound tracks | Verified · Cue and camera timing, lifetime, and segment edits | Verified · Relative movement of selected cues | Verified · Frame and contact-marker snap | Verified · Undo and redo, including marker-bound camera edits |
| 24 Reference editor | Verified · Fixed-FPS grid plus forward and reverse seeks in a decoded variable-rate WebM | Verified · Point and range annotations | Verified · Coordinate and timing CSV with indexed frames | Verified · Offset-based follow playback | Verified · Source, timing basis, dimensions, and evidence exported |
| 25 Comparison and reuse | Verified · Shared scene and deterministic inputs | Verified · Marker alignment for pictures and audition audio | Verified · Variant property differences | Verified · Separate afterimage, flash, camera, and audio comparison | Verified · Named equipment presets in the editor, runtime, and batch export |
| 26 Original demo | Verified · Drone braking and landing in Relay Intercept | Verified · Aligned pulse path, redirect flash, and sound | Verified · Three material responses on the same landing | Verified · Four linked nodes and a wide-area light field | Verified · Normal and slow comparison with shared markers in the same scene |
| 27 Genres | Verified · Projectile and range fixtures | Verified · Pressure Front and terrain fields | Verified · Jump, landing, and material-specific platformer footsteps | Verified · Board feedback and puzzle chains | Verified · Weather, machinery, and dialogue |
| 28 Engine delivery | Verified · PNG sheet with per-frame points | Verified · Full mix plus cue and bus stems | Verified · Motion, markers, and clocks in JSON | Verified · Same ZIP imported in Godot and Unity | Verified · Headless variant export plus output protection |
| 29 Quality and performance | Verified · Export timing and WAV onset match | Verified · 55 rendered atlas frames, frame manifests, and PCM checked against v0.3.0 | Verified · Canvas draw and frame timing, sampled JS heap, and peak voices | Verified · Six-scene light and dark check at 390 px with optional contrast outline | Verified · Reduced camera effects and independent keyboard-adjustable flash strength |
| 30 Release | Verified · Two browser and Electron ZIP exports matched entry by entry | Verified · Packaged editor CI exercises reopen and export on three OSes | Verified · v0.3.0 project reopened and export and timing comparison passed | Verified · English language docs and genre examples | Verified · Published v0.4.0 once with English notes, six platform packages, and matching SHA-256 digests |
