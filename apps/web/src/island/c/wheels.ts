import type { Matrix4 } from 'three';

/** The wheel model (art/blender/home/water_wheel.py): radius 1 at the paddles' outer edge, axle along its z axis. */
export const WHEEL_FILE = 'wheel.glb';
/** At most this many wheels are drawn (the manifest's first ones). */
export const MAX_WHEELS = 16;
/** Accepted radius and turning speed (radians a second). */
export const WHEEL_R = { min: 0.3, max: 4 } as const;
export const WHEEL_SPEED = { max: 6 } as const;
/** Without a `water` height, the water surface at a wheel is this share of r under the axle (paddles dip 0.2 r). */
export const WATER_BELOW = 0.8;
/** Splash puffs per wheel, at quality level 1 and up. */
export const SPLASH_PUFFS = 6;

/**
 * One wheel of the manifest (`terrain.wheels`), in world units. x, y, z: the axle's centre. yaw: the water's flow at
 * the wheel, flow = (cos yaw, -sin yaw) in (x, z). r: radius at the paddles' outer edge. speed: radians a second,
 * always positive; the lowest paddles move with the flow. water: the water surface's height at the wheel
 * (optional in the manifest; default y - WATER_BELOW x r).
 */
export interface Wheel {
  x: number;
  y: number;
  z: number;
  yaw: number;
  r: number;
  speed: number;
  water: number;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One wheel entry; null when a field is missing or out of range (r, speed) or the water is not between axle and rim. */
export function parseWheel(v: unknown): Wheel | null {
  if (!isObj(v)) return null;
  const { x, y, z, yaw, r, speed } = v;
  if (![x, y, z, yaw, r, speed].every(isNum)) return null;
  const [rr, sp] = [r as number, speed as number];
  if (rr < WHEEL_R.min || rr > WHEEL_R.max || sp <= 0 || sp > WHEEL_SPEED.max) return null;
  const yy = y as number;
  const water = isNum(v.water) && v.water < yy && v.water > yy - rr ? v.water : yy - WATER_BELOW * rr;
  return { x: x as number, y: yy, z: z as number, yaw: yaw as number, r: rr, speed: sp, water };
}

/** The `wheels` list of the terrain entry: broken entries are dropped; not a list is no wheels. */
export function parseWheels(v: unknown): Wheel[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((w) => parseWheel(w) ?? []).slice(0, MAX_WHEELS);
}

/** Each wheel's own start angle (deterministic, so two wheels never turn in step). */
export function wheelPhase(i: number): number {
  const s = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return (s - Math.floor(s)) * 2 * Math.PI;
}

/** The wheel's angle at `seconds` of turning. */
export const wheelAngle = (w: Wheel, i: number, seconds: number): number => wheelPhase(i) + w.speed * seconds;

/**
 * The instance matrix of wheel `w` at `angle`: translate to the axle, turn by yaw about y (the model's x axis onto
 * the flow, its z axis, the axle, across it), turn by `angle` about the axle, scale by r. Written straight into
 * `out` (row-major `set`): no allocation. A positive turn about +z moves the model's lowest point (0, -1, 0) towards
 * +x, so the lowest paddles move with the flow.
 */
export function wheelMatrix(out: Matrix4, w: Wheel, angle: number): Matrix4 {
  const cy = Math.cos(w.yaw), sy = Math.sin(w.yaw);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const r = w.r;
  // R = Ry(yaw) . Rz(angle)
  return out.set(
    cy * ca * r, -cy * sa * r, sy * r, w.x,
    sa * r, ca * r, 0, w.y,
    -sy * ca * r, sy * sa * r, cy * r, w.z,
    0, 0, 0, 1,
  );
}

/** Seconds of turning after a frame of `dt`: unchanged while paused behind a room or with reduced motion. */
export const wheelSeconds = (seconds: number, dt: number, still: boolean): number => (still ? seconds : seconds + dt);

/**
 * Where the paddles leave the water: on the downstream side (the lowest paddles move with the flow, so they rise
 * there), where the paddle circle meets the water surface. Returns the point and the flow and axle directions in
 * (x, z).
 */
export function splashPoint(w: Wheel): { x: number; y: number; z: number; fx: number; fz: number; ax: number; az: number } {
  const fx = Math.cos(w.yaw), fz = -Math.sin(w.yaw);
  const depth = Math.min(Math.max(w.y - w.water, 0), w.r);
  const out = Math.sqrt(Math.max(w.r * w.r - depth * depth, 0));
  return { x: w.x + fx * out, y: w.water, z: w.z + fz * out, fx, fz, ax: Math.sin(w.yaw), az: Math.cos(w.yaw) };
}
