import type { Tier } from './slots';
import { GATE_STEP_S, LOAD_TIMEOUT_MS } from './tier';

/**
 * Island C quality ladder. Five fixed bundles; the controller starts at START_LEVEL, climbs while frames are
 * fast and drops (and locks) when they are slow, so a weak machine degrades instead of freezing.
 */
export type Level = 0 | 1 | 2 | 3 | 4;
export const LEVEL_LIST: readonly Level[] = [0, 1, 2, 3, 4];
export const TOP_LEVEL: Level = 4;

export interface LevelBundle {
  /** Most device pixels per frame (megapixels). */
  budgetMp: number;
  /** devicePixelRatio cap. */
  dprCap: number;
  /** Sun shadow map size. The sun casts at every level (a static map, rendered once per load and per change). */
  shadowMap: 2048 | 1024 | 512;
  /** false: slots get the shared flat normal texture instead of their normal maps (same shader program). */
  normalMaps: boolean;
  /** Colour texture size: 1024 is the "high" texture set, 512 the "low" one. */
  colourSize: 1024 | 512;
  /** Share of every scatter kind's instances that is drawn. */
  scatterFraction: number;
  glowPools: boolean;
}

export const LEVELS: Record<Level, LevelBundle> = {
  4: { budgetMp: 8.0, dprCap: 1.75, shadowMap: 2048, normalMaps: true, colourSize: 1024, scatterFraction: 1, glowPools: true },
  3: { budgetMp: 4.0, dprCap: 1.5, shadowMap: 2048, normalMaps: true, colourSize: 1024, scatterFraction: 1, glowPools: true },
  2: { budgetMp: 2.5, dprCap: 1.25, shadowMap: 1024, normalMaps: false, colourSize: 1024, scatterFraction: 0.6, glowPools: true },
  1: { budgetMp: 2.1, dprCap: 1.0, shadowMap: 1024, normalMaps: false, colourSize: 512, scatterFraction: 0.4, glowPools: true },
  0: { budgetMp: 1.0, dprCap: 1.0, shadowMap: 512, normalMaps: false, colourSize: 512, scatterFraction: 0.15, glowPools: false },
};

/** Texture set of the material library: levels 4, 3, 2 use the "high" set (1024 colour maps), 1 and 0 the "low" set. */
export const tierOf = (level: Level): Tier => (LEVELS[level].colourSize === 1024 ? 'high' : 'low');

/** min(devicePixelRatio, cap, sqrt(budget / css pixels)). A zero-size canvas gets the cap. */
export function pixelRatio(level: Level, devicePixelRatio: number, cssWidth: number, cssHeight: number): number {
  const { budgetMp, dprCap } = LEVELS[level];
  const area = cssWidth * cssHeight;
  const budget = area > 0 ? Math.sqrt((budgetMp * 1e6) / area) : Infinity;
  return Math.min(devicePixelRatio > 0 ? devicePixelRatio : 1, dprCap, budget);
}

export const START_LEVEL: Level = 1;
/** Measuring window: seconds of rendered frames. */
export const WINDOW_S = 2;
/** Climb when a window's mean is at least this and its worst frame at most CLIMB_WORST_MS. */
export const CLIMB_FPS = 50;
export const CLIMB_WORST_MS = 50;
/** Drop (and lock) when a window's mean is below this. */
export const DROP_FPS = 30;
/** One frame longer than this drops a level at once (and locks), except the first frame after the tab was hidden. */
export const HARD_STALL_MS = 1000;
/**
 * After a change (and after its textures are applied, and after a restored context) the first this many frames
 * may stall without a drop: they upload textures, compile shaders and redraw the shadow map. Later frames over
 * HARD_STALL_MS drop at once, also while the change still waits for its textures or settles.
 */
export const HITCH_FRAMES = 2;
/** After a change: the level's textures are applied, then this many seconds of frames are not sampled. */
export const SETTLE_S = 1;
/** A level change waits at most this long for its textures (each texture already times out at LOAD_TIMEOUT_MS). */
export const ASSET_WAIT_MS = LOAD_TIMEOUT_MS + 5000;
/** A level that ran this long without a change is stored for the next session. */
export const STABLE_S = 6;
/** Level changes and texture swaps wait until no pointer is down on the canvas and this long after the release. */
export const POINTER_QUIET_MS = 300;

export const STORAGE_KEY = 'chemimon.islandc.level';
export const STORAGE_VERSION = 1;

const asLevel = (v: unknown): Level | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4 ? (v as Level) : null);

/** `quality=0..4` forces a level, `quality=auto` ignores and clears the stored level; `tier=high|low` alias 4 and 1. */
export function parseQuality(search: string): { forced: Level | null; auto: boolean } {
  const p = new URLSearchParams(search);
  const q = p.get('quality');
  if (q !== null && /^[0-4]$/.test(q)) return { forced: Number(q) as Level, auto: false };
  if (q === 'auto') return { forced: null, auto: true };
  const t = p.get('tier');
  if (t === 'high') return { forced: 4, auto: false };
  if (t === 'low') return { forced: 1, auto: false };
  return { forced: null, auto: false };
}

