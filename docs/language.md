# GSpec language

`gspec 1` selects version 1. Older files without the declaration use version 1. Use `//` for line comments or a standalone `#` comment line.

## Nested blocks

Use named blocks to group declarations, then place one setting on each line. A cue can contain `timing`, `placement`, `visual`, and `audio` blocks. Put specific controls in `visual → particles`, `visual → mask`, `audio → envelope`, or `audio → sample`. The parser checks which settings belong in each block.

The [Recipe Workbench](../examples/recipe_workbench.gspec) shows nested `cuegroup` defaults, optional groups with `enabled`, and `repeat` blocks with ordered time offsets. The closest default supplies any omitted cue setting. Edit the source cue to change all repeated instances. The recipe inspector lists the originating default for each inherited value, compares compact and expanded playback, and saves the public input JSON Schema.

An input of type `theme` can hold color and WAV slots such as `focus:#76DCAF|contact:audio/hit.wav`. Use `input.theme_name.focus` and `input.theme_name.contact` where a color or WAV is expected. A component can expose selected inputs, marker names, and parameter values through `exportInputs`, `exportMarkers`, and `exportValues`. Bind a public component input to a parent parameter to pass a whole curve or range, preserving its type and units. Match a component's `revision` in the `use` block to detect mismatches when loading a file.

Declare `order` with `ordered` marker names and an optional `markerGap`. Keyframes accept a typed input value or a `formula`, whose result must fit the key property. The recipe checks evaluate authored presets and selected input bounds, with a path and resolved values for failures. `gspec inspect` includes the schema and checks in JSON. `gspec migrate --project . effect.gspec second.gspec` prints one JSON line per file with the original and proposed block source.

```gspec
gspec 1

effect "burst" {
  timeline {
    length = 1.2s
  }

  input "power" {
    default = 60
    min     = 0
    max     = 100
    unit    = "%"
  }

  marker "hit" {
    at = 280ms
  }

  cue "burst" {
    timing {
      at       = 0ms
      sync     = marker.hit
      lifetime = 500ms
    }

    visual "particles" {
      color = "#80CDFF"
      particles {
        amount   = 28
        speedMax = 150px/s
      }
    }

    audio "impact" {
      gain = input.power
      envelope {
        attack = 5ms
      }
    }
  }
}
```

`input.power` and `derived.radius` reference values. `marker.hit` references a timeline marker. A `variant "dusk"` can contain several named `cue` blocks. Use `visual { … }` and `audio { … }` inside an override to keep the existing visual or sound type. A motion can own `pose`, `root`, `joint`, `phase`, `zone`, `motionmark`, and `flight` blocks. Put `key "opacity"` and `segment` inside their cue.

`actor` can own directional views, equipment, and outfits. `machine` can own states and transitions, `motionclip` can own cels and clip markers, and `music` can own patterns. Use a `use "alias"` block for a reusable component. For supported list fields, use a single-line list such as `choices = ["calm", "storm"]`.

The built-in examples and editor-generated declarations use blocks. The code toolbar's block formatting action also expands compact source and aligns its assignments. [Nested Surge](../examples/nested_surge.gspec) · [Expedition Wardrobe](../examples/expedition_wardrobe.gspec)

See the [generated block schema](block-schema.md) for the available settings and child blocks. You can format a selection of complete effect declarations or enable formatting on save.

Arrays and maps accept multiple lines and a trailing comma. Use arrays for choices and per-axis vector bounds, and maps for preset inputs or outfit slots. Triple-quoted text preserves line breaks and strips shared indentation. Escape quotes and backslashes inside regular strings.

Set `type = integer` or `step = 0.25` for discrete inputs. A vector may use bounds such as `min = [-20, 0]` and `max = [20, 100]`. Frame quantities in formulas and input bindings use the timeline FPS.

## Block reference

A cue-based effect declares a timeline and one or more cues. See [Puzzle Chain](../examples/puzzle_chain.gspec) for a repeated visual and sound driven by an input.

| Block | Settings |
| --- | --- |
| `input` | Named editor control. Numeric inputs use `default`, `min`, `max`, and an optional `unit`. Additional types are `choice`, `boolean`, `color`, and `range`. |
| `derive` | Named number calculated with `+`, `-`, `*`, `/`, and parentheses. Declare the result `unit` for a physical quantity. |
| `timeline` | `length` in milliseconds, optional `seed`, `loop`, `visualLimit`, and `voiceLimit`. |
| `cue` | `at`, optional repeat `count` and `every`, target, visual, audio, and appearance. |
| `key` | Named `cue`, `property`, cue-relative `at`, `value`, and optional `ease`. |
| `impact` | Timeline `at`, optional visual `hold` in ms, target `motion`, and preview `shake` in px. |
| `variant` | A name and one or more nested `cue` blocks containing the settings to override. |
| `preset` | A `name`, optional `variant`, and optional comma-separated `inputs` as `name:value` pairs. |
| `marker` | A unique `name` and timeline `at`. Cues and impacts can use `sync=@name`. |
| `motion` | A named motion layer with an optional `sprite` path, `target`, `anchor`, `size`, `color`, `layer`, `flip`, and `playback`. |
| `pose` | A `motion` name and either an absolute `at` or `sync=@marker` with a signed `offset`. Set `x`, `y`, `angle`, `scale`, `ease`, and an optional 1-based sprite `frame`. |
| `flight` | Generate motion poses between named `launch` and `land` markers. Configure speed, maximum range, path, orientation, and optional split branches. |
| `joint` | A named attachment at local `x` and `y` on a `motion`. Use `target=attached anchor=<joint name>` on a cue. |
| `zone` | A debug region with a name, `motion`, local position, `radius`, and `role=contact`, `receiver`, or `sensor`. Schedule it with `at` or `sync=@marker` and set its `lifetime`. |
| `clock` | Apply `rate` to `channel=motion`, `visual`, `camera`, or `audio` during `at` and `length`. `ramp` blends the rate. An optional `variant` limits the clock to that version. |
| `bus` | Set `gain` and `mute` for one `audioGroup`. The editor can also solo a group for preview. |
| `machine` | Set the `initial` motion state. |
| `state` | Associate a `name` with a `motion` and a minimum `lock` before the next transition. |
| `transition` | A `fromState` to `toState` transition triggered by `when`, with optional `minSpeed` and `buffer`. |
| `camera` | Add a camera key at `at` or `sync=@marker`, with pan `x` and `y`, zoom `scale`, tint `color` and `opacity`, and `ease`. |
| `segment` | Play a named `cue` only inside the enabled `at` and `length` intervals. `active=false` mutes an interval. Time is relative to each cue start. |

Numeric cue fields accept a literal with its unit or `$inputName`. Input values are clamped to the declared input range and the setting's range. For a count binding, zero suppresses the cue.

Use `type=vector default=12:-24` with numeric bounds and read its components as `$origin.x` and `$origin.y`. A `type=palette` defines slash-separated colors such as `core:#FFFFFF/rim:#458AFF`, addressed as `$colors.core`. A `type=curve` uses slash-separated progress and multiplier pairs such as `0:0/0.25:1/1:0` and binds to `sizeCurve`, `opacityCurve`, or `gainCurve`. Time literals accept `ms`, `s`, and `f`, with frame values scaled by the timeline's `fps` setting, which defaults to 60.

Map a shared input to a new range with `derive name=radius unit=px value=map($power,0%,100%,20px,120px)`. Use `visibleWhen=mode:advanced` for controls that depend on a choice or boolean. A `require` row validates relationships with `left`, `op`, and `right`, for example `require name=coverage left=$origin.x op=lte right=$radius`. Set `seedScope=asset|source|cast|layer` on the timeline to choose which inputs contribute to random variation. The editor shows resolved bindings and can save an expanded `.gspec` with component uses inlined.

The editor pairs numeric sliders with exact values and lets you restore a parameter group to its defaults. Shift-select layers to set a shared property or change each value by the same amount in one undo step. Moving selected marker-linked cues changes their offsets. Use the shared-marker action to move every cue and pose bound to that marker. Flight landing markers follow the path and host contact.

Load a local PNG, JPEG, or WebP behind the preview and open the frame comparison to inspect nearby poses, including both sides of an active preset comparison. The image stays local to the preview.

The same references can drive motion settings, poses, and marker times. A marker driven by a parameter shows its resolved time in the editor. Set `label`, `description`, and `group` to organize the controls. For example:

```gspec
input "distance" {
  default = 180
  min     = 50
  max     = 280
  unit    = px
  label   = "Distance"
  group   = "Flight"
}

input "speed" {
  default = 300
  min     = 150
  max     = 600
  unit    = px/s
  group   = "Flight"
}

input "sparks" {
  type    = range
  default = 40:140
  min     = 0
  max     = 320
  unit    = px/s
  group   = "Impact"
}

input "palette" {
  type    = color
  default = #FF8A42
}

input "particle" {
  type    = choice
  default = dot
  choices = dot,streak
}

input "silent" {
  type    = boolean
  default = false
}

derive "arrival" {
  unit  = ms
  value = 200ms+$distance/$speed
}

marker "hit" {
  at = derived.arrival
}

cue {
  timing {
    at   = 0ms
    sync = marker.hit
  }
  visual "particles" {
    color = input.palette

    particles {
      shape    = input.particle
      speedMin = input.sparks.min
      speedMax = input.sparks.max
    }
  }
  audio "impact" {
    mute = input.silent
  }
}
```

Use quotes for labels and formulas containing spaces. For a range, use `.min` and `.max` to reference individual bounds. Use an explicit unit on values inside a formula. A legacy unitless input still binds directly to the target field in its native unit.

