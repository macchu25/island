import type { ReactNode } from 'react';
import { CoinIcon } from './Coin';

/**
 * A price on a dark cut-corner chip: the hex coin and the text in lime (tokens.css .hud-tag). `chip` is the edgeless
 * form that sits inside a buy button.
 */
export function PriceTag({ children, chip = false }: { children: ReactNode; chip?: boolean }) {
  return (
    <span aria-hidden={chip || undefined} className={chip ? 'hud-tag hud-tag--chip' : 'hud-tag'}>
      <CoinIcon size={chip ? 16 : 14} />
      {children}
    </span>
  );
}
