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

## Import an external cast

1. Select the caster or target in **Demo Characters**. Open **Import Character** (`캐릭터 가져오기`).
2. Enter a name and choose one PNG, a numbered sequence, a sheet, or a sheet and its JSON. For a sheet without JSON, supply the grid dimensions or select transparent-gutter detection. Inspect the imported frames and pivots before applying.
3. Import, then choose **Use as Demo Character** (`시연 캐릭터로 사용`). Change the role first to assign the same sprite to the other slot.
4. Adjust the placement while paused or playing. Use **Reset** for the scene default, or undo the most recent replacement. Assigning a character leaves the source document intact.

An open project saves the standard sprite package under `sprites/`. The browser offers the package for download when no project is open. Its preview assignment is temporary in that mode. Built-in choices and available project sprite references are restored by workspace and document.

Aseprite JSON hash and array exports retain frame timings and the selected tag. An exported slice named `pivot`, `foot`, `feet`, or `origin` can supply the pivot. TexturePacker is supported through single-page JSON with unrotated packed frames. Include the PNG identified by `meta.image`. The PNG-only path accepts up to 64 files and 23 MiB of input with a frame rate of 1–120 FPS. [Aseprite CLI](https://aseprite.org/docs/cli/) · [TexturePacker atlas settings](https://www.codeandweb.com/texturepacker/documentation/texture-settings)

For Unity, open a local project that contains an `Assets` directory in GSpec. Search the Unity source inventory, pick a PNG Sprite or a Sprite-swap AnimationClip, and choose **Convert and Apply to Preview**. For a downloaded `.unitypackage`, first import into a Unity project and then open that project in GSpec. The converter reads sprite rectangles, pivots, Sprite keys, and supported named animation events.

## Use the sprite in a game

**View GSpec Code** produces a nested sprite cue. **View Placement JSON** captures the two preview roles; paste that data into the field and choose **Apply Placement JSON** to restore the arrangement in a project with the matching sprite files. Use the normal sprite editor for frame edits and markers. A marker named `idle`, `charge`, `action`, or `recovery` identifies a preview pose. A frame anchor named `foot` specifies the ground contact.

**Scene PNG** captures the current preview with its visible characters. Use the normal transparent export for an effects-only atlas; add the generated sprite cue to the source to make a character an authored part of the output.

- **Unity**. Export a normal engine pack after you add the character sprite cue. Map hand, mouth, and muzzle metadata to your game objects where the effect originates. [Unity importer](language.md#unity-import)
- **Godot**. A `SpriteFrames` resource on `AnimatedSprite2D` can play the authored frame sequence using the manifest durations. Keep the character scene and effect scene as separate nodes if you need to swap the actor during play. [Godot SpriteFrames](https://docs.godotengine.org/en/stable/classes/class_spriteframes.html)
- **GameMaker**. Use the manifest frame ordering and GSpec pivot as the sprite origin, then convert each clip's time to the project's sprite speed units. [GameMaker Sprite Editor](https://manual.gamemaker.io/lts/en/The_Asset_Editors/Sprites.htm)
- **Web**. Use the same sprite cue when exporting a runtime pack for the web player. [Engine and web imports](language.md#godot-gamemaker-and-web-import)
