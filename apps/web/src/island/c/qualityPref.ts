import { useSyncExternalStore } from 'react';
import type { Level, QualityPref } from './quality';

export type { QualityPref } from './quality';

/*
 * The bridge between the "Cài đặt" panel (page DOM) and the island C scene (inside the Canvas, its own React root):
 * - in: the player's quality preference, kept in localStorage under PREF_KEY as text, 'auto' or '0'..'4';
 * - out: the level the scene is really drawn at (every stage of the last change has landed), published by the scene.
 * Two small module-level stores, read with useSyncExternalStore on either side.
 */

export const PREF_KEY = 'chemimon.quality.pref';

/** 'auto', or the level a stored text names; anything else is 'auto'. */
export function parsePref(raw: string | null | undefined): QualityPref {
  return typeof raw === 'string' && /^[0-4]$/.test(raw) ? (Number(raw) as Level) : 'auto';
}

const local = () => (typeof window === 'undefined' ? undefined : window.localStorage);

/** The stored preference; no storage, or storage that throws (private mode), reads as 'auto'. */
export function readQualityPref(storage: () => Storage | undefined = local): QualityPref {
  try {
    return parsePref(storage()?.getItem(PREF_KEY));
  } catch {
    return 'auto';
  }
}

export function writeQualityPref(pref: QualityPref, storage: () => Storage | undefined = local): void {
  try {
    storage()?.setItem(PREF_KEY, String(pref));
  } catch {
    // No storage: the choice holds for this page only.
  }
}

/* ---------- The live preference ---------- */

let pref: QualityPref | null = null;
const prefListeners = new Set<() => void>();

export function getQualityPref(): QualityPref {
  return (pref ??= readQualityPref());
}

/** The player chose: stored, and every listener (the scene's controller, the panel) hears it. */
export function setQualityPref(next: QualityPref): void {
  pref = next;
  writeQualityPref(next);
  prefListeners.forEach((l) => l());
}

export function subscribeQualityPref(l: () => void): () => void {
  prefListeners.add(l);
  return () => prefListeners.delete(l);
}

export function useQualityPref(): QualityPref {
  return useSyncExternalStore(subscribeQualityPref, getQualityPref, () => 'auto' as const);
}

/** Tests only: set the live value without touching storage. */
export function resetQualityPrefForTests(next: QualityPref | null): void {
  pref = next;
  prefListeners.forEach((l) => l());
}

/* ---------- The level the scene is at ---------- */

let inUse: Level | null = null;
const inUseListeners = new Set<() => void>();

/** Island C publishes the level every stage has landed at; null when no island C scene is mounted. */
export function publishLevelInUse(level: Level | null): void {
  if (level === inUse) return;
  inUse = level;
  inUseListeners.forEach((l) => l());
}

const subscribeInUse = (l: () => void) => {
  inUseListeners.add(l);
  return () => inUseListeners.delete(l);
};

export function useLevelInUse(): Level | null {
  return useSyncExternalStore(subscribeInUse, () => inUse, () => null);
}
