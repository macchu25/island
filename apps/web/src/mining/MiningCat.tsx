import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Suspense, useMemo, useRef } from 'react';
import type { Group, Object3D } from 'three';
import { e2eProbeEnabled } from '../island/E2EProbe';
import { BlobShadow } from '../island/IslandMonsters';
import { ModelBoundary } from '../monsters/ModelBoundary';
import { catPose, legSwing, restPose, track, type RoutePoint } from './cat';
import { MINING_DIR } from './manifest';
import { prefersReducedMotion } from './motion';

export const CAT_URL = `${MINING_DIR}/cat.glb`;
/** The cat's size on the island: about as tall as a working monster, so it reads from the start view. */
export const CAT_SCALE = 1.4;
/** How far the trunk tips back when the cat sits, in radians; the pivot is under the front feet. */
const SIT_PITCH = 0.3;
/** The front hips' place along the body in the file (art/blender/mining/cat.py). */
const FRONT_Z = 0.17;

/** `cat=<seconds>` with the test probe on: the cat's clock stands at that time (screenshots, tests). */
function pinnedSeconds(): number | null {
  if (!e2eProbeEnabled()) return null;
  const v = new URLSearchParams(window.location.search).get('cat');
  return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}

/** Starts the file's download early, beside the terrain's, so the cat is there when the ground is. */
export function preloadCat(): void {
  (useGLTF as unknown as { preload?: (url: string) => void }).preload?.(CAT_URL);
}

const PARTS = ['body', 'head', 'tail-1', 'tail-2', 'leg-fl', 'leg-fr', 'leg-bl', 'leg-br'] as const;

function LoadedCat({ points }: { points: readonly RoutePoint[] }) {
  const gltf = useGLTF(CAT_URL);
  const route = useMemo(() => track(points), [points]);
  // clone(true) shares geometry and materials with the cached file: only the node tree is copied.
  const { scene, part } = useMemo(() => {
    const copy = gltf.scene.clone(true);
    const found = new Map<string, Object3D>();
    for (const name of PARTS) {
      const o = copy.getObjectByName(name);
      if (o) found.set(name, o);
    }
    return { scene: copy, part: found };
  }, [gltf.scene]);
  const root = useRef<Group>(null);
  const trunk = useRef<Group>(null);
  const still = useMemo(() => prefersReducedMotion(), []);
  const pinned = useMemo(() => pinnedSeconds(), []);

  // The cat's own clock: it runs only while frames are drawn, so the cat waits while a room covers the island.
  const clock = useRef(0);

  useFrame((_, delta) => {
    const g = root.current;
    const t = trunk.current;
    if (!g || !t) return;
    clock.current += Math.min(delta, 0.25);
    const seconds = pinned ?? clock.current;
    const pose = still ? restPose(route) : catPose(route, seconds);
    g.position.set(pose.x, pose.y, pose.z);
    g.rotation.y = pose.yaw;
    // Sitting: the trunk tips back about the front feet; front legs stay upright, back legs fold forward under it.
    const tip = SIT_PITCH * pose.sit;
    t.rotation.x = -tip;
    scene.position.y = 0.014 * pose.moving * Math.abs(Math.sin(pose.stride));
    const swing = legSwing(pose.stride, pose.moving);
    const leg = (name: string, forward: number) => {
      const o = part.get(name);
      if (o) o.rotation.x = -forward;      // a positive turn about x carries a hanging leg backwards
    };
    leg('leg-fl', swing.fl - tip);
    leg('leg-fr', swing.fr - tip);
    leg('leg-bl', swing.bl + (Math.PI / 2 - SIT_PITCH) * pose.sit);
    leg('leg-br', swing.br + (Math.PI / 2 - SIT_PITCH) * pose.sit);
    const head = part.get('head');
    if (head) {
      head.rotation.x = tip * 0.85 + 0.05 * pose.moving * Math.sin(2 * pose.stride);
      head.rotation.y = still ? 0 : 0.5 * pose.sit * Math.sin(seconds * 0.7);
    }
    const sway = still ? 0 : Math.sin(seconds * 2.2);
    const tail1 = part.get('tail-1');
    const tail2 = part.get('tail-2');
    if (tail1) {
      tail1.rotation.z = 0.22 * sway;
      tail1.rotation.x = -0.55 * pose.sit;
    }
    if (tail2) tail2.rotation.z = still ? 0 : 0.32 * Math.sin(seconds * 2.2 - 0.9);
  });

  return (
    <group ref={root} name="mining-cat" scale={CAT_SCALE}>
      <group ref={trunk} position={[0, 0, FRONT_Z]}>
        <group position={[0, 0, -FRONT_Z]}>
          <primitive object={scene} />
        </group>
      </group>
      <group scale={0.62}>
        <BlobShadow />
      </group>
    </group>
  );
}

/**
 * The island's cat (a sample): it walks the terrain's route from the pier over the bridge to Mỏ sắt and back, and
 * sits for a while at each end. Drawn only on the terrain (the route's heights are the terrain's); a file that
 * fails or is late draws nothing. With reduced motion it sits at the start of the route.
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
