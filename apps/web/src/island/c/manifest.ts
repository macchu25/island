import { useQuery } from '@tanstack/react-query';
import type { HeightGrid, MiningScatter, MiningTerrain } from '../../mining/manifest';
import { parseWater, type WaterNames } from './flow';
import { parseWheels, type Wheel } from './wheels';

export const ISLAND_C_DIR = '/assets/island-c';

export type GlowKind = 'lantern' | 'fire' | 'lab';
export const GLOW_KINDS: readonly GlowKind[] = ['lantern', 'fire', 'lab'];

export interface IslandCFile {
  file: string;
  tris: number;
  bytes: number;
  drawCalls: number;
  /** In the file's own space: island space for the terrain, plot-centred (at the plot's ground) for a place file. */
  glows: { kind: GlowKind; x: number; y: number; z: number }[];
}

/**
 * The ground of the whole home island (`terrain.glb`), in island space: the mining terrain's shape
 * (MiningTerrain) with `plots` in the place of `sites`: every plot's centre [x, y, z] as the terrain recipe built it.
 */
export interface HomeTerrain extends MiningTerrain {
  plots: Record<string, [number, number, number]>;
  /** The water wheels the terrain hangs (wheels.ts); empty when the entry has none. */
  wheels: Wheel[];
  /** The materials of the moving water (flow.ts): river and falls; null without them (the water stands still). */
  water: WaterNames | null;
}

export interface IslandCManifest {
  version: 2;
  slots: string[];
  /** One entry per place file, keyed by the plot id in LAYOUT. */
  files: Record<string, IslandCFile>;
  terrain: HomeTerrain;
  /** Plants and stones on the terrain: one GPU-instanced node per kind. Null: none. */
  scatter: MiningScatter | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown) => (isNum(v) ? v : 0);
const GLB = /^[a-z0-9_-]+\.glb$/;
const isVec3 = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(isNum);

/** One file entry of a manifest; null when it names no .glb. Glow points of an unknown kind are dropped. */
export function parseFile(v: unknown): IslandCFile | null {
  if (!isObj(v) || typeof v.file !== 'string' || !GLB.test(v.file)) return null;
  const glows = Array.isArray(v.glows)
    ? v.glows.filter(
        (g): g is IslandCFile['glows'][number] =>
          isObj(g) && GLOW_KINDS.includes(g.kind as GlowKind) && [g.x, g.y, g.z].every((c) => typeof c === 'number' && Number.isFinite(c)),
      )
    : [];
  return { file: v.file, tris: num(v.tris), bytes: num(v.bytes), drawCalls: num(v.drawCalls), glows };
}

/*
 * The terrain and scatter readers below follow mining/manifest.ts (its readers are not exported). Kept beside the
 * home code: mining/manifest.ts imports parseFile from this file, so importing values back would be a cycle.
 */

/** The coarse height grid; null when its size and its list do not agree. */
export function parseHeights(v: unknown): HeightGrid | null {
  if (!isObj(v) || !Array.isArray(v.y)) return null;
  const { x0, z0, step, nx, nz } = v;
  if (!isNum(x0) || !isNum(z0) || !isNum(step) || !isNum(nx) || !isNum(nz) || step <= 0 || nx < 2 || nz < 2) return null;
  if (!Number.isInteger(nx) || !Number.isInteger(nz) || v.y.length !== nx * nz || !v.y.every(isNum)) return null;
  return { x0, z0, step, nx, nz, y: v.y as number[] };
}

/** The walk route: a list of [x, y, z] (the contract), or `{ points: [...] }` (the mining manifest's form). Anything else is no route. */
function parseWalk(v: unknown): [number, number, number][] {
  const points = isObj(v) ? v.points : v;
  return Array.isArray(points) && points.every(isVec3) ? (points as [number, number, number][]) : [];
}

/**
 * The terrain entry; null without a .glb. A broken height grid is null (the camera then rests at 0); broken plot and
 * wheel entries are dropped.
 */
export function parseTerrain(v: unknown): HomeTerrain | null {
  const f = parseFile(v);
  if (!f) return null;
  const e = v as Record<string, unknown>;
  const heights = parseHeights(e.heights);
  const plots: HomeTerrain['plots'] = {};
  if (isObj(e.plots)) for (const [id, p] of Object.entries(e.plots)) if (isVec3(p)) plots[id] = [p[0], p[1], p[2]];
  return { ...f, heights, walk: parseWalk(e.walk), plots, wheels: parseWheels(e.wheels), water: parseWater(e.water) };
}

/** The scatter entry; null without a .glb or a kinds list. Broken kinds are dropped. */
export function parseScatter(v: unknown): MiningScatter | null {
  if (!isObj(v) || typeof v.file !== 'string' || !GLB.test(v.file) || !Array.isArray(v.kinds)) return null;
  const kinds = v.kinds.flatMap((k) => (isObj(k) && typeof k.name === 'string' && isNum(k.count) && isNum(k.tris) ? [{ name: k.name, count: k.count, tris: k.tris }] : []));
  return { file: v.file, bytes: num(v.bytes), kinds };
}

/**
 * Null unless `version === 2`, `files` is an object and `terrain` names a .glb. A version 1
 * manifest (the corner `base.glb`) is null too: the island view then shows the classic island. Broken place
 * entries are dropped, and so is a `base` entry; a broken scatter entry is null.
 */
export function parseIslandCManifest(body: unknown): IslandCManifest | null {
  if (!isObj(body) || body.version !== 2 || !isObj(body.files)) return null;
  const terrain = parseTerrain(body.terrain);
  if (!terrain) return null;
  const files: IslandCManifest['files'] = {};
  for (const [key, v] of Object.entries(body.files)) {
    // Only plot ids: the load queue keys `terrain` and `scatter` are not place files.
    if (key === 'base' || key === 'terrain' || key === 'scatter') continue;
    const f = parseFile(v);
    if (f) files[key] = f;
  }
  const slots = Array.isArray(body.slots) ? body.slots.filter((x): x is string => typeof x === 'string') : [];
  return { version: 2, slots, files, terrain, scatter: parseScatter(body.scatter) };
}

async function fetchIslandCManifest(): Promise<IslandCManifest | null> {
  try {
    const res = await fetch(`${ISLAND_C_DIR}/manifest.json`);
    if (!res.ok) return null;
    return parseIslandCManifest(await res.json());
  } catch {
    return null;
  }
}

/** Fetches the island C manifest only when called (the classic island never calls it). Any failure is `failed`. */
export function useIslandCManifest(enabled = true): { data?: IslandCManifest; failed: boolean } {
  const q = useQuery<IslandCManifest | null>({
    queryKey: ['island-c-manifest'],
    queryFn: fetchIslandCManifest,
    staleTime: Infinity,
    retry: false,
    // false: only read what the island already fetched (the classic island never asks for the manifest).
    enabled,
  });
  if (q.isError || q.data === null) return { failed: true };
  return { data: q.data, failed: false };
}
