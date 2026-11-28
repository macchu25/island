import { describe, expect, it } from 'vitest';
import {
  CLIMB_FPS,
  DROP_FPS,
  HARD_STALL_MS,
  HITCH_FRAMES,
  LEVELS,
  localLevelStore,
  parseQuality,
  pixelRatio,
  POINTER_QUIET_MS,
  QualityController,
  SETTLE_S,
  STABLE_S,
  START_LEVEL,
  STORAGE_KEY,
  tierOf,
  WINDOW_S,
  type Level,
  type LevelStore,
} from '../src/island/c/quality';
import { PointerGate } from '../src/island/c/pointer';

describe('quality ladder table', () => {
  it('holds the five bundles', () => {
    expect(LEVELS[4]).toEqual({ budgetMp: 8, dprCap: 1.75, shadowMap: 2048, normalMaps: true, colourSize: 1024, scatterFraction: 1, glowPools: true });
    expect(LEVELS[3]).toEqual({ budgetMp: 4, dprCap: 1.5, shadowMap: 2048, normalMaps: true, colourSize: 1024, scatterFraction: 1, glowPools: true });
    expect(LEVELS[2]).toEqual({ budgetMp: 2.5, dprCap: 1.25, shadowMap: 1024, normalMaps: false, colourSize: 1024, scatterFraction: 0.6, glowPools: true });
    expect(LEVELS[1]).toEqual({ budgetMp: 2.1, dprCap: 1, shadowMap: 1024, normalMaps: false, colourSize: 512, scatterFraction: 0.4, glowPools: true });
    // Level 0 keeps a small static shadow map: the sun casts at every level, so no shader program changes.
    expect(LEVELS[0]).toEqual({ budgetMp: 1, dprCap: 1, shadowMap: 512, normalMaps: false, colourSize: 512, scatterFraction: 0.15, glowPools: false });
    expect([4, 3, 2, 1, 0].map((l) => tierOf(l as Level))).toEqual(['high', 'high', 'high', 'low', 'low']);
    expect(START_LEVEL).toBe(1);
    expect([WINDOW_S, CLIMB_FPS, DROP_FPS, HARD_STALL_MS, SETTLE_S, STABLE_S, POINTER_QUIET_MS, HITCH_FRAMES]).toEqual([2, 50, 30, 1000, 1, 6, 300, 2]);
  });

  it('pixel ratio = min(devicePixelRatio, cap, sqrt(budget / css pixels))', () => {
    // 2560 x 1440 at devicePixelRatio 2 (3,686,400 css pixels).
    expect(pixelRatio(4, 2, 2560, 1440)).toBeCloseTo(Math.sqrt(8e6 / 3686400), 10);
    expect(pixelRatio(4, 2, 2560, 1440)).toBeCloseTo(1.473, 3);
    expect(pixelRatio(1, 2, 2560, 1440)).toBeCloseTo(0.755, 3);
    expect(pixelRatio(0, 2, 2560, 1440)).toBeCloseTo(Math.sqrt(1e6 / 3686400), 10);
    // 1280 x 720 at 2: the cap binds, not the budget (level 4: sqrt(8e6 / 921600) = 2.95).
    expect(pixelRatio(4, 2, 1280, 720)).toBe(1.75);
    expect(pixelRatio(3, 2, 1280, 720)).toBe(1.5);
    expect(pixelRatio(2, 2, 1280, 720)).toBe(1.25);
    expect(pixelRatio(1, 2, 1280, 720)).toBe(1);
    // A display at devicePixelRatio 1 never renders above 1.
    expect(pixelRatio(4, 1, 1280, 720)).toBe(1);
    expect(pixelRatio(4, 2, 0, 0)).toBe(1.75);
  });

  it('URL overrides', () => {
    expect(parseQuality('?quality=0')).toEqual({ forced: 0, auto: false });
    expect(parseQuality('?island=c&quality=4')).toEqual({ forced: 4, auto: false });
    expect(parseQuality('?quality=auto')).toEqual({ forced: null, auto: true });
    expect(parseQuality('?quality=5')).toEqual({ forced: null, auto: false });
    expect(parseQuality('?tier=high')).toEqual({ forced: 4, auto: false });
    expect(parseQuality('?tier=low')).toEqual({ forced: 1, auto: false });
    expect(parseQuality('?tier=low&quality=3')).toEqual({ forced: 3, auto: false });
    expect(parseQuality('')).toEqual({ forced: null, auto: false });
  });
});

