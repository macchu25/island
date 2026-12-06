import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Component, createContext, Suspense, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Group, Vector3, type Mesh, type Object3D } from 'three';
import { BlobShadow } from '../island/IslandMonsters';
import { Glow } from '../island/c/Glow';
import type { MaterialLibrary } from '../island/c/materials';
import { acquireLibrary, releaseLibrary } from '../island/c/sharedLibrary';
import { Looks, prepare } from '../island/c/Modules';
import { LOAD_TIMEOUT_MS } from '../island/c/tier';
import { MINING_DIR, type MineFile } from './manifest';
import { cartOffset, prefersReducedMotion } from './motion';

export interface Shared { library: MaterialLibrary; looks: Looks }
const SharedContext = createContext<Shared | null>(null);
/** The library and looks of the mining scene; null until the provider's first effect has run. */
export const useMineShared = (): Shared | null => useContext(SharedContext);

/**
 * Holds what the mine models of the mining island share: the slot material library (the same object the home
 * island uses) and this scene's code-defined looks. One texture step per frame, at most one upload, as on the home island.
 */
export function MineModelsProvider({ children }: { children: ReactNode }) {
  const gl = useThree((s) => s.gl);
  // Created in an effect so StrictMode's mount, unmount, mount ends with one live library.
  const [own, setOwn] = useState<Shared | null>(null);
  useEffect(() => {
    // The home island's library, kept across the trip. This scene always asks for the full set (1024 maps and
    // normal maps), so a mine looks the same after a reload here and after a sail from a home island that is still
    // on a smaller set. Asking for the set already shown costs nothing. The quality ladder is not on this island yet.
    const o = { library: acquireLibrary(), looks: new Looks() };
    setOwn(o);
    // A texture that fails leaves its slot on what it shows; it never blocks the geometry.
    void o.library.setTier('high', { normalMaps: true }).catch(() => {});
    return () => {
      releaseLibrary();
      o.looks.dispose();
    };
  }, []);
  useEffect(() => {
    if (!own) return;
    own.library.attach(gl);
    return () => own.library.attach(null);
  }, [own, gl]);
  useFrame(() => own?.library.step());
  return <SharedContext.Provider value={own}>{children}</SharedContext.Provider>;
}

export class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The moving part of a mine file: node `cart`, built at node `cart-a`, runs to node `cart-b` and back. */
interface Run { mover: Group; from: Vector3; delta: Vector3 }

function Loaded({ id, file, shared, onReady }: { id: string; file: MineFile; shared: Shared; onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  // No Draco loader (nothing is Draco-compressed); meshopt decodes from inlined wasm.
  const gltf = useGLTF(`${MINING_DIR}/${file.file}`, false, true);
  const { scene, run } = useMemo(() => {
    const root = prepare(gltf.scene.clone(true), shared.library, shared.looks, true);
    const cart = root.getObjectByName('cart');
    const a = root.getObjectByName('cart-a');
    const b = root.getObjectByName('cart-b');
    let moving: Run | null = null;
    if (cart?.parent && a && b) {
      // The cart is moved through a parent of its own: the pack step folds a quantisation transform into every
      // mesh node, so the node's own position is not the cart's place.
      const mover = new Group();
      mover.name = 'cart-run';
      cart.parent.add(mover);
      mover.add(cart);
      // The scene's shadow map is drawn only when something changes: a moving caster would leave its shadow behind.
      cart.traverse((o: Object3D) => {
        if ((o as Mesh).isMesh) o.castShadow = false;
      });
      moving = { mover, from: a.position.clone(), delta: b.position.clone().sub(a.position) };
    }
    return { scene: root, run: moving };
  }, [gltf.scene, shared]);
  useEffect(() => {
    onReady();
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.needsUpdate = true;
    };
  }, [scene, gl, onReady]);
  const [still] = useState(prefersReducedMotion);
  const seconds = useRef(0);
  const blob = useRef<Group>(null);
  useFrame((_, dt) => {
    if (!run || still) return;
    seconds.current += dt;
    run.mover.position.copy(run.delta).multiplyScalar(cartOffset(seconds.current));
    blob.current?.position.copy(run.from).add(run.mover.position);
  });
  return (
    <group name={`model-${id}`}>
      <primitive object={scene} />
      {run && (
        <group ref={blob} name="cart-shadow" position={run.from} scale={1.15}>
          <BlobShadow />
        </group>
      )}
      {file.glows.length > 0 && <Glow points={file.glows} />}
    </group>
  );
}

/**
 * The model of one mine. `fallback` (the stand-in shape) shows until the file is ready, and stays when the file
 * fails or is still not there after LOAD_TIMEOUT_MS.
 */
export function MineModel({ id, file, fallback }: { id: string; file: MineFile; fallback: ReactNode }) {
  const shared = useContext(SharedContext);
  const [failed, setFailed] = useState(false);
  const ready = useRef(false);
  const [onReady, onError] = useMemo(() => [() => void (ready.current = true), () => setFailed(true)], []);
  useEffect(() => {
    const t = setTimeout(() => {
      if (!ready.current) setFailed(true);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, []);
  if (!shared || failed) return <>{fallback}</>;
  return (
    <>
      {/* A load error flips `failed`, which draws the stand-in above; until the file is ready Suspense draws it. */}
      <Boundary onError={onError}>
        <Suspense fallback={fallback}>
          <Loaded id={id} file={file} shared={shared} onReady={onReady} />
        </Suspense>
      </Boundary>
    </>
  );
}
