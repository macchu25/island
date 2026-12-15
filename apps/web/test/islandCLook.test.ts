import { DirectionalLight, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_LIMITS, centred, HOME_FRAME, resizePlan } from '../src/island/camera';
import { dirFrom, FLAT_SEA, HOME_FOG, HOME_SHADOW_BOX, ISLAND_CENTRE, shoreTop, SUN } from '../src/island/c/look';
import { LAYOUT } from '../src/island/layout';

const { cx, cz, rx, rz } = LAYOUT.island;
/** The desktop shapes: 16:9 at three sizes, 21:9, 16:10, 4:3 and 5:4. */
const SCREENS = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1080], [1440, 900], [1024, 768], [1280, 1024]] as const;
/** The game camera's far plane (LabScreen). */
const CAMERA_FAR = 640;
/** Linear fog's share at a distance from the camera. */
const fogAt = (d: number) => Math.min(1, Math.max(0, (d - HOME_FOG.near) / (HOME_FOG.far - HOME_FOG.near)));

describe('the home fog and sea at the zoom-out limit (fixed distances, 64 x 52 island)', () => {
  it('keeps the far shore and the highest peak under 6 % fog on every desktop shape, target at the island centre', () => {
    // The worst shape is 5:4 (5.6 %): the zoom-out limit follows the plot furthest from the centre, the dock at x -56.2.
    const peak = LAYOUT.peaks.reduce((a, b) => (b.h > a.h ? b : a));
    for (const [w, h] of SCREENS) {
      const d = resizePlan(w / h, 45, [], true).maxDistance;
      expect(d, `${w}x${h}`).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
      const cam = new Vector3(...centred(d, cx, HOME_FRAME.groundY!(cx, cz), cz).position);
      expect(fogAt(cam.distanceTo(new Vector3(cx, 0, cz - rz))), `${w}x${h} far shore`).toBeLessThan(0.06);
      expect(fogAt(cam.distanceTo(new Vector3(peak.x, peak.h, peak.z))), `${w}x${h} peak`).toBeLessThan(0.06);
    }
  });

  it('fogs the sea out before its edge and before the far plane', () => {
    expect(HOME_FOG.far).toBeLessThan(CAMERA_FAR);
    expect(FLAT_SEA.radius).toBeGreaterThan(HOME_FOG.far - rz);
  });
});

describe('the home shadow box (fitted to the island)', () => {
  /** The real three.js shadow camera of a sun placed as SunLight places it. */
  function shadowMatrix() {
    const light = new DirectionalLight();
    const target = new Object3D();
    target.position.copy(ISLAND_CENTRE);
    light.target = target;
    light.position.copy(ISLAND_CENTRE).addScaledVector(dirFrom(SUN.azimuth, SUN.elevation), HOME_SHADOW_BOX.distance);
    const { left, right, top, bottom, near, far } = HOME_SHADOW_BOX;
    Object.assign(light.shadow.camera, { left, right, top, bottom, near, far });
    light.shadow.camera.updateProjectionMatrix();
    light.updateMatrixWorld();
    target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    return light.shadow.matrix;
  }

  it('holds the whole island in its box and between near and far: the shore from the sea floor to its highest land, every peak 4 above its top', () => {
    const m = shadowMatrix();
    const pts: Vector3[] = LAYOUT.peaks.map((p) => new Vector3(p.x, p.h + 4, p.z));
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      for (const y of [-1.25, shoreTop()]) pts.push(new Vector3(cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz));
    }
    for (const p of pts) {
      // The shadow matrix maps the box to 0..1 on every axis.
      const n = p.clone().applyMatrix4(m);
      for (const v of [n.x, n.y, n.z]) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(1);
      }
    }
  });

  it('is much smaller than the mining box scaled by the radii (162 x 117): a 4096 map gives over 35 texels a unit', () => {
    const w = HOME_SHADOW_BOX.right - HOME_SHADOW_BOX.left;
    const h = HOME_SHADOW_BOX.top - HOME_SHADOW_BOX.bottom;
    expect(w).toBeLessThan(76 * (rx / 30));
    expect(h).toBeLessThan(54 * (rz / 24));
    expect(4096 / Math.max(w, h)).toBeGreaterThan(35);
    expect(HOME_SHADOW_BOX.near).toBeGreaterThan(0);
  });
});
