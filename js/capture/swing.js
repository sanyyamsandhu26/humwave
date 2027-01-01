// Finds how much a beatbox take swings, so the song can keep the player's own feel.
// Swing uses the same scale as song.js: 0.5 is straight, 0.66 is close to a triplet feel. Every second
// 16th note comes (swing - 0.5) * 0.5 beats late.

const MAX_SWING = 0.68;
const MAX_LAG = 0.06;    // beats: a player who is a little early or late all the time
const MIN_HITS = 4;      // needed both on and between the 8th notes
const MAX_ERROR = 0.035; // beats: a looser take than this says nothing reliable about swing
const STRAIGHT = 0.525;  // less swing than this is not worth claiming

// Nearest 16th note on a grid with this lag and swing, and how far away the hit is from it.
function nearest(t, lag, late) {
  const cell = Math.floor((t - lag) / 0.5);
  let best = null;
  for (let pos = cell * 2 - 1; pos <= cell * 2 + 2; pos++) {
    const off = Math.abs(pos % 2) === 1;
    const err = Math.abs(t - lag - pos * 0.25 - (off ? late : 0));
    if (!best || err < best.err) best = { pos, off, err };
  }
  return best;
}

function middleMean(a) {
  if (!a.length) return null;
  const cut = Math.floor(a.length / 10);
  const mid = a.sort((x, y) => x - y).slice(cut, a.length - cut);
  return mid.reduce((s, x) => s + x, 0) / mid.length;
}

// notes: hits with t in beats, recorded to the click. Returns null when the take can't tell, otherwise
// { swing, notes }, where the notes are the same hits with the swing and the constant lag taken out.
export function readSwing(notes) {
  const times = [...new Set(notes.map((n) => n.t))];
  if (times.length < MIN_HITS * 2) return null;
  let best = null;
  const maxLate = (MAX_SWING - 0.5) * 0.5;
  for (let late = 0; late <= maxLate + 1e-9; late += 0.0025) {
    for (let lag = -MAX_LAG; lag <= MAX_LAG + 1e-9; lag += 0.005) {
      let cost = 0;
      for (const t of times) cost += nearest(t, lag, late).err;
      // The tiny extra term settles ties in favour of a straight beat on the click.
      cost = cost / times.length + late * 0.01 + Math.abs(lag) * 0.01;
      if (!best || cost < best.cost) best = { cost, late, lag };
    }
  }
  // The search settles which 16th each hit belongs to. The averages are steadier against loose timing, so
  // they give the final values (without the worst tenth at each end, which may be misheard hits).
  const first = times.map((t) => ({ ...nearest(t, best.lag, best.late), t }));
  const rests = (off) => middleMean(first.filter((f) => f.off === off).map((f) => f.t - f.pos * 0.25));
  const on = rests(false), between = rests(true);
  if (on != null && between != null) {
    best.late = Math.min(maxLate, Math.max(0, between - on));
    best.lag = on;
  }
  const fit = times.map((t) => nearest(t, best.lag, best.late));
  const off = fit.filter((f) => f.off).length;
  if (off < MIN_HITS || fit.length - off < MIN_HITS) return null;
  if (fit.reduce((a, f) => a + f.err, 0) / fit.length > MAX_ERROR) return null;
  // Loose timing alone can look like a little swing: only believe what clearly exceeds it.
  const spread = Math.sqrt(fit.reduce((a, f) => a + f.err * f.err, 0) / fit.length);
  const doubt = 2 * spread * Math.sqrt(1 / off + 1 / (fit.length - off));
  const raw = 0.5 + best.late * 2;
  const swing = raw < STRAIGHT || best.late < doubt ? 0.5 : Math.round(raw * 100) / 100;
  return {
    swing,
    notes: notes.map((n) => ({ ...n, t: Math.max(0, n.t - best.lag - (nearest(n.t, best.lag, best.late).off ? best.late : 0)) })),
  };
}

// The swing a new part should use to sit with the song: that of its drums, when they carry one.
export function songSwing(stems) {
  return stems.find((s) => s.role === 'drums' && s.swing != null)?.swing;
}
