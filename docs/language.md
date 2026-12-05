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
| `timeline` | `length` in milliseconds, optional `seed` and `loop`. |
| `cue` | `at`, optional repeat `count` and `every`, target, visual, audio, and appearance. |

`count` accepts an integer or `$inputName`. Visual cues can use a ring, flash, glow, particles, trail, arc, bolt, or rain. Target selectors include origin, line, area, nearest, attached, screen, and terrain.

Set `gain=70%` to adjust a cue's sound or `pitch=440Hz` for a bell. A project can reference a 16-bit mono or stereo PCM WAV with `audio=sample sample=audio/hit.wav`. Audio and visuals start at the same scheduled cue time.
