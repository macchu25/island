import type { ReactNode } from 'react';
import { HexFrame } from './HexFrame';

/**
 * What a recipe or an order needs of one item, against what the player has: the item in a small hex and "have/need".
 * Enough: a mint count. Short (have < need): a magenta rim, a "!" mark and a magenta count, so it reads without colour too.
 * One image to a screen reader, named "<label> <have>/<need>" (for example "Al 1/2").
 */
export function CountChip({ thumb, label, have, need }: { thumb: ReactNode; label: string; have: number; need: number }) {
  const short = have < need;
  return (
    <span role="img" aria-label={`${label} ${have}/${need}`} data-short={short ? '' : undefined}
      className={short ? 'hud-count hud-count--short' : 'hud-count'}>
      <HexFrame size="sm" tone={short ? 'alert' : 'accent'}>{thumb}</HexFrame>
      <span aria-hidden="true" className="hud-count-num">
        {short && <span className="hud-mark hud-count-mark">!</span>}
        <span>{have}/{need}</span>
      </span>
    </span>
  );
}
