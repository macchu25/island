import { describe, expect, it } from 'vitest';
import {
  CAT_DUTY, CAT_LANE, CAT_REST_S, CAT_SPEED, CAT_STRIDE, LEGS, catBody, catClock, catPeriod, catPose, footAt, gaitOf, loop, standPose, strideOf, stretch,
  type CatFrame, type Leg, type RoutePoint,
} from '../src/mining/cat';

const straight: RoutePoint[] = [[0, 0.5, 0], [0, 0.5, 10], [0, 0.5, 20]];
const bent: RoutePoint[] = [[0, 0, 0], [0, 0, 6], [2, 0.3, 9], [6, 0.6, 10], [12, 0.6, 10]];
/** The cat walks upright: its feet stand 0.15 to each side of its middle. */
const frame: CatFrame = { half: 0.15, pace: 1 };
const CAP = Math.PI * CAT_LANE;

describe('a stretch of the route', () => {
  it('is the part of the route between two shares of its length, with its ends cut where they fall', () => {
    expect(stretch(straight, 0.25, 0.75)).toEqual([[0, 0.5, 5], [0, 0.5, 10], [0, 0.5, 15]]);
    expect(stretch(straight, 0, 1)).toEqual(straight);
    expect(stretch(straight, 0.5, 1)).toEqual([[0, 0.5, 10], [0, 0.5, 20]]);
  });

  it('takes the heights of the ground at its ends, and measures along the ground', () => {
    const cut = stretch([[0, 0, 0], [0, 2, 20], [10, 2, 20]], 0.25, 0.5);
    expect(cut[0]![1]).toBeCloseTo(0.75, 9);
    expect(cut[0]![2]).toBeCloseTo(7.5, 9);
    expect(cut[1]![1]).toBeCloseTo(1.5, 9);
    expect(cut).toHaveLength(2);
  });

  it('two stretches with a gap between their shares do not touch', () => {
    const [a, b] = [stretch(bent, 0, 0.45), stretch(bent, 0.55, 1)];
    const [end, start] = [a[a.length - 1]!, b[0]!];
    expect(Math.hypot(start[0] - end[0], start[2] - end[2])).toBeGreaterThan(1);
  });

  it('needs a part with some length', () => {
    expect(() => stretch(straight, 0.5, 0.5)).toThrow(/share/);
    expect(() => stretch(straight, -0.1, 0.5)).toThrow(/share/);
  });
});

describe('the cat\'s loop', () => {
  it('goes out on the right of the route, turns round the far end in a half circle, and comes back on the other side', () => {
    const l = loop(straight);
    expect(l.length).toBeGreaterThan(40 + 2 * CAP - 0.05);
    expect(l.length).toBeLessThanOrEqual(40 + 2 * CAP + 1e-9);
    expect(l.stop).toBeCloseTo(l.length / 2, 6);
    const out = l.at(CAP * 0.98 + 5);                    // past the near half circle, on the way out
    expect(out.x).toBeCloseTo(-CAT_LANE, 3);             // looking along +z, the right is -x
    expect(out.y).toBe(0.5);
    expect(out.yaw).toBeCloseTo(0, 3);
    const back = l.at(l.stop + CAP + 5);
    expect(back.x).toBeCloseTo(CAT_LANE, 3);
    expect(Math.abs(back.yaw)).toBeCloseTo(Math.PI, 3);
    const tip = l.at(l.stop + CAP / 2);                  // the far point of the far half circle
    expect(tip.z).toBeGreaterThan(20 + CAT_LANE * 0.9);
    expect(tip.x).toBeCloseTo(0, 2);
  });

  it('is closed: a distance past its length is the same place', () => {
    const l = loop(bent);
    for (const d of [0, 1.7, l.stop, l.length - 0.3]) {
      const [a, b] = [l.at(d), l.at(d + l.length)];
      expect(b.x).toBeCloseTo(a.x, 9);
      expect(b.z).toBeCloseTo(a.z, 9);
      expect(Math.cos(b.yaw - a.yaw)).toBeCloseTo(1, 9);
    }
    expect(l.at(-1).x).toBeCloseTo(l.at(l.length - 1).x, 9);
  });

  it('needs two points', () => {
    expect(() => loop([[0, 0, 0]])).toThrow(/two points/);
  });
});

