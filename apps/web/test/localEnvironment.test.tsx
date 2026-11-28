import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act, useEffect } from 'react';
import { expect, it, vi } from 'vitest';

/* drei's Environment bakes on mount (frames=1): count mounts and renders of a stand-in. */
const env = { mounts: 0, renders: 0 };
vi.mock('@react-three/drei', () => ({
  Environment: () => {
    env.renders += 1;
    useEffect(() => { env.mounts += 1; }, []);
    return null;
  },
  Lightformer: () => null,
}));

import { LocalEnvironment } from '../src/three/LocalEnvironment';

let canvas: HTMLCanvasElement | null = null;
function Grab() {
  canvas = useThree((s) => s.gl.domElement);
  return null;
}
/** The island scene in short: a parent that re-renders with a new prop and renders the environment. */
function Scene({ tick }: { tick: number }) {
  return (
    <>
      <group name={`tick-${tick}`} />
      <Grab />
      <LocalEnvironment />
    </>
  );
}

it('bakes once on mount, not on a parent re-render, and once more per restored WebGL context', async () => {
  env.mounts = 0;
  env.renders = 0;
  const r = await ReactThreeTestRenderer.create(<Scene tick={0} />);
  expect(env.mounts).toBe(1);
  const renders = env.renders;
  await r.update(<Scene tick={1} />);
  await r.update(<Scene tick={2} />);
  expect(env.mounts, 'a parent re-render does not remount (re-bake) the environment').toBe(1);
  expect(env.renders, 'nor re-render it').toBe(renders);
  await act(async () => { canvas!.dispatchEvent(new Event('webglcontextrestored')); });
  expect(env.mounts, 'one remount per restore').toBe(2);
  await act(async () => { canvas!.dispatchEvent(new Event('webglcontextrestored')); });
  expect(env.mounts).toBe(3);
  await r.update(<Scene tick={3} />);
  expect(env.mounts).toBe(3);
  await r.unmount();
});
