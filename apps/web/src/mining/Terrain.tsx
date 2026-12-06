import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Material, Mesh } from 'three';
import type { IslandCFile } from '../island/c/manifest';
import type { MaterialLibrary } from '../island/c/materials';
import { prepare } from '../island/c/Modules';
import { LOAD_TIMEOUT_MS } from '../island/c/tier';
import { MINING_DIR } from './manifest';
import { Boundary, useMineShared, type Shared } from './MineModels';
import { terrainMaterial } from './terrainMaterial';

function Loaded({ file, shared, onLand }: { file: IslandCFile; shared: Shared; onLand: (drawn: boolean) => void }) {
  const gl = useThree((s) => s.gl);
  // No Draco loader (nothing is Draco-compressed); meshopt decodes from inlined wasm.
  const gltf = useGLTF(`${MINING_DIR}/${file.file}`, false, true);
  const { scene, ground } = useMemo(() => {
    const root = prepare(gltf.scene.clone(true), shared.library, shared.looks, true);
    const material = terrainMaterial();
    (material.userData.sync as (l: MaterialLibrary) => void)(shared.library);
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh && (mesh.material as Material).name === 'look:terrain') mesh.material = material;
    });
    return { scene: root, ground: material };
  }, [gltf.scene, shared]);
  useEffect(() => () => ground.dispose(), [ground]);
  useEffect(() => {
    onLand(true);
    gl.shadowMap.needsUpdate = true;
    return () => {
      onLand(false);
      gl.shadowMap.needsUpdate = true;
    };
  }, [scene, gl, onLand]);
  // The library swaps its maps when the texture set changes: the ground follows every frame (three assignments).
  useFrame(() => (ground.userData.sync as (l: MaterialLibrary) => void)(shared.library));
  return (
    <group name="mining-terrain">
      <primitive object={scene} />
    </group>
  );
}

/**
 * The ground of the mining island from its file. `fallback` (the flat stand-in ground) shows until the file is
 * ready, and stays when it fails or is still not there after LOAD_TIMEOUT_MS. `onLand` tells whether the terrain is
 * drawn, so the sites know what they stand on. Must be inside MineModelsProvider.
 */
export function Terrain({ file, fallback, onLand }: { file: IslandCFile; fallback: ReactNode; onLand: (drawn: boolean) => void }) {
  const shared = useMineShared();
  const [failed, setFailed] = useState(false);
  const ready = useRef(false);
  const [onDrawn, onError] = useMemo(
    () => [
      (drawn: boolean) => {
        if (drawn) ready.current = true;
        onLand(drawn);
      },
      () => setFailed(true),
    ],
    [onLand],
  );
  useEffect(() => {
    const t = setTimeout(() => {
      if (!ready.current) setFailed(true);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, []);
  if (!shared || failed) return <>{fallback}</>;
  return (
    <Boundary onError={onError}>
      <Suspense fallback={fallback}>
        <Loaded file={file} shared={shared} onLand={onDrawn} />
      </Suspense>
    </Boundary>
  );
}
