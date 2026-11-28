import { useEffect, useMemo } from 'react';
import type { NdcRect } from './camera';
import { IslandCScene } from './c/IslandCScene';
import { useIslandCManifest } from './c/manifest';
import { detailedWater, islandVariant, standinsEnabled, statsEnabled } from './c/variant';
import { IslandScene } from './IslandScene';

/** Pixel-ratio range of the classic island. */
export const CLASSIC_DPR_MAX = 1.75;
export const CLASSIC_DPR: [number, number] = [1, CLASSIC_DPR_MAX];
/** Island C starts at quality level 1 (cap 1.0): the Canvas starts there too, before the scene reports its ratio. */
export const ISLAND_C_START_DPR = 1;

/** A Canvas `dpr`: a fixed ratio, or a [min, max] range clamped around devicePixelRatio. */
export type Dpr = number | [number, number];

/** Canvas `dpr` before the island reports one. */
export const initialDpr = (search: string): Dpr => (islandVariant(search) === 'c' ? ISLAND_C_START_DPR : CLASSIC_DPR);

interface Props {
  search: string;
  running?: boolean;
  hudRects?: () => NdcRect[];
  /** Island C reports its pixel ratio; the Canvas owner applies it (the Canvas re-applies `dpr` on render). */
  onDpr?: (dpr: Dpr) => void;
}

function IslandCOrClassic({ running, standins, stats, water, hudRects, onDpr }: Omit<Props, 'search'> & { standins: boolean; stats: boolean; water: boolean }) {
  const manifest = useIslandCManifest();
  useEffect(() => {
    if (manifest.failed) onDpr?.(CLASSIC_DPR);
  }, [manifest.failed, onDpr]);
  if (manifest.failed) return <IslandScene running={running} hudRects={hudRects} />;
  // Nothing while the manifest loads: no flash of the classic island.
  if (!manifest.data) return null;
  return <IslandCScene running={running} standins={standins} stats={stats} water={water} hudRects={hudRects} onPixelRatio={onDpr} />;
}

/** Island C unless the URL has `island=classic`; island C falls back to classic when its manifest is missing or bad. */
export function IslandView({ search, ...props }: Props) {
  const variant = useMemo(() => islandVariant(search), [search]);
  if (variant === 'classic') return <IslandScene running={props.running} hudRects={props.hudRects} />;
  return <IslandCOrClassic {...props} standins={standinsEnabled(search)} stats={statsEnabled(search)} water={detailedWater(search)} />;
}
