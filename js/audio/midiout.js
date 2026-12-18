// Live MIDI out to FL Studio (or any DAW) using the browser's Web MIDI support.
// On Windows, install the free loopMIDI to create a virtual cable, then enable it in FL Studio.

export const midiOut = {
  access: null,
  output: null,
  enabled: false,
  muteApp: false,
  error: '',

  supported() { return typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess; },

  async init() {
    if (!this.supported()) { this.error = 'This browser has no MIDI support. Use Chrome or Edge.'; return []; }
    if (!this.access) {
      try {
        this.access = await navigator.requestMIDIAccess();
        this.access.onstatechange = () => this.onchange && this.onchange();
      } catch (e) {
        this.error = 'MIDI access was blocked. Allow it in the browser to send notes to FL Studio.';
        return [];
      }
    }
    return this.outputs();
  },

  outputs() {
    if (!this.access) return [];
    return [...this.access.outputs.values()].map((o) => ({ id: o.id, name: o.name }));
  },

  select(id) {
    this.output = this.access ? this.access.outputs.get(id) || null : null;
  },

  // time is in AudioContext seconds; converted to the MIDI clock.
  note(channel, m, vel, time, durSec) {
    if (!this.enabled || !this.output) return;
    const T = window.Tone;
    const now = T.getContext().currentTime;
    const at = performance.now() + Math.max(0, (time - now) * 1000);
    const ch = Math.max(0, Math.min(15, channel));
    const v = Math.max(1, Math.min(127, Math.round(vel * 127)));
    try {
      this.output.send([0x90 | ch, m, v], at);
      this.output.send([0x80 | ch, m, 0], at + Math.max(20, durSec * 1000));
    } catch (e) { /* port closed */ }
  },

  panic() {
    if (!this.output) return;
    for (let ch = 0; ch < 16; ch++) { try { this.output.send([0xb0 | ch, 123, 0]); } catch (e) { /* closed */ } }
  },
};
