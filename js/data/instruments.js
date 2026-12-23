// Instrument catalog.
//   type 'sf'    = real recorded samples from the free midi-js-soundfonts library (loaded on demand)
//   type 'synth' = sound made by code (Tone.js synthesizers)
//   type 'kit'   = drum kit made by code
//   type 'sfx'   = sound effect made by code
// role decides what the magic wand writes for it: melody, chords, bass, drums or sfx.
// fx are the instrument's starting sound settings (0..1); users and genres adjust them.

export const CATEGORIES = [
  { id: 'drums', name: 'Drums', glyph: '◉', hint: 'Kits and beats' },
  { id: 'bass', name: 'Bass', glyph: '∿', hint: '808s, subs, bass guitar' },
  { id: 'keys', name: 'Keys', glyph: '▥', hint: 'Piano, organ, Rhodes' },
  { id: 'guitar', name: 'Guitar', glyph: '♆', hint: 'Acoustic, clean, fuzz' },
  { id: 'strings', name: 'Strings', glyph: '𝄞', hint: 'Violin to orchestra' },
  { id: 'brass', name: 'Brass', glyph: '♪', hint: 'Trumpet, horns, section' },
  { id: 'woodwinds', name: 'Woodwinds', glyph: '♫', hint: 'Flute, sax, clarinet' },
  { id: 'synths', name: 'Synths', glyph: '⏃', hint: 'Leads, pads, plucks' },
  { id: 'vocals', name: 'Vocals', glyph: '◎', hint: 'Choirs and voices' },
  { id: 'world', name: 'World', glyph: '✺', hint: 'Sitar, koto, kalimba' },
  { id: 'percussion', name: 'Percussion', glyph: '✦', hint: 'Mallets, bells, hits' },
  { id: 'sfx', name: 'SFX', glyph: '✧', hint: 'Risers, impacts, FX' },
];

const sf = (id, name, cat, role, sample, range, extra = {}) => ({
  id, name, cat, role, src: { type: 'sf', name: sample, bank: extra.bank || 'FluidR3_GM' }, range,
  release: extra.release ?? 0.6, fx: extra.fx || {}, kw: extra.kw || [], program: extra.program, desc: extra.desc || '',
});
// Deep instruments: real multisampled recordings in /samples (loudness layers, several takes per note,
// release noises). Played by js/audio/sampler.js with bends, slides and vibrato on the real recording.
const deep = (id, name, cat, role, dir, range, extra = {}) => ({
  id, name, cat, role, src: { type: 'deep', dir }, range, fx: extra.fx || {}, kw: extra.kw || [], program: extra.program, desc: extra.desc || '', deep: true, mute: !!extra.mute,
});
const syn = (id, name, cat, role, preset, range, extra = {}) => ({
  id, name, cat, role, src: { type: 'synth', preset }, range, fx: extra.fx || {}, kw: extra.kw || [], program: extra.program ?? 81, desc: extra.desc || '',
});
const kit = (id, name, kitId, extra = {}) => ({
  id, name, cat: 'drums', role: 'drums', src: { type: 'kit', kit: kitId }, range: [35, 81], fx: extra.fx || {}, kw: extra.kw || [], desc: extra.desc || '',
});
const fx = (id, name, sfxId, extra = {}) => ({
  id, name, cat: 'sfx', role: 'sfx', src: { type: 'sfx', sfx: sfxId }, range: [36, 84], fx: extra.fx || {}, kw: extra.kw || [], desc: extra.desc || '',
});

