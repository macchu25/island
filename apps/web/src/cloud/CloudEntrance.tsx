import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { LAYOUT } from '../island/layout';
import { Sign } from '../island/Sign';
import { habitatSignAnchor } from '../island/signs';
import { useUi } from '../state/ui';

const plot = LAYOUT.habitats.gas;
const sign = habitatSignAnchor('gas');
const { hill, islets } = LAYOUT.cloudHill;
/** The meadow at the hill's foot that takes the click. */
const MEADOW_R = 7;
/** Where the hill's click volume starts: behind the meadow. */
const HILL_FRONT = plot.z - plot.r - 0.7;

const Hit = () => <meshBasicMaterial visible={false} />;

/**
 * Cloud Hill on the home island: its name board and what the player clicks to fly up. The land is the terrain's, the
 * floating islands and the clouds are HillScenery's; the whole hill and every island over it take the
 * click, through volumes that are never drawn.
 */
export function CloudEntrance() {
  const hover = useHoverCursor();
  const fly = useUi((s) => s.fly);
  const enter = useUi((s) => s.enterPlace);
  const leave = useUi((s) => s.leavePlace);
  return (
    <>
      <Sign name="sign-gas" place="gas" text={plot.label} hang="below" position={[sign.x, sign.y + 0.1, sign.z]} />
      <group onClick={(event) => {
        event.stopPropagation();
        if (event.delta <= CLICK_SLOP_PX) fly('cloud');
      }} onPointerOver={(e) => { hover.onPointerOver(e); enter('gas'); }}
        onPointerOut={() => { hover.onPointerOut(); leave('gas'); }}>
        <mesh name="cloud-meadow" position={[plot.x, plot.y + 0.04, plot.z]}>
          <cylinderGeometry args={[MEADOW_R, MEADOW_R, 0.08, 32]} /><Hit />
        </mesh>
        <mesh name="cloud-hill" position={[hill.x, plot.y, HILL_FRONT - 0.62 * hill.rz]} scale={[0.76 * hill.rx, hill.h - plot.y, 0.62 * hill.rz]}>
          <sphereGeometry args={[1, 24, 12]} /><Hit />
        </mesh>
        {islets.map((i, k) => (
          // The first one, the mill's, is the island the camera flies to.
          <mesh key={i.id} name={k === 0 ? 'hover-gas' : `hover-gas-${i.id}`} position={[i.x, i.y, i.z]} scale={[i.r, i.r * 1.15, i.r]}>
            <sphereGeometry args={[1, 16, 10]} /><Hit />
          </mesh>
        ))}
      </group>
    </>
  );
}
