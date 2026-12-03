import ReactThreeTestRenderer from '@react-three/test-renderer';
import { act } from 'react';
import { useThree } from '@react-three/fiber';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QualityController, START_LEVEL, TOP_LEVEL, WATCHDOG_DROP, WATCHDOG_MS, type Level, type LevelStore } from '../src/island/c/quality';
import {
  getQualityPref,
  PREF_KEY,
  parsePref,
  publishLevelInUse,
  readQualityPref,
  resetQualityPrefForTests,
  setQualityPref,
  writeQualityPref,
} from '../src/island/c/qualityPref';
import { readQualityEnv, useQuality, type QualityEnv, type QualityState } from '../src/island/c/useQuality';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A level store that records reads and writes. */
function memStore(initial: Level | null = null) {
  let v = initial;
  const writes: Level[] = [];
  const n = { reads: 0 };
  const store: LevelStore = { read: () => { n.reads += 1; return v; }, write: (l) => { writes.push(l); v = l; }, clear: () => { v = null; } };
  return { store, writes, get: () => v, reads: () => n.reads };
}
/** Fake clock for the controller. */
function clock() {
  let t = 0;
  return { now: () => t, tick: (ms: number) => { t += ms; } };
}
/** Drive `n` frames of `ms` each, the pointer quiet. */
function frames(c: QualityController, k: ReturnType<typeof clock>, n: number, ms: number) {
  for (let i = 0; i < n; i++) {
    k.tick(ms);
    c.frame(ms, true);
  }
}

describe('the stored preference (chemimon.quality.pref)', () => {
  const storage = (items: Record<string, string>, fail = false) => () => ({
    getItem: (k: string) => { if (fail) throw new Error('denied'); return items[k] ?? null; },
    setItem: (k: string, v: string) => { if (fail) throw new Error('denied'); items[k] = v; },
    removeItem: (k: string) => { delete items[k]; },
  }) as unknown as Storage;

  it('reads auto or a level 0 to 4; anything else, or no storage, is auto', () => {
    expect(PREF_KEY).toBe('chemimon.quality.pref');
    for (const [raw, want] of [['auto', 'auto'], ['0', 0], ['4', 4], ['5', 'auto'], ['-1', 'auto'], ['2.5', 'auto'], [' 3', 'auto'], ['{"level":3}', 'auto'], ['', 'auto']] as const) {
      expect(parsePref(raw), raw).toBe(want);
      expect(readQualityPref(storage({ [PREF_KEY]: raw })), raw).toBe(want);
    }
    expect(parsePref(null)).toBe('auto');
    expect(readQualityPref(storage({}))).toBe('auto');
    expect(readQualityPref(storage({ [PREF_KEY]: '3' }, true))).toBe('auto');
  });

  it('writes the value as text, and a failing storage does not throw', () => {
    const items: Record<string, string> = {};
    writeQualityPref(3, storage(items));
    expect(items[PREF_KEY]).toBe('3');
    writeQualityPref('auto', storage(items));
    expect(items[PREF_KEY]).toBe('auto');
    expect(() => writeQualityPref(2, storage(items, true))).not.toThrow();
  });
});

