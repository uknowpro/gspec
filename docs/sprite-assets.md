# Sprite assets

To use a sprite as a removable caster or target in a preview, see [Demo characters](demo-characters.md).

A version 1 sprite descriptor contains a name, one or more PNG pages, and a sequence of frame rectangles. Coordinates use the top-left corner of the PNG. Each frame defines its own duration in milliseconds and a pivot in local frame pixels. Several frames may refer to the same rectangle. Marker offsets use milliseconds relative to a frame.

Blend modes are `normal`, `add`, `screen`, and `multiply`. Playback is `once`, `hold`, `loop`, or `staged` with an intro, a repeating range, and an ending. A descriptor defaults to normal blending and once playback. It has its own version alongside the existing GSpec source and runtime formats.

In a project, imported assets are saved under `sprites/<name>.sprite.json`. The package holds the normalized descriptor and PNG page bytes. Select individual PNGs or a sheet with its JSON. The importer accepts a sprite-gen strip or a finalized sprite-gen atlas and a selected state.

Add a package to an effect with `cue at=200ms visual=sprite sprite=sprites/burst.sprite.json size=80px lifetime=400ms`. The built-in Projectile Lab layers an additive sprite and ordinary alpha smoke with procedural effects and material-dependent audio.

Frame ordering, timing, crops, pivots, and marker changes are stored in the package's edit overlay. Use **Replace source** to preserve compatible edits by frame index when the count matches. When the count changes, GSpec retains matches with the same PNG and source rectangle and reports unmatched edits. Use the preview comparison to check the result before exporting.

The importer can split an irregular sheet at transparent gutters. In the sprite editor, **Suggest alpha bounds** finds the visible rectangle inside a selected frame. Edit the four proposed bounds and apply the crop to save it in the overlay. Enter up to 16 exact RGB replacements per frame, such as `#F9C461:#6DE0E3`. Crop, palette replacement, and flip share the overlay, so the original comparison can show the raw frame immediately.

To propagate hand, foot, heel, toe, or blade-tip anchors, author a reference frame and use **Propagate anchors**. The editor estimates positions relative to each frame's pivot and bounds. Its review list flags sets that depart substantially from an existing anchor or extend beyond a frame. Existing anchors remain editable.

The Rig Contact Lab example shows six placeholder directions based on two authored directions, an alternate `mirrorSprite` for asymmetric equipment, and `upperArm` and `forearm` lengths that bend toward a live `reachTo` anchor. The lower part uses the same target and attaches to the upper part through a joint. The body uses `footLock` with `plant` pose keys for contact and `stitch` to join the next take at the preceding planted point. `cycleRate` adjusts cel playback separately from the strike marker. A cue's `segment` can name a `sprite` to replace its visual for an interval measured from the cue start.

## Optional sprite-gen tool

With sprite-gen installed separately, run `gspec serve --project <folder> --sprite-gen <absolute executable path>`. Electron reads the same path from `GSPEC_SPRITE_GEN` when it opens a project. The sprite inspector then offers local background cutout and image generation. Choose a provider explicitly for generation. Its account, network requests, and charges follow the configured provider. The resulting PNG enters the normal import form for review.
