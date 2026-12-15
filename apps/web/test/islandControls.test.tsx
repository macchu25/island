import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Vector3, type PerspectiveCamera } from 'three';
import { CAMERA_CLEARANCE, CAMERA_LIMITS, HOME_FRAME, resizePlan, summitPoints, type CameraFrame } from '../src/island/camera';
import { FOCUS_DISTANCE, IslandControls, type CameraFocus } from '../src/island/IslandControls';
import { miningFrame } from '../src/mining/frame';
import { MINING_LAYOUT } from '../src/mining/layout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Controls = { dispose: () => void; connect: (el: unknown) => void };

describe('island camera controls', () => {
  it('a re-render of the scene (a level change, a refetch) never disconnects the controls, so a drag in progress keeps its pointerup', async () => {
    let controls: Controls | null = null;
    let rerender: () => void = () => {};
    function Grab() {
      controls = useThree((s) => s.controls) as unknown as Controls | null;
      return null;
    }
    function Scene() {
      const [n, setN] = useState(0);
      rerender = () => setN((x) => x + 1);
      return (
        <>
          <IslandControls key="c" avoid={undefined} />
          <Grab />
          <group name={`render-${n}`} />
        </>
      );
    }
    await ReactThreeTestRenderer.create(<Scene />);
    expect(controls).not.toBeNull();
    // drei's MapControls disposes (removes every listener, also the document pointerup of a drag in progress) and
    // connects again whenever its onStart / onChange props change identity.
    const dispose = vi.spyOn(controls!, 'dispose');
    const connect = vi.spyOn(controls!, 'connect');
    for (let i = 0; i < 3; i++) await act(async () => rerender());
    expect(dispose).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  type Orbit = { target: { x: number; y: number; z: number }; maxDistance: number; enableDamping: boolean; update(): void };
  async function mount(node: (focus: CameraFocus | null) => React.ReactNode) {
    let orbit: Orbit | null = null;
    let cam: { fov: number; position: { x: number; y: number; z: number; distanceTo(v: unknown): number } } | null = null;
    let setFocus: (f: CameraFocus | null) => void = () => {};
    function Grab() {
      orbit = useThree((s) => s.controls) as unknown as Orbit | null;
      cam = useThree((s) => s.camera) as unknown as typeof cam;
      return null;
    }
    function Scene() {
      const [focus, set] = useState<CameraFocus | null>(null);
      setFocus = set;
      return (
        <>
          {node(focus)}
          <Grab />
        </>
      );
    }
    await ReactThreeTestRenderer.create(<Scene />, { width: 1280, height: 720 });
    return { orbit: () => orbit!, cam: () => cam!, focus: (f: CameraFocus) => act(async () => setFocus(f)) };
  }

  it('with a frame, the first view and the zoom-out limit are those of that frame', async () => {
    const frame = miningFrame(MINING_LAYOUT);
    const isl = frame.island;
    const m = await mount(() => <IslandControls frame={frame} />);
    const t = m.orbit().target;
    expect(((t.x - isl.cx) / (isl.rx * CAMERA_LIMITS.targetFraction)) ** 2 + ((t.z - isl.cz) / (isl.rz * CAMERA_LIMITS.targetFraction)) ** 2).toBeLessThanOrEqual(1 + 1e-9);
    const home = await mount(() => <IslandControls />);
    // Each zoom-out limit is its own frame's (the 1280 x 720 canvas, no HUD): the two islands differ in size.
    const limit = (f: CameraFrame) => resizePlan(1280 / 720, m.cam().fov, [], true, f).maxDistance;
    expect(m.orbit().maxDistance).toBeCloseTo(limit(frame), 6);
    expect(home.orbit().maxDistance).toBeCloseTo(limit(HOME_FRAME), 6);
    // The two islands may need about the same limit, so a home frame spread 1.4 times wider proves the frame is used.
    const { cx, cz, rx, rz } = HOME_FRAME.island;
    const spread = (p: Vector3) => new Vector3(cx + (p.x - cx) * 1.4, p.y, cz + (p.z - cz) * 1.4);
    const wide: CameraFrame = { ...HOME_FRAME, island: { cx, cz, rx: rx * 1.4, rz: rz * 1.4 }, points: HOME_FRAME.points.map(spread), start: HOME_FRAME.start?.map(spread) };
    const far = await mount(() => <IslandControls frame={wide} />);
    expect(far.orbit().maxDistance).toBeCloseTo(limit(wide), 6);
    expect(limit(wide) - limit(HOME_FRAME)).toBeGreaterThan(1);
  });

  it('zoomed out to the limit, the camera looks near the island centre, so every mountain top is on screen', async () => {
    const m = await mount(() => <IslandControls />);
    const c = m.orbit() as unknown as { target: Vector3; maxDistance: number; update(): void; dispatchEvent(e: { type: string }): void };
    const cam = m.cam() as unknown as PerspectiveCamera;
    expect(Math.hypot(c.target.x - HOME_FRAME.island.cx, c.target.z - HOME_FRAME.island.cz)).toBeGreaterThan(5);
    // What a wheel does: the target stays, the camera goes back along the view line as far as it may.
    await act(async () => {
      cam.position.sub(c.target).setLength(1000).add(c.target);
      c.update();
      c.dispatchEvent({ type: 'change' });
      c.update();
    });
    const { cx, cz, rx, rz } = HOME_FRAME.island;
    expect(cam.position.distanceTo(c.target)).toBeCloseTo(c.maxDistance, 3);
    expect(Math.hypot((c.target.x - cx) / rx, (c.target.z - cz) / rz)).toBeLessThanOrEqual(0.101);
    cam.updateMatrixWorld();
    for (const t of summitPoints()) {
      const n = t.project(cam);
      expect(Math.max(Math.abs(n.x), Math.abs(n.y))).toBeLessThanOrEqual(1);
    }
  });

  it('a new focus moves the target there, keeps the view angle and comes no farther than FOCUS_DISTANCE', async () => {
    const frame = miningFrame(MINING_LAYOUT);
    const m = await mount((focus) => <IslandControls frame={frame} focus={focus} />);
    const before = { ...m.orbit().target };
    const c0 = m.cam().position;
    const polar0 = Math.atan2(Math.hypot(c0.x - before.x, c0.z - before.z), c0.y - before.y);
    await m.focus({ x: 14, z: 2, key: 1 });
    const t = m.orbit().target;
    expect([t.x, t.y, t.z]).toEqual([14, 0, 2]);
    const c1 = m.cam().position;
    expect(Math.atan2(Math.hypot(c1.x - t.x, c1.z - t.z), c1.y - t.y)).toBeCloseTo(polar0, 5);
    expect(Math.hypot(c1.x - t.x, c1.y - t.y, c1.z - t.z)).toBeLessThanOrEqual(FOCUS_DISTANCE + 1e-6);
    // The same key again does nothing; a new key moves again.
    await m.focus({ x: -6, z: -10, key: 2 });
    expect([m.orbit().target.x, m.orbit().target.z]).toEqual([-6, -10]);
  });

  it('on an island with heights the camera looks at the ground, not at height 0: a focus keeps its view and distance', async () => {
    const { island, points } = miningFrame(MINING_LAYOUT);
    const m = await mount((focus) => <IslandControls frame={{ island, points, groundY: (x) => (x < 0 ? 4 : 1) }} focus={focus} />);
    const before = { ...m.cam().position };
    const t0 = { ...m.orbit().target };
    await m.focus({ x: -6, z: -10, key: 1, keepDistance: true });
    expect([m.orbit().target.x, m.orbit().target.y, m.orbit().target.z]).toEqual([-6, 4, -10]);
    // The camera keeps its offset from the target: it rises with the ground instead of sinking into it.
    expect(m.cam().position.y - m.orbit().target.y).toBeCloseTo(before.y - t0.y, 5);
    await m.focus({ x: 14, z: 2, key: 2, keepDistance: true });
    expect(m.orbit().target.y).toBe(1);
  });

  it('a focus stops the glide a drag left behind: the camera rests on the focus point', async () => {
    const { island, points } = miningFrame(MINING_LAYOUT);
    const m = await mount((focus) => <IslandControls frame={{ island, points }} focus={focus} />);
    // The controls keep the rest of a drag inside; an update with damping off applies and clears it. The focus must
    // run one such update before it places the camera (the browser test "a trip row in the HUD" shows the effect).
    const c = m.orbit();
    const damping: boolean[] = [];
    const update = c.update.bind(c);
    c.update = () => {
      damping.push(c.enableDamping);
      update();
    };
    await m.focus({ x: -6, z: -10, key: 1, keepDistance: true });
    expect(damping).toContain(false);
    expect(c.enableDamping).toBe(true);
    for (let i = 0; i < 30; i++) c.update();
    expect(c.target.x).toBeCloseTo(-6, 5);
    expect(c.target.z).toBeCloseTo(-10, 5);
  });

  it('on the mining island a focus at the zoom-out limit still pans all the way to its mine, at the same distance', async () => {
    const frame = miningFrame(MINING_LAYOUT);
    const m = await mount((focus) => <IslandControls frame={frame} focus={focus} />);
    const c = m.orbit() as unknown as { target: Vector3; maxDistance: number; update(): void; dispatchEvent(e: { type: string }): void };
    const cam = m.cam() as unknown as PerspectiveCamera;
    await act(async () => {
      cam.position.sub(c.target).setLength(1000).add(c.target);
      c.update();
      c.dispatchEvent({ type: 'change' });
    });
    const { x, z } = MINING_LAYOUT.sites.copper!;
    await m.focus({ x, z, key: 1, keepDistance: true });
    c.dispatchEvent({ type: 'change' });
    expect(c.target.x).toBeCloseTo(x, 6);
    expect(c.target.z).toBeCloseTo(z, 6);
    expect(cam.position.distanceTo(c.target)).toBeCloseTo(c.maxDistance, 3);
  });

  it('a focus that keeps the distance only pans: the player keeps their zoom', async () => {
    // The whole island as the start view (no start set): the camera then starts farther than FOCUS_DISTANCE.
    const { island, points } = miningFrame(MINING_LAYOUT);
    const frame = { island, points };
    const m = await mount((focus) => <IslandControls frame={frame} focus={focus} />);
    const t0 = m.orbit().target;
    const c0 = m.cam().position;
    const d0 = Math.hypot(c0.x - t0.x, c0.y - t0.y, c0.z - t0.z);
    expect(d0).toBeGreaterThan(FOCUS_DISTANCE);
    await m.focus({ x: 14, z: 2, key: 1, keepDistance: true });
    const t = m.orbit().target;
    const c1 = m.cam().position;
    expect([t.x, t.z]).toEqual([14, 2]);
    expect(Math.hypot(c1.x - t.x, c1.y - t.y, c1.z - t.z)).toBeCloseTo(d0, 5);
  });

  it('never puts the camera under the land: a hill behind the target lifts it CAMERA_CLEARANCE above the land below', async () => {
    // Flat ground for the target; south of z = 0 (where the camera stands, looking north) the land rises to 60.
    const { island, points } = miningFrame(MINING_LAYOUT);
    const hill = (_x: number, z: number) => (z > 0 ? 60 : 0);
    const m = await mount((focus) => <IslandControls frame={{ island, points, groundY: () => 0, landY: hill }} focus={focus} />);
    const above = () => m.cam().position.y - hill(m.cam().position.x, m.cam().position.z);
    expect(above()).toBeGreaterThanOrEqual(CAMERA_CLEARANCE - 1e-9);
    // Close in on a point near the hill: the camera keeps its clearance.
    await m.focus({ x: 0, z: -3, key: 1 });
    expect(above()).toBeGreaterThanOrEqual(CAMERA_CLEARANCE - 1e-9);
    // Every later change of the controls (a drag, a zoom, a turn) is lifted too.
    const c = m.orbit() as unknown as { update(): void; dispatchEvent(e: { type: string }): void };
    m.cam().position.y = -5;
    c.dispatchEvent({ type: 'change' });
    expect(above()).toBeGreaterThanOrEqual(CAMERA_CLEARANCE - 1e-9);
  });
});