| Controls | Examples |
| --- | --- |
| Placement | `target=origin\|impact\|line\|area\|nearest\|attached\|screen\|terrain`, `spread=60px`, `offsetX=8px`, `offsetY=-5px`, `facing=relative`. |
| Trigger | `when=hit` or another event name. Use `material=stone\|metal\|wood\|dirt\|water\|glass` for surface-specific cues. Defaults are `any`. |
| Visual | `visual=ring\|flash\|glow\|particles\|trail\|tracer\|arc\|bolt\|rain`, `color=#83F6D2`, `size=22px`, `opacity=85%`, `blend=add`, `thickness=2px`, `trailLength=48px`, `bloom=8px`. |
| Emitter | `amount=28`, `direction=-90deg`, `cone=65deg`, `speedMin=50px/s`, `speedMax=210px/s`, `gravity=300px/s2`, `spin=360deg/s`, `lifeSpread=45%`, `shape=streak\|dot\|square`. |
| Audio | `audio=impact\|thunder\|bell\|rain\|whoosh\|sample`, `gain=70%`, `pitch=440Hz` for a bell, `delay=15ms`, `attack=4ms`, `release=65ms`, `pan=-40%`, `filter=lowpass\|highpass\|none`, `cutoff=1800Hz`, `mute=true`. |
| Samples | Use a project-relative 16-bit PCM WAV with `audio=sample sample=audio/hit.wav`. Use `sampleChannels=stereo` to preserve both channels or keep the default mono mix. Trim in source milliseconds with `sampleStart` and `sampleEnd`, and tune with `tune=-3st`. Use `sampleLoop=true sampleCrossfade=30ms` for a smoothed loop seam. |
| Sound design | `audio=force`, `fire`, `frost`, and `lightning` support `soundStage=full`, `attack`, `body`, or `tail` and `drive=0–100%`. Layer cues with different envelopes, pitch, and seeded jitter, or open `element_sound_lab` to compare all four. |

The WAV waveform panel edits a selected sample's trim points. The shaded area shows the overlap used by loop crossfades. Audio diagnostics report RMS level and the sample count above full scale before normalization. Export `.sound.json` alongside the WAV to preserve the exact scene, preset, inputs, and seed. Sample-based recipes reference their original project WAV paths.

Use `density=center|even|edge` for circular and sector emission. Use `target=mask sprite=sprites/glyph.sprite.json` to sample the first edited sprite frame's alpha, with optional `areaWidth` and `areaHeight`. `emission=single` emits all points at once. Use `emission=pulse burstSize=12 every=80ms` for grouped bursts and `emission=steady` for one point per interval.

For particles, `endScale`, `endColor`, and `endOpacity` interpolate across each particle's lifetime. Add `swirl` in pixels and `swirlRate` in hertz for wind-driven variation. `visual=ribbon` follows a moving joint with `target=attached anchor=tail`. Control its head and tail widths with `trailWidth` and `tailWidth`, and set `tailColor`, `ribbonTime`, and `ribbonSamples` for the history. `visual=flame` provides a procedural silhouette with `flameLength`, `flameWidth`, `coreWidth`, `coreColor`, and `flameBend`.

Cue keyframes animate `size`, `opacity`, `bloom`, `direction`, `gain`, and `pitch`. Curves are `linear`, `in`, `out`, `smooth`, or `step`. Properties interpolate from the cue's initial value to the first key. An impact holds the visual clock by default. Add `motion=pulse` to hold only that motion's poses, cels, and attached points. The target stays at its contact pose until `at + hold` and then resumes at the current playhead. The audio clock continues in both modes. Named holds appear in their motion lanes and in the timing CSV. [Relay Intercept](../examples/relay_intercept.gspec)

`overlap=stack` keeps all repeated instances. At the same target point, `restart` cuts the preceding instance and `ignore` keeps the preceding instance until it expires. The renderer keeps the newest active instances up to `visualLimit` (default 500). The mixer admits earlier starts up to `voiceLimit` (default 48), using conservative 5 ms occupancy windows, and normalizes peaks above 90%.

See [Projectile Lab](../examples/projectile_lab.gspec) for a layered effect with keys, impact timing, and saved variants.

Save a named combination with `preset name=reinforced variant=steel inputs=strength:64`. Applying it fills the declared inputs and selects the variant. Inputs omitted from a preset use the effect defaults. The editor can write the current variant and input values as a preset. Runtime JSON and batch export also accept the preset name.

## Reusable components

A component is a complete cue-based `.gspec` with `template phase=cast|flight|impact|tail`. Add comma-separated `tags` for its use cases. Components can use numeric or typed inputs, formulas, keys, and segments. A component's cue times are relative to its invocation and use its caller's marker.

```gspec
use "blast" {
  path = "components/flare.gspec"
  sync = marker.land
}

use "chime" {
  path = "examples/part_impact_chime.gspec"
  sync = marker.land
}
```

Set a unique alias for each use. Its inputs and cues receive that alias as a prefix. Set `anchor = tip` on a flight component to attach its origin cues to that moving joint. A template can list `exportMarkers` and `compatibleAnchors` as arrays. The editor shows the component's inputs and exported markers and filters the caller's anchor choices.

Components can use other components and publish relative markers. If `burst` publishes `tail`, a caller can bind to `@burst_tail`. Nested aliases use both prefixes. A component can declare `template phase=flight requires=anchor`; supply `anchor` when attaching it. Pass `inputs=level:45` on a `use` line to choose instance defaults. The editor can copy selected cues with their linked declarations or save them as a reusable component. Editable project ZIPs include `gspec-lock.json`, and the Components panel can compare the lock against the local files. [Component Lab](../examples/component_lab.gspec)

Use `preset name=warm_soft extends=soft overlays=warm` to inherit one setup and apply an ordered list of overlays. Values on the new preset take precedence. An explicitly selected variant on the new preset takes precedence over inherited variants.

Open **Components** in the editor to connect built-in or project components to a marker. Store reusable project parts under `components/`. The editable project ZIP contains the sources and the sprite/WAV files they reference. The normal engine ZIP contains the compiled cue plan and sampled assets.

## Motion, markers, and projectiles

A `flight` takes an origin motion and two authored marker names. The planner updates `land` to the actual landing time and drives `target=impact` from the same landing point. Flight motions use generated poses rather than authored `pose` rows. [Guided Fireball](../examples/guided_fireball.gspec)

```gspec
flight {
  motion      = orb
  launch      = marker.cast
  land        = marker.land
  flightPath  = arc
  flightSpeed = 360px/s
  flightRange = 180px
  arcHeight   = 46px
}

cue {
  timing {
    at   = 0ms
    sync = marker.land
  }
  placement {
    target = impact
  }
  visual "flash" {
  }
  audio "impact" {
  }
}
```

Choose `straight`, `arc`, `curve`, `homing`, or `spiral` for `flightPath`. Travel speed follows the length of the path. `flightRange` bounds the straight-line displacement from the origin for an uninterrupted flight. An arc lifts up by `arcHeight`. A curve uses two Bézier control points with offsets along and across the flight direction. `curveOffset` supplies opposite transverse offsets when explicit controls are omitted. A spiral varies by `spiralRadius` and `spiralTurns`. Set `orient=false` to keep the authored sprite orientation.

For split shots, list existing motion names in `branches`, set `splitBy=distance|time|contact`, and set `splitDistance` or launch-relative `splitTime` when applicable. Set `branchAngle` for separation and `branchRange`, `branchSpeed`, or `branchSpeedCurve` to tune the child shots independently. Use `target=flight-branches` and set `count` to the number of branch effects. Add `flightOnly=true` to flight trails or looping flight audio to cut them off at landing.

```gspec
gspec 1

effect "relay_contact" {
  timeline {
    length = 1200ms
  }

  marker "contact" {
    at = 640ms
  }

  motion "probe" {
    target = impact
    size   = 24px

    pose {
      at    = 0ms
      x     = -85px
      y     = 12px
      angle = -20deg
      scale = 85%
    }

    pose {
      sync = marker.contact
      x    = 0px
      y    = 0px
      ease = out
    }

    pose {
      sync   = marker.contact
      offset = 220ms
      x      = -18px
      y      = 12px
      ease   = smooth
    }
  }

  cue "flash" {
    timing {
      at   = 640ms
      sync = marker.contact
    }
    placement {
      target = impact
    }
    visual "flash" {
    }
    audio "bell" {
    }
  }

  impact {
    at    = 640ms
    sync  = marker.contact
    hold  = 40ms
    shake = 2px
  }
}
```

Moving `contact` changes the matching poses, the visual and audio cue, and the hit stop. The position offsets are relative to the motion target. Motion targets are `origin`, `impact`, `screen`, and `attached` with a named anchor. The first and last poses hold outside their interpolation range. A motion with a sprite uses that clip from its first pose time. The built-in probe makes motion visible without media. Choose **Signal Relay** in the editor and change **Motion Markers** to try the complete example. [Signal Relay](../examples/signal_relay.gspec)

Set sprite playback to `once`, `hold`, `loop`, or `pingpong`, or inherit it from the sprite package. Passing a frame on a pose holds that cel until the next pose. A joint follows the pose translation, rotation, scale, and flip. Toggle the zone overlay in the preview settings to inspect scheduled contact regions. Runtime hosts can call `motionZonesAt` from `runtime/motion.mjs` to read active regions in scene coordinates.

Add `root motion=runner at=300ms x=90px ease=out` to edit translation independently of local pose offsets. A sprite motion with `stride=42px` advances its animation by distance. `phase name=recovery motion=runner at=440ms length=150ms` scopes cues via `onPhase=recovery`. `motionmark name=turn motion=runner motionEvent=reverse` binds a global marker to a horizontal direction change. Use `start`, `apex`, `stop`, or `reverse` and select repeated events with `occurrence`. Set `mirrorAnchor` on a joint to switch named sprite anchors when the displayed cel is mirrored. [Motion Route Lab](../examples/motion_route_lab.gspec)

