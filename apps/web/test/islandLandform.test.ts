import { DirectionalLight, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_CLEARANCE, CAMERA_LIMITS, cameraFloor, centred, fitDistance, HOME_FRAME, layoutFrame, resizePlan, START_POLAR, startView, type CameraFrame, type View } from '../src/island/camera';
import { dirFrom, homeFog, homeShadowBox, levelAt, shoreTop, SUN } from '../src/island/c/look';
import { layoutGround, smoothGround, TARGET_SMOOTH_WIDTH } from '../src/island/ground';
import { LAYOUT, type IslandLayout } from '../src/island/layout';

/** The seven desktop shapes: 16:9 at three sizes, 21:9, 16:10, 4:3, 5:4. */
const SCREENS = [[1280, 720], [1600, 900], [1920, 1080], [2560, 1080], [1440, 900], [1024, 768], [1280, 1024]] as const;
const FOV = 45;

/**
 * The landform the owner asked for, made from LAYOUT's own plots and peaks (no fixed positions): the town (the start
 * buildings but the market) at 4, the market at 0.8, the habitats raised in proportion so the highest stands at 16,
 * the peaks scaled so the highest is 32.
 */
function landform(src: IslandLayout = LAYOUT): IslandLayout {
  const hab = Math.max(...Object.values(src.habitats).map((h) => h.y));
  const peak = Math.max(...src.peaks.map((p) => p.h));
  const buildings = Object.fromEntries(
    Object.entries(src.buildings).map(([id, b]) => [id, { ...b, y: id === 'market' ? 0.8 : src.start.includes(id) ? 4 : b.y }]),
  ) as IslandLayout['buildings'];
  // Only ever raise: a layout that already stands this high (the round 5 draft) keeps its own heights.
  const habitats = Object.fromEntries(Object.entries(src.habitats).map(([id, h]) => [id, { ...h, y: h.y * Math.max(1, 16 / hab) }])) as IslandLayout['habitats'];
  return { ...src, buildings, habitats, peaks: src.peaks.map((p) => ({ ...p, h: p.h * Math.max(1, 32 / peak) })) };
}
const LAYOUTS: [string, IslandLayout][] = [['LAYOUT', LAYOUT], ['landform', landform()]];

function ndc(v: View, aspect: number, pts: Vector3[]) {
  const cam = new PerspectiveCamera(FOV, aspect, 0.1, 500);
  cam.position.set(...v.position);
  cam.lookAt(new Vector3(...v.target));
  cam.updateMatrixWorld();
  return pts.map((p) => p.clone().project(cam));
}
const dist = (v: View) => new Vector3(...v.position).distanceTo(new Vector3(...v.target));

describe('the layout ground (the camera target before a terrain grid)', () => {
  it('is exact on every plot and lies between the plot heights elsewhere', () => {
    for (const [name, L] of LAYOUTS) {
      const g = layoutGround(L);
      const plots = [...Object.values(L.buildings), ...Object.values(L.habitats)];
      for (const p of plots) expect(g(p.x, p.z), name).toBeCloseTo(p.y, 2);
      const lo = Math.min(...plots.map((p) => p.y));
      const hi = Math.max(...plots.map((p) => p.y));
      for (let x = -50; x <= 50; x += 7) for (let z = -50; z <= 40; z += 7) {
        expect(g(x, z)).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(g(x, z)).toBeLessThanOrEqual(hi + 1e-9);
      }
    }
  });
});

