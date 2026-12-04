/** `mining=1`: the dock sails to the 3D mining island instead of opening the list panel (off until the island is approved). */
export function miningEnabled(search: string): boolean {
  return new URLSearchParams(search).get('mining') === '1';
}

/** Per-tab storage key of the island the player is on (design 6.1: a reload on the mining island stays there). */
export const SCENE_KEY = 'chemimon.scene';

/** The island to start on: the mining island only when the switch is on and this tab was on it. */
export function storedScene(search: string, storage?: Pick<Storage, 'getItem'>): 'home' | 'mining' {
  if (!miningEnabled(search)) return 'home';
  try {
    return (storage ?? window.sessionStorage).getItem(SCENE_KEY) === 'mining' ? 'mining' : 'home';
  } catch {
    // Storage can be denied (private mode, a sandboxed frame): start on the home island.
    return 'home';
  }
}

/** Remembers (or, for home, forgets) the island for the next load of this tab. Never throws. */
export function rememberScene(scene: 'home' | 'mining'): void {
  try {
    if (scene === 'mining') window.sessionStorage.setItem(SCENE_KEY, 'mining');
    else window.sessionStorage.removeItem(SCENE_KEY);
  } catch {
    // Not remembered: the next load starts on the home island.
  }
}
