import { PerspectiveCamera, Vector3 } from 'three';
import { layoutGround } from './ground';
import { LAYOUT, type IslandLayout } from './layout';

/**
 * Map-style camera limits. Polar angle is measured from straight down (0) towards the horizon (pi/2).
 * targetFraction: the pan target stays inside the island ellipse scaled by this factor, so the player cannot get lost.
 * maxDistance: the cap of the zoom-out limit. The 64 x 52 home island fits whole at 100.1 on 16:9, 81.6 on 21:9,
 * 109.4 on 16:10, 127.9 on 4:3 and 135.4 on 5:4 (fov 45, START_POLAR). 140 (raised from 120 for 4:3 and 5:4 only)
 * keeps the whole island reachable on every desktop shape.
 */
export const CAMERA_LIMITS = { minPolar: 0.35, maxPolar: 1.1, minDistance: 7, maxDistance: 140, targetFraction: 0.85 } as const;
/** Tilt of the start view (about 46 degrees from vertical). */
export const START_POLAR = 0.8;
/** Share of the screen (NDC half-extent) the island may fill in the start view; leaves room for the HUD. */
const FIT_MARGIN = 0.92;


/** An island's outline (centre and radii of its ellipse). */
export interface IslandEllipse {
  cx: number;
  cz: number;
  rx: number;
  rz: number;
}

/** What the camera needs to know about an island: its outline (pan limit) and the points the start view must show. */
export interface CameraFrame {
  island: IslandEllipse;
  /** Everything of the island. The start view shows it all unless `start` is given. */
  points: Vector3[];
  /**
   * A larger island: the points of the start view only (the part near the player's arrival). The search for the
   * start target then runs around their centre, and the zoom-out limit still shows all of `points`.
   */
  start?: Vector3[];
  /**
   * Near the zoom-out limit the target is drawn to the island's centre (panFraction). Only for an island where no focus
   * has to pan the camera at that distance: opening a mine does (it keeps the player's zoom), so the mining island has
   * the full pan area at every distance.
   */
  centreAtLimit?: boolean;
  /**
   * An island with heights: the ground the camera's target rests on at (x, z) (island C: a smoothed copy of the
   * terrain's height grid, so the view glides over a wall). The start view and the zoom-out fit aim at it too.
   * Absent: the ground is at 0.
   */
  groundY?: (x: number, z: number) => number;
  /** The exact land height at (x, z): the camera stays CAMERA_CLEARANCE above it. Absent: groundY. */
  landY?: (x: number, z: number) => number;
}

/** The camera never comes closer than this to the land straight below it (when turned low or zoomed in by a hill). */
export const CAMERA_CLEARANCE = 1;

/** Lowest height the camera may have over (x, z) on `frame`. */
export function cameraFloor(frame: CameraFrame, x: number, z: number): number {
  return ((frame.landY ?? frame.groundY)?.(x, z) ?? 0) + CAMERA_CLEARANCE;
}

/** From this share of the zoom-out limit on, the pan area shrinks; at the limit, this share of the island's radii is left. */
const PAN_FULL_UNTIL = 0.65;
const PAN_AT_LIMIT = 0.1;

/**
 * The pan area at camera distance `d`, as a share of the island's radii, when the zoom-out limit is `max`. Zooming out
 * keeps the target, and a home island starts beside its town, not at its centre: without this the whole view would cut
 * the mountain tops off. Near the limit the target is drawn to the centre, the point the limit is fitted for; the rest
 * that is left lets the player pull land out from under a HUD panel, and stays inside the spare room of FIT_MARGIN.
 */
export function panFraction(d: number, max: number): number {
  const left = Math.min(1, Math.max(0, (max - d) / (max * (1 - PAN_FULL_UNTIL))));
  return PAN_AT_LIMIT + (CAMERA_LIMITS.targetFraction - PAN_AT_LIMIT) * left;
}

/** Nearest point inside `island`'s ellipse scaled by `fraction` (radial projection, exact enough for a pan limit). Writes into `out`. */
export function clampTargetInto(x: number, z: number, out: { x: number; z: number }, island: IslandEllipse = LAYOUT.island, fraction: number = CAMERA_LIMITS.targetFraction): { x: number; z: number } {
  const { cx, cz, rx, rz } = island;
  const ax = rx * fraction;
  const az = rz * fraction;
  const k = Math.hypot((x - cx) / ax, (z - cz) / az);
  out.x = k <= 1 ? x : cx + (x - cx) / k;
  out.z = k <= 1 ? z : cz + (z - cz) / k;
  return out;
}

