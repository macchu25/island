import type { CSSProperties, ReactNode } from 'react';
import { Button, CoinIcon, ProgressRing } from '../ui';
import { stallArt } from './marketArt';

/** What the open order asks for, already resolved to a picture and the frozen copy. */
export interface StallOrder {
  buyer: string;
  thumb: ReactNode;
  /** "Cần 3 N₂", then `have` "(bạn có 4)": together the frozen line "Cần 3 N₂ (bạn có 4)"; the count never wraps apart. */
  need: string;
  have: string;
  /** The player holds enough: "(bạn có N)" lights up lime. */
  enough?: boolean;
  line: string;
  reward: number;
  /** "Còn 3 giờ 12 phút" or "Đã hết hạn" */
  timeLeft: string;
  /** Share of the order's life still left (0..1): how full the time ring is. */
  timeFrac?: number;
  canGive: boolean;
  onGive: () => void;
}

export interface StallCardProps {
  id: string;
  name: string;
  order: StallOrder | null;
  /** "Đơn mới sau 30 phút" while the stall waits for its next order. */
  cooling: string | null;
  /** Share of the wait already done (0..1): how full the standby ring is. */
  coolingFrac?: number;
}

const EMPTY_TEXT = 'Chưa có đơn. Khám phá thêm chất nhé.';

/**
 * One market stall drawn as a display bay: a lit strip on top, the stall name on a holo plate, the keeper monster on a
 * lit pedestal, and the order as a HUD card. Waiting: the bay is powered down behind a shutter with the "Đơn mới sau …"
 * plate. No order: the keeper stands by next to an idle panel.
 * Up to 1199 px the keeper stands left of the card; from 1200 px (4 bays in a row) it stands above it.
 */
export function StallCard({ id, name, order, cooling, coolingFrac }: StallCardProps) {
  const art = stallArt(id);
  const state = order ? 'order' : cooling !== null ? 'cooling' : 'empty';
  const showKeeper = art.keeper !== null && cooling === null;
  return (
    <div data-testid="stall" role="group" aria-label={name} data-state={state}
      className={`market-bay hud-panel ${state === 'cooling' ? 'hud-panel--muted' : ''} flex min-w-0 flex-col`}>
      <span aria-hidden="true" className="market-bay-light" />
      <div className="flex justify-center px-4 pt-4">
        {/* The group already carries the name for assistive tech; the plate is its picture. */}
        <p aria-hidden="true" className="market-plate max-w-full break-words text-center font-display text-[1.05rem] font-semibold leading-tight">
          {name}
        </p>
      </div>

      <div className={`market-bay-body ${showKeeper ? '' : 'market-bay-body--solo'}`}>
        {showKeeper && <Keeper src={art.keeper!} fit={art.keeperFit} />}
        {order ? <OrderCard order={order} />
          : cooling !== null ? <Standby text={cooling} frac={coolingFrac ?? 0} />
          : <IdleNote />}
      </div>
    </div>
  );
}

/** The keeper on its pedestal: light beam and disc behind it, the pedestal's front lip over its feet. */
function Keeper({ src, fit }: { src: string; fit: CSSProperties }) {
  return (
    <span aria-hidden="true" className="market-keeper">
      <span className="market-keeper-beam" />
      <span className="market-keeper-disc" />
      <span className="market-keeper-frame">
        <img src={src} alt="" width={384} height={384} draggable={false} decoding="async" className="market-keeper-img" style={fit} />
      </span>
      <span className="market-keeper-lip" />
    </span>
  );
}

function OrderCard({ order }: { order: StallOrder }) {
  return (
    <div className="market-order hud-panel hud-panel--accent flex min-w-0 flex-col gap-2.5 px-3.5 pb-3.5 pt-3">
      <p className="flex min-w-0 items-baseline gap-2 font-display text-[1.05rem] font-semibold leading-tight">
        <span aria-hidden="true" className={`market-dot ${order.canGive ? 'market-dot--ready' : ''}`} />
        <span className="min-w-0 break-words">{order.buyer}</span>
      </p>
      <div className="flex min-w-0 items-center gap-3">
        <span className="market-hex"><span className="market-hex-in">{order.thumb}</span></span>
        <span className="min-w-0 break-words font-semibold leading-snug">
          {order.need}{' '}<span className={`whitespace-nowrap ${order.enough ? 'text-xu' : 'text-fg-soft'}`}>{order.have}</span>
        </span>
      </div>
      <p className="break-words text-[0.92rem] leading-snug text-fg-soft">“{order.line}”</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t border-line pt-3">
        {/* The time is read from the text next to it; the ring only shows it. */}
        <span aria-hidden="true" className="inline-flex shrink-0">
          <ProgressRing value={order.timeFrac ?? 0} size={42} label={order.timeLeft} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 font-semibold text-xu [text-shadow:0_0_8px_rgb(182_242_58/0.35)]">
            <CoinIcon size={16} />
            <span>+{order.reward} Xu</span>
          </span>
          <span className="text-sm tabular-nums text-fg-soft [text-wrap:balance]">{order.timeLeft}</span>
        </div>
        <Button variant="primary" disabled={!order.canGive} onClick={order.onGive} className="market-give">Giao</Button>
      </div>
    </div>
  );
}

/** Powered-down bay: a closed shutter and the plate with the time until the next order. */
function Standby({ text, frac }: { text: string; frac: number }) {
  return (
    <div data-bay="cooling" className="market-shutter">
      <div className="market-standby">
        <span aria-hidden="true" className="inline-flex shrink-0">
          <ProgressRing value={frac} size={34} label={text} />
        </span>
        <p className="min-w-0 break-words font-display text-[1.05rem] font-semibold leading-tight text-fg">{text}</p>
      </div>
    </div>
  );
}

/** No order yet: an idle panel with a scan mark. */
function IdleNote() {
  return (
    <div className="market-idle">
      <svg aria-hidden="true" width="44" height="44" viewBox="0 0 44 44" className="shrink-0">
        <circle cx="22" cy="22" r="19" fill="none" stroke="rgb(34 227 245 / 0.35)" strokeWidth="1.5" />
        <circle cx="22" cy="22" r="12" fill="none" stroke="rgb(34 227 245 / 0.25)" strokeWidth="1.5" strokeDasharray="3 4" />
        <path d="M22 22L36 13" stroke="#22e3f5" strokeWidth="2" strokeLinecap="round" />
        <circle cx="22" cy="22" r="2.5" fill="#22e3f5" />
        <circle cx="30" cy="27" r="1.8" fill="#b6f23a" />
      </svg>
      <p className="break-words text-center font-semibold leading-snug text-fg-soft">{EMPTY_TEXT}</p>
    </div>
  );
}
