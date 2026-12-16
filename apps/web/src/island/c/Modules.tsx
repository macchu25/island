import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Component, createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Box3,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type InstancedMesh,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three';
import { prefersReducedMotion } from '../../mining/motion';
import { terrainMaterial } from '../../mining/terrainMaterial';
import { useRoomOpen } from '../../ui/roomPresence';
import { flowKind, flowSeconds, flowShift, makeFlowMaterial, type FlowKind, type WaterNames } from './flow';
import { homeScatterCount } from './plants';
import { startView } from '../camera';
import { e2eProbeEnabled } from '../E2EProbe';
import { LAYOUT, type BuildingId } from '../layout';
import { FLAT_SEA, GLOW_MATERIAL, lin, WATER } from './look';
import { ISLAND_C_DIR, type GlowKind, type IslandCManifest } from './manifest';
import type { MaterialLibrary } from './materials';
import { acquireLibrary, releaseLibrary } from './sharedLibrary';
import { LEVELS, tierOf, type Level } from './quality';
import { FallbackIsland } from '../Terrain';
import { LOAD_TIMEOUT_MS } from './tier';

declare global {
  interface Window {
    /** Texture sets applied on this page (`?e2e` only). */
    __islandTextureLog?: { at: number; set: string }[];
  }
}

/** Load keys: `terrain`, one per place file (a LAYOUT plot id), `scatter`. */
export type ModuleKey = string;

/**
 * Island files of the load queue: loaded, failed (error or LOAD_TIMEOUT_MS), and all of them; plus the textures
 * of the active tier that failed or timed out.
 */
export interface FileCounts { loaded: number; failed: number; total: number; texturesFailed: number }

const BUILDINGS = LAYOUT.buildings as Record<string, { x: number; y: number; z: number } | undefined>;
const HABITATS = LAYOUT.habitats as Record<string, { x: number; y: number; z: number } | undefined>;

/** Plot centre of a place key (building or habitat) at its ground height, or null when LAYOUT has no such plot. */
export function plotOf(key: string): { x: number; y: number; z: number; building: boolean } | null {
  const b = BUILDINGS[key];
  if (b) return { x: b.x, y: b.y, z: b.z, building: true };
  const h = HABITATS[key];
  return h ? { x: h.x, y: h.y, z: h.z, building: false } : null;
}

/** Load order: the terrain, then place files nearest the start view target first, then scatter. */
export function loadOrder(manifest: IslandCManifest, target: { x: number; z: number }): ModuleKey[] {
  const places = Object.keys(manifest.files)
    .filter((k) => plotOf(k))
    .map((k) => ({ k, d: Math.hypot(plotOf(k)!.x - target.x, plotOf(k)!.z - target.z) }))
    .sort((a, b) => a.d - b.d || a.k.localeCompare(b.k))
    .map((p) => p.k);
  return ['terrain', ...places, ...(manifest.scatter ? ['scatter'] : [])];
}

const urlOf = (manifest: IslandCManifest, key: ModuleKey) =>
  `${ISLAND_C_DIR}/${key === 'terrain' ? manifest.terrain.file : key === 'scatter' ? manifest.scatter!.file : manifest.files[key]!.file}`;

/**
 * Code-defined looks for the non-slot materials. One derived material per exported material, so the
 * loader's cached original stays untouched.
 */