function memStore(initial: Level | null = null): LevelStore & { value: Level | null; writes: Level[]; clears: number } {
  const s = {
    value: initial,
    writes: [] as Level[],
    clears: 0,
    read: () => s.value,
    write: (l: Level) => {
      s.value = l;
      s.writes.push(l);
    },
    clear: () => {
      s.value = null;
      s.clears += 1;
    },
  };
  return s;
}

/** A controller past `ready`, with a fake clock. `run(n, ms)` feeds n frames; `applied()` reports the level's textures. */
function harness(search = '', store = memStore()) {
  let t = 0;
  const c = new QualityController(search, store, () => t);
  const run = (n: number, ms: number, quiet = true) => {
    let changed = 0;
    for (let i = 0; i < n; i++) {
      t += ms;
      if (c.frame(ms, quiet)) changed += 1;
    }
    return changed;
  };
  const applied = () => c.assetsReady(c.level);
  /** Textures applied and the settle passed, so the next frames are measured. */
  const settle = () => {
    applied();
    run(Math.ceil(SETTLE_S / 0.016) + 1, 16);
  };
  c.assetsReady(c.level);
  return { c, store, run, applied, settle, tick: (ms: number) => (t += ms) };
}

describe('quality controller', () => {
  it('starts at level 1 and measures nothing before ready', () => {
    const h = harness();
    expect(h.c.level).toBe(1);
    expect(h.run(1000, 8)).toBe(0);
    expect(h.c.snapshot().phase).toBe('waiting');
  });

  it('climbs on good windows, waits for the textures and the settle, and stops at 4', () => {
    const h = harness();
    h.c.ready();
    h.run(Math.ceil(2000 / 16) + 1, 16);
    expect(h.c.level).toBe(2);
    // Until the new level's textures are applied nothing is measured, however fast the frames.
    h.run(500, 16);
    expect(h.c.level).toBe(2);
    h.settle();
    h.run(130, 16);
    expect(h.c.level).toBe(3);
    h.settle();
    h.run(130, 16);
    expect(h.c.level).toBe(4);
    h.settle();
    h.run(2000, 16);
    expect(h.c.level).toBe(4);
    expect(h.c.changes.map((c) => [c.from, c.to, c.reason])).toEqual([[1, 2, 'climb'], [2, 3, 'climb'], [3, 4, 'climb']]);
  });

  it('a window with a mean of 40 fps or a worst frame over 50 ms does not climb', () => {
    const h = harness();
    h.c.ready();
    h.run(160, 25); // 40 fps: 2 windows
    expect(h.c.level).toBe(1);
    // 16 ms frames with one 60 ms frame in every window.
    for (let i = 0; i < 5; i++) {
      h.run(100, 16);
      h.run(1, 60);
    }
    expect(h.c.level).toBe(1);
  });

  it('a slow window drops one level and locks the ceiling below the failed level', () => {
    const h = harness();
    h.c.ready();
    h.run(130, 16); // -> 2
    h.settle();
    h.run(130, 16); // -> 3
    h.settle();
    h.run(60, 40); // 25 fps over 2.4 s
    expect(h.c.level).toBe(2);
    expect(h.c.snapshot().ceiling).toBe(2);
    h.settle();
    h.run(1000, 16);
    expect(h.c.level, 'never climbs back to the failed level').toBe(2);
  });

  it('one frame over 1000 ms drops a level at once, with the same lock', () => {
    const h = harness();
    h.c.ready();
    h.run(130, 16); // -> 2
    h.settle();
    h.run(10, 16);
    expect(h.run(1, HARD_STALL_MS + 1)).toBe(1);
    expect(h.c.level).toBe(1);
    expect(h.c.snapshot().ceiling).toBe(1);
    expect(h.c.changes.at(-1)!.reason).toBe('stall');
  });

  it('ignores the first frame after the tab is visible again', () => {
    const h = harness();
    h.c.ready();
    h.c.tabVisible();
    expect(h.run(1, 30_000)).toBe(0);
    expect(h.c.level).toBe(1);
    // The next long frame is real.
    h.run(1, 1500);
    expect(h.c.level).toBe(0);
  });

  it('a room over the island (pause) is like a hidden tab: no sample, no stall, no drop, the resume hitch is not judged', () => {
    const h = harness();
    h.c.ready();
    h.run(25, 40); // 1 s at 25 fps: half a slow window (a full one would drop)
    h.c.pause();
    // No frames are drawn behind a room; one that slips through is not a sample.
    expect(h.run(5, 40)).toBe(0);
    expect(h.c.poll(true)).toBe(false);
    h.c.resume();
    expect(h.c.snapshot().phase, 'a measuring controller settles first').toBe('settling');
    // Skipped frame, then two hitch frames: none drops.
    expect(h.run(1, 30_000)).toBe(0);
    expect(h.run(2, 1800)).toBe(0);
    expect(h.c.level).toBe(1);
    // The window restarted: the half window from before the pause is gone, the settle runs unsampled.
    h.run(Math.ceil(SETTLE_S / 0.016) + 1, 16);
    expect(h.c.snapshot().phase).toBe('measuring');
    // A fresh window: 125 fast frames climb. Mixed with the slow half window from before the pause they would not.
    expect(h.run(125, 16)).toBe(1);
    expect(h.c.level).toBe(2);
    // After the settle a long frame is real again.
    h.settle();
    h.run(1, 1500);
    expect(h.c.level).toBe(1);
  });

  it('a change decided before the pause waits until the resume; resume without pause does nothing', () => {
    const h = harness();
    h.c.ready();
    h.run(1, HARD_STALL_MS + 500, false); // a stall during a drag: a drop waits for a quiet pointer
    expect(h.c.level).toBe(1);
    h.c.pause();
    expect(h.c.poll(true), 'the poll applies nothing behind a room').toBe(false);
    expect(h.c.level).toBe(1);
    h.c.resume();
    expect(h.c.poll(true)).toBe(true);
    expect(h.c.level).toBe(0);
    const n = harness();
    n.c.ready();
    n.c.resume();
    expect(n.c.snapshot().phase).toBe('measuring');
  });

  it('a room opened during a level change: the resume hitch is not judged in that phase either', () => {
    for (const texturesDone of [false, true]) {
      const h = harness();
      h.c.ready();
      expect(h.run(125, 16)).toBe(1); // -> 2, waiting for its textures
      h.run(2, 16);
      if (texturesDone) h.applied(); // settling
      h.run(3, 16); // past the change's own two hitch frames
      h.c.pause();
      h.c.resume();
      expect(h.run(1, 30_000), 'skipped').toBe(0);
      expect(h.run(2, 1800), `two resume hitch frames (textures done: ${texturesDone})`).toBe(0);
      expect(h.c.level).toBe(2);
      expect(h.c.snapshot().ceiling).toBe(4);
      h.run(1, 1800); // a third is real
      expect(h.c.level).toBe(1);
    }
  });

  it('the first two frames after a change or a texture apply may stall; a later stall drops even before the settle ends', () => {
    const h = harness();
    h.c.ready();
    expect(h.run(125, 16)).toBe(1); // -> 2 on the last frame of the window
    h.run(2, 1800); // shadow map redraw, new pixel ratio
    h.applied();
    h.run(2, 1800); // texture upload and recompile
    expect(h.c.level).toBe(2);
    h.run(1, 1800); // a third: the level itself is too heavy
    expect(h.c.level).toBe(1);
    expect(h.c.snapshot().ceiling).toBe(1);
    // While still waiting for the textures, too.
    const w = harness();
    w.c.ready();
    w.run(125, 16); // -> 2
    w.run(2, 16);
    w.run(1, 1500);
    expect(w.c.level).toBe(1);
  });

  it('never changes while a pointer is down; applies the change on a quiet frame', () => {
    const h = harness();
    h.c.ready();
    h.run(500, 16, false); // good windows while dragging
    expect(h.c.level).toBe(1);
    h.run(1, HARD_STALL_MS + 500, false); // and a stall: a drop is now waiting
    expect(h.c.level).toBe(1);
    expect(h.run(1, 16, true)).toBe(1);
    expect(h.c.level, 'the drop wins over the waiting climb').toBe(0);
  });

  it('a forced level never changes', () => {
    for (const q of ['?quality=3', '?tier=high', '?tier=low', '?quality=0']) {
      const store = memStore(2);
      const h = harness(q, store);
      const start = h.c.level;
      h.c.ready();
      h.run(1000, 8);
      h.run(5, 3000);
      h.c.contextLost(true);
      h.run(500, 50);
      expect(h.c.level, q).toBe(start);
      expect(h.c.snapshot().source).toBe('forced');
      expect(store.writes, 'a forced level is not stored').toEqual([]);
    }
  });

  it('stores a level stable for 6 s and starts from it next time, with one level of headroom', () => {
    const store = memStore();
    const h = harness('', store);
    h.c.ready();
    h.run(130, 16); // -> 2
    h.settle();
    h.run(300, 25); // 40 fps for 7.5 s: stays, stored after 6 s
    expect(store.writes).toEqual([2]);
    // Next session: start at 2, may try 3 once, never 4.
    const next = harness('', store);
    expect(next.c.level).toBe(2);
    expect(next.c.snapshot()).toMatchObject({ source: 'stored', ceiling: 3 });
    next.c.ready();
    next.run(130, 16);
    expect(next.c.level).toBe(3);
    next.settle();
    next.run(2000, 16);
    expect(next.c.level).toBe(3);
    expect(store.writes.at(-1)).toBe(3);
  });

  it('quality=auto clears and ignores the stored level', () => {
    const store = memStore(3);
    const h = harness('?quality=auto', store);
    expect(store.clears).toBe(1);
    expect(h.c.level).toBe(1);
    expect(h.c.snapshot()).toMatchObject({ source: null, ceiling: 4 });
  });

  it('a lost context drops one level with the lock and stops sampling; a second loss goes to 0', () => {
    const h = harness();
    h.c.ready();
    h.run(130, 16); // -> 2
    h.settle();
    h.run(130, 16); // -> 3
    h.settle();
    expect(h.c.contextLost(true)).toBe(true);
    expect(h.c.level).toBe(2);
    expect(h.c.snapshot()).toMatchObject({ ceiling: 2, phase: 'lost', contextLost: 1 });
    expect(h.run(50, HARD_STALL_MS * 2), 'no sampling while lost').toBe(0);
    h.c.contextRestored(true);
    expect(h.c.snapshot().contextRestored).toBe(1);
    h.applied();
    h.run(100, 16);
    expect(h.c.snapshot().phase).toBe('measuring');
    h.c.contextLost(true);
    expect(h.c.level).toBe(0);
    expect(h.c.snapshot().ceiling).toBe(0);
  });
});

