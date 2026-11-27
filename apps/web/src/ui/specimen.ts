/**
 * Numbers of a specimen tank's motion, drawn from a seed (the item id), so the same item always gets the same bubbles
 * and the same float phase: screenshots stay stable and no Math.random runs at render.
 */

/** FNV-1a hash of a string, as an unsigned 32-bit number. */
export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32: a small seeded generator of numbers in [0, 1). */
export function seeded(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Bubble {
  /** Left edge, % of the liquid's width. */
  x: number;
  /** Diameter, px. */
  size: number;
  /** Seconds for one rise from the base to the surface. */
  duration: number;
  /** Seconds, negative: the bubble starts part-way up, so a tank is already bubbling when it appears. */
  delay: number;
  /** Sideways drift over one rise, px (either way). */
  drift: number;
  /** Height where the bubble stands still under reduced motion, % of the liquid's height. */
  still: number;
}

export interface Float {
  /** Seconds for one float cycle (up, down). */
  duration: number;
  /** Seconds, negative: the phase, so neighbours do not float in step. */
  delay: number;
  /** Largest tilt, degrees (either way). */
  tilt: number;
}

export const BUBBLE_LIMITS = {
  count: [6, 8],
  size: { md: [2, 7], sm: [2, 4] },
  duration: [2.5, 6],
  drift: 6,
} as const;

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const between = (r: () => number, lo: number, hi: number) => lo + r() * (hi - lo);

/** 6 to 8 bubbles for an item: sizes 2 to 7 px (2 to 4 px in a small tank), 2.5 to 6 s per rise. */
export function bubblesFor(seed: string, size: 'md' | 'sm' = 'md'): Bubble[] {
  const r = seeded(`${seed}:bubbles`);
  const [lo, hi] = BUBBLE_LIMITS.count;
  const count = lo + Math.floor(r() * (hi - lo + 1));
  const [smin, smax] = BUBBLE_LIMITS.size[size];
  return Array.from({ length: count }, (_, i) => {
    const duration = round(between(r, BUBBLE_LIMITS.duration[0], BUBBLE_LIMITS.duration[1]));
    return {
      // Spread across the width in lanes, jittered inside each lane, so bubbles do not bunch up.
      x: round(12 + ((i + r()) / count) * 72),
      size: Math.round(between(r, smin, smax)),
      duration,
      delay: -round(r() * duration),
      drift: round(between(r, -BUBBLE_LIMITS.drift, BUBBLE_LIMITS.drift)),
      still: Math.round(between(r, 8, 82)),
    };
  });
}

/** The creature's float: 3 to 5 s per cycle, a phase, and a tilt of 1 to 2.5 degrees. */
export function floatFor(seed: string): Float {
  const r = seeded(`${seed}:float`);
  const duration = round(between(r, 3, 5));
  return { duration, delay: -round(r() * duration), tilt: round(between(r, 1, 2.5) * (r() < 0.5 ? -1 : 1)) };
}