export const INSTRUMENTS = [
  // Drums (all synthesized, so they load instantly)
  kit('kit_808', 'Trap 808 kit', '808trap', { desc: 'Booming 808 kick, sharp clap, tight hats', kw: ['trap', '808'] }),
  kit('kit_boombap', 'Boom bap kit', 'boombap', { desc: 'Dusty punchy kick and crackly snare', kw: ['boom bap', '90s'] }),
  kit('kit_909', 'House 909 kit', '909', { desc: 'Club kick, open hats, claps', kw: ['house', 'techno', 'club'] }),
  kit('kit_rock', 'Rock kit', 'rock', { desc: 'Big live kick, cracking snare, crashes', kw: ['rock', 'live'] }),
  kit('kit_acoustic', 'Acoustic jazz/soul kit', 'acoustic', { desc: 'Softer live kit with ride and rim', kw: ['jazz', 'soul', 'acoustic'] }),
  kit('kit_lofi', 'Lo-fi kit', 'lofi', { desc: 'Soft, warm, bit-crushed drums', fx: { lofi: 0.5 }, kw: ['lofi', 'chill'] }),
  kit('kit_rnb', 'R&B kit', 'rnb', { desc: 'Snaps, tight kick, smooth hats', kw: ['rnb', 'snap'] }),
  kit('kit_dnb', 'Breakbeat kit', 'dnb', { desc: 'Snappy fast break drums', kw: ['dnb', 'jungle', 'breakbeat'] }),
  kit('kit_pop', 'Pop kit', 'pop', { desc: 'Polished punchy modern drums', kw: ['pop'] }),
  kit('kit_afro', 'Afro percussion kit', 'afro', { desc: 'Congas, shakers, rims, log drum feel', kw: ['afro', 'latin', 'percussion'] }),
  kit('kit_phonk', 'Phonk kit', 'phonk', { desc: 'Distorted kick and cowbell', fx: { grit: 0.5 }, kw: ['phonk', 'cowbell'] }),
  kit('kit_808retro', '80s retro kit', '808retro', { desc: 'Gated snare, synth toms', kw: ['80s', 'synthwave', 'retro'] }),
  kit('kit_cinematic', 'Cinematic kit', 'cinematic', { desc: 'Taiko-like booms and huge hits', fx: { space: 0.7 }, kw: ['epic', 'cinematic', 'trailer'] }),

  // Bass
  syn('bass_808', '808 bass', 'bass', 'bass', '808', [28, 50], { desc: 'Long booming sub with glide', kw: ['808', 'trap'], program: 39 }),
  syn('bass_sub', 'Sub bass', 'bass', 'bass', 'sub', [28, 50], { desc: 'Pure deep sine sub', kw: ['sub', 'deep'], program: 39 }),
  syn('bass_reese', 'Reese bass', 'bass', 'bass', 'reese', [28, 52], { desc: 'Wide detuned growling bass', kw: ['reese', 'dnb', 'dubstep'], program: 39 }),
  syn('bass_acid', 'Acid bass', 'bass', 'bass', 'acid', [28, 55], { desc: 'Squelchy resonant synth bass', kw: ['acid', 'techno'], program: 39 }),
  syn('bass_synth', 'Synth bass', 'bass', 'bass', 'synthbass', [28, 55], { desc: 'Punchy analog-style bass', kw: ['synth bass', 'pop'], program: 39 }),
  deep('bass_finger', 'Electric bass (finger)', 'bass', 'bass', 'bass-finger', [28, 60], { kw: ['bass guitar', 'funk', 'soul'], program: 33, desc: 'Real 5-string bass, fingers: 3 touch levels, 3 takes per note, string release' }),
  deep('bass_pick', 'Electric bass (pick)', 'bass', 'bass', 'bass-pick', [28, 60], { kw: ['rock bass'], program: 34, desc: 'Real solidbody bass played with a pick: bright and punchy' }),
  sf('bass_slap', 'Slap bass', 'bass', 'bass', 'slap_bass_1', [28, 55], { release: 0.15, kw: ['slap', 'funk'], program: 36 }),
  deep('bass_fretless', 'Fretless bass', 'bass', 'bass', 'bass-finger', [28, 60], { fx: { bright: 0.35, space: 0.3 }, kw: ['fretless', 'smooth'], program: 35, desc: 'The fingered bass, darker and smoother' }),
  deep('bass_upright', 'Upright bass', 'bass', 'bass', 'bass-upright', [28, 60], { kw: ['upright', 'jazz', 'double bass'], program: 32, desc: '1958 double bass, plucked: 4 touch levels, 3 takes per note' }),

  // Keys
  deep('piano_grand', 'Grand piano', 'keys', 'chords', 'piano-grand', [36, 96], { kw: ['piano', 'steinway', 'grand'], program: 0, desc: 'Steinway grand, 5 touch levels' }),
  deep('piano_bright', 'Bright piano', 'keys', 'chords', 'piano-grand', [36, 96], { fx: { bright: 0.85, energy: 0.65 }, kw: ['bright piano', 'pop piano'], program: 1, desc: 'The Steinway, brighter and punchier for pop' }),
  deep('ep_1', 'Rhodes electric piano', 'keys', 'chords', 'rhodes', [36, 90], { kw: ['rhodes', 'electric piano', 'ep', 'neo soul'], program: 4, desc: '1977 Rhodes Mark I, 5 touch levels: soft is mellow, hard barks' }),
  sf('ep_2', 'Electric piano (FM style)', 'keys', 'chords', 'electric_piano_2', [36, 90], { release: 0.8, kw: ['dx', 'fm piano'], program: 5 }),
  sf('clav', 'Clavinet', 'keys', 'chords', 'clavinet', [40, 84], { release: 0.2, kw: ['clav', 'funk'], program: 7 }),
  syn('organ_drawbar', 'Drawbar organ', 'keys', 'chords', 'organ-drawbar', [36, 90], { kw: ['organ', 'b3', 'hammond'], program: 16, desc: 'Tonewheel organ through a rotary speaker that speeds up on held chords' }),
  syn('organ_rock', 'Rock organ', 'keys', 'chords', 'organ-rock', [36, 90], { kw: ['rock organ'], program: 18, desc: 'Tonewheel organ with the tube amp pushed hard, rotary speaker' }),
  sf('organ_church', 'Church organ', 'keys', 'chords', 'church_organ', [36, 90], { release: 0.6, fx: { space: 0.7 }, kw: ['church', 'pipe organ'], program: 19 }),
  sf('harpsichord', 'Harpsichord', 'keys', 'chords', 'harpsichord', [36, 90], { release: 0.4, kw: ['baroque'], program: 6 }),
  sf('accordion', 'Accordion', 'keys', 'melody', 'accordion', [48, 84], { release: 0.2, kw: ['accordion', 'polka'], program: 21 }),

  // Guitar
  deep('guitar_nylon', 'Soft acoustic', 'guitar', 'chords', 'guitar-acoustic', [40, 84], { fx: { bright: 0.42, space: 0.35 }, kw: ['nylon', 'classical', 'spanish', 'soft'], program: 24, desc: 'The archtop played warm and mellow' }),
  deep('guitar_steel', 'Acoustic guitar', 'guitar', 'chords', 'guitar-acoustic', [40, 84], { kw: ['acoustic', 'folk', 'strum'], program: 25, desc: 'Archtop acoustic, miked: 4 touch levels, 4 takes per note' }),
  deep('guitar_jazz', 'Jazz guitar', 'guitar', 'melody', 'guitar-electric', [40, 84], { fx: { bright: 0.4, space: 0.3 }, kw: ['jazz guitar', 'hollow', 'flatwound'], program: 26, desc: 'Flatwound strings, warm neck tone' }),
  deep('guitar_clean', 'Clean electric', 'guitar', 'chords', 'guitar-electric', [40, 86], { fx: { chorus: 0.25, grit: 0.08 }, kw: ['clean', 'funk guitar', 'highlife'], program: 27, desc: 'Real electric guitar through a clean amp' }),
  deep('guitar_muted', 'Palm-muted electric', 'guitar', 'melody', 'guitar-electric', [40, 80], { fx: { grit: 0.35, bright: 0.45 }, kw: ['muted', 'palm mute', 'chug'], program: 28, desc: 'Real guitar, palm muted: short and chunky', mute: true }),
  deep('guitar_overdrive', 'Overdrive electric', 'guitar', 'melody', 'guitar-electric', [40, 86], { fx: { grit: 0.4 }, kw: ['overdrive', 'crunch', 'blues'], program: 29, desc: 'Crunchy amp that cleans up when you play softly' }),
  deep('guitar_distortion', 'Distortion electric', 'guitar', 'melody', 'guitar-electric', [40, 86], { fx: { grit: 0.7 }, kw: ['distortion', 'metal', 'heavy'], program: 30, desc: 'High-gain amp, tight lows' }),
  deep('guitar_fuzz', 'Fuzz + wah lead', 'guitar', 'melody', 'guitar-electric', [45, 88], { fx: { grit: 0.85, wah: 0.6, space: 0.35 }, kw: ['fuzz', 'wah', 'psychedelic', '60s', 'blues rock'], program: 29, desc: 'Screaming 60s-style fuzz lead with wah' }),
  sf('guitar_harmonics', 'Guitar harmonics', 'guitar', 'melody', 'guitar_harmonics', [52, 90], { release: 0.8, kw: ['harmonics', 'chime'], program: 31 }),

  // Strings
  deep('violin', 'Violin', 'strings', 'melody', 'strings-violin', [55, 96], { kw: ['violin'], program: 40, desc: 'Solo violin: bowed with vibrato, spiccato on short notes' }),
  deep('viola', 'Viola', 'strings', 'melody', 'strings-viola', [48, 84], { kw: ['viola'], program: 41, desc: 'Viola section: long bows and short spiccato' }),
  deep('cello', 'Cello', 'strings', 'bass', 'strings-cello', [36, 76], { kw: ['cello'], program: 42, desc: 'Cello section: warm long bows, spiccato on short notes' }),
  deep('contrabass', 'Contrabass', 'strings', 'bass', 'strings-contrabass', [28, 60], { kw: ['contrabass'], program: 43, desc: 'Solo double bass, bowed' }),
  deep('strings_ensemble', 'String ensemble', 'strings', 'chords', 'strings-ensemble', [36, 90], { fx: { space: 0.55 }, kw: ['strings', 'orchestra', 'lush'], program: 48, desc: 'Real cello, viola and violin sections; short notes play spiccato' }),
  deep('strings_tremolo', 'Tremolo strings', 'strings', 'chords', 'strings-tremolo', [36, 90], { fx: { space: 0.5 }, kw: ['tremolo', 'tension'], program: 44, desc: 'Real string sections, trembling bows' }),
  deep('strings_pizz', 'Pizzicato strings', 'strings', 'melody', 'strings-pizz', [36, 90], { fx: { space: 0.4 }, kw: ['pizzicato', 'plucked'], program: 45, desc: 'Real string sections, plucked' }),
  deep('harp', 'Harp', 'strings', 'melody', 'harp', [36, 96], { fx: { space: 0.45 }, kw: ['harp'], program: 46, desc: 'Concert harp, notes ring on' }),
  sf('fiddle', 'Fiddle', 'strings', 'melody', 'fiddle', [55, 90], { release: 0.3, kw: ['fiddle', 'country', 'folk'], program: 110 }),

  // Brass
  deep('trumpet', 'Trumpet', 'brass', 'melody', 'brass-trumpet', [54, 84], { kw: ['trumpet'], program: 56, desc: 'Real trumpet: long notes and tongued staccato' }),
  deep('trumpet_muted', 'Muted trumpet', 'brass', 'melody', 'brass-trumpet-muted', [54, 84], { kw: ['muted trumpet', 'jazz'], program: 59, desc: 'Real trumpet with a straight mute' }),
  deep('trombone', 'Trombone', 'brass', 'melody', 'brass-trombone', [40, 72], { kw: ['trombone'], program: 57, desc: 'Real tenor trombone: long notes and staccato' }),
  deep('tuba', 'Tuba', 'brass', 'bass', 'brass-tuba', [28, 58], { kw: ['tuba'], program: 58, desc: 'Real tuba: long notes and staccato' }),
  deep('french_horn', 'French horn', 'brass', 'melody', 'brass-horn', [41, 77], { fx: { space: 0.6 }, kw: ['horn', 'epic'], program: 60, desc: 'Real French horn, 3 touch levels' }),
  deep('brass_section', 'Brass section', 'brass', 'chords', 'brass-section', [40, 84], { kw: ['horns', 'brass stab', 'section'], program: 61, desc: 'Real trombones low, trumpets high; short notes are stabs' }),
  sf('synth_brass', 'Synth brass', 'brass', 'chords', 'synth_brass_1', [40, 84], { release: 0.3, kw: ['synth brass', '80s'], program: 62 }),

  // Woodwinds
  deep('flute', 'Flute', 'woodwinds', 'melody', 'wind-flute', [60, 96], { kw: ['flute'], program: 73, desc: 'Real flute with vibrato, staccato on short notes' }),
  deep('piccolo', 'Piccolo', 'woodwinds', 'melody', 'wind-piccolo', [72, 102], { kw: ['piccolo'], program: 72, desc: 'Real piccolo' }),
  deep('clarinet', 'Clarinet', 'woodwinds', 'melody', 'wind-clarinet', [50, 90], { kw: ['clarinet'], program: 71, desc: 'Real clarinet, 3 touch levels' }),
  deep('oboe', 'Oboe', 'woodwinds', 'melody', 'wind-oboe', [58, 91], { kw: ['oboe'], program: 68, desc: 'Real oboe with vibrato' }),
  deep('bassoon', 'Bassoon', 'woodwinds', 'bass', 'wind-bassoon', [34, 72], { kw: ['bassoon'], program: 70, desc: 'Real bassoon with vibrato' }),
  sf('sax_alto', 'Alto sax', 'woodwinds', 'melody', 'alto_sax', [49, 81], { release: 0.3, kw: ['alto sax', 'sax'], program: 65 }),
  sf('sax_tenor', 'Tenor sax', 'woodwinds', 'melody', 'tenor_sax', [44, 76], { release: 0.3, kw: ['tenor sax', 'jazz sax'], program: 66 }),
  sf('sax_soprano', 'Soprano sax', 'woodwinds', 'melody', 'soprano_sax', [56, 88], { release: 0.3, kw: ['soprano sax'], program: 64 }),
  sf('sax_bari', 'Baritone sax', 'woodwinds', 'bass', 'baritone_sax', [36, 69], { release: 0.3, kw: ['bari sax'], program: 67 }),
  sf('pan_flute', 'Pan flute', 'woodwinds', 'melody', 'pan_flute', [60, 96], { release: 0.4, kw: ['pan flute', 'andes'], program: 75 }),
  sf('shakuhachi', 'Shakuhachi', 'woodwinds', 'melody', 'shakuhachi', [55, 88], { release: 0.4, kw: ['shakuhachi', 'japanese flute'], program: 77 }),
  sf('ocarina', 'Ocarina', 'woodwinds', 'melody', 'ocarina', [60, 90], { release: 0.3, kw: ['ocarina'], program: 79 }),
  sf('harmonica', 'Harmonica', 'woodwinds', 'melody', 'harmonica', [55, 88], { release: 0.2, kw: ['harmonica', 'blues harp'], program: 22 }),

  // Synths
  syn('synth_supersaw', 'Supersaw', 'synths', 'chords', 'supersaw', [40, 88], { desc: 'Huge wide detuned saws', kw: ['supersaw', 'edm', 'trance'] }),
  syn('synth_saw', 'Saw lead', 'synths', 'melody', 'sawlead', [48, 90], { desc: 'Bright classic analog lead', kw: ['saw', 'lead', 'synthwave'] }),
  syn('synth_square', 'Square lead', 'synths', 'melody', 'squarelead', [48, 90], { desc: 'Hollow, punchy square', kw: ['square'] }),
  syn('synth_pluck', 'Pluck', 'synths', 'melody', 'pluck', [48, 90], { desc: 'Short bouncy pluck', kw: ['pluck', 'future bass'] }),
  syn('synth_chip', 'Chiptune', 'synths', 'melody', 'chip', [48, 96], { desc: '8-bit video game style', kw: ['chiptune', '8-bit', 'retro game'] }),
  syn('bell_fm', 'FM bell', 'synths', 'melody', 'fmbell', [55, 96], { desc: 'Glassy metallic bell', kw: ['bell', 'trap melody'] }),
  syn('synth_bell', 'Soft bell pad', 'synths', 'melody', 'softbell', [55, 96], { desc: 'Gentle shimmering bell', kw: ['shimmer', 'ambient'] }),
  syn('pad_warm', 'Warm pad', 'synths', 'chords', 'warmpad', [40, 84], { desc: 'Slow soft analog pad', fx: { space: 0.6 }, kw: ['pad', 'warm', 'ambient'] }),
  syn('pad_dark', 'Dark pad', 'synths', 'chords', 'darkpad', [36, 80], { desc: 'Moody filtered pad', fx: { space: 0.6 }, kw: ['dark pad', 'moody'] }),
  sf('pad_halo', 'Halo pad (sampled)', 'synths', 'chords', 'pad_7_halo', [40, 84], { release: 1, fx: { space: 0.6 }, kw: ['halo', 'airy'], program: 94 }),
  sf('pad_poly', 'Polysynth pad (sampled)', 'synths', 'chords', 'pad_3_polysynth', [40, 84], { release: 0.8, kw: ['polysynth'], program: 90 }),

  // Vocals
  sf('choir_aahs', 'Choir "aah"', 'vocals', 'chords', 'choir_aahs', [48, 84], { release: 0.8, fx: { space: 0.6 }, kw: ['choir', 'gospel', 'epic'], program: 52 }),
  sf('voice_oohs', 'Voice "ooh"', 'vocals', 'melody', 'voice_oohs', [48, 84], { release: 0.6, fx: { space: 0.5 }, kw: ['ooh', 'vocal'], program: 53 }),
  sf('synth_choir', 'Synth choir', 'vocals', 'chords', 'synth_choir', [48, 84], { release: 0.8, fx: { space: 0.6 }, kw: ['synth voice', '80s'], program: 54 }),

  // World
  sf('sitar', 'Sitar', 'world', 'melody', 'sitar', [48, 84], { release: 0.8, kw: ['sitar', 'indian', 'bollywood'], program: 104 }),
  sf('koto', 'Koto', 'world', 'melody', 'koto', [48, 88], { release: 0.6, kw: ['koto', 'japanese'], program: 107 }),
  sf('shamisen', 'Shamisen', 'world', 'melody', 'shamisen', [48, 84], { release: 0.3, kw: ['shamisen'], program: 106 }),
  sf('kalimba', 'Kalimba', 'world', 'melody', 'kalimba', [55, 90], { release: 0.6, kw: ['kalimba', 'thumb piano', 'afro'], program: 108 }),
  sf('banjo', 'Banjo', 'world', 'melody', 'banjo', [48, 84], { release: 0.4, kw: ['banjo', 'country', 'bluegrass'], program: 105 }),
  sf('steel_drums', 'Steel drums', 'world', 'melody', 'steel_drums', [55, 88], { release: 0.6, kw: ['steel pan', 'caribbean'], program: 114 }),
  sf('bagpipe', 'Bagpipe', 'world', 'melody', 'bagpipe', [55, 84], { release: 0.2, kw: ['bagpipe', 'celtic'], program: 109 }),
  sf('shanai', 'Shehnai', 'world', 'melody', 'shanai', [55, 88], { release: 0.3, kw: ['shehnai', 'indian'], program: 111 }),

  // Percussion (pitched)
  sf('marimba', 'Marimba', 'percussion', 'melody', 'marimba', [45, 96], { release: 0.5, kw: ['marimba'], program: 12 }),
  sf('vibraphone', 'Vibraphone', 'percussion', 'chords', 'vibraphone', [53, 89], { release: 1, kw: ['vibes', 'vibraphone'], program: 11 }),
  sf('xylophone', 'Xylophone', 'percussion', 'melody', 'xylophone', [60, 96], { release: 0.4, kw: ['xylophone'], program: 13 }),
  sf('glockenspiel', 'Glockenspiel', 'percussion', 'melody', 'glockenspiel', [72, 108], { release: 0.8, kw: ['glock', 'sparkle'], program: 9 }),
  sf('music_box', 'Music box', 'percussion', 'melody', 'music_box', [60, 96], { release: 1, kw: ['music box', 'lullaby'], program: 10 }),
  sf('tubular_bells', 'Tubular bells', 'percussion', 'melody', 'tubular_bells', [60, 84], { release: 1.5, kw: ['chimes', 'bells'], program: 14 }),
  sf('timpani', 'Timpani', 'percussion', 'bass', 'timpani', [36, 60], { release: 1, fx: { space: 0.6 }, kw: ['timpani', 'orchestral drum'], program: 47 }),
  sf('taiko', 'Taiko', 'percussion', 'melody', 'taiko_drum', [36, 60], { release: 1, fx: { space: 0.6 }, kw: ['taiko', 'epic drum'], program: 116 }),
  sf('orchestra_hit', 'Orchestra hit', 'percussion', 'chords', 'orchestra_hit', [48, 84], { release: 0.5, kw: ['orch hit', 'stab'], program: 55 }),

  // SFX
  fx('sfx_riser', 'Riser', 'riser', { desc: 'Noise and pitch sweep that builds up', kw: ['riser', 'build', 'uplifter'] }),
  fx('sfx_downlifter', 'Downlifter', 'downlifter', { desc: 'Falling sweep after a drop', kw: ['downlifter', 'fall'] }),
  fx('sfx_impact', 'Impact boom', 'impact', { desc: 'Huge hit for drops and transitions', fx: { space: 0.6 }, kw: ['impact', 'boom', 'hit'] }),
  fx('sfx_subdrop', 'Sub drop', 'subdrop', { desc: 'Deep falling sub', kw: ['sub drop', '808 drop'] }),
  fx('sfx_sweep', 'White noise sweep', 'sweep', { desc: 'Filtered noise wash', kw: ['sweep', 'noise', 'whoosh'] }),
  fx('sfx_laser', 'Laser zap', 'laser', { desc: 'Sci-fi pew', kw: ['laser', 'zap', 'sci-fi'] }),
  fx('sfx_glitch', 'Glitch stutter', 'glitch', { desc: 'Digital stutter bursts', kw: ['glitch', 'stutter'] }),
  fx('sfx_vinyl', 'Vinyl crackle', 'vinyl', { desc: 'Dusty record noise bed', kw: ['vinyl', 'crackle', 'lofi'] }),
  fx('sfx_scratch', 'DJ scratch', 'scratch', { desc: 'Turntable-style scratch', kw: ['scratch', 'dj'] }),
  fx('sfx_airhorn', 'Air horn', 'airhorn', { desc: 'Party horn blast', kw: ['air horn', 'reggae', 'dancehall'] }),
  sf('sfx_revcymbal', 'Reverse cymbal', 'sfx', 'sfx', 'reverse_cymbal', [48, 72], { release: 0.5, kw: ['reverse', 'swell'], program: 119 }),
  sf('sfx_sea', 'Ocean waves', 'sfx', 'sfx', 'seashore', [48, 72], { release: 1, kw: ['ocean', 'waves', 'nature'], program: 122 }),
  sf('sfx_birds', 'Birds', 'sfx', 'sfx', 'bird_tweet', [60, 84], { release: 0.5, kw: ['birds', 'nature'], program: 123 }),
  sf('sfx_helicopter', 'Helicopter', 'sfx', 'sfx', 'helicopter', [48, 72], { release: 0.5, kw: ['helicopter'], program: 125 }),
  sf('sfx_applause', 'Crowd applause', 'sfx', 'sfx', 'applause', [48, 72], { release: 1, kw: ['crowd', 'applause', 'live'], program: 126 }),
  sf('sfx_gunshot', 'Gunshot hit', 'sfx', 'sfx', 'gunshot', [48, 72], { release: 0.4, kw: ['gunshot', 'hit'], program: 127 }),
];

