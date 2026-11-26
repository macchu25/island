import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CoinIcon } from './Coin';

type Variant = 'primary' | 'buy' | 'ghost';

/* Each variant: face colour, rim, and the 4 px "base" (a hard box-shadow) that the face sinks into on press. */
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-grass border-[var(--grass-base)] shadow-[0_4px_0_var(--grass-base)] enabled:hover:bg-[#ade58c] enabled:active:bg-[#8ccd69]',
  buy: 'bg-coin border-[var(--coin-base)] shadow-[0_4px_0_var(--coin-base)] enabled:hover:bg-[#ffd25c] enabled:active:bg-[#f2b72c]',
  ghost: 'bg-paper border-line-strong shadow-[0_4px_0_var(--line-strong)] enabled:hover:bg-white enabled:active:bg-[#f3e4c6]',
};

const BASE =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 px-5 pb-1.5 pt-1 font-display text-lg font-bold leading-tight text-ink ' +
  'select-none outline-none focus-visible:ring-4 focus-visible:ring-[var(--water)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--paper)] ' +
  // The sink: the face drops onto its base. No movement under prefers-reduced-motion; the pressed face only darkens
  // (a darker face colour per variant, not a filter: a filter and a transform on one element can drop text when painted).
  'motion-safe:transition-[transform,box-shadow] motion-safe:duration-75 motion-safe:active:translate-y-1 motion-safe:active:shadow-none ' +
  'disabled:cursor-not-allowed disabled:border-line disabled:bg-[#ece0c8] disabled:text-ink-soft disabled:shadow-none ' +
  'motion-safe:disabled:translate-y-1';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant: Variant;
  /** Shows a coin and this number after the label. */
  price?: number;
  /** Why the button is disabled; shown right below it while disabled. */
  reason?: string;
  /** Fill the width of its container (the reason line follows). */
  block?: boolean;
  /** Sizes and places the button (width, flex, margin): it goes on the wrapper, and the button fills the wrapper. */
  className?: string;
  children?: ReactNode;
};

/** Chunky game button. With a price and a text label, its accessible name is "<label> (<price> Xu)" unless aria-label is given. */
export function Button({ variant, price, reason, block = false, className = '', children, type = 'button', ...rest }: ButtonProps) {
  const reasonId = useId();
  const showReason = Boolean(rest.disabled && reason);
  const describedBy = [rest['aria-describedby'], showReason ? reasonId : undefined].filter(Boolean).join(' ') || undefined;
  const ariaLabel = rest['aria-label'] ?? (price !== undefined && typeof children === 'string' ? `${children} (${price} Xu)` : undefined);
  return (
    <span className={`${block ? 'flex w-full' : 'inline-flex max-w-full'} flex-col items-stretch gap-1 ${className}`}>
      <button {...rest} type={type} aria-label={ariaLabel} aria-describedby={describedBy} className={`${BASE} ${VARIANTS[variant]} w-full`}>
        {children}
        {price !== undefined && (
          <span aria-hidden="true" className="inline-flex items-center gap-1 rounded-full bg-white/55 py-0.5 pl-1 pr-2 font-body text-base font-bold tabular-nums">
            <CoinIcon size={20} />
            {price}
          </span>
        )}
      </button>
      {showReason && (
        <span id={reasonId} className="w-0 min-w-full break-words px-1 text-center font-body text-sm font-bold text-ink-soft">{reason}</span>
      )}
    </span>
  );
}
