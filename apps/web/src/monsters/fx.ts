import { parseFormula } from '@chemimon/chem-engine';
import type { ChemicalDef, MonsterDef } from '@chemimon/shared';

/** Most atom dots drawn around one monster (S8 has 8; nothing in the catalog has more). */
export const MAX_ATOMS = 8;

/** Colour of each element's atom dot: the usual model-kit colours, brightened so a dot reads as a small light. */
export const ATOM_COLORS: Readonly<Record<string, string>> = {
  H: '#ffffff', He: '#d9ffff', C: '#9a9a9a', N: '#6f8cff', O: '#ff5a4a', F: '#9be85a', Ne: '#ff9d7e', Na: '#b77bff',
  Mg: '#9be35a', Al: '#d8c2c2', Si: '#f0c8a0', P: '#ff8a1e', S: '#ffe030', Cl: '#3df03d', Ar: '#80d1e3', K: '#b26bff',
  Ca: '#7dff5a', Fe: '#e06633', Cu: '#e0903a', Zn: '#9a9dcc', Ag: '#e0e0e0', I: '#c04dc0', Au: '#ffd123', Hg: '#c8c8e0',
  Pb: '#8a8c94',
};
export const ATOM_FALLBACK = '#ffffff';

/** One entry per atom of the formula, grouped by element: "Mg(OH)2" gives Mg, O, O, H, H. A bad formula gives none. */
export function atomsOf(formula: string): string[] {
  let counts: Record<string, number>;
  try {
    counts = parseFormula(formula);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const [el, n] of Object.entries(counts)) for (let i = 0; i < n; i++) out.push(el);
  return out.slice(0, MAX_ATOMS);
}

/** What the effects around one monster are derived from. Everything comes from the catalog, nothing is hand-picked. */
export interface FxSpec {
  /** Orbiting atom dots, one per atom of the formula. */
  atoms: string[];
  /** Gas: motes rise and a smoke trail falls from a floater. Liquid: drops fall. Solid: aura and atoms only. */
  phase: ChemicalDef['phaseAt25C'];
  /** Aura colour: the monster's own colour. */
  color: string;
}

export function fxSpecFor(chemical: Pick<ChemicalDef, 'formula' | 'phaseAt25C'>, monster: Pick<MonsterDef, 'color'>): FxSpec {
  return { atoms: atomsOf(chemical.formula), phase: chemical.phaseAt25C, color: monster.color };
}

export const MOTES = 8;
export const PUFFS = 3;
export const DROPS = 3;

/** Sprite slots one monster needs in the shared batch: its aura, its atoms, and the particles of its phase. */
export function fxSlots(spec: FxSpec): number {
  return 1 + spec.atoms.length + (spec.phase === 'gas' ? MOTES + PUFFS : spec.phase === 'liquid' ? DROPS : 0);
}
