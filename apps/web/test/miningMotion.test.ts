import { describe, expect, it } from 'vitest';
import type { MineMotion } from '../src/mining/manifest';
import { CART_PERIOD_S, cartOffset, motionValue } from '../src/mining/motion';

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

describe('the motion of a mine part', () => {
  const m = (over: Partial<MineMotion> = {}): MineMotion => ({ node: 'x', kind: 'slide', a: [0, 0, 0], b: [1, 0, 0], period: 4, ...over });

  it('slide: 0 at t 0, 1 at half a period, back to 0 after one, never jumps', () => {
    const s = m();
    expect(motionValue('slide', 0, s)).toBe(0);
    expect(motionValue('slide', 2, s)).toBeCloseTo(1, 6);
    expect(motionValue('slide', 4, s)).toBeCloseTo(0, 6);
    for (let t = 0; t < 8; t += 0.05) expect(Math.abs(motionValue('slide', t + 0.001, s) - motionValue('slide', t, s))).toBeLessThan(0.01);
  });

  it('loop: rises from 0 towards 1 over a period, then wraps to 0', () => {
    const s = m({ kind: 'loop' });
    expect(motionValue('loop', 0, s)).toBe(0);
    expect(motionValue('loop', 1, s)).toBeCloseTo(0.25, 6);
    expect(motionValue('loop', 3.99, s)).toBeCloseTo(0.9975, 6);
    expect(motionValue('loop', 4, s)).toBeCloseTo(0, 6);
    for (let t = 0.01; t < 3.9; t += 0.1) expect(motionValue('loop', t + 0.05, s)).toBeGreaterThan(motionValue('loop', t, s));
  });

  it('spin: a full turn (2π radians) over one period', () => {
    const s = m({ kind: 'spin' });
    expect(motionValue('spin', 0, s)).toBe(0);
    expect(motionValue('spin', 1, s)).toBeCloseTo(Math.PI / 2, 6);
    expect(motionValue('spin', 4 - 1e-6, s)).toBeCloseTo(2 * Math.PI, 4);
  });

  it('sway: 0 at t 0, never past ±angle, reaches it a quarter period in', () => {
    const s = m({ kind: 'sway', angle: 0.22 });
    expect(motionValue('sway', 0, s)).toBe(0);
    expect(motionValue('sway', 1, s)).toBeCloseTo(0.22, 6);
    expect(motionValue('sway', 3, s)).toBeCloseTo(-0.22, 6);
    for (let t = 0; t < 8; t += 0.07) expect(Math.abs(motionValue('sway', t, s))).toBeLessThanOrEqual(0.22 + 1e-9);
  });

  it('phase shifts each kind by that fraction of a period', () => {
    for (const kind of ['slide', 'loop', 'spin', 'sway'] as const) {
      const base = m({ kind, angle: 0.3 });
      const shifted = m({ kind, angle: 0.3, phase: 0.25 });
      expect(motionValue(kind, 0.5, shifted), kind).toBeCloseTo(motionValue(kind, 1.5, base), 6);
    }
  });
});
