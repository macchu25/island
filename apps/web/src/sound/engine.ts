import { DUCK_IDS, LOOP_IDS, SOUND_IDS, SOUND_BUS, SOUND_PRIORITY, type SoundId } from './ids';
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

const failures = new Map<SoundId, number>();
const DEBUG = import.meta.env.VITE_SOUND_DEBUG === '1';
const FADE_S = 0.03;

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
        // Forget the failure once so the next play retries; a second failure stays cached.
        // Failure 1 is usually the preload; failure 2 is the play-time retry; after that it stays cached.
        const n = (failures.get(id) ?? 0) + 1;
        failures.set(id, n);
        if (n <= 2) buffers.delete(id);
        return null;
      }
    })();
    buffers.set(id, p);
  }
  return p;
}

interface Playing { stop(): void }

function startSource(id: SoundId, buf: AudioBuffer, loop: boolean) {
  if (!ctx) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = loop;
  const fade = ctx.createGain();
  src.connect(fade);
  fade.connect(gains[SOUND_BUS[id]]!);
  src.start(0);
  if (DEBUG) {
    played.push(id);
    if (played.length > 50) played.shift();
  }
  return { src, fade };
}

/** Ducks music while a jingle plays; returns the release function (safe to call twice). */
function duck(): () => void {
  const g = gains.music;
  if (!g || !ctx) return () => {};
  activeDucks++;
  g.gain.cancelScheduledValues(ctx.currentTime);
  g.gain.value = level('music') * DUCK_LEVEL;
  let done = false;
  return () => {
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

// Leading-edge grouping: the first request in a window plays at once; a later one
// plays only if strictly higher priority, and then stops the earlier one with a short fade.
let windowOpen = false;
let bestPriority = -1;
let current: (Playing & { cancelled: boolean }) | null = null;

function closeWindow() {
  windowTimer = undefined;
  windowOpen = false;
  bestPriority = -1;
  current = null;
}

async function launch(id: SoundId, token: Playing & { cancelled: boolean }) {
  const buf = await loadBuffer(id);
  if (!buf || token.cancelled || !ctx) return;
  const started = startSource(id, buf, false);
  if (!started) return;
  const { src, fade } = started;
  const release = DUCK_IDS.has(id) ? duck() : () => {};
  src.onended = release;
  token.stop = () => {
    const t = ctx!.currentTime;
    fade.gain.cancelScheduledValues(t);
    fade.gain.setValueAtTime(fade.gain.value, t);
    fade.gain.linearRampToValueAtTime(0, t + FADE_S);
    src.stop(t + FADE_S);
    release();
  };
}

export function play(id: SoundId): void {
  if (!unlocked) return;
  const now = Date.now();
  const last = lastAccepted.get(id);
  if (last !== undefined && now - last < DEDUPE_MS) return;
  lastAccepted.set(id, now);
  void loadBuffer(id);
  if (!windowOpen) {
    windowOpen = true;
    windowTimer = setTimeout(closeWindow, GROUP_WINDOW_MS);
  }
  const pri = SOUND_PRIORITY[id];
  if (pri <= bestPriority) return;
  bestPriority = pri;
  if (current) {
    current.cancelled = true;
    current.stop();
  }
  const token = { cancelled: false, stop() {} };
  current = token;
  void launch(id, token);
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
  for (const id of SOUND_IDS) if (SOUND_BUS[id] === 'sfx') void loadBuffer(id);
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
  if (DEBUG) {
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
  closeWindow();
  failures.clear();
  activeDucks = 0;
}
