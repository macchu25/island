import { createContext } from 'react';

/**
 * What the island stands on. `pending`: not known yet (manifest or terrain still loading): nothing of the ground or
 * the mines is drawn, so the failure state never flashes. `terrain`: the terrain file. `flat`: the flat stand-in
 * ground, each site on a plinth (no terrain listed, or it failed).
 */
export type LandState = 'pending' | 'terrain' | 'flat';

/** True while the terrain file is drawn. */
export const LandContext = createContext(false);
