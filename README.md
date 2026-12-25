# Humwave

Hum it, beatbox it, or just pick a style. Humwave turns your ideas into instrument parts
(drums, bass, guitars, keys, strings, brass, synths, vocals, world instruments and SFX),
lets the magic wand suggest several versions, and stacks the ones you keep into a song you
can export to FL Studio.

## Start it

**Online (any computer or phone):** open https://sanyyamsandhu26.github.io/humwave/ in Chrome or Edge.
To install it like an app, use the install icon in the address bar (or the browser menu →
*Install Humwave*). Every push to the `main` branch updates the site within a minute or two.
Your songs and recordings stay in the browser you use; use File → Save project file to move one.

**On this PC without internet for the app files:**

1. Double-click **start.bat**. A small window opens (that's the local server) and your browser
   opens at http://localhost:5173.
2. Use **Chrome or Edge** for the best results (microphone and live MIDI to FL Studio).
3. To stop, close the small server window.

You need an internet connection: the audio engine (Tone.js) and the real instrument samples are
loaded from the web the first time you use them.

## How to use it

0. **Describe your idea** (top box): type what you want and press **Build it**, for example
   "8-bar intro, bluesy guitar riff in the style of Jimi Hendrix and Stevie Ray Vaughan" or
   "full instrumental: dark trap like Metro Boomin, 140 bpm". It understands sections (intro,
   verse, hook, outro, whole song), instruments, about 50 styles, tempo, key, mood and about 35
   artists. Artists are style profiles (their usual chords, tone, groove and phrasing), never
   their actual songs. **Make the whole song** builds drums, bass, chords, lead, a counter-melody
   and a riser, arranged into Intro, Verse, Hook and Outro. Every result is ordinary stems you
   can change. **Try another version** re-rolls it and **Undo** takes it back out.
1. **Sound**: pick a category (Drums, Bass, Guitar…) and an instrument. Press ▶ to hear it.
   Instruments marked *real samples* are recordings of real instruments. Those marked *studio recorded*
   (guitars, grand piano, Rhodes, electric and upright basses, the orchestra's strings, brass and
   woodwinds, harp) are deep recordings with several touch levels and takes per note, string and key
   noises, and real bends, slides and vibrato. Orchestra instruments switch to their short bowed or
   tongued recordings for short notes. Electric guitars play through an amp and a real recorded speaker
   cabinet, and the acoustic, rock, boom bap and lo-fi kits are a real recorded drum kit.
   Hum softly and they play softly (and darker); scoop up into a note or wobble on it and the guitar
   bends or adds vibrato. See CREDITS.md for where each recording comes from.
2. **Style**: pick a genre (55 styles from trap to bossa nova). Type how you want it to sound,
   for example "heavy fuzz, wah, loud tube amp", or use the Grit, Space, Energy and Tone sliders.
3. **Hum**: press Record. You get a 4-click count-in, then hum, whistle, sing or beatbox for the
   length you chose. Turn off *Click + count-in* to record freely and press Stop when done.
   You can also load an audio file. Humwave detects the notes (or the kicks, snares and hats):
   it ignores the scoop into a note and vibrato, corrects for singing a bit sharp or flat, and
   shows the notes you actually sang. It sets the song's key from your first melody when the key
   is clear. **⬇ Save my recording** saves the take as a WAV.
4. **Magic wand**: shows several ideas at once, and every press gives new ones (it remembers what
   it already showed you). With a recording, every idea is built from your tune: polished,
   repeated as a sequence, turned into a hook, decorated, simplified, half or double speed,
   harmonised, a new ending, genre phrasing and more. Without one, it writes ideas from the
   style's rhythms, kits and chord progressions.
   Preview each one, with or without the rest of your song playing.
5. **Stems**: press **Keep as stem** on ideas you like. In the stems list, switch each stem on or
   off for Intro, Verse, Hook and Outro to build the song. ⚙ opens sound settings, octave shift,
   duplicate and per-stem export.

Press **Space** to play or stop the song.

**Nothing gets lost.** Everything saves in your browser as you work. **↶ ↷** (or Ctrl+Z and Ctrl+Shift+Z)
undo and redo any change to the song. **🕘 Versions** keeps snapshots of your song: every few
minutes, before a new project or an opened file replaces it, when you leave the page, and whenever
you press **Save a version now**. It also keeps every hum and beatbox you record, so you can play,
re-use or download the original idea later. Versions live in this browser only; use File → Save
project file to move a song to another computer.

To check the hum detector after changing it, open the app, then in the browser console run
`(await import('/tools/humtest.js')).run({ now: (await import('/js/capture/pitch.js')).detectMelody })`.
## FL Studio

Click **FL Studio** in the top bar.

- **Everything in one zip**: File → *Export each stem as WAV* downloads one zip with a WAV per
  stem, the MIDI file and a read-me with the song's tempo and key. The WAVs are all the same
  length, so they line up when you drop them on the Playlist at bar 1. Set FL Studio's tempo to
  the song's BPM first.
- **MIDI file**: every stem becomes its own track. In FL Studio choose File → Import → MIDI file,
  tick *Create one channel per track* and leave *Realign events* off. Then pick a sound for each
  channel. Drums use General MIDI note numbers, which FPC's *Empty* preset also uses. Risers and
  other effects made by code are not in the MIDI file, because they have no notes to play.
- **Live**: install the free *loopMIDI*, create a port, enable it in FL Studio under
  Options → MIDI Settings, then in Humwave click Connect, pick the port and turn on live sending.

## Working with a friend

- **Now**: File → *Save project file* and send the `.humwave.json` file. Your friend opens it
  with File → *Open project file*.
- **Next**: put this folder on GitHub so you both work on the code together (see PLAN.md).
  That needs Git installed on this PC.

## Files

- `index.html`, `css/app.css`: the page and its look
- `js/main.js`: the interface
- `js/wand.js`: the magic wand (idea generator)
- `js/theory.js`: scales, chords and key detection
- `js/data/genres.js`: genre style profiles
- `js/data/instruments.js`: the instrument catalog
- `js/capture/`: microphone, pitch and beat detection
- `js/audio/`: sound engine, drum kits, synths, effects, playback and live MIDI
- `js/export/`: MIDI and WAV export, and the zip of stems
- `serve.ps1`, `start.bat`: the local server (built into Windows, nothing to install)