export class Looks {
  private made = new Map<Material, Material>();
  private waters: MeshStandardMaterial[] = [];
  /** Moving water (flow.ts): the shift uniform of each kind, shared by its materials; the scene seconds. */
  private shifts: Record<FlowKind, { value: [number, number] }> = { river: { value: [0, 0] }, falls: { value: [0, 0] } };
  private seconds = 0;
  /** `water`: the manifest's `terrain.water` (the moving river and falls materials); null keeps every look as before. */
  constructor(private readonly water: WaterNames | null = null) {}
  /** True for a water material: the exported `water`, or a river or falls material the manifest names. */
  isWater(name: string): boolean {
    return name === 'water' || flowKind(this.water, name) !== null;
  }
  get(orig: Material): Material {
    const name = orig.name;
    const kind = flowKind(this.water, name);
    if (!kind && name !== 'glass' && name !== 'water' && !name.startsWith('glow:')) return orig;
    let m = this.made.get(orig);
    if (!m) {
      m = kind ? makeFlowMaterial(orig, kind, this.shifts[kind]) : make(orig);
      this.made.set(orig, m);
      if (name === 'water' || kind) this.waters.push(m as MeshStandardMaterial);
    }
    return m;
  }
  /** One frame of the moving water: the shifts follow the scene seconds, which stand still while `still`. */
  advance(dt: number, still: boolean) {
    if (!this.water) return;
    this.seconds = flowSeconds(this.seconds, dt, still);
    for (const kind of ['river', 'falls'] as const) this.shifts[kind].value = flowShift(kind, this.seconds);
  }
  /** The current shift of a kind (tests). */
  shiftOf(kind: FlowKind): readonly [number, number] {
    return this.shifts[kind].value;
  }
  /**
   * The water's own envMap is the scene environment (the PMREM sky Atmosphere sets). three.js applies
   * envMapIntensity only to a material with its own envMap; without one it uses scene.environmentIntensity.
   * Called every frame: assigns only when the environment changed (created, replaced or removed).
   */
  syncEnvironment(env: Texture | null) {
    for (const w of this.waters) {
      if (w.envMap === env) continue;
      w.envMap = env;
      w.needsUpdate = true;
    }
  }
  dispose() {
    for (const m of this.made.values()) m.dispose();
    this.made.clear();
    this.waters = [];
  }
}

function make(orig: Material): Material {
  const std = orig as MeshStandardMaterial;
  if (orig.name === 'glass') {
    const m = std.clone();
    m.transparent = true;
    m.depthWrite = false;
    return m;
  }
  if (orig.name === 'water') {
    // The file's COLOR_0 holds the deep-teal gradient and the foam ring; no ripple normal map ships yet.
    const m = std.clone();
    m.roughness = Math.min(m.roughness, WATER.maxRoughness);
    m.metalness = 0;
    m.envMapIntensity = WATER.envMapIntensity;
    return m;
  }
  const kind = orig.name.slice('glow:'.length) as GlowKind;
  const color = (std.emissive ?? std.color).clone().multiplyScalar(GLOW_MATERIAL[kind] ?? 0.7);
  return new MeshBasicMaterial({ name: orig.name, color, side: orig.side });
}

/** True for a mesh drawn with the exported `water` material (a river, a pond, the mining island's water). */
export const isWaterMesh = (o: Object3D): boolean => {
  const mesh = o as Mesh;
  if (!mesh.isMesh) return false;
  return (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => m?.name === 'water');
};

/** Takes every water mesh out of `root` (a childless mesh is removed, one with children is hidden and renamed). */
export function stripWater(root: Object3D): void {
  const found: Object3D[] = [];
  root.traverse((o) => {
    if (isWaterMesh(o)) found.push(o);
  });
  for (const o of found) {
    if (o.children.length === 0 && o.parent) o.parent.remove(o);
    else {
      o.visible = false;
      o.name = `${o.name}-off`;
    }
  }
}

/**
 * Shadow flags, code-defined looks, then the shared slot materials. Works on a clone of the cached scene.
 * Without `water` every water mesh is taken out first. Both islands keep it: the home terrain's river and pond, the
 * mining terrain's river.
 */
export function prepare(root: Object3D, library: MaterialLibrary, looks: Looks, water: boolean): Object3D {
  if (!water) stripWater(root);
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const im = o as InstancedMesh;
    if (im.isInstancedMesh) im.userData.total = im.instanceMatrix.count;
    const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? '';
    const glass = name === 'glass';
    mesh.castShadow = !glass && !looks.isWater(name) && !name.startsWith('glow:');
    mesh.receiveShadow = !glass;
    if (glass) mesh.renderOrder = 2;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => looks.get(m)) : looks.get(mesh.material);
  });
  library.apply(root);
  return root;
}

interface Loader {
  manifest: IslandCManifest;
  /** The level whose scatter share is drawn (the scene stage of a level change). */
  sceneLevel: Level;
  library: MaterialLibrary;
  looks: Looks;
  active: (key: ModuleKey) => boolean;
  settled: (key: ModuleKey) => boolean;
  failed: (key: ModuleKey) => boolean;
  settle: (key: ModuleKey, ok: boolean) => void;
  /** Stand-ins only: receives each prepared scene once it has loaded (null when it unmounts). */
  onScene?: (key: ModuleKey, scene: Object3D | null) => void;
}
const LoaderContext = createContext<Loader | null>(null);