/** Allocating form of clampTargetInto, for tests and one-off calls. */
export const clampTarget = (x: number, z: number, island: IslandEllipse = LAYOUT.island) => clampTargetInto(x, z, { x: 0, z: 0 }, island);

/** Heights above its ground that a plot's ring of frame points reaches: monsters and signs on a habitat, roofs on a building. */
const HABITAT_TOP = 1.8;
const BUILDING_TOP = 3.5;

/** A ring of 16 points around (x, z) at the ground height y and at y + h, appended to `pts`. */
function ring(pts: Vector3[], x: number, y: number, z: number, r: number, h: number) {
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    pts.push(new Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r), new Vector3(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r));
  }
}

type FrameLayout = Pick<IslandLayout, 'island' | 'buildings' | 'habitats' | 'start' | 'peaks'>;

/** Summits higher than this are part of the whole view: the zoom-out limit shows their tops. */
export const SUMMIT_MIN = 16;

/** The summits of the layout's peaks higher than SUMMIT_MIN, at their tops (x, h, z). */
export function summitPoints(layout: Pick<IslandLayout, 'peaks'> = LAYOUT): Vector3[] {
  return layout.peaks.filter((k) => k.h > SUMMIT_MIN).map((k) => new Vector3(k.x, k.h, k.z));
}

/** Frame points of the plots `ids` accepts (default: all 13), each at its ground height, with room for monsters, signs and roofs. */
export function contentPoints(ids: (id: string) => boolean = () => true, layout: FrameLayout = LAYOUT): Vector3[] {
  const pts: Vector3[] = [];
  for (const [id, p] of Object.entries(layout.habitats)) if (ids(id)) ring(pts, p.x, p.y, p.z, p.r, HABITAT_TOP);
  for (const [id, p] of Object.entries(layout.buildings)) if (ids(id)) ring(pts, p.x, p.y, p.z, p.r, BUILDING_TOP);
  return pts;
}

/**
 * A home-shaped island's frame from its layout: `points` is every plot and the high summits (summitPoints: the
 * zoom-out limit shows them all, the mountain tops included; on 4:3 and 5:4 the cap may cut their tips); `start` is
 * the plots of `start` (the town and the nearest habitats); `groundY` is the ground the layout promises (layoutGround:
 * the plots' heights, blended between them). Island C replaces groundY with its terrain's smoothed height grid.
 */
export function layoutFrame(layout: FrameLayout): CameraFrame {
  return {
    island: layout.island,
    points: [...contentPoints(() => true, layout), ...summitPoints(layout)],
    start: contentPoints((id) => layout.start.includes(id), layout),
    centreAtLimit: true,
    groundY: layoutGround(layout),
  };
}

/** The home island's frame (layoutFrame of LAYOUT): the default of every function below. */
export const HOME_FRAME: CameraFrame = layoutFrame(LAYOUT);

/** A screen rectangle in normalised device coordinates (-1..1, y up) that content must stay out of (a HUD panel). */
export interface NdcRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const tmp = new Vector3();
const look = new Vector3();
function cameraAt(aspect: number, fov: number, polar: number, d: number, tx: number, ty: number, tz: number): PerspectiveCamera {
  const cam = new PerspectiveCamera(fov, aspect, 0.1, 500);
  cam.position.set(tx, ty + Math.cos(polar) * d, tz + Math.sin(polar) * d);
  cam.lookAt(look.set(tx, ty, tz));
  cam.updateMatrixWorld();
  return cam;
}

function fits(points: Vector3[], cam: PerspectiveCamera, avoid: readonly NdcRect[]): boolean {
  for (const p of points) {
    const n = tmp.copy(p).project(cam);
    if (n.z >= 1 || Math.abs(n.x) > FIT_MARGIN || Math.abs(n.y) > FIT_MARGIN) return false;
    for (const r of avoid) if (n.x > r.x0 && n.x < r.x1 && n.y > r.y0 && n.y < r.y1) return false;
  }
  return true;
}

