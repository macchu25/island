import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import type { Group, Mesh, SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { e2eProbeEnabled } from '../island/E2EProbe';
import { BlobShadow } from '../island/IslandMonsters';
import { ModelBoundary } from '../monsters/ModelBoundary';
import { catPose, loop, restPose, stretch, type CatFrame, type RoutePoint } from './cat';
import { applyPose, readRig, type CatKind } from './catRig';
import { MINING_DIR } from './manifest';
import { prefersReducedMotion } from './motion';

/** A cat's size on the island: about as tall as a working monster, so it reads from the start view. */
export const CAT_SCALE = 1.5;

export interface CatSpec {
  kind: CatKind;
  /** The stretch of the terrain's route it keeps to, as shares of the route's length. The stretches do not touch, so two cats never meet. */
  span: readonly [from: number, to: number];
  /** How many seconds into its round it is when the island is drawn. */
  start: number;
}

/** The island's cats (samples): the thief prowls from the pier inland, the engineer goes over the bridge to Mỏ sắt. */
export const CATS: readonly CatSpec[] = [
  { kind: 'thief', span: [0.03, 0.46], start: 0 },
  { kind: 'engineer', span: [0.56, 1], start: 12 },
];

export const catUrl = (kind: CatKind) => `${MINING_DIR}/cat-${kind}.glb`;

/**
 * With the test probe on, the cats' clock can stand at a time (screenshots, tests): `cat=<seconds>` in the address,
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

/** Starts the files' downloads early, beside the terrain's, so the cats are there when the ground is. */
export function preloadCats(): void {
  for (const cat of CATS) (useGLTF as unknown as { preload?: (url: string) => void }).preload?.(catUrl(cat.kind));
}

function LoadedCat({ points, cat }: { points: readonly RoutePoint[]; cat: CatSpec }) {
  const gltf = useGLTF(catUrl(cat.kind));
  const route = useMemo(() => loop(stretch(points, cat.span[0], cat.span[1])), [points, cat]);
  // A skeleton-aware copy: the skin's geometry and materials stay shared with the cached file, the bones are this cat's own.
  const rig = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    copy.traverse((o) => {
      // The skin's bounds are those of its rest pose at the file's origin; the bones carry it elsewhere.
      if ((o as Mesh).isMesh) o.frustumCulled = false;
    });
    return readRig(copy);
  }, [gltf.scene]);
  const frame = useMemo<CatFrame | null>(() => rig && { half: rig.frame.half * CAT_SCALE }, [rig]);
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
    const seconds = (pinned?.() ?? clock.current) + cat.start;
    if (still) applyPose(rig, g, restPose(route, frame), 0, 0, cat.kind);
    else applyPose(rig, g, catPose(route, frame, seconds), seconds, 1, cat.kind);
  });

  if (!rig) return null;
  return (
    <group ref={root} name={`mining-cat-${cat.kind}`} scale={CAT_SCALE}>
      <primitive object={rig.scene} />
      <group scale={0.62}>
        <BlobShadow />
      </group>
    </group>
  );
}

/**
 * The island's cats (samples): upright cats with a job each, walking their own stretch of the terrain's route and
 * busy for a while at each end of it. Drawn only on the terrain (the route's heights are the terrain's); a file
 * that fails, is late, or has no skeleton draws no cat and leaves the other one alone. With reduced motion each
 * stands at the start of its stretch.
 */
export function MiningCats({ points }: { points: readonly RoutePoint[] }) {
  if (points.length < 2) return null;
  return (
    <>
      {CATS.map((cat) => (
        <ModelBoundary key={cat.kind} fallback={null}>
          <Suspense fallback={null}>
            <LoadedCat points={points} cat={cat} />
          </Suspense>
        </ModelBoundary>
      ))}
    </>
  );
}
