# Sprite assets

A version 1 sprite descriptor contains a name, one or more PNG pages, and a sequence of frame rectangles. Coordinates use the top-left corner of the PNG. Each frame defines its own duration in milliseconds and a pivot in local frame pixels. Several frames may refer to the same rectangle. Marker offsets use milliseconds relative to a frame.

Blend modes are `normal`, `add`, `screen`, and `multiply`. Playback is `once`, `hold`, or `loop`. A descriptor defaults to normal blending and once playback. It has its own version alongside the existing GSpec source and runtime formats.
