import { useQuery } from '@tanstack/react-query';
import type { GlowPoint } from '../island/c/Glow';
import { GLOW_KINDS, parseFile, type GlowKind, type IslandCFile } from '../island/c/manifest';
import { MINING_LAYOUT } from './layout';

export const MINING_DIR = '/assets/mining';

type Vec3 = [number, number, number];

/**
 * A moving part of a mine file: the node `node` (its own node in the file), built at `a`. Positions in site space,
 * three.js axes. `period` in seconds, `phase` a fraction of the period.
 * - slide: moves by (b - a) x cartOffset (out and back, resting at each end); `shadow` draws a soft blob under it.
 * - loop: moves by (b - a) x the fraction of the period, then jumps back; its content repeats every b - a.
 * - spin: turns about the axis from a to b, one full turn per period.
 * - sway: turns about that axis by `angle` (radians, at most 0.6) x a sine.
 */
export interface MineMotion {
  node: string;
  kind: MotionKind;
  a: Vec3;
  b: Vec3;
  period: number;
  phase?: number;
  angle?: number;
  shadow?: boolean;
}
export type MotionKind = 'slide' | 'loop' | 'spin' | 'sway';
const MOTION_KINDS: readonly MotionKind[] = ['slide', 'loop', 'spin', 'sway'];

/** A part shown only while `when` matches the site's flags (state.ts whenMatches). */
export interface MineState {
  node: string;
  when: string;
}

/** A column of soft puffs: `cold` falls `h` from (x, y, z), `hot` rises `h`; `r` is the puff size. */
export interface MineVapour {
  kind: 'cold' | 'hot';
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
  when?: string;
}

/** One mine's file. Positions (glow points, the file's own geometry) are in site space: the site centre is the origin. */
export interface MineFile extends IslandCFile {
  /** Highest point inside the yards' standing areas, measured by the Blender export (at most 0.1). */
  yardTop: number;
  /** Where the crates of a finished trip stand (centre of the stack): flat ground of the model, checked by the pack. Null: the stand-in spot. */
  crates: { x: number; z: number } | null;
  glows: (GlowPoint & { when?: string })[];
  motions: MineMotion[];
  states: MineState[];
  vapours: MineVapour[];
  /** The file's highest point; null when the file does not say (the site then uses its stand-in height). */
  top: number | null;
}

/** `lab`, `trip` or `trip:<option id>`, each with an optional leading `!`. */
export const WHEN = /^!?(lab|trip|trip:[a-z0-9_-]+)$/;
const isWhen = (v: unknown): v is string => typeof v === 'string' && WHEN.test(v);
const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNum);
/** Keeps `when` only when present; `ok` false when it is present and broken. */
const whenOf = (v: Record<string, unknown>): { ok: boolean; when?: string } =>
  v.when === undefined ? { ok: true } : isWhen(v.when) ? { ok: true, when: v.when } : { ok: false };

function parseMotion(v: unknown): MineMotion | null {
  if (!isObj(v) || typeof v.node !== 'string' || v.node === '' || !MOTION_KINDS.includes(v.kind as MotionKind)) return null;
  const { a, b, period, phase, angle, shadow } = v;
  if (!isVec3(a) || !isVec3(b) || Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) <= 0.01) return null;
  if (!isNum(period) || period < 0.5 || period > 120) return null;
  if (phase !== undefined && (!isNum(phase) || phase < 0 || phase > 1)) return null;
  const kind = v.kind as MotionKind;
  if (kind === 'sway' && !(isNum(angle) && angle !== 0 && Math.abs(angle) <= 0.6)) return null;
  return {
    node: v.node, kind, a: [a[0], a[1], a[2]], b: [b[0], b[1], b[2]], period,
    ...(phase !== undefined ? { phase } : {}),
    ...(kind === 'sway' ? { angle: angle as number } : {}),
    ...(shadow === true ? { shadow: true } : {}),
  };
}

