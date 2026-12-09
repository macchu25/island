import { describe, expect, it } from 'vitest';
import { CART_PERIOD_S, cartOffset } from '../src/mining/motion';

describe('the cart run', () => {
  it('starts at the first end, is at the far end half a period later, and back after a period', () => {
    expect(cartOffset(0)).toBe(0);
    expect(cartOffset(CART_PERIOD_S / 2)).toBeCloseTo(1, 6);
    expect(cartOffset(CART_PERIOD_S)).toBeCloseTo(0, 6);
    expect(cartOffset(CART_PERIOD_S * 3.5)).toBeCloseTo(1, 6);
  });
  it('stays between the ends and never jumps', () => {
    for (let t = 0; t < CART_PERIOD_S * 2; t += 0.05) {
      const v = cartOffset(t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(cartOffset(t + 0.001) - v)).toBeLessThan(0.01);
    }
  });
  it('rests at each end: it is slower there than in the middle of the run', () => {
    const speed = (t: number) => Math.abs(cartOffset(t + 0.01) - cartOffset(t));
    expect(speed(0.02)).toBeLessThan(speed(CART_PERIOD_S / 4) / 4);
  });
});
