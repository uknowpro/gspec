# GSpec feature upgrade progress

Baseline `2841748` on `work/gspec-next-300`. The 300-item backlog defines 20 stages. Each stage has one implementation commit with its verification record.

## 01 Example and reuse workflow

| Items | Verification |
| --- | --- |
| 001–002 | The workbench tests verify blade length, swing angle, strike duration, water persistence, charge orbit, fusion order, and beam reach. |
| 003, 005–006 | The browser smoke test opens both examples through the Combat skills picker, observes animated pixels in the selected interval, and downloads a valid top-down starter. Unit tests parse the three starter layouts. |
| 004, 013 | Bundle tests reopen compact and nested components with relocated sprite paths. An authored-cast fixture checks that the exported cast resolves from the copied files. The browser smoke test downloads the editable ZIP and inspects its contents. |
| 007–008 | Named presets apply coordinated color, size, and timing values. Both examples expose close-range, extended-range, and boss presets with sparse input overrides. |
| 009–010 | The browser smoke test checks the required anchor display and restores the saved caster choice. Replay records also retain target settings, game-event terrain, material, and background mode. |
| 011–012 | The browser smoke test extracts a cue and verifies the sampled frame and event schedule. The connection JSON includes coordinates, input units, and marker times. |
| 014 | The browser smoke test switches between preview and game resolutions and restores a saved pivot. |
| 015 | The workbench tests check each example's default, minimal, and economy schedules and verify that the cheaper variants reduce the particle count. |

Run `go test ./...` and `node --test` from the repository root. Build the portable CLI, then run `node desktop/skill-workbench-smoke.mjs <gspec binary> <Chromium binary>` with Node.js 24.

## 02 Combat timing and reactions

| Items | Verification |
| --- | --- |
| 016–017 | The browser test edits the attack phase form and checks the changed marker in the connection JSON. Runtime tests exercise all five contact outcomes with one attack. |
| 018–019 | Tests check charge scaling between tempos and record exactly one cancellation burst when a hit interrupts the charge. |
| 020–024 | Test cases cover distinct hit times, per-target intervals, overlap budgets, defeat cutoffs, area-derived impact strength, and tempo-dependent timing. |
| 025–026 | Tests compare left and right visual direction, shake direction and stereo pan, plus floor and wall emission normals. |
| 027–029 | Tests verify motion-only holds, contacts at matching actor anchors, and a target's interpolated displacement. The preview exposes the before/after position guides. |
| 030 | The same exported effect processes a new host attack event at different timing. Hit, miss, block, parry, immune, cancellation and defeat use the same rehearsal source. |

## 03 Sword strokes, projectiles, and rapid movement

| Items | Verification |
| --- | --- |
| 031–033 | Geometry tests inspect both blade rails, cap shape and extension, and both endpoints at a reduced sample count. |
| 034–037 | Tests compare the painted crescent geometry at two ages, intersecting routes, independent rim and core travel times, and dagger, greatsword, and spear scale presets. |
| 038–041 | Tests check the scabbard mask until draw, stationary imprints at two different blink locations, independent body and blade decay, and the fast-motion smear threshold. |
| 042–044 | Tests verify both sides of a reflected trail, overlapping light in one ribbon group, and pose-specific layer changes during the blink swing. |
| 045 | The browser smoke test opens and renders Crossing Slash, Scabbard Flash, and Blink Cut after changing weapon or reach presets. |

## 04 Energy beams and beam duels

| Items | Verification |
| --- | --- |
| 046–047 | The energy tests check hand midpoint tracking and the change in orb and ribbon scale as the hands move closer. |
| 048–053 | Tests inspect tapered and turbulent beam geometry, distance-triggered pressure rings and sparks, camera-independent anchors, delayed moving-mirror reflections, and pass/reflect/stop markers. |
| 054–055 | The browser smoke test moves a shared clash point and exports it. The engine test passes a new clash point to the same exported effect and samples both beam paths. |
| 056 | Tests compare the sound with and without the fade envelope, verify the shared visual fade window, and check silence after the cutoff. |
| 057–059 | Tests verify the oversize orb options, separate ground reference, distance-triggered effects, contact shock, rising debris, and late rumble. |
| 060 | Energy Arena contains the charge shot, short volley, opposed beams, and boss landing. Its stronger preset is rendered by the browser smoke test. |