/** Where the settled level lives between sessions. Every failure reads as "no stored level". */
export interface LevelStore {
  read(): Level | null;
  write(level: Level): void;
  clear(): void;
}

/** localStorage under STORAGE_KEY as `{"v":1,"level":N}`; private mode or disabled storage throws, which is caught. */
export function localLevelStore(storage: () => Storage | undefined = () => (typeof window === 'undefined' ? undefined : window.localStorage)): LevelStore {
  return {
    read() {
      try {
        const raw = storage()?.getItem(STORAGE_KEY);
        if (!raw) return null;
        const v = JSON.parse(raw) as { v?: unknown; level?: unknown };
        return v && v.v === STORAGE_VERSION ? asLevel(v.level) : null;
      } catch {
        return null;
      }
    },
    write(level) {
      try {
        storage()?.setItem(STORAGE_KEY, JSON.stringify({ v: STORAGE_VERSION, level }));
      } catch {
        // No storage: the next session starts from START_LEVEL again.
      }
    },
    clear() {
      try {
        storage()?.removeItem(STORAGE_KEY);
      } catch {
        // Nothing stored that could be read either.
      }
    },
  };
}

export type QualitySource = 'forced' | 'stored' | null;
export type Phase = 'waiting' | 'measuring' | 'changing' | 'settling' | 'lost' | 'fixed';

export interface QualitySnapshot {
  level: Level;
  /** Highest level this session may reach (4 = no limit). */
  ceiling: Level;
  source: QualitySource;
  phase: Phase;
  contextLost: number;
  contextRestored: number;
}

export interface LevelChange {
  /** When, on the controller's clock (performance.now() ms in the page). */
  at: number;
  from: Level;
  to: Level;
  reason: 'climb' | 'slow' | 'stall' | 'context';
}

const minLevel = (a: number, b: number) => Math.max(0, Math.min(a, b)) as Level;

/**
 * The automatic controller as a plain state machine (no React, no three), driven by the hook:
 * - `ready()` once the scene is loaded and warmed up; frames before it are not sampled.
 * - `frame(ms, quiet)` every rendered frame; `quiet` is false while a pointer is down on the canvas or within
 *   POINTER_QUIET_MS of its release. A decided change waits for a quiet frame (or `poll`).
 * - `assetsReady(level)` when the textures of `level` are applied; `tabVisible()` when the tab is shown again.
 * - `pause()` / `resume()` around a full-screen room over the island (no frames are drawn meanwhile): while paused
 *   nothing is sampled and no change is applied; on resume the window restarts, the first frame is skipped (as
 *   after a hidden tab) and a measuring controller settles first, so the resume hitch is never judged.
 * - `contextLost()` / `contextRestored()` from the canvas events.
 * Returns true from `frame` / `poll` when the level changed.
 */
export class QualityController {
  private s: QualitySnapshot;
  private window = { frames: 0, ms: 0, worst: 0 };
  private settleS = 0;
  private waitMs = 0;
  private stableMs = 0;
  private storedLevel: Level | null;
  private assetsLevel: Level | null = null;
  private skipNext = false;
  private paused = false;
  private hitchFrames = 0;
  private pending: { to: Level; reason: LevelChange['reason'] } | null = null;
  readonly changes: LevelChange[] = [];

  constructor(
    search: string,
    private store: LevelStore,
    private now: () => number = () => (typeof performance === 'undefined' ? Date.now() : performance.now()),
  ) {
    const q = parseQuality(search);
    if (q.forced !== null) {
      this.storedLevel = null;
      this.s = { level: q.forced, ceiling: q.forced, source: 'forced', phase: 'fixed', contextLost: 0, contextRestored: 0 };
      return;
    }
    if (q.auto) store.clear();
    const stored = q.auto ? null : store.read();
    this.storedLevel = stored;
    this.s =
      stored === null
        ? { level: START_LEVEL, ceiling: TOP_LEVEL, source: null, phase: 'waiting', contextLost: 0, contextRestored: 0 }
        : // A new session may try one level above the stored one; it never climbs further in this session.
          { level: stored, ceiling: minLevel(stored + 1, TOP_LEVEL), source: 'stored', phase: 'waiting', contextLost: 0, contextRestored: 0 };
  }

  snapshot(): QualitySnapshot {
    return { ...this.s };
  }

  get level(): Level {
    return this.s.level;
  }

  ready(): void {
    if (this.s.phase === 'waiting') this.toMeasuring();
  }

  tabVisible(): void {
    this.skipNext = true;
  }

  /** The island stopped drawing under a room. A change decided before waits until `resume`. */
  pause(): void {
    this.paused = true;
  }

  /**
   * The island draws again. Like a tab shown again (the next frame is skipped), and the frames after the pause are
   * not judged: the window restarts, a measuring controller settles first (SETTLE_S of frames is not sampled), and in
   * every phase the next HITCH_FRAMES may stall without a drop. A change that waited (or waits for textures) carries
   * on as it was.
   */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.skipNext = true;
    this.hitchFrames = 0;
    this.resetWindow();
    if (this.s.phase === 'measuring') this.toSettling();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  assetsReady(level: Level): void {
    this.assetsLevel = level;
    if (this.s.phase === 'changing' && level === this.s.level) this.toSettling();
  }

