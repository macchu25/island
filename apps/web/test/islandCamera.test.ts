import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_LIMITS, HOME_FRAME, START_POLAR, centred, clampTarget, clampTargetInto, contentPoints, fitDistance, resizePlan, startView, SUMMIT_MIN, summitPoints, panFraction, type NdcRect, type View } from '../src/island/camera';
import { LAYOUT } from '../src/island/layout';

const { cx, cz, rx, rz } = LAYOUT.island;
const inEllipse = (x: number, z: number, f: number) => ((x - cx) / (rx * f)) ** 2 + ((z - cz) / (rz * f)) ** 2 <= 1 + 1e-9;

describe('CAMERA_LIMITS', () => {
  it('limits tilt to between a high oblique view and a top-down-ish one, never below the horizon', () => {
    expect(CAMERA_LIMITS).toEqual({ minPolar: 0.35, maxPolar: 1.1, minDistance: 7, maxDistance: 140, targetFraction: 0.85 });
    expect(CAMERA_LIMITS.maxPolar).toBeLessThan(Math.PI / 2);
    expect(START_POLAR).toBeGreaterThanOrEqual(CAMERA_LIMITS.minPolar);
    expect(START_POLAR).toBeLessThanOrEqual(CAMERA_LIMITS.maxPolar);
  });
});

describe('clampTarget', () => {
  it('keeps a target that is already on the island', () => {
    expect(clampTarget(0, 0)).toEqual({ x: 0, z: 0 });
    expect(clampTarget(-11, -2)).toEqual({ x: -11, z: -2 });
  });
  it('pulls a far-away target back onto the clamp ellipse edge', () => {
    for (const [x, z] of [[100, 0], [0, 100], [-80, -90], [30, 30]] as const) {
      const p = clampTarget(x, z);
      expect(inEllipse(p.x, p.z, CAMERA_LIMITS.targetFraction)).toBe(true);
      expect(inEllipse(p.x, p.z, CAMERA_LIMITS.targetFraction * 0.98)).toBe(false);
    }
  });
});

describe('the home frame', () => {
  it('rings every plot at its ground height; the start set is the plots of layout.start', () => {
    const all = [...Object.values(LAYOUT.buildings), ...Object.values(LAYOUT.habitats)];
    // 16 points at the ground and 16 at the top per plot, then the high summits' tops.
    expect(HOME_FRAME.points).toHaveLength(13 * 32 + summitPoints().length);
    expect(HOME_FRAME.start).toHaveLength(LAYOUT.start.length * 32);
    // The start view is the town and the spring beside it.
    expect([...LAYOUT.start].sort()).toEqual(['breeding', 'codex', 'extractor', 'market', 'spring']);
    // The gas plot (the highest habitat) is framed from its ground up to 1.8 above it (monsters and signs).
    const gas = LAYOUT.habitats.gas;
    const near = HOME_FRAME.points.filter((p) => Math.hypot(p.x - gas.x, p.z - gas.z) <= gas.r + 1e-9);
    expect(Math.min(...near.map((p) => p.y))).toBeCloseTo(gas.y, 10);
    expect(Math.max(...near.map((p) => p.y))).toBeCloseTo(gas.y + 1.8, 10);
    expect(all.every((p) => HOME_FRAME.points.some((q) => Math.abs(q.y - p.y) < 1e-9))).toBe(true);
    // The ground the layout promises (island C replaces it with its terrain's smoothed grid): exact on every plot.
    for (const p of all) expect(HOME_FRAME.groundY!(p.x, p.z)).toBeCloseTo(p.y, 2);
  });
});

describe('startView', () => {
  /** The bottom-left breeding panel (340 x 360 px) of a desktop screen, in NDC (y up). */
  const panelOn = (w: number, h: number): NdcRect => ({ x0: -1, y0: -1, x1: -1 + (2 * 340) / w, y1: -1 + (2 * 360) / h });
  /** The desktop shapes the round-4 brief names: 16:9 at three sizes and 21:9. */
  const SCREENS = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1080]] as const;

  it('shows every start plot on 16:9 and 21:9 screens, kept out of the HUD panel', () => {
    for (const [w, h] of SCREENS) {
      const panel = panelOn(w, h);
      const v = startView(w / h, 45, [panel]);
      const dist = new Vector3(...v.position).distanceTo(new Vector3(...v.target));
      expect(dist).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
      expect(dist).toBeGreaterThanOrEqual(CAMERA_LIMITS.minDistance);
      for (const n of project(v, w / h, HOME_FRAME.start!)) {
        expect(Math.abs(n.x), `${w}x${h}`).toBeLessThanOrEqual(0.921);
        expect(Math.abs(n.y), `${w}x${h}`).toBeLessThanOrEqual(0.921);
        expect(n.x > panel.x0 && n.x < panel.x1 && n.y > panel.y0 && n.y < panel.y1, `${w}x${h} under the panel`).toBe(false);
      }
    }
  });

  it('frames the start plots tightly on desktop (monsters stay visible, not a tiny island in a big sea)', () => {
    const v = startView(1280 / 720, 45);
    const d = new Vector3(...v.position).distanceTo(new Vector3(...v.target));
    expect(d).toBeGreaterThan(20);
    expect(d).toBeLessThan(45);
    // The start view is a part of the island: the whole island would need the camera much farther away.
    expect(fitDistance(1280 / 720, 45, START_POLAR)).toBeGreaterThan(d * 1.3);
  });

  it('starts with the target inside the clamp area, near the town', () => {
    const v = startView(16 / 9, 45, [{ x0: -1, y0: -1, x1: -0.45, y1: 0 }]);
    expect(inEllipse(v.target[0], v.target[2], CAMERA_LIMITS.targetFraction)).toBe(true);
    const plain = startView(16 / 9, 45);
    expect(Math.hypot(plain.target[0] - LAYOUT.buildings.breeding.x, plain.target[2] - LAYOUT.buildings.breeding.z)).toBeLessThan(8);
  });
});