/** Smallest distance at which `points` fit on screen around target (tx, ty, tz), by binary search. Infinity if none. */
function fitAt(points: Vector3[], aspect: number, fov: number, polar: number, tx: number, ty: number, tz: number, avoid: readonly NdcRect[]): number {
  let lo = 3;
  let hi = 2 * CAMERA_LIMITS.maxDistance;
  if (!fits(points, cameraAt(aspect, fov, polar, hi, tx, ty, tz), avoid)) return Infinity;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fits(points, cameraAt(aspect, fov, polar, mid, tx, ty, tz), avoid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Smallest camera distance at which every plot of `frame` fits on screen with the target on the ground at the island centre. */
export function fitDistance(aspect: number, fov: number, polar: number, frame: CameraFrame = HOME_FRAME): number {
  const { cx: x, cz: z } = frame.island;
  return fitAt(frame.points, aspect, fov, polar, x, frame.groundY?.(x, z) ?? 0, z, []);
}

export interface View {
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * Start view: the closest camera that shows every start point of the frame (home: the plots of LAYOUT.start), keeping them
 * out of the HUD rectangles. The target may slide off the island centre (2-unit grid inside the clamp area) when that
 * lets the camera come closer. The target rests on the frame's ground (groundY), so raised plots stay framed.
 */
export function startView(aspect: number, fov: number, avoid: readonly NdcRect[] = [], frame: CameraFrame = HOME_FRAME): View {
  const points = frame.start ?? frame.points;
  let { cx, cz } = frame.island;
  if (frame.start && frame.start.length > 0) {
    cx = frame.start.reduce((s, p) => s + p.x, 0) / frame.start.length;
    cz = frame.start.reduce((s, p) => s + p.z, 0) / frame.start.length;
  }
  const ground = (x: number, z: number) => frame.groundY?.(x, z) ?? 0;
  let best = { d: Infinity, tx: cx, tz: cz, ox: 0, oz: 0 };
  const consider = (ox: number, oz: number) => {
    const t = clampTarget(cx + ox, cz + oz, frame.island);
    const d = fitAt(points, aspect, fov, START_POLAR, t.x, ground(t.x, t.z), t.z, avoid);
    // Prefer the centred target on ties so the view stays symmetric when nothing is in the way.
    if (d < best.d - 0.25 || (Math.abs(d - best.d) <= 0.25 && Math.hypot(ox, oz) < Math.hypot(best.tx - cx, best.tz - cz))) best = { d, tx: t.x, tz: t.z, ox, oz };
  };
  // Coarse to fine: a 2-unit grid, then a half-unit grid around its best (plots on raised land shift the best target).
  for (let ox = -8; ox <= 8; ox += 2) for (let oz = -6; oz <= 8; oz += 2) consider(ox, oz);
  if (Number.isFinite(best.d)) {
    const { ox: bx, oz: bz } = best;
    for (let ox = bx - 1.5; ox <= bx + 1.5; ox += 0.5) for (let oz = bz - 1.5; oz <= bz + 1.5; oz += 0.5) if (ox !== bx || oz !== bz) consider(ox, oz);
  }
  // Nothing fits (a HUD covering most of a small screen): ignore the HUD rather than show nothing.
  if (!Number.isFinite(best.d)) return avoid.length ? startView(aspect, fov, [], frame) : centred(CAMERA_LIMITS.maxDistance, cx, ground(cx, cz), cz);
  return centred(Math.min(CAMERA_LIMITS.maxDistance, best.d), best.tx, ground(best.tx, best.tz), best.tz);
}

/** The view at distance d from the target (tx, ty, tz) at the start tilt, looking north (-z). */
export function centred(d: number, tx: number, ty: number, tz: number): View {
  return { position: [tx, ty + Math.cos(START_POLAR) * d, tz + Math.sin(START_POLAR) * d], target: [tx, ty, tz] };
}

/** How far past the start view the player may zoom out (beyond it there is only sea). */
export const ZOOM_OUT_FACTOR = 1.25;

export interface ResizePlan {
  /** New zoom-out limit for this viewport. */
  maxDistance: number;
  /** Full start view to apply, only while the player has not touched the camera yet. */
  view: View | null;
}

/**
 * Run on every viewport size change (resize, phone rotation): the zoom-out limit always follows the new aspect,
 * so the whole island stays reachable; the camera itself is moved only before the first user input.
 */
export function resizePlan(aspect: number, fov: number, avoid: readonly NdcRect[], userMoved: boolean, frame: CameraFrame = HOME_FRAME): ResizePlan {
  const view = startView(aspect, fov, avoid, frame);
  const d = Math.hypot(view.position[0] - view.target[0], view.position[1] - view.target[1], view.position[2] - view.target[2]);
  // With a start set the start view is a part of the island: the limit must still show all of it from its centre.
  const whole = frame.start ? fitDistance(aspect, fov, START_POLAR, frame) : 0;
  return { maxDistance: Math.min(CAMERA_LIMITS.maxDistance, Math.max(d * ZOOM_OUT_FACTOR, whole)), view: userMoved ? null : view };
}
