# GSpec language

`gspec 1` selects version 1. Older files without the declaration use version 1. Comments start with `//`. Settings may continue on lines that begin with an assignment.

The existing `pulse`, `sound`, `cinematic`, and `storm` commands keep their original behavior. A cue-based effect declares a timeline and one or more cues.

```text
gspec 1
effect puzzle_chain {
  input name=combo default=5 min=1 max=12
  timeline length=1700ms seed=27 loop=false
  cue name=step at=80ms every=115ms count=$combo
    target=line visual=ring audio=bell color=#83F6D2
    size=15px lifetime=320ms opacity=90% spread=110px
}
```

| Command | Settings |
| --- | --- |
| `input` | Numeric `name`, `default`, `min`, `max`. |
| `timeline` | `length` in milliseconds, optional `seed`, `loop`, `visualLimit`, and `voiceLimit`. |
| `cue` | `at`, optional repeat `count` and `every`, target, visual, audio, and appearance. |
| `key` | Named `cue`, `property`, cue-relative `at`, `value`, and optional `ease`. |
| `impact` | Timeline `at`, optional visual `hold` in ms and preview `shake` in px. |
| `variant` | `name`, named `cue`, and the settings to override. Use another row with the same name for another cue. |

Numeric cue fields accept a literal with its unit or `$inputName`. Input values are clamped to the declared input range and the setting's range. For a count binding, zero suppresses the cue.

| Controls | Examples |
| --- | --- |
| Placement | `target=origin\|impact\|line\|area\|nearest\|attached\|screen\|terrain`, `spread=60px`, `offsetX=8px`, `offsetY=-5px`, `facing=relative`. |
| Trigger | `when=hit` or another event name. Use `material=stone\|metal\|wood\|dirt\|water\|glass` for surface-specific cues. Defaults are `any`. |
| Visual | `visual=ring\|flash\|glow\|particles\|trail\|tracer\|arc\|bolt\|rain`, `color=#83F6D2`, `size=22px`, `opacity=85%`, `blend=add`, `thickness=2px`, `trailLength=48px`, `bloom=8px`. |
| Emitter | `amount=28`, `direction=-90deg`, `cone=65deg`, `speedMin=50px/s`, `speedMax=210px/s`, `gravity=300px/s2`, `spin=360deg/s`, `lifeSpread=45%`, `shape=streak\|dot\|square`. |
| Audio | `audio=impact\|thunder\|bell\|rain\|whoosh\|sample`, `gain=70%`, `pitch=440Hz` for a bell, `delay=15ms`, `attack=4ms`, `release=65ms`, `pan=-40%`, `filter=lowpass\|highpass\|none`, `cutoff=1800Hz`, `mute=true`. |
| Samples | Use a project-relative mono or stereo 16-bit PCM WAV with `audio=sample sample=audio/hit.wav`. Imported channels are mixed to a mono voice before panning. Use `tune=-3st` and `sampleLoop=true` for playback adjustments. |

Cue keyframes animate `size`, `opacity`, `bloom`, `direction`, `gain`, and `pitch`. Curves are `linear`, `in`, `out`, `smooth`, or `step`. Properties interpolate from the cue's initial value to the first key. Impact holds affect the visual clock. The audio clock continues through them.

`overlap=stack` keeps all repeated instances. At the same target point, `restart` cuts the preceding instance and `ignore` keeps the preceding instance until it expires. The renderer keeps the newest active instances up to `visualLimit` (default 500). The mixer admits earlier starts up to `voiceLimit` (default 48), using conservative 5 ms occupancy windows, and normalizes peaks above 90%.

See [Projectile Lab](../projectile_lab.gspec) for a layered effect with keys, impact timing, and saved variants.
