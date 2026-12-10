/*
 * Where the mining island's cat is and how it holds itself at a time: pure numbers, no three.js. The cat walks a
 * route that comes with the terrain (manifest `terrain.walk`), rests at the far end, walks back, rests, and starts
 * over. MiningCat.tsx turns a pose into node rotations.
 */

/** Ground units per second. */
export const CAT_SPEED = 1.15;
/** Seconds at each end of the route. */
export const CAT_REST_S = 7;
/** Ground covered by one full step cycle (all four legs once): ties the legs to the ground speed. */
export const CAT_STRIDE = 0.6;
/** The legs reach full swing this long after a walk starts, and fade this long before it ends. */
const FADE_S = 0.5;
/** Sitting down and getting up each take this long, inside the rest. */
const SIT_S = 0.9;
/** A corner of the route is turned over this much ground on both sides of it. */
const TURN_SPAN = 0.6;
/** Largest leg swing from the hip, in radians. */
const SWING = 0.5;

export type RoutePoint = readonly [x: number, y: number, z: number];

export interface TrackPoint {
  x: number;
  y: number;
  z: number;
  /** Heading as a rotation about y: 0 looks along +z, a quarter turn looks along +x. */
  yaw: number;
}

export interface Track {
  length: number;
  at(distance: number): TrackPoint;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const TURN_SAMPLES = 6;

/** A route as a measured line. The heading at a point is the mean direction of the line a short way behind and ahead of it. */
export function track(points: readonly RoutePoint[]): Track {
  if (points.length < 2) throw new Error('a route needs two points');
  const run: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1]!, points[i]!];
    run.push(run[i - 1]! + Math.hypot(b[0] - a[0], b[2] - a[2]));
  }
  const length = run.at(-1)!;
  const place = (distance: number) => {
    const d = Math.min(length, Math.max(0, distance));
    let i = 1;
    while (i < points.length - 1 && run[i]! < d) i += 1;
    const [a, b] = [points[i - 1]!, points[i]!];
    const span = run[i]! - run[i - 1]!;
    const t = span > 0 ? (d - run[i - 1]!) / span : 0;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, heading: Math.atan2(b[0] - a[0], b[2] - a[2]) };
  };
  return {
    length,
    at(distance) {
      const p = place(distance);
      const d = Math.min(length, Math.max(0, distance));
      // The mean direction of the line from TURN_SPAN behind to TURN_SPAN ahead.
      let sin = 0;
      let cos = 0;
      for (let k = -TURN_SAMPLES; k <= TURN_SAMPLES; k += 1) {
        const h = place(Math.min(length, Math.max(0, d + (k / TURN_SAMPLES) * TURN_SPAN))).heading;
        sin += Math.sin(h);
        cos += Math.cos(h);
      }
      return { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(sin, cos) };
    },
  };
}

export interface CatPose extends TrackPoint {
  /** 0 standing, 1 walking at full swing. */
  moving: number;
  /** 0 on its feet, 1 sitting. */
  sit: number;
  /** The step cycle's angle, growing with the ground covered. */
  stride: number;
}

/** Seconds for one whole round: out, rest, back, rest. */
export function catPeriod(route: Track): number {
  return 2 * (route.length / CAT_SPEED + CAT_REST_S);
}

/** Where the cat is `seconds` after it set out. */
export function catPose(route: Track, seconds: number): CatPose {
  const walk = route.length / CAT_SPEED;
  const period = catPeriod(route);
  const t = ((seconds % period) + period) % period;
  const half = walk + CAT_REST_S;
  const back = t >= half;
  const u = back ? t - half : t;
  if (u < walk) {
    const covered = u * CAT_SPEED;
    const p = route.at(back ? route.length - covered : covered);
    const moving = Math.min(1, u / FADE_S, (walk - u) / FADE_S);
    return { ...p, yaw: back ? p.yaw + Math.PI : p.yaw, moving: Math.max(0, moving), sit: 0, stride: (covered * 2 * Math.PI) / CAT_STRIDE };
  }
  // Resting at an end: sit down, turn round while sitting, get up facing the way back.
  const r = u - walk;
  const end = route.at(back ? 0 : route.length);
  const from = back ? end.yaw + Math.PI : end.yaw;
  const sit = Math.min(smooth(r / SIT_S), smooth((CAT_REST_S - r) / SIT_S));
  const turned = smooth((r - SIT_S) / (CAT_REST_S - 2 * SIT_S));
  return { ...end, yaw: from + Math.PI * turned, moving: 0, sit, stride: (route.length * 2 * Math.PI) / CAT_STRIDE };
}

/** With reduced motion: sitting at the start of the route. */
export function restPose(route: Track): CatPose {
  return { ...route.at(0), moving: 0, sit: 1, stride: 0 };
}

export interface LegSwing {
  fl: number;
  fr: number;
  bl: number;
  br: number;
}

/** Each leg's swing from the hip (forward positive, radians) in a walk: diagonal legs move together. */
export function legSwing(stride: number, moving: number): LegSwing {
  if (moving === 0) return { fl: 0, fr: 0, bl: 0, br: 0 };
  const a = SWING * moving * Math.sin(stride);
  return { fl: a, br: a, fr: -a, bl: -a };
}
