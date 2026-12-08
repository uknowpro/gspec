# Demo characters

Open **Demo Characters** (`시연 캐릭터`) below the effect preview. Choose the caster or the target, then pick a character or hide that role. Size and X/Y offsets apply to the selected role. Enable the guides to see the foot and the selected hand, mouth, or muzzle anchor. The default storm uses the caster anchor for its charge glow. Moving a character leaves the authored effect origin and timing intact.

## Built-in cast

| Character | Example | Poses |
| --- | --- | --- |
| Storm Summoner | Thunder Domain, Fire Breath | Idle, charge, cast, recover |
| Shield Knight | Thunder Domain, Ground Impact | Idle, guard, recoil, recover |
| Star Ranger | Prism Repeater | Ready, aim, fire, reload |
| Forest Courier | Courier Steps | Idle, two walking contacts, wave |
| Survey Walker | Select it for either role | Pixel-art walking frames |

Use `courier_steps.gspec` to compare root movement, foot contact rings, and their footstep sound. Its `demo_route` motion drives the preview caster path. The motion's `visible = false` property hides its drawable while retaining its attachment points and timing. **Prism Repeater** uses its trigger marker for the ranger's action. The effect audio, mute, screen strength, and timeline controls work independently of the character picker. The four cartoon character sheets are original ImageGen artwork for GSpec. The Unity packages reviewed for the art direction were 2D Minimal - Character Maker, 2D Character - Astronaut, and Pixel Units - SPUM Bundle Pack Basic.

Open `patrol_scene.gspec` to switch between a staged preview and a transparent background with cast members. A named `scene` contains named `cast` blocks with a sprite package, a `caster`, `target` or `ally` role, and optional offsets, scale, rotation and flip. Offsets are measured from the role's preview position in stage pixels. Select a cast member in the editor to update its code, or add the current editor placement as a new scene. When the same cast name appears in multiple scenes, apply the changed fields to those scenes together and use one undo to restore them. The scene PNG includes the preview cast. The effect PNG captures the selected time without the preview cast or background.

Open `ranger_split_rig.gspec` to change the walking distance and aim angle separately. The legs alternate between two cels and drive the actor's root. The torso rotates at the current cel's waist anchor, and the sighting cue follows the torso's muzzle. Both layers use rectangles from the same ranger atlas.

Use `align = anchor` to place a named sprite anchor at the caster's effect origin or target's contact point. `anchorClock = action` uses the action pose as the alignment reference while other poses play. Use foot alignment and `elevation` for a lifted actor above its shadow. The preview reports the active point in cropped-frame pixels, stage coordinates, and canvas coordinates.

With foot alignment, `groundMode = surface` keeps the foot on the terrain at the cast member's horizontal offset and rotates around that contact. A scene can use the authored camera track, a fixed camera, or a named cast member as its camera target. Cast offsets and scale may also reference a typed input shared by multiple actors. Incremental build provenance records separate hashes for the effect and the preview cast.

**Blizzard Spell** previews Frost Weaver at the cast marker and the shield knight at the impact marker. **Orbit Drone Range** previews the drone's muzzle and its target at the trigger and shield contact. Both character packages can be opened in the sprite editor and previewed on their own. [Character artwork and provenance](character-art.md)

**Twin Drone Range** uses two cast members with independent `actionMarker` values. The `socket` setting puts each sprite muzzle on a named motion joint. A cue with `facing = socket` takes its initial angle from that joint's motion at emission. The example alternates six flashes at 64 ms intervals.

**Drone Reload Loop** uses clip markers for fire, rest, reload and ready. Changing the exposure of the rest cel retimes the later muzzle light and mechanism sounds together.

**Air Recovery** plays a moving character through lift, airborne impact and landing. Its transition chooses an outgoing transform with `exitAt`, holds it for `blendHold`, then blends over `blendTime` while advancing the incoming track from `enterAt`. Per-motion impact holds let the attached antenna settle on its own timing.

| Preview | Camera | Useful snapshots |
| --- | --- | --- |
| Blizzard Spell | Fixed stage | 470 ms cast, 800 ms impact, 2,680 ms settled snow |
| Orbit Drone Range | Fixed stage | 485 ms trigger, 590 ms first shield contact |
| Twin Drone Range | Fixed crossfire or upper-drone follow | 420 and 484 ms alternating triggers, 588 ms impact |
| Air Recovery | Default stage | 783 ms contact signal, 795 ms hit-stop, 1,110 ms landing |
| Woodland Patrol | Woodland or transparent blocking view | 610 ms signal |
| Refracted Breath | Fixed full-stage view | 380 ms first jet, 540 ms sustained breath, 1,770 ms reflection |

Set a capture time above the scene PNG button to reproduce a frame. The playhead can run at half speed while the camera and preview audio use the same position. Impact shake and the camera track have separate intensity controls.

## Import an external cast

