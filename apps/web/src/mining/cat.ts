/*
 * Where the mining island's cat is and where each of its feet stands at a time: pure numbers, no three.js.
 *
 * The cat walks a closed loop made from the route that comes with the terrain (manifest `terrain.walk`): out on the
 * right of the route, round the far end, back on the other side, round the near end. It lies down for a while at
 * the end of each side. Its walk is a cat's: four beats (back left, front left, back right, front right), each foot
 * on the ground for most of its cycle and planted at a fixed place on the ground while it is down. Everything is a
 * function of the time, so a test or a screenshot can stand at any moment. MiningCat.tsx bends the skeleton to it.
 */

/** Ground units per second at a full walk. */
export const CAT_SPEED = 0.7;
/** Seconds lying at each stop. */
export const CAT_REST_S = 8;
/** Ground covered by one step cycle (all four feet once). The real stride is the nearest that fits the loop. */
export const CAT_STRIDE = 0.38;
/** The share of a cycle a foot is on the ground. Over 0.75, three feet are always down. */
export const CAT_DUTY = 0.8;
/** How far from the route's middle the cat keeps, to its right. Small: the cat is 1 wide and a bridge deck 1.5. */
export const CAT_LANE = 0.12;
/** Seconds to gather speed, and to slow to a stop. */
const ACCEL_S = 1.4;
/** Seconds to lie down, and to get up, inside a rest. */
const LIE_S = 1.3;
/** The heading at a point is the mean direction of the line this far behind and ahead of it. */
const TURN_SPAN = 0.45;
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

export const LEGS = ['bl', 'fl', 'br', 'fr'] as const;
export type Leg = (typeof LEGS)[number];
/** When in the cycle each foot comes down: the walk's four beats. */
const LEG_PHASE: Record<Leg, number> = { bl: 0, fl: 0.25, br: 0.5, fr: 0.75 };

/** The cat's build, in ground units: shoulders ahead of its centre, hips behind it, and half the width between a pair of feet. */
export interface CatFrame {
  front: number;
  back: number;
  halfFront: number;
  halfBack: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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

/** The step cycle along the loop: a whole number of cycles on each side, so the cat stands on four feet at both stops. */
export interface Gait {
  cycles: readonly [out: number, back: number];
  /** The cycle count at a distance (it keeps growing round after round). */
  phase(distance: number): number;
  distance(phase: number): number;
}

const gaits = new WeakMap<Loop, Gait>();

export function gaitOf(l: Loop): Gait {
  const known = gaits.get(l);
  if (known) return known;
  const [a, b] = [l.stop, l.length - l.stop];
  const [na, nb] = [Math.max(1, Math.round(a / CAT_STRIDE)), Math.max(1, Math.round(b / CAT_STRIDE))];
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
  gaits.set(l, g);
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

/** Where a foot stands in one of its cycles: under its hip as the hip will be half way through the foot's time down. */
function plant(l: Loop, f: CatFrame, leg: Leg, cycle: number) {
  const front = leg === 'fl' || leg === 'fr';
  const left = leg === 'fl' || leg === 'bl';
  const d = gaitOf(l).distance(cycle - LEG_PHASE[leg] + CAT_DUTY / 2);
  const p = l.at(d + (front ? f.front : -f.back));
  const reach = (left ? 1 : -1) * (front ? f.halfFront : f.halfBack);
  return { x: p.x + Math.cos(p.yaw) * reach, y: p.y, z: p.z - Math.sin(p.yaw) * reach };
}

export function footAt(l: Loop, f: CatFrame, leg: Leg, distance: number): Foot {
  const u = gaitOf(l).phase(distance) + LEG_PHASE[leg];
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
  /** Nose up, in radians, on a slope. */
  pitch: number;
  /** How much the loop turns between the hips and the shoulders: the spine bends by this. */
  bend: number;
}

export function catBody(l: Loop, f: CatFrame, distance: number): CatBody {
  const [s, h] = [l.at(distance + f.front), l.at(distance - f.back)];
  const k = f.back / (f.front + f.back);
  const [dx, dz] = [s.x - h.x, s.z - h.z];
  return {
    x: h.x + dx * k,
    y: h.y + (s.y - h.y) * k,
    z: h.z + dz * k,
    yaw: Math.atan2(dx, dz),
    pitch: Math.atan2(s.y - h.y, Math.hypot(dx, dz) || 1),
    bend: wrap(s.yaw - h.yaw),
  };
}

export interface CatClock {
  /** Ground covered since the start; it keeps growing round after round. */
  distance: number;
  speed: number;
  /** 0 on its feet, 1 lying down. */
  rest: number;
}

/** A walk of `way` ground units from standing to standing: seconds it takes, and the ground covered and speed at a time in it. */
function walk(way: number) {
  const ramp = Math.min(ACCEL_S, way / CAT_SPEED);
  const time = way / CAT_SPEED + ramp;
  return {
    time,
    at(u: number): { covered: number; speed: number } {
      if (u < ramp) return { covered: (CAT_SPEED * u * u) / (2 * ramp), speed: (CAT_SPEED * u) / ramp };
      if (u <= time - ramp) return { covered: CAT_SPEED * (u - ramp / 2), speed: CAT_SPEED };
      const left = time - u;
      return { covered: way - (CAT_SPEED * left * left) / (2 * ramp), speed: (CAT_SPEED * left) / ramp };
    },
  };
}

/** Seconds for one whole round of the loop, both rests included. */
export function catPeriod(l: Loop): number {
  return walk(l.stop).time + walk(l.length - l.stop).time + 2 * CAT_REST_S;
}

export function catClock(l: Loop, seconds: number): CatClock {
  const [out, back] = [walk(l.stop), walk(l.length - l.stop)];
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
  /** 0 on its feet, 1 lying down. */
  rest: number;
}

function poseAt(l: Loop, f: CatFrame, c: CatClock): CatPose {
  const feet = Object.fromEntries(LEGS.map((leg) => [leg, footAt(l, f, leg, c.distance)])) as Record<Leg, Foot>;
  return { body: catBody(l, f, c.distance), feet, phase: gaitOf(l).phase(c.distance), moving: c.speed / CAT_SPEED, rest: c.rest };
}

/** The cat `seconds` after it set out from the near stop. */
export function catPose(l: Loop, f: CatFrame, seconds: number): CatPose {
  return poseAt(l, f, catClock(l, seconds));
}

/** With reduced motion: lying at the near stop. */
export function restPose(l: Loop, f: CatFrame): CatPose {
  return poseAt(l, f, { distance: 0, speed: 0, rest: 1 });
}
