import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * One value of an instrument: a 48 px cut-corner chip with an indicator lamp. Picked (aria-pressed): the plate fills
 * with the room accent and the lamp turns from a hollow ring into a solid square, so the state reads without colour.
 * Locked (disabled): the kit's opaque hatch plate and a grey label, no lamp. A price inside (class hud-opt-price) is
 * lime on the plain plate and takes the label colour on a filled or locked one; a note (class hud-opt-note, for example
 * why the value is locked) goes on a second line, after the price. Styles: tokens.css .hud-opt.
 */
export function OptionChip({ pressed, children, className = '', type = 'button', ...rest }: {
  pressed: boolean;
  children: ReactNode;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children' | 'aria-pressed'>) {
  return (
    <button {...rest} type={type} aria-pressed={pressed} className={`hud-opt ${className}`.trim()}>
      {children}
    </button>
  );
}