function parseState(v: unknown): MineState | null {
  return isObj(v) && typeof v.node === 'string' && v.node !== '' && isWhen(v.when) ? { node: v.node, when: v.when } : null;
}

function parseVapour(v: unknown): MineVapour | null {
  if (!isObj(v) || (v.kind !== 'cold' && v.kind !== 'hot')) return null;
  const { x, y, z, r, h } = v;
  if (![x, y, z, r, h].every(isNum) || (r as number) <= 0 || (r as number) > 6 || (h as number) <= 0 || (h as number) > 12) return null;
  const w = whenOf(v);
  if (!w.ok) return null;
  return { kind: v.kind, x: x as number, y: y as number, z: z as number, r: r as number, h: h as number, ...(w.when ? { when: w.when } : {}) };
}

/** A list of entries, each read by `one`; a broken entry is dropped, a missing list is empty. */
function listOf<T>(v: unknown, one: (x: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 64).flatMap((x) => {
    const p = one(x);
    return p ? [p] : [];
  });
}

/** A glow point of a kind the game draws, with its `when` if it has one; a broken `when` drops the point. */
function parseGlow(v: unknown): MineFile['glows'][number] | null {
  if (!isObj(v) || !GLOW_KINDS.includes(v.kind as GlowKind) || ![v.x, v.y, v.z].every(isNum)) return null;
  const w = whenOf(v);
  return w.ok ? { kind: v.kind as GlowKind, x: v.x as number, y: v.y as number, z: v.z as number, ...(w.when ? { when: w.when } : {}) } : null;
}

export interface MiningManifest {
  version: 1;
  /** Keyed by place id. A mine without an entry is drawn as its stand-in shape. */
  files: Record<string, MineFile>;
  /** The ground of the whole island, in island space. Null: the flat stand-in ground. */
  terrain: MiningTerrain | null;
  /** Plants and stones on the terrain: one GPU-instanced node per kind. Null: none. */
  scatter: MiningScatter | null;
}

/** Ground heights on a coarse grid (row by row along x, rows along z), written by the terrain recipe: what the camera looks at. */
export interface HeightGrid {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  y: number[];
}

export interface MiningTerrain extends IslandCFile {
  heights: HeightGrid | null;
  /** The route a small animal walks, as [x, y, z] points on the ground (and on the bridge deck); empty: none. */
  walk: [number, number, number][];
}

/** The ground height at (x, z): between the grid's points, never below 0 (the sea bed is no place to look at); 0 outside the grid or without one. */
export function groundHeight(grid: HeightGrid | null): (x: number, z: number) => number {
  if (!grid) return () => 0;
  const { x0, z0, step, nx, nz, y } = grid;
  return (x, z) => {
    const fx = (x - x0) / step;
    const fz = (z - z0) / step;
    if (fx < 0 || fz < 0 || fx > nx - 1 || fz > nz - 1) return 0;
    const i = Math.min(Math.floor(fx), nx - 2);
    const j = Math.min(Math.floor(fz), nz - 2);
    const u = fx - i;
    const v = fz - j;
    const at = (a: number, b: number) => y[b * nx + a]!;
    const h = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    return Math.max(0, h);
  };
}

function parseHeights(v: unknown): HeightGrid | null {
  if (!isObj(v) || !Array.isArray(v.y)) return null;
  const { x0, z0, step, nx, nz } = v;
  if (![x0, z0, step, nx, nz].every(isNum) || (step as number) <= 0 || (nx as number) < 2 || (nz as number) < 2) return null;
  if (v.y.length !== (nx as number) * (nz as number) || !v.y.every(isNum)) return null;
  return { x0: x0 as number, z0: z0 as number, step: step as number, nx: nx as number, nz: nz as number, y: v.y as number[] };
}