export const instrumentById = (id) => INSTRUMENTS.find((i) => i.id === id) || INSTRUMENTS[0];
export const instrumentsInCategory = (cat) => INSTRUMENTS.filter((i) => i.cat === cat);

// Words a user might type in "describe the sound", mapped to sound settings.
export const SOUND_WORDS = [
  { re: /fuzz|fuzzy/i, set: { grit: 0.9 } },
  { re: /distort|heavy|crunch|dirty|gritty|grimy|aggressive|saturat/i, set: { grit: 0.7 } },
  { re: /overdrive|warm tube|tube amp|valve|amp/i, set: { grit: 0.55 } },
  { re: /clean|pure|pristine|crisp/i, set: { grit: 0 } },
  { re: /wah/i, set: { wah: 0.7 } },
  { re: /chorus|shimmer|lush|wide/i, set: { chorus: 0.6 } },
  { re: /phaser|phase|swirl|psychedel|trippy/i, set: { phaser: 0.5 } },
  { re: /lo-?fi|vinyl|dusty|old|tape|retro|vintage/i, set: { lofi: 0.5 } },
  { re: /8-?bit|bit ?crush|chip/i, set: { lofi: 0.85 } },
  { re: /reverb|spac|huge|cathedral|epic|ambient|dreamy|ethereal|airy/i, set: { space: 0.8 } },
  { re: /dry|tight|close|intimate/i, set: { space: 0.1 } },
  { re: /echo|delay|dub/i, set: { delay: 0.5 } },
  { re: /bright|sharp|shiny|sparkl/i, set: { bright: 0.85 } },
  { re: /dark|muffled|warm|mellow|soft|moody/i, set: { bright: 0.25 } },
  { re: /loud|energetic|hype|hard|punchy|driving|banger/i, set: { energy: 0.9 } },
  { re: /chill|calm|gentle|relax|laid ?back|smooth/i, set: { energy: 0.35 } },
  { re: /raw|live|loose/i, set: { humanize: 0.7 } },
  { re: /tight|quantiz|robotic|precise/i, set: { humanize: 0.05 } },
];

export function parseSoundWords(text) {
  const out = {};
  if (!text) return out;
  SOUND_WORDS.forEach((w) => { if (w.re.test(text)) Object.assign(out, w.set); });
  return out;
}
