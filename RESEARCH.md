# Humwave research notes

Date: 2026-12-17. Research only, no code changed.
Labels: **[sourced]** means a linked page says it. **[guess]** means it is my judgement or comes from memory, not from a page I read this session. Prices and limits change often, so check the link before relying on a number.

---

## Top 10 recommendations (ranked by value for effort)

1. **Autosave, undo/redo and saved versions in the browser (IndexedDB).** Losing an idea is the worst failure for a sketch tool. Soundtrap made auto-save a headline feature, and Koala users still ask for sequencer undo. https://www.musicbusinessworldwide.com/spotifys-online-studio-soundtrap-launches-live-collaboration-auto-save-tools
2. **Put it on an HTTPS link (GitHub Pages or Cloudflare Pages) and make it an installable PWA that caches samples.** This is the cheapest way to use it "from anywhere". The mic only works on HTTPS, and both hosts are free for a static app like ours. https://freetier.co/compare/cloudflare-pages-vs-github-pages
3. **An always-listening "Capture" button.** Hum first, press Capture afterwards, and the app keeps the last bars with tempo and length detected. Ableton Note does this for MIDI, and it removes the count-in pressure. https://ableton.com/note
4. **A simple piano roll to fix detected notes, with low-confidence notes highlighted.** Every voice-to-MIDI tool needs hand fixes. MusicTech says virtually all of Dubler 2's MIDI needs editing. https://musictech.net/reviews/software-instruments/vochlea-dubler-2-review/
5. **Measure the recording latency once (round-trip click test) and shift takes by that amount.** Browser latency is 20–70 ms and differs per device. Uncorrected, it makes hums land late and hurts rhythm snapping. https://github.com/micbuffa/WAlatencyCompensation
6. **One shared chord track that every stem follows, plus "suggest chords for my hum" (and the reverse).** Logic's Session Players and Captain Plugins both work this way, so changing a chord updates bass, keys and melody together. Hookpad's Aria works in both directions. https://apple.com/newsroom/2024/05/logic-pro-takes-music-making-to-the-next-level-with-new-ai-features
7. **Switch pitch detection to SwiftF0 in the browser (MIT licence, about 96k parameters) and add HMM note segmentation in the style of pYIN/Tony.** It is small, top-ranked on a pitch benchmark and already has an ONNX Runtime Web demo. Segmentation (where notes start and stop) is where hum transcription usually fails. https://github.com/lars76/swift-f0
8. **Stack controls borrowed from Splice CoSo: swipe a layer to swap it for a new wand idea, tap to mute, long-press to solo.** This is fast and uncluttered, and it maps straight onto our wand plus stems. https://splice.com/blog/how-to-use-coso-splice/
9. **Better, licence-clear samples: Salamander Grand Piano (CC BY 3.0) and VSCO 2 Community Edition orchestra (free SFZ, check the licence file).** The FluidR3 General MIDI sounds are the weakest-sounding part of the app today. https://github.com/sfzinstruments/SalamanderGrandPiano
10. **A master-bus loudness meter and limiter on WAV export (target about -14 LUFS for sharing).** Exports then sound "finished" next to other music. Free BS.1770 meters exist as AudioWorklets. https://www.npmjs.com/package/@domchristie/needles