describe('start view and zoom-out on raised land', () => {
  it('aims the start view at the ground under its target, at the start tilt', () => {
    for (const [name, L] of LAYOUTS) {
      const frame = layoutFrame(L);
      const v = startView(16 / 9, FOV, [], frame);
      expect(v.target[1], name).toBeCloseTo(frame.groundY!(v.target[0], v.target[2]), 9);
      expect(v.position[1] - v.target[1]).toBeCloseTo(Math.cos(START_POLAR) * dist(v), 9);
    }
  });

  it('frames every start plot on all seven shapes, also with the town at 4 and the market at 0.8', () => {
    for (const [name, L] of LAYOUTS) {
      const frame = layoutFrame(L);
      for (const [w, h] of SCREENS) {
        const v = startView(w / h, FOV, [], frame);
        expect(dist(v), `${name} ${w}x${h}`).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
        for (const n of ndc(v, w / h, frame.start!)) {
          expect(Math.abs(n.x), `${name} ${w}x${h}`).toBeLessThanOrEqual(0.921);
          expect(Math.abs(n.y), `${name} ${w}x${h}`).toBeLessThanOrEqual(0.921);
        }
      }
    }
  });

  it('a start view aimed at height 0 would sit lower than the raised town: the fit uses the real ground', () => {
    const frame = layoutFrame(landform());
    const v = startView(16 / 9, FOV, [], frame);
    expect(v.target[1]).toBeGreaterThan(2);
  });

  it('the zoom-out limit shows every plot from the island centre within the 140 cap on all seven shapes', () => {
    for (const [name, L] of LAYOUTS) {
      const frame = layoutFrame(L);
      const { cx, cz } = L.island;
      for (const [w, h] of SCREENS) {
        const whole = fitDistance(w / h, FOV, START_POLAR, frame);
        expect(whole, `${name} ${w}x${h} needs ${whole.toFixed(1)}`).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
        const plan = resizePlan(w / h, FOV, [], true, frame);
        const v = centred(plan.maxDistance, cx, frame.groundY!(cx, cz), cz);
        for (const n of ndc(v, w / h, frame.points)) expect(Math.max(Math.abs(n.x), Math.abs(n.y)), `${name} ${w}x${h}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

/** A 61 x 21 grid, step 2, with a wall 4 high across x = 0 (flat 0 to the west, flat 4 to the east). */
function wallGrid() {
  const nx = 61;
  const nz = 21;
  const x0 = -60;
  const y: number[] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) y.push(x0 + i * 2 >= 0 ? 4 : 0);
  return { x0, z0: -20, step: 2, nx, nz, y };
}

describe('the camera target over a wall (smoothed ground)', () => {
  const g = smoothGround(wallGrid());

  it('turns a 4 high wall into a ramp about TARGET_SMOOTH_WIDTH wide: no step, at most 1 up per unit', () => {
    let maxSlope = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = -20; x <= 20; x += 0.25) {
      const a = g(x, 0);
      maxSlope = Math.max(maxSlope, Math.abs(g(x + 0.25, 0) - a) / 0.25);
      if (a > 0.04 && lo === Infinity) lo = x;
      if (a < 3.96) hi = x;
    }
    expect(maxSlope).toBeLessThanOrEqual(1);
    expect(hi - lo).toBeGreaterThanOrEqual(TARGET_SMOOTH_WIDTH - 1);
    expect(hi - lo).toBeLessThanOrEqual(TARGET_SMOOTH_WIDTH + 4);
  });

  it('keeps flat land flat: far from the wall it is the exact height', () => {
    expect(g(-30, 0)).toBeCloseTo(0, 9);
    expect(g(30, 0)).toBeCloseTo(4, 9);
  });

  it('a pan of half a unit across the wall moves the target up at most 0.5', () => {
    for (let x = -10; x <= 10; x += 0.5) expect(Math.abs(g(x + 0.5, 0) - g(x, 0))).toBeLessThanOrEqual(0.5);
  });
});

describe('the camera above the land', () => {
  it('its floor is CAMERA_CLEARANCE above the exact land (landY), else above groundY, else above 0', () => {
    const exact: CameraFrame = { ...HOME_FRAME, groundY: () => 2, landY: (x) => (x > 0 ? 9 : 1) };
    expect(cameraFloor(exact, 5, 0)).toBe(9 + CAMERA_CLEARANCE);
    expect(cameraFloor(exact, -5, 0)).toBe(1 + CAMERA_CLEARANCE);
    expect(cameraFloor({ ...HOME_FRAME, groundY: () => 3 }, 0, 0)).toBe(3 + CAMERA_CLEARANCE);
    expect(cameraFloor({ island: LAYOUT.island, points: [] }, 0, 0)).toBe(CAMERA_CLEARANCE);
  });
});

describe('shadow box and fog fitted to the landform', () => {
  function shadowMatrix(L: IslandLayout) {
    const box = homeShadowBox(L);
    const centre = new Vector3(L.island.cx, 0, L.island.cz);
    const light = new DirectionalLight();
    const target = new Object3D();
    target.position.copy(centre);
    light.target = target;
    light.position.copy(centre).addScaledVector(dirFrom(SUN.azimuth, SUN.elevation), box.distance);
    Object.assign(light.shadow.camera, { left: box.left, right: box.right, top: box.top, bottom: box.bottom, near: box.near, far: box.far });
    light.shadow.camera.updateProjectionMatrix();
    light.updateMatrixWorld();
    target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    return light.shadow.matrix;
  }

  it('levels: a point north of edge line i stands at heights[i + 1]; the north coast at the top level raises the shore', () => {
    const { cx, cz, rx, rz } = LAYOUT.island;
    const levels = {
      heights: [0.8, 4, 8],
      edges: [
        [[cx - 2 * rx, cz + 10, 1], [cx + 2 * rx, cz + 10, 1]],
        [[cx - 2 * rx, cz - 20, 1], [cx + 2 * rx, cz - 20, 1]],
      ] as [number, number, number][][],
    };
    expect(levelAt({ levels }, cx, cz + 30)).toBe(0.8);
    expect(levelAt({ levels }, cx, cz)).toBe(4);
    expect(levelAt({ levels }, cx, cz - 40)).toBe(8);
    expect(levelAt({}, cx, cz)).toBe(0);
    expect(shoreTop({ ...LAYOUT, peaks: [], levels })).toBeGreaterThanOrEqual(8);
    // A crest point of the range at the outline counts too.
    expect(shoreTop({ ...LAYOUT, peaks: [], ridge: [[cx, cz - rz, 21]] })).toBeGreaterThanOrEqual(21);
  });

  it('the shore reaches as high as the highest plot or peak flank at the outline', () => {
    expect(shoreTop(landform())).toBeGreaterThanOrEqual(shoreTop(LAYOUT));
    expect(shoreTop(LAYOUT)).toBeGreaterThan(0);
  });

  it('holds the shore from the sea floor to the shore top, every peak and every plot with its roofs', () => {
    for (const [name, L] of LAYOUTS) {
      const m = shadowMatrix(L);
      const { cx, cz, rx, rz } = L.island;
      const top = shoreTop(L);
      const pts: Vector3[] = L.peaks.map((p) => new Vector3(p.x, p.h + 4, p.z));
      for (const p of [...Object.values(L.buildings), ...Object.values(L.habitats)]) pts.push(new Vector3(p.x, p.y + 5, p.z));
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        for (const y of [-1.25, top + 4]) pts.push(new Vector3(cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz));
      }
      for (const p of pts) {
        const n = p.clone().applyMatrix4(m);
        for (const v of [n.x, n.y, n.z]) {
          expect(v, name).toBeGreaterThan(0);
          expect(v, name).toBeLessThan(1);
        }
      }
    }
  });

  it('keeps the far shore and every peak top under 6 % fog at the zoom-out cap with the target at the centre', () => {
    for (const [name, L] of LAYOUTS) {
      const fog = homeFog(L);
      const at = (d: number) => Math.min(1, Math.max(0, (d - fog.near) / (fog.far - fog.near)));
      const { cx, cz, rz } = L.island;
      const frame = layoutFrame(L);
      const cam = new Vector3(...centred(CAMERA_LIMITS.maxDistance, cx, frame.groundY!(cx, cz), cz).position);
      expect(at(cam.distanceTo(new Vector3(cx, shoreTop(L), cz - rz))), name).toBeLessThan(0.06);
      for (const p of L.peaks) expect(at(cam.distanceTo(new Vector3(p.x, p.h, p.z))), `${name} ${p.name}`).toBeLessThan(0.06);
      expect(fog.near).toBeGreaterThan(100);
    }
  });
});
