import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Component, createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Group, Vector3, type Mesh, type Object3D } from 'three';
import { BlobShadow } from '../island/IslandMonsters';
import { Glow, type GlowPoint } from '../island/c/Glow';
import type { MaterialLibrary } from '../island/c/materials';
import { acquireLibrary, releaseLibrary } from '../island/c/sharedLibrary';
import { Looks, prepare } from '../island/c/Modules';
import { LOAD_TIMEOUT_MS } from '../island/c/tier';
import { MINING_DIR, type MineFile, type MineMotion, type MineState, type MineVapour } from './manifest';
import { CART_PERIOD_S, motionValue, prefersReducedMotion } from './motion';
import { whenMatches } from './state';
import { MINING_LAYOUT } from './layout';
import { Vapour } from './Vapour';

type SetSiteLights = (id: string, points: readonly GlowPoint[] | null) => void;
const LightContext = createContext<SetSiteLights | null>(null);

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
  // Sites sit at different elevations. Batch both the sprites and their ground pools in island space.
  const [siteLights, setSiteLights] = useState<Record<string, readonly GlowPoint[]>>({});
  const setLights = useCallback<SetSiteLights>((id, points) => {
    setSiteLights(current => {
      const next = { ...current };
      if (points) next[id] = points;
      else delete next[id];
      return next;
    });
  }, []);
  const lights = useMemo(() => Object.entries(siteLights).flatMap(([id, points]) => {
    const site = MINING_LAYOUT.sites[id]!;
    return points.map(p => ({ ...p, x: site.x + p.x, y: site.y + p.y, z: site.z + p.z, groundY: site.y }));
  }), [siteLights]);
  useFrame(() => own?.library.step());
  return (
    <SharedContext.Provider value={own}>
      <LightContext.Provider value={setLights}>{children}</LightContext.Provider>
      {lights.length > 0 && <Glow points={lights} />}
    </SharedContext.Provider>
  );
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

/** A moving part, moved through a group of its own: `group` slides (slide, loop) or turns (spin, sway). */
interface Mover { motion: MineMotion; group: Group; axis: Vector3 }
/** A state part and the `when` that shows it. */
interface StatePart { node: Object3D; when: string }

/**
 * Today's Mỏ sắt: node `cart` runs between the empty nodes `cart-a` and `cart-b`. A file that has the three nodes and
 * no motion for `cart` gets this one.
 */
function legacyCart(root: Object3D, motions: readonly MineMotion[]): MineMotion | null {
  const a = root.getObjectByName('cart-a');
  const b = root.getObjectByName('cart-b');
  if (!root.getObjectByName('cart') || !a || !b || motions.some((m) => m.node === 'cart')) return null;
  return { node: 'cart', kind: 'slide', a: a.position.toArray(), b: b.position.toArray(), period: CART_PERIOD_S, shadow: true };
}

/**
 * Wraps the node of each motion in a group of its own. The pack step folds a quantisation transform into every mesh
 * node, so a node's own transform is not its place: the group moves instead. For spin and sway the group is a pivot
 * at `a` and the node is moved back by `a` inside it, so at rest it stays where the file put it. A motion whose
 * node is missing is skipped. Moving parts cast no shadow: the scene's shadow map is drawn only on request, and a
 * moving caster would leave its shadow behind.
 */
function wrapMovers(root: Object3D, motions: readonly MineMotion[]): Mover[] {
  const out: Mover[] = [];
  for (const motion of motions) {
    const node = root.getObjectByName(motion.node);
    if (!node?.parent) continue;
    const a = new Vector3(...motion.a);
    const group = new Group();
    group.name = `${motion.node}-run`;
    node.parent.add(group);
    group.add(node);
    if (motion.kind === 'spin' || motion.kind === 'sway') {
      group.position.copy(a);
      node.position.sub(a);
    }
    node.traverse((o: Object3D) => {
      if ((o as Mesh).isMesh) o.castShadow = false;
    });
    out.push({ motion, group, axis: new Vector3(...motion.b).sub(a).normalize() });
  }
  return out;
}

