// ?raw (a string) instead of a JSON import: the composite tsconfig only lists .ts/.tsx files under src.
import raw from './layout.json?raw';

export interface Plot {
  x: number;
  /** Ground height of the plot: the terrain is flat at y inside r; floors are 0.025 above it. */
  y: number;
  z: number;
  r: number;
  label: string;
  /** Optional label-sign offset from the plot centre (default: front rim, x 0, z r). The dock's plot reaches over water. */
  sign?: { x: number; z: number };
}
export interface HabitatPlot extends Plot {
  theme: string;
}
export type BuildingId = 'breeding' | 'extractor' | 'codex' | 'market' | 'dock' | 'workshop';

export interface IslandLayout {
  island: { cx: number; cz: number; rx: number; rz: number };
  buildings: Record<BuildingId, Plot>;
  habitats: Record<'noble' | 'halogen' | 'metal' | 'gas' | 'crystal' | 'spring' | 'quarry', HabitatPlot>;
  /** Plot ids the opening camera view must show; zooming out shows every plot. */
  start: string[];
  /** Terrain-only keys (the Blender terrain recipe reads them): the river course source to sea as [x, z], the pond, hill tops, the path graph. */
  river: [number, number][];
  pond: { x: number; z: number; r: number };
  peaks: { name: string; x: number; z: number; h: number; r: number }[];
  paths: (string | [number, number])[][];
  /**
   * Land levels (round 5, optional until the new ground ships): `heights` from the coast inland, `edges` the lines
   * between them, west to east as [x, z, width]; north of line i (smaller z) the land stands at heights[i + 1].
   */
  levels?: { heights: number[]; edges: [number, number, number][][] };
  /** The mountain range's crest as [x, z, height], and its spurs running down across the levels. */
  ridge?: [number, number, number][];
  spurs?: [number, number, number][][];
  /**
   * Cloud Hill, the way up to the cloud map: the wide hill the terrain recipe raises behind the plot `gas`, and the
   * floating islands over it (art/blender/home/islets.py builds them, apps/web/src/cloud draws and moves them).
   * An islet's y is its lawn at the rim, `depth` how far its rock reaches down. `steps`: floating stones, [x, y, z, r].
   */
  /** The mining dock (art/blender/home/dock.py), plot space: where its parts stand on land and in the sea, and the click volumes over them. */
  harbour: {
    house: { x: number; z: number; w: number; d: number };
    crane: { x: number; z: number; tipX: number; tipZ: number };
    /** The stone wharf in the sea beyond the pier: its rectangle and top, the lower landing where the pier comes in, its bollards (x). */
    wharf: { x0: number; x1: number; z0: number; z1: number; top: number; landing: { x0: number; x1: number; z1: number }; bollards: number[] };
    hall: { x0: number; x1: number; z0: number; z1: number };
    tower: { x: number; z: number; w: number };
    wharfCrane: { x: number; z: number; tipX: number; tipZ: number };
    /** length and beam before `scale`; x is the hull's middle before it, the stern stays where it is. */
    ship: { x: number; z: number; length: number; beam: number; yaw: number; scale: number };
    /** The plot's own click cylinder stops here: the file's top is the flag of the tower out on the wharf. */
    plotTop: number;
    hits: { id: string; x: number; y: number; z: number; w: number; h: number; d: number }[];
  };
  cloudHill: {
    hill: { x: number; z: number; rx: number; rz: number; h: number };
    islets: { id: string; x: number; y: number; z: number; r: number; depth: number }[];
    steps: [number, number, number, number][];
  };
}

/** layout.json is the single source of truth (shared with the Blender island recipe). */
export const LAYOUT: IslandLayout = JSON.parse(raw) as IslandLayout;
export const BUILDING_IDS: readonly BuildingId[] = ['breeding', 'extractor', 'codex', 'market', 'dock', 'workshop'];