/**
 * While the frame loop does not run (paused behind a room, or a hidden tab), the library steps from a timer every
 * this many ms, so a texture set still lands. Never while frames run, however slow: a frame steps it, and a timer
 * step between two slow frames would put a second upload into one frame interval.
 */
export const STEP_IDLE_MS = 250;

/**
 * Owns the material library and the load queue. Order: the level's textures and the terrain together, then
 * place files one at a time (nearest the start view first), then scatter. A file that fails, or has not
 * loaded LOAD_TIMEOUT_MS after its turn came, is skipped (and never drawn later). `onReady` fires once, when
 * every listed file has loaded or failed. `onFiles` receives the counts after every change.
 * Level changes: the texture set follows `level` (tierOf, normal maps per LEVELS). The first set is switched in as
 * soon as it loads; later sets are uploaded one texture per frame (`MaterialLibrary.step` in the frame loop) and
 * switched in once all of them are on the GPU. `onTextures(level)` reports that the level's set is switched in
 * (also at once when a change keeps the same set). `sceneLevel` (default `level`) sets the scatter share.
 * `generation` counts restored WebGL contexts (the library uploads every texture again after one).
 */
export function ModuleLoader({
  manifest,
  level,
  sceneLevel = level,
  generation = 0,
  onReady,
  onFile,
  onFiles,
  onScene,
  onTextures,
  children,
}: {
  manifest: IslandCManifest;
  level: Level;
  sceneLevel?: Level;
  generation?: number;
  onTextures?: (level: Level) => void;
  onReady?: () => void;
  onFile?: (key: ModuleKey, ok: boolean) => void;
  onFiles?: (counts: FileCounts) => void;
  onScene?: (key: ModuleKey, scene: Object3D | null) => void;
  children: ReactNode;
}) {
  const camera = useThree((s) => s.camera) as { fov?: number };
  const gl = useThree((s) => s.gl);
  const getState = useThree((s) => s.get);
  // The moving water stands still behind a room and when the player asks for reduced motion (as the wheels do).
  const [reduced] = useState(prefersReducedMotion);
  const still = useRoomOpen() || reduced;
  const size = useThree((s) => s.size);
  const [order] = useState(() => {
    const aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 16 / 9;
    const t = startView(aspect, camera.fov ?? 45).target;
    return loadOrder(manifest, { x: t[0], z: t[2] });
  });
  // Created in an effect so StrictMode's mount, unmount, mount ends with one live library.
  const [own, setOwn] = useState<{ library: MaterialLibrary; looks: Looks } | null>(null);
  useEffect(() => {
    // The library is shared with the mining island and outlives the trip between the two (sharedLibrary.ts).
    const o = { library: acquireLibrary(), looks: new Looks(manifest.terrain.water) };
    setOwn(o);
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
  const firstGeneration = useRef(generation);
  useEffect(() => {
    if (own && generation !== firstGeneration.current) own.library.contextRestored();
  }, [own, generation]);
  // One texture step per rendered frame (at most one upload); a timer steps it only while the frame loop is stopped.
  useFrame(({ scene }, dt) => {
    // The terrain's water (river, pond) reflects the sky; this assigns only when the environment changed.
    own?.looks.syncEnvironment(scene.environment);
    own?.looks.advance(dt, still);
    own?.library.step();
  });
  useEffect(() => {
    if (!own) return;
    const id = setInterval(() => {
      const stopped = getState().frameloop === 'never' || (typeof document !== 'undefined' && document.hidden);
      if (stopped && own.library.busy) own.library.step();
    }, STEP_IDLE_MS);
    return () => clearInterval(id);
  }, [own, getState]);
  const [texturesDone, setTexturesDone] = useState(false);
  const [texturesFailed, setTexturesFailed] = useState(0);
  const tier = tierOf(level);
  const normalMaps = LEVELS[level].normalMaps;
  const setKey = `${tier}${tier === 'high' && normalMaps ? '+n' : ''}`;
  const [appliedSet, setAppliedSet] = useState<string | null>(null);
  useEffect(() => {
    if (!own) return;
    let live = true;
    // A texture that fails leaves its slot on what it shows (the flat fallback colour at first); it never blocks the geometry.
    void own.library
      .setTier(tier, { normalMaps })
      .catch(() => {})
      .then(() => {
        if (!live) return;
        // Development log for the measurement scripts (`?e2e` only): when each texture set was applied.
        if (e2eProbeEnabled()) (window.__islandTextureLog ??= []).push({ at: Math.round(performance.now()), set: `${tier}${tier === 'high' && normalMaps ? '+n' : ''}` });
        setTexturesDone(true);
        setTexturesFailed(own.library.failedTextures);
        setAppliedSet(`${tier}${tier === 'high' && normalMaps ? '+n' : ''}`);
      });
    return () => {
      live = false;
    };
  }, [own, tier, normalMaps]);
  const onTexturesRef = useRef(onTextures);
  onTexturesRef.current = onTextures;
  useEffect(() => {
    if (appliedSet === setKey) onTexturesRef.current?.(level);
  }, [appliedSet, setKey, level]);

  const [settled, setSettled] = useState<Record<ModuleKey, boolean>>({});
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;
  const settle = useCallback((key: ModuleKey, ok: boolean) => {
    setSettled((s) => (key in s ? s : { ...s, [key]: ok }));
  }, []);
  const reported = useRef(new Set<ModuleKey>());
  useEffect(() => {
    for (const [k, ok] of Object.entries(settled)) {
      if (reported.current.has(k)) continue;
      reported.current.add(k);
      onFileRef.current?.(k, ok);
    }
    const oks = Object.values(settled);
    onFilesRef.current?.({ loaded: oks.filter(Boolean).length, failed: oks.filter((ok) => !ok).length, total: order.length, texturesFailed });
  }, [settled, order, texturesFailed]);
  const readyFired = useRef(false);
  useEffect(() => {
    if (readyFired.current || !order.every((k) => k in settled)) return;
    readyFired.current = true;
    onReady?.();
  }, [order, settled, onReady]);

  const value = useMemo<Loader | null>(() => {
    if (!own) return null;
    return {
      manifest,
      sceneLevel,
      library: own.library,
      looks: own.looks,
      settle,
      onScene,
      settled: (k) => k in settled,
      failed: (k) => settled[k] === false,
      active: (k) => {
        const i = order.indexOf(k);
        if (i < 0) return false;
        if (i === 0) return true;
        return texturesDone && order.slice(0, i).every((p) => p in settled);
      },
    };
  }, [own, manifest, sceneLevel, settle, onScene, settled, order, texturesDone]);
  if (!value) return null;
  return <LoaderContext.Provider value={value}>{children}</LoaderContext.Provider>;
}

/** The loader's library, looks and file states, for the parts of the island drawn beside the queue (Wheels.tsx). */
export const useLoaderContext = () => {
  const c = useContext(LoaderContext);
  if (!c) throw new Error('island C modules need a ModuleLoader');
  return c;
};

/** Catches a file's load error: draws nothing and calls `onError` once. */
export class FileBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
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

function LoadedFile({ k, url, position, onTop }: { k: ModuleKey; url: string; position?: [number, number, number]; onTop?: (top: number) => void }) {
  const { library, looks, settle, sceneLevel, onScene } = useLoaderContext();
  const gl = useThree((s) => s.gl);
  // No Draco loader (nothing is Draco-compressed, and its decoder lives on a CDN); meshopt decodes from inlined wasm.
  const gltf = useGLTF(url, false, true);
  // Water is kept: the terrain's river and pond (place files have none).
  const { scene, ground } = useMemo(() => {
    const root = prepare(gltf.scene.clone(true), library, looks, true);
    if (k !== 'terrain') return { scene: root, ground: null };
    // The ground mixes three slot textures by the file's weights (the mining terrain material, with the lawn patches).
    const material = terrainMaterial({ meadow: true });
    (material.userData.sync as (l: MaterialLibrary) => void)(library);
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh && (mesh.material as Material).name === 'look:terrain') mesh.material = material;
    });
    return { scene: root, ground: material };
  }, [gltf.scene, library, looks, k]);
  useEffect(() => () => ground?.dispose(), [ground]);
  // The library swaps its maps when the texture set changes: the ground follows every frame (three assignments).
  useFrame(() => {
    if (ground) (ground.userData.sync as (l: MaterialLibrary) => void)(library);
  });
  useEffect(() => {
    settle(k, true);
    gl.shadowMap.needsUpdate = true;
  }, [scene, k, settle, gl]);
  useEffect(() => {
    if (!onScene) return;
    onScene(k, scene);
    return () => onScene(k, null);
  }, [scene, k, onScene]);
  useEffect(() => {
    if (!onTop) return;
    const box = new Box3().setFromObject(scene);
    if (!box.isEmpty()) onTop(box.max.y);
  }, [scene, onTop]);
  // Scatter: draw the level's share of each small kind and the same trees at every level (homeScatterCount; the export shuffled the
  // instance order, so any prefix is spread out).
  // The shadow refresh for a level change belongs to the sun (its own stage, one refresh per change). A layout
  // effect, so the new count is in place at the commit of the scene stage, never a frame later.
  useLayoutEffect(() => {
    if (k !== 'scatter') return;
    scene.traverse((o) => {
      const im = o as InstancedMesh;
      if (im.isInstancedMesh) im.count = homeScatterCount(im.name, im.userData.total as number, sceneLevel);
    });
  }, [scene, k, sceneLevel]);
  const drawn = <primitive object={scene} position={position ?? [0, 0, 0]} />;
  if (k === 'terrain') return <group name="home-terrain">{drawn}</group>;
  if (k === 'scatter') return <group name="home-scatter">{drawn}</group>;
  return drawn;
}

