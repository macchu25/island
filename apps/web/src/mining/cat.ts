/*
 * Where one of the mining island's cats is and where each of its feet stands at a time: pure numbers, no three.js.
 *
 * A cat walks upright on a closed loop made from a stretch of the route that comes with the terrain (manifest
 * `terrain.walk`): out on the right of the route, round the far end, back on the other side, round the near end.
 * It is busy for a while at the end of each side. Its walk has two beats (left, right), each foot on the ground
 * for more than half its cycle and planted at a fixed place on the ground while it is down. Everything is a
 * function of the time, so a test or a screenshot can stand at any moment. MiningCats.tsx bends the skeleton to it.
 */

/** Ground units per second at a full walk, for a cat on the legs the walk was tuned on (`pace` 1). */
export const CAT_SPEED = 0.55;
/** Seconds busy at each stop. */
export const CAT_REST_S = 7;
/** Ground covered by one step cycle (both feet once) at `pace` 1. The real stride is the nearest that fits the loop. */
export const CAT_STRIDE = 0.36;
/** The share of a cycle a foot is on the ground. Over 0.5, the cat never has both feet in the air. */
export const CAT_DUTY = 0.6;
/**
 * How far from the route's middle a cat keeps, to its right. Small: with what it carries a cat is up to 1.26 wide
 * and a bridge deck 1.5, so it turns round almost on the spot at each end.
 */
export const CAT_LANE = 0.04;
/** Seconds to gather speed, and to slow to a stop. */
const ACCEL_S = 1.0;
/** Seconds to settle into its work, and to straighten up again, inside a rest. */
const LIE_S = 0.9;
/** The heading at a point is the mean direction of the line this far behind and ahead of it. */
const TURN_SPAN = 0.3;
const TURN_SAMPLES = 6;
/** Straight pieces in each half circle at the loop's ends. */
const CAP_STEPS = 12;

export type RoutePoint = readonly [x: number, y: number, z: number];

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  /** Heading as a rotation about y: 0 looks along +z, a quarter turn looks along +x. */
  yaw: number;
}

/** The closed line the cat walks. Distance 0 is the near stop; `stop` is the far one. */
export interface Loop {
  length: number;
  stop: number;
  at(distance: number): TrackPoint;
}

export const LEGS = ['l', 'r'] as const;
export type Leg = (typeof LEGS)[number];
/** When in the cycle each foot comes down: the walk's two beats. */
const LEG_PHASE: Record<Leg, number> = { l: 0, r: 0.5 };

/**
 * The cat's build. `half`: half the width between its feet, in ground units. `pace`: its legs as a share of the
 * legs the walk was tuned on (1). A cat on shorter legs takes steps as much shorter, at the same rhythm, so it
 * covers as much less ground: its feet always reach where they are meant to stand, and its legs never have to
 * fold and open faster than the tuned walk's do.
 */
export interface CatFrame {
  half: number;
  pace: number;
}

export const strideOf = (f: CatFrame): number => CAT_STRIDE * f.pace;
export const speedOf = (f: CatFrame): number => CAT_SPEED * f.pace;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/**
 * The part of a route between two shares (0 to 1) of its length along the ground: each cat keeps to its own
 * stretch, so two cats never meet.
 */
export function stretch(points: readonly RoutePoint[], from: number, to: number): RoutePoint[] {
  if (!(from >= 0 && to <= 1 && to > from)) throw new Error('a stretch runs from a share to a greater share, both within 0 and 1');
  const run: number[] = [0];
  for (let i = 1; i < points.length; i += 1) run.push(run[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![2] - points[i - 1]![2]));
  const total = run[run.length - 1]!;
  const [a, b] = [from * total, to * total];
  const cut = (d: number): RoutePoint => {
    let i = 1;
    while (i < points.length - 1 && run[i]! < d) i += 1;
    const [p, q] = [points[i - 1]!, points[i]!];
    const span = run[i]! - run[i - 1]!;
    const t = span > 0 ? (d - run[i - 1]!) / span : 0;
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  };
  const eps = 1e-9 * Math.max(1, total);
  const inside = points.filter((_, i) => run[i]! > a + eps && run[i]! < b - eps);
  return [from === 0 ? points[0]! : cut(a), ...inside, to === 1 ? points[points.length - 1]! : cut(b)];
}

