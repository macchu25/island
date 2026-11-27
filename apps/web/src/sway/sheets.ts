import { useQuery } from '@tanstack/react-query';

export type SwayKind = 'monsters' | 'products';

/** Ids with a sway sheet, from /assets/<kind>/sway/manifest.json (art/blender/sway.py writes it). Failure: none. */
async function fetchSheets(kind: SwayKind): Promise<string[]> {
  try {
    const res = await fetch(`/assets/${kind}/sway/manifest.json`);
    if (!res.ok) return [];
    const body = (await res.json()) as { available?: unknown };
    return Array.isArray(body.available) ? body.available.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/** The sheet URL of a monster or product (by its assetKey), or null when it has none (yet). */
export function useSwaySheet(kind: SwayKind, key: string): string | null {
  const ids = useQuery<string[]>({ queryKey: ['sway-manifest', kind], queryFn: () => fetchSheets(kind), staleTime: Infinity, retry: false }).data;
  return ids?.includes(key) ? `/assets/${kind}/sway/${key}.webp` : null;
}
