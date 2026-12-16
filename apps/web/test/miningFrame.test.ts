import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_LIMITS, clampTargetInto, HOME_FRAME, resizePlan, START_POLAR, startView, type View } from '../src/island/camera';
import { MINING_CENTRE, miningFrame } from '../src/mining/frame';
import { MINING_LAYOUT } from '../src/mining/layout';

const FOV = 45;
const frame = miningFrame(MINING_LAYOUT);
const isl = MINING_LAYOUT.island;

function ndc(view: View, aspect: number, p: Vector3) {
  const cam = new PerspectiveCamera(FOV, aspect, 0.1, 500);
  cam.position.set(...view.position);
  cam.lookAt(new Vector3(...view.target));
  cam.updateMatrixWorld();
  return p.clone().project(cam);
}

describe('mining camera frame', () => {
  it('has the mining ellipse and points around every site and the pier, at the site height', () => {
    expect(frame.island).toEqual(isl);
    const volcano = MINING_LAYOUT.sites.volcano!;
    expect(frame.points.some((p) => Math.abs(Math.hypot(p.x - volcano.x, p.z - volcano.z) - volcano.r) < 1e-6 && p.y === volcano.y)).toBe(true);
    expect(frame.points.some((p) => Math.abs(Math.hypot(p.x - MINING_LAYOUT.pier.x, p.z - MINING_LAYOUT.pier.z) - MINING_LAYOUT.pier.r) < 1e-6)).toBe(true);
    expect(MINING_CENTRE.toArray()).toEqual([isl.cx, 0, isl.cz]);
  });

  it('takes a top height per site: a tall shape is inside the frame', () => {
    const tall = miningFrame(MINING_LAYOUT, { volcano: 9 });
    expect(Math.max(...tall.points.map((p) => p.y))).toBe(MINING_LAYOUT.sites.volcano!.y + 9);
  });

  it('the start set is the pier and the mines of the near half; the whole set is every mine', () => {
    const near = Object.values(MINING_LAYOUT.sites).filter((s) => s.z > isl.cz);
    expect(near.length).toBeGreaterThanOrEqual(4);
    expect(frame.start).toHaveLength((near.length + 1) * 32);
    expect(frame.points).toHaveLength((Object.keys(MINING_LAYOUT.sites).length + 1) * 32);
    const volcano = MINING_LAYOUT.sites.volcano!;
    expect(frame.start!.some((p) => Math.hypot(p.x - volcano.x, p.z - volcano.z) < volcano.r + 1e-6)).toBe(false);
  });

  it('at the start view Mỏ sắt is at least as wide on screen as on the smaller island (205 px of 1600)', () => {
    const view = startView(16 / 9, FOV, [], frame);
    const iron = MINING_LAYOUT.sites.iron!;
    const left = ndc(view, 16 / 9, new Vector3(iron.x - iron.r, iron.y, iron.z));
    const right = ndc(view, 16 / 9, new Vector3(iron.x + iron.r, iron.y, iron.z));
    expect(((right.x - left.x) / 2) * 1600).toBeGreaterThanOrEqual(205);
  });

  it('zoomed out to the limit from the island centre, every mine is on screen', () => {
    const plan = resizePlan(16 / 9, FOV, [], false, frame);
    const d = plan.maxDistance;
    const whole: View = { position: [isl.cx, Math.cos(0.8) * d, isl.cz + Math.sin(0.8) * d], target: [isl.cx, 0, isl.cz] };
    for (const p of frame.points) {
      const n = ndc(whole, 16 / 9, p);
      expect(Math.abs(n.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(n.y)).toBeLessThanOrEqual(1);
    }
  });

  it('the start view shows every point of the start set on a 16:9 screen, with its target on the mining island', () => {
    const view = startView(16 / 9, FOV, [], frame);
    for (const p of frame.start!) {
      const n = ndc(view, 16 / 9, p);
      expect(Math.abs(n.x)).toBeLessThanOrEqual(0.921);
      expect(Math.abs(n.y)).toBeLessThanOrEqual(0.921);
    }
    const [tx, , tz] = view.target;
    expect(((tx - isl.cx) / (isl.rx * CAMERA_LIMITS.targetFraction)) ** 2 + ((tz - isl.cz) / (isl.rz * CAMERA_LIMITS.targetFraction)) ** 2).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('clamps a pan target onto the given ellipse', () => {
    const out = clampTargetInto(1000, 0, { x: 0, z: 0 }, isl);
    expect(out.x).toBeCloseTo(isl.cx + isl.rx * CAMERA_LIMITS.targetFraction);
    expect(out.z).toBeCloseTo(isl.cz);
  });

  it('the zoom-out limit follows the frame and never passes the camera limit', () => {
    const plan = resizePlan(16 / 9, FOV, [], false, frame);
    expect(plan.maxDistance).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
    // The limit is the mining island's own (the 64 x 52 home island needs a different one), and it shows every mining
    // frame point from the island centre.
    expect(Math.abs(plan.maxDistance - resizePlan(16 / 9, FOV, [], false).maxDistance)).toBeGreaterThan(1);
    const d = plan.maxDistance;
    const { cx, cz } = frame.island;
    const whole: View = { position: [cx, Math.cos(START_POLAR) * d, cz + Math.sin(START_POLAR) * d], target: [cx, 0, cz] };
    for (const p of frame.points) {
      const n = ndc(whole, 16 / 9, p);
      expect(Math.max(Math.abs(n.x), Math.abs(n.y))).toBeLessThanOrEqual(1);
    }
    expect(plan.view).not.toBeNull();
  });

  it('without a frame the home island is used, exactly as before', () => {
    expect(startView(16 / 9, FOV)).toEqual(startView(16 / 9, FOV, [], HOME_FRAME));
    expect(resizePlan(4 / 3, FOV, [], true)).toEqual(resizePlan(4 / 3, FOV, [], true, HOME_FRAME));
  });
});
