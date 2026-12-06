import { create } from 'zustand';

/** localStorage key of the sound settings: the sound engine's storage shape, plus `master`. */
export const SOUND_KEY = 'chemimon.sound.v1';

/** Volumes 0 to 1. "Tổng" is `master`, "Nhạc" `music`, "Hiệu ứng" both `sfx` and `ambience`. */
export interface SoundLevels {
  muted: boolean;
  master: number;
  music: number;
  ambience: number;
  sfx: number;
}

export const SOUND_DEFAULTS: SoundLevels = { muted: false, master: 0.8, music: 0.5, ambience: 0.4, sfx: 0.8 };

const volume = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : fallback);

/** A stored value read field by field: a missing, malformed or out-of-range field takes its default. */
export function parseSound(raw: string | null | undefined): SoundLevels {
  let v: unknown = null;
  try {
    v = raw ? JSON.parse(raw) : null;
  } catch {
    v = null;
  }
  const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  return {
    muted: typeof o.muted === 'boolean' ? o.muted : SOUND_DEFAULTS.muted,
    master: volume(o.master, SOUND_DEFAULTS.master),
    music: volume(o.music, SOUND_DEFAULTS.music),
    ambience: volume(o.ambience, SOUND_DEFAULTS.ambience),
    sfx: volume(o.sfx, SOUND_DEFAULTS.sfx),
  };
}

const local = () => (typeof window === 'undefined' ? undefined : window.localStorage);

/** The stored settings; no storage, or storage that throws, reads as the defaults. */
export function readSound(storage: () => Storage | undefined = local): SoundLevels {
  try {
    return parseSound(storage()?.getItem(SOUND_KEY));
  } catch {
    return { ...SOUND_DEFAULTS };
  }
}

function writeSound(levels: SoundLevels, storage: () => Storage | undefined = local) {
  try {
    const { muted, master, music, ambience, sfx } = levels;
    storage()?.setItem(SOUND_KEY, JSON.stringify({ muted, master, music, ambience, sfx }));
  } catch {
    // No storage: the values hold for this page only.
  }
}

interface SoundStore extends SoundLevels {
  setMaster(v: number): void;
  setMusic(v: number): void;
  /** "Hiệu ứng": sound effects and the island's ambience together. */
  setEffects(v: number): void;
  /** Read the storage again (another tab, a test). */
  reload(): void;
}

const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * The sound settings the "Cài đặt" panel edits. Stored only: the game plays no sound yet; the sound engine (another
 * branch) reads the same key and shape.
 */
export const useSoundSettings = create<SoundStore>((set, get) => {
  const save = (patch: Partial<SoundLevels>) => {
    set(patch);
    writeSound(get());
  };
  return {
    ...readSound(),
    setMaster: (v) => save({ master: clamp(v) }),
    setMusic: (v) => save({ music: clamp(v) }),
    setEffects: (v) => save({ sfx: clamp(v), ambience: clamp(v) }),
    reload: () => set(readSound()),
  };
});
