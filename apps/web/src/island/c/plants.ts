import { scatterCount } from '../../mining/Terrain';
import type { Level } from './quality';

/** The tree kinds of the home island's scatter file: pine-a, pine-b, broad-a and so on. */
const TREE = /^(pine|broad)-/;

/**
 * How many of a plant kind's `total` copies the home island draws. Trees are few (about 200, the owner's wish of
 * 2026-12-15: not a forest) and planted as groups and avenue pairs, so all are drawn at every level; everything small
 * is thinned by level, as on the mining island.
 */
export function homeScatterCount(kind: string, total: number, level: Level): number {
  return TREE.test(kind) ? total : scatterCount(total, level);
}
