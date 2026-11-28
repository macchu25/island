import type { HTMLAttributes, ReactNode } from 'react';

/**
 * A control drawn as an instrument on a console: a small dark screen with the instrument's picture (decorative), its
 * label, and its option chips (OptionChip). The caller gives the group its role and name.
 * The instrument is its own size container: from 420 px wide the options sit right of the screen, under the label;
 * narrower, they take the full width under both. Styles: tokens.css .hud-instr.
 */
export function Instrument({ label, picture, children, className = '', ...rest }: {
  label: string;
  /** An inline SVG in the room's line language; it fills a 44 px square. */
  picture: ReactNode;
  children: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  return (
    <div className={`hud-instr ${className}`.trim()} {...rest}>
      <div className="hud-instr-in">
        <span aria-hidden="true" className="hud-instr-screen">{picture}</span>
        <span className="hud-instr-label">{label}</span>
        <div className="hud-instr-opts">{children}</div>
      </div>
    </div>
  );
}
