# Character artwork

GSpec packs these two original assets from transparent ImageGen atlases. Each source is 1254 × 1254. Each packaged sheet is 627 × 627, with crop-local anchors and the pose order idle, charge, action, recovery. The animation markers are authored in GSpec.

| Character | Package | Original PNG SHA-256 |
| --- | --- | --- |
| Frost Weaver | [frost-weaver.sprite.json](../sprite-samples/frost-weaver.sprite.json) | `62bc290fc00f578913abffa7f81db770bb0cc77958c0a31f01726bfddc5f80ed` |
| Orbit Drone | [orbit-drone.sprite.json](../sprite-samples/orbit-drone.sprite.json) | `fe071a1bc6a474e019320fe843c53872e52477bcff3a637cdb49b9d990c425d5` |

The [Frost Field Kit](../examples/frost_field_kit.gspec) uses a crop of the same mage atlas for its UI portrait. Its frost charm and hazard marker are independent authored sprites with distinct silhouettes. The preview supports locale selection and focus-scoped gamepad activation on buttons. [Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/getGamepads)

## Frost Weaver prompt

Create a game sprite atlas, square canvas, exactly four FULL-BODY poses of one original ice mage for a side-view 2D action game, with real transparent alpha. Grid has exactly two rows and two columns with broad clear empty gutters and margin so sprites never touch. Top-left idle facing right, top-right crouched charge facing right, bottom-left casting arm fully stretched horizontally to the right with open fingers, bottom-right recovering stance facing right. Same adult compact cartoon proportions, physical height, clothing, and identity in each pose. Original pale-teal winter cloak with asymmetrical slate-blue hem, lavender inner tunic, warm copper belt, snow-white swept-back tuft visible below hood, small frosted bracers. Readable feet planted at identical ground heights within their own cells. Image suitable at 42px preview height, crisp graphic ink outlines and clean hand-painted cel shading. Plain transparent background, no text, letters, tile borders, shadows, floating particles, frost effects, weapons, overlays or decorative framing. The entire silhouettes of all four poses must fit in their cells.

## Orbit Drone prompt

Create a game sprite atlas, square canvas, 2x2 four animation poses of one original character drone for a side-view 2D shooting game, with actual transparent alpha. Exactly two rows and two columns with broad clear empty gutters and outer margin so subjects never touch. Facing right in all cells. Top-left neutral hovering, top-right tilting and aiming with short barrel forward, bottom-left recoil pose with same visible right-pointing muzzle and sprung suspension, bottom-right recovering and releveling. Preserve identity and core height across frames: rounded dark navy flying shell, distinctive double-fan silhouette, cream ceramic cheeks, two thin orange struts, brilliant turquoise glass eye-sensor and a short graphic muzzle on right. Readable side silhouette at 42px. Crisp dark outline and quality hand-painted 2D cartoon cel shading. No sparks, muzzle flash, beam, trails, ground, shadows, people, lettering, tile borders, backdrop or decoration. Each entire silhouette stays inside its cell.
