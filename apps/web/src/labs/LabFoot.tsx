import { Button } from '../ui';
import type { LabState } from './labState';

/**
 * The state line of a lab item: "Đã có" in mint with a tick, the lime "Mua" button with its price (accessible name
 * "Mua (N Xu)"), or "Chưa dùng được" in grey with a lock.
 */
export function LabFoot({ state, price, busy, onBuy }: { state: LabState; price: number; busy: boolean; onBuy(): void }) {
  if (state === 'owned') {
    return (
      <span className="lab-state lab-state--ok">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
          <path d="M3 9.5l4 4 8-9" fill="none" strokeWidth="2.4" strokeLinecap="square" style={{ stroke: 'var(--ok)' }} />
        </svg>
        <span>Đã có</span>
      </span>
    );
  }
  if (state === 'off') {
    return (
      <span className="lab-state">
        <svg aria-hidden="true" width="14" height="16" viewBox="0 0 16 18" className="shrink-0">
          <path d="M4.5 8V5.5a3.5 3.5 0 0 1 7 0V8" fill="none" strokeWidth="1.8" style={{ stroke: 'var(--fg-soft)' }} />
          <rect x="2" y="8" width="12" height="9" rx="1" style={{ fill: 'var(--fg-soft)' }} />
        </svg>
        <span>Chưa dùng được</span>
      </span>
    );
  }
  return <Button variant="buy" price={price} disabled={busy} onClick={onBuy} className="lab-buy">Mua</Button>;
}