/** One file of the queue: nothing until its turn, nothing if it fails or times out. */
function ModuleFile({ k, position, onTop }: { k: ModuleKey; position?: [number, number, number]; onTop?: (top: number) => void }) {
  const ctx = useLoaderContext();
  const { settle } = ctx;
  const active = ctx.active(k);
  const settled = ctx.settled(k);
  const onError = useCallback(() => settle(k, false), [settle, k]);
  useEffect(() => {
    if (!active || settled) return;
    const t = setTimeout(() => settle(k, false), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [active, settled, settle, k]);
  if (!active || ctx.failed(k)) return null;
  return (
    <FileBoundary onError={onError}>
      <Suspense fallback={null}>
        <LoadedFile k={k} url={urlOf(ctx.manifest, k)} position={position} onTop={onTop} />
      </Suspense>
    </FileBoundary>
  );
}

/** The sea: one unlit fogged disc at the water height, named `sea` for the scene contract. */
function FlatSea() {
  const { cx, cz } = LAYOUT.island;
  const color = useMemo(() => lin(FLAT_SEA.color), []);
  return (
    <mesh name="sea" rotation={[-Math.PI / 2, 0, 0]} position={[cx, FLAT_SEA.y, cz]} castShadow={false} receiveShadow={false}>
      <circleGeometry args={[FLAT_SEA.radius, FLAT_SEA.segments]} />
      <meshBasicMaterial name="flat-sea" color={color} fog />
    </mesh>
  );
}

/**
 * The terrain, the sea and the habitat place files at their plot (they belong in the `terrain` group). When
 * terrain.glb fails (design 4: the primitive fallback still renders), the classic primitive island with a plinth
 * under every plot stands in for it, under island C lighting. The plants are then not drawn (they stand on the
 * terrain's heights, up to the peaks, and would float over the flat fallback): scatter counts as failed, so the
 * queue still settles.
 */
export function Modules() {
  const ctx = useLoaderContext();
  const habitats = Object.keys(ctx.manifest.files).filter((k) => plotOf(k) && !plotOf(k)!.building);
  const noGround = ctx.failed('terrain');
  const { settle } = ctx;
  const hasScatter = !!ctx.manifest.scatter;
  useEffect(() => {
    if (noGround && hasScatter) settle('scatter', false);
  }, [noGround, hasScatter, settle]);
  return (
    <group name="island-c">
      <ModuleFile k="terrain" />
      <FlatSea />
      {ctx.failed('terrain') && <FallbackIsland />}
      {habitats.map((k) => {
        const p = plotOf(k)!;
        return <ModuleFile key={k} k={k} position={[p.x, p.y, p.z]} />;
      })}
      {hasScatter && !noGround && <ModuleFile k="scatter" />}
    </group>
  );
}

/** A building's place file, drawn inside its `building-<id>` group (already at the plot). Null when not in the manifest. */
export function ModulePlace({ id, onTop }: { id: BuildingId; onTop: (top: number) => void }) {
  const ctx = useLoaderContext();
  if (!ctx.manifest.files[id]) return null;
  return <ModuleFile k={id} onTop={onTop} />;
}
