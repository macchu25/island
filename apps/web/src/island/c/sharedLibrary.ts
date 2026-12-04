import { defaultTextureLoad, MaterialLibrary } from './materials';

/**
 * How long the library is kept after its last user left. The trip between the two islands unmounts one scene and
 * mounts the other; inside this time the new scene gets the same library, so no slot texture is decoded or
 * uploaded again.
 */
export const LIBRARY_LINGER_MS = 10_000;

let held: MaterialLibrary | null = null;
let users = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

/** The one slot material library of the page; made on first use. Every acquire needs one releaseLibrary(). */
export function acquireLibrary(create: () => MaterialLibrary = () => new MaterialLibrary(defaultTextureLoad())): MaterialLibrary {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  held ??= create();
  users += 1;
  return held;
}

/** One user less. With none left, the library is disposed after LIBRARY_LINGER_MS unless someone acquires it first. */
export function releaseLibrary(): void {
  if (users === 0) return;
  users -= 1;
  if (users > 0) return;
  timer = setTimeout(dropLibraryNow, LIBRARY_LINGER_MS);
}

/** Disposes the library now, whoever uses it (tests; nothing in the game calls this). */
export function dropLibraryNow(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  users = 0;
  held?.dispose();
  held = null;
}
