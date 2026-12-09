import type { ThreeEvent } from '@react-three/fiber';
import { useMemo } from 'react';
import { CylinderGeometry, MeshBasicMaterial } from 'three';
import { useCatalog, useExpeditions } from '../api/queries';
import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { BlobShadow } from '../island/IslandMonsters';
import { FLOOR_Y, hash01, MONSTER_ISLAND_SCALE, YAW_JITTER } from '../island/placement';
import { formatFormula } from '../monsters/formatFormula';
import { fxSpecFor } from '../monsters/fx';
import { MonsterFx, type FxItem } from '../monsters/MonsterFx';
import { MonsterModel } from '../monsters/MonsterModel';
import { useUi } from '../state/ui';
import { MINING_LAYOUT } from './layout';
import { workers, type Worker } from './state';

const HIT_GEO = new CylinderGeometry(0.55, 0.55, 1.3, 10).translate(0, 0.65, 0);
const HIT_MAT = new MeshBasicMaterial({ visible: false });
/** Ground point the workers turn towards: in front of the island, below the start camera. */
const FACE = { x: MINING_LAYOUT.island.cx, z: MINING_LAYOUT.island.cz + MINING_LAYOUT.island.rz + 30 };

/**
 * The sent monsters, each working in the yard of its trip, with the same model, scale and effects as on the home
 * island. The group has the home island's name and child names, so the e2e probe reads both islands the same way.
 */
export function Workers() {
  const trips = useExpeditions().data?.trips;
  const catalog = useCatalog().data;
  const openMine = useUi((s) => s.openMine);
  const hover = useHoverCursor();
  const list = useMemo(() => {
    if (!trips || !catalog) return [];
    const monsters = new Map(catalog.monsters.map((m) => [m.chemicalId, m]));
    const chems = new Map(catalog.chemicals.map((c) => [c.id, c]));
    return workers(MINING_LAYOUT, trips).flatMap((w: Worker) => {
      const monster = monsters.get(w.chemicalId);
      const chemical = chems.get(w.chemicalId);
      if (!monster || !chemical) return [];
      const yaw = Math.atan2(FACE.x - w.x, FACE.z - w.z) + (hash01(w.tripId) * 2 - 1) * YAW_JITTER;
      return [{ w, monster, chemical, yaw, phase: hash01(`${w.tripId}#phase`) * 10 }];
    });
  }, [trips, catalog]);
  const fx = useMemo<FxItem[]>(
    () => list.map(({ w, monster, chemical, phase }) => ({ key: w.tripId, assetKey: monster.assetKey, spec: fxSpecFor(chemical, monster), x: w.x, y: w.y + FLOOR_Y, z: w.z, scale: MONSTER_ISLAND_SCALE, phase })),
    [list],
  );
  return (
    <>
      <group name="island-monsters">
        {list.map(({ w, monster, chemical, yaw, phase }) => (
          <group key={w.tripId} name={`island-monster-${w.chemicalId}`} position={[w.x, w.y + FLOOR_Y, w.z]} rotation={[0, yaw, 0]} scale={MONSTER_ISLAND_SCALE}>
            <MonsterModel monster={monster} label={formatFormula(chemical.formula)} phase={phase} />
            <BlobShadow />
            <mesh
              name="hit"
              geometry={HIT_GEO}
              material={HIT_MAT}
              onClick={(e: ThreeEvent<MouseEvent>) => {
                e.stopPropagation();
                if (e.delta <= CLICK_SLOP_PX) openMine(w.placeId);
              }}
              {...hover}
            />
          </group>
        ))}
      </group>
      <MonsterFx items={fx} />
    </>
  );
}