Set a frame's layer offset in the sprite editor to move that frame in front of or behind nearby effects and foreground masks. The offset adds to the cue or motion layer. This edit is preserved when a source frame is matched during reimport.

`motionContactsAt` reports overlap between `contact` or `sensor` regions and `receiver` regions. Results include the contact point, direction toward the receiver, and overlap depth. The overlay draws the point and normal. Hosts can translate these results into their own contact events.

On a sprite motion, a joint can also use `anchor=<name>` from the active frame. Set these attachments in the sprite editor in source-frame pixels. Cropping preserves their position relative to the pivot. `visual=afterimage motion=<name>` samples earlier poses of a motion at `echoGap` intervals and fades up to `echoCount` copies.

Set `echoMode=cel` to emit when the visible sprite cel changes, or `echoMode=distance echoDistance=18px` to space copies along the path. With `echoMode=time`, `echoClock=motion`, `visual`, or `wall` selects the sampling clock. `echoFadeClock` controls decay independently. `echoHold=continue` permits time-based emission during hit stop. Use `echoLife`, `echoFade=linear|out|step`, and `echoTint=#83D6FF` to style each copy. `echoBreakDistance` clears trails at a position jump, and `echoSpace=screen` keeps the copies in screen space during camera movement. `visual=smear` stretches a motion pose along its movement with `smearWindow` and `smearStretch`. [Motion Trace Lab](../examples/motion_trace_lab.gspec)

Set `follow=false` on an attached cue to keep each emission at its starting position. A cue attached to a moving joint samples that joint at each repeat. Landing Profile uses this for two surface-specific steps and a stationary stop wave. [Landing Profile](../examples/landing_profile.gspec)

Particle cues can specify `floor=20px bounce=50% friction=30%` with positive `gravity`. The floor is measured below the cue's local origin. Bounce controls the vertical energy retained at each contact, and friction controls horizontal velocity loss. `impactSparks=4` sets the maximum secondary sparks per contact. The emitted count depends on the incoming speed and the horizontal speed lost to friction. Secondary sparks share the frame's particle budget. These settings can vary by cue, material, or variant.

Use `emitterTime` and `emitterCurve` to distribute births across the cue, and `particleLife` to set a separate lifespan. Moving vortices use `vortexX`, `vortexY`, `vortexVX`, `vortexVY`, `vortexRadius`, and signed `vortexStrength`. Rotate a floor with `surfaceAngle` and choose `surfaceMode=bounce|slide|stick`. `contactEmit` and `expireEmit` spawn fixed secondary counts with `sparkLife`. `pixelSnap=true` aligns effect and particle positions to logical pixels. Use `edgeLight` to highlight streaks and square particles.

Sprite masks read `alpha`, `red`, `green`, `blue`, or `luma` through `maskChannel`. Use `maskMode=fill|invert|edge` and `maskThreshold`, or add `maskWith=<sprite>` and `maskOp=intersect|union|subtract`. For a muted visual cue, add `flashFallback=outline` and lower the preview's flash strength. [Particle Foundry](../examples/particle_foundry.gspec)

Clock regions use the main timeline in milliseconds. Regions on the same channel cannot overlap. The rate changes the progression of poses between their fixed times, the lifetime of visible cues, camera shake decay, or audio playback and pitch. Cue starts and authored timeline markers keep their original times. Sprite-frame markers use the visual clock. For example, `clock channel=visual at=420ms length=360ms rate=45% ramp=70ms` slows visuals while the audio clock continues at its native rate.

An impact can hold several tracks with `actors=attacker:50ms,receiver:120ms`. For repeated hits, `holdPolicy=max` keeps the longest overlapping hold, `extend` appends the new duration, and `replace` starts the new hold at the latest hit. For scene-wide impacts use `freeze=visual|motion|both|none` to choose which channel pauses. Sound uses its own clock. `shakeAngle`, `shakeRate`, and `shakeDecay` control the direction, frequency, and duration of the camera response.

On a `flight` row, `flightSpeedCurve` multiplies speed by normalized distance. `flightPath=homing` follows the scene target or the latest timed point in `flightTargets`. Set `turnRate` and `homingDelay` to control steering. The host can provide `flightRegions` as rectangles with a `force: {x,y}` velocity contribution and `flightObstacles` as rectangles with `kind` set to `impact`, `bounce`, or `pierce`. Swept tests expand the rectangle by `flightRadius` in logical pixels. A pierced obstacle emits a contact while the flight continues. The `bounceMaterials` object maps each obstacle's material name to `restitution` and optional `deflection` in degrees.

On a `flight-contacts` cue, `facing = flight-in` follows the incoming trajectory. `facing = flight-out` uses the reflected angle after a bounce, continues in the same direction through a pierced obstacle, and emits only for contacts with an outgoing trajectory. [Shooter Ricochet](../examples/shooter_ricochet.gspec)

The host can pass authoritative `flightContacts` with an optional `branch` motion name, material, and surface normal. Contacts on different tracks can share a timestamp. Branch impact cues set to `target=flight-branches sync=@land` use each independently resolved branch time. The flight inspector shows host and scene contacts with the resulting cue names, lets you edit the path, and compares the same frame at two scales. Set timeline `flashLimit` to cap the combined opacity of simultaneous flashes. [Flight Corridor](../examples/flight_corridor.gspec)

Audio clocks default to `pitchMode=follow`, where pitch follows the playback rate. Set all audio clock rows to `pitchMode=keep` to use overlap-add time stretching for the preview and export. Results depend on the source material, especially for transients and very low rates.

Hold `Shift` while selecting cues to edit their start or duration together. Change linked start times through their marker. Split a named cue at the playhead to edit each interval's visibility and audio. Splitting preserves the original event seed and sound phase. Use the timeline's CSV action to inspect planned pose positions, cue times, and hold intervals. The audio rows describe scheduled voice spans before voice-budget admission.

Set a cue's `folder` to group and collapse its timeline lanes. The inspector can apply one property to every selected layer, including a variant override. The timeline scaling action works around the current playhead and scales offsets on linked cues while keeping their markers. Curve points accept `progress:value:slope` for Hermite tangents. Points without a slope keep the linear segment behavior when neither endpoint specifies one.

Use paths such as `folder=spell/contact` for nested sections. Select the section to move its layers as a group, or choose it in the audio audition selector to hear its cues at their timeline positions. The variant form includes pixel, cartoon, and glow settings. Frame review can show the same instant over light, dark, and patterned backgrounds and in low-flash mode.

`spawnFrom=shards spawnOn=collision` emits a cue at each selected particle's first surface contact, and `spawnOn=expired` uses the end of its lifetime. The parent must be an earlier particle cue. Use `at` for delay after the particle signal and `count` for the maximum number of occurrences. The child uses the particle position and can play pictures, decals, and audio.

`visual=letters text="+12" glyphMotion=bounce` draws a status or damage label. Use `rise`, `bounce`, or `scatter` and optional `glyphSpacing`. For pixel lettering, set `sprite` to a sprite clip with one frame per character and set `glyphOrder` to the corresponding characters. Spaces take an advance without drawing a frame.

The authoring review lists marker dependencies and source resources. Edit a pose or root key by dragging its path point or entering coordinates. The current-frame readout reports pivot displacement and the count and average spacing of visible afterimages. Load a local full-frame PNG to measure pixel differences at the playhead. Comparison uses the transparent render and ignores RGB values under full transparency.

Open a local clip in **Reference Video** and enter its source FPS for fixed-rate stepping. For variable-rate clips, load a frame-time JSON file such as `{"source":"clip.webm","frameTimesMs":[0,20.5,166.7,181]}`. List each frame's presentation start in ascending order on the video's playback timeline. The previous and next controls follow this list, and CSV notes include the indexed frame number. Both files stay on the device.

To preview a motion state graph, pass `{"motionSignals":[{"at":300,"event":"approach","speed":75},{"at":570,"event":"scan"}]}` through Game Event JSON. Time uses milliseconds and speed uses logical pixels per second. A signal that matches a transition can wait for the current state's lock to expire when it lies inside the transition's buffer. Each entry to a state starts its motion from its local time zero. The host can pass the same signals to `planRuntime` and read the resulting state intervals. [Inspection Cycle](../examples/inspection_cycle.gspec)

Use `windows=440ms:530ms,620ms:740ms` on a transition to define multiple interruption windows measured from state entry. Each interval includes its opening time and excludes its closing time. The state lock still applies. An early input or an input in a gap can wait for the next opening when its buffer reaches that opening. The preview track and timing CSV show the eligible windows up to the realized state exit.

Inspection Cycle's `actor` anchor lets separate characters reuse the same state graph and joint cues. Pass each character's position in `event.anchors.actor` and its identity in `event.sourceId`. Position and seeded effects follow each character while the authored timings stay shared.

Use the motion comparison button in Preview Settings to compare authored movement with in-place playback at the same playhead and variant. In-place playback holds each motion at its origin while keeping rotation, scale, sprite frames, and cue times. Attached joints and their effects follow the selected mode. For a single preview or export, set `"rootMotion": "inPlace"` in Game Event JSON. Set it to `"authored"` to restore translation.

Set `onState=scan` on a cue, variant cue, zone, or impact to schedule its `at` from each entry to `scan`. Every repeat must start before the state ends. Zones close at state exit. A cue's visual and audio tails can continue after exit by default. Set `stopWithState=true` to end both at exit, including with channel rate changes or a hit stop. A state-local cue or impact can sync to a sprite marker on a cue with the same `onState`. Its authored offset is used when the marker falls outside that state visit. Global `@marker` bindings use the full timeline. [Recovery Drill](../examples/recovery_drill.gspec)