1. Select the caster or target in **Demo Characters**. Open **Import Character** (`캐릭터 가져오기`), or drop the PNG and JSON files onto that button.
2. Enter a name and choose one PNG, a numbered sequence, a sheet, or a sheet and its JSON. For a sheet without JSON, supply the grid dimensions or select transparent-gutter detection. Inspect the imported frames and pivots before applying.
3. Check the selected role and frame order, then import. You can also assign an existing sprite with **Use as Demo Character** (`시연 캐릭터로 사용`).
4. Adjust the placement while paused or playing. Use **Reset** for the scene default, or undo the most recent replacement. Assigning a character leaves the source document intact.

An open project saves the standard sprite package under `sprites/`. The browser offers the package for download when no project is open. Its preview assignment is temporary in that mode. Built-in choices and available project sprite references are restored by workspace and document.

Aseprite JSON hash and array exports retain frame timings and the selected tag. An exported slice named `pivot`, `foot`, `feet`, or `origin` can supply the pivot. TexturePacker archives can use a single sheet, one JSON with multiple textures, or several JSON files output as a multipack. Select every matching PNG and JSON. Rotated rectangles are normalized to upright frames before saving. The PNG-only path accepts up to 64 files and 23 MiB of input with a frame rate of 1–120 FPS. [Aseprite CLI](https://aseprite.org/docs/cli/) · [TexturePacker atlas settings](https://www.codeandweb.com/texturepacker/documentation/texture-settings)

Import all frames to keep overlapping Aseprite tags in a single sprite package. The tags reference shared frame indices and the sprite editor can audition each tag. Use the import tag selector to save a single animation clip.

Open a local Unity project with an `Assets` directory, or select a `.unitypackage` in the Unity source inventory. Pick a PNG Sprite or a Sprite-swap AnimationClip and choose **Convert and Apply to Preview**. The converter reads sprite rectangles, pivots, Sprite keys, and supported named animation events. The viewer inspects the selected archive without writing files into its Unity directories. The local CLI can list a package or project with `gspec unity inspect <project-or-package> [Assets/path]`.

For Godot 4, select a text SpriteFrames resource (`.tres`) with its PNG textures, then choose an animation. The importer supports direct `Texture2D` references and PNG-backed `AtlasTexture` regions. It keeps relative frame times, playback and the animation name. The frame pivot accounts for the atlas margin. Select unique PNG base names if textures are stored in different folders. [Godot SpriteFrames](https://docs.godotengine.org/en/stable/classes/class_spriteframes.html) · [Godot AtlasTexture](https://docs.godotengine.org/en/stable/classes/class_atlastexture.html)

For GameMaker raster sprites, select the sprite `.yy` with its composite frame PNGs. Use the import FPS field to enter the room's step rate for a sprite configured in frames per game frame. An existing sprite frames track supplies the sequence order and durations. The importer retains the per-sprite origin, reports extra tracks and events, and identifies gaps or unsupported keys. [GameMaker Sprite Editor](https://manual.gamemaker.io/lts/en/The_Asset_Editors/Sprites.htm) · [GameMaker Sequence Object](https://manual.gamemaker.io/lts/en/GameMaker_Language/GML_Reference/Asset_Management/Sequences/Sequence_Structs/The_Sequence_Object_Struct.htm)

To use Spine artwork, select the numbered PNG sequence exported from Spine and enter the export FPS. Use the sprite editor to compare crops and adjust pivots per frame. Export a sequence for each action when you need separate clip timing. The Spine source project and its bones, constraints and runtime data require the originating tool and its applicable license. [Spine export](https://en.esotericsoftware.com/spine-export)

## Use the sprite in a game

**View GSpec Code** produces a nested sprite cue. **View Placement JSON** captures the two preview roles; paste that data into the field and choose **Apply Placement JSON** to restore the arrangement in a project with the matching sprite files. Use the normal sprite editor for frame edits and markers. A marker named `idle`, `charge`, `action`, or `recovery` identifies a preview pose. A frame anchor named `foot` specifies the ground contact.

**Scene PNG** captures the current preview with its visible characters. Use the normal transparent export for an effects-only atlas; add the generated sprite cue to the source to make a character an authored part of the output.

- **Unity**. Export a normal engine pack after you add the character sprite cue. Map hand, mouth, and muzzle metadata to your game objects where the effect originates. [Unity importer](language.md#unity-import)
- **Godot**. A `SpriteFrames` resource on `AnimatedSprite2D` can play the authored frame sequence using the manifest durations. Keep the character scene and effect scene as separate nodes if you need to swap the actor during play. [Godot SpriteFrames](https://docs.godotengine.org/en/stable/classes/class_spriteframes.html)
- **GameMaker**. Use the manifest frame ordering and GSpec pivot as the sprite origin, then convert each clip's time to the project's sprite speed units. [GameMaker Sprite Editor](https://manual.gamemaker.io/lts/en/The_Asset_Editors/Sprites.htm)
- **Web**. Use the same sprite cue when exporting a runtime pack for the web player. [Engine and web imports](language.md#godot-gamemaker-and-web-import)
