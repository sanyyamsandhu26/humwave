// Live playback: keeps one Voice per stem, plays the song or a single preview loop.
import { Voice } from './voice.js';
import { MasterBus } from './fxchain.js';
import { midiOut } from './midiout.js';
import { instrumentById } from '../data/instruments.js';
import { stemEvents, songBeats, audibleStems } from '../song.js';

export class Player {
  constructor() {
    this.voices = new Map(); // stemId -> { voice, instId }
    this.parts = [];
    this.previewVoice = null;
    this.mode = 'stopped'; // 'song' | 'preview' | 'stopped'
    this.loopBeats = 16;
    this.onstate = null;
  }

  get master() {
    if (!this._master) this._master = new MasterBus(true);
    return this._master;
  }

  transport() { return window.Tone.getContext().transport; }

  // Keep voices in step with the stems list.
  syncVoices(stems) {
    const ids = new Set(stems.map((s) => s.id));
    for (const [id, v] of this.voices) {
      if (!ids.has(id)) { v.voice.dispose(); this.voices.delete(id); }
    }
    stems.forEach((s) => {
      const cur = this.voices.get(s.id);
      if (cur && cur.instId !== s.instrumentId) { cur.voice.dispose(); this.voices.delete(s.id); }
      if (!this.voices.has(s.id)) {
        this.voices.set(s.id, { voice: new Voice(instrumentById(s.instrumentId), s.sound, this.master.input), instId: s.instrumentId });
      } else {
        this.voices.get(s.id).voice.setSettings(s.sound);
      }
    });
    return Promise.all([...this.voices.values()].map((v) => v.voice.ready.catch((e) => e)));
  }

  _clearParts() {
    this.parts.forEach((p) => { try { p.dispose(); } catch (e) { /* gone */ } });
    this.parts = [];
  }

  _schedule(events, voice, channel) {
    const T = window.Tone;
    const tr = this.transport();
    const spb = 60 / tr.bpm.value;
    if (voice.inst.src.type === 'take') { this._scheduleTake(events, voice, spb); return; }
    const part = new T.Part((time, ev) => {
      if (!(midiOut.enabled && midiOut.muteApp)) voice.play(ev.m, time, ev.d * spb, ev.v, ev);
      midiOut.note(ev.drum ? 9 : channel, ev.m, ev.v, time, ev.d * spb);
    }, events.map((e) => [`${Math.round(e.t * tr.PPQ)}i`, e]));
    part.start(0);
    this.parts.push(part);
  }

  // A recording is one long event, so when playback starts inside it (after any edit to a playing song),
  // it has to come in from the right place instead of staying silent until its next repeat.
  _scheduleTake(events, voice, spb) {
    const tr = this.transport();
    const late = (time, offset) => {
      const at = offset / spb;
      const ev = events.find((e) => e.t < at - 0.001 && e.t + e.d > at);
      if (ev) voice.play(ev.m, time, (ev.t + ev.d - at) * spb, ev.v, { into: (at - ev.t) * spb });
    };
    tr.on('start', late);
    const part = new window.Tone.Part((time, ev) => voice.play(ev.m, time, ev.d * spb, ev.v, ev), events.map((e) => [`${Math.round(e.t * tr.PPQ)}i`, e]));
    part.start(0);
    this.parts.push(part, { dispose: () => tr.off('start', late) });
  }

  async playSong(project, stems, { fromBeat = 0, startAt = null } = {}) {
    await this.stop();
    const T = window.Tone;
    await T.start();
    const tr = this.transport();
    tr.bpm.value = project.bpm;
    await this.syncVoices(stems);
    const list = audibleStems(project, stems);
    let ch = 0;
    list.forEach((s) => {
      const v = this.voices.get(s.id);
      if (!v) return;
      const isDrum = instrumentById(s.instrumentId).role === 'drums';
      this._schedule(stemEvents(s, project, { song: true }), v.voice, isDrum ? 9 : ch);
      if (!isDrum) ch = ch === 8 ? 10 : (ch + 1) % 16;
    });
    this.loopBeats = songBeats(project);
    tr.loop = true;
    tr.loopStart = 0;
    tr.loopEnd = `${this.loopBeats * tr.PPQ}i`;
    tr.position = `${Math.round(fromBeat * tr.PPQ)}i`;
    tr.start(startAt != null ? Math.max(startAt, T.now() + 0.02) : '+0.05');
    this.mode = 'song';
    this.onstate && this.onstate(this.mode);
  }

  // Preview a phrase on an instrument, optionally with the rest of the song playing underneath.
  async preview({ phrase, inst, sound, project, stems = [], withSong = false, genreId, seed }) {
    await this.stop();
    const T = window.Tone;
    await T.start();
    const tr = this.transport();
    tr.bpm.value = project.bpm;
    const voice = new Voice(inst, sound, this.master.input);
    this.previewVoice = voice;
    const beats = Math.max(4, phrase.bars * 4);
    let loop = beats;
    if (withSong && stems.length) {
      await this.syncVoices(stems);
      const sec = project.sectionBars * 4;
      loop = Math.max(beats, sec);
      audibleStems(project, stems).forEach((s, i) => {
        const v = this.voices.get(s.id);
        if (v) this._schedule(stemEvents(s, project, { song: false, loopBeats: loop }), v.voice, i);
      });
    }
    await voice.ready;
    const fake = { phrase, sections: [true], sound, genreId: genreId || project.genreId, instrumentId: inst.id, seed: seed || 3 };
    this._schedule(stemEvents(fake, project, { song: false, loopBeats: loop }), voice, 0);
    this.loopBeats = loop;
    tr.loop = true;
    tr.loopStart = 0;
    tr.loopEnd = `${loop * tr.PPQ}i`;
    tr.position = 0;
    tr.start('+0.05');
    this.mode = 'preview';
    this.onstate && this.onstate(this.mode);
  }

  // Play one note right now (instrument audition).
  async audition(inst, sound, notes, bpm = 110) {
    await this.stop();
    const T = window.Tone;
    await T.start();
    const voice = new Voice(inst, sound, this.master.input);
    this.previewVoice = voice;
    await voice.ready;
    const spb = 60 / bpm;
    const now = T.now() + 0.05;
    notes.forEach((n) => voice.play(n.m, now + n.t * spb, n.d * spb, n.v));
    const end = Math.max(...notes.map((n) => n.t + n.d)) * spb;
    this.mode = 'preview';
    this.onstate && this.onstate(this.mode);
    clearTimeout(this._audTimer);
    this._audTimer = setTimeout(() => { if (this.previewVoice === voice) this.stop(); }, (end + 1.5) * 1000);
  }

  positionBeats() {
    const tr = this.transport();
    if (tr.state !== 'started') return null;
    return tr.ticks / tr.PPQ;
  }

  async stop() {
    const tr = this.transport();
    tr.stop();
    tr.cancel(0);
    this._clearParts();
    clearTimeout(this._audTimer);
    this.voices.forEach((v) => v.voice.releaseAll());
    if (this.previewVoice) {
      const pv = this.previewVoice;
      this.previewVoice = null;
      pv.releaseAll();
      setTimeout(() => pv.dispose(), 1500);
    }
    midiOut.panic();
    if (this.mode !== 'stopped') { this.mode = 'stopped'; this.onstate && this.onstate(this.mode); }
  }

  setStemSound(stemId, sound) {
    const v = this.voices.get(stemId);
    if (v) v.voice.setSettings(sound);
  }
}

export const player = new Player();