const flagKey = (flags: ReadonlySet<string>) => [...flags].sort().join(' ');
const shownBy = (key: string) => {
  const flags = new Set(key ? key.split(' ') : []);
  return <T extends { when?: string }>(list: readonly T[]) => list.filter((x) => !x.when || whenMatches(x.when, flags));
};
// A file entry from before mines listed these (and test data written by hand) has none.
const NO_MOTIONS: MineMotion[] = [];
const NO_STATES: MineState[] = [];
const NO_VAPOURS: MineVapour[] = [];

function Loaded({ id, file, flags, shared, onReady }: { id: string; file: MineFile; flags: ReadonlySet<string>; shared: Shared; onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  // No Draco loader (nothing is Draco-compressed); meshopt decodes from inlined wasm.
  const gltf = useGLTF(`${MINING_DIR}/${file.file}`, false, true);
  const motions = file.motions ?? NO_MOTIONS;
  const statesOf = file.states ?? NO_STATES;
  const { scene, movers, states } = useMemo(() => {
    const root = prepare(gltf.scene.clone(true), shared.library, shared.looks, true);
    const cart = legacyCart(root, motions);
    const parts: StatePart[] = statesOf.flatMap((st) => {
      const node = root.getObjectByName(st.node);
      return node ? [{ node, when: st.when }] : [];
    });
    return { scene: root, movers: wrapMovers(root, cart ? [cart, ...motions] : motions), states: parts };
  }, [gltf.scene, shared, motions, statesOf]);
  useEffect(() => {
    onReady();
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.needsUpdate = true;
    };
  }, [scene, gl, onReady]);
  // What the site's flags show: state parts, and glow points and vapours that carry a `when`.
  const key = flagKey(flags);
  useLayoutEffect(() => {
    const flagSet = new Set(key ? key.split(' ') : []);
    for (const st of states) st.node.visible = whenMatches(st.when, flagSet);
    gl.shadowMap.needsUpdate = true;
  }, [states, key, gl]);
  const glows = useMemo(() => shownBy(key)(file.glows), [file.glows, key]);
  const setLights = useContext(LightContext);
  useLayoutEffect(() => {
    if (!glows.length || !setLights) return;
    setLights(id, glows);
    return () => setLights(id, null);
  }, [id, glows, setLights]);
  const vapours = useMemo(() => shownBy(key)(file.vapours ?? NO_VAPOURS), [file.vapours, key]);
  const [still] = useState(prefersReducedMotion);
  const seconds = useRef(0);
  const blobs = useRef<(Group | null)[]>([]);
  useFrame((_, dt) => {
    if (still || movers.length === 0) return;
    seconds.current += dt;
    movers.forEach(({ motion, group, axis }, i) => {
      const v = motionValue(motion.kind, seconds.current, motion);
      if (motion.kind === 'spin' || motion.kind === 'sway') group.quaternion.setFromAxisAngle(axis, v);
      else group.position.set(motion.b[0] - motion.a[0], motion.b[1] - motion.a[1], motion.b[2] - motion.a[2]).multiplyScalar(v);
      blobs.current[i]?.position.set(...motion.a).add(group.position);
    });
  });
  return (
    <group name={`model-${id}`}>
      <primitive object={scene} />
      {movers.map(({ motion }, i) =>
        motion.kind === 'slide' && motion.shadow ? (
          <group key={motion.node} ref={(g) => void (blobs.current[i] = g)} name={`${motion.node}-shadow`} position={motion.a} scale={1.15}>
            <BlobShadow />
          </group>
        ) : null,
      )}
      {vapours.length > 0 && <Vapour points={vapours} still={still} />}
    </group>
  );
}
/**
 * The model of one mine. `fallback` (the stand-in shape) shows until the file is ready, and stays when the file
 * fails or is still not there after LOAD_TIMEOUT_MS.
 */
export function MineModel({ id, file, flags, fallback }: { id: string; file: MineFile; flags: ReadonlySet<string>; fallback: ReactNode }) {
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
          <Loaded id={id} file={file} flags={flags} shared={shared} onReady={onReady} />
        </Suspense>
      </Boundary>
    </>
  );
}
