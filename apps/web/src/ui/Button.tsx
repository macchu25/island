import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CoinIcon } from './Coin';

type Variant = 'primary' | 'buy' | 'ghost';

/* Each variant sets the plate colour, the label colour and the hover glow (tokens.css .hud-btn--*). */
const VARIANTS: Record<Variant, string> = {
  primary: 'hud-btn--primary',
  buy: 'hud-btn--buy',
  ghost: 'hud-btn--ghost',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant: Variant;
  /** Shows a hex coin and this number after the label. */
  price?: number;
  /** Why the button is disabled; shown right below it while disabled. */
  reason?: string;
  /** Fill the width of its container (the reason line follows). */
  block?: boolean;
  /** Sizes and places the button (width, flex, margin): it goes on the wrapper, and the button fills the wrapper. */
  className?: string;
  children?: ReactNode;
};

/**
 * Cut-corner game button: cyan (primary), lime (buy) or outlined (ghost); a locked button is a hatched plate with its
 * reason below. With a price and a text label, its accessible name is "<label> (<price> Xu)" unless aria-label is given.
 */
export function Button({ variant, price, reason, block = false, className = '', children, type = 'button', ...rest }: ButtonProps) {
  const reasonId = useId();
  const showReason = Boolean(rest.disabled && reason);
  const describedBy = [rest['aria-describedby'], showReason ? reasonId : undefined].filter(Boolean).join(' ') || undefined;
  const ariaLabel = rest['aria-label'] ?? (price !== undefined && typeof children === 'string' ? `${children} (${price} Xu)` : undefined);
  return (
    <span className={`${block ? 'flex w-full' : 'inline-flex max-w-full'} flex-col items-stretch gap-1.5 ${className}`}>
      <button {...rest} type={type} aria-label={ariaLabel} aria-describedby={describedBy} className={`hud-btn ${VARIANTS[variant]} w-full`}>
        {children}
        {price !== undefined && (
          <span aria-hidden="true" className="hud-price text-[0.95rem]">
            <CoinIcon size={16} />
            {price}
          </span>
        )}
      </button>
      {showReason && (
        <span id={reasonId} className="hud-reason w-0 min-w-full break-words px-1 text-center font-body text-sm text-fg-soft">{reason}</span>
      )}
    </span>
  );
}