describe('the cat\'s clock', () => {
  const l = loop(straight);

  it('walks to the far stop, is busy there, walks on to the near stop, is busy there: one round is one loop', () => {
    const T = catPeriod(l, frame);
    expect(catClock(l, frame, 0)).toEqual({ distance: 0, speed: 0, rest: 0 });
    const far = catClock(l, frame, T / 2 - CAT_REST_S / 2);
    expect(far.distance).toBeCloseTo(l.stop, 9);
    expect(far.speed).toBe(0);
    expect(far.rest).toBe(1);
    expect(catClock(l, frame, T).distance).toBeCloseTo(l.length, 9);
    expect(catClock(l, frame, T + 3).distance).toBeGreaterThan(l.length);       // the next round goes on from there
  });

  it('never jumps: it gathers speed, holds it, and slows to each stop', () => {
    const T = catPeriod(l, frame);
    const dt = 0.02;
    let top = 0;
    for (let t = 0; t < 2 * T; t += dt) {
      const [a, b] = [catClock(l, frame, t), catClock(l, frame, t + dt)];
      expect(b.distance - a.distance).toBeGreaterThanOrEqual(-1e-9);
      expect(b.distance - a.distance).toBeLessThanOrEqual(CAT_SPEED * dt + 1e-9);
      expect(Math.abs(b.speed - a.speed)).toBeLessThan(0.03);
      expect(Math.abs(b.rest - a.rest)).toBeLessThan(0.05);
      if (a.rest > 0) expect(a.speed).toBe(0);
      top = Math.max(top, a.speed);
    }
    expect(top).toBeCloseTo(CAT_SPEED, 6);
  });
});

