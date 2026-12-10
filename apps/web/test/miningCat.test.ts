import { describe, expect, it } from 'vitest';
import { CAT_REST_S, CAT_SPEED, CAT_STRIDE, catPose, catPeriod, legSwing, restPose, track } from '../src/mining/cat';

// An L: 4 along +z (rising 1), then 3 along +x (level).
const route = track([[0, 0, 0], [0, 1, 4], [3, 1, 4]]);

describe('the cat\'s track', () => {
  it('measures the route and gives the point and heading at a distance along it', () => {
    expect(route.length).toBeCloseTo(7, 6);
    expect(route.at(0)).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(route.at(2).y).toBeCloseTo(0.5, 6);
    expect(route.at(2).yaw).toBeCloseTo(0, 6);                    // along +z
    expect(route.at(5.5).x).toBeCloseTo(1.5, 6);
    expect(route.at(5.5).yaw).toBeCloseTo(Math.PI / 2, 6);        // along +x
    expect(route.at(99)).toMatchObject({ x: 3, y: 1, z: 4 });     // clamped to the ends
    expect(route.at(-1)).toMatchObject({ x: 0, y: 0, z: 0 });
  });

  it('turns through a corner over a short stretch, not in one frame', () => {
    const before = route.at(3.8).yaw;
    const after = route.at(4.2).yaw;
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(after);
    expect(after).toBeLessThan(Math.PI / 2);
  });

  it('refuses a route of fewer than two points', () => {
    expect(() => track([[0, 0, 0]])).toThrow();
  });
});

describe('where the cat is at a time', () => {
  const out = route.length / CAT_SPEED;      // seconds to walk one way

  it('walks out at its speed, rests at the far end, walks back, rests at the start, and starts over', () => {
    const a = catPose(route, out / 2);
    expect(Math.hypot(a.x - route.at(3.5).x, a.z - route.at(3.5).z)).toBeLessThan(1e-6);
    expect(a.moving).toBe(1);
    expect(a.sit).toBe(0);

    const far = catPose(route, out + CAT_REST_S / 2);
    expect(far).toMatchObject({ x: 3, y: 1, z: 4, moving: 0 });
    expect(far.sit).toBe(1);

    const back = catPose(route, out + CAT_REST_S + out / 2);
    expect(Math.hypot(back.x - a.x, back.z - a.z)).toBeLessThan(1e-6);
    expect(Math.abs(Math.abs(back.yaw - a.yaw) - Math.PI)).toBeLessThan(1e-6);   // facing the other way

    const home = catPose(route, 2 * out + CAT_REST_S + CAT_REST_S / 2);
    expect(home).toMatchObject({ x: 0, y: 0, z: 0, moving: 0 });

    expect(catPeriod(route)).toBeCloseTo(2 * (out + CAT_REST_S), 6);
    const later = catPose(route, out / 3 + catPeriod(route));
    const first = catPose(route, out / 3);
    expect(later.x).toBeCloseTo(first.x, 6);
    expect(later.z).toBeCloseTo(first.z, 6);
  });

  it('the legs fade in and out at the ends of a walk, and the cat sits down and gets up over about a second', () => {
    expect(catPose(route, 0.1).moving).toBeGreaterThan(0);
    expect(catPose(route, 0.1).moving).toBeLessThan(1);
    expect(catPose(route, out - 0.1).moving).toBeLessThan(1);
    const down = catPose(route, out + 0.3).sit;
    expect(down).toBeGreaterThan(0);
    expect(down).toBeLessThan(1);
    const up = catPose(route, out + CAT_REST_S - 0.3).sit;
    expect(up).toBeGreaterThan(0);
    expect(up).toBeLessThan(1);
  });

  it('turns round while it rests: at the end of the rest it faces the way back', () => {
    const start = catPose(route, out + 0.01).yaw;
    const end = catPose(route, out + CAT_REST_S - 0.01).yaw;
    expect(Math.abs(Math.abs(end - start) - Math.PI)).toBeLessThan(0.05);
  });

  it('the stride follows the ground covered, so the feet do not slide', () => {
    const p1 = catPose(route, 1);
    const p2 = catPose(route, 2);
    expect(p2.stride - p1.stride).toBeCloseTo((CAT_SPEED * 1 * 2 * Math.PI) / CAT_STRIDE, 6);
  });

  it('with reduced motion it sits at the start of the route', () => {
    expect(restPose(route)).toMatchObject({ x: 0, y: 0, z: 0, moving: 0, sit: 1 });
  });
});

describe('the gait', () => {
  it('moves the legs in diagonal pairs, and not at all while the cat stands', () => {
    const g = legSwing(0.7, 1);
    expect(g.fl).toBeCloseTo(g.br, 6);
    expect(g.fr).toBeCloseTo(g.bl, 6);
    expect(g.fl).toBeCloseTo(-g.fr, 6);
    expect(Math.abs(g.fl)).toBeGreaterThan(0.1);
    expect(legSwing(0.7, 0)).toEqual({ fl: 0, fr: 0, bl: 0, br: 0 });
  });
});
