import { useGLTF } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { CylinderGeometry, MeshBasicMaterial, type Group, type Mesh, type SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { e2eProbeEnabled } from '../island/E2EProbe';
import { BlobShadow } from '../island/IslandMonsters';
import { ModelBoundary } from '../monsters/ModelBoundary';
import { catPose, loop, stretch, type CatFrame, type RoutePoint } from './cat';
import { applyPose, readRig, type CatKind, type CatRig } from './catRig';
import { MINING_DIR } from './manifest';
import { useUi } from '../state/ui';

/** A cat's size on the island: about as tall as a working monster, so it reads from the start view. */
export const CAT_SCALE = 1.5;

export interface CatSpec {
  kind: CatKind;
  /** The stretch of the terrain's route it keeps to, as shares of the route's length. The stretches do not touch, so two cats never meet. */
  span: readonly [from: number, to: number];
  /** How many seconds into its round it is when the island is drawn. */
  start: number;
}

/**
 * The island's cats (samples): the thief prowls by the pier, the gentleman strolls the ground inland of it (its
 * cape is wider than a bridge's deck, so its stretch ends before the bridge), the engineer keeps the bridge, and
 * the miner works the ground from past the bridge up to Mỏ sắt (its pickaxe reaches too far for a deck).
 */
export const CATS: readonly CatSpec[] = [
  { kind: 'thief', span: [0.03, 0.22], start: 0 },
  { kind: 'gentleman', span: [0.27, 0.46], start: 5 },
  { kind: 'engineer', span: [0.51, 0.72], start: 2 },
  { kind: 'miner', span: [0.77, 1], start: 3 },
];
/**
 * The cats that stand in a room and never walk the island. Their files are kept apart from the mining island's,
 * so a room opened from the home island asks for no island file.
 */
const ROOM_CATS: readonly CatKind[] = ['merchant', 'chemist'];
export const CATS_DIR = '/assets/cats';
export const catUrl = (kind: CatKind) => `${ROOM_CATS.includes(kind) ? CATS_DIR : MINING_DIR}/cat-${kind}.glb`;

/**
 * With the test probe on, the cats' clock can stand at a time (screenshots, tests): `cat=<seconds>` in the address,
 * or `window.__catSeconds` set while the page runs (a strip of frames without reloading). Read once: the probe's
 * switch and the address do not change while the page lives.
 */
export function pinnedClock(): (() => number | null) | null {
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

/**
 * A cat's file as a skeleton this caller owns: a skeleton-aware copy (the skin's geometry and materials stay shared
 * with the cached file, the bones are the copy's own), read as a rig. Null when the file has no usable skeleton.
 */
export function useCatRig(kind: CatKind): CatRig | null {
  const gltf = useGLTF(catUrl(kind));
  const rig = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    copy.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      // The skin's bounds are those of its rest pose at the file's origin; the bones carry it elsewhere.
      o.frustumCulled = false;
      // A file can mark its picture as holding its own light (glTF's unlit material: the loader makes it a basic
      // one). Such a cat is shown as it is painted: the island's golden-hour sun does not reach a basic material,
      // and its AgX tone mapping, which would turn the picture's yellow to peach, is left off for it.
      for (const m of [(o as Mesh).material].flat()) if ((m as MeshBasicMaterial).isMeshBasicMaterial) m.toneMapped = false;
    });
    return readRig(copy);
  }, [gltf.scene]);
  // The copy's skeleton sends its bone matrices to the GPU as a texture: released when the caller leaves (the
  // renderer makes it again if the skeleton is drawn again). The geometry and materials are the cached file's.
  useEffect(() => {
    if (!rig) return undefined;
    return () => rig.scene.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) (o as SkinnedMesh).skeleton.dispose();
    });
  }, [rig]);
  return rig;
}

/** What a click on a cat hits: an unseen post about the cat (its skin's own bounds are those of its rest pose). */
const HIT_GEO = new CylinderGeometry(0.4, 0.4, 1, 10);
const HIT_MAT = new MeshBasicMaterial({ visible: false });

function LoadedCat({ points, cat }: { points: readonly RoutePoint[]; cat: CatSpec }) {
  const route = useMemo(() => loop(stretch(points, cat.span[0], cat.span[1])), [points, cat]);
  const rig = useCatRig(cat.kind);
  const frame = useMemo<CatFrame | null>(() => rig && { half: rig.frame.half * CAT_SCALE, pace: rig.frame.pace }, [rig]);
  const openCat = useUi((s) => s.openCat);
  const hover = useHoverCursor();
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > CLICK_SLOP_PX) return;
    openCat(cat.kind);
  };
  const root = useRef<Group>(null);
  const pinned = useMemo(() => pinnedClock(), []);

  // A system that asks for less motion does not stop the cats: they are the island's life, slow and small, as the
  // home island's creatures are. The trip by ship and the mines' machines do follow that setting.
  // The cat's own clock: it runs only while frames are drawn, so the cat waits while a room covers the island.
  const clock = useRef(0);

  useFrame((_, delta) => {
    const g = root.current;
    if (!g || !rig || !frame) return;
    clock.current += Math.min(delta, 0.25);
    const seconds = (pinned?.() ?? clock.current) + cat.start;
    applyPose(rig, g, catPose(route, frame, seconds), seconds, 1, cat.kind);
  });

  if (!rig) return null;
  return (
    <group ref={root} name={`mining-cat-${cat.kind}`} scale={CAT_SCALE}>
      <primitive object={rig.scene} />
      <mesh name={`hit-cat-${cat.kind}`} geometry={HIT_GEO} material={HIT_MAT} position={[0, 0.5, 0]} onClick={onClick} {...hover} />
      <group scale={0.62}>
        <BlobShadow />
      </group>
    </group>
  );
}

/**
 * The island's cats (samples): upright cats with a job each, walking their own stretch of the terrain's route and
 * busy for a while at each end of it. Drawn only on the terrain (the route's heights are the terrain's); a file
 * that fails, is late, or has no skeleton draws no cat and leaves the others alone.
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