describe('resizePlan (runs on every viewport size change)', () => {
  it('the zoom-out limit shows all 13 plots from the island centre on every desktop shape (16:9, 21:9, 16:10, 4:3, 5:4), within the camera limit', () => {
    for (const [w, h] of [[1280, 720], [1600, 900], [1920, 1080], [2560, 1080], [1440, 900], [1024, 768], [1280, 1024]] as const) {
      const plan = resizePlan(w / h, 45, [], true);
      const start = startView(w / h, 45);
      expect(plan.maxDistance).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
      expect(plan.maxDistance).toBeGreaterThanOrEqual(new Vector3(...start.position).distanceTo(new Vector3(...start.target)) * 1.25);
      const whole = centred(plan.maxDistance, cx, HOME_FRAME.groundY!(cx, cz), cz);
      for (const n of project(whole, w / h, contentPoints())) {
        expect(Math.abs(n.x), `${w}x${h}`).toBeLessThanOrEqual(1);
        expect(Math.abs(n.y), `${w}x${h}`).toBeLessThanOrEqual(1);
      }
    }
  });
  it('the zoom-out limit shows the mountain tops higher than SUMMIT_MIN too; only 4:3 and 5:4 may lose them at the cap', () => {
    const tops = summitPoints();
    expect(tops).toHaveLength(LAYOUT.peaks.filter((k) => k.h > SUMMIT_MIN).length);
    expect(tops.length).toBeGreaterThan(0);
    for (const t of tops) expect(HOME_FRAME.points.some((p) => p.equals(t))).toBe(true);
    for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1080], [1440, 900], [1024, 768], [1280, 1024]] as const) {
      const plan = resizePlan(w / h, 45, [], true);
      if (plan.maxDistance >= CAMERA_LIMITS.maxDistance - 1e-9) {
        expect(w / h, `${w}x${h} reaches the cap`).toBeLessThan(1.4);
        continue;
      }
      const whole = centred(plan.maxDistance, cx, HOME_FRAME.groundY!(cx, cz), cz);
      for (const n of project(whole, w / h, tops)) {
        expect(Math.abs(n.x), `${w}x${h}`).toBeLessThanOrEqual(1);
        expect(Math.abs(n.y), `${w}x${h}`).toBeLessThanOrEqual(1);
      }
    }
  });
  it('re-applies the start view only before the first user input', () => {
    expect(resizePlan(16 / 9, 45, [], false).view).toEqual(startView(16 / 9, 45));
    expect(resizePlan(16 / 9, 45, [], true).view).toBeNull();
  });
});

function project(v: View, aspect: number, pts: Vector3[]) {
  const cam = new PerspectiveCamera(45, aspect, 0.1, 500);
  cam.position.set(...v.position);
  cam.lookAt(new Vector3(...v.target));
  cam.updateMatrixWorld();
  return pts.map((p) => p.clone().project(cam));
}

describe('clampTargetInto', () => {
  it('writes into the scratch object it is given (no allocation while panning)', () => {
    const out = { x: 0, z: 0 };
    expect(clampTargetInto(500, 0, out)).toBe(out);
    expect(out).toEqual(clampTarget(500, 0));
  });
});

describe('panFraction (the pan area shrinks towards the island centre near the zoom-out limit)', () => {
  it('is the full pan area up to 65 % of the limit, then shrinks evenly to a tenth of the island at the limit', () => {
    expect(panFraction(44.7, 118)).toBeCloseTo(CAMERA_LIMITS.targetFraction, 9);
    expect(panFraction(0.65 * 118, 118)).toBeCloseTo(CAMERA_LIMITS.targetFraction, 9);
    expect(panFraction(0.825 * 118, 118)).toBeCloseTo((CAMERA_LIMITS.targetFraction + 0.1) / 2, 9);
    expect(panFraction(118, 118)).toBeCloseTo(0.1, 9);
    expect(panFraction(119, 118)).toBeCloseTo(0.1, 9);
  });

  it('never moves the start view, on any desktop shape', () => {
    for (const a of [16 / 9, 64 / 27, 1.6, 4 / 3, 1.25]) {
      const { view, maxDistance } = resizePlan(a, 45, [], false);
      const [x, , z] = view!.target;
      const d = Math.hypot(...view!.position.map((p, i) => p - view!.target[i]!));
      const t = clampTargetInto(x, z, { x: 0, z: 0 }, LAYOUT.island, panFraction(d, maxDistance));
      expect(t.x).toBeCloseTo(x, 9);
      expect(t.z).toBeCloseTo(z, 9);
    }
  });
});
