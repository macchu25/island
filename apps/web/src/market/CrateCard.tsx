import type { ReactNode } from 'react';
import { Button, PriceTag, SpecimenTank, Stepper } from '../ui';

export interface CrateCardProps {
  /** Chemical id or product id: names the stepper ("Tăng h2o") and the sell button ("sell-h2o"). */
  id: string;
  testId: string;
  thumb: ReactNode;
  /** The item's colour (#rrggbb) for the tank's liquid; a product has none (the liquid takes the room accent). */
  tint?: string;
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
 * One good in the market's storage rack: the picture floats in a specimen tank with its price tag on the tank's base
 * plate; quantity and "Bán" sit right under it, so selling stays one tap.
 */
export function CrateCard({ id, testId, thumb, tint, name, sub, priceTag, n, max, canSell, onStep, onSell }: CrateCardProps) {
  return (
    <div data-testid={testId} className="market-pod hud-panel flex min-w-0 flex-col items-stretch gap-2.5">
      <div className="market-pod-cell">
        <SpecimenTank seed={id} tint={tint} plate={<PriceTag>{priceTag}</PriceTag>}>{thumb}</SpecimenTank>
      </div>
      <div className="min-w-0 px-0.5 text-center">
        <p className="break-words font-display text-[1.05rem] font-semibold leading-tight">{name}</p>
        <p className="text-sm tabular-nums text-fg-soft">{sub}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Stepper value={n} max={max} onChange={onStep} decLabel={`Giảm ${id}`} incLabel={`Tăng ${id}`} valueLabel={`Số lượng ${id}`} />
        <Button variant="primary" data-testid={`sell-${id}`} disabled={!canSell} onClick={onSell} className="min-w-[88px] flex-1">Bán</Button>
      </div>
    </div>
  );
}
