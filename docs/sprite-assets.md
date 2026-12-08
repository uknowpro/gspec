# Sprite assets

To use a sprite as a removable caster or target in a preview, see [Demo characters](demo-characters.md).

A version 1 sprite descriptor contains a name, one or more PNG pages, and a sequence of frame rectangles. Coordinates use the top-left corner of the PNG. Each frame defines its own duration in milliseconds and a pivot in local frame pixels. Several frames may refer to the same rectangle. Marker offsets use milliseconds relative to a frame.

Blend modes are `normal`, `add`, `screen`, and `multiply`. Playback is `once`, `hold`, `loop`, or `staged` with an intro, a repeating range, and an ending. A descriptor defaults to normal blending and once playback. It has its own version alongside the existing GSpec source and runtime formats.

In a project, imported assets are saved under `sprites/<name>.sprite.json`. The package holds the normalized descriptor and PNG page bytes. Select individual PNGs or a sheet with its JSON. The importer accepts a sprite-gen strip or a finalized sprite-gen atlas and a selected state.

Add a package to an effect with `cue at=200ms visual=sprite sprite=sprites/burst.sprite.json size=80px lifetime=400ms`. The built-in Projectile Lab layers an additive sprite and ordinary alpha smoke with procedural effects and material-dependent audio.

Frame ordering, timing, crops, pivots, and marker changes are stored in the package's edit overlay. Use **Replace source** to preserve compatible edits by frame index when the count matches. When the count changes, GSpec retains matches with the same PNG and source rectangle and reports unmatched edits. Use the preview comparison to check the result before exporting.

## Optional sprite-gen tool

With sprite-gen installed separately, run `gspec serve --project <folder> --sprite-gen <absolute executable path>`. Electron reads the same path from `GSPEC_SPRITE_GEN` when it opens a project. The sprite inspector then offers local background cutout and image generation. Choose a provider explicitly for generation. Its account, network requests, and charges follow the configured provider. The resulting PNG enters the normal import form for review.