describe('QualityController with a player preference', () => {
  it('a level preference fixes the controller at that level; the stored automatic level is read once at start (the ceiling of a later "auto") and never written', () => {
    const m = memStore(3);
    const k = clock();
    const c = new QualityController('', m.store, k.now, 2);
    expect(c.snapshot()).toMatchObject({ level: 2, ceiling: 2, source: 'pref', phase: 'fixed' });
    expect(m.reads()).toBe(1);
    c.ready();
    frames(c, k, 600, 16);
    // Slow frames do not drop it either.
    frames(c, k, 200, 60);
    expect(c.level).toBe(2);
    expect(m.writes).toEqual([]);
    expect(m.get()).toBe(3);
    expect(m.reads()).toBe(1);
    // What the read is for: back to auto, the ceiling is the one the stored level gave (stored + 1).
    c.setPreference('auto');
    expect(c.snapshot()).toMatchObject({ level: 2, ceiling: 4, source: null });
  });

  it('the URL wins: quality=N forces N over a preference, quality=auto runs the automatic controller', () => {
    const forced = new QualityController('?quality=0', memStore(3).store, clock().now, 4);
    expect(forced.snapshot()).toMatchObject({ level: 0, source: 'forced', phase: 'fixed' });
    expect(forced.setPreference(2)).toBe(false);
    expect(forced.level).toBe(0);
    const auto = new QualityController('?quality=auto', memStore(3).store, clock().now, 4);
    expect(auto.snapshot()).toMatchObject({ level: START_LEVEL, source: null, phase: 'waiting' });
    expect(auto.setPreference(4)).toBe(false);
    expect(auto.level).toBe(START_LEVEL);
    // tier= is the same override.
    expect(new QualityController('?tier=high', memStore().store, clock().now, 0).level).toBe(4);
  });

  it('the preference wins over the stored automatic level; auto starts from the stored level as before', () => {
    expect(new QualityController('', memStore(3).store, clock().now, 1).level).toBe(1);
    expect(new QualityController('', memStore(3).store, clock().now, 'auto').snapshot()).toMatchObject({ level: 3, source: 'stored' });
    expect(new QualityController('', memStore(3).store, clock().now).snapshot()).toMatchObject({ level: 3, source: 'stored' });
  });

  it('switching to a level at run time moves there at once (logged as "pref"), a waiting drop is dropped', () => {
    const k = clock();
    const c = new QualityController('', memStore().store, k.now);
    c.ready();
    frames(c, k, 10, 16);
    expect(c.setPreference(4)).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 4, ceiling: 4, source: 'pref', phase: 'fixed' });
    expect(c.changes.at(-1)).toMatchObject({ from: START_LEVEL, to: 4, reason: 'pref' });
    expect(c.setPreference(4)).toBe(false);
    expect(c.setPreference(0)).toBe(true);
    expect(c.changes.at(-1)).toMatchObject({ from: 4, to: 0, reason: 'pref' });
    // poll and frames change nothing while fixed.
    expect(c.poll(true)).toBe(false);
    frames(c, k, 300, 200);
    expect(c.level).toBe(0);
  });

  it('back to auto: the automatic controller resumes from the current level, settles first, keeps its learnt ceiling', () => {
    const k = clock();
    const m = memStore();
    const c = new QualityController('', m.store, k.now);
    c.ready();
    // A slow window locks the ceiling below the failed level 1: ceiling 0.
    frames(c, k, 60, 40);
    expect(c.snapshot()).toMatchObject({ level: 0, ceiling: 0 });
    c.setPreference(3);
    c.assetsReady(3);
    expect(c.setPreference('auto')).toBe(true);
    // Decision: the ceiling is the higher of the learnt one and the current level, so the level is never above it.
    expect(c.snapshot()).toMatchObject({ level: 3, ceiling: 3, source: null, phase: 'settling' });
    expect(c.changes.at(-1)!.to).toBe(3);
    // Settles, then measures; a slow window drops again from 3.
    frames(c, k, 80, 16);
    expect(c.snapshot().phase).toBe('measuring');
    frames(c, k, 80, 40);
    expect(c.level).toBe(2);
  });

  it('back to auto before the scene was ready: waits for ready, then measures', () => {
    const k = clock();
    const c = new QualityController('', memStore().store, k.now, 2);
    expect(c.setPreference('auto')).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 2, phase: 'waiting', ceiling: TOP_LEVEL });
    c.ready();
    expect(c.snapshot().phase).toBe('measuring');
  });

  it('behind a room the change waits; it is applied on resume (the island draws again)', () => {
    const k = clock();
    const c = new QualityController('', memStore().store, k.now);
    c.ready();
    c.pause();
    expect(c.setPreference(3)).toBe(false);
    expect(c.level).toBe(START_LEVEL);
    expect(c.resume()).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 3, source: 'pref', phase: 'fixed' });
    // The last request while paused wins.
    c.pause();
    c.setPreference(0);
    c.setPreference('auto');
    expect(c.resume()).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 3, source: null });
    // A resume with nothing waiting reports no change.
    c.pause();
    expect(c.resume()).toBe(false);
  });

  /** A controller at preference `pref`, the scene ready and 10 healthy frames drawn. */
  function prefAt(pref: Level, search = '') {
    const m = memStore();
    const k = clock();
    const c = new QualityController(search, m.store, k.now, pref);
    c.ready();
    frames(c, k, 10, 16);
    return { c, k, m };
  }

  it('the watchdog under a level preference: no frame for 3 s drops WATCHDOG_DROP levels on the next frame; still the preference, fixed, nothing stored, no climb after', () => {
    const { c, k, m } = prefAt(4);
    k.tick(WATCHDOG_MS + 100);
    expect(c.watchdog(true)).toBe(true);
    expect(c.level, 'applied by the next frame, not by the timer').toBe(4);
    expect(c.poll(true)).toBe(false);
    expect(c.frame(WATCHDOG_MS + 100, false)).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 4 - WATCHDOG_DROP, ceiling: 4 - WATCHDOG_DROP, source: 'pref', phase: 'fixed' });
    expect(c.changes.at(-1)).toMatchObject({ from: 4, to: 4 - WATCHDOG_DROP, reason: 'watchdog' });
    // Fast frames for a long time: no climb, nothing stored.
    frames(c, k, 3000, 16);
    expect(c.level).toBe(4 - WATCHDOG_DROP);
    expect(m.writes).toEqual([]);
  });

  it('no watchdog drop under a preference on healthy frames, before the scene is ready, on a hidden tab or behind a room', () => {
    const healthy = prefAt(3);
    for (let i = 0; i < 20; i++) {
      healthy.k.tick(500);
      healthy.c.frame(16, true);
      expect(healthy.c.watchdog(true)).toBe(false);
    }
    const k = clock();
    const loading = new QualityController('', memStore().store, k.now, 3);
    k.tick(10_000);
    expect(loading.watchdog(true), 'scene not ready yet').toBe(false);
    loading.ready();
    k.tick(WATCHDOG_MS - 100);
    expect(loading.watchdog(true), 'the gap counts from ready').toBe(false);
    const { c, k: k2 } = prefAt(3);
    k2.tick(WATCHDOG_MS + 100);
    expect(c.watchdog(false), 'hidden tab').toBe(false);
    c.pause();
    expect(c.watchdog(true), 'behind a room').toBe(false);
    expect(c.level).toBe(3);
  });

  it('a context loss under a level preference drops one level at once (a second loss: 0); no watchdog while lost; no climb after the restore; nothing stored', () => {
    const { c, k, m } = prefAt(3);
    // As in automatic mode, the drop waits for the pointer (or DROP_FORCE_MS); quiet here.
    expect(c.contextLost(true)).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 2, ceiling: 2, source: 'pref', phase: 'fixed', contextLost: 1 });
    expect(c.changes.at(-1)).toMatchObject({ from: 3, to: 2, reason: 'context' });
    k.tick(WATCHDOG_MS * 3);
    expect(c.watchdog(true), 'no frames while the context is lost').toBe(false);
    c.contextRestored(true);
    expect(c.snapshot()).toMatchObject({ level: 2, phase: 'fixed', contextRestored: 1 });
    frames(c, k, 3000, 16);
    expect(c.level).toBe(2);
    expect(c.contextLost(true)).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 0, source: 'pref', phase: 'fixed', contextLost: 2 });
    expect(m.writes).toEqual([]);
    // Back to auto after one loss: the automatic controller keeps the lock (it does not climb back to the lost level).
    const one = prefAt(3);
    one.c.contextLost(true);
    one.c.contextRestored(true);
    one.c.setPreference('auto');
    expect(one.c.snapshot()).toMatchObject({ level: 2, ceiling: 2, source: null });
  });

  it('choosing the level again after a drop (the same one) applies it again', () => {
    const { c, k } = prefAt(4);
    k.tick(WATCHDOG_MS + 100);
    c.watchdog(true);
    c.frame(WATCHDOG_MS + 100, true);
    expect(c.level).toBe(4 - WATCHDOG_DROP);
    expect(c.setPreference(4)).toBe(true);
    expect(c.snapshot()).toMatchObject({ level: 4, ceiling: 4, source: 'pref', phase: 'fixed' });
    expect(c.changes.at(-1)).toMatchObject({ to: 4, reason: 'pref' });
  });

  it('a URL level stays where it is: no watchdog drop, no context drop', () => {
    const { c, k } = prefAt(4, '?quality=3');
    expect(c.snapshot()).toMatchObject({ level: 3, source: 'forced' });
    k.tick(WATCHDOG_MS * 2);
    expect(c.watchdog(true)).toBe(false);
    expect(c.frame(16, true)).toBe(false);
    expect(c.contextLost(true)).toBe(false);
    expect(c.contextRestored(true)).toBe(false);
    expect(c.snapshot()).toMatchObject({ level: 3, source: 'forced', phase: 'fixed' });
  });
});