## 05 Dynamic domains and area feedback

| Items | Verification |
| --- | --- |
| 061–064 | Tests use the same template in viewport, world, and actor coordinates. They check two boundary directions, shape growth, and birth-relative pivots for carried particles. |
| 065–067 | Tests check isolated room masks, moving and forecast safe regions, and priority plus additive or replacement blend configuration. |
| 068–069 | Projectile and listener paths each generate enter and exit events. Tests verify that the reactions match the crossing time and that listener cues fade visual and audio levels. |
| 070–073 | Tests compare offscreen and visible particle counts, linked room activation times, interpolated split/merge, and fragments traveling out from a configurable boundary point. |
| 074–075 | Tests check projected viewport proportions at different aspect ratios. The browser smoke test renders Violet Enclosure and verifies the actor, world, and screen exports. |

## 06 Water, frost, and snow

| Items | Verification |
| --- | --- |
| 076–079 | Tests check variable ribbon width and asymmetric roll, extra foam at bends, the size bias of gravity and splitting, and a compressed ripple aligned with a wet surface. |
| 080–082 | Tests compare the wall, cutter, and breaker presets, verify the underwater bubbles and veil, and check reduced deep-water reflection and splash range. |
| 083–084 | Crystal geometry tests check axial growth before branching, different face and edge polygons, and a moving highlight across stationary facets. |
| 085–086 | Tests verify that spreading cracks stay inside the bank and droplets continue while the wet mark appears. |
| 087–088 | Tests compare horizontal snow streaks and increasing fog density, name the sheltered side of a surface, and verify that the wake changes the particle pattern. |
| 089–090 | Tests match the projectile's arrival to the material branch. Chromium verifies two different contact images and checks frame contrast in daylight, a dungeon, and a snowfield. |

## 07 Fire, wind, lightning, and poison

| Items | Verification |
| --- | --- |
| 091–094 | Tests compare flame layer widths and decay, smoke and ember inertia, front and back opacity, and two branches that wrap around a wall. |
| 095–096 | Flight tests verify separately tuned fireball phases and rotating shaft fire with smoke left at earlier positions. Existing isolation presets still pass. |
| 097–098 | Tests check wind blade, dust, and leaf delays, vortex scaling with radius and height, and rotation changes at a fixed particle count. |
| 099–101 | Tests verify leader, strike, and residual path timing, explicit host target order and simultaneous branches, and attenuation across conductive tiles. |
| 102–104 | Tests verify rising bubbles above fog, a trace attached to the actor after exit, and two named reactions dispatched from game events. |
| 105 | Chromium toggles the grayscale preview, checks differences in shape, position and luminance across the four spells, and exports the host routing and reaction data. |

## 08 Particle and terrain contact

| Items | Verification |
| --- | --- |
| 106–109 | Tests catch a fast particle on a thin slanted surface, compare material friction and bounce, verify rotating and moving geometry, and check the direction and material tint of sparks. |
| 110–111 | Tests exercise wind at the boundary and inside the fade distance, plus overlapping attraction and repulsion. |
| 112–114 | Tests compare widening around bends, sample intervening points on a fast path, and check seeded positions and age across repeated loop seams. |
| 115–117 | Tests check secondary budget allocation and preserve warnings and contact particles under load. Chromium follows a particle through birth, forces, contacts, and death, then edits the source gravity and measures again. |
| 118–120 | Tests sample long-running rain, ash, and dust counts and verify that spent particles clear. The course and browser smoke test use the same trace controls for angled tiles, a rotating wall, a moving platform, and water. |

## 09 Composition, bloom, and materials

