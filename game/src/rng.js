// rng.js — a tiny deterministic random source for Lantern Labyrinth.
//
// Every maze, gem scatter and sentinel patrol draws from one seeded stream,
// so a given seed always builds the same five floors. That determinism is
// what makes the ?shot= screenshot states reproducible, and it also lets a
// player replay a floor they liked by sharing the seed in the URL.

/** Hash a string or number seed down to a 32-bit unsigned integer. */
export function hashSeed(seed) {
  const text = String(seed ?? 'lantern');
  let h = 2166136261 >>> 0; // FNV-1a offset basis
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // One avalanche round so nearby seeds ("1", "2") diverge immediately.
  h ^= h >>> 16;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * mulberry32: a compact 32-bit generator with a full 2^32 period.
 * Returns a function producing floats in [0, 1), plus helpers hung off it.
 */
export function makeRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.float = (lo, hi) => lo + next() * (hi - lo);
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)); // inclusive
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.chance = (p) => next() < p;
  /** Pick an item with probability proportional to its weight. */
  next.weighted = (list, weightOf) => {
    let total = 0;
    for (const item of list) total += Math.max(0, weightOf(item));
    let roll = next() * total;
    for (const item of list) {
      roll -= Math.max(0, weightOf(item));
      if (roll <= 0) return item;
    }
    return list[list.length - 1];
  };
  next.shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return next;
}

/** Derive an independent stream for one floor of a run. */
export function floorRng(runSeed, floorIndex) {
  return makeRng(`${runSeed}#floor-${floorIndex + 1}`);
}