describe('useQuality follows the live preference', () => {
  beforeEach(() => resetQualityPrefForTests('auto'));
  afterEach(() => resetQualityPrefForTests('auto'));

  async function mount(env: QualityEnv) {
    const seen: QualityState[] = [];
    function Probe() {
      seen.push(useQuality(true, null, false, env).state);
      return null;
    }
    const r = await ReactThreeTestRenderer.create(<Probe />);
    return { r, last: () => seen[seen.length - 1]! };
  }

  it('starts from the env preference; a change in the settings store moves the level; auto resumes', async () => {
    const h = await mount({ search: '', store: memStore().store, pref: 2 });
    expect(h.last()).toMatchObject({ level: 2, source: 'pref', phase: 'fixed' });
    await act(async () => setQualityPref(4));
    expect(getQualityPref()).toBe(4);
    expect(h.last()).toMatchObject({ level: 4, source: 'pref' });
    await act(async () => setQualityPref('auto'));
    expect(h.last()).toMatchObject({ level: 4, source: null });
    expect(h.last().phase).not.toBe('fixed');
    await act(async () => h.r.unmount());
  });

  it('a URL override ignores the live preference', async () => {
    const h = await mount({ search: '?quality=1', store: memStore().store, pref: 3 });
    expect(h.last()).toMatchObject({ level: 1, source: 'forced' });
    await act(async () => setQualityPref(4));
    expect(h.last().level).toBe(1);
    await act(async () => h.r.unmount());
  });

  /** The hook with its canvas, frames driven by hand. */
  async function mountGl(env: QualityEnv) {
    const seen: QualityState[] = [];
    let canvas: HTMLCanvasElement | null = null;
    function Probe() {
      canvas = useThree((s) => s.gl).domElement;
      seen.push(useQuality(true, null, false, env).state);
      return null;
    }
    const r = await ReactThreeTestRenderer.create(<Probe />);
    const adv = (n: number, d: number) => act(async () => { await r.advanceFrames(n, d); });
    return { r, adv, canvas: () => canvas!, last: () => seen[seen.length - 1]! };
  }

  it('fake timers: the watchdog drops a level preference; the stored preference is untouched; choosing the same level applies it again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    try {
      localStorage.setItem(PREF_KEY, '4');
      resetQualityPrefForTests(4);
      const m = memStore();
      const h = await mountGl({ search: '', store: m.store, pref: 4 });
      await h.adv(20, 0.016);
      expect(h.last()).toMatchObject({ level: 4, source: 'pref' });
      await act(async () => void vi.advanceTimersByTime(3500));
      await h.adv(1, 3.5);
      expect(h.last()).toMatchObject({ level: 4 - WATCHDOG_DROP, source: 'pref', phase: 'fixed' });
      expect(getQualityPref()).toBe(4);
      expect(localStorage.getItem(PREF_KEY)).toBe('4');
      expect(m.writes).toEqual([]);
      await h.adv(400, 0.016);
      expect(h.last().level, 'no climb back').toBe(4 - WATCHDOG_DROP);
      await act(async () => setQualityPref(4));
      expect(h.last()).toMatchObject({ level: 4, source: 'pref' });
      await act(async () => h.r.unmount());
    } finally {
      vi.useRealTimers();
      localStorage.removeItem(PREF_KEY);
    }
  });

  it('a lost WebGL context drops a level preference by one; the stored preference is untouched', async () => {
    localStorage.setItem(PREF_KEY, '3');
    resetQualityPrefForTests(3);
    const h = await mountGl({ search: '', store: memStore().store, pref: 3 });
    await h.adv(5, 0.016);
    const lost = new Event('webglcontextlost', { cancelable: true });
    await act(async () => void h.canvas().dispatchEvent(lost));
    expect(lost.defaultPrevented).toBe(true);
    expect(h.last()).toMatchObject({ level: 2, source: 'pref', phase: 'fixed', contextLost: 1 });
    await act(async () => void h.canvas().dispatchEvent(new Event('webglcontextrestored')));
    expect(h.last()).toMatchObject({ level: 2, generation: 1 });
    expect(getQualityPref()).toBe(3);
    expect(localStorage.getItem(PREF_KEY)).toBe('3');
    await act(async () => h.r.unmount());
    localStorage.removeItem(PREF_KEY);
  });

  it('one source: the controller starts from the live (in-memory) preference, even when storage failed or holds another value', async () => {
    localStorage.setItem(PREF_KEY, '1');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    try {
      setQualityPref(3);
      expect(localStorage.getItem(PREF_KEY)).toBe('1');
      const first = await mountGl({ ...readQualityEnv(), store: memStore().store });
      expect(first.last()).toMatchObject({ level: 3, source: 'pref' });
      await act(async () => first.r.unmount());
      // The scene mounts again (a room closed, the island came back): still the live choice.
      const again = await mountGl({ ...readQualityEnv(), store: memStore().store });
      expect(again.last()).toMatchObject({ level: 3, source: 'pref' });
      await act(async () => setQualityPref(1));
      expect(again.last()).toMatchObject({ level: 1, source: 'pref' });
      await act(async () => again.r.unmount());
    } finally {
      set.mockRestore();
      localStorage.removeItem(PREF_KEY);
    }
  });

  it('the level in use is what the scene publishes (null: no island C scene)', async () => {
    const { renderHook } = await import('@testing-library/react');
    const { useLevelInUse } = await import('../src/island/c/qualityPref');
    const h = renderHook(() => useLevelInUse());
    expect(h.result.current).toBeNull();
    act(() => publishLevelInUse(3));
    expect(h.result.current).toBe(3);
    act(() => publishLevelInUse(null));
    expect(h.result.current).toBeNull();
    h.unmount();
  });
});