Honourable mentions: GrooVAE "Drumify" (turns any rhythm, such as a beatbox or the hummed melody's rhythm, into a drum groove; Magenta.js), in-browser stem splitting of an uploaded song with Demucs (ONNX/WebGPU), and a "record what we did" log that supports ownership (see section 4).

---

## 1. Competitors and neighbours

The market has split into two camps. **Text-to-song generators** (Suno, Udio, Lyria, ProducerAI) make finished audio you don't fully own or control. **Idea-assist tools** (Scaler, Captain, Orb, Hookpad, Logic Session Players, Ableton generators) output editable MIDI that follows your choices. Humwave belongs in the second camp, starting from the voice. That position is good: few tools start from your own hum *and* give editable layers. [guess, based on everything below]

### Hum / voice-to-MIDI tools

- **Dubler 2 (Vochlea)**: real-time voice to MIDI, including beatbox to drums, chords and scales triggered by voice, pitch bend that follows your voice, and vowel sounds controlling MIDI CC. It also has a MIDI Capture plugin. Reviews say the output needs editing and that latency is worse with generic mics. About $249. [sourced] https://musictech.net/reviews/software-instruments/vochlea-dubler-2-review/ · https://www.engadget.com/dubler-2-can-turn-any-microphone-into-a-midi-controller-090002585.html
  - What it has that we don't: **live** voice-to-instrument (you hear the guitar while you hum), and a per-user trained beatbox (you teach it your own kick, snare and hat sounds).
  - To borrow: a 30-second "teach me your kick/snare/hat" calibration for beatbox detection, and a "play live" monitor mode using our existing YIN (latency will be noticeable; label it a preview). [guess on feasibility]
- **Amped Studio / HumBeatz**: a browser DAW. Right-click audio and choose "Detect Hum" or "Detect Beatbox". Voice-to-MIDI is on the free tier. [sourced, 2018–2020 articles] https://musicradar.com/news/amped-studio-2-can-now-convert-your-ideas-to-midi-just-like-humbeatz
  - To borrow: re-detect any recorded audio clip later with different settings (for example "it was actually beatbox" or "more notes / fewer notes").
- **BandLab**: SongStarter generates genre ideas you can change (mood, tempo, key). Voice-to-MIDI is a paid beta. [sourced, third-party write-up] https://sixpeas.substack.com/p/bandlab-ai-generated-music-asia · From memory, SongStarter can also seed ideas from lyrics or emoji. [guess]
- **Hum-to-song apps** (HumToSong, MockingBird, HumToBeats, a Hugging Face "Hum to Song" space): turn a 10–30 s hum into a finished audio track. These are small apps with thin reviews. HumToBeats costs $13–30 a month. [sourced] https://www.scriptbyai.com/hum-to-song/ · https://alternativeto.net/software/humtobeats/about/
  - What they lack, and where we win: they output audio, not stems or MIDI, so you can't keep building.
- **Melodyne / Auto-Tune style tools**: note "blobs" you can drag to fix pitch and timing. [guess, from memory] To borrow: our piano roll could show the hum's pitch curve behind each snapped note, so you can see why a note was chosen.

### AI song generators

- **Suno Studio** (Sept 2025, Studio 2.0 in 2026): a timeline DAW. You can hum a melody or drop in a work-in-progress, split a song into up to 12 stems, upload WAV/MP3/MIDI, and export the multitrack. No plugins. Premier tier only. [sourced] https://suno.com/release-notes/introducing-suno-studio · https://suno.com/blog/songeditor
  - Ownership: free-tier songs belong to Suno (non-commercial use only). After the Warner deal (Nov 2025), downloads need a paid plan and are capped (Pro gets 20 a month from Sept 2026). The paid-plan ownership wording was revised. [sourced] https://www.musicbusinessworldwide.com/suno-limits-pro-subscribers-to-20-song-downloads-per-month · https://billboard.com/pro/suno-warner-music-sign-ai-licensing-deal-settle-lawsuit/
  - To borrow: "start from anything" entry points (hum, upload, describe) all on one screen, and per-stem export.
- **Udio**: settled with UMG and Warner. Downloads were switched off and the platform became a "walled garden". Users had a 48-hour window in Nov 2025 to save songs. [sourced] https://www.digitalmusicnews.com/2025/10/29/umg-udio-deal-everything-we-know/
  - Lesson: **don't build on someone else's cloud generator for anything you want to own.** Our local, rule-based engine is an advantage here.
- **Google**: Lyria RealTime is an API with continuous steerable music (key, tempo, density, mute drums/bass). Lyria 3 makes 30 s songs. Google bought **ProducerAI** (formerly Riffusion), whose "Spaces" let you make instruments and effects from text. [sourced] https://techcrunch.com/2025/05/20/google-brings-a-music-generating-ai-model-to-its-api-with-lyria-realtime · https://blog.google/innovation-and-ai/models-and-research/google-labs/producerai/
- **Magenta RealTime 2 / 3 (open weights)**: MRT2 has a 2.4B base model and a 230M "small" model, with audio and text style prompts and MIDI steering. Weights are CC BY 4.0 plus extra terms. A single secondary source says **MRT3 (8 Dec 2026)** listens to live input, including humming, and plays a bass/drums/other part 320 ms ahead. It runs on Apple Silicon and not in the browser. [sourced, MRT3 from one source only] https://huggingface.co/google/magenta-realtime-2 · https://rits.shanghai.nyu.edu/ai/magenta-realtime-3-listens-and-plays-along-320-ms-ahead/
  - To borrow: the "role" idea (you hum, it answers as bass or drums). Too heavy for our browser app today. Worth watching for a later desktop helper. [guess]
- **ACE-Step 1.5** (Jan 2026, MIT licence, runs on a gaming GPU, the card says output can be used commercially). Someone has made an ONNX WebGPU export of the XL Turbo model, but it is very large. [sourced] https://github.com/ACE-Step/ACE-Step-1.5 · https://huggingface.co/emb1ter/ACE-Step-v1.5-XL-Turbo-ONNX-WebGPU
- **Stable Audio Open Small**: 341M parameters, makes about 11 s of audio on a phone CPU. Sources disagree on the licence (Stability Community License; commercial use free under about $1M revenue). [sourced] https://stability.ai/news/stability-ai-and-arm-release-stable-audio-open-small-enabling-real-world-deployment-for-on-device-audio-control
  - Possible use: generating one-shot sounds or textures (risers, FX), not melodies. [guess]
- **Boomy, Mixcraft**: no fresh research done. Boomy is a one-click song generator in the Suno camp. Mixcraft is a classic Windows DAW. Low relevance. [guess]

### Idea-assist / composition tools (closest to us)

- **Logic Pro Session Players + Chord Track**: virtual bass, keys and drum players all follow one global chord track. Regions can override the chords locally. Also Stem Splitter (vocals/drums/bass/other). [sourced] https://apple.com/newsroom/2024/05/logic-pro-takes-music-making-to-the-next-level-with-new-ai-features · https://support.apple.com/guide/logicpro/lgcp61bae908/mac
  - To borrow: **one chord track is the source of truth**. Every generated stem re-voices when a chord changes, and each section can override.
- **Ableton Live 12 MIDI Generators and Transformations**: generators fill an empty clip; transformations reshape notes (for example ornament, strum, connect, recombine). "Similar sounds" uses a neural net to find comparable samples. [sourced] https://www.ableton.com/live-manual/12/midi-tools · https://ableton.com/en/live/all-new-features
  - To borrow: split the wand into **Generate** (new ideas) and **Transform** (do X to *this* stem: strum, add ornaments, thin out, double time, flip). Much of this already exists inside the wand; showing the transforms as named one-tap actions makes them findable.
- **Ableton Note (iPhone)**: Capture MIDI (play first, keep it after, tempo and length detected), sends to Live through Cloud. No audio recording. [sourced] https://ableton.com/note · https://www.soundonsound.com/reviews/ableton-note
- **Scaler 3**: chord detection from audio and MIDI, "Motions" that turn chords into melodies, arpeggios and bass, per-chord performance patterns, "Divisi" to split chord voices across instruments. [sourced] https://www.pluginboutique.com/products/14563-Scaler-3 · https://forum.scalermusic.com/t/chord-detection-improvement/24053
  - To borrow: Divisi, meaning one chord stem split into separate instrument stems (strings top voice, pad middle, bass root).
- **Captain Plugins Epic**: Captain Chords sets key and chords; Captain Melody and Captain Deep (bass) follow it. Melody "Idea Tool" lanes control leaps, direction and scale degrees, and a view shows tension against the chord. [sourced] https://mixedinkey.com/captain-plugins/ · https://musicradar.com/reviews/mixed-in-key-captain-plugins
  - To borrow: colour each melody note by how well it fits the current chord (chord tone, tension, clash).
- **Hookpad + Aria**: AI infill for a selected region. Writes chords for a melody, a melody for chords, or both, using the neighbouring bars, key and tempo. 318k suggestions given, 74k accepted (about 23%). [sourced] https://www.hooktheory.com/blog/generative-ai-songwriting/ · https://arxiv.org/abs/2502.08122
  - To borrow: **"fill this gap"**. Select bars 5–8 of a stem, press the wand, and get ideas that join smoothly to bars 4 and 9. The 23% acceptance rate also shows that giving several options at once (as we do) is the right pattern.
- **Orb Producer Suite 3** (now owned by LANDR): chords, melody, bass and arpeggio generators. Bass is generated from the full harmony. "Lyrical melody engine", polyrhythms. [sourced] https://landr.com/plugins/producer-suite-3
- **FL Studio 2025/2026**: Loop Starter (pick a genre and get an editable stack of loops plus step patterns, in all editions), and Gopher, an AI chat assistant that became an agent in 2026. [sourced] https://www.musicradar.com/music-tech/fl-studio-2025-introduces-chatgpt-style-ai-assistant-that-offers-music-production-advice-and-helps-you-use-the-daw
  - Relevance: our MIDI export goes to FL. Loop Starter is basically our "no recording" wand, so keep our export clean (one MIDI track per stem, named, tempo set).
- **Splice CoSo / Create / Mic**: stacks of up to 8 layers. Swipe to replace, swipe to delete, tap to mute, long-press to solo. You can upload your own loop to get matching stacks, and Splice Mic lets you sing into the app to find matching samples. [sourced] https://splice.com/blog/how-to-use-coso-splice/ · https://djmag.com/tech/you-can-now-find-samples-singing-splice-app
- **Soundtrap**: browser DAW with live collaboration plus auto-save, a Patterns beatmaker, a "Smart Drummer" genre groove generator, and Antares Auto-Tune. [sourced] https://edu.soundtrap.com/product-updates-and-releases/
- **Chrome Music Lab Song Maker / BeepBox** (Tone.js / web-audio apps): no login, share a song with a link, deliberately small limits. [sourced] https://experiments.withgoogle.com/song-maker · https://beepbox.co/
  - To borrow: **share a project as a link** (the song data compressed into the URL fragment, which works without a server; BeepBox does this, from memory [guess]). This is the simplest possible "collaboration" between two people.

---

## 2. Gaps in our flow compared with how producers actually work

From the README and PLAN plus the tools above. Items are roughly in priority order.

- **Safety net is missing.** There is project save/open, plus an Undo for prompt builds only. A grep found no general autosave, no history and no recovery after a crash. Producers expect Ctrl+Z on everything and "I closed the tab and it came back". → Autosave to IndexedDB every change; a global undo stack built from snapshots of the song state (simple and reliable for small JSON songs); a "Versions" list with timestamps. [sourced gap from code grep; fix is a guess]
- **Capture is forced and up-front.** The count-in and fixed length suit a ready performer, not someone whose idea is fading. → Retro-capture (rolling buffer of the last 30–60 s). Keep the count-in as an option. [Ableton Note pattern, sourced above]
- **No note-level editing.** It is already in "Next ideas". It matters more than any new generator, because detection mistakes otherwise force a re-record. [sourced: every voice-to-MIDI review says editing is needed]
- **Harmony is per-stem, not shared.** If the user changes the key or a chord, are stems re-harmonised? [guess: likely not fully] → A chord track that all stems follow (Logic, Captain).
- **Arrangement is coarse (4 fixed sections).** Real songs repeat and vary: Verse 2 ≠ Verse 1, pre-chorus, bridge, drop, breakdown. → Let sections be added and duplicated in any order, and give a "variation" button per section (drop the kick, filter sweep, add a fill on the last bar). Fills and transitions are the cheapest way to make a loop sound like a song. [guess]
- **Sound selection is by name, not by ear.** → Audition the current stem on the next and previous instrument with arrow keys while it loops, and add a "similar sound" button (Ableton, Splice). [pattern sourced]
- **Mixing is per-stem volume plus FX only.** → Add a master chain (gentle glue compressor, limiter, LUFS meter), simple per-stem pan, and "auto-mix" presets per genre (kick and bass loud, pads lower, wide). Also sidechain-style ducking of bass and pads to the kick for trap/EDM/house. [guess]
- **Variation and "keep exploring".** The wand already re-rolls. Missing: a **favourites/history shelf** of every idea the wand showed this session, so a re-roll never loses a good idea. [guess]
- **Recall.** A small "idea inbox" list of saved hums with date, key and tempo, so a voice memo from the bus can be developed later. [guess]
- **Collaboration (two people).** Real-time editing is not needed at first. Sharing a link or file and a "send to friend" is enough. Live co-editing later with Yjs (CRDT; y-indexeddb for offline, y-webrtc peer-to-peer, which needs a small signalling server). [sourced] https://www.tag1.com/blog/getting-started-offline-apps-yjs-part-1/
- **Mobile.** Recording ideas on the phone is the main "from anywhere" use case. iOS home-screen web apps have a long record of broken mic and Web Audio (including iOS 26 reports of audio working only on first launch). → On iPhone, use it in a Safari tab rather than as an installed app, and test each iOS version. Android Chrome is fine. [sourced] https://bugs.webkit.org/show_bug.cgi?id=295518 · https://firt.dev/notes/pwa-ios/
- **Latency.** See Top 10 #5. Also show a warning when Bluetooth headphones are connected: their output latency is large, and `AudioContext.outputLatency` can estimate it (Chrome 102+, Safari 18.4+). [sourced] https://web.dev/articles/audio-output-latency

---

## 3. Techniques that would improve quality

### 3a. Hum-to-MIDI accuracy

- **Pitch: SwiftF0.** MIT licence, about 96k parameters (the README says 14k for the current version), "180× real time on one CPU core", highest F1 among 19 trackers on the Pitch Detection Benchmark (tied with RMVPE). An in-browser demo runs with ONNX Runtime Web. Inputs are audio, fmin and fmax; outputs are pitch and confidence. Needs 176 ms of look-ahead when streaming (fine for offline analysis after recording). The model file should be well under 1 MB, judging by the 383 kB package size. [sourced] https://github.com/lars76/swift-f0 · https://arxiv.org/abs/2508.18440
  - Plan: run SwiftF0 on the finished take, and keep YIN as a fallback when ONNX fails to load. Use its confidence for voiced/unvoiced decisions instead of a fixed threshold. [guess]
- **Segmentation (where notes start and end) is the real hard part.** Tony adds a second HMM on top of pYIN pitch, with attack, stable and silent states per note, decoded with Viterbi. It still under-segments notes that glide smoothly from one to the next; adding an onset cue fixes many of these. [sourced] https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2021/LiDemirelProutskovaDixon-NLP4MusA2021.pdf
  - Cheap wins [guess]: (1) use energy dips and spectral-flux onsets as extra "new note" cues; (2) ask the user to hum "da-da-da" or "doo" instead of "mmm" for clear onsets (a tip shown next to the Record button; HumToBeats gives the same advice); (3) when the same pitch repeats, split only on an energy dip.
- **Rhythm.** Quantise to a grid chosen from the genre (straight 16ths vs swung vs triplets) and offer a "feel" slider (0% = hard snap, 100% = as sung). Detect tempo from the hum itself in free mode (onset autocorrelation). [guess]
- **Basic Pitch (Spotify)**, Apache-2.0, TypeScript package, polyphonic with pitch bends. Better for **uploaded audio files** (a guitar riff, a piano phone memo) than for clean hums. The model download is about 900 kB according to one blog (unverified). [sourced] https://github.com/spotify/basic-pitch-ts · https://dev.to/linmingren/i-built-an-audio-to-midi-converter-that-runs-on-your-laptop-using-spotifys-ai-1cka
- **Key detection.** Krumhansl-style key profiles on note durations work well for melodies of 8+ notes. Show the top two keys and let the user tap to switch. [guess]

### 3b. Harmony / chord suggestion

- Classic and effective: an **HMM where chords are hidden states and melody notes are observations**, decoded with Viterbi. Adding functional harmony (tonic, subdominant, dominant movement) "greatly improves" results. [sourced] https://arxiv.org/pdf/2001.02360 · https://ojs.aaai.org/index.php/AIIDE/article/download/12654/12502/16171
  - For us [guess]: per bar or half-bar, score each diatonic chord (plus borrowed chords allowed by the genre) by how well it fits the melody notes on strong beats. Add genre transition probabilities (we already have genre progressions; turn them into a transition table). Viterbi gives the top progression, and sampling gives several options for the wand.
- **Do both directions, like Hookpad Aria**: melody→chords and chords→melody, plus "fill these bars". https://www.hooktheory.com/blog/generative-ai-songwriting/
- **Tension colouring** of melody notes against the chords (Captain Melody). https://mixedinkey.com/captain-plugins/

### 3c. Drums

- **GrooVAE (Magenta)**: "Drumify" makes a full drum groove with velocities from any rhythm (for example the onsets of the hum or beatbox); "Humanize" adds feel to a stiff pattern. Runs in the browser through Magenta.js / TensorFlow.js (Apache-2.0). The DrumBot demo uses it. [sourced] https://magenta.tensorflow.org/groovae · https://magenta.tensorflow.org/drumbot
  - Caution: Magenta.js has had no recent releases [guess], and npm has seen repeated supply-chain worms in 2025–2026 (Shai-Hulud, ChainDrop). If we use it, **pin an exact version and self-host the files** rather than loading "latest" from a CDN. I found no report that @magenta/music itself was compromised. [sourced for the worms] https://unit42.paloaltonetworks.com/monitoring-npm-supply-chain-attacks/
- Without ML [guess]: groove templates (per-step timing offsets and velocity curves) for each genre, ghost notes on snare, hat velocity patterns, a fill on bar 4/8, and a crash on section starts. These give most of the "real drummer" effect.

### 3d. Arrangement

- Rule-based energy curve [guess]: intro (fewer layers, filtered), verse (drums + bass + one melodic layer), pre (build: risers, snare roll), hook (everything, wider, hats doubled), break (drop drums), outro (strip layers). Our "Make the whole song" already does part of this; the gap is transitions (fills, risers, reverse cymbals, a beat of silence before the drop).

### 3e. Mixing and mastering in the browser

- BS.1770 loudness meters as AudioWorklets: `loudness-worklet` and `@domchristie/needles` (momentary, short-term and integrated; also measures files offline; works in Safari). [sourced] https://socket.dev/npm/package/loudness-worklet · https://github.com/domchristie/needles
- No ready-made "true-peak limiter + loudness target" library was found. Pair a meter with Tone.js's Compressor/Limiter. Render offline, measure integrated LUFS, apply gain toward the target (for example -14), then limit to a -1 dBFS ceiling. [sourced gap; method is a guess]
- Stem splitting of uploaded songs (for example "take the drums from my phone recording"): Demucs runs in the browser through ONNX/WebGPU (demucs-js reports about 3× real time on WebGPU; MIT upstream). Large download; optional feature. [sourced] https://github.com/bakkot/demucs-js · https://github.com/nikhilunni/demucs-rs

### 3f. Sample quality (free, licence-checked)

| Source | What | Licence | Notes |
|---|---|---|---|
| FluidR3 GM (current, via midi-js-soundfonts) | all GM instruments | MIT (original SF2); the prerendered set we use is credited as CC BY 3.0 | OK but dated sound. [sourced] https://musescore.org/en/node/269869 |
| **Salamander Grand Piano v3** | Yamaha C5, many velocity layers | **CC BY 3.0** | Big quality jump for keys. A pre-cut MP3 set is used by Tone.js examples at tonejs.github.io/audio/salamander [guess, from memory]. https://github.com/sfzinstruments/SalamanderGrandPiano |
| **VSCO 2 Community Edition** | chamber orchestra, SFZ + WAV, about 1.9 GB | "free, open source". Read the licence file in the download; parts are CC0 | Pick a few patches and convert them to MP3s. https://versilian-studios.com/vsco-community/ |
| VCSL (Versilian Community Sample Library) | percussion, misc instruments | CC0 | https://github.com/sgossner/VCSL |
| MuseScore General | GM soundfont | MIT overall, with CC0 parts (drumline, VSCO strings) | https://sources.debian.org/copyright/license/musescore-general-soundfont/0.2-3 |
| GeneralUser GS | GM soundfont | custom permissive licence (music use OK); author unsure of some sample origins | https://scancode-licensedb.aboutcode.org/generaluser-gs-2.0.LICENSE |
| Freesound | anything (drum one-shots, FX) | per clip: **filter to CC0 only**; CC BY needs credit; avoid CC BY-NC | https://www.freesound.org/help/faq |
| MusyngKite | popular GM soundfont | **no clear licence found → avoid** | https://www.kvraudio.com/forum/viewtopic.php?p=6381337 |

Rule: add a line to CREDITS.md for every sample source, and only use CC0, CC BY, MIT or similar. No "NC" (non-commercial) licences, so the music stays usable however you release it later. [guess, as policy]

### 3g. In-browser ML models (summary)

| Model | Job | Size | Licence | URL |
|---|---|---|---|---|
| SwiftF0 | hum pitch | under 1 MB [guess from package size] | MIT | https://github.com/lars76/swift-f0 |
| Basic Pitch | polyphonic audio→MIDI | about 0.9 MB [unverified blog figure] | Apache-2.0 | https://github.com/spotify/basic-pitch-ts |
| GrooVAE (Magenta.js) | drums from rhythm / humanize | a few MB [guess] | Apache-2.0 | https://magenta.tensorflow.org/groovae |
| HTDemucs (ONNX) | stem splitting | tens to hundreds of MB | MIT (upstream) | https://huggingface.co/monteslu/htdemucs-web-onnx |
| ACE-Step 1.5 (ONNX WebGPU) | full song generation | GBs; WebGPU only | MIT | https://huggingface.co/emb1ter/ACE-Step-v1.5-XL-Turbo-ONNX-WebGPU |
| Magenta RT 2 small | live music continuation | 230M params; not browser-ready | CC BY 4.0 + terms | https://huggingface.co/google/magenta-realtime-2 |

Runtime: ONNX Runtime Web. Import `onnxruntime-web/wasm` to keep the bundle small. WebGPU is much faster for big models, but for tiny models like SwiftF0 the WASM backend is fine or even faster. [sourced] https://onnxruntime.ai/docs/tutorials/web/deploy.html · https://www.sitepoint.com/webgpu-vs-webasm-transformers-js/

---

## 4. Ownership and licensing: keeping the output "ours"

Not legal advice. This is a summary of public guidance.

- **US Copyright Office, AI report part 2 (Jan 2025):** AI output is protected only where a human decided enough of the expressive parts. Prompts alone are not enough. Human-authored material that is perceptible in the output, and human selection, arrangement or modification of output, can be protected. Using AI as an assistant does not remove protection. [sourced] https://copyright.gov/newsnet/2025/1060.html · https://www.wipo.int/en/web/wipo-magazine/articles/us-copyright-office-on-ai-human-creativity-still-matters-legally-73696
  - What this means for Humwave: **the hummed melody is the user's own work**, and the wand mostly applies music-theory rules and variations to it. The user chooses which ideas to keep, edits notes and arranges sections, all of which is human selection and arrangement. That is a strong position, stronger than a text-prompt generator. [guess, applying the guidance]
  - Cheap safeguard: **keep the original hum WAV and a simple project log** (what was hummed, what was kept, what was edited, timestamps) inside the project file. This is evidence of human authorship if it is ever needed. [guess]
  - The text-prompt "Build it" feature is the weakest case for ownership, because prompts alone don't count. Encourage editing and arranging after a prompt build, and keep the log. [guess]
- **Samples:** only CC0, CC BY (with credit), MIT or Apache, or self-generated sounds. Check each file's licence text (see 3f). Avoid unclear sources (MusyngKite) and anything non-commercial.
- **Models:** prefer MIT or Apache (SwiftF0, Basic Pitch, Magenta.js, Demucs, ACE-Step). CC BY 4.0 weights (Magenta RT) need attribution. "Community licences" (Stable Audio) have revenue limits. Model licences cover the software; whether outputs are protectable follows the authorship rules above.
- **Style, not copy:** our rule-based artist profiles (chords, tone, groove, never melodies) fit the general principle that style isn't protected but specific melodies and lyrics are. [guess, general principle] Practical guards [guess]: never store real melodies or lyrics in the data files; keep the "artists are style profiles" wording in the UI; consider a check that warns if a generated 8-note melody matches a list of famous hooks (optional, low priority).
- **Cloud generators are a risk to ownership:** Suno's free tier keeps ownership with Suno, and Udio removed downloads after its settlement. Terms can change after the fact. Local generation avoids this. [sourced, see section 1]

---

## 5. Login, sync and "use it from anywhere" (free, two people)

Recommended order [guess, based on the facts below]:

1. **Static HTTPS hosting.** GitHub Pages (soft limits of about 1 GB site and 100 GB a month bandwidth; fine for us) or Cloudflare Pages (static bandwidth sold as unmetered, 500 builds a month). Either gives a link that works on any device, and HTTPS is required for the microphone. [sourced] https://freetier.co/compare/cloudflare-pages-vs-github-pages · https://levelup.gitconnected.com/github-pages-free-plan-the-three-limits-nobody-reads-3a4f4ad4dcb7
   - Note: Tone.js and the samples currently load from public CDNs. For offline use and to protect against supply-chain risk, copy pinned versions into the repo and cache them with a service worker. [guess]
2. **PWA (manifest + service worker)** for install and offline use on desktop and Android. **iPhone: use a Safari tab, not "Add to Home Screen"**, because of repeated WebKit bugs with mic and audio in home-screen apps. [sourced] https://firt.dev/notes/pwa-ios/ · https://bugs.webkit.org/show_bug.cgi?id=295518
3. **Local-first storage**: IndexedDB for projects and hum WAVs, with autosave. No login needed for one device.
4. **Sharing between the two of you, with no backend:** export a project file (already exists), or a share link with the song data compressed into the URL `#fragment` (MIDI-level data is small; audio is not). [guess]
5. **Only if real sync is wanted**, pick one:
   - **Cloudflare Access on top of Cloudflare Pages**: free for up to 50 users. Puts a login (Google account or an email code) in front of the whole site with no code. Good for "only us two can open it". It does **not** store data. [sourced] https://www.cloudflare.com/plans/sase-zero-trust.md
   - **Supabase free tier**: auth (50k monthly users), Postgres, 1 GB file storage, 5 GB a month egress. **Pauses after 7 days of no activity** (resume by hand in the dashboard). Good fit for two people if used weekly. [sourced, third-party summaries] https://supabase.com/kb/faqs/platform/free-project-pausing
   - **Firebase**: auth and Firestore are free, but **Cloud Storage needs the paid Blaze plan** (required for existing buckets from 3 Feb 2026). So no free file storage for WAVs. [sourced] https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
   - **Yjs + y-indexeddb + y-webrtc**: live co-editing, offline-first, peer-to-peer. Needs a signalling server (public ones exist, or a tiny free Cloudflare Worker [guess]). Best when you want to jam on the same song at the same time. [sourced] https://www.tag1.com/blog/how-yjs-supports-offline-editing-part-2/
   - Simplest of all [guess]: save project files into a shared Google Drive or Dropbox folder by hand.

---

## 6. UI/UX: playful and fast without clutter

- **Speed over options (Koala Sampler):** built so music-making is "instant" and keeps you in flow. Its creator built it because other samplers made people fiddle instead of making music. Few parameter pages, touch-first, drag to reorder FX. [sourced] https://www.engadget.com/2019/03/07/koala-sampler/ · https://apps.apple.com/gb/app/koala-sampler/id1449584007
  - For us: **progressive disclosure**. The main screen shows only Record / Capture, the wand, and the stems stack. Style sliders, FX, export and MIDI-out live in a slide-out "More" panel, or appear when a stem is selected. [guess]
- **You can't make a wrong move (Incredibox):** drag a sound onto a character, everything stays in key and time, and audio and visuals are tied together. [sourced, reviews] https://en.wikipedia.org/wiki/Incredibox · https://apps.apple.com/gb/app/incredibox/id1093131935
  - For us: everything the wand makes is already in key and tempo. Show it: stems pulse to the beat, and dropping an idea onto the stack makes it "join" on the next bar (quantised launch), never mid-beat. [guess]
- **Gesture shortcuts on layers (Splice CoSo):** swipe to replace, swipe to delete, tap to mute, long-press to solo. [sourced] https://splice.com/blog/how-to-use-coso-splice/
- **Small limits help (Song Maker, BeepBox):** Song Maker caps songs at 16 bars, one melody line and one drum line, on purpose. No login. [sourced] https://experiments.withgoogle.com/song-maker
- **Motion rules for the "poppy" redesign:**
  - Feedback in about 150–300 ms, animate only `transform` and `opacity`, never block input while an animation runs, and keep squash small (for example a 0.95 scale on press). Save big effects (confetti, bursts) for real milestones, such as the first stem kept or a song exported. [sourced, rules of thumb] https://mintlify.com/raphaelsalaja/userinterface-wiki/animation/12-principles-of-animation · https://uxplanet.org/best-practices-for-microinteractions-9456211aeed0
  - Always respect `prefers-reduced-motion` (fade instead of slide, no bounce), and add an in-app "calm mode" toggle, because many users never set the system preference. [sourced] https://dcs.colorado.gov/ids/digital-guidelines/design-tokens/motion-interaction
  - Tie animations to the music clock, not timers: buttons and stems pulse on the beat (Tone.Draw), and the hover "splash" colour matches the instrument category. That makes effects feel musical rather than decorative. [guess]
- **Sound is feedback too:** a quiet tick or chord pluck on hover and select (in key, very low volume, with an option to turn it off) makes the app feel like an instrument. [guess]
- **Empty-state start screen:** three big bubbles, "Hum a melody", "Beatbox a beat" and "Describe it", plus "Surprise me". This matches the owner's "open it and start from any idea" vision and Suno's "start from anywhere" page. [pattern sourced] https://suno.com/studio
- **Fewer buttons, more verbs:** one wand with named transforms (Polish, Hook-ify, Harmonise, Bass for this, Drums for this, Fill gap, Variation) shown as a radial or bubble menu on the selected stem, instead of many fixed buttons. [guess]

---

## Things I could not verify

- The exact file sizes of the SwiftF0 ONNX model and the Basic Pitch model.
- Magenta RealTime 3 details (one secondary source only).
- Current Suno paid-plan ownership wording, and Udio's 2026 terms.
- The full licence text of VSCO 2 CE (it says "open source"; check the licence file in the download).
- The Cloudflare R2 free tier (not found in this session's searches).
- Whether Magenta.js still works with current TensorFlow.js versions (it has not been updated recently [guess]).
