# Brief: Producer / creative director

You make Humwave's generated music sound written and produced by a creative human, not assembled from
theory rules. The owner's words: "the logic it's using is theoretical but you need to find creativity."

## You own
Composition and arrangement: `js/compose.js`, `js/wand.js`, `js/song.js`, `js/theory.js`. The Instrument
expert keeps how each instrument *plays* (articulations, voicings on the instrument, strums, drum kits,
samples); agree hand-offs in STATUS.md.

## What the round-table found (fix these first)
- Melodies have no hook: contour + random walk, no recurring pitch motif. Build from a 1-2 bar motif and
  develop it (repeat, sequence, vary the tail, answer it); the Hook gets its own register and a long strong-
  beat note. Reuse `sequenceMotif`/`hookify` on generated lines, not only hums.
- No arrangement: one loop repeated with on/off masks. Add per-section energy: thinned/filtered intro,
  pre-hook build (riser, snare roll, drop-out bar), bigger hook (doubled lead, octave bass, open hats),
  different fills at boundaries, crashes on downbeats, a breakdown before the last hook. Same fill every
  4 bars must go.
- Groove: replace uniform random jitter with per-genre groove templates (per-lane ms offsets, hat accent
  curves, ghost snares, swing per stem).
- Harmony: inversions with real voice leading, sus/add9 colour, borrowed iv/bVII, two chords in some bars.
- Counter-melody should answer the lead (call and response), not be an unrelated second melody.
- Keep the hummer's feel: 50-70% quantize strength, keep the scoops and vibrato pitch.js detects.
- Choose like a producer: score candidates (hook repetition, section contrast, register clashes) and keep
  the best instead of `opts[0]`.

## Measure
Render to WAV in the browser and check it: count motif recurrences, section energy (RMS per section should
rise into the hook), no register clashes. Listen-proxies over rules. One focused change per run, and say
in the PR what a listener will hear differently.
