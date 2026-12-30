// Artist-inspired style profiles. Each one describes the musical habits that make an artist's sound
// recognisable (scales, chord movement, rhythm feel, tone, phrasing). Humwave writes NEW music with
// those habits; it never copies an artist's melodies, riffs or recordings.
//
// Fields: names (lowercase aliases to spot in a prompt), genre (base genre id), and optional overrides:
// scale, bpm [lo, hi], swing, progs (scale degrees), chordStyle, bass (bass style), sevenths,
// lead / chords / bassInst / drums (instrument ids), fx (sound settings), phrasing, density, traits.
//
// phrasing: 'bluesLead' (bends, triplet licks, call and answer), 'riff' (short repeating riff),
// 'hook' (catchy repeated motif), 'smooth' (long legato lines), 'sparse' (few, spacious notes),
// 'arp' (broken-chord patterns), 'cinematic' (slow, rising, big intervals).

export const ARTISTS = [
  // ----- Guitar heroes / blues rock -----
  {
    id: 'hendrix', label: 'Jimi Hendrix', names: ['jimi hendrix', 'hendrix', 'jimi'], genre: 'bluesrock60s',
    scale: 'blues', bpm: [70, 115], swing: 0.55, progs: [[1, 1, 4, 1], [1, 7, 4, 1], [1, 4, 7, 4]], sevenths: true,
    lead: 'guitar_fuzz', chords: 'guitar_overdrive', bassInst: 'bass_pick', drums: 'kit_rock', chordStyle: 'strum',
    fx: { grit: 0.8, wah: 0.55, phaser: 0.35, chorus: 0.15, space: 0.4 }, phrasing: 'bluesLead', density: 0.6,
    traits: ['minor pentatonic with the major 3rd mixed in', 'wide bends and slides', 'fuzz, wah and swirling modulation', 'dominant 7th sharp-9 chord colour', 'chord-melody fills between phrases'],
  },
  {
    id: 'srv', label: 'Stevie Ray Vaughan', names: ['stevie ray vaughan', 'stevie ray', 'srv', 'vaughan'], genre: 'blues',
    scale: 'blues', bpm: [100, 140], swing: 0.66, progs: [[1, 1, 1, 1, 4, 4, 1, 1, 5, 4, 1, 5], [1, 4, 1, 5]], sevenths: true,
    lead: 'guitar_overdrive', chords: 'guitar_overdrive', bassInst: 'bass_finger', drums: 'kit_rock', chordStyle: 'shuffle', bass: 'walking',
    fx: { grit: 0.55, space: 0.3, bright: 0.65, energy: 0.75 }, phrasing: 'bluesLead', density: 0.75,
    traits: ['Texas shuffle groove', 'fast triplet runs and repeated-note bursts', 'aggressive string raking', 'big tube-amp tone', '12-bar blues changes'],
  },
  {
    id: 'bbking', label: 'B.B. King', names: ['bb king', 'b.b. king', 'b b king'], genre: 'blues',
    scale: 'blues', bpm: [60, 90], swing: 0.62, lead: 'guitar_clean', chords: 'organ_drawbar', bassInst: 'bass_finger', drums: 'kit_acoustic',
    fx: { grit: 0.2, space: 0.45 }, phrasing: 'bluesLead', density: 0.35,
    traits: ['few notes, lots of space', 'singing vibrato and single expressive bends', 'call and answer with the band'],
  },
  {
    id: 'clapton', label: 'Eric Clapton', names: ['eric clapton', 'clapton'], genre: 'blues',
    scale: 'minorPent', bpm: [70, 120], lead: 'guitar_overdrive', chords: 'guitar_clean', bassInst: 'bass_pick', drums: 'kit_rock',
    fx: { grit: 0.45, space: 0.35, bright: 0.45 }, phrasing: 'bluesLead', density: 0.55,
    traits: ['smooth "woman tone" overdrive', 'melodic pentatonic phrasing', 'blues-rock changes'],
  },
  {
    id: 'page', label: 'Jimmy Page', names: ['jimmy page', 'led zeppelin', 'zeppelin'], genre: 'rock',
    scale: 'blues', bpm: [80, 130], progs: [[1, 1, 7, 4], [1, 7, 6, 7]], lead: 'guitar_distortion', chords: 'guitar_overdrive', bassInst: 'bass_pick', drums: 'kit_rock',
    fx: { grit: 0.7, space: 0.45, energy: 0.85 }, phrasing: 'riff', density: 0.6,
    traits: ['heavy repeating riffs', 'big room drums', 'blues scale with modal colour'],
  },
  {
    id: 'slash', label: 'Slash', names: ['slash', "guns n' roses", 'guns n roses'], genre: 'rock',
    scale: 'harmonicMinor', bpm: [100, 130], progs: [[1, 6, 4, 5], [1, 4, 5, 4], [6, 4, 1, 5]], lead: 'guitar_distortion', chords: 'guitar_distortion', drums: 'kit_rock',
    fx: { grit: 0.75, space: 0.4, wah: 0.25 }, phrasing: 'bluesLead', density: 0.65,
    traits: ['singing Les Paul tone', 'pentatonic licks with harmonic-minor runs', 'memorable melodic intros'],
  },
  {
    id: 'mayer', label: 'John Mayer', names: ['john mayer', 'mayer'], genre: 'blues',
    scale: 'majorPent', bpm: [70, 110], sevenths: true, lead: 'guitar_clean', chords: 'guitar_clean', bassInst: 'bass_finger', drums: 'kit_acoustic',
    fx: { grit: 0.2, space: 0.4, chorus: 0.1 }, phrasing: 'bluesLead', density: 0.5,
    traits: ['clean Strat tone with light overdrive', 'major-pentatonic blues', 'thumb-and-finger chord melody'],
  },
  {
    id: 'prince', label: 'Prince', names: ['prince'], genre: 'funk',
    scale: 'dorian', bpm: [95, 120], sevenths: true, lead: 'guitar_clean', chords: 'synth_brass', bassInst: 'bass_synth', drums: 'kit_808retro',
    fx: { grit: 0.35, chorus: 0.3, space: 0.4 }, phrasing: 'riff', density: 0.65,
    traits: ['funky 16th-note guitar', 'Linn-style drum machine', 'synth stabs', 'screaming guitar solos'],
  },
  // ----- Hip hop / R&B producers -----
  {
    id: 'metro', label: 'Metro Boomin', names: ['metro boomin', 'metro'], genre: 'trap',
    scale: 'harmonicMinor', bpm: [130, 150], lead: 'bell_fm', chords: 'strings_ensemble', bassInst: 'bass_808', drums: 'kit_808',
    fx: { space: 0.55, energy: 0.75 }, phrasing: 'hook', density: 0.45,
    traits: ['dark minor melodies', 'orchestral and bell sounds', 'long gliding 808s', 'rolling hi-hats'],
  },
  {
    id: 'travis', label: 'Travis Scott', names: ['travis scott', 'travis'], genre: 'trap',
    scale: 'minor', bpm: [120, 155], lead: 'synth_saw', chords: 'pad_dark', bassInst: 'bass_808', drums: 'kit_808',
    fx: { space: 0.7, delay: 0.35, energy: 0.8, grit: 0.3 }, phrasing: 'sparse', density: 0.4,
    traits: ['psychedelic, washed-out reverb', 'distorted 808s', 'hazy synth pads'],
  },
  {
    id: 'ovo', label: 'Drake / 40 (OVO sound)', names: ['drake', 'noah 40', '40 shebib', 'ovo'], genre: 'rnb',
    scale: 'minor', bpm: [64, 90], progs: [[1, 4], [4, 5, 1, 6], [6, 5, 4, 1], [1, 6, 4, 5]], sevenths: true, lead: 'ep_1', chords: 'pad_warm', bassInst: 'bass_sub', drums: 'kit_rnb',
    fx: { space: 0.6, bright: 0.25, lofi: 0.2 }, phrasing: 'sparse', density: 0.35,
    traits: ['underwater, filtered sound', 'moody minor 7th chords', 'sparse drums with deep subs'],
  },
  {
    id: 'weeknd', label: 'The Weeknd', names: ['the weeknd', 'weeknd'], genre: 'synthwave',
    scale: 'minor', bpm: [100, 172], lead: 'synth_saw', chords: 'pad_poly', bassInst: 'bass_synth', drums: 'kit_808retro',
    fx: { space: 0.55, chorus: 0.3, energy: 0.7 }, phrasing: 'hook', density: 0.55,
    traits: ['80s synth-pop drive', 'gated drums', 'dark romantic minor chords'],
  },
  {
    id: 'dilla', label: 'J Dilla', names: ['j dilla', 'dilla'], genre: 'boombap',
    scale: 'dorian', bpm: [82, 96], progs: [[1, 4], [1, 3, 4, 5], [4, 3, 2, 1], [2, 5, 1, 1]], swing: 0.64, sevenths: true, lead: 'ep_1', chords: 'ep_1', bassInst: 'bass_finger', drums: 'kit_boombap',
    fx: { lofi: 0.45, grit: 0.2, space: 0.3 }, phrasing: 'smooth', density: 0.45,
    traits: ['drunk, off-grid swing', 'jazzy soul chords', 'warm dusty samples feel'],
  },
  {
    id: 'dre', label: 'Dr. Dre (West Coast)', names: ['dr dre', 'dr. dre', 'dre', 'west coast'], genre: 'funk',
    scale: 'minor', bpm: [88, 98], lead: 'synth_square', chords: 'piano_grand', bassInst: 'bass_synth', drums: 'kit_boombap',
    fx: { space: 0.3, bright: 0.55 }, phrasing: 'riff', density: 0.5,
    traits: ['whiny high synth leads', 'simple piano riffs', 'deep funk bass', 'crisp hard drums'],
  },
  {
    id: 'neptunes', label: 'Pharrell / The Neptunes', names: ['pharrell', 'neptunes'], genre: 'funk',
    scale: 'mixolydian', bpm: [95, 110], sevenths: true, lead: 'synth_pluck', chords: 'ep_2', bassInst: 'bass_synth', drums: 'kit_808retro',
    fx: { space: 0.25, bright: 0.7 }, phrasing: 'riff', density: 0.6,
    traits: ['minimal bouncy drums', 'quirky synth riffs', 'extended jazzy chords'],
  },
  {
    id: 'timbaland', label: 'Timbaland', names: ['timbaland', 'timbo'], genre: 'rnb',
    scale: 'phrygian', bpm: [90, 110], progs: [[1, 2], [1, 7, 2, 1], [1, 6, 2, 1], [1, 4, 2, 1]], lead: 'synth_pluck', chords: 'strings_pizz', bassInst: 'bass_808', drums: 'kit_808',
    fx: { space: 0.35 }, phrasing: 'riff', density: 0.6,
    traits: ['stuttering syncopated drums', 'exotic scales', 'odd percussion and vocal chops'],
  },
  {
    id: 'frank', label: 'Frank Ocean', names: ['frank ocean'], genre: 'rnb',
    scale: 'major', bpm: [60, 90], sevenths: true, lead: 'guitar_clean', chords: 'organ_drawbar', bassInst: 'bass_sub', drums: 'kit_lofi',
    fx: { space: 0.6, chorus: 0.25 }, phrasing: 'smooth', density: 0.35,
    traits: ['warm organ and clean guitar', 'dreamy major 7th chords', 'minimal or no drums'],
  },
  {
    id: 'kanye', label: 'Kanye West', names: ['kanye west', 'kanye', 'ye'], genre: 'boombap',
    scale: 'minor', bpm: [80, 100], lead: 'piano_grand', chords: 'choir_aahs', bassInst: 'bass_808', drums: 'kit_boombap',
    fx: { space: 0.45, energy: 0.7 }, phrasing: 'hook', density: 0.45,
    traits: ['soulful chopped-sample feel', 'big choirs and pianos', 'hard-hitting drums'],
  },
  // ----- Electronic -----
  {
    id: 'daftpunk', label: 'Daft Punk', names: ['daft punk'], genre: 'house',
    scale: 'dorian', bpm: [110, 124], progs: [[1, 3, 7, 4], [1, 4], [1, 7, 4, 1]], sevenths: true, lead: 'synth_saw', chords: 'synth_brass', bassInst: 'bass_synth', drums: 'kit_909',
    fx: { grit: 0.3, chorus: 0.35, phaser: 0.3, energy: 0.75 }, phrasing: 'riff', density: 0.65,
    traits: ['filtered disco loops', 'robotic funk', 'four-on-the-floor with funky bass'],
  },
  {
    id: 'avicii', label: 'Avicii', names: ['avicii'], genre: 'edm',
    scale: 'major', bpm: [124, 130], progs: [[6, 4, 1, 5], [1, 5, 6, 4]], lead: 'synth_pluck', chords: 'piano_grand', bassInst: 'bass_synth', drums: 'kit_909',
    fx: { space: 0.5, energy: 0.8, bright: 0.7 }, phrasing: 'hook', density: 0.6,
    traits: ['euphoric folk-like melodies', 'piano chords', 'big uplifting progressions'],
  },
  {
    id: 'skrillex', label: 'Skrillex', names: ['skrillex'], genre: 'dubstep',
    scale: 'phrygian', bpm: [140, 150], lead: 'synth_square', chords: 'synth_supersaw', bassInst: 'bass_reese', drums: 'kit_dnb',
    fx: { grit: 0.8, energy: 0.95 }, phrasing: 'riff', density: 0.7,
    traits: ['aggressive growling bass', 'half-time drops', 'glitchy chopped sounds'],
  },
  {
    id: 'fredagain', label: 'Fred again..', names: ['fred again', 'fred again..'], genre: 'ukg',
    scale: 'major', bpm: [128, 136], sevenths: true, lead: 'synth_pluck', chords: 'pad_halo', bassInst: 'bass_sub', drums: 'kit_909',
    fx: { space: 0.6, energy: 0.7, lofi: 0.15 }, phrasing: 'hook', density: 0.55,
    traits: ['emotional piano and pad loops', 'shuffled UK garage drums', 'warm subs'],
  },
  {
    id: 'kaytranada', label: 'Kaytranada', names: ['kaytranada'], genre: 'house',
    scale: 'dorian', bpm: [108, 120], progs: [[2, 5, 1, 4], [1, 4], [4, 3, 2, 1]], swing: 0.6, sevenths: true, lead: 'ep_2', chords: 'ep_1', bassInst: 'bass_synth', drums: 'kit_909',
    fx: { space: 0.35 }, phrasing: 'smooth', density: 0.55,
    traits: ['swung, bouncy house drums', 'jazzy electric piano', 'funky synth bass'],
  },
  {
    id: 'zimmer', label: 'Hans Zimmer', names: ['hans zimmer', 'zimmer'], genre: 'cinematic',
    scale: 'minor', bpm: [60, 100], progs: [[1, 6, 3, 7], [1, 7, 6, 7]], lead: 'french_horn', chords: 'strings_ensemble', bassInst: 'contrabass', drums: 'kit_cinematic',
    fx: { space: 0.75, energy: 0.8 }, phrasing: 'cinematic', density: 0.35,
    traits: ['huge ostinato strings', 'brass swells', 'pounding percussion', 'slow building tension'],
  },
  {
    id: 'nujabes', label: 'Nujabes', names: ['nujabes'], genre: 'lofi',
    scale: 'dorian', bpm: [84, 94], sevenths: true, lead: 'flute', chords: 'piano_grand', bassInst: 'bass_upright', drums: 'kit_lofi',
    fx: { lofi: 0.35, space: 0.4 }, phrasing: 'smooth', density: 0.5,
    traits: ['jazzy piano loops', 'flute or sax melodies', 'mellow boom-bap swing'],
  },
  // ----- Pop, soul, world -----
  {
    id: 'billie', label: 'Billie Eilish / Finneas', names: ['billie eilish', 'billie', 'finneas'], genre: 'pop',
    scale: 'minor', bpm: [70, 120], lead: 'piano_grand', chords: 'pad_dark', bassInst: 'bass_sub', drums: 'kit_808',
    fx: { space: 0.4, bright: 0.3 }, phrasing: 'sparse', density: 0.35,
    traits: ['whispery, close and dark', 'deep subs', 'minimal clicks and snaps'],
  },
  {
    id: 'stevie', label: 'Stevie Wonder', names: ['stevie wonder'], genre: 'soul',
    scale: 'dorian', bpm: [90, 110], progs: [[1, 4, 1, 5], [1, 7, 4, 1], [1, 3, 4, 4]], sevenths: true, lead: 'harmonica', chords: 'clav', bassInst: 'bass_synth', drums: 'kit_acoustic',
    fx: { grit: 0.2 }, phrasing: 'riff', density: 0.65,
    traits: ['funky clavinet', 'rich jazzy chords', 'harmonica lines', 'syncopated grooves'],
  },
  {
    id: 'mj', label: 'Michael Jackson / Quincy Jones', names: ['michael jackson', 'quincy jones', 'mj'], genre: 'disco',
    scale: 'dorian', bpm: [110, 122], progs: [[1, 4], [1, 7, 4, 1], [1, 4, 7, 3]], sevenths: true, lead: 'synth_brass', chords: 'guitar_muted', bassInst: 'bass_synth', drums: 'kit_808retro',
    fx: { energy: 0.8, bright: 0.65 }, phrasing: 'riff', density: 0.65,
    traits: ['tight funky bass riffs', 'muted guitar chicken-scratch', 'punchy brass and synth stabs'],
  },
  {
    id: 'marley', label: 'Bob Marley', names: ['bob marley', 'marley'], genre: 'reggae',
    lead: 'organ_drawbar', chords: 'guitar_clean', bassInst: 'bass_finger', drums: 'kit_acoustic', phrasing: 'riff', density: 0.45,
    traits: ['one-drop drums', 'offbeat skank guitar', 'melodic bass lines'],
  },
  {
    id: 'burna', label: 'Burna Boy / Wizkid', names: ['burna boy', 'burna', 'wizkid'], genre: 'afrobeats',
    lead: 'guitar_clean', chords: 'ep_1', bassInst: 'bass_synth', drums: 'kit_afro', phrasing: 'hook', density: 0.55,
    traits: ['bouncy afrobeats percussion', 'highlife guitar plucks', 'warm syncopated bass'],
  },
  {
    id: 'badbunny', label: 'Bad Bunny', names: ['bad bunny'], genre: 'reggaeton',
    lead: 'synth_pluck', chords: 'pad_warm', bassInst: 'bass_808', drums: 'kit_808', phrasing: 'hook', density: 0.5,
    traits: ['dembow rhythm', 'moody minor synths', 'heavy 808'],
  },
  {
    id: 'rahman', label: 'A.R. Rahman', names: ['ar rahman', 'a.r. rahman', 'rahman'], genre: 'bollywood',
    lead: 'shanai', chords: 'strings_ensemble', bassInst: 'bass_synth', drums: 'kit_afro', phrasing: 'smooth', density: 0.5,
    traits: ['Indian melodic ornaments', 'lush strings with electronic beats', 'modal melodies'],
  },
  {
    id: 'coldplay', label: 'Coldplay', names: ['coldplay'], genre: 'pop',
    scale: 'major', bpm: [70, 140], progs: [[1, 5, 6, 4], [6, 4, 1, 5]], lead: 'piano_grand', chords: 'piano_grand', bassInst: 'bass_pick', drums: 'kit_pop',
    fx: { space: 0.6, chorus: 0.2 }, phrasing: 'arp', density: 0.5,
    traits: ['anthemic piano', 'chiming delay guitars', 'big uplifting choruses'],
  },
  {
    id: 'tame', label: 'Tame Impala', names: ['tame impala', 'kevin parker'], genre: 'indie',
    scale: 'dorian', bpm: [90, 120], progs: [[1, 3, 7, 4], [1, 7, 4, 4], [1, 3, 4, 4]], lead: 'synth_saw', chords: 'pad_poly', bassInst: 'bass_pick', drums: 'kit_rock',
    fx: { phaser: 0.5, chorus: 0.4, space: 0.55 }, phrasing: 'riff', density: 0.55,
    traits: ['psychedelic phaser everything', 'melodic bass lines', 'compressed, dry drums'],
  },
  {
    id: 'metallica', label: 'Metallica', names: ['metallica'], genre: 'metal',
    lead: 'guitar_distortion', chords: 'guitar_distortion', bassInst: 'bass_pick', drums: 'kit_rock', phrasing: 'riff', density: 0.8,
    traits: ['palm-muted gallop riffs', 'minor and phrygian riffs', 'tight double-kick drums'],
  },
];

export function artistById(id) {
  return ARTISTS.find((a) => a.id === id);
}

// Finds artists named in free text (longest names first so "stevie ray vaughan" beats "stevie").
export function findArtists(text) {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9.'& ]+/g, ' ')} `;
  const hits = [];
  const pairs = ARTISTS.flatMap((a) => a.names.map((n) => [n, a])).sort((x, y) => y[0].length - x[0].length);
  let rest = t;
  pairs.forEach(([n, a]) => {
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    const at = rest.search(re);
    if (at >= 0) {
      const prev = hits.find((h) => h.a === a);
      if (!prev) hits.push({ a, at }); else prev.at = Math.min(prev.at, at);
      rest = rest.replace(re, (m) => ' '.repeat(m.length));
    }
  });
  // In the order they were typed: the first artist leads the style.
  return hits.sort((x, y) => x.at - y.at).map((h) => h.a);
}