/** The route's points; anything else than a list of number triples is no route. */
function parseWalk(v: unknown): [number, number, number][] {
  const points = isObj(v) ? v.points : null;
  if (!Array.isArray(points)) return [];
  const ok = points.every((p) => Array.isArray(p) && p.length === 3 && p.every(isNum));
  return ok ? (points as [number, number, number][]) : [];
}

function parseTerrain(v: unknown): MiningTerrain | null {
  const f = parseFile(v);
  return f ? { ...f, heights: parseHeights((v as Record<string, unknown>).heights), walk: parseWalk((v as Record<string, unknown>).walk) } : null;
}

export interface MiningScatter {
  file: string;
  bytes: number;
  kinds: { name: string; count: number; tris: number }[];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Null unless `version === 1` and `files` is an object. A broken entry, or one that is not a site of the layout, is dropped; a broken terrain entry is null. */
export function parseMiningManifest(body: unknown): MiningManifest | null {
  if (!isObj(body) || body.version !== 1 || !isObj(body.files)) return null;
  const files: Record<string, MineFile> = {};
  for (const [id, v] of Object.entries(body.files)) {
    const f = MINING_LAYOUT.sites[id] ? parseFile(v) : null;
    if (!f) continue;
    const e = v as Record<string, unknown>;
    const { yardTop, crates: c, top } = e;
    const usedNodes = new Set<string>();
    const firstNode = (part: { node: string }) => {
      if (usedNodes.has(part.node)) return false;
      usedNodes.add(part.node);
      return true;
    };
    files[id] = {
      ...f,
      glows: listOf(e.glows, parseGlow),
      yardTop: isNum(yardTop) ? yardTop : 0,
      crates: isObj(c) && isNum(c.x) && isNum(c.z) ? { x: c.x, z: c.z } : null,
      motions: listOf(e.motions, parseMotion).filter(firstNode),
      states: listOf(e.states, parseState).filter(firstNode),
      vapours: listOf(e.vapours, parseVapour),
      top: isNum(top) ? top : null,
    };
  }
  return { version: 1, files, terrain: body.terrain === undefined ? null : parseTerrain(body.terrain), scatter: parseScatter(body.scatter) };
}

function parseScatter(v: unknown): MiningScatter | null {
  if (!isObj(v) || typeof v.file !== 'string' || !/^[a-z0-9_-]+\.glb$/.test(v.file) || !Array.isArray(v.kinds)) return null;
  const kinds = v.kinds.flatMap((k) => (isObj(k) && typeof k.name === 'string' && isNum(k.count) && isNum(k.tris) ? [{ name: k.name, count: k.count, tris: k.tris }] : []));
  return { file: v.file, bytes: isNum(v.bytes) ? v.bytes : 0, kinds };
}

const NONE: MiningManifest['files'] = {};

async function fetchMiningManifest(): Promise<MiningManifest | null> {
  try {
    const res = await fetch(`${MINING_DIR}/manifest.json`);
    if (!res.ok) return null;
    return parseMiningManifest(await res.json());
  } catch {
    return null;
  }
}

/** The mines that have a model. Fetched only when the mining island mounts; while loading and on any failure: none. */
export function useMiningManifest(): MiningManifest['files'] {
  const q = useQuery<MiningManifest | null>({ queryKey: ['mining-manifest'], queryFn: fetchMiningManifest, staleTime: Infinity, retry: false });
  return q.data?.files ?? NONE;
}

/**
 * The island's terrain and scatter files, from the same manifest. Null on any failure and when none is listed.
 * `pending`: the manifest is not answered yet, so it is not known what the island stands on.
 */
export function useMiningLand(): { terrain: MiningTerrain | null; scatter: MiningScatter | null; pending: boolean } {
  const q = useQuery<MiningManifest | null>({ queryKey: ['mining-manifest'], queryFn: fetchMiningManifest, staleTime: Infinity, retry: false });
  return { terrain: q.data?.terrain ?? null, scatter: q.data?.scatter ?? null, pending: q.isPending };
}
