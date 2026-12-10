import { localLevelStore, type LevelStore } from '../island/c/quality';
import { readQualityEnv, type QualityEnv } from '../island/c/useQuality';

export const MINING_STORAGE_KEY = 'chemimon.mining.level';

/**
 * Where the mining island keeps its settled quality level: under its own key. The two islands cost a GPU different
 * amounts (other triangle counts, other shaders), so a level one of them settled on must not become the other's
 * start. Before the mining island has settled once, it starts from the home island's level (read only).
 */
export function miningLevelStore(storage?: () => Storage | undefined): LevelStore {
  const own = localLevelStore(storage, MINING_STORAGE_KEY);
  const home = localLevelStore(storage);
  return { read: () => own.read() ?? home.read(), write: (level) => own.write(level), clear: () => own.clear() };
}

/**
 * The quality controller's surroundings on the mining island: the home island's (the page's query string, the
 * player's choice in "Cài đặt") with the mining store.
 */
export function miningQualityEnv(): QualityEnv {
  return { ...readQualityEnv(), store: miningLevelStore() };
}
