import type { ReactNode } from 'react';

const SIZES = { sm: 'hud-hex--sm', md: '', lg: 'hud-hex--lg' } as const;
const TONES = { accent: '', muted: 'hud-hex--muted', alert: 'hud-hex--alert' } as const;

/**
 * A hexagon frame round an item picture: a lit rim and a dark well; the picture is cropped to the hexagon.
 * Sizes: sm 40 × 44 px (an ingredient), md 52 × 58 px, lg 92 × 102 px (the item a card is about).
 * Tones: accent rim, muted (steel: locked or idle), alert (magenta: something is missing).
 */
export function HexFrame({ children, size = 'md', tone = 'accent' }: {
  children: ReactNode;
  size?: keyof typeof SIZES;
  tone?: keyof typeof TONES;
}) {
  return (
    <span className={['hud-hex', SIZES[size], TONES[tone]].filter(Boolean).join(' ')}>
      <span className="hud-hex-in">{children}</span>
    </span>
  );
}
