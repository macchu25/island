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
/**
 * One frame longer than this drops a level at once, except the first frame after the tab was hidden. The first such
 * frame does not lock the ceiling; a second one, or a slow window, within RATCHET_S does (see RATCHET_S).
 */
export const HARD_STALL_MS = 1000;
/** A frame over HARD_STALL_MS locks the ceiling only when another one (or a slow window) came less than this long before. */
export const RATCHET_S = 30;
/** A session that started at a stored level climbs above it (once: the ceiling is stored + 1) only after this long of good windows in a row. */
export const CLIMB_ABOVE_STORED_S = 20;
/** A waiting drop is applied even while a pointer is down once it has waited this long (a drop from a frame over HARD_STALL_MS at once). */
export const DROP_FORCE_MS = 2000;
/** No frame for this long (tab visible, not behind a room, context kept, after ready): drop WATCHDOG_DROP levels. */
export const WATCHDOG_MS = 3000;
export const WATCHDOG_DROP = 2;
/** The watchdog's timer (ms); it runs whether or not the readout is shown. */
export const WATCHDOG_TICK_MS = 500;
/** During a change (changing, settling), frames are judged by the window rule once the phase has lasted this long. */
export const JUDGE_AFTER_S = 1;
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
/** Climbs wait until no pointer is down on the canvas and this long after the release (drops: see DROP_FORCE_MS). */
export const POINTER_QUIET_MS = 300;

export const STORAGE_KEY = 'chemimon.islandc.level';
export const STORAGE_VERSION = 2;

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

/** The URL sets the level or the mode (`quality=0..4`, `quality=auto`, `tier=high|low`): the player's preference waits. */
export function urlOverridesQuality(search: string): boolean {
  const q = parseQuality(search);
  return q.forced !== null || q.auto;
}

/** `qsweep=1` (development builds only): the level steps through SWEEP_LEVELS, one step every SWEEP_STEP_MS. */
export const SWEEP_LEVELS: readonly Level[] = [0, 1, 2, 3, 4, 3, 2, 1, 0];
export const SWEEP_STEP_MS = 3000;
export function sweepEnabled(search: string, dev: boolean): boolean {
  return dev && new URLSearchParams(search).get('qsweep') === '1';
}

/** Where the settled level lives between sessions. Every failure reads as "no stored level". */
export interface LevelStore {
  read(): Level | null;
  write(level: Level): void;
  clear(): void;
}

/** localStorage under `key` (default STORAGE_KEY) as `{"v":2,"level":N}`; private mode or disabled storage throws, which is caught. */
export function localLevelStore(
  storage: () => Storage | undefined = () => (typeof window === 'undefined' ? undefined : window.localStorage),
  key: string = STORAGE_KEY,
): LevelStore {
  return {
    read() {
      try {
        const raw = storage()?.getItem(key);
        if (!raw) return null;
        const v = JSON.parse(raw) as { v?: unknown; level?: unknown };
        return v && v.v === STORAGE_VERSION ? asLevel(v.level) : null;
      } catch {
        return null;
      }
    },
    write(level) {
      try {
        storage()?.setItem(key, JSON.stringify({ v: STORAGE_VERSION, level }));
      } catch {
        // No storage: the next session starts from START_LEVEL again.
      }
    },
    clear() {
      try {
        storage()?.removeItem(key);
      } catch {
        // Nothing stored that could be read either.
      }
    },
  };
}

/**
 * Where the level comes from: `forced` by the URL (`quality=`, `tier=`), `pref` the player's choice in "Cài đặt",
 * `stored` the automatic level settled in an earlier session, null the automatic controller from START_LEVEL.
 */
export type QualitySource = 'forced' | 'pref' | 'stored' | null;
/** The player's choice in "Cài đặt": the automatic controller, or one fixed level. */
export type QualityPref = 'auto' | Level;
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
  reason: 'climb' | 'slow' | 'stall' | 'context' | 'watchdog' | 'sweep' | 'pref';
}

const minLevel = (a: number, b: number) => Math.max(0, Math.min(a, b)) as Level;

