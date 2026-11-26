import { DUCK_IDS, LOOP_IDS, SOUND_BUS, SOUND_PRIORITY, type SoundId } from './ids';
import { useSoundSettings } from './useSoundSettings';

export const GROUP_WINDOW_MS = 150;
export const DEDUPE_MS = 80;
export const DUCK_LEVEL = 0.3;
export const DUCK_RESTORE_S = 0.4;

type BusName = 'master' | 'music' | 'ambience' | 'sfx';
interface InitOpts { baseUrl?: string; ctxFactory?: () => AudioContext }

let baseUrl = '/assets/sound/';
let ctxFactory: () => AudioContext = () => new AudioContext();
let installed = false;
let unlocked = false;
let loopsWanted = false;
let loopsStarted = false;
let ctx: AudioContext | null = null;
let gains: Partial<Record<BusName, GainNode>> = {};
const buffers = new Map<SoundId, Promise<AudioBuffer | null>>();
const warned = new Set<SoundId>();
const lastAccepted = new Map<SoundId, number>();
const played: SoundId[] = [];
let pending: SoundId[] = [];
let windowTimer: ReturnType<typeof setTimeout> | undefined;
let activeDucks = 0;
let unsubscribe: (() => void) | undefined;

function level(bus: 'music' | 'ambience' | 'sfx'): number {
  return useSoundSettings.getState()[bus];
}

function applyAll() {
  const s = useSoundSettings.getState();
  if (gains.master) gains.master.gain.value = s.muted ? 0 : 1;
  if (gains.music) gains.music.gain.value = activeDucks > 0 ? s.music * DUCK_LEVEL : s.music;
  if (gains.ambience) gains.ambience.gain.value = s.ambience;
  if (gains.sfx) gains.sfx.gain.value = s.sfx;
}

export function setBusVolume(bus: BusName, v: number) {
  const x = Math.min(1, Math.max(0, v));
  if (bus === 'master') {
    if (gains.master) gains.master.gain.value = x;
    return;
  }
  useSoundSettings.getState().setVolume(bus, x);
  applyAll();
}

export function setMuted(m: boolean) {
  useSoundSettings.getState().setMuted(m);
  applyAll();
}

function loadBuffer(id: SoundId): Promise<AudioBuffer | null> {
  let p = buffers.get(id);
  if (!p) {
    p = (async () => {
      try {
        const res = await fetch(`${baseUrl}${id}.mp3`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await ctx!.decodeAudioData(await res.arrayBuffer());
      } catch (e) {
        if (!warned.has(id)) {
          warned.add(id);
          console.debug(`[sound] ${id} unavailable`, e);
        }
        return null;
      }
    })();
    buffers.set(id, p);
  }
  return p;
}

function startSource(id: SoundId, buf: AudioBuffer, loop: boolean) {
  if (!ctx) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = loop;
  src.connect(gains[SOUND_BUS[id]]!);
  src.start(0);
  played.push(id);
  return src;
}

function duck(src: AudioBufferSourceNode) {
  const g = gains.music;
  if (!g || !ctx) return;
  activeDucks++;
  g.gain.cancelScheduledValues(ctx.currentTime);
  g.gain.value = level('music') * DUCK_LEVEL;
  let done = false;
  src.onended = () => {
    if (done) return;
    done = true;
    activeDucks = Math.max(0, activeDucks - 1);
    if (activeDucks === 0 && ctx) {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.linearRampToValueAtTime(level('music'), ctx.currentTime + DUCK_RESTORE_S);
    }
  };
}

async function flush() {
  windowTimer = undefined;
  const batch = pending;
  pending = [];
  if (!batch.length || !ctx) return;
  let best = batch[0]!;
  for (const id of batch) if (SOUND_PRIORITY[id] > SOUND_PRIORITY[best]) best = id;
  const buf = await loadBuffer(best);
  if (!buf) return;
  const src = startSource(best, buf, false);
  if (src && DUCK_IDS.has(best)) duck(src);
}

export function play(id: SoundId): void {
  if (!unlocked) return;
  const now = Date.now();
  const last = lastAccepted.get(id);
  if (last !== undefined && now - last < DEDUPE_MS) return;
  lastAccepted.set(id, now);
  pending.push(id);
  windowTimer ??= setTimeout(() => void flush(), GROUP_WINDOW_MS);
}

async function startLoop(id: SoundId) {
  const buf = await loadBuffer(id);
  if (buf) startSource(id, buf, true);
}

export function startLoops(): void {
  loopsWanted = true;
  if (!unlocked || loopsStarted) return;
  loopsStarted = true;
  for (const id of LOOP_IDS) void startLoop(id);
}

function unlock() {
  if (unlocked) return;
  try {
    ctx = ctxFactory();
  } catch {
    return;
  }
  const c = ctx;
  gains.master = c.createGain();
  gains.master.connect(c.destination);
  for (const b of ['music', 'ambience', 'sfx'] as const) {
    gains[b] = c.createGain();
    gains[b]!.connect(gains.master);
  }
  unlocked = true;
  applyAll();
  void c.resume?.();
  unsubscribe = useSoundSettings.subscribe(applyAll);
  window.removeEventListener('pointerdown', unlock, true);
  window.removeEventListener('keydown', unlock, true);
  if (loopsWanted) startLoops();
}

function onVisibility() {
  if (!ctx) return;
  if (document.visibilityState === 'hidden') void ctx.suspend();
  else void ctx.resume();
}

export function initSound(opts: InitOpts = {}): void {
  if (opts.baseUrl) baseUrl = opts.baseUrl.endsWith('/') ? opts.baseUrl : `${opts.baseUrl}/`;
  if (opts.ctxFactory) ctxFactory = opts.ctxFactory;
  if (installed) return;
  installed = true;
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', onVisibility);
  if (import.meta.env.VITE_SOUND_DEBUG === '1') {
    Object.defineProperty(window, '__chemimonSound', {
      configurable: true,
      get: () => ({ unlocked, loopsStarted, played: [...played] }),
    });
  }
}

/** Test-only: drop all module state and listeners. */
export function __resetSoundForTests(): void {
  window.removeEventListener('pointerdown', unlock, true);
  window.removeEventListener('keydown', unlock, true);
  document.removeEventListener('visibilitychange', onVisibility);
  unsubscribe?.();
  unsubscribe = undefined;
  clearTimeout(windowTimer);
  windowTimer = undefined;
  baseUrl = '/assets/sound/';
  ctxFactory = () => new AudioContext();
  installed = unlocked = loopsWanted = loopsStarted = false;
  ctx = null;
  gains = {};
  buffers.clear();
  warned.clear();
  lastAccepted.clear();
  played.length = 0;
  pending = [];
  activeDucks = 0;
}
