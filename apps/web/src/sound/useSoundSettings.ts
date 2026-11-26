import { create } from 'zustand';
import type { Bus } from './ids';

export const SOUND_STORAGE_KEY = 'chemimon.sound.v1';
type Data = { muted: boolean; music: number; ambience: number; sfx: number };
const DEFAULTS: Data = { muted: false, music: 0.5, ambience: 0.4, sfx: 0.8 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function load(): Data {
  try {
    const raw = JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY) ?? 'null') as Partial<Data> | null;
    if (!raw || typeof raw !== 'object') return { ...DEFAULTS };
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v) : d);
    return {
      muted: typeof raw.muted === 'boolean' ? raw.muted : DEFAULTS.muted,
      music: num(raw.music, DEFAULTS.music),
      ambience: num(raw.ambience, DEFAULTS.ambience),
      sfx: num(raw.sfx, DEFAULTS.sfx),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(d: Data) {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(d));
  } catch {
    /* storage blocked: keep in memory */
  }
}

interface SoundSettings extends Data {
  setMuted(m: boolean): void;
  setVolume(bus: Bus, v: number): void;
}

export const useSoundSettings = create<SoundSettings>((set, get) => ({
  ...load(),
  setMuted(muted) {
    set({ muted });
    const { music, ambience, sfx } = get();
    save({ muted, music, ambience, sfx });
  },
  setVolume(bus, v) {
    set({ [bus]: clamp(v) } as Partial<Data>);
    const { muted, music, ambience, sfx } = get();
    save({ muted, music, ambience, sfx });
  },
}));