| Items | Verification |
| --- | --- |
| 121–124 | Tests compare screen and additive glow, calculate outline width on contrasting sprites, separate material regions, and check three independent grade scopes. |
| 125–128 | Tests verify world-unit ribbon texture spacing after trimming, a feathered distortion mask, separate wave and glow and dissolve controls, and one-pass versus three-pass refraction. |
| 129–132 | Tests verify rotated normal lighting, light radius in world and screen coordinates, bloom scaling with canvas resolution, and repair of low-alpha dark edges. |
| 133–135 | Chromium compares Unity and Godot profiles using Ion Materials, verifies the transparent PNG and recommended blend, and matches the live preview to the baked PNG. Godot 4.7.2 renders the same shader with mean RGB distance 0.0029 on a 0–1 scale. The Unity Editor declined the native run with license exit code 198. |

The material smoke test saves the selected export ZIP when given a third output path. For the Godot comparison, extract the archive into a test project's `pack` directory, copy the Godot material integration and `desktop/material-engine-smoke.gd` to its root, import the textures, and run the script with the Compatibility renderer.

For an activated Unity Editor with URP, place the extracted archive in `Assets/GSpecSmoke/pack`, the Unity sprite material shader in `Assets/GSpecSmoke`, and the Unity material importer and `desktop/MaterialUnitySmoke.cs` in `Assets/GSpecSmoke/Editor`. Run `MaterialUnitySmoke.Run` in batch mode with graphics enabled.

## 10 Depth, height, and occlusion

| Items | Verification |
| --- | --- |
| 136–140 | Tests vary height and depth independently, measure the shadow gap and depth-scaled blur, check two overlapping actor hulls, and verify the fog silhouette data. |
| 141–144 | Tests compare perspective and parallel views of the same world position, check rolling ribbon rails and stable UV direction, and exercise billboard transitions and ring alignment. |
| 145–148 | Tests apply a host normal to a ground decal, check friction after a bounce and height-bounded masking, and trigger a new contact from engine event JSON. |
| 149–150 | Chromium renders three presets and checks the world-to-engine readout and exported contact tracks. The engine test samples the beam and confirms that each preset reproduces its world coordinates. |

## 11 Camera, screen effects, and timing

| Items | Verification |
| --- | --- |
| 151–154 | Tests keep both moving subjects in three ratios, tie screen motion and beam timing to one clock, move framing from apex to contact, and check retaining and clearing particles on cuts. |
| 155–157 | Tests compare wall-clock inversion and monochrome durations, derive speed-line angle from camera travel, and confirm the same contact frame in normal, subdued, and silent presets. |
| 158–161 | Tests verify shake blending and the return from a canceled shot. Chromium checks backdrop-only focus and separately measures the colors under scene, HUD, and combined inversion. |
| 162–165 | Tests and Chromium compare control and presentation time, route feedback to one camera, and render three aspect crops. The boss sequence shows charge, hit stop, burst, and return. |

## 12 Playable genre templates

| Items | Verification |
| --- | --- |
| 166–168 | Tests distinguish projectile silhouettes and paths, keep the safe lane visible during a crossfire, and dispatch separate miss and shield responses. |
| 169–171 | Tests exercise four combat outcomes with the same collision geometry, retain on- and offscreen RPG contacts, and keep the dungeon landing mark above ground and aerial layers. |
| 172–175 | Tests compare three platform materials, check stealth footstep cutoff, distinguish ranked elemental presets, and enforce the defense particle budget. |
| 176–179 | Tests compare timing and shapes at the rhythm bar, preserve puzzle piece centers, vary sports effort and direction, and rehearse four exploration interactions. |
| 180 | Tests and Chromium replay all eleven scenes with the original and alternate performers and palettes. Chromium exports a shooter archive. A Linux x86-64 guest serves the project API, guide source, and camera runtime. |

## 13 Characters, sprite editing, and motion

| Items | Verification |
| --- | --- |
| 181–182 | Chromium imports a three-frame sheet with transparent padding. It proposes editable alpha bounds, propagates hand, foot, and blade-tip anchors, and lists the deliberately displaced frame for review. |
| 183–185 | Tests keep a rotating socket at the same coordinates through a tool swap, preserve pose layer order, and measure each arm bone and hand contact on the moving charge orb. |
| 186–188 | Tests verify foot alignment at a join and across contact intervals at two playback rates. A separate strike parameter changes the cue time. |
| 189–192 | The cast picker reports each built-in style, native frame dimensions, and anchor defaults. The actor matrix reports six placeholder directions, and tests verify the alternate mirrored weapon. Chromium shows a measured head, hand, foot, and weapon reach comparison. |
| 193–195 | Tests replace the visual only inside its segment and preserve cue timing. Chromium applies trim, palette, and flip together, compares the original pixels, verifies the saved recipe, and inspects an alternate character aligned at the hit position. |