  contextLost(quiet: boolean): boolean {
    this.s.contextLost += 1;
    if (this.s.phase === 'fixed') return false;
    this.s.phase = 'lost';
    // A second loss in one session goes straight to the floor.
    const to = this.s.contextLost >= 2 ? 0 : minLevel(this.s.level - 1, this.s.level);
    this.lock(to);
    this.request(to, 'context', true);
    return this.flush(quiet);
  }

  contextRestored(quiet: boolean): boolean {
    this.s.contextRestored += 1;
    if (this.s.phase !== 'lost') return false;
    this.hitchFrames = 0;
    if (this.assetsLevel === this.s.level) this.toSettling();
    else this.toChanging();
    return this.flush(quiet);
  }

  /** Applies a waiting change once the pointer is quiet, without a frame (the frame loop may be stalled). */
  poll(quiet: boolean): boolean {
    return this.flush(quiet);
  }

  frame(ms: number, quiet: boolean): boolean {
    const phase = this.s.phase;
    if (phase === 'fixed' || this.paused) return false;
    if (this.skipNext) {
      this.skipNext = false;
      return this.flush(quiet);
    }
    if (phase === 'waiting' || phase === 'lost') return this.flush(quiet);
    if ((phase === 'changing' || phase === 'settling') && ++this.hitchFrames > HITCH_FRAMES && ms > HARD_STALL_MS) {
      this.lock(this.s.level - 1);
      this.request(minLevel(this.s.level - 1, this.s.level), 'stall', true);
      return this.flush(quiet);
    }
    if (phase === 'changing') {
      this.waitMs += ms;
      if (this.waitMs >= ASSET_WAIT_MS) this.toSettling();
      return this.flush(quiet);
    }
    if (phase === 'settling') {
      // One frame adds at most GATE_STEP_S, so the hitch of the change itself cannot finish the settle.
      this.settleS += Math.min(ms / 1000, GATE_STEP_S);
      if (this.settleS >= SETTLE_S) this.toMeasuring();
      return this.flush(quiet);
    }
    // measuring
    if (ms > HARD_STALL_MS) {
      this.lock(this.s.level - 1);
      this.request(minLevel(this.s.level - 1, this.s.level), 'stall', true);
      this.resetWindow();
      return this.flush(quiet);
    }
    const w = this.window;
    w.frames += 1;
    w.ms += ms;
    w.worst = Math.max(w.worst, ms);
    this.stableMs += ms;
    if (w.ms >= WINDOW_S * 1000) {
      const fps = (w.frames * 1000) / w.ms;
      if (fps < DROP_FPS) {
        this.lock(this.s.level - 1);
        this.request(minLevel(this.s.level - 1, this.s.level), 'slow', true);
      } else if (fps >= CLIMB_FPS && w.worst <= CLIMB_WORST_MS && this.s.level < this.s.ceiling) {
        this.request((this.s.level + 1) as Level, 'climb', false);
      }
      this.resetWindow();
    }
    if (this.stableMs >= STABLE_S * 1000 && this.pending === null && this.storedLevel !== this.s.level) {
      this.storedLevel = this.s.level;
      this.store.write(this.s.level);
    }
    return this.flush(quiet);
  }

  /** The session never climbs above the level below the one that failed. */
  private lock(ceiling: number) {
    this.s.ceiling = minLevel(this.s.ceiling, ceiling);
  }

  private request(to: Level, reason: LevelChange['reason'], drop: boolean) {
    // A waiting drop is never replaced by a climb; a waiting climb is replaced by a drop.
    if (this.pending && !drop) return;
    if (this.pending && drop && this.pending.to <= to && this.pending.reason !== 'climb') return;
    this.pending = to === this.s.level ? null : { to, reason };
  }

  private flush(quiet: boolean): boolean {
    // Behind a room nothing changes: the change is applied after the resume (by a frame or the poll).
    if (!this.pending || !quiet || this.paused) return false;
    const { to, reason } = this.pending;
    this.pending = null;
    if (to === this.s.level) return false;
    this.changes.push({ at: Math.round(this.now()), from: this.s.level, to, reason });
    this.s.level = to;
    this.stableMs = 0;
    this.resetWindow();
    // While the context is lost the level changes, but nothing is sampled until it is restored.
    if (this.s.phase !== 'lost') this.toChanging();
    return true;
  }

  private toChanging() {
    this.s.phase = 'changing';
    this.waitMs = 0;
    this.hitchFrames = 0;
    if (this.assetsLevel === this.s.level) this.toSettling();
  }

  private toSettling() {
    this.s.phase = 'settling';
    this.settleS = 0;
    this.hitchFrames = 0;
  }

  private toMeasuring() {
    this.s.phase = 'measuring';
    this.resetWindow();
  }

  private resetWindow() {
    this.window = { frames: 0, ms: 0, worst: 0 };
  }
}
