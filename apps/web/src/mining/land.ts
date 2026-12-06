import { createContext } from 'react';

/** True while the terrain file is drawn. Without it the island is on the flat stand-in ground, each site on a plinth. */
export const LandContext = createContext(false);
