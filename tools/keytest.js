// Test bench for the "you hummed in another key" offer (js/capture/keyoffer.js). Made-up 4-bar tunes in every
// key, in a song in C with each scale. Pure arithmetic, so it takes a few seconds.
// Run in the browser console on the app page:  (await import('/tools/keytest.js')).run().then(console.table)
import { SCALES, mod, parentScale, rng } from '../js/theory.js';
import { keyOffer, scaleFit } from '../js/capture/keyoffer.js';

// Mostly steps, some leaps, a long last note on the root or fifth, sung a little out of tune.
// `colour` = chance that a note is a deliberate semitone off the scale (blue and passing notes).
function tune(R, scale, up, colour = 0) {
  const sc = SCALES[parentScale(scale)];
  const notes = [];
  let deg = R.pick([0, 2, 4]);
  for (let t = 0; t < 14;) {
    const d = R.pick([0.5, 0.5, 1, 1, 1.5, 2]);
    notes.push({ t, d, deg });
    t += d;
    deg = Math.max(-3, Math.min(9, deg + R.pick([-2, -1, -1, -1, 1, 1, 1, 2, 0, 3, -3])));
  }
  notes.push({ t: 14, d: 2, deg: R.pick([0, 0, 0, 4]) });
  return notes.map((n) => ({
    t: n.t, d: n.d, v: 0.8,
    m: 60 + up + sc[mod(n.deg, 7)] + 12 * Math.floor(n.deg / 7) + (R.chance(colour) ? R.pick([-1, 1]) : 0) + (R.next() - 0.5) * 0.5,
  }));
}

export async function run(count = 200) {
  const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
  return Object.keys(SCALES).map((scale) => {
    const project = { key: 0, scale };
    let falseOffers = 0, falseColour = 0, offered = 0, exact = 0, inKey = 0, before = 0, total = 0;
    for (let s = 0; s < count; s++) {
      if (keyOffer(tune(rng(500009 + s * 6007), scale, 0), project)) falseOffers++;
      if (keyOffer(tune(rng(700001 + s * 6007), scale, 0, 0.12), project)) falseColour++;
      for (let up = 1; up < 12; up++) {
        const notes = tune(rng(900007 + s * 6007 + up * 15485863), scale, up);
        const shift = keyOffer(notes, project);
        total++;
        before += scaleFit(notes, 0, scale);
        if (!shift) continue;
        offered++;
        if (mod(shift + up, 12) === 0) exact++; // moved to the very same tune in the song's key
        if (scaleFit(notes.map((n) => ({ ...n, m: n.m + shift })), 0, scale) >= 0.9) inKey++;
      }
    }
    return {
      songScale: scale, falseOffers, falseOffersWithBlueNotes: falseColour, of: count,
      inScaleBefore: pct(before, total), offered: pct(offered, total), exactWhenOffered: pct(exact, offered), inScaleWhenOffered: pct(inKey, offered),
      ok: falseOffers === 0 && falseColour <= count * 0.04 && exact >= offered * 0.9 && inKey === offered,
    };
  });
}
