import type { ReactNode } from 'react';

/** A hexagon frame round an item picture: a lit rim and a dark well; the picture is cropped to the hexagon (52 × 58 px). */
export function HexFrame({ children }: { children: ReactNode }) {
  return <span className="hud-hex"><span className="hud-hex-in">{children}</span></span>;
}