describe('the cat\'s walk', () => {
  const l = loop(bent);
  const g = gaitOf(l, frame);
  const swinging = (phase: number) => LEGS.filter((leg) => footAt(l, frame, leg, g.distance(phase)).swing > 0);

  it('is a walk on two feet: the left and the right lift in turn, half a cycle apart', () => {
    // A foot is in the air for the last (1 - CAT_DUTY) of its cycle; the middle of each leg's swing:
    expect(swinging(5.8)).toEqual(['l']);
    expect(swinging(5.3)).toEqual(['r']);
  });

  it('always has a foot on the ground, and both between two steps and at a whole cycle', () => {
    for (let p = 3; p < 5; p += 0.01) expect(swinging(p).length).toBeLessThanOrEqual(1);
    expect(swinging(4)).toEqual([]);
    expect(swinging(4.55)).toEqual([]);
    expect(CAT_DUTY).toBeGreaterThan(0.5);
  });

  it('takes whole step cycles between the stops, close to the cat\'s stride', () => {
    expect(Number.isInteger(g.cycles[0])).toBe(true);
    expect(Number.isInteger(g.cycles[1])).toBe(true);
    expect(g.phase(l.stop)).toBeCloseTo(g.cycles[0], 9);
    expect(g.phase(l.length)).toBeCloseTo(g.cycles[0] + g.cycles[1], 9);
    expect(l.stop / g.cycles[0]).toBeCloseTo(CAT_STRIDE, 1);
    for (const p of [0.3, 7.25, g.cycles[0] + 2.6, g.cycles[0] + g.cycles[1] + 1.1]) expect(g.phase(g.distance(p))).toBeCloseTo(p, 9);
  });

  it('a foot on the ground does not slide, on the straight and through the turns', () => {
    const last = new Map<Leg, { cycle: number; x: number; y: number; z: number }>();
    let held = 0;
    for (let d = 0; d < l.length; d += 0.013) {
      for (const leg of LEGS) {
        const f = footAt(l, frame, leg, d);
        const before = last.get(leg);
        if (f.swing === 0 && before && before.cycle === f.cycle) {
          expect(Math.hypot(f.x - before.x, f.y - before.y, f.z - before.z)).toBeLessThan(1e-9);
          expect(f.lift).toBe(0);
          held += 1;
        }
        if (f.swing === 0) last.set(leg, { cycle: f.cycle, x: f.x, y: f.y, z: f.z });
        else last.delete(leg);
      }
    }
    expect(held).toBeGreaterThan(1000);
  });

  it('a foot in the air travels from its last place to its next, highest in the middle', () => {
    const s = loop(straight);
    const gs = gaitOf(s, frame);
    const at = (p: number) => footAt(s, frame, 'l', gs.distance(p));
    const [from, mid, to] = [at(6.5), at(6.8), at(7.1)];
    expect(mid.swing).toBeCloseTo(0.5, 6);
    expect(mid.lift).toBeCloseTo(1, 6);
    expect(mid.z).toBeCloseTo((from.z + to.z) / 2, 6);
    expect(to.z - from.z).toBeCloseTo(s.stop / gs.cycles[0], 6);       // one stride ahead
    expect(at(6.7).lift).toBeGreaterThan(0);
    expect(at(6.7).lift).toBeLessThan(mid.lift);
  });

  it('a foot is planted beside where the body will be in the middle of its time on the ground', () => {
    const s = loop(straight);
    const gs = gaitOf(s, frame);
    for (const [leg, side, lands] of [['l', 1, 0], ['r', -1, 0.5]] as const) {
      const d = gs.distance(9 - lands + CAT_DUTY / 2);                  // the middle of the leg's stance
      const [f, b] = [footAt(s, frame, leg, d), catBody(s, d)];
      expect(f.swing).toBe(0);
      expect(f.z).toBeCloseTo(b.z, 6);
      expect(f.x).toBeCloseTo(b.x + side * frame.half, 6);              // the left is +x on the way out
    }
  });
});

describe('a cat on shorter legs', () => {
  const l = loop(straight);
  /** Legs half as long as the ones the walk was tuned on. */
  const small: CatFrame = { half: 0.15, pace: 0.5 };

  it('takes steps as much shorter as its legs are', () => {
    const [g, tuned] = [gaitOf(l, small), gaitOf(l, frame)];
    expect(l.stop / g.cycles[0]).toBeCloseTo(CAT_STRIDE * 0.5, 1);
    expect(g.cycles[0] / tuned.cycles[0]).toBeCloseTo(2, 1);
    expect(g.phase(l.stop)).toBeCloseTo(g.cycles[0], 9);
  });

  it('walks slower by the same share: its steps keep the rhythm of the tuned walk, they do not come quicker', () => {
    let top = 0;
    for (let t = 0; t < catPeriod(l, small); t += 0.05) top = Math.max(top, catClock(l, small, t).speed);
    expect(top).toBeCloseTo(CAT_SPEED * 0.5, 6);
    expect(top / strideOf(small)).toBeCloseTo(CAT_SPEED / CAT_STRIDE, 6);     // step cycles a second: the same
    expect(catPeriod(l, small)).toBeGreaterThan(catPeriod(l, frame));
    expect(catPose(l, small, 6).moving).toBe(1);                           // a full walk is its own full speed
  });

  it('its feet still do not slide, and each still lifts in turn', () => {
    const g = gaitOf(l, small);
    const last = new Map<Leg, { cycle: number; x: number; z: number }>();
    let [held, lifted] = [0, 0];
    for (let d = 1; d < l.stop - 1; d += 0.007) {
      const up = LEGS.filter((leg) => footAt(l, small, leg, d).swing > 0);
      expect(up.length).toBeLessThanOrEqual(1);
      lifted += up.length;
      for (const leg of LEGS) {
        const f = footAt(l, small, leg, d);
        const was = last.get(leg);
        if (f.swing === 0 && was && was.cycle === f.cycle) {
          expect(Math.hypot(f.x - was.x, f.z - was.z)).toBeLessThan(1e-9);
          held += 1;
        }
        if (f.swing === 0) last.set(leg, { cycle: f.cycle, x: f.x, z: f.z });
        else last.delete(leg);
      }
    }
    expect(held).toBeGreaterThan(500);
    expect(lifted).toBeGreaterThan(200);
    expect(g.cycles[0]).toBeGreaterThan(10);
  });
});

