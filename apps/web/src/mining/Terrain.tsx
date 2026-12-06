import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { InstancedMesh, Material, Mesh, Object3D } from 'three';
import type { IslandCFile } from '../island/c/manifest';
import type { MaterialLibrary } from '../island/c/materials';
import { prepare } from '../island/c/Modules';
import { LOAD_TIMEOUT_MS } from '../island/c/tier';
import type { LandState } from './land';
import { MINING_DIR, type MiningScatter } from './manifest';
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

function LoadedScatter({ file, shared }: { file: MiningScatter; shared: Shared }) {
  const gl = useThree((s) => s.gl);
  const gltf = useGLTF(`${MINING_DIR}/${file.file}`, false, true);
  const scene = useMemo(() => {
    const copy = gltf.scene.clone(true);
    // Object3D.clone copies an InstancedMesh's matrices into a new buffer that nothing would dispose: the copy
    // uses the loaded file's own buffers, as the home island's stand-in copies do.
    const from: Object3D[] = [];
    const to: Object3D[] = [];
    gltf.scene.traverse((o) => from.push(o));
    copy.traverse((o) => to.push(o));
    to.forEach((o, i) => {
      const src = from[i] as InstancedMesh;
      const im = o as InstancedMesh;
      if (im.isInstancedMesh && src.isInstancedMesh) {
        im.instanceMatrix = src.instanceMatrix;
        im.instanceColor = src.instanceColor;
      }
    });
    return prepare(copy, shared.library, shared.looks, true);
  }, [gltf.scene, shared]);
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.needsUpdate = true;
    };
  }, [scene, gl]);
  return (
    <group name="mining-scatter">
      <primitive object={scene} />
    </group>
  );
}

/** Plants and stones of the island. Drawn only on the terrain; a file that fails or is late draws nothing. Must be inside MineModelsProvider. */
export function Scatter({ file }: { file: MiningScatter }) {
  const shared = useMineShared();
  const [failed, setFailed] = useState(false);
  const onError = useMemo(() => () => setFailed(true), []);
  if (!shared || failed) return null;
  return (
    <Boundary onError={onError}>
      <Suspense fallback={null}>
        <LoadedScatter file={file} shared={shared} />
      </Suspense>
    </Boundary>
  );
}

/** Starts the scatter download before the terrain is drawn, so the plants do not arrive a file later. */
export function preloadScatter(file: MiningScatter): void {
  (useGLTF as unknown as { preload?: (url: string, draco: boolean, meshopt: boolean) => void }).preload?.(`${MINING_DIR}/${file.file}`, false, true);
}

/**
 * The ground of the mining island from its file. Draws nothing until the file is ready. `onState` reports `terrain`
 * once it is drawn and `flat` when it failed or is still not there after LOAD_TIMEOUT_MS (the caller then draws the
 * flat stand-in ground). Must be inside MineModelsProvider.
 */
export function Terrain({ file, onState }: { file: IslandCFile; onState: (state: LandState) => void }) {
  const shared = useMineShared();
  const [failed, setFailed] = useState(false);
  const ready = useRef(false);
  const [onDrawn, onError] = useMemo(
    () => [
      (drawn: boolean) => {
        if (drawn) ready.current = true;
        onState(drawn ? 'terrain' : 'pending');
      },
      () => setFailed(true),
    ],
    [onState],
  );
  useEffect(() => {
    const t = setTimeout(() => {
      if (!ready.current) setFailed(true);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (failed) onState('flat');
  }, [failed, onState]);
  if (!shared || failed) return null;
  return (
    <Boundary onError={onError}>
      <Suspense fallback={null}>
        <Loaded file={file} shared={shared} onLand={onDrawn} />
      </Suspense>
    </Boundary>
  );
}
