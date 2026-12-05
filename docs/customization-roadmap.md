# Customization roadmap

The goal is to edit visual and audio layers independently and reuse those choices in several 2D genres. Keep v0.1 source files readable and retain the same editor and runtime in both editions.

| Stage | Work | Acceptance |
| --- | --- | --- |
| 01 | Reference scenes and regression baseline | Define genre scenarios and preserve the v0.1 examples. |
| 02 | Typed parameters | Share ranges, units, defaults, and input validation between source and editor. |
| 03 | Layer inspector | Edit the selected layer and write only its settings back to the source. |
| 04 | Visual parameters | Control emission, motion, sprite details, and blending with a repeatable seed. |
| 05 | Keyframes and timing | Interpolate visual and audio properties and preview impact timing. |
| 06 | Audio mixer | Audition layers, adjust envelope, pitch, filter, pan, and export the same mix. |
| 07 | Variants and A/B | Store named overrides in the source and compare them against a shared base. |
| 08 | Events and materials | Supply impact location, direction, material, target state, and strength at runtime. |
| 09 | Dense effects | Define overlap and voice policies and show active effect and clipping metrics. |
| 10 | Genre samples | Ship combat, projectile, puzzle, survival, material, and environment scenes. |
| 11 | Engine delivery | Preserve selected variants in PNG, WAV, and portable runtime JSON. |
| 12 | Cross-platform release | Verify portable and desktop workflows, then publish a single release. |

## Reference scenes

| Scene | Apply to GSpec | Reference |
| --- | --- | --- |
| Projectile and terrain impact | Separate muzzle, flight, debris, and sound layers. Compare stone and metal in one scene. | [Metal Slug](https://store.steampowered.com/app/366250/) and [Core Keeper](https://store.steampowered.com/app/1621690/) |
| Close-range combo | Compare quick and heavy hits at a locked seed. | [Katana ZERO](https://store.steampowered.com/app/460950/) and [Shredder's Revenge](https://store.steampowered.com/app/1361510/) |
| Dense area effects | Repeat and cap parallel effects without changing a seeded layout. | [Vampire Survivors](https://store.steampowered.com/app/1794680/) |
| Puzzle and HUD feedback | Test success, failure, and rising combo tones together. | [Among Us](https://store.steampowered.com/app/945360/) and [Gomoku Let's Go](https://store.steampowered.com/app/1555400/) |
| Physical impact | Adjust dust, bounce, and collision audio by impact strength and material. | [Human Fall Flat](https://store.steampowered.com/app/477160/) and [Poly Bridge 2](https://store.steampowered.com/app/1062160/) |
| Ambient transition | Establish a weather or scene change using visual and audio curves. | [Core Keeper](https://store.steampowered.com/app/1621690/) |

The release check edits a projectile effect, saves a named material variant, reopens it, and verifies that the exported frames, audio, and runtime payload match the selected variant.
