import { scatterCount } from '../../mining/Terrain';
import type { Level } from './quality';

/** The tree kinds of the home island's scatter file: pine-a, pine-b, broad-a and so on. */
const TREE = /^(pine|broad)-/;

/**
 * The share of the file's trees that is drawn, at every level. The owner (2026-12-15): far too many trees. The file
 * of 16f4809 holds 923; this draws about 200. Set it to 1 with the file that is planted for the new numbers.
 */
export const HOME_TREE_SHARE = 0.22;

/**
 * How many of a plant kind's `total` copies the home island draws. Trees are few and placed as groups, so they are
 * the same at every quality level; everything small is thinned by level, as on the mining island.
 */
export function homeScatterCount(kind: string, total: number, level: Level): number {
  return TREE.test(kind) ? Math.ceil(total * HOME_TREE_SHARE) : scatterCount(total, level);
}
