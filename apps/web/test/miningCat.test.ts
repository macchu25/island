import { describe, expect, it } from 'vitest';
import {
  CAT_DUTY, CAT_LANE, CAT_REST_S, CAT_SPEED, CAT_STRIDE, LEGS, catBody, catClock, catPeriod, catPose, footAt, gaitOf, loop, restPose,
  type CatFrame, type Leg, type RoutePoint,
} from '../src/mining/cat';

const straight: RoutePoint[] = [[0, 0.5, 0], [0, 0.5, 10], [0, 0.5, 20]];
const bent: RoutePoint[] = [[0, 0, 0], [0, 0, 6], [2, 0.3, 9], [6, 0.6, 10], [12, 0.6, 10]];
/** Shoulders 0.3 ahead of the cat's centre, hips 0.33 behind; the feet 0.24 and 0.27 to each side. */
const frame: CatFrame = { front: 0.3, back: 0.33, halfFront: 0.24, halfBack: 0.27 };
const CAP = Math.PI * CAT_LANE;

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

  it('walks to the far stop, lies down, walks on to the near stop, lies down: one round is one loop', () => {
    const T = catPeriod(l);
    expect(catClock(l, 0)).toEqual({ distance: 0, speed: 0, rest: 0 });
    const far = catClock(l, T / 2 - CAT_REST_S / 2);
    expect(far.distance).toBeCloseTo(l.stop, 9);
    expect(far.speed).toBe(0);
    expect(far.rest).toBe(1);
    expect(catClock(l, T).distance).toBeCloseTo(l.length, 9);
    expect(catClock(l, T + 3).distance).toBeGreaterThan(l.length);       // the next round goes on from there
  });

  it('never jumps: it gathers speed, holds it, and slows to each stop', () => {
    const T = catPeriod(l);
    const dt = 0.02;
    let top = 0;
    for (let t = 0; t < 2 * T; t += dt) {
      const [a, b] = [catClock(l, t), catClock(l, t + dt)];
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
  const g = gaitOf(l);
  const swinging = (phase: number) => LEGS.filter((leg) => footAt(l, frame, leg, g.distance(phase)).swing > 0);

  it('is a four-beat walk: back left, front left, back right, front right lift one after another, a quarter cycle apart', () => {
    // A foot is in the air for the last (1 - CAT_DUTY) of its cycle; the middle of each leg's swing:
    expect(swinging(5.9)).toEqual(['bl']);
    expect(swinging(5.65)).toEqual(['fl']);
    expect(swinging(5.4)).toEqual(['br']);
    expect(swinging(5.15)).toEqual(['fr']);
  });

  it('keeps at least three feet on the ground, and all four at a whole cycle', () => {
    for (let p = 3; p < 5; p += 0.01) expect(swinging(p).length).toBeLessThanOrEqual(1);
    expect(swinging(4)).toEqual([]);
    expect(CAT_DUTY).toBeGreaterThan(0.75);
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
    const gs = gaitOf(s);
    const at = (p: number) => footAt(s, frame, 'bl', gs.distance(p));
    const [from, mid, to] = [at(6.5), at(6.9), at(7.2)];
    expect(mid.swing).toBeCloseTo(0.5, 6);
    expect(mid.lift).toBeCloseTo(1, 6);
    expect(mid.z).toBeCloseTo((from.z + to.z) / 2, 6);
    expect(to.z - from.z).toBeCloseTo(s.stop / gs.cycles[0], 6);       // one stride ahead
    expect(at(6.82).lift).toBeGreaterThan(0);
    expect(at(6.82).lift).toBeLessThan(mid.lift);
  });

  it('a foot is planted where its hip will be in the middle of its time on the ground', () => {
    const s = loop(straight);
    const gs = gaitOf(s);
    for (const [leg, side, along, half] of [['bl', 1, -frame.back, frame.halfBack], ['fr', -1, frame.front, frame.halfFront]] as const) {
      const p = 9 - { bl: 0, fl: 0.25, br: 0.5, fr: 0.75 }[leg] + CAT_DUTY / 2;            // the middle of the leg's stance
      const d = gs.distance(p);
      const [f, b] = [footAt(s, frame, leg, d), catBody(s, frame, d)];
      expect(f.swing).toBe(0);
      expect(f.z).toBeCloseTo(b.z + along, 6);
      expect(f.x).toBeCloseTo(b.x + side * half, 6);       // the left is +x on the way out
    }
  });
});

describe('the cat\'s body', () => {
  it('lies along the loop from its hips to its shoulders', () => {
    const s = loop(straight);
    const b = catBody(s, frame, CAP + 8);
    expect(b.x).toBeCloseTo(-CAT_LANE, 3);
    expect(b.y).toBeCloseTo(0.5, 9);
    expect(b.yaw).toBeCloseTo(0, 3);
    expect(b.pitch).toBeCloseTo(0, 9);
    expect(b.bend).toBeCloseTo(0, 3);
  });

  it('pitches with a slope and bends through a turn', () => {
    const hill = loop([[0, 0, 0], [0, 2, 20]]);
    const up = catBody(hill, frame, CAP + 8);
    expect(up.pitch).toBeCloseTo(Math.atan(0.1), 2);           // nose up on the way up
    expect(catBody(hill, frame, hill.stop + CAP + 8).pitch).toBeCloseTo(-Math.atan(0.1), 2);
    const s = loop(straight);
    const turning = catBody(s, frame, s.stop + CAP / 2);
    expect(Math.abs(turning.bend)).toBeGreaterThan(0.5);
  });
});

describe('the cat at a time', () => {
  const l = loop(straight);

  it('walking: the pose is the clock\'s place on the loop, at full swing once it is up to speed', () => {
    const p = catPose(l, frame, 6);
    const c = catClock(l, 6);
    expect(p.moving).toBeCloseTo(1, 6);
    expect(p.rest).toBe(0);
    expect(p.body).toEqual(catBody(l, frame, c.distance));
    for (const leg of LEGS) expect(p.feet[leg]).toEqual(footAt(l, frame, leg, c.distance));
    expect(p.phase).toBeCloseTo(gaitOf(l).phase(c.distance), 9);
  });

  it('at a stop it lies down on four planted feet and stays where it is', () => {
    const T = catPeriod(l);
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

  it('with reduced motion it lies at the near stop', () => {
    const p = restPose(l, frame);
    expect(p.rest).toBe(1);
    expect(p.moving).toBe(0);
    expect(p.body).toEqual(catBody(l, frame, 0));
    for (const leg of LEGS) expect(p.feet[leg].swing).toBe(0);
  });
});