interface Pending {
  to: Level;
  reason: LevelChange['reason'];
  drop: boolean;
  /** Controller clock when the first drop of this request was decided (DROP_FORCE_MS counts from it). */
  at: number;
  /** A frame over HARD_STALL_MS or the watchdog: applied at once, pointer or not. */
  hard: boolean;
  /** The watchdog's drop: applied by the next frame that arrives, not by the poll. */
  frameOnly: boolean;
}

/**
 * The automatic controller as a plain state machine (no React, no three), driven by the hook:
 * - `ready()` once the scene is loaded and warmed up; frames before it are not sampled.
 * - `frame(ms, quiet)` every rendered frame; `quiet` is false while a pointer is down on the canvas or within
 *   POINTER_QUIET_MS of its release. A climb waits for a quiet frame (or `poll`). A drop waits too, except a drop
 *   from a frame over HARD_STALL_MS or from the watchdog (at once) and any drop that has waited DROP_FORCE_MS.
 * - `assetsReady(level)` when a change to `level` has fully landed (stages.ts); `tabVisible()` when the tab is shown again.
 * - `pause()` / `resume()` around a full-screen room over the island (no frames are drawn meanwhile): while paused
 *   nothing is sampled and no change is applied; on resume the window restarts, the first frame is skipped (as
 *   after a hidden tab) and a measuring controller settles first, so the resume hitch is never judged.
 * - `contextLost()` / `contextRestored()` from the canvas events.
 * - `watchdog(visible)` from a timer: no frame for WATCHDOG_MS drops WATCHDOG_DROP levels on the next frame.
 * Returns true from `frame` / `poll` when the level changed.
 * Ratchet: the ceiling is locked below a failed level by a slow window, a lost context, or a second stall (frame over
 * HARD_STALL_MS, or the watchdog) within RATCHET_S of the previous one; a single stall drops without a lock.
 * Player preference (`pref`, and `setPreference` at run time): a level fixes the controller there (phase 'fixed',
 * source 'pref'; nothing is measured, nothing climbs, nothing is stored under STORAGE_KEY); 'auto' runs the controller
 * above. Two safety drops stay on under a preference: a lost context (one level, a second loss to 0) and the watchdog
 * (WATCHDOG_DROP levels). They lower the level in use and lock the session's ceiling as in automatic mode; the
 * preference itself is not rewritten, and choosing a level again (the same one too) applies it again. A URL
 * override (`quality=`, `tier=`) wins over the preference, which then changes nothing. A change asked for behind a room
 * waits for `resume`; otherwise it is applied at once, pointer or not (the player chose it), and lands through the
 * usual stages. Back to 'auto', the controller resumes from the level the scene is at: it settles first (or waits for
 * `ready`), and its ceiling is the higher of the one it had learnt and that level.
 */
export class QualityController {
  private s: QualitySnapshot;
  private window = { frames: 0, ms: 0, worst: 0 };
  private settleS = 0;
  private waitMs = 0;
  private phaseMs = 0;
  private stableMs = 0;
  private goodMs = 0;
  private storedLevel: Level | null;
  /** The level a stored session started at: climbing above it waits for CLIMB_ABOVE_STORED_S of good windows. */
  private storedStart: Level | null = null;
  private assetsLevel: Level | null = null;
  private skipNext = false;
  private paused = false;
  private hitchFrames = 0;
  private readySeen = false;
  private lastStallAt: number | null = null;
  private lastFrameAt: number | null = null;
  private watchdogFired = false;
  private pending: Pending | null = null;
  /** The URL sets the level or the mode (`quality=`, `tier=`): the player's preference changes nothing. */
  private urlOverride: boolean;
  /** The automatic controller's ceiling, kept while a preference fixes the level. */
  private autoCeiling: Level = TOP_LEVEL;
  /** A preference asked for behind a room, applied on `resume`. */
  private waitingPref: QualityPref | null = null;
  readonly changes: LevelChange[] = [];