Use `priority`, `blendTime`, and `enterAt` on transitions to resolve competing actions, blend from the outgoing pose, or enter partway through the chosen clip. The input-decision lane and timing CSV show whether each signal was accepted, buffered, superseded, or rejected by the event, speed, or timing rules.

Wide cues can target a `sector`, `box`, or `polygon`. A sector uses `spread`, `direction`, and `cone`. A box uses `areaWidth`, `areaHeight`, and `direction`. A polygon uses `outline=0:0,40:0,40:10,10:10,10:40,0:40` with local pixel coordinates in perimeter order, and can rotate with `direction`. All three shapes can use a named scene `anchor`. Camera keys move the preview and are available in runtime JSON. The editor respects the system motion preference for camera effects. Its independent flash slider changes how `visual=flash` cues appear in preview. [Pressure Front](../examples/pressure_front.gspec)

Use `target=annulus innerRadius=24px spread=80px` for a ring-shaped area. `areaInclude` and `areaExclude` list named groups of rectangles from the scene's `effectAreas`, so one cue can cover an arena with several safe cutouts. For a moving front use `target=front`, `frontSpeed`, `areaWidth`, and `direction`. Its points start when the front reaches their depth.

A field can start and stop from `startSignal` and `stopSignal`. Supply named, timed `fieldSignals` in the game event. A repeated start begins a new warning, active, and lingering phase. A stop ends the current phase and its visual cues at the signal time. Use `damageArea` and `visualArea` to compare gameplay geometry and effect placement in the preview. The engine planner returns both named shapes and phase timings.

`effectAreas` can combine rectangles, polygons, circles, annuli, and sectors. Use `areaExclude` for safe regions and `areaStencil` with `stencilMode=exclude` for an alpha cutout. `clipArea=true` clips rendered pixels as well as restricting emission points. Choose `waveMerge=priority` to keep the higher-priority cue at overlapping tile hits or `waveMerge=blend` to combine matching visuals. Tile material responses can scale particle amount and speed in addition to color, lifetime, sound gain, and arrival delay. [Faultline Watch](../examples/faultline_watch.gspec)

`visual=beam` connects two positions named by `beamFrom` and `beamTo`. Endpoints can be `origin`, `impact`, `target`, scene anchors, or motion joints. `beamMode=blocked` stops at the first `beamObstacles` rectangle. `breathSweep` turns a flame through a signed angle, and `sweepMode=return` sweeps back before the cue ends.

For a reflecting beam, set `beamMode=reflect` and `beamBounces`. Host obstacles can include a `material`. Use `beamMaterialRules=metal:reflect/stone:stop/glass:pass` to choose the behavior of each surface. `beamBranches`, `beamBranchAt`, and `beamBranchAngle` split the first segment. Set `beamPulse` in percent and `beamPulseRate` in Hz. Thickness, range, and pulse intensity accept keyframes.

Pass `sampleAtMs` to the engine planner alongside the current event. The returned `optics` array includes active beam segments with contact normals and materials, or the active breath path with its clipped tip. Update the event anchors and obstacles when sampling a later frame.

For a breath, select `breathProfile=flame`, `frost`, `poison`, or `steam`. `breathCollision=true` clips the moving centerline at the first obstacle and draws a contact highlight. Attach the cue to a motion joint to follow a nozzle or mouth. Keyframe `flameLength`, `flameWidth`, `flameBend`, `breathCone`, and `breathSweep`. `sweepMode=pulse` uses `breathPulses` to cycle the plume.

A ribbon can use `ribbonSpacing` for distance-based samples and `ribbonBreak` to drop the tail after turns beyond an angle. Set `ribbonStyle` to `ribbon`, `thin`, `energy`, or `echo` to compare shapes on the same route. [Refracted Breath](../examples/refracted_breath.gspec) includes staged emissions, medium presets, a reflecting beam, and trail variants.

For `ribbon` and `energy`, set `ribbonJoin` to `smooth`, `miter`, or `bevel`. A miter that would extend more than 2.5 times the half-width uses a bevel. `ribbonRepeat` sets the length of a repeating highlight in scene pixels measured from the ribbon head. The renderer caps the visible path at 128 repeats.

Set `ribbonEdge` to a second motion joint to fill the span between the two tracks. Set `ribbonHeadCap` and `ribbonTailCap` to `cut`, `round`, or `point`. With `ribbonResample=true`, a distance-spaced ribbon keeps its full recorded length within the chosen sample count. Ribbons with two edges use this sampling automatically. Use the same `ribbonGroup` on layers that overlap and set `ribbonLightLimit` to cap their combined opacity in overlapping bounds. For a moving crescent use `arcMode=fixed` on a cue attached to its flight motion. Separate rim and core tracks can travel independently. Set `smearMinSpeed` to reserve smearing for motion above a pixel-per-second threshold. [Crossing Slash](../examples/crossing_slash.gspec) · [Scabbard Flash](../examples/scabbard_flash.gspec) · [Blink Cut](../examples/blink_cut.gspec)

## Weather

Use `visual=weather` with `weatherKind=rain|snow|dust|leaves|embers|fog`. Weather uses three depth layers with different speed, size, and parallax. Set `weatherWorld=true` to use the scene's world bounds. `weatherWind`, `weatherSpeed`, `weatherCount`, and `weatherDensity` control direction, fall speed, amount, and intensity over time. Use `weatherVariation` for slower intensity changes across loops. The preview can display authored and economy density side by side.

Exclude indoor areas with `areaExclude`. Add rectangular `weatherSurfaces` to the scene or game event and mark each `kind` as `water`, `roof`, `ground`, or `ledge`. Enable `weatherSplash` for rain contacts and `weatherAccumulation` for snow or dust. `weatherFogHeight` confines fog to the specified percentage of the view measured upward from its bottom. Add `thunderDistance` and `thunderSpeed` on an audio cue synced to a flash to delay the sound by distance divided by propagation speed in project coordinates. [Stormglass Weather](../examples/stormglass_weather.gspec)

For a weather layer with several named exclusion regions, `weatherShelterRule = union` hides precipitation in any named region. `intersection` leaves a dry gap only where all of the named regions overlap.

## Designed sound layers

Designed voices support separate `attackSpan`, `bodySpan`, and `tailSpan` durations and their matching level and curve fields. Use `soundStage` to isolate a component or inspect the three waveforms before applying a setting to the cue. Pitch keyframes can slide independently of the amplitude envelopes. Use `partials` such as `1:48%:146ms/2.04:21%:205ms` for ascending or inharmonic components with their own decay times.

Add noise, tone, or resonance with their mix and curve controls. A `textureSample` WAV can sit under a synthetic voice. `textureStage`, `textureGrain`, `textureGain`, `textureTune`, and `textureCurve` control its timing, level, and repeated fragments. The bundled [Harmonic Workbench](../examples/harmonic_workbench.gspec) plays force, combustion, frost, and lightning with independent envelopes and a procedural texture sample.

The stage inspector reports silence, abrupt starts, high-band energy, and clipped samples. The export diagnostics include those measurements and onset timing. Use the equal-level option in comparisons to align perceived energy with a frequency-weighted meter.

## Footsteps, surface contacts, and props

For `audio=step`, combine `soundMaterial`, `footwear`, `surfaceState`, and `stepSpeed`. The host can supply `event.motionSpeed` when the cue leaves speed unset, or `event.surfaceState` when `surfaceState=scene`. Bind `stepPhase=heel` and `stepPhase=toe` to separate motion markers and shape their weight with `stepWeight`. Use `stepPhase=both` for one cue with a speed-dependent heel-to-toe gap. The waveform inspector can audition every material and shoe combination at the current pace and surface state.

Use `audio=breakage` with `contactForce` for a quiet tap, a short crack, or a full break. The host can supply `event.impactSpeed` when force is unset. Glass scatters into short ringing fragments, metal rings, wood snaps, and water splashes. For equipment or props, combine `audio=mechanism propAction=open`, `slide`, and `close`. The [mechanism component](../examples/part_mechanism.gspec) lets several actors or props share those source layers with different material and effort.

Set `takeCount` and `takeSpread` on a repeating cue to control seeded timbral variation and avoid immediately repeating a take index. Use `pitchJitter` and `gainJitter` to set independent pitch and level ranges. [Contact Studio](../examples/contact_studio.gspec) includes eight named presets. Batch export one job per `preset` with `"channels":"audio"` and `"stems":true` for the mix and individual layers.

[Shield Impact](../examples/shield_impact.gspec) uses material-dependent resonance for repeated blocks and a separate fracture. [Lightning Arc](../examples/part_lightning_arc.gspec) separates the leader, strike, and delayed roll. [Guided Fireball](../examples/guided_fireball.gspec) gives the attack and body separate level controls, with the impact radius scaling their levels and the body's duration.

## Spatial mixing

Set `audioDistance` to the near and far distance in scene pixels. `farSample` blends the two takes with equal-power gains. `distanceGainCurve` and `distanceWidthCurve` set normalized levels, while `distanceCutoffCurve` interpolates between `cutoff` and `farCutoff`. Set `spatialPan` to scale left and right placement and `farWidth` to narrow distant stereo samples.

Pass `event.audioObstacles` with rectangles and normalized `openness` or `transmission`. A closed opaque door uses zero for both. `audioSpace=scene` reads `event.audioSpace` (`dry`, `room`, `cave`, or `outdoor`) and `reverbSend` sets how strongly it contributes. [Valve Gallery](../examples/valve_gallery.gspec) demonstrates changing a listener's distance and opening a door with the sound source fixed.

