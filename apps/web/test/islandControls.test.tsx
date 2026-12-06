import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CAMERA_LIMITS } from '../src/island/camera';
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

  type Orbit = { target: { x: number; y: number; z: number }; maxDistance: number };
  async function mount(node: (focus: CameraFocus | null) => React.ReactNode) {
    let orbit: Orbit | null = null;
    let cam: { position: { x: number; y: number; z: number; distanceTo(v: unknown): number } } | null = null;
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
    expect(m.orbit().maxDistance).toBeGreaterThan(home.orbit().maxDistance);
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
});