describe('level store', () => {
  it('reads and writes {v, level} under its key; any failure is "no stored level"', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    } as unknown as Storage;
    const s = localLevelStore(() => storage);
    expect(s.read()).toBeNull();
    s.write(3);
    expect(data.get(STORAGE_KEY)).toBe('{"v":1,"level":3}');
    expect(s.read()).toBe(3);
    data.set(STORAGE_KEY, '{"v":2,"level":3}');
    expect(s.read(), 'another version').toBeNull();
    data.set(STORAGE_KEY, 'not json');
    expect(s.read()).toBeNull();
    s.clear();
    expect(data.has(STORAGE_KEY)).toBe(false);
    const throwing = localLevelStore(() => {
      throw new Error('SecurityError');
    });
    expect(throwing.read()).toBeNull();
    expect(() => throwing.write(2)).not.toThrow();
    expect(() => throwing.clear()).not.toThrow();
  });
});

describe('pointer gate', () => {
  it('is quiet only with no pointer down and 300 ms after the release; blur clears a lost release', () => {
    let t = 1000;
    const g = new PointerGate(() => t);
    const canvas = document.createElement('canvas');
    const off = g.attach(canvas);
    expect(g.quiet()).toBe(true);
    canvas.dispatchEvent(new Event('pointerdown'));
    expect(g.isDown).toBe(true);
    expect(g.quiet()).toBe(false);
    window.dispatchEvent(new Event('pointerup'));
    expect(g.isDown).toBe(false);
    t += POINTER_QUIET_MS - 1;
    expect(g.quiet()).toBe(false);
    t += 1;
    expect(g.quiet()).toBe(true);
    canvas.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('blur'));
    expect(g.isDown).toBe(false);
    off();
    canvas.dispatchEvent(new Event('pointerdown'));
    expect(g.isDown, 'detached').toBe(false);
  });
});