Group voice limits and the master limit reserve explicit priority first, then distance. `duck` and `duckGroups` let alerts, voice and effects selectively lower other buses. The editor shows momentary peaks, full-mix peaks and RMS, limiter activity, and stereo energy retained in mono. Measured exports include the same statistics for validation.

Unity `GSpecLivePlan.ApplySpatialSound` applies the planned gain, pan, reverb send and optional low-pass filter. Godot `GSpecLivePlan.apply_spatial_sound` applies gain, distance and panning to `AudioStreamPlayer2D` and cutoff to an optional low-pass effect on a dedicated audio bus. The live event carries a near/far sample pair and blend position for hosts that schedule their own clips. Engine asset adapters can instead play the rendered WAV, which includes GSpec's room reflections. [Unity AudioSource](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioSource.html), [Godot AudioStreamPlayer2D](https://docs.godotengine.org/en/stable/classes/class_audiostreamplayer2d.html)

## Sustained and ambient sound

Use `sampleLoop=true` with `sampleLoopIn`, `sampleLoopOut`, and `sampleLoopFade` in source sample frames. The end index is exclusive. The player renders the intro once, crossfades the loop, and plays the remaining tail after `sampleReleaseAt`. `sampleLoop` can also adopt forward loop bounds embedded in the WAV. The editor's WAV inspector lists the seam jump, energy difference and correlation, and accepts exact sample positions.

The [Sound Palette Lab](../examples/sound_palette_lab.gspec) compares thin, heavy, and scraping `blade` presets, short and deep `charge`, and individually mixed `energy` attack, body, and tail. On a duel cue, `pulseRate` sets the base rate and `duelMod` follows the shifting balance between the beams. Use `burstRate` and `burstCurve` for scattered fire pops or ice chips. `water`, `wind`, and `toxicity` each have two profiles. `stormDirect` and `stormReflections` adjust the separate thunder components, and greater `thunderDistance` softens the direct attack and spreads the returns.

Set `textureRegions` beside `textureSample` to pick several Foley windows, such as `15-40ms,77-117ms`. Granular playback draws from those windows. For one-shot WAVs, `sampleAttackSpan` and `sampleAttackTune` hold the opening rate and blend into the main `tune` over eight milliseconds. In the editor, compare attack, peak, and spectral balance across categories. The small-speaker mode limits the audition bandwidth, and the repeat report lists similar adjacent takes by time.

In [Sound Sync Studio](../examples/sound_sync_studio.gspec), the WAV editor recommends source attack frames and aligns the chosen `sampleContact` to a timeline marker. Keep that source time inside the edited trim. Change `sampleLoopPhase` or `sampleExitPhase` in source frames and audition draft loop points before applying them. For a moving source, `audioFollow` samples the attached position and moving audio obstacles. Distance curves set gain, stereo width, and bandwidth independently. `roomEarly` and `roomLate` adjust the return layers.

