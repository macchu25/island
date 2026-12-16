import { useGLTF } from '@react-three/drei';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { MeshBasicMaterial, SphereGeometry, type Group, type SkinnedMesh } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { pinnedClock } from '../mining/MiningCats';
import { ModelBoundary } from '../monsters/ModelBoundary';
import { useUi } from '../state/ui';
import { applyFlight, flightAt, PARKED, PILOT_SCALE, PILOT_URL, readPilot, turnAt, WIND, type Air, type PilotRig } from './pilot';

/** The picture holds its own daylight and no lamp reaches it: each layer's light is laid over it as a tint. */
const TINT = ['#ffffff', '#dccbe4', '#8ea4d6'];

/** A copy of the file this caller owns: its bones and its material (the geometry and the picture stay the cached file's). */
function usePilotRig(tint = '#ffffff'): PilotRig | null {
  const gltf = useGLTF(PILOT_URL);
  const { rig, skins } = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    const found: SkinnedMesh[] = [];
    copy.traverse((o) => {
      const skin = o as SkinnedMesh;
      if (!skin.isSkinnedMesh) return;
      // The skin's bounds are those of its rest pose at the file's origin; the bones carry it elsewhere.
      skin.frustumCulled = false;
      skin.material = (skin.material as MeshBasicMaterial).clone();
      skin.material.toneMapped = false;
      found.push(skin);
    });
    return { rig: readPilot(copy), skins: found };
  }, [gltf.scene]);
  useEffect(() => { for (const s of skins) (s.material as MeshBasicMaterial).color.set(tint); }, [skins, tint]);
  useEffect(() => () => {
    for (const s of skins) { s.skeleton.dispose(); (s.material as MeshBasicMaterial).dispose(); }
  }, [skins]);
  return rig;
}

/** What a click on the cat hits: a ball about the cat and the middle of its wing. */
const HIT_GEO = new SphereGeometry(0.46, 12, 8);
const HIT_MAT = new MeshBasicMaterial({ visible: false });

function Flying({ level, still }: { level: number; still: boolean }) {
  const rig = usePilotRig(TINT[level]);
  const root = useRef<Group>(null);
  const openCat = useUi((s) => s.openCat);
  const busy = useUi((s) => !!s.flight);
  const hover = useHoverCursor();
  const pinned = useMemo(() => pinnedClock(), []);
  // It starts where it comes toward the player. The clock runs only while frames are drawn.
  const clock = useRef(PARKED - 6);
  useFrame((_, delta) => {
    const g = root.current;
    if (!g || !rig) return;
    if (!still) clock.current += Math.min(delta, 0.25);
    const seconds = still ? PARKED : pinned?.() ?? clock.current;
    const f = flightAt(seconds, level);
    g.position.set(f.x, f.y, f.z);
    g.rotation.set(f.pitch, f.yaw, f.bank, 'YXZ');
    applyFlight(rig, seconds, { wind: WIND[level] ?? 1, alive: still ? 0 : 1, turnAt });
  });
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta <= CLICK_SLOP_PX && !busy) openCat('pilot');
  };
  if (!rig) return null;
  return (
    <group ref={root} name="cloud-cat-pilot" scale={PILOT_SCALE}>
      <primitive object={rig.scene} />
      <mesh name="hit-cat-pilot" geometry={HIT_GEO} material={HIT_MAT} onClick={onClick} {...hover} />
    </group>
  );
}

/** The pilot cat over Đồi Mây, on its round of the islands. A file that fails or is late draws no cat and leaves the sky alone. */
export function PilotCat(props: { level: number; still: boolean }) {
  return (
    <ModelBoundary fallback={null}>
      <Suspense fallback={null}>
        <Flying {...props} />
      </Suspense>
    </ModelBoundary>
  );
}

const CARD_AIR: Air = { wind: 1, alive: 1, turnAt: () => 0 };

function Hovering() {
  const rig = usePilotRig();
  const root = useRef<Group>(null);
  const pinned = useMemo(() => pinnedClock(), []);
  const clock = useRef(0);
  useFrame((_, delta) => {
    const g = root.current;
    if (!g || !rig) return;
    clock.current += Math.min(delta, 0.25);
    const s = pinned?.() ?? clock.current;
    g.position.y = 0.02 * Math.sin(s * 0.9);
    g.rotation.set(0.04 * Math.cos(s * 0.9), 0.4 + 0.12 * Math.sin(s * 0.5), 0.06 * Math.sin(s * 0.8), 'YXZ');
    applyFlight(rig, s, CARD_AIR);
  });
  return rig && <group ref={root} name="card-cat-pilot"><primitive object={rig.scene} /></group>;
}

/** The card's stage: the cat under its glider, hanging in the wind. Wider than a standing cat, so its camera is further back. */
export function PilotStage() {
  return (
    <Canvas camera={{ position: [0, 0.02, 3.5], fov: 25 }} onCreated={({ camera }) => camera.lookAt(0, 0, 0)}>
      <ModelBoundary fallback={null}>
        <Suspense fallback={null}>
          <Hovering />
        </Suspense>
      </ModelBoundary>
    </Canvas>
  );
}
