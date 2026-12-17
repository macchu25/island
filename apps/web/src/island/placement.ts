import type { ChemicalDef, MonsterDef } from '@chemimon/shared';
import { formatFormula } from '../monsters/formatFormula';
import { HABITAT_IDS, habitatFor, habitatMembers, habitatSlots, type HabitatId } from './habitats';
import { LAYOUT } from './layout';

export interface Placed {
  monster: MonsterDef;
  habitat: HabitatId;
  x: number;
  /** Height of the floor the monster stands on: its plot's ground height plus FLOOR_Y. */
  y: number;
  z: number;
  /** Rotation about Y: towards the start camera plus a small per-monster variation. */
  yaw: number;
  /** Seconds added to the animation clock, so neighbours do not bob in sync. */
  phase: number;
  count: number;
  label: string | undefined;
}

/**
 * Monsters are drawn larger on the island than their 1-unit model so they read from the map view.
 * Bounded by slot spacing: islandFootprint.test checks the real model widths never overlap at this scale.
 */
export const MONSTER_ISLAND_SCALE = 1.3;
/** Height of a habitat floor above its plot's ground height (`y` in the layout); monsters stand on it. */
export const FLOOR_Y = 0.025;

/**
 * Ground point the monsters turn towards: in front of the island's front shore (z 25.5) by 4, about below the start
 * camera (z 29 on 16:9).
 */
export const FACE_POINT = { x: LAYOUT.island.cx, z: LAYOUT.island.cz + LAYOUT.island.rz + 4 } as const;
/** Largest yaw variation either side of facing the camera, radians (about 14 degrees). */
export const YAW_JITTER = 0.25;

/** FNV-1a string hash mapped to [0, 1). Deterministic per chemical id. */
export function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

/**
 * Groups that do not stand on the home island. The gases' plot is the way up to Cloud Hill, and the game's owner wants no
 * monsters there: H2, N2 and O2 stay in the player's collection, the codex and every room.
 */
export const OFF_ISLAND: ReadonlySet<HabitatId> = new Set<HabitatId>(['gas']);

type Catalog = { chemicals: Pick<ChemicalDef, 'id' | 'formula' | 'kind' | 'family' | 'phaseAt25C'>[]; monsters: MonsterDef[] };

/**
 * Every owned species (count > 0) that has a monster gets one spot in the habitat of its group (OFF_ISLAND has none).
 * A species' slot is its catalog index inside the habitat, so breeding something new never moves the others.
 */
export function placeOwned(catalog: Catalog, inventory: readonly { chemicalId: string; count: number }[]): Placed[] {
  const owned = new Map(inventory.filter((s) => s.count > 0).map((s) => [s.chemicalId, s.count]));
  const byChem = new Map(catalog.monsters.map((m) => [m.chemicalId, m]));
  const chemById = new Map(catalog.chemicals.map((c) => [c.id, c]));
  const out: Placed[] = [];
  for (const habitat of HABITAT_IDS) {
    if (OFF_ISLAND.has(habitat)) continue;
    const members = habitatMembers(catalog.chemicals, habitat);
    const plot = LAYOUT.habitats[habitat];
    const slots = habitatSlots(plot, members.length);
    members.forEach((id, i) => {
      const count = owned.get(id);
      const monster = byChem.get(id);
      if (!count || !monster) return;
      const slot = slots[i]!;
      const h = hash01(id);
      const yaw = Math.atan2(FACE_POINT.x - slot.x, FACE_POINT.z - slot.z) + (h * 2 - 1) * YAW_JITTER;
      const formula = chemById.get(id)?.formula;
      out.push({ monster, habitat, x: slot.x, y: plot.y + FLOOR_Y, z: slot.z, yaw, phase: hash01(`${id}#phase`) * 10, count, label: formula ? formatFormula(formula) : undefined });
    });
  }
  return out;
}