Pair a caption's `captionCue` with a sample cue to derive the caption span from the loaded waveform. Use `locale` on each caption, `audioLocale` on its voice cue, and `locale` on the game event to select the language. The sample's English and Spanish speech was synthesized from the included caption text with [eSpeak NG 1.52](https://github.com/espeak-ng/espeak-ng/releases/tag/1.52.0). The audio diagnostics compare the mix, bus, and selected layer using a four-times oversampled peak estimate and report the measured audio attack relative to the first contact frame.

Set `sampleResume=true` on sustained layers to restore the host's `event.ambience.elapsedMs` in source time across scene changes. The host can also supply normalized percent `activity`, playback `rate`, `paused`, and `releaseAtMs` on the new timeline. Use `ambientCurve` to set each layer's weight at low, medium and high activity. Ambient layers follow pause and rate when opted in. `audioClock=wall` continues independently and `stretch` holds pitch while the clock changes. Use `everyJitter` with existing `count` and `every` to vary the arrival of environmental details without changing the seeded schedule at each preview.

The mix of a looping timeline contains a WAV `smpl` loop. The exported `.audio-loop.json` also records source loop positions and seam diagnostics. [Reservoir Loop](../examples/reservoir_loop.gspec) combines three sustained beds, intermittent calls and gusts, and distance-dependent pan and gain.

## Musical patterns and states

`music` sets quarter-note `bpm`, `meter`, a `rootNote` with an octave, and a melodic `mode`. Each `pattern` divides a measure into as many positions as its `notes` list. Use scale degrees, `-` rests, or `x` drum hits. A note like `4*2~78` plays degree four for two steps at 78% velocity. Use `alternate` with `alternateEvery` to change a line periodically. `marker name=hit beat=8` shares the same clock as the score and can drive any effect, camera, or caption cue.

`musicStates` gates a pattern by the current state. Send `event.musicChanges` entries such as `{ "at": 4370, "state": "battle", "quantize": "bar" }`. Supported boundaries are `beat`, `bar`, and `end`, which uses the arranged phrase length from `sectionBars`. The preview shows the current beat and state and can jump to any measure.

Export stems with the mix to get each scheduled pattern on the same sample grid. The `.score.json` sidecar provides beat times, state boundaries, the maximum sample-rounding error, and stem end offsets. The [relay score](../examples/relay_score.gspec) uses 4/4 transitions and beat-driven visuals. The [jingle set](../examples/jingle_signals.gspec) plays success, failure and reward themes in 6/8.

Use the Ogg Vorbis checkbox, or `"vorbis":true` in a batch job, to export a compressed mix alongside the WAV. Put FFmpeg with `libvorbis` on PATH or set `GSPEC_FFMPEG` to its executable. WAV stems and loop metadata remain available in the same archive. [FFmpeg Vorbis encoder](https://ffmpeg.org/ffmpeg-codecs.html#libvorbis), [Unity Audio Clip](https://docs.unity3d.com/6000.0/Documentation/Manual/class-AudioClip.html), [Godot audio imports](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_audio_samples.html)

## Motion clips

Declare `motionclip motion=walker clipPlayback=staged` and choose source sprite frames with `cel frame=2 exposure=70ms repeat=2`. Frame and exposure indices are one-based. `clipPlayback` also accepts `once`, `hold`, `loop`, and `pingpong`. Set `loopFrom` and `loopTo` to the first and last repeated exposures in a staged clip. Expansion includes each repeated exposure before assigning indices. `clipmark name=heel cel=2 offset=8ms` attaches a timeline marker to an exposure. Continue to author `pose` keys for angle and scale, `root` keys for movement, and `joint` anchors for contacts.

Use `outfit name=field wear=armor:hood,mainhand:staff swatches=cloth:#56AFAC` to reuse the same animation with different equipment and colors. A motion can identify its layer with `partSlot` and bind its tint with `tintChannel`. Equipment can hide a slot with `hides=hair` or block selection with `blocks=offhand`. A directional `actorview` can set `x`, `y`, and `layer`. In the character inspector, inspect direction coverage, edit attachment and pose keys, move several markers, or rehearse timed signals. A rehearsal line has the form `420 attack` or `0 move 95` with speed in px/s.

## Room sequences

Add `tileset` and `layout` to a pack sequence. A play's `cell = "5,3"` places it at the center of that zero-based tile. Signal-driven plays accept `data.cell` as `[column, row]`. When a signal supplies a cell, the tile provides its contact material unless the event specifies one. The sequence preview supports painting tiles, inspecting collision, and triggering events from a cell. Use `ambient = 80%` and a slash-separated RGB `ramp` for the tile palette.

Use `event.rootMotion="inPlace"` to export the local poses with root movement separated in the manifest. The root track and frame contact points accompany both versions. The export uses individual exposure times by default and supports fixed-rate frames when the frame-timing option is clear. The same variable-duration manifest imports into a Unity `AnimationClip` or Godot `SpriteFrames`. Sprite editing supports pivot-aligned frame differences, previous and next overlays, and foot contact guides. Stable frame IDs keep the associated edits when the source sheet is reordered or replaced.

Reference existing motion documents with `asset` and `kind=motion` in a pack, or declare a `motion` asset with a pack-generated sprite. [Survey Walk](../examples/survey_walk.gspec) demonstrates staged playback with named contacts. [Survey Fixtures](../examples/survey_fixtures.gspec) also generates and animates a signal vane.

## Actor parts and state graphs

`partJoints` mounts a motion on the first active joint in a list. The child follows the parent's rotation, scale and mirrored anchor. Use one joint per body state to keep an arm, head, or prop attached as clips change. Set `layer` on pose keys to move a part in front of or behind another part during a clip.

`equipmentSlot` selects from named `equipment` declarations. Send `event.equipment` with slot-to-item choices to change sprite references without changing transforms or contact points. `actor facings=8` and `actorview` assign sprite and flip settings for directional sets shared across several motions. A missing direction uses the motion's base sprite and appears in the editor. `speedReference` scales sprite playback against `event.motionSpeed` for walk and run cycles.

Transitions use the same state and event names across scenes. `blendTime` carries the previous pose into the next clip. Cues scoped with `onState` and `stopWithState=true` cancel their remaining audio and visuals when that state ends. The `.actor.json` sidecar includes clip names, equipment, direction coverage and transition conditions. [Field Operator](../examples/field_operator.gspec) exercises a platformer jump, a puzzle prop and a shooter cancellation with the same actor grammar.

## Game UI skins

Inside a pack, `ui` groups named `button`, `panel`, `gauge`, and `icon` widgets. Buttons map normal, hover, pressed, disabled, and focus states to sprites. Panels use sprite borders for nine-slice. Gauges use separate track and fill sprites and can be `linear` or `ring`. Use `steps` to generate transparent progress masks at specific values. Icons can link a motion or sound asset for a loading indicator, warning, or selection response.

The pack preview switches button states, resizes panels at different scale factors, scrubs gauge fills, and compares icons at 16, 24, 32, and 48 pixels. Export a skin with an entire pack or `"skin":"dashboard"` in a batch job. A skin ZIP includes the `.ui.json` manifest, sprite descriptors, progress masks, and referenced WAV or animation files. [Relay Console](../examples/relay_console.gspec) includes buttons, a dialogue panel, health and mana, a cooldown ring, item slots, a minimap marker, and a loading motion.

Unity `GSpecUIImporter.Create` builds a UGUI widget with sprite states or a sliced image. Godot `GSpecUI.create` builds a `TextureButton`, `NinePatchRect`, `TextureProgressBar`, or `TextureRect`. Button sounds can be connected from the included WAV. [Unity sprite states](https://docs.unity3d.com/Packages/com.unity.ugui@2.0/api/UnityEngine.UI.SpriteState.html), [Godot TextureButton](https://docs.godotengine.org/en/stable/classes/class_texturebutton.html), [Godot NinePatchRect](https://docs.godotengine.org/en/stable/classes/class_ninepatchrect.html)

## Sprite materials

Use `material` inside a pack to shade a sprite. Set `outlineWidth`, `outlineFeather`, and `outlinePosition` for inside, outside, or combined edges. Map palettes by their named slots with `paletteFrom` and `paletteTo`, and control hue, saturation and brightness independently. `dissolveAngle` and an optional `noise` texture shape the dissolve, while the edge has its own width, color and gain.

`flash`, `blink`, and `shine` control feedback. `scrollX`, `scrollY`, `wave` and `waveRate` animate the UV coordinates. Add normal and emission maps for lighting and glow. Refraction samples a generated backdrop when baked and the scene texture when running in an engine.

The pack preview scrubs material time, varies dissolve, and toggles the baked backdrop. A material archive contains the source textures, a `.material.json` descriptor, and a PNG at the chosen time. Batch with `"shaderMaterial":"hot_glass"` and `"materialTimeMs":400`. The descriptor lists the shader features and how to supply the background. [Ion Materials](../examples/ion_materials.gspec) includes a palette outline, a luminous dissolve, and heat refraction.

### Terrain tilesets

`tileset` defines square tiles with a common `size`, atlas `padding`, and variation `seed`. A `tile` can use grid, stone, noise, water, lava, or current patterns. Set `base`, `accent`, and `edge` colors, then choose `frames` and `fps` for motion. Tiles sharing `connect` join through a 47-mask terrain rule. The mask uses north, east, south, west, northeast, southeast, southwest, and northwest bits in that order. A diagonal applies when both adjacent cardinal neighbors connect. `decor` accepts crack, stone, grass, and snow. `chance` weights their seeded placement.

Set a pack image or project PNG as `sheet` to extract tiles with separate `source` width and height, `margin`, `spacing`, optional `columns`, and a zero-based starting `index`. Animation frames follow in row-major order, with connected artwork following the descriptor's `masks` order. Each tile can carry a `material` tag, contact `sound` key, and `collision` of solid, wall, platform, or pass. For a custom convex `polygon`, specify pixel pairs from the top-left corner separated by semicolons.

[Bastion Tiles](../examples/bastion_tiles.gspec) includes water, lava, electrical flooring, a one-way grate, and an imported inlay. Toggle the top-down and side layouts, inspect a cell's contact data, or paint a layout and include the edits in the export. Batch with `"tileset":"spillway"` to export one tileset.

The padded `.tiles.png` atlas and `.tileset.json` descriptor contain the frames, masks, example layouts, and contact metadata. In Unity, select the descriptor and use **Assets → GSpec → Create Tilemap Tiles**. Add a Tilemap Collider 2D for solid and wall sprites. For one-way platforms, supply a fresh platform parent to `GSpecTilesetImporter.Paint` or call `GSpecTerrainTile.AddOneWayPlatform` when spawning a platform. In Godot, load the descriptor with `GSpecTileset.load_file` and use its TileSet directly or call `paint_layout` to reproduce the seeded preview. [Unity TileBase](https://docs.unity3d.com/ScriptReference/Tilemaps.TileBase.html) · [Godot TileSetAtlasSource](https://docs.godotengine.org/en/4.6/classes/class_tilesetatlassource.html)

### Backgrounds and environment props

`environment` defines a canvas and looping timeline. Each `phase` sets the time, three colors for zenith, horizon and ambient light, and a clear, fog, rain, or snow state. Colors interpolate between phases. Weather switches at the authored time.

Each `layer` has camera `depth`, visual `distance`, `density`, vertical position `y`, texture `size`, and a fixed or tiled layout. Choose stars, cloud, fog, ridge, or a pack image. Each `prop` can loop as a torch, crystal, sign, window, fan, or pack image. The `socket` is a pixel offset from the prop position for a visual cue, sound, or named light. Set each `light` as radial, beam, or grid, and choose a sprite, texture, or mask as a shadow blocker.

[Aurora Switchyard](../examples/aurora_switchyard.gspec) demonstrates four time phases, seven layers, and six props. Move the camera, switch screen ratios, or inspect tile boundaries and shadow masks. The texture comparison shows first-to-last column differences, interior pixel differences, encoded byte counts, and WebP error relative to the lossless tile.

`"environment":"north_station"` selects an environment in a batch. `environmentTimeMs`, `environmentPan`, `environmentPhase` (an authored phase time), and `environmentLighting` configure the scene bake. The archive contains the `.environment.json` descriptor, source layers, compact WebP alternatives for repeating layers, looping prop sheets, separate cookie and shadow PNGs, and the referenced sound and effect exports.

### Game kits

`gamekit` groups geometry and reusable scene parts. A `collider` uses a sprite alpha threshold and optional vertex limit to trace a convex outline. Supply ordered `points` to replace the generated outline. A `hitbox` targets an authored motion cel by one-based index and adds a hurt or attack rectangle relative to the motion origin. A `zone` stores separate trigger and display rectangles. The browser inspector lets you edit collider vertices and hitbox rectangles and save the edits into the exported descriptor.

A `prefab` groups image, motion, effect, sound, and nested prefab `part` blocks with pixel offsets, delays, and layer order. `socket` blocks attach to a part's image anchor or a local coordinate. Play events start a prefab with its specified lifetime and repeat count. Stop events retain a dormant instance, and destroy events remove it. A `scenario` step dispatches an event or tests a position inside a zone. Prefabs also supply `material` and `occlusion` attributes for the consuming game.

[Walkway Control](../examples/walkway_control.gspec) shows an out-of-range event, nested effects and audio, repeat and retirement, and four procedural meshes. `mesh` supports a billboard, plane, cylinder, or ribbon, and exports Wavefront OBJ geometry, UV coordinates, an MTL texture reference, and attachment coordinates in the game kit descriptor. The billboard entry includes camera-facing orientation for the game to apply. In Unity, use `GSpecGameKitMeshImporter.Instantiate` with a material template to assign the exported texture. Godot can import the OBJ and MTL together. [Godot 3D import](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html)

Batch with `"gameKit":"walkway"` to export `.gamekit.json` together with its referenced images, motions, effects, sounds, and meshes.

### Catalog and export profiles

Open the asset browser to filter a pack by type, name, tag, or dependency. Assets link back to their source declarations and forward to the sequences and other products that use them. Favorites and recent selections are saved per document in the current workspace. Thumbnail mattes show dark, light, or transparent backgrounds. Sound previews include a waveform.

Use `meta "asset_name"` to set comma-separated `tags`, a default pack `preset`, export `width` and `height` in pixels, export `fps`, `stems`, or `bakeCamera`. Explicit job options override the export profile. In the browser, select multiple assets to edit these settings together. For local image assets, the size edit updates the source image dimensions.

Changing a palette swatch previews the color across matching assets. Direct local palettes can write that change back to code. Code edits, batch edits, authored terrain painting, and game-kit geometry edits use the same undo history. The last successful pack preview stays visible when a new edit has an error.

### Build profiles and archives

A batch can define named `profiles` with shared output dimensions, frame rate, WAV format, and texture format. Select a profile with `"profile":"web"` on a job. Job properties take precedence. Set `outputDir` to a subfolder or use `"pack"` to group outputs under the pack name. `"textureFormat":"webp"` adds compressed versions of generated pack textures alongside PNGs. `textureQuality` takes a value from 0 to 1.

Set `"incremental":true` to reuse verified outputs. Named asset jobs track the resources they use. The build provenance records the source, preset, profile, and output settings. Set `"includeSources":true` to include the source tree, referenced media, and an import guide.

Use `gspec export --progress --report build.jsonl jobs.json` to get a report as jobs finish. Ctrl+C cancels the remaining work. After fixing failed jobs, run `gspec export --retry build.jsonl jobs.json` with the same plan. `gspec builds list --project .` inspects managed builds. `gspec builds clean --project . --keep 2` reports older managed versions, and `--apply` removes them.

`gspec builds bundle --output project-packs.zip first.zip second.zip` stores identical entries once while retaining each pack's layout. Verify it with `gspec verify project-packs.zip` and restore the individual archives with `gspec builds unpack --into folder project-packs.zip`.

### Unity import

Copy the Unity integration scripts and an extracted GSpec export into `Assets`. Select a pack, image, animation, or audio file and choose **Assets → GSpec → Import Export**. The importer saves a report, reusable import profile, and generated assets. A pack with visible assets also gets a preview scene. Reimport at the same path to keep its GUIDs and prefab links.

Image metadata can set `pixelsPerUnit`, `filter`, and `compression` in the asset's `meta` block. The Unity import profile can override these and save tint, playback speed, and level adjustments. World and UI prefabs share artwork. World sprites use their pixels per unit, and bordered UI sprites use a sliced Image.

The playback prefab dispatches authored animation markers to `GSpecMarkerRelay`. Configure a route to emit particles, play a sound, invoke a hit callback, spawn another effect, or pulse a light. Assign a camera transform to the shake rig for camera motion. Use the import report to check pipeline support. The material importer uses a live shader in URP Forward, with Camera Opaque Texture for scene refraction, and a baked PNG in URP 2D and Built-in. [Unity prefab reimport](https://docs.unity3d.com/ScriptReference/PrefabUtility.SaveAsPrefabAsset.html)

### Godot, GameMaker, and web import

Copy the Godot integrations and extracted pack into a Godot 4 project. Let the editor import the source PNG and WAV files, then run the headless pack importer with the project-relative pack path. Open `Preview.tscn` in the generated folder. Reimport to the same location to retain the resource identifiers. [Godot ResourceSaver](https://docs.godotengine.org/en/stable/classes/class_resourcesaver.html)

```sh
godot --headless --path PROJECT --script res://import_pack_cli.gd -- res://exports/example.pack.json
```

The preview contains SpriteFrames, audio, UI controls such as NinePatchRect, and separately saved shader materials. Emit `player.game_event.emit(&"play_activate")` to play an imported sequence named `activate`. Emit `&"stop"` to stop it. Connect `marker_reached` to game logic. The import report identifies features represented by baked files and points to the live planner for dynamic timing.

`gspec builds gamemaker --output sprites.zip game.zip` exports full-size frame PNGs, millisecond durations, origins, marker data, and game-kit polygons. Put the extracted data in Included Files and add `gspec_import.gml` as a script. Load it with `gspec_load`, choose a frame with `gspec_frame`, and release resources with `gspec_unload`. [GameMaker sprite_add](https://manual.gamemaker.io/monthly/en/GameMaker_Language/GML_Reference/Asset_Management/Sprites/Sprite_Manipulation/sprite_add.htm)

In a browser, import `loadGSpecAnimation`, `createGSpecPlayer`, and `drawGSpecFrame` from `runtime/web-pack-player.mjs`. Supply the frame manifest URL and advance the player with elapsed milliseconds. Pass a marker callback and an optional audio player. The module loads the PNG and WAV files directly through the host page. For many simultaneous effects, pooling, budgets, levels, and sound voice limits, use [integrations/web](../integrations/web/README.md).

GSpec coordinates use pixels from the top left with clockwise degrees. Use `engineCoordinates` in `runtime/engine-units.mjs` to convert. Unity flips the vertical axis and rotation, Godot and Canvas use radians, and GameMaker uses counterclockwise degrees. The baked PNG and WAV exports remain usable in any of these engines without a live planner.

### Render checks

Run `node desktop/quality-runner.mjs path/to/gspec` to exercise the portable renderer. It validates reference colors and alpha, repeated export bytes, WAV length and loop markers, resolved ZIP paths, and output at low, high, and wide resolutions. It also confirms that a batch continues past a missing sample and an over-budget texture.

Set `"measure":true` on a batch job for the draw count, longest measured CPU draw and pixel-read time, peak mixed voices, estimated active image and PCM buffers, and ZIP size. Timing depends on the machine and browser. The measured timings stay outside the generated archive.

Copy the Unity material shader and importer into a URP project or the Godot shader and loader into a Godot project. Unity refraction uses a Universal Renderer with Opaque Texture enabled. Godot refraction reads the screen texture. Use the same `.material.json` to set textures and parameters in both engines. [Unity URP shader structure](https://docs.unity3d.com/6000.0/Documentation/Manual/urp/writing-shaders-urp-basic-unlit-structure.html), [Godot screen-reading shaders](https://docs.godotengine.org/en/stable/tutorials/shaders/screen-reading_shaders.html)

## Contact and screen feedback

Use `visual=hitwash motion=shield` to tint the current pose. `washKind` can be `solid`, `rim`, or `sweep`. `flashRepeat` and `flashRecovery` shape each flash independently of color keyframes. `flashFallback=outline` keeps a silhouette when reducing the preview flash level. Use layer order and scene occluders to place the feedback in front of or behind world geometry.

`visual=decal` draws `scorch`, `frost`, or `crack` marks. Use `facing=surface` to align to the tangent of the host's collision normal. `decalGroup` and `decalLimit` cap visible marks while `decalFade` sets when the mark begins fading through its lifetime. Set `space=screen` to keep cue coordinates independent of world camera projections. Use `space=attached` with an attached cue for motion or scene anchors.

`visual=screen` supports `border`, `direction`, `vignette`, and `blur`. The engine planner returns feedback settings with each scheduled event. [Surface Response](../examples/surface_response.gspec) includes low-flash and reduced-motion presets, directional marks, and a pose-following shield flash.

## Camera, lights, and captions

Camera keys accept `x`, `y`, `scale`, `angle`, and a color overlay. Use `cameraGroup` and keyframed `weight` to combine requests without sharing a key track. Bind camera and caption rows to the same markers as effects and sound. A caption sets `text`, `duration`, and optional `speaker` and `captionPosition`. Camera, visuals, motion, and audio can use independent clock regions.

Use `visual=light` with a keyframed `lightIntensity`, optional `lightAngle`, and foreground or background `lightRole`. Attach it to a joint to move with a character or prop. The engine planner returns authored light settings and samples current lights and camera state when called with `sampleAtMs`.

Set `cancelSignal` or `skipSignal` on the timeline and send timed `directorSignals` to end the take. The preview clears the camera transform, active lights, and captions at that time and the planner returns the restoration state. Enable camera baking in the editor or use `"bakeCamera":true` in a batch job to include the camera transforms and shake in PNG. The frame sidecar lists how each channel was exported. Captions remain in the runtime data. [Beacon Director](../examples/beacon_director.gspec)

Use `target=chain` with `chainRange` for the maximum hop and `chainRule=nearest|farthest|sequence` to choose its order. Sequence uses entity IDs. With `target=propagate tileResponse=true`, scene `tileResponses` can change a material's delay, color, gain multiplier, or lifetime multiplier. Cues sharing a `waveGroup` emit once per tile or pixel position within the configured `mergeWindow`.

`field name=storm at=180ms warning=320ms activeFor=700ms linger=400ms` defines three consecutive windows. A cue with `field=storm fieldPhase=warning|active|linger` starts relative to its window and ends when that phase closes. The runtime exposes these spans as `areaPhases`. [Fieldcraft Lab](../examples/fieldcraft_lab.gspec)

The editor shows motion, camera, visual, and sound tracks. A mixed cue uses separate visual and sound tracks so its audio delay is visible. Choose a camera key on its track to edit its time. Moving a marker-bound camera key adjusts its offset from the marker. When marker snapping is enabled, seeking within 20 ms of a marker lands on that marker before applying frame snapping.

The waveform diagnostics show the first and last audible samples, peak sample, and nearby marker offsets in milliseconds. Audition an 80–800 ms window around the playhead without moving it. Use level matching in the synthesis inspector to compare attack, body, and tail playback at a common target level within the peak limit. The low-band bus report shows the time windows where at least two buses have energy above the threshold under 160 Hz.

The preview can play an optional fallback sound for a visual-only example. Its sound type and timing follow the first visual cue. Use an authored audio cue to include sound in the exported mix.

Particle diagnostics list the emitted and visible particle counts at the playhead and the first contact times and positions relative to the emitter. Set `contactScale = 82%` inside a particle block to retain 82% of the previous scale after each contact. The authoring preview can compare the same emitter at a fixed time under different render profiles.

Use `weatherDepositCurve` to control the height of deposited snow across a weather cue's lifetime. The curve is independent of the airborne density curve. An accumulation layer with zero airborne density can stay visible after the snow has stopped.

In side-by-side comparison, choose the full preview, afterimages, flashes, camera, or audio. Listen to either side while keeping the same playhead and marker alignment. These controls affect preview playback. Export uses the selected variant, inputs, and full mix.

The contrast outline adds a light or dark edge around timeline effects on the transparent preview backgrounds. It helps reveal soft flashes and glows on bright backgrounds. Exported frames keep the authored pixels.

Relay Intercept uses a `slow` variant with independent motion, visual, camera, and audio rates around deflection. The same redirect marker schedules the pose, flash, and sound in both versions. Choose metal, glass, or water to hear and see each response at the shared landing. [Relay Intercept](../examples/relay_intercept.gspec)

A `visual=flash` cue can use `flashShape=directional` with `direction` or a relative or surface-facing direction. Relay Intercept's quiet, power, and shield presets vary the deflection feedback while sharing the same poses and contact marker.

Set `layer` to order foreground and background effects. `parallax=0%` keeps a cue in screen space during the authored camera movement, `100%` follows the world, and intermediate values move at a fraction of the camera pan and zoom. Use `visual=light` for a broad light contribution behind other effects.

The scene can supply foreground rectangles with their own `layer` and `parallax`. A rectangle masks motion and effects on lower layers. Composite the exported PNG over your foreground artwork to see the same relationship in the game. [Load Test](../examples/load_test.gspec)

## Sprite, audio, and game bindings

Use `audio=step`, `friction`, `breakage`, or `flyby` for procedural foley and pass-by sounds. Select `soundMaterial` directly or use `soundMaterial=scene` for a tile or event material. Use `resonanceMix` for the pitched body, `scrape` for surface roughness, and `stressCurve` and `crackle` for evolving breakage. `impactScale` uses event speed relative to `impactReference`. `doppler` sets the flyby pitch shift in semitones on each side of the pass.

Use `target = impact` with `tileResponse = true` to read the material of the nearest unblocked terrain tile within `spread`. The effect still plays at the authored contact point. A host can set `tileResponses` to customize the material's tint, level, lifetime, or delay. [Landing Profile](../examples/landing_profile.gspec)

Use `electricHum` and `crackle` on lightning, and `iceCrystal` and `iceAir` on frost. Side-by-side comparison offers level matching based on the RMS of audible windows. It reduces the louder preview and preserves authored levels in exports. [Surface Audio Lab](../examples/surface_audio_lab.gspec)

Sample cuts can snap to nearby zero crossings in the trim editor or with `trimSnap=8ms` in a cue. Channel modes include `mono`, `stereo`, `left`, `right`, `swap`, and `side`. The trim panel reports peak, RMS, DC offset, and clipped samples. Per-layer controls include `removeDC`, `noiseGate`, `eqLow`, `eqHigh`, `compression`, and `compressAt`.

A bus can set its own `voiceLimit` and `ceiling`. Higher-priority layers claim voices first. Limiting and final mix gain also apply to the corresponding stems. With `occlusion` and `occlusionCutoff`, rectangles in `event.audioObstacles` can attenuate and filter audio between the cue and listener. Per-layer `audioClock` modes are `wall`, `follow`, and `stretch` for unwarped, pitch-following, and pitch-preserving audio. [Mix Bridge Lab](../examples/mix_bridge_lab.gspec)

| Controls | Examples |
| --- | --- |
| Sprite layer | `visual=sprite sprite=sprites/blast.sprite.json size=80px`. Use `blend=auto` to inherit the clip blend. |
| Marker binding | `sync=explosion.motion_peak` schedules a cue or impact from the first matching marker on the named sprite cue. The authored `at` is the fallback. |
| Audio takes | `sampleSet=audio/one.wav,audio/two.wav`, `sampleRepeat=avoid`, `gainJitter=15%`, `pitchJitter=2st`. Use `audioGroup=fx\|ambience\|voice\|ui`, `priority=40`, and `cooldown=80ms`. |
| Listening distance | `audioDistance=20px:120px farGain=20% filter=lowpass cutoff=1800Hz farCutoff=300Hz`. Gain and cutoff blend across the range. An optional `farSample=audio/distant.wav` replaces the near take from the halfway point. |
| Group ducking | `duck=50%` lowers ambience while the cue plays. Set `duckGroups=fx,ambience` to choose multiple groups. The cue's own group keeps its level. |
| Contact | `contact=impact\|bounce\|slide\|break`, `minImpact=80px/s`, `minStress=90%`, `facing=surface`. |
| World placement | `target=attached anchor=tip`, `target=propagate tileMaterial=water throughWalls=false`, `target=board-line`. Propagation uses `every` as its delay per hop. Use `throughLevels=true` to let a wave follow links between levels. [Mine Resonance](../examples/mine_resonance.gspec) |
| World field | `target=world-field count=36 every=10ms visual=glow` distributes cues across the scene's world bounds. Their positions and ages persist as the camera pans. [After the Rain](../examples/after_the_rain.gspec) |
| Rendering budget | `particleLimit=200 lodNear=50px lodFar=150px` combines a frame-wide particle budget with distance falloff. Higher `priority` preserves cues in the draw and voice budgets. |

Use the same event JSON in the preview and [runtime planner](export.md). The scene host supplies live attachment positions and stops playback when it replaces a scene.

## Water, frost, and snow

Set `ribbonWidthCurve` to shape a ribbon from tail to head. Signed `ribbonRoll` gives one rail more width. Repeated particle cues can raise `bendDensity` to emit more at sharper corners. `dropletGravity` adds size-dependent fall and `dropletSplit` scales the chance of the existing `expireEmit` by size.

Use `ringAspect` to flatten a ripple and `facing = surface` to match the contact normal. `decalKind = wet` adds a flat wet mark. The `crystal` visual grows a central prism and up to eight `crystalBranches`. Use `crystalFacet` to turn the cut of the edge and `crystalShine` to set its light direction.

Snow can set `weatherSnowStreak` to align flakes with the wind and `weatherWake` to scatter them behind surfaces in `event.weatherSurfaces`. A fog cue can supply its own wind, height, and density curve. [Water Glacier](../examples/water_glacier.gspec)

## Elemental effects

Use `flameCoreLife` to fade the center before the rim. Shape the two layers along the flame with `flameCoreProfile` and `flameRimProfile`. Reduce `flameBackOpacity` to distinguish the far side of a sweep. `breathDeflection` uses the remaining breath length to trace both directions from the first obstacle contact.

Use `vortexRadius` and `vortexHeight` to shape a particle vortex. `vortexProfile` scales rotation from the bottom to the top. With `vortexDensity = 100%`, the authored amount applies to a radius and height of 90 pixels. The amount scales with the two dimensions up to the particle cap.

For `target = chain`, the host can pass `event.entities` and `event.chain` with a rule, range, priority order of IDs, and branch count. For `target = propagate`, `conductive = true` follows metal and water tiles. A tile can override that default with `conductivity` from 0 to 1. For reactions, set `onElementContact` to the name reported in a host `event.elementContacts` entry. [Elemental Proving Ground](../examples/elemental_proving_ground.gspec)

## Particle contact and emission

Set `particleWorld = true` to simulate a burst against game-supplied `particleSurfaces` and `particleForces`. A surface uses its center, angle, length, depth, and optional timed pose track. Restitution and friction are fractions from 0 to 1. Set a surface response directly or override it by material in the cue. Wind boxes use a `fade` distance. Radial forces use negative strength for attraction and positive strength for repulsion.

On an attached emitter, `emitterSpacing` samples the traveled path and leaves each particle at the sampled point. `spread`, `emitterWidthCurve`, and `emitterCurvature` control sideways scatter. On secondary emission, use `spawnContact` to select the first contact, subsequent contacts, or both. `secondaryLimit` shares a timeline's budget across sources and immediate, delayed, and rebound emissions.

Use the particle review to trace one particle and edit the cue's gravity. Weather layers can set `weatherDensityMin` and `weatherDensityMax` to clamp their active density between percentages. [Particle Contact Course](../examples/particle_contact_course.gspec)

## Material composition

Use `visual = grade` with `gradeScope = effect`, `character`, or `background` to set color grading for a group of layers. For a ribbon, `ribbonRepeat` uses pixels per repeat and `ribbonScroll` uses pixels per second. Scrolling ribbons retain their texture phase as the visible tail is trimmed. [Halo Composition Lab](../examples/halo_composition_lab.gspec)

On a pack material, use one `effectMask` with separate wave, glow, and dissolve regions and phases. Each region can be `all`, `interior`, `edge`, or `padding`. `glowBlend = screen` preserves color in bright overlapping areas. Use `edgeRepair` to brighten contaminated partially transparent edges, and `lightAngle` and `spriteAngle` to set the angle of normal-map lighting.

Use a separate `distortionMap` and `refractionFeather` for refraction. Choose one refraction pass or stack up to four passes inside a material. Unity URP Forward samples the camera's opaque texture. Godot reads the screen texture and can use a BackBufferCopy between separate screen-reading nodes. The export includes a transparent PNG fallback with normal alpha blending. [Ion Materials](../examples/ion_materials.gspec) · [Unity camera texture](https://docs.unity3d.com/6000.0/Documentation/Manual/urp/universalrp-asset.html) · [Godot screen-reading shaders](https://docs.godotengine.org/en/stable/tutorials/shaders/screen-reading_shaders.html)

## 2.5D placement

Set `event.projection` to use parallel or perspective projection. The canvas uses top-left pixel coordinates. Depth increases away from the camera and height increases above the ground. Cue fields `spaceDepth` and `spaceHeight` use pixels. In host `spaceTracks`, height and depth can use engine units when `heightUnit = unit` supplies `pixelsPerUnit`.

Use an authored `spaceTrack` to follow a host path. `onSpatialContact` schedules a cue from a contact on that track. `surfaceTilt` applies a 3D contact normal to a decal. For a simple collapse, set height, vertical speed, gravity, bounce, and friction, then use a `spaceMask` with a height range. `depthShadow` marks the ground position.

Set `ribbonTwist` to roll the two rails along a spatial ribbon. The engine sample includes projected faces and world-length UV spacing. `billboardSides` controls the number of selectable faces, and `ringCameraAlign` blends a world plane with the camera plane. The 2.5D preview shows both projected pixels and converted Unity coordinates. [Projected Depth Course](../examples/projected_depth_course.gspec)

## Camera continuity

Use `frameFrom`, `frameTo`, and `safeInset` on a camera key to keep two tracked actors in the shot. Keys normally interpolate. Set `cameraCut = retain` for a cut that keeps particles, or `cameraCut = clear` for a cut that stops particles from the previous shot. Use `focusAnchor`, `focusBlur`, and `focusAperture` to move a sharp area across the backdrop.

Set `shakeMix` to add, average, max, or priority. `shakePriority` ranks overlapping impacts. Match a key, impact, or cue's `cameraView` to the host view name to localize feedback. A host `cameraCancels` entry samples the current camera and restores its baseline over `returnMs`.

Use `screenFrames` for wall-clock screen effects at the timeline's frame rate. `screenScope` selects scene, HUD, or both. `screenMotion` aligns speed lines with camera travel. The frame review checks 16:9, 4:3, and 9:16 crops and shows control, motion, and visual clocks. [Boss Camera Sequence](../examples/boss_camera_sequence.gspec)

## Genre examples

The Genre Field Guide includes eleven playable effect scenes. Use `alternate_crew` to change the performer and shared accent, `frost_run` or `volt_run` for ranked spell variations, and the platform and sports presets to change the surface or motion. The preview's genre background toggle exposes the effect and actor layers used for export.

The examples ship with sample host data for attacks, targets, tracks, field signals, and board cells. The pack event editor accepts replacements in `event` and `scene`, and per-asset settings in `overrides`. [Genre Field Guide](../examples/genre_field_guide.gspec)
