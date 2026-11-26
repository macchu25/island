import type { ReactNode } from 'react';
import { Button, CoinIcon } from '../ui';
import { MARKET_ART } from './marketArt';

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

/** One good on the market shelf: the picture sits in a wicker crate with its price tag; quantity and "Bán" on the crate. */
export function CrateCard({ id, testId, thumb, name, sub, priceTag, n, max, canSell, onStep, onSell }: CrateCardProps) {
  return (
    <div data-testid={testId} className="market-crate flex min-w-0 flex-col items-stretch gap-2">
      {/* The crate is drawn twice: whole behind the good, then only its front wall over it, so the good sits inside. */}
      <div className="relative mx-auto h-[152px] w-[150px]">
        <img src={MARKET_ART.crate} alt="" width={384} height={288} draggable={false} decoding="async"
          className="absolute inset-x-0 bottom-0 z-0 w-full" />
        <span className="absolute inset-x-0 top-0 z-10 flex justify-center">{thumb}</span>
        <img src={MARKET_ART.crate} alt="" width={384} height={288} draggable={false} decoding="async"
          className="market-crate-front absolute inset-x-0 bottom-0 z-20 w-full" />
        <span className="market-tag absolute bottom-[8px] left-1/2 z-30 flex -translate-x-1/2 -rotate-3 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-sm font-bold text-ink">
          <CoinIcon size={16} />
          {priceTag}
        </span>
      </div>
      <div className="market-shelf" aria-hidden="true" />
      <div className="min-w-0 px-0.5 text-center">
        <p className="break-words font-display text-lg font-bold leading-tight">{name}</p>
        <p className="text-sm font-bold text-ink-soft">{sub}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="flex items-center gap-1">
          <button type="button" aria-label={`Giảm ${id}`} disabled={n <= 1} onClick={() => onStep(n - 1)} className="market-step">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M3 8h10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
          </button>
          <span aria-label={`Số lượng ${id}`} className="w-8 text-center font-display text-xl font-bold tabular-nums">{n}</span>
          <button type="button" aria-label={`Tăng ${id}`} disabled={n >= max} onClick={() => onStep(n + 1)} className="market-step">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M3 8h10M8 3v10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
          </button>
        </span>
        <Button variant="primary" data-testid={`sell-${id}`} disabled={!canSell} onClick={onSell} className="min-w-[88px] flex-1">Bán</Button>
      </div>
    </div>
  );
}