  constructor(
    search: string,
    private store: LevelStore,
    private now: () => number = () => (typeof performance === 'undefined' ? Date.now() : performance.now()),
    pref: QualityPref = 'auto',
  ) {
    const q = parseQuality(search);
    this.urlOverride = urlOverridesQuality(search);
    if (q.forced !== null) {
      this.storedLevel = null;
      this.s = { level: q.forced, ceiling: q.forced, source: 'forced', phase: 'fixed', contextLost: 0, contextRestored: 0 };
      return;
    }
    if (q.auto) store.clear();
    const stored = q.auto ? null : store.read();
    this.storedLevel = stored;
    this.storedStart = stored;
    this.s =
      stored === null
        ? { level: START_LEVEL, ceiling: TOP_LEVEL, source: null, phase: 'waiting', contextLost: 0, contextRestored: 0 }
        : // A new session may try one level above the stored one; it never climbs further in this session.
          { level: stored, ceiling: minLevel(stored + 1, TOP_LEVEL), source: 'stored', phase: 'waiting', contextLost: 0, contextRestored: 0 };
    if (!this.urlOverride && pref !== 'auto') this.fix(pref);
  }

  /**
   * The player's preference changed (the "Cài đặt" panel). Behind a room it waits for `resume`. Returns true when the
   * level, the phase or the source changed (the caller publishes the snapshot).
   */
  setPreference(pref: QualityPref): boolean {
    if (this.urlOverride) return false;
    if (this.paused) {
      this.waitingPref = pref;
      return false;
    }
    return this.applyPref(pref);
  }

  private applyPref(pref: QualityPref): boolean {
    if (pref !== 'auto') {
      if (this.s.source === 'pref' && this.s.level === pref) return false;
      this.fix(pref);
      return true;
    }
    if (this.s.source !== 'pref') return false;
    this.s.source = null;
    this.s.ceiling = Math.max(this.autoCeiling, this.s.level) as Level;
    this.storedStart = null;
    this.pending = null;
    this.stableMs = 0;
    this.goodMs = 0;
    this.resetWindow();
    this.skipNext = true;
    this.lastFrameAt = this.now();
    if (this.contextIsLost) this.s.phase = 'lost';
    else if (!this.readySeen) this.s.phase = 'waiting';
    else if (this.assetsLevel === this.s.level) this.toSettling();
    else this.toChanging();
    return true;
  }

  /** Fixes the level at the player's choice: nothing waiting, nothing measured, nothing stored. */
  private fix(level: Level) {
    if (this.s.source !== 'pref') this.autoCeiling = this.s.ceiling;
    if (level !== this.s.level) this.changes.push({ at: Math.round(this.now()), from: this.s.level, to: level, reason: 'pref' });
    this.pending = null;
    this.s.level = level;
    this.s.ceiling = level;
    this.s.source = 'pref';
    this.s.phase = 'fixed';
  }

  snapshot(): QualitySnapshot {
    return { ...this.s };
  }

  /** A forced level only (the development sweep): sets the level. Returns true when it changed. */
  force(level: Level): boolean {
    if (this.s.source !== 'forced' || level === this.s.level) return false;
    this.changes.push({ at: Math.round(this.now()), from: this.s.level, to: level, reason: 'sweep' });
    this.s.level = level;
    this.s.ceiling = level;
    return true;
  }

  get level(): Level {
    return this.s.level;
  }

  ready(): void {
    if (this.s.phase === 'fixed') {
      // Under a preference the watchdog's gap counts from the moment the scene is ready.
      if (!this.readySeen && this.s.source === 'pref') this.lastFrameAt = this.now();
      this.readySeen = true;
      return;
    }
    if (this.s.phase !== 'waiting') return;
    this.readySeen = true;
    this.lastFrameAt = this.now();
    this.toMeasuring();
  }

  tabVisible(): void {
    this.skipNext = true;
    this.lastFrameAt = this.now();
  }

  /** The island stopped drawing under a room. A change decided before waits until `resume`. */
  pause(): void {
    this.paused = true;
  }

