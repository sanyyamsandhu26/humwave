# Humwave plan

Shared plan for the two of us (and Claude). Point Claude at this file when you start a session.

## Goal

A browser music creator: capture a sound idea (hum, whistle, beatbox, audio file), turn it into
any instrument in any style, get several ideas from the magic wand, stack the ones you keep as
stems, and export to FL Studio.

## Done in version 1

- [x] Instrument picker: 12 categories, about 100 instruments (real samples, synths, kits, SFX)
- [x] 55 genre style profiles: tempo, scales, chord progressions, drum grooves, bass and chord styles, sound character
- [x] "Describe the sound" words and sliders (grit, space, energy, tone, wah, chorus, phaser, echo, lo-fi, human feel)
- [x] Hum and sing to notes (pitch detection), beatbox to drums (kick, snare, hat detection)
- [x] Count-in recording that lines up with the beat, free recording, audio file upload
- [x] Automatic key detection from the first melody
- [x] Magic wand: four ideas at a time, re-roll for more; uses your recording and your other stems
- [x] Stems: sections (Intro, Verse, Hook, Outro), mute, solo, volume, sound settings, octave, duplicate
- [x] Export: MIDI (all stems or one), WAV (song or each stem)
- [x] Live MIDI to FL Studio through loopMIDI
- [x] Visuals: bars, wave, particles, orbit, big view
- [x] Save and open project files to share

## Next ideas

- [ ] Piano-roll editor for fixing single notes
- [ ] Pitch bends and slides for guitar and 808 (true bends, not grace notes)
- [ ] Record your own voice or sounds as an audio stem
- [ ] More sample banks (higher quality piano, guitars and drum one-shots), each checked for license
- [ ] AI-generated sounds and loops (for example through Higgsfield's audio models)
- [ ] Full-screen music-video visuals that you can export as video
- [ ] Live collaboration (both editing the same song at once)
- [ ] Put the code on GitHub, deploy to a free host (Vercel or Netlify) so you both have a link

## Who owns what

Fill this in together, for example:

- You: sound, styles and the wand
- Friend: visuals and the stems/song view

## Rules for working together

- Each person works on their own Git branch, merged through pull requests.
- Only add sounds or code with a license that allows it; note them in CREDITS.md.
- The wand writes original ideas from music-theory rules; don't add copied songs or riffs.
