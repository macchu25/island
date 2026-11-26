import type { CSSProperties, ReactNode } from 'react';
import { Button } from '../ui';
import { MARKET_ART, stallArt } from './marketArt';

/** What the open order asks for, already resolved to a picture and the frozen copy. */
export interface StallOrder {
  buyer: string;
  thumb: ReactNode;
  /** "Cần 3 N₂", then `have` "(bạn có 4)": together the frozen line "Cần 3 N₂ (bạn có 4)"; the count never wraps apart. */
  need: string;
  have: string;
  line: string;
  reward: number;
  /** "Còn 3 giờ 12 phút" or "Đã hết hạn" */
  timeLeft: string;
  canGive: boolean;
  onGive: () => void;
}

export interface StallCardProps {
  id: string;
  name: string;
  order: StallOrder | null;
  /** "Đơn mới sau 30 phút" while the stall waits for its next order. */
  cooling: string | null;
}

const EMPTY_TEXT = 'Chưa có đơn. Khám phá thêm chất nhé.';

/**
 * One market stall drawn as a booth: its awning on top with the name on a small sign, the keeper monster behind
 * the counter, and the order slip pinned on the counter. Waiting: the curtain is drawn. No order: a note on the counter.
 * Up to 1199 px the keeper stands left of the slip; from 1200 px (4 booths in a row) it stands above it.
 */
export function StallCard({ id, name, order, cooling }: StallCardProps) {
  const art = stallArt(id);
  const style = { '--stall': art.colour, '--awning': `url("${art.awning}")` } as CSSProperties;
  const showKeeper = art.keeper !== null && cooling === null;
  return (
    <div data-testid="stall" role="group" aria-label={name} style={style}
      className="market-booth relative flex min-w-0 flex-col rounded-card border-2 border-[var(--booth-edge)] shadow-card">
      <div aria-hidden="true" className="market-awning" />
      <div className="relative z-20 -mt-5 flex justify-center px-3">
        {/* The group already carries the name for assistive tech; the sign is its picture. */}
        <p aria-hidden="true" className="room-sign max-w-full break-words rounded-xl px-8 pb-0.5 pt-1 text-center font-display text-lg font-bold leading-tight text-wood-light">
          {name}
        </p>
      </div>

      <div className="relative flex min-h-[208px] flex-1 items-end px-3 pt-3 sm:min-h-[220px] min-[75rem]:flex-col min-[75rem]:items-stretch min-[75rem]:justify-end min-[75rem]:pt-1 min-[100rem]:min-h-[380px]">
        {showKeeper && (
          <span aria-hidden="true" className="pointer-events-none absolute bottom-[-30px] left-[-14px] z-0 size-[116px] sm:left-0 sm:size-[160px] min-[75rem]:relative min-[75rem]:bottom-auto min-[75rem]:left-auto min-[75rem]:mx-auto min-[75rem]:-mb-3 min-[75rem]:size-[124px] min-[100rem]:size-[168px] min-[75rem]:shrink-0">
            <img src={art.keeper!} alt="" width={384} height={384} draggable={false} decoding="async"
              className="size-full object-contain" style={art.keeperFit} />
          </span>
        )}
        {order ? <OrderSlip order={order} />
          : cooling !== null ? <Curtain text={cooling} />
          : <EmptyNote />}
      </div>

      <div aria-hidden="true" className="market-counter relative z-10" />
    </div>
  );
}

function OrderSlip({ order }: { order: StallOrder }) {
  return (
    <div className="market-slip-wrap relative z-20 mb-[-10px] ml-[88px] min-w-0 flex-1 sm:ml-[140px] min-[75rem]:ml-0 min-[75rem]:flex-none">
      <div className="market-slip relative flex min-w-0 flex-col gap-2 rounded-t-xl px-3.5 pb-3 pt-5">
        <span aria-hidden="true" className="market-pin" />
        <p className="break-words font-display text-lg font-bold leading-tight">{order.buyer}</p>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative size-14 shrink-0 overflow-hidden rounded-xl border-2 border-[var(--booth-edge)]/40 bg-[var(--booth-wall)]">
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">{order.thumb}</span>
          </span>
          <span className="min-w-0 break-words font-bold leading-snug">
            {order.need}{' '}<span className="whitespace-nowrap">{order.have}</span>
          </span>
        </div>
        <p className="break-words text-[0.95rem] italic leading-snug text-ink-soft">“{order.line}”</p>
        <div className="mt-0.5 flex flex-wrap items-end gap-x-3 gap-y-2 border-t-2 border-dashed border-line pt-2.5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-center gap-1.5 font-bold">
              <img src={MARKET_ART.coin} alt="" width={22} height={22} className="size-[22px] shrink-0" draggable={false} />
              <span>+{order.reward} Xu</span>
            </span>
            <span className="flex items-center gap-1.5 text-sm font-bold text-ink-soft">
              <img src={MARKET_ART.hourglass} alt="" width={16} height={21} className="h-[21px] w-4 shrink-0" draggable={false} />
              <span className="[text-wrap:balance]">{order.timeLeft}</span>
            </span>
          </div>
          <Button variant="primary" disabled={!order.canGive} onClick={order.onGive} className="min-w-[80px] sm:min-w-[96px]">Giao</Button>
        </div>
      </div>
    </div>
  );
}

function Curtain({ text }: { text: string }) {
  return (
    <div className="absolute inset-x-0 bottom-0 top-0 z-20 flex items-start justify-center overflow-hidden">
      <img src={MARKET_ART.curtain} alt="" width={640} height={400} draggable={false} decoding="async"
        className="market-curtain absolute inset-0 size-full" />
      <div className="market-hanger relative mt-[72px] flex max-w-[86%] items-center gap-2 rounded-xl px-4 py-2 sm:mt-[80px]">
        <img src={MARKET_ART.hourglass} alt="" width={18} height={24} className="h-6 w-[18px] shrink-0" draggable={false} />
        <p className="break-words font-display text-lg font-bold leading-tight text-wood-light">{text}</p>
      </div>
    </div>
  );
}

function EmptyNote() {
  return (
    <div className="relative z-20 mb-[-18px] ml-[88px] flex flex-1 justify-center sm:ml-[140px] min-[75rem]:ml-0 min-[75rem]:flex-none">
      <div className="relative h-[188px] w-[150px] shrink-0">
      <img src={MARKET_ART.slip} alt="" width={360} height={450} draggable={false} decoding="async" className="absolute inset-0 size-full" />
      <p className="absolute left-[14px] right-[12px] top-[48px] -rotate-[2.5deg] break-words text-center font-bold leading-snug text-ink">
        {EMPTY_TEXT}
      </p>
      </div>
    </div>
  );
}
