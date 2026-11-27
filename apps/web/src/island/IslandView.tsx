import { useMemo } from 'react';
import type { NdcRect } from './camera';
import { IslandCScene } from './c/IslandCScene';
import { useIslandCManifest } from './c/manifest';
import { islandVariant, rehearsalEnabled } from './c/variant';
import { IslandScene } from './IslandScene';

/** Pixel-ratio cap of the classic island (and of island C's high tier). */
export const CLASSIC_DPR_MAX = 1.75;

interface Props {
  search: string;
  running?: boolean;
  hudRects?: () => NdcRect[];
  /** Island C reports its tier's pixel-ratio cap; the Canvas owner applies it (the Canvas re-applies `dpr` on render). */
  onDprMax?: (max: number) => void;
}

function IslandCOrClassic({ running, rehearsal, hudRects, onDprMax }: Omit<Props, 'search'> & { rehearsal: boolean }) {
  const manifest = useIslandCManifest();
  if (manifest.failed) return <IslandScene running={running} hudRects={hudRects} />;
  // Nothing while the manifest loads: no flash of the classic island.
  if (!manifest.data) return null;
  return <IslandCScene running={running} rehearsal={rehearsal} hudRects={hudRects} onDprMax={onDprMax} />;
}

/** Classic island unless the URL has `island=c`; island C falls back to classic when its manifest is missing or bad. */
export function IslandView({ search, ...props }: Props) {
  const variant = useMemo(() => islandVariant(search), [search]);
  if (variant === 'classic') return <IslandScene running={props.running} hudRects={props.hudRects} />;
  return <IslandCOrClassic {...props} rehearsal={rehearsalEnabled(search)} />;
}
