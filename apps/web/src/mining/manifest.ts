import { useQuery } from '@tanstack/react-query';
import { parseFile, type IslandCFile } from '../island/c/manifest';
import { MINING_LAYOUT } from './layout';

export const MINING_DIR = '/assets/mining';

/** One mine's file. Positions (glow points, the file's own geometry) are in site space: the site centre is the origin. */
export interface MineFile extends IslandCFile {
  /** Highest point inside the yards' standing areas, measured by the Blender export (at most 0.1). */
  yardTop: number;
  /** Where the crates of a finished trip stand (centre of the stack): flat ground of the model, checked by the pack. Null: the stand-in spot. */
  crates: { x: number; z: number } | null;
}

export interface MiningManifest {
  version: 1;
  /** Keyed by place id. A mine without an entry is drawn as its stand-in shape. */
  files: Record<string, MineFile>;
  /** The ground of the whole island, in island space. Null: the flat stand-in ground. */
  terrain: IslandCFile | null;
  /** Plants and stones on the terrain: one GPU-instanced node per kind. Null: none. */
  scatter: MiningScatter | null;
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
    const { yardTop: top, crates: c } = v as Record<string, unknown>;
    files[id] = { ...f, yardTop: isNum(top) ? top : 0, crates: isObj(c) && isNum(c.x) && isNum(c.z) ? { x: c.x, z: c.z } : null };
  }
  return { version: 1, files, terrain: body.terrain === undefined ? null : parseFile(body.terrain), scatter: parseScatter(body.scatter) };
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

/** The island's terrain and scatter files, from the same manifest. Null while loading, on any failure, and when none is listed. */
export function useMiningLand(): { terrain: IslandCFile | null; scatter: MiningScatter | null } {
  const q = useQuery<MiningManifest | null>({ queryKey: ['mining-manifest'], queryFn: fetchMiningManifest, staleTime: Infinity, retry: false });
  return { terrain: q.data?.terrain ?? null, scatter: q.data?.scatter ?? null };
}
