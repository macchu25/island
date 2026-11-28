import type { ReactNode } from 'react';
import { SwaySprite } from '../ui';
import { useSwaySheet, type SwayKind } from './sheets';

/** A monster's or product's picture that sways when its sheet exists; `children` is the static thumb of the same size. */
export function SwayThumb({ kind, assetKey, size, children }: { kind: SwayKind; assetKey: string; size: number; children: ReactNode }) {
  const src = useSwaySheet(kind, assetKey);
  return <SwaySprite src={src} size={size} seed={assetKey} fallback={children} />;
}
