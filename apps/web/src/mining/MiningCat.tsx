import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import type { Group, Mesh, SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { e2eProbeEnabled } from '../island/E2EProbe';
import { BlobShadow } from '../island/IslandMonsters';
import { ModelBoundary } from '../monsters/ModelBoundary';
import { catPose, loop, restPose, type CatFrame, type RoutePoint } from './cat';
import { applyPose, readRig } from './catRig';
import { MINING_DIR } from './manifest';
import { prefersReducedMotion } from './motion';

export const CAT_URL = `${MINING_DIR}/cat.glb`;
/** The cat's size on the island: a fat cat about as tall as a working monster and wider, so it reads from the start view. */
export const CAT_SCALE = 1.5;

/**
 * With the test probe on, the cat's clock can stand at a time (screenshots, tests): `cat=<seconds>` in the address,
 * or `window.__catSeconds` set while the page runs (a strip of frames without reloading). Read once: the probe's
 * switch and the address do not change while the page lives.
 */
function pinnedClock(): (() => number | null) | null {
  if (!e2eProbeEnabled()) return null;
  const v = new URLSearchParams(window.location.search).get('cat');
  const fixed = v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
  return () => {
    const live = (window as { __catSeconds?: unknown }).__catSeconds;
    return typeof live === 'number' && Number.isFinite(live) ? live : fixed;
  };
}

/** Starts the file's download early, beside the terrain's, so the cat is there when the ground is. */
export function preloadCat(): void {
  (useGLTF as unknown as { preload?: (url: string) => void }).preload?.(CAT_URL);
}

function LoadedCat({ points }: { points: readonly RoutePoint[] }) {
  const gltf = useGLTF(CAT_URL);
  const route = useMemo(() => loop(points), [points]);
  // A skeleton-aware copy: the skin's geometry and materials stay shared with the cached file, the bones are this cat's own.
  const rig = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    copy.traverse((o) => {
      // The skin's bounds are those of its rest pose at the file's origin; the bones carry it elsewhere.
      if ((o as Mesh).isMesh) o.frustumCulled = false;
    });
    return readRig(copy);
  }, [gltf.scene]);
  const frame = useMemo<CatFrame | null>(
    () => rig && { front: rig.frame.front * CAT_SCALE, back: rig.frame.back * CAT_SCALE, halfFront: rig.frame.halfFront * CAT_SCALE, halfBack: rig.frame.halfBack * CAT_SCALE },
    [rig],
  );
  // This cat's own skeleton sends its bone matrices to the GPU as a texture: released when the cat leaves (the
  // renderer makes it again if the skeleton is drawn again). The geometry and materials are the cached file's.
  useEffect(() => {
    if (!rig) return undefined;
    return () => rig.scene.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) (o as SkinnedMesh).skeleton.dispose();
    });
  }, [rig]);
  const root = useRef<Group>(null);
  const still = useMemo(() => prefersReducedMotion(), []);
  const pinned = useMemo(() => pinnedClock(), []);

  // The cat's own clock: it runs only while frames are drawn, so the cat waits while a room covers the island.
  const clock = useRef(0);

  useFrame((_, delta) => {
    const g = root.current;
    if (!g || !rig || !frame) return;
    clock.current += Math.min(delta, 0.25);
    const seconds = pinned?.() ?? clock.current;
    if (still) applyPose(rig, g, restPose(route, frame), 0, 0);
    else applyPose(rig, g, catPose(route, frame, seconds), seconds, 1);
  });

  if (!rig) return null;
  return (
    <group ref={root} name="mining-cat" scale={CAT_SCALE}>
      <primitive object={rig.scene} />
      <group scale={[0.95, 1, 1.25]}>
        <BlobShadow />
      </group>
    </group>
  );
}

/**
 * The island's cat (a sample): a fat tabby that walks the terrain's route from the pier over the bridge to Mỏ sắt
 * and back, and lies down for a while at each end. Drawn only on the terrain (the route's heights are the
 * terrain's); a file that fails, is late, or has no skeleton draws nothing. With reduced motion it lies at the
 * start of the route.
 */
export function MiningCat({ points }: { points: readonly RoutePoint[] }) {
  if (points.length < 2) return null;
  return (
    <ModelBoundary fallback={null}>
      <Suspense fallback={null}>
        <LoadedCat points={points} />
      </Suspense>
    </ModelBoundary>
  );
}
