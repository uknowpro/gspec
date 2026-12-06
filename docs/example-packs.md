# Example packs

Open **Genre packs** in the editor to try the featured packs. Each asset can be used separately. Sequences arrange the selected layers and can be rendered together.

| Pack | What to try |
| --- | --- |
| [Fire Breath Collection](../examples/fire_breath_collection.gspec) | Short bursts, sustained fire, a returning sweep, and lingering embers. |
| [Blizzard Front Kit](../examples/blizzard_front_kit.gspec) | Reduced visibility, a moving freeze, ground rime, and a radial hazard gauge. |
| [Ballistics Range Pack](../examples/ballistics_range_pack.gspec) | Curved flight, a bank shot, a beam, a metallic hit, and a projectile icon. |
| [Platform Contacts Pack](../examples/platform_contacts_pack.gspec) | Landings, wall jumps, double jumps, a jump icon, and surface-dependent sounds. |
| [Puzzle Board Pack](../examples/puzzle_board_pack.gspec) | Combos, a rejected move, rewards, board feedback, and a UI skin. |
| [Shifting Weather Pack](../examples/shifting_weather_pack.gspec) | Rain, snow, fog, parallax scenery, and a looping ambience. |
| [Prop Interaction Pack](../examples/prop_interaction_pack.gspec) | A lockbox, sliding door, and track switch with motion, contact markers, sounds, and game data. |

## Export one asset, a sequence, or the pack

Open a pack and choose an item in the selection list. Use **Export selection** for that item or **Export pack** for the full inventory. This batch demonstrates all three choices using the same source file.

~~~json
{
  "project": ".",
  "jobs": [
    { "file": "examples/fire_breath_collection.gspec", "asset": "short_jet" },
    { "file": "examples/fire_breath_collection.gspec", "sequence": "four_casts" },
    { "file": "examples/fire_breath_collection.gspec", "bundle": true, "includeSources": true }
  ]
}
~~~

The sample release ZIP stores shared files once. Create an output directory, then run the unpack command with the downloaded archive. Each resulting ZIP includes an inventory and its source files.

~~~sh
gspec builds unpack --into samples gspec-samples-v0.5.5.zip
~~~

## Engine imports

Unity has a unified import menu and generated preview scenes. The Godot importer saves native scenes, frame animations, materials, and UI widgets. GameMaker can use the generated frame PNGs and GML helper. The browser player consumes the same PNGs, WAVs, and frame metadata. The pipeline reports explain which effects use baked assets. [Unity import](language.md#unity-import) · [Godot, GameMaker, and web import](language.md#godot-gamemaker-and-web-import)

For more examples, see the [bundled library](../examples/) and the [pack authoring guide](packs.md).
