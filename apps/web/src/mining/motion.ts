import type { MineMotion, MotionKind } from './manifest';

/** True when the player asked the system for less motion. */
export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Seconds for the cart of Mỏ sắt to run out to the far end and back. */
export const CART_PERIOD_S = 9;

/**
 * Where the cart is along its run at `seconds`: 0 at the first end, 1 at the far end, back to 0 after a period.
 * A raised cosine, so the cart slows to a stop at each end instead of bouncing.
 */
export function cartOffset(seconds: number, period = CART_PERIOD_S): number {
  if (seconds === 0) return 0;
  return (1 - Math.cos((2 * Math.PI * seconds) / period)) / 2;
}

const frac = (x: number) => x - Math.floor(x);

/**
 * Where a moving part of a mine is at `seconds` (manifest.ts MineMotion): for slide and loop the fraction of the
 * way from `a` to `b`, for spin and sway the angle in radians about the axis from `a` to `b`. Pure.
 */
export function motionValue(kind: MotionKind, seconds: number, m: Pick<MineMotion, 'period' | 'phase' | 'angle'>): number {
  const phase = m.phase ?? 0;
  const turns = seconds / m.period + phase;
  switch (kind) {
    case 'slide':
      return cartOffset(seconds + phase * m.period, m.period);
    case 'loop':
      return frac(turns);
    case 'spin':
      return 2 * Math.PI * frac(turns);
    case 'sway':
      return (m.angle ?? 0) * Math.sin(2 * Math.PI * turns);
  }
}
