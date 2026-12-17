import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useLayoutEffect, useMemo, useState } from 'react';
import type { Object3D } from 'three';
import { ISLAND_C_DIR } from '../island/c/manifest';
import { FileBoundary, prepare, useLoaderContext } from '../island/c/Modules';
import { prefersReducedMotion } from '../mining/motion';
import { useRoomOpen } from '../ui/roomPresence';
import { HillClouds } from './HillClouds';
import { RIDES, rideHeight, SAILS_RIDE, SAILS_SPEED } from './hill';
import { HillCat } from './Pilot';

/** The floating islands (art/blender/home/islets.py), in island space, one node per moving part. */
export const ISLETS_FILE = 'islets.glb';

function IsletFile() {
  const { library, looks } = useLoaderContext();
  const gl = useThree((s) => s.gl);
  const gltf = useGLTF(`${ISLAND_C_DIR}/${ISLETS_FILE}`, false, true);
  const parts = useMemo(() => {
    const root = prepare(gltf.scene.clone(true), library, looks, true);
    root.name = 'hill-islets';
    const rides: { node: Object3D; y: number; ride: (typeof RIDES)[string] }[] = [];
    for (const [name, ride] of Object.entries(RIDES)) {
      const node = root.getObjectByName(name);
      if (node) rides.push({ node, y: node.position.y, ride });
    }
    const sails = root.getObjectByName('sails');
    if (sails) rides.push({ node: sails, y: sails.position.y, ride: RIDES[SAILS_RIDE]! });
    return { root, rides, sails, seconds: 0 };
  }, [gltf.scene, library, looks]);
  // Their shadow is in the one static shadow map: drawn once when they arrive, at rest (they ride by a third of a unit).
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, parts]);
  const [reduced] = useState(prefersReducedMotion);
  const still = useRoomOpen() || reduced;
  useFrame((_, dt) => {
    if (still) return;
    parts.seconds += Math.min(dt, 0.1);
    for (const { node, y, ride } of parts.rides) node.position.y = y + rideHeight(ride, parts.seconds);
    if (parts.sails) parts.sails.rotation.z = -SAILS_SPEED * parts.seconds;
  });
  return <primitive object={parts.root} />;
}

/**
 * What stands over Cloud Hill on the home island: the floating islands, in the island's own grass and stone, the
 * clouds round them and the cat that flies among them. Like the water wheels they load once the terrain has loaded, outside the load queue; a file that
 * fails leaves the hill without it, and without the hill (the fallback island) there is neither.
 */
export function HillScenery({ level, ground }: { level: number; ground: (x: number, z: number) => number }) {
  const ctx = useLoaderContext();
  const [failed, setFailed] = useState(false);
  const onError = useCallback(() => setFailed(true), []);
  const [reduced] = useState(prefersReducedMotion);
  if (!ctx.settled('terrain') || ctx.failed('terrain')) return null;
  return (
    <>
      {!failed && (
        <FileBoundary onError={onError}>
          <Suspense fallback={null}>
            <IsletFile />
          </Suspense>
        </FileBoundary>
      )}
      <HillClouds level={level} ground={ground} />
      <HillCat still={reduced} />
    </>
  );
}
