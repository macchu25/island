import type { CSSProperties } from 'react';

/**
 * Room pictures of the market: the painted sci-fi night-market scene (backdrop from 640 px, band on phones) and the
 * keepers (Blender renders, art/blender/rooms/market.py). Paths are written out in full so the assets test can check them.
 */
export const MARKET_ART = {
  backdrop: '/assets/rooms/market/backdrop.webp',
  band: '/assets/rooms/market/band.webp',
} as const;

/** How long an order stays open and how long a stall waits for the next one (packages/content/data/buyers.yaml).
 * Display only: they set how full the time rings are; the server decides when an order really ends. */
export const ORDER_LIFETIME_MS = 14_400_000;
export const ORDER_COOLDOWN_MS = 1_800_000;

export interface StallArt {
  keeper: string | null;
  /**
   * Places the keeper in its square frame so its feet meet the pedestal (the 384 px renders were framed one by one).
   * Size and offset only, no transform: the keeper carries a glow filter (paint rule R4).
   */
  keeperFit: CSSProperties;
}

const fit = (size: number, top: number): CSSProperties => ({
  width: `${size}%`, height: `${size}%`, left: `${(100 - size) / 2}%`, top: `${top}%`,
});

const STALLS: Record<string, StallArt> = {
  food: { keeper: '/assets/rooms/market/keeper-food.webp', keeperFit: fit(104, 1) },
  factory: { keeper: '/assets/rooms/market/keeper-factory.webp', keeperFit: fit(96, 4) },
  city: { keeper: '/assets/rooms/market/keeper-city.webp', keeperFit: fit(112, -4) },
  tech: { keeper: '/assets/rooms/market/keeper-tech.webp', keeperFit: fit(116, 17) },
};

/** A stall id the art does not know gets no keeper. */
export function stallArt(id: string): StallArt {
  return STALLS[id] ?? { keeper: null, keeperFit: {} };
}