describe('the cat\'s body', () => {
  it('stands on the loop and faces along it', () => {
    const s = loop(straight);
    const b = catBody(s, CAP + 8);
    expect(b.x).toBeCloseTo(-CAT_LANE, 3);
    expect(b.y).toBeCloseTo(0.5, 9);
    expect(b.yaw).toBeCloseTo(0, 3);
    expect(b.slope).toBeCloseTo(0, 9);
  });

  it('knows the slope it walks on: up on the way up, down on the way back', () => {
    const hill = loop([[0, 0, 0], [0, 2, 20]]);
    expect(catBody(hill, CAP + 8).slope).toBeCloseTo(Math.atan(0.1), 2);
    expect(catBody(hill, hill.stop + CAP + 8).slope).toBeCloseTo(-Math.atan(0.1), 2);
  });
});

describe('the cat at a time', () => {
  const l = loop(straight);

  it('walking: the pose is the clock\'s place on the loop, at full swing once it is up to speed', () => {
    const p = catPose(l, frame, 6);
    const c = catClock(l, frame, 6);
    expect(p.moving).toBeCloseTo(1, 6);
    expect(p.rest).toBe(0);
    expect(p.body).toEqual(catBody(l, c.distance));
    for (const leg of LEGS) expect(p.feet[leg]).toEqual(footAt(l, frame, leg, c.distance));
    expect(p.phase).toBeCloseTo(gaitOf(l, frame).phase(c.distance), 9);
  });

  it('at a stop it is busy on two planted feet and stays where it is', () => {
    const T = catPeriod(l, frame);
    const [a, b] = [catPose(l, frame, T / 2 - CAT_REST_S + 1), catPose(l, frame, T / 2 - 1)];
    for (const p of [a, b]) {
      expect(p.moving).toBe(0);
      expect(p.rest).toBeGreaterThan(0);
      for (const leg of LEGS) {
        expect(p.feet[leg].swing).toBe(0);
        expect(p.feet[leg].lift).toBe(0);
      }
    }
    expect(b.body).toEqual(a.body);
    expect(b.feet).toEqual(a.feet);
    expect(catPose(l, frame, T / 2 - CAT_REST_S / 2).rest).toBe(1);
  });
});

describe('the cat standing for its picture', () => {
  it('stands square: where it is put, facing ahead, its feet side by side under it, neither walking nor busy, at ease', () => {
    const p = standPose(frame);
    expect(p.body).toMatchObject({ x: 0, y: 0, z: 0, yaw: 0, slope: 0 });
    expect(p.feet.l).toMatchObject({ x: frame.half, y: 0, z: 0, lift: 0, swing: 0 });
    expect(p.feet.r).toMatchObject({ x: -frame.half, y: 0, z: 0, lift: 0, swing: 0 });
    expect([p.moving, p.rest, p.ease]).toEqual([0, 0, 1]);
  });

  it('on its route a cat is never at ease: walking or busy', () => {
    const l = loop(straight);
    expect(catPose(l, frame, 6).ease ?? 0).toBe(0);
    expect(catPose(l, frame, catPeriod(l, frame) / 2 - 3).ease ?? 0).toBe(0);
  });
});
