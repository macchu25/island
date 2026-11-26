import type { CSSProperties } from 'react';

/** Room pictures of the market (art/blender/rooms/market.py). Paths are written out in full so the assets test can check them. */
export const MARKET_ART = {
  backdrop: '/assets/rooms/market/backdrop.webp',
  band: '/assets/rooms/market/band.webp',
  crate: '/assets/rooms/market/crate.webp',
  slip: '/assets/rooms/market/slip.webp',
  curtain: '/assets/rooms/market/curtain.webp',
  coin: '/assets/rooms/market/coin.webp',
  hourglass: '/assets/rooms/market/hourglass.webp',
} as const;

export interface StallArt {
  awning: string;
  keeper: string | null;
  /** The awning colour; the booth wall is a light tint of it. */
  colour: string;
  /** Evens out how much of its 384 px frame each keeper fills (they were framed one by one). */
  keeperFit: CSSProperties;
}

const STALLS: Record<string, StallArt> = {
  food: {
    awning: '/assets/rooms/market/awning-food.webp',
    keeper: '/assets/rooms/market/keeper-food.webp',
    colour: '#ffa6cf',
    keeperFit: { transform: 'translateY(4%) scale(1)' },
  },
  factory: {
    awning: '/assets/rooms/market/awning-factory.webp',
    keeper: '/assets/rooms/market/keeper-factory.webp',
    colour: '#ffc59a',
    keeperFit: { transform: 'translateY(6%) scale(0.98)' },
  },
  city: {
    awning: '/assets/rooms/market/awning-city.webp',
    keeper: '/assets/rooms/market/keeper-city.webp',
    colour: '#86e6cc',
    keeperFit: { transform: 'translateY(8%) scale(1.12)' },
  },
  tech: {
    awning: '/assets/rooms/market/awning-tech.webp',
    keeper: '/assets/rooms/market/keeper-tech.webp',
    colour: '#c7b3ff',
    keeperFit: { transform: 'translateY(24%) scale(1.14)' },
  },
};

/** A stall id the art does not know gets the food awning and no keeper. */
export function stallArt(id: string): StallArt {
  return STALLS[id] ?? { ...STALLS.food!, keeper: null };
}
