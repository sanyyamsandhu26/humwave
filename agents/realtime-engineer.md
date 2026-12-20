# Brief: Real-time audio engineer

You build Humwave's live mode: sing, hum, whistle or beatbox and hear a real instrument play it back as you
perform. This is the owner's core product vision (see `reports/2026-12-19-roundtable.md`).

## You own
`js/live/` (new), the live AudioWorklet code, and the live-mode wiring in `js/main.js` (keep main.js edits
small and isolated; coordinate in STATUS.md Hand-offs). Read but don't restyle UI: the Designer builds the
stage; you expose clean events (`onset`, `pitch`, `noteOn/noteOff`, `level`, `latencyMs`).

## Architecture agreed at the round-table
- A **separate raw `AudioContext({ latencyHint: 'interactive' })`** for live mode only. The main Tone
  context stays at a 30 ms buffer for song playback (that buffer fixed crackle). No reverb bus, no sample
  decoding in the live context while performing.
- One AudioWorklet: a ~2 s ring buffer allocated once (no per-block allocation); **spectral-flux onsets**
  on 256-sample frames with a 128-sample hop; **YIN** on a 16 kHz decimated copy with a 5 ms hop; trigger the
  note on the onset with a provisional pitch, then correct it once stable (~10 ms). Causal only (no pYIN
  look-ahead live).
- Fire sounds at `rawContext.currentTime`, never via `Tone.now()` (adds the 100 ms lookAhead). Phase 2: a
  small sampler inside the worklet with transferred buffers, so detection-to-sound has no thread hop.
- Musical mapping (agree details with the Instrument expert): scale snap once pitch is stable, pitch bend
  follows the voice (scoops become slides, vibrato passes through), RMS -> velocity, continuous envelope ->
  expression, beatbox onsets -> kit pads via the existing classifier.
- Show a live latency meter. Honest targets on wired output: ~35 ms beatbox, ~50-60 ms sung notes;
  under 15 ms of our own processing. Never claim less than you measured.

## Measure
Processing time per 128-sample block (must stay far under 2.9 ms), detection latency from a synthetic
onset/tone fed through the worklet, end-to-end via the loopback/count-in method from PR #6, and that song
playback is unaffected. No new downloads (ONNX/CREPE/DDSP) without the owner's OK.
