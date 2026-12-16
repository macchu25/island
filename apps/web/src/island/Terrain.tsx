import type { ReactNode } from 'react';
import { CylinderGeometry, MeshBasicMaterial } from 'three';
import { useUi } from '../state/ui';
import { CloudEntrance } from '../cloud/CloudEntrance';
import { FLAT_SEA } from './c/look';
import { HABITAT_IDS, type HabitatId } from './habitats';
import { BUILDING_IDS, LAYOUT } from './layout';
import { Sign } from './Sign';
import { habitatSignAnchor } from './signs';

/** Plot floor colours of the primitive fallback, one per habitat theme. */
const PLOT_COLORS: Record<HabitatId, string> = {
  metal: '#6d6a6a',
  quarry: '#d8cdb6',
  crystal: '#5b4a5e',
  spring: '#7cc6e8',
  gas: '#a9dc8a',
  noble: '#8d7fb8',
  halogen: '#bfe6a0',
};

const { cx, cz, rx, rz } = LAYOUT.island;

// An invisible, hover-only volume over each habitat plot: its name board shows while the pointer is over the plot. No
// click handler and no stopPropagation, so monster clicks and camera drags are untouched.
const HOVER_GEO = new CylinderGeometry(1, 1, 1, 24);
const HOVER_MAT = new MeshBasicMaterial({ visible: false });

/** Top of a plot plinth above the plot's ground height (the floors are 0.025 above it); plinths reach 0.6 into the ground. */
const PLINTH_TOP = 0.03;
const PLINTH_FOOT = -0.6;

/**
 * The classic island's ground (`island=classic`, and the page when island C cannot load), and island C's ground when
 * its terrain file fails. The old `island.glb` (the 21 x 17 island) no longer fits the layout and is never loaded;
 * the file stays on disk. An ellipse of grass on
 * a sand rim, and a plinth under every plot that rises to the plot's ground height, so monsters, buildings and signs
 * (which stand at that height) are never in the air. Habitat plinths take the theme colour.
 */
export function FallbackIsland() {
  const plinth = (y: number) => ({ height: y + PLINTH_TOP - PLINTH_FOOT, centre: (y + PLINTH_TOP + PLINTH_FOOT) / 2 });
  return (
    <group name="island-fallback">
      <mesh position={[cx, -0.6, cz]} scale={[rx, 1, rz]} receiveShadow>
        <cylinderGeometry args={[1, 1.04, 1.2, 64]} />
        <meshStandardMaterial color="#8ccf6a" roughness={0.95} />
      </mesh>
      <mesh position={[cx, -0.75, cz]} scale={[rx + 1.6, 1, rz + 1.6]} receiveShadow>
        <cylinderGeometry args={[1, 1.03, 1.2, 64]} />
        <meshStandardMaterial color="#f1dfae" roughness={1} />
      </mesh>
      {HABITAT_IDS.map((h) => {
        const p = LAYOUT.habitats[h];
        const k = plinth(p.y);
        return (
          <mesh key={h} name={`plot-${h}`} position={[p.x, k.centre, p.z]} castShadow receiveShadow>
            <cylinderGeometry args={[p.r, p.r * 1.04, k.height, 48]} />
            <meshStandardMaterial color={PLOT_COLORS[h]} roughness={0.9} />
          </mesh>
        );
      })}
      {BUILDING_IDS.map((b) => {
        const p = LAYOUT.buildings[b];
        const k = plinth(p.y);
        return (
          <mesh key={b} name={`plinth-${b}`} position={[p.x, k.centre, p.z]} castShadow receiveShadow>
            <cylinderGeometry args={[p.r, p.r * 1.04, k.height, 48]} />
            <meshStandardMaterial color="#e8dcc0" roughness={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}

/** model: replaces the classic sea and island model (island C supplies its own files); each habitat's sign shows on hover. Signs and hover volumes stand at the plot's ground height. */
export function Terrain({ model }: { model?: ReactNode }) {
  const enterPlace = useUi((s) => s.enterPlace);
  const leavePlace = useUi((s) => s.leavePlace);
  return (
    <group name="terrain">
      {model ?? (
        <>
          <mesh name="sea" rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.9, cz]}>
            <circleGeometry args={[FLAT_SEA.radius, 64]} />
            <meshStandardMaterial color="#4fb3d9" roughness={0.35} metalness={0.05} />
          </mesh>
          <FallbackIsland />
        </>
      )}
      {HABITAT_IDS.map((h) => {
        const p = LAYOUT.habitats[h];
        // Hangs below the rim on the camera side, so the board never covers the monsters on the plot.
        const a = habitatSignAnchor(h);
        if (h === 'gas') return <CloudEntrance key={h} />;
        return (
          <group key={h}>
            <Sign name={`sign-${h}`} place={h} text={p.label} hang="below" position={[a.x, a.y + 0.1, a.z]} />
            <mesh name={`hover-${h}`} geometry={HOVER_GEO} material={HOVER_MAT} position={[p.x, p.y + 0.4, p.z]} scale={[p.r, 0.8, p.r]}
              onPointerOver={() => enterPlace(h)} onPointerOut={() => leavePlace(h)} />
          </group>
        );
      })}
    </group>
  );
}