## 14 Sound synthesis and timbre

| Items | Verification |
| --- | --- |
| 196–199 | Tests independently remove the three parts of each weapon preset, distinguish short and deep charge, compare the three energy bands, and verify pulse modulation against the moving duel center after a runtime round trip. |
| 200–205 | Tests measure the effects of fire and ice burst density, distinguish drop and wave and both toxic textures, verify stereo wind, and isolate the first audible reflected thunder arrival with the direct channel turned down. |
| 206–209 | Tests analyze 32 weapon takes, render grains only from two selected source spans, preserve the opening WAV samples while tuning the tail, and retain distinguishable attack and launch audio in the small-speaker frequency band. A regression check confirms that a sprite-only interval preserves the underlying sound. |
| 210 | Chromium displays attack, peak, high-frequency energy, and small-speaker level across skill, environment, and UI presets. It verifies that changing the weapon preset changes the report and exports a WAV archive. |

## 15 Sample editing, spatial audio, and synchronization

| Items | Verification |
| --- | --- |
| 211–215 | Tests place a detected source transient at frame 132 within 2 ms after trimming either endpoint, and preserve contact even when the pre-roll starts before time zero. Chromium updates draft seam metrics and applies a selected source frame. Loop phase and the post-cancel tail have independent checks. |
| 216–220 | Tests track gain, bandwidth and stereo width as a projectile passes a moving door, compare early and late indoor/outdoor returns, preserve a priority hit under ambience overload, and distinguish wall, stretch and follow clocks. |
| 221–225 | Chromium shows the localized English and longer Spanish caption and compares the selected layer, buses and mix. Tests derive caption times from replacement speech, measure intersample peaks, and compare contact frames through synthesized, silent, and WAV hit variants. |

## 16 Nested recipes, typed parameters, and component contracts

| Items | Verification |
| --- | --- |
| 226–231 | Tests follow inherited fields to both levels of a nested group, resolve shared colors and WAVs, pass typed curves and ranges through a component, reject inverted marker order and invalid key formulas, and preserve a source line across six repeated cues. |
| 232–235 | Tests flag disabled dependencies by preset, check public contract members and revision compatibility, retain cycle and duplicate validation, and rewrite caller references and preset keys through an alias change. Chromium applies the rename in the editor. |
| 236–240 | Chromium compares schedules and PCM and draws five pixel-identical frames from the compact and expanded recipes. The inspector downloads the input JSON Schema. The CLI previews two files in order and reports their proposed changes. Tests include invalid bounds with the source path, selected preset, and resolved parameter trace. |

## 17 Source editing and visual placement

| Items | Verification |
| --- | --- |
| 241–245 | The editor shows the active field's range and unit. Chromium selects a beam socket from the rendered canvas, drags it while keeping its typed input reference, restores both axes with one Undo, and keeps the last successful preview while a spelling error is present. |
| 246–250 | Tests verify proportional edits, changed-key markers, shortcut collision checks, and camera projection round-trips. Chromium starts a padded rehearsal loop at 350–750 ms. Compare mode can use the left view's camera and existing time alignment. |
| 251–255 | Chromium previews and applies a single diagnostic correction. The inspector can reveal and focus a search match inside advanced fields. Three-way merge tests cover disjoint and overlapping changes. Local drafts retain the saved text alongside the draft and show both with the current disk text. Chromium keyboard events open the sample, change a parameter, play the preview, choose a visual export, and create a ZIP. |

## 18 Host engine interchange

