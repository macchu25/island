import type { MonsterDef } from '@chemimon/shared';
import { useGLTF } from '@react-three/drei';
import { Suspense, useMemo } from 'react';
import { Box3, type Object3D } from 'three';
import { useCatalog } from '../api/queries';
import { fusedColorsFor } from './fusedColors';
import { useMonsterManifest } from './manifest';
import { ModelBoundary } from './ModelBoundary';
import { GLTF_FLOAT, GLTF_STANDING, HOVER_EPSILON, setModelSize, type Measured } from './modelSize';
import type { MonsterAnimation } from './motion';
import { LABEL_GAP, MonsterRig } from './MonsterRig';
import { PlaceholderMonster } from './PlaceholderMonster';

// One bounding-box pass per loaded file, shared by every clone.
const measured = new WeakMap<Object3D, Measured>();
function measure(scene: Object3D): Measured {
  let m = measured.get(scene);
  if (!m) {
    const box = new Box3().setFromObject(scene);
    m = box.isEmpty()
      ? { top: 1, bottom: 0, width: 1, hovering: false }
      : { top: box.max.y, bottom: box.min.y, width: Math.max(box.max.x - box.min.x, box.max.z - box.min.z), hovering: box.min.y > HOVER_EPSILON };
    measured.set(scene, m);
  }
  return m;
}

interface BodyProps {
  label?: string;
  badge?: string;
  animation?: MonsterAnimation;
  phase?: number;
}

function GltfMonster({ url, assetKey, ...rig }: BodyProps & { url: string; assetKey: string }) {
  const gltf = useGLTF(url);
  // clone(true) shares geometry and materials with the cached original: only the node tree is copied.
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const size = measure(gltf.scene);
  setModelSize(assetKey, size);
  const { top, hovering } = size;
  return (
    <MonsterRig name={`gltf-${assetKey}`} labelY={top + LABEL_GAP} style={hovering ? GLTF_FLOAT : GLTF_STANDING} {...rig}>
      <primitive object={scene} />
    </MonsterRig>
  );
}

export function MonsterModel({ monster, ...body }: BodyProps & { monster: MonsterDef }) {
  const manifest = useMonsterManifest();
  const catalog = useCatalog().data;
  const fusedColors = useMemo(() => fusedColorsFor(monster, catalog), [monster, catalog]);
  const placeholder = <PlaceholderMonster monster={monster} fusedColors={fusedColors} {...body} />;
  if (!manifest.data?.includes(monster.assetKey)) return placeholder;
  return (
    <ModelBoundary key={monster.assetKey} fallback={placeholder}>
      <Suspense fallback={placeholder}>
        <GltfMonster url={`/assets/monsters/${monster.assetKey}.glb`} assetKey={monster.assetKey} {...body} />
      </Suspense>
    </ModelBoundary>
  );
}
