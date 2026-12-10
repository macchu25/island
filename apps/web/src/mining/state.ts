import type { ExpeditionView, Place } from '@chemimon/shared';
import { formatRemaining } from '../breeding/SessionList';
import { standPoint, yardKey, type MiningLayout } from './layout';

export type SiteState = 'locked' | 'open' | 'running' | 'ready';
export interface SiteStatus {
  state: SiteState;
  /** While running: when the first of the site's trips is back. */
  readyAt: string | null;
}

const running = (trips: readonly ExpeditionView[], placeId: string) => trips.filter((t) => t.placeId === placeId && t.status === 'running');

/**
 * What a site shows. A trip that is back but not collected yet still has status `running` in the data: it makes the
 * site `ready`, and that wins over a second trip that still runs (design 6.3).
 */
export function siteStatus(place: { id: string; unlocked: boolean }, trips: readonly ExpeditionView[], now: number): SiteStatus {
  if (!place.unlocked) return { state: 'locked', readyAt: null };
  const mine = running(trips, place.id);
  if (mine.length === 0) return { state: 'open', readyAt: null };
  if (mine.some((t) => new Date(t.readyAt).getTime() <= now)) return { state: 'ready', readyAt: null };
  return { state: 'running', readyAt: mine.map((t) => t.readyAt).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0]! };
}

/** The text on a site's sign board. */
export function signText(place: { name: string; permitPrice: number }, status: SiteStatus, now: number): string {
  if (status.state === 'locked') return `${place.name} · ${place.permitPrice} Xu`;
  if (status.state === 'ready') return `${place.name} · Nhận`;
  if (status.state === 'running' && status.readyAt) return `${place.name} · ${formatRemaining(new Date(status.readyAt).getTime() - now)}`;
  return place.name;
}

/** How many trips are back and waiting to be collected. */
export function readyCount(trips: readonly ExpeditionView[], now: number): number {
  return trips.filter((t) => t.status === 'running' && new Date(t.readyAt).getTime() <= now).length;
}

/** The dock's sign on the home island: a dot after the name while a trip waits to be collected. */
export const dockLabel = (label: string, ready: number): string => (ready > 0 ? `${label} •` : label);

export interface Worker {
  tripId: string;
  placeId: string;
  chemicalId: string;
  x: number;
  y: number;
  z: number;
}

/**
 * Where the sent monsters stand: one per trip that is not collected, in the yard of its option. Two trips in one yard
 * stand side by side, the earlier start on the left. The server allows 2 trips in all, so a yard never needs a third
 * spot; a third would share the right one.
 */
export function workers(layout: MiningLayout, trips: readonly ExpeditionView[]): Worker[] {
  const sorted = trips
    .filter((t) => t.status === 'running')
    .slice()
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const taken = new Map<string, number>();
  const out: Worker[] = [];
  for (const t of sorted) {
    const site = layout.sites[t.placeId];
    if (!site) continue;
    const key = yardKey(site, t.optionId);
    const slot = `${t.placeId}/${key}`;
    const index = taken.get(slot) ?? 0;
    taken.set(slot, index + 1);
    out.push({ tripId: t.id, placeId: t.placeId, chemicalId: t.chemicalId, ...standPoint(site, key, index === 0 ? 0 : 1) });
  }
  return out;
}

/**
 * The flags a mine file's `when` reads (manifest.ts): `lab` while the place's rule names a lab the player owns;
 * `trip` and `trip:<option id>` for every trip of the place that is not collected (running or back).
 */
export function mineFlags(place: Pick<Place, 'id' | 'rule'>, trips: readonly ExpeditionView[], ownedLabIds: ReadonlySet<string>): ReadonlySet<string> {
  const flags = new Set<string>();
  if (place.rule.kind === 'lab' && ownedLabIds.has(place.rule.labId)) flags.add('lab');
  for (const t of running(trips, place.id)) {
    flags.add('trip');
    if (t.optionId) flags.add(`trip:${t.optionId}`);
  }
  return flags;
}

/** True when `when` (`flag` or `!flag`) matches the flags. */
export const whenMatches = (when: string, flags: ReadonlySet<string>): boolean =>
  when.startsWith('!') ? !flags.has(when.slice(1)) : flags.has(when);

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
