// ?raw (a string) instead of a JSON import, like the home island's layout: the composite tsconfig only lists .ts/.tsx.
import raw from './layout.json?raw';

/** A flat working area of a site, as an offset from the site centre. */
export interface Yard {
  x: number;
  z: number;
}
export interface Site {
  x: number;
  /** Ground height of the site. Everything placed on the site (shape, sign, monsters, hit volume) adds to it. */
  y: number;
  z: number;
  r: number;
  /** One yard per option id of a choice place (in option order), else the single yard MAIN_YARD. */
  yards: Record<string, Yard>;
}
export interface MiningLayout {
  island: { cx: number; cz: number; rx: number; rz: number };
  pier: { x: number; y: number; z: number; r: number };
  /** Keyed by the place id of the economy data. */
  sites: Record<string, Site>;
}

/** layout.json is the single source of truth of the mining island (the Blender recipe will read it too). */
export const MINING_LAYOUT: MiningLayout = JSON.parse(raw) as MiningLayout;
export const MAIN_YARD = 'main';
/** Distance between the two monsters of a yard: the home island's habitat slot spacing. */
export const STAND_GAP = 2.1;

/** The yard a trip works in: its option's yard, else the site's first yard (no option, or one the layout does not know). */
export function yardKey(site: Site, optionId: string | null): string {
  if (optionId !== null && optionId in site.yards) return optionId;
  return Object.keys(site.yards)[0] ?? MAIN_YARD;
}

/** World position of a standing spot of a yard: index 0 is the left one (seen from the start camera), 1 the right one. */
export function standPoint(site: Site, key: string, index: 0 | 1): { x: number; y: number; z: number } {
  const yard = site.yards[key] ?? { x: 0, z: 0 };
  return { x: site.x + yard.x + (index === 0 ? -STAND_GAP / 2 : STAND_GAP / 2), y: site.y, z: site.z + yard.z };
}
