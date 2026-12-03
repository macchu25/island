import ReactThreeTestRenderer from '@react-three/test-renderer';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QualityController, START_LEVEL, TOP_LEVEL, type Level, type LevelStore } from '../src/island/c/quality';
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
import { useQuality, type QualityEnv, type QualityState } from '../src/island/c/useQuality';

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

  it('a context loss under a level preference changes nothing (like a forced level)', () => {
    const c = new QualityController('', memStore().store, clock().now, 3);
    expect(c.contextLost(true)).toBe(false);
    expect(c.contextRestored(true)).toBe(false);
    expect(c.snapshot()).toMatchObject({ level: 3, phase: 'fixed', contextLost: 1 });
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
