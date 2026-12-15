import { Canvas, useFrame } from '@react-three/fiber';
import { Suspense, useMemo, useRef } from 'react';
import { NeutralToneMapping, type Group } from 'three';
import { ModelBoundary } from '../monsters/ModelBoundary';
import { LocalEnvironment } from '../three/LocalEnvironment';
import { standPose } from './cat';
import { applyPose, type CatKind } from './catRig';
import { pinnedClock, useCatRig } from './MiningCats';

/** The stage's camera: level with the cat's chest, far enough that a cat one unit tall, with what it holds out, keeps a margin in the stage. */
const CAMERA = { position: [0, 0.6, 3.1] as [number, number, number], fov: 25 };
const LOOK_AT = [0, 0.5, 0] as const;
/** On a card the cat is turned a little to its left, so its side and what it carries show as well as its face. */
const TURN = 0.4;

/**
 * A cat in 3D as its card or its room shows it: standing at ease, breathing, its tail swaying (a room's cat also
 * looks from side to side: its kind's own idle). The same file and the same pose code as on the island, with no
 * route. A painted (unlit) cat shows its own colours; a lit one gets the codex's light. A system that asks
 * for less motion does not freeze it. A file that fails or has no skeleton leaves the stage empty. `face` turns the whole cat about the
 * vertical, in radians: 0 faces the viewer.
 */
export function CatIdle({ kind, face = TURN }: { kind: CatKind; face?: number }) {
  return (
    <Canvas camera={CAMERA} gl={{ toneMapping: NeutralToneMapping }} onCreated={({ camera }) => camera.lookAt(...LOOK_AT)}>
      <hemisphereLight args={['#e6f4ff', '#7c9a5c', 1.1]} />
      <directionalLight position={[3, 5, 2]} intensity={1.6} />
      <LocalEnvironment />
      <ModelBoundary fallback={null}>
        <Suspense fallback={null}>
          <Standing kind={kind} face={face} />
        </Suspense>
      </ModelBoundary>
    </Canvas>
  );
}

/** The cat itself, standing at ease on its stage. */
export function Standing({ kind, face }: { kind: CatKind; face: number }) {
  const rig = useCatRig(kind);
  // The turn is the pose's own: the feet are placed for it. A turn of a group around the cat would leave them where
  // an unturned cat puts them, one ahead of the other.
  const pose = useMemo(() => rig && standPose(rig.frame, face), [rig, face]);
  const root = useRef<Group>(null);
  // With the test probe on, the stage's clock can stand at a time, as the island cats' can (a strip of frames).
  const pinned = useMemo(() => pinnedClock(), []);
  const clock = useRef(0);
  useFrame((_, delta) => {
    const g = root.current;
    if (!g || !rig || !pose) return;
    clock.current += Math.min(delta, 0.25);
    applyPose(rig, g, pose, pinned?.() ?? clock.current, 1, kind);
  });
  if (!rig) return null;
  return (
    <group ref={root} name={`card-cat-${kind}`}>
      <primitive object={rig.scene} />
    </group>
  );
}
