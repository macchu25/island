import { useEffect, useMemo } from 'react';
import { Batch, TAU } from './geometry';
import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { LAYOUT } from '../island/layout';
import { Sign } from '../island/Sign';
import { habitatSignAnchor } from '../island/signs';
import { useUi } from '../state/ui';

const plot = LAYOUT.habitats.gas;
const sign = habitatSignAnchor('gas');

function meadow() {
  const b = new Batch();
  b.column([0, -0.15, 0], 2.84, 2.68, 0.33, '#63843c', 32);
  b.column([0, 0.008, 0], 2.11, 2.1, 0.02, '#dfb25a', 32);
  b.column([0, 0.011, 0], 1.99, 1.99, 0.02, '#77a452', 32);
  for (let i = 0; i < 40; i++) {
    const angle = i * TAU / 40;
    const x = Math.cos(angle), z = Math.sin(angle);
    b.rock([x * 2.59, 0.02, z * 2.59], [0.23, 0.12 + Math.abs(0.075 * Math.sin(i)), 0.26], i % 3 ? '#b1af8e' : '#d0c391', angle);
    if (i % 4 !== 0) b.rock([x * 2.28, 0.056, z * 2.28], [0.08, 0.11, 0.083], i % 2 ? '#ffcf49' : '#fff5d4');
  }
  for (const side of [-1, 1]) {
    b.column([side * 1.54, 0.43, -1.41], 0.26, 0.16, 0.86, '#795332', 9);
    b.column([side * 1.54, 0.9, -1.41], 0.3, 0.33, 0.11, '#ffd76b', 9);
  }
  return b.finish();
}

/** The hit disc sits under the gas monsters so they keep their own detail action. */
export function CloudEntrance() {
  const hover = useHoverCursor();
  const platform = useMemo(meadow, []);
  useEffect(() => () => platform.dispose(), [platform]);
  const fly = useUi((s) => s.fly);
  const enter = useUi((s) => s.enterPlace);
  const leave = useUi((s) => s.leavePlace);
  return (
    <>
      <Sign name="sign-gas" place="gas" text={plot.label} hang="below" position={[sign.x, sign.y + 0.1, sign.z]} />
      <mesh name="cloud-platform" geometry={platform} position={[plot.x, plot.y, plot.z]} receiveShadow><meshLambertMaterial vertexColors /></mesh>
      <group onClick={(event) => {
        event.stopPropagation();
        if (event.delta <= CLICK_SLOP_PX) fly('cloud');
      }} onPointerOver={(e) => { hover.onPointerOver(e); enter('gas'); }}
        onPointerOut={() => { hover.onPointerOut(); leave('gas'); }}>
        <mesh name="cloud-meadow" position={[plot.x, plot.y + 0.04, plot.z]}>
          <cylinderGeometry args={[plot.r, plot.r, 0.08, 32]} />
          <meshBasicMaterial visible={false} />
        </mesh>
        <group name="cloud-arch" position={[plot.x, plot.y + 0.94, plot.z - 1.41]}>
          <mesh><torusGeometry args={[1.8, 0.1, 8, 36, Math.PI]} /><meshStandardMaterial color="#d09847" /></mesh>
          <mesh><torusGeometry args={[1.64, 0.036, 6, 36, Math.PI]} /><meshBasicMaterial color="#fff6be" /></mesh>
          <mesh name="hover-gas" position={[0, 1.72, 0]}>
            <icosahedronGeometry args={[0.36, 0]} /><meshStandardMaterial color="#75ebed" emissive="#247c9a" />
          </mesh>
          <mesh position={[0, 1.72, 0]}><torusGeometry args={[0.42, 0.06, 6, 20]} /><meshStandardMaterial color="#ffcc68" /></mesh>
          <mesh position={[0, 1.27, 0]}>
            <boxGeometry args={[3.7, 1.64, 0.26]} /><meshBasicMaterial visible={false} />
          </mesh>
          {[-1, 1].map(side => (
            <group key={side} position={[side * 1.65, 0.06, 0]}>
              <mesh><sphereGeometry args={[0.55, 12, 8]} /><meshStandardMaterial color="#fffaf0" /></mesh>
              <mesh position={[0.42, -0.13, 0.12]}><sphereGeometry args={[0.36, 12, 8]} /><meshStandardMaterial color="#d3f3ff" /></mesh>
              <mesh position={[-0.42, -0.16, 0.12]}><sphereGeometry args={[0.32, 12, 8]} /><meshStandardMaterial color="#eefcff" /></mesh>
            </group>
          ))}
        </group>
      </group>
    </>
  );
}
