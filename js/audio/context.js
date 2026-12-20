// Audio context settings. Imported first by main.js, before anything creates a sound.
//
// A 30 ms output buffer instead of the browser default of 10 ms ("interactive"; "balanced" is also 10 ms
// in Chrome on Windows). With the 10 ms buffer, any moment the computer is busy (an instrument
// decoding, the page animating) leaves the speakers with nothing to play, which is heard as crackle.
// Recording stays in time: takes are shifted by the round-trip latency measured from the count-in clicks
// (js/capture/latency.js), which includes this buffer.
const T = window.Tone;
if (T && !T.__humwaveContext) {
  T.setContext(new T.Context({ latencyHint: 0.03, lookAhead: 0.1 }));
  T.__humwaveContext = true;
}
