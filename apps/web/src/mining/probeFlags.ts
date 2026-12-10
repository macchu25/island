// End-to-end tests only (E2EProbe, page opened with `?e2e`): the flags of a site can be forced, and the flags each
// site shows are recorded. Nothing calls these in the game.
const forced = new Map<string, ReadonlySet<string>>();
const shown = new Map<string, readonly string[]>();
const listeners = new Set<() => void>();
let forcedVersion = 0;

/** Overrides the flags of site `id` until called again with null. */
export function forceMineFlags(id: string, flags: readonly string[] | null): void {
  if (flags) forced.set(id, new Set(flags));
  else forced.delete(id);
  forcedVersion += 1;
  for (const l of listeners) l();
}
export const forcedMineFlags = (id: string): ReadonlySet<string> | undefined => forced.get(id);
/** For useSyncExternalStore: a number that changes whenever a forced set changes. */
export const subscribeForcedFlags = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const forcedFlagsVersion = (): number => forcedVersion;
/** The flags site `id` shows now, sorted; empty for a site not drawn. */
export const shownMineFlags = (id: string): string[] => [...(shown.get(id) ?? [])];
export function recordShownFlags(id: string, flags: readonly string[] | null): void {
  if (flags) shown.set(id, flags);
  else shown.delete(id);
}