  /**
   * The island draws again. Like a tab shown again (the next frame is skipped), and the frames after the pause are
   * not judged: the window restarts, a measuring controller settles first (SETTLE_S of frames is not sampled), and in
   * every phase the next HITCH_FRAMES may stall without a drop. A change that waited (or waits for textures) carries
   * on as it was. A preference asked for meanwhile is applied now: returns true when it changed something.
   */
  resume(): boolean {
    if (!this.paused) return false;
    this.paused = false;
    this.skipNext = true;
    this.hitchFrames = 0;
    this.lastFrameAt = this.now();
    this.resetWindow();
    if (this.s.phase === 'measuring') this.toSettling();
    const pref = this.waitingPref;
    this.waitingPref = null;
    return pref !== null && this.applyPref(pref);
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
    if (this.s.source === 'forced') return false;
    // Under a preference the phase stays 'fixed' (nothing is measured either way).
    if (this.s.source !== 'pref') this.s.phase = 'lost';
    // A second loss in one session goes straight to the floor.
    const to = this.s.contextLost >= 2 ? 0 : minLevel(this.s.level - 1, this.s.level);
    this.lock(to);
    this.request(to, 'context', true);
    return this.flush(quiet);
  }

  contextRestored(quiet: boolean): boolean {
    this.s.contextRestored += 1;
    if (this.s.source === 'pref') {
      this.lastFrameAt = this.now();
      return this.flush(quiet);
    }
    if (this.s.phase !== 'lost') return false;
    this.hitchFrames = 0;
    this.lastFrameAt = this.now();
    // Lost before the scene was ready: the ready gate still decides when measuring starts.
    if (!this.readySeen) this.s.phase = 'waiting';
    else if (this.assetsLevel === this.s.level) this.toSettling();
    else this.toChanging();
    return this.flush(quiet);
  }

  /** Applies a waiting change once the pointer is quiet, without a frame (the frame loop may be stalled). */
  poll(quiet: boolean): boolean {
    return this.flush(quiet, false);
  }

  /**
   * No frame for WATCHDOG_MS while the tab is visible, the island is not behind a room, the context is kept and the
   * scene was ready (never for a forced level): asks for a drop of WATCHDOG_DROP levels, applied by the next frame
   * that arrives (pointer or not). Once per gap. Returns true when it asked.
   */
  watchdog(visible: boolean): boolean {
    const phase = this.s.phase;
    if (!visible || this.paused) return false;
    if (this.s.source === 'pref') {
      if (!this.readySeen || this.contextIsLost) return false;
    } else if (phase === 'fixed' || phase === 'waiting' || phase === 'lost') return false;
    if (this.watchdogFired || this.lastFrameAt === null || this.now() - this.lastFrameAt < WATCHDOG_MS) return false;
    this.watchdogFired = true;
    this.stall(WATCHDOG_DROP, 'watchdog');
    if (this.pending) this.pending.frameOnly = true;
    return true;
  }

  frame(ms: number, quiet: boolean): boolean {
    const phase = this.s.phase;
    if (this.paused) return false;
    if (phase === 'fixed') {
      if (this.s.source !== 'pref') return false;
      // A preference: frames are only stamped for the watchdog and carry a waiting safety drop; nothing is judged.
      this.lastFrameAt = this.now();
      this.watchdogFired = false;
      this.skipNext = false;
      return this.flush(quiet);
    }
    this.lastFrameAt = this.now();
    if (this.watchdogFired) {
      // The frame that ends the gap the watchdog already judged: not a second stall.
      this.watchdogFired = false;
      return this.flush(quiet);
    }
    if (this.skipNext) {
      this.skipNext = false;
      return this.flush(quiet);
    }
    if (phase === 'waiting' || phase === 'lost') return this.flush(quiet);
    if ((phase === 'changing' || phase === 'settling') && ++this.hitchFrames > HITCH_FRAMES && ms > HARD_STALL_MS) {
      this.stall(1, 'stall');
      return this.flush(quiet);
    }
    if (phase === 'changing' || phase === 'settling') {
      // Slow frames (below HARD_STALL_MS) are judged by the window rule once the phase has lasted JUDGE_AFTER_S.
      // (Frames over it are hitch frames or stalls: the rule above.)
      this.phaseMs += ms;
      if (this.phaseMs > JUDGE_AFTER_S * 1000 && ms <= HARD_STALL_MS) this.sample(ms, false);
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
      this.stall(1, 'stall');
      this.resetWindow();
      return this.flush(quiet);
    }
    this.sample(ms, true);
    this.stableMs += ms;
    if (this.stableMs >= STABLE_S * 1000 && this.pending === null && this.storedLevel !== this.s.level) {
      this.storedLevel = this.s.level;
      this.store.write(this.s.level);
    }
    return this.flush(quiet);
  }

