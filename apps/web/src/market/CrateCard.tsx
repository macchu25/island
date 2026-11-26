import type { ReactNode } from 'react';
import { Button, CoinIcon } from '../ui';

export interface CrateCardProps {
  /** Chemical id or product id: names the stepper ("Tăng h2o") and the sell button ("sell-h2o"). */
  id: string;
  testId: string;
  thumb: ReactNode;
  name: string;
  /** "H₂O ×4" or "×3" */
  sub: string;
  /** "2 Xu / con" or "Giá sàn: 5 Xu" */
  priceTag: string;
  n: number;
  max: number;
  canSell: boolean;
  onStep: (n: number) => void;
  onSell: () => void;
}

/**
 * One good in the market's storage rack: the picture stands in a lit glass pod with its price tag on the pod's base;
 * quantity and "Bán" sit right under it, so selling stays one tap.
 */
export function CrateCard({ id, testId, thumb, name, sub, priceTag, n, max, canSell, onStep, onSell }: CrateCardProps) {
  return (
    <div data-testid={testId} className="market-pod hud-panel flex min-w-0 flex-col items-stretch gap-2.5">
      <div className="market-pod-cell">
        <span aria-hidden="true" className="market-pod-glass" />
        <span aria-hidden="true" className="market-pod-base" />
        <span className="market-pod-thumb">{thumb}</span>
        <span className="market-pod-tagrow">
          <span className="market-tag">
            <CoinIcon size={14} />
            {priceTag}
          </span>
        </span>
      </div>
      <div className="min-w-0 px-0.5 text-center">
        <p className="break-words font-display text-[1.05rem] font-semibold leading-tight">{name}</p>
        <p className="text-sm tabular-nums text-fg-soft">{sub}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="flex items-center gap-1">
          <button type="button" aria-label={`Giảm ${id}`} disabled={n <= 1} onClick={() => onStep(n - 1)} className="market-step">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M2 7h10" stroke="currentColor" strokeWidth="2.4" /></svg>
          </button>
          <span aria-label={`Số lượng ${id}`} className="w-8 text-center font-display text-xl font-semibold tabular-nums">{n}</span>
          <button type="button" aria-label={`Tăng ${id}`} disabled={n >= max} onClick={() => onStep(n + 1)} className="market-step">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M2 7h10M7 2v10" stroke="currentColor" strokeWidth="2.4" /></svg>
          </button>
        </span>
        <Button variant="primary" data-testid={`sell-${id}`} disabled={!canSell} onClick={onSell} className="min-w-[88px] flex-1">Bán</Button>
      </div>
    </div>
  );
}