| Items | Verification |
| --- | --- |
| 256–258 | The version 1 contract uses downward-y pixels and milliseconds. Tests compare preview and engine placement and reject invalid coordinates and clocks. Chromium reads two casts and steps into the selected recorded contact. Unity sample `GSpecBeamRecording` writes tracked target and obstacle samples for this same control. |
| 259–261 | The Unity import menu reports the pipeline and Opaque Texture setting, and previews the sibling baked PNG. Godot 4.7.2 executed the sample scene and emitted both physics signals at 483.333 and 1683.333 ms. Its local → canvas → camera → world check reported 0.000022 px of round-trip error. |
| 262–265 | The sample generator opened the CLI's GameMaker interchange archive and produced a `.yyp` with 7 individual PNG frames, its authored pivot and markers, and original GSpec audio encoded to Ogg. The GML room starts, changes rate, and cancels playback through the player's controls. Unit tests simulate web background gaps and return, and check per-instance clock, audio and marker cleanup. |
| 266–270 | Tests cover multi-player ordering, late contact without rewinding, missing live capabilities with bake fallback, and stable generated IDs with preserved user settings and connections on reimport. The sword, duel and domain plans produce the same marker and audio schedule through four target conversions. Native Unity remained blocked by the local Editor license. The GameMaker IDE and runner were unavailable for native playback. |

Load `integrations/host-recording.json` under the preview's host recording form. To run the boundary scene, use `godot --headless --path integrations/godot/host_demo -- --verify`. For GameMaker, extract the output of `gspec builds gamemaker`, pass its `gspec.gamemaker.json`, a new project directory, and an optional Ogg render to `node integrations/gamemaker/make-demo.mjs`, then open `GSpecDemo.yyp`.

The adapter settings follow the [Godot Area2D signals](https://docs.godotengine.org/en/stable/classes/class_area2d.html), [Godot canvas transforms](https://docs.godotengine.org/en/stable/tutorials/2d/2d_transforms.html), [Unity Opaque Texture setting](https://docs.unity.com/en-us/engine/6000.5/manual/render-pipelines/universal-render-pipeline/urp-reference/universalrp-asset), and [GameMaker Ogg streaming API](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Asset_Management/Audio/audio_create_stream.htm).

## 19 Rendering, recovery, and regression checks

| Items | Verification |
| --- | --- |
| 271–274 | Tests allocate layers and particles across instances after the boss cue, and compare early, late, and backward seeks with stable emitter schedules. The export dialog inherits the preview profile. Timed rendering reuses fixed scenery and draws moving content each time. |
| 275–279 | Tests queue concurrent render reservations, cancel a queued render, and reject work above the cap. The project test reopens the host, reads its PNG checkpoint, and rejects a corrupted replacement. A fixed atlas keeps the same page and slot after a local trim edit. Timing tests cover 30, 60, and variable FPS. The preview audit compares edge colors on white and black backgrounds. |
| 280–285 | A single report lists missing media, lost anchors, and continuous sounds. Original sword, duel and boundary PNG references include lead-in, contact and residue, with premultiplied error tolerance for antialiasing differences. Tests exercise min/max parameter combinations, while parser bounds and the event budget reject extreme input close to its source. Chromium ran 12 document switches and 48 seeks with 89,936 bytes of retained JS heap growth after collection. The quality command can save a JSON report with timings, maximum frame duration, estimated buffers, JS heap readings, and mix peak. |

## 20 Libraries and v0.5.8 distribution

| Items | Verification |
| --- | --- |
| 286–289 | Template filters combine genre, range, view, audio and engine features. The library command finds source references and ZIP provenance, previews path relocation, and preserves SHA-256 for each shared file. Files with identical content share one blob in the exchange archive. |
| 290–293 | A pack records its origin, license terms, and required engine features. Preview shows additions, matches, and conflicts. Tests install two immutable revisions and reopen the earlier one. The settings transfer round-trip preserves appearance, recent files and export size profiles by project-relative key. |
| 294–297 | The release workflow holds an old Windows archive open during upgrade, verifies candidate startup before replacement, exercises a deliberately broken upgrade, and compares an installed Linux `.deb` against the extracted portable GSpec for variable-rate rendering and PCM24 audio. Each platform produces a quality JSON report. |
| 298–300 | The release audit maps each SHA-256 digest to a platform and install method. Jobs record the candidate ref and verification state, the tag workflow owns publication, and the app reports its running version. Browser smoke copies and customizes a template, previews a host recording and exports by keyboard. |