  /** Adds a frame to the window; a full window drops when slow and (only while measuring) climbs when good. */
  private sample(ms: number, mayClimb: boolean) {
    const w = this.window;
    w.frames += 1;
    w.ms += ms;
    w.worst = Math.max(w.worst, ms);
    if (w.ms < WINDOW_S * 1000) return;
    const fps = (w.frames * 1000) / w.ms;
    const good = fps >= CLIMB_FPS && w.worst <= CLIMB_WORST_MS;
    this.goodMs = good ? this.goodMs + w.ms : 0;
    if (fps < DROP_FPS) {
      this.lock(this.s.level - 1);
      this.request(minLevel(this.s.level - 1, this.s.level), 'slow', true);
    } else if (mayClimb && good && this.s.level < this.s.ceiling) {
      const above = this.storedStart !== null && this.s.level + 1 > this.storedStart;
      if (!above || this.goodMs >= CLIMB_ABOVE_STORED_S * 1000) this.request((this.s.level + 1) as Level, 'climb', false);
    }
    this.resetWindow();
  }

  /** A frame over HARD_STALL_MS (or the watchdog): drop at once; lock only when the previous one is within RATCHET_S. */
  private stall(levels: number, reason: 'stall' | 'watchdog') {
    const t = this.now();
    if (this.lastStallAt !== null && t - this.lastStallAt <= RATCHET_S * 1000) this.lock(this.s.level - 1);
    this.lastStallAt = t;
    this.request(minLevel(this.s.level - levels, this.s.level), reason, true, true);
  }

  /** The session never climbs above the level below the one that failed (under a preference: after it, too). */
  private lock(ceiling: number) {
    this.s.ceiling = minLevel(this.s.ceiling, ceiling);
    if (this.s.source === 'pref') this.autoCeiling = minLevel(this.autoCeiling, ceiling);
  }

  private get contextIsLost(): boolean {
    return this.s.contextLost > this.s.contextRestored;
  }

  private request(to: Level, reason: LevelChange['reason'], drop: boolean, hard = false) {
    const p = this.pending;
    // A waiting drop is never replaced by a climb.
    if (p && !drop) return;
    if (p && p.drop) {
      // Keep the deeper drop and the oldest start; a hard drop makes the waiting one hard.
      if (to < p.to) {
        p.to = to;
        p.reason = reason;
      }
      p.hard ||= hard;
      return;
    }
    // Nothing waiting, or a waiting climb that the drop replaces.
    this.pending = to === this.s.level ? null : { to, reason, drop, at: this.now(), hard, frameOnly: false };
  }

  private flush(quiet: boolean, byFrame = true): boolean {
    const p = this.pending;
    // Behind a room nothing changes: the change is applied after the resume (by a frame or the poll).
    if (!p || this.paused) return false;
    if (p.frameOnly && !byFrame) return false;
    const forced = p.drop && (p.hard || this.now() - p.at >= DROP_FORCE_MS);
    if (!quiet && !forced) return false;
    this.pending = null;
    if (p.to === this.s.level) return false;
    this.changes.push({ at: Math.round(this.now()), from: this.s.level, to: p.to, reason: p.reason });
    this.s.level = p.to;
    this.stableMs = 0;
    this.goodMs = 0;
    this.resetWindow();
    // A safety drop under a preference: the level is fixed at the lower one (no settling, no measuring, no climb).
    if (this.s.source === 'pref') {
      this.s.ceiling = p.to;
      return true;
    }
    // While the context is lost the level changes, but nothing is sampled until it is restored.
    if (this.s.phase !== 'lost') this.toChanging();
    return true;
  }

  private toChanging() {
    this.s.phase = 'changing';
    this.waitMs = 0;
    this.phaseMs = 0;
    this.hitchFrames = 0;
    if (this.assetsLevel === this.s.level) this.toSettling();
  }

  private toSettling() {
    this.s.phase = 'settling';
    this.settleS = 0;
    this.phaseMs = 0;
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