export function loop(points: readonly RoutePoint[], lane: number = CAT_LANE): Loop {
  if (points.length < 2) throw new Error('a route needs two points');
  const n = points.length;
  // The direction of the route at each point, and the side to its right (looking along +z, the right is -x).
  const dir = points.map((_, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(n - 1, i + 1)]!];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    return { fx: (b[0] - a[0]) / len, fz: (b[2] - a[2]) / len };
  });
  const side = (i: number, k: number): [number, number, number] => {
    const [p, d] = [points[i]!, dir[i]!];
    return [p[0] - d.fz * lane * k, p[1], p[2] + d.fx * lane * k];
  };
  const cap = (i: number, k: number): [number, number, number][] => {
    // Half a circle about an end of the route: from the side k = -1 (left) or 1 (right), round beyond the end.
    const [p, d] = [points[i]!, dir[i]!];
    const out: [number, number, number][] = [];
    for (let s = 1; s < CAP_STEPS; s += 1) {
      const a = (s / CAP_STEPS) * Math.PI;
      const [c, w] = [Math.cos(a) * lane * k, Math.sin(a) * lane * k];
      out.push([p[0] - d.fz * c + d.fx * w, p[1], p[2] + d.fx * c + d.fz * w]);
    }
    return out;
  };
  const line: [number, number, number][] = [side(0, -1), ...cap(0, -1)];
  for (let i = 0; i < n; i += 1) line.push(side(i, 1));
  const stopIndex = line.length - 1;
  line.push(...cap(n - 1, 1));
  for (let i = n - 1; i >= 1; i -= 1) line.push(side(i, -1));

  const count = line.length;
  const run: number[] = [0];
  for (let i = 1; i <= count; i += 1) {
    const [a, b] = [line[i - 1]!, line[i % count]!];
    run.push(run[i - 1]! + Math.hypot(b[0] - a[0], b[2] - a[2]));
  }
  const length = run[count]!;
  const place = (distance: number) => {
    const d = ((distance % length) + length) % length;
    let [lo, hi] = [0, count - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (run[mid]! <= d) lo = mid;
      else hi = mid - 1;
    }
    const [a, b] = [line[lo]!, line[(lo + 1) % count]!];
    const span = run[lo + 1]! - run[lo]!;
    const t = span > 0 ? (d - run[lo]!) / span : 0;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, heading: Math.atan2(b[0] - a[0], b[2] - a[2]) };
  };
  return {
    length,
    stop: run[stopIndex]!,
    at(distance) {
      const p = place(distance);
      let [sin, cos] = [0, 0];
      for (let k = -TURN_SAMPLES; k <= TURN_SAMPLES; k += 1) {
        const h = place(distance + (k / TURN_SAMPLES) * TURN_SPAN).heading;
        sin += Math.sin(h);
        cos += Math.cos(h);
      }
      return { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(sin, cos) };
    },
  };
}

/** The step cycle along the loop: a whole number of cycles on each side, so the cat stands on both feet at both stops. */
export interface Gait {
  cycles: readonly [out: number, back: number];
  /** The cycle count at a distance (it keeps growing round after round). */
  phase(distance: number): number;
  distance(phase: number): number;
}

const gaits = new WeakMap<Loop, Map<number, Gait>>();

export function gaitOf(l: Loop, f: CatFrame): Gait {
  const stride = strideOf(f);
  const known = gaits.get(l)?.get(stride);
  if (known) return known;
  const [a, b] = [l.stop, l.length - l.stop];
  const [na, nb] = [Math.max(1, Math.round(a / stride)), Math.max(1, Math.round(b / stride))];
  const g: Gait = {
    cycles: [na, nb],
    phase(distance) {
      const lap = Math.floor(distance / l.length);
      const r = distance - lap * l.length;
      return lap * (na + nb) + (r < a ? (r / a) * na : na + ((r - a) / b) * nb);
    },
    distance(phase) {
      const lap = Math.floor(phase / (na + nb));
      const q = phase - lap * (na + nb);
      return lap * l.length + (q < na ? (q / na) * a : a + ((q - na) / nb) * b);
    },
  };
  if (!gaits.has(l)) gaits.set(l, new Map());
  gaits.get(l)!.set(stride, g);
  return g;
}

export interface Foot {
  x: number;
  y: number;
  z: number;
  /** 0 on the ground, 1 at the top of a step. */
  lift: number;
  /** 0 while the foot is down; in the air, how far through the step it is. */
  swing: number;
  /** Which of the foot's cycles this is: the place it stands on changes only with it. */
  cycle: number;
}

/** Where a foot stands in one of its cycles: beside the body as the body will be half way through the foot's time down. */
function plant(l: Loop, f: CatFrame, leg: Leg, cycle: number) {
  const p = l.at(gaitOf(l, f).distance(cycle - LEG_PHASE[leg] + CAT_DUTY / 2));
  const reach = leg === 'l' ? f.half : -f.half;
  return { x: p.x + Math.cos(p.yaw) * reach, y: p.y, z: p.z - Math.sin(p.yaw) * reach };
}

