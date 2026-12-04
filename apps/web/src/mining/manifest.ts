import { useQuery } from '@tanstack/react-query';
import { parseFile, type IslandCFile } from '../island/c/manifest';
import { MINING_LAYOUT } from './layout';

export const MINING_DIR = '/assets/mining';

/** One mine's file. Positions (glow points, the file's own geometry) are in site space: the site centre is the origin. */
export interface MineFile extends IslandCFile {
  /** Highest point inside the yards' standing areas, measured by the Blender export (at most 0.1). */
  yardTop: number;
}

export interface MiningManifest {
  version: 1;
  /** Keyed by place id. A mine without an entry is drawn as its stand-in shape. */
  files: Record<string, MineFile>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Null unless `version === 1` and `files` is an object. A broken entry, or one that is not a site of the layout, is dropped. */
export function parseMiningManifest(body: unknown): MiningManifest | null {
  if (!isObj(body) || body.version !== 1 || !isObj(body.files)) return null;
  const files: Record<string, MineFile> = {};
  for (const [id, v] of Object.entries(body.files)) {
    const f = MINING_LAYOUT.sites[id] ? parseFile(v) : null;
    if (!f) continue;
    const top = (v as Record<string, unknown>).yardTop;
    files[id] = { ...f, yardTop: typeof top === 'number' && Number.isFinite(top) ? top : 0 };
  }
  return { version: 1, files };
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
