import { useQuery } from '@tanstack/react-query';

export const ISLAND_C_DIR = '/assets/island-c';

export type GlowKind = 'lantern' | 'fire' | 'lab';
export const GLOW_KINDS: readonly GlowKind[] = ['lantern', 'fire', 'lab'];

export interface IslandCFile {
  file: string;
  tris: number;
  bytes: number;
  drawCalls: number;
  /** In the file's own space: world space for base, plot-centred for a place file. */
  glows: { kind: GlowKind; x: number; y: number; z: number }[];
}

export interface IslandCManifest {
  version: 1;
  slots: string[];
  /** `base` plus one entry per place file, keyed by the plot id in LAYOUT. */
  files: { base: IslandCFile } & Record<string, IslandCFile>;
  scatter?: { file: string; bytes: number; kinds: { name: string; count: number; tris: number }[] };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** One file entry of a manifest; null when it names no .glb. Glow points of an unknown kind are dropped. */
export function parseFile(v: unknown): IslandCFile | null {
  if (!isObj(v) || typeof v.file !== 'string' || !/^[a-z0-9_-]+\.glb$/.test(v.file)) return null;
  const glows = Array.isArray(v.glows)
    ? v.glows.filter(
        (g): g is IslandCFile['glows'][number] =>
          isObj(g) && GLOW_KINDS.includes(g.kind as GlowKind) && [g.x, g.y, g.z].every((c) => typeof c === 'number' && Number.isFinite(c)),
      )
    : [];
  return { file: v.file, tris: num(v.tris), bytes: num(v.bytes), drawCalls: num(v.drawCalls), glows };
}

/** Null unless `version === 1` and `files.base` names a .glb. Broken place or scatter entries are dropped. */
export function parseIslandCManifest(body: unknown): IslandCManifest | null {
  if (!isObj(body) || body.version !== 1 || !isObj(body.files)) return null;
  const base = parseFile(body.files.base);
  if (!base) return null;
  const files: IslandCManifest['files'] = { base };
  for (const [key, v] of Object.entries(body.files)) {
    if (key === 'base') continue;
    const f = parseFile(v);
    if (f) files[key] = f;
  }
  const s = body.scatter;
  const scatter =
    isObj(s) && typeof s.file === 'string' && /^[a-z0-9_-]+\.glb$/.test(s.file)
      ? {
          file: s.file,
          bytes: num(s.bytes),
          kinds: Array.isArray(s.kinds)
            ? s.kinds.filter(isObj).map((k) => ({ name: String(k.name), count: num(k.count), tris: num(k.tris) }))
            : [],
        }
      : undefined;
  const slots = Array.isArray(body.slots) ? body.slots.filter((x): x is string => typeof x === 'string') : [];
  return { version: 1, slots, files, scatter };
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