export function footAt(l: Loop, f: CatFrame, leg: Leg, distance: number): Foot {
  const u = gaitOf(l, f).phase(distance) + LEG_PHASE[leg];
  const cycle = Math.floor(u + 1e-7);
  const part = Math.max(0, u - cycle);
  const here = plant(l, f, leg, cycle);
  if (part < CAT_DUTY) return { ...here, lift: 0, swing: 0, cycle };
  const swing = (part - CAT_DUTY) / (1 - CAT_DUTY);
  const next = plant(l, f, leg, cycle + 1);
  const t = smooth(swing);
  return { x: here.x + (next.x - here.x) * t, y: here.y + (next.y - here.y) * t, z: here.z + (next.z - here.z) * t, lift: Math.sin(Math.PI * swing), swing, cycle };
}

export interface CatBody extends TrackPoint {
  /** The slope of the ground it walks on, in radians: up is positive. */
  slope: number;
}

/** How far behind and ahead of the cat the ground's slope is read. */
const SLOPE_SPAN = 0.25;

export function catBody(l: Loop, distance: number): CatBody {
  const [here, a, b] = [l.at(distance), l.at(distance - SLOPE_SPAN), l.at(distance + SLOPE_SPAN)];
  return { ...here, slope: Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z) || 1) };
}

export interface CatClock {
  /** Ground covered since the start; it keeps growing round after round. */
  distance: number;
  speed: number;
  /** 0 walking or standing, 1 busy with its work at a stop. */
  rest: number;
}

/** A walk of `way` ground units from standing to standing at a full speed of `top`: seconds it takes, and the ground covered and speed at a time in it. */
function walk(way: number, top: number) {
  const ramp = Math.min(ACCEL_S, way / top);
  const time = way / top + ramp;
  return {
    time,
    at(u: number): { covered: number; speed: number } {
      if (u < ramp) return { covered: (top * u * u) / (2 * ramp), speed: (top * u) / ramp };
      if (u <= time - ramp) return { covered: top * (u - ramp / 2), speed: top };
      const left = time - u;
      return { covered: way - (top * left * left) / (2 * ramp), speed: (top * left) / ramp };
    },
  };
}

/** Seconds for one whole round of the loop, both rests included. */
export function catPeriod(l: Loop, f: CatFrame): number {
  const top = speedOf(f);
  return walk(l.stop, top).time + walk(l.length - l.stop, top).time + 2 * CAT_REST_S;
}

export function catClock(l: Loop, f: CatFrame, seconds: number): CatClock {
  const top = speedOf(f);
  const [out, back] = [walk(l.stop, top), walk(l.length - l.stop, top)];
  const period = out.time + back.time + 2 * CAT_REST_S;
  const lap = Math.floor(seconds / period);
  const base = lap * l.length;
  let u = seconds - lap * period;
  const lying = (r: number) => Math.min(smooth(r / LIE_S), smooth((CAT_REST_S - r) / LIE_S));
  if (u < out.time) {
    const w = out.at(u);
    return { distance: base + w.covered, speed: w.speed, rest: 0 };
  }
  u -= out.time;
  if (u < CAT_REST_S) return { distance: base + l.stop, speed: 0, rest: lying(u) };
  u -= CAT_REST_S;
  if (u < back.time) {
    const w = back.at(u);
    return { distance: base + l.stop + w.covered, speed: w.speed, rest: 0 };
  }
  return { distance: base + l.length, speed: 0, rest: lying(u - back.time) };
}

export interface CatPose {
  body: CatBody;
  feet: Record<Leg, Foot>;
  /** The step cycle count: the body's sway and bounce follow it. */
  phase: number;
  /** 0 standing, 1 at a full walk. */
  moving: number;
  /** 0 walking or standing, 1 busy with its work at a stop. */
  rest: number;
  /** 1: standing at ease for its picture (a card). Never on the route. */
  ease?: number;
}

function poseAt(l: Loop, f: CatFrame, c: CatClock): CatPose {
  const feet = Object.fromEntries(LEGS.map((leg) => [leg, footAt(l, f, leg, c.distance)])) as Record<Leg, Foot>;
  return { body: catBody(l, c.distance), feet, phase: gaitOf(l, f).phase(c.distance), moving: c.speed / speedOf(f), rest: c.rest };
}

/** The cat `seconds` after it set out from the near stop. */
export function catPose(l: Loop, f: CatFrame, seconds: number): CatPose {
  return poseAt(l, f, catClock(l, f, seconds));
}

/**
 * The cat standing for its picture, as a card shows it: at the origin, facing ahead (+z), its feet side by side
 * under it, at ease. No route: `f.half` is in the units the cat is drawn in.
 */
export function standPose(f: CatFrame, yaw = 0): CatPose {
  // `yaw` turns the whole cat about the vertical where it stands: its feet turn with it, so they stay side by side.
  const foot = (side: number): Foot => ({ x: Math.cos(yaw) * side, y: 0, z: 0 - Math.sin(yaw) * side, lift: 0, swing: 0, cycle: 0 });
  return { body: { x: 0, y: 0, z: 0, yaw, slope: 0 }, feet: { l: foot(f.half), r: foot(-f.half) }, phase: 0, moving: 0, rest: 0, ease: 1 };
}
