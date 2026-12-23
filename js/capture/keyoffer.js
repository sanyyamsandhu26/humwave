// "You hummed in another key": when a hum doesn't fit the song it is recorded into, work out how far to move it.
// People rarely hit the song's exact key without hearing it first, and a cleanly sung note in the wrong key
// can't be told from a deliberate one, so this only ever feeds an offer. Nothing is moved without a tap.
//
// All 12 possible moves are scored against the song's own scale: how much of the hum lands in it, how much sits
// on its home chord, and whether the hum starts, rests and ends on its home note. (Finding the hum's key on its
// own first, with detectKey, was right far less often: a short hum usually fits two or three keys.)
import { SCALES, mod, parentScale } from '../theory.js';

const LEAVE = 0.85;  // a hum with this share of its length inside the song's scale is left alone
const FITS = 0.9;    // the move must bring at least this much of it inside
const CLEAR = 0.15;  // and beat the next best move by this much, or nothing is offered (tools/keytest.js)

const length = (n) => Math.max(0.05, n.d);

function scoreMove(notes, shift, key, scale) {
  const sc = parentScale(scale);
  const inside = new Set(SCALES[sc]);
  if (sc === 'minor' || sc === 'harmonicMinor') { inside.add(10); inside.add(11); } // singers use both 7ths
  const third = inside.has(4) ? 4 : 3;
  const above = (n) => mod(Math.round(n.m) + shift - key, 12); // semitones above the song's home note
  let total = 0, fit = 0, chord = 0;
  notes.forEach((n) => {
    const pc = above(n);
    total += length(n);
    if (inside.has(pc)) fit += length(n);
    if (pc === 0) chord += length(n);
    else if (pc === third || pc === 7) chord += 0.6 * length(n);
  });
  const longest = notes.reduce((a, b) => (b.d > a.d ? b : a));
  const home = (above(notes[notes.length - 1]) === 0 ? 0.12 : 0) + (above(notes[0]) === 0 ? 0.05 : 0) + (above(longest) === 0 ? 0.05 : 0);
  return { shift, fit: fit / total, score: (2 * fit + 0.5 * chord) / total + home };
}

// Share of the hum (by length) that sits in the scale.
export const scaleFit = (notes, key, scale) => scoreMove(notes, 0, key, scale).fit;

// Semitones to move the hum (-5..6, the shortest way) so it fits the song, or 0 when it already fits,
// is too short to tell, or no move is clearly the best.
export function keyOffer(notes, { key, scale }) {
  if (notes.length < 5 || new Set(notes.map((n) => mod(Math.round(n.m), 12))).size < 4) return 0;
  const moves = [];
  for (let s = -5; s <= 6; s++) moves.push(scoreMove(notes, s, key, scale));
  if (moves.find((m) => m.shift === 0).fit >= LEAVE) return 0;
  const [best, next] = moves.sort((a, b) => b.score - a.score);
  return best.fit >= FITS && best.score - next.score >= CLEAR ? best.shift : 0;
}
