import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act } from 'react';
import { DefaultLoadingManager, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { islandVariant, rehearsalEnabled } from '../src/island/c/variant';
import { forcedTier, initialTier, MEASURE_SECONDS, MIN_FPS, shouldStepDown, TIER } from '../src/island/c/tier';
import { useIslandReady, useTier } from '../src/island/c/useTier';
import { COMPILE_GIVE_UP_S, IDLE_GIVE_UP_S, WARMUP_S } from '../src/island/c/tier';
import type { Tier } from '../src/island/c/slots';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('variant', () => {
  it('c only with island=c', () => {
    expect(islandVariant('?island=c&e2e')).toBe('c');
    expect(islandVariant('?e2e')).toBe('classic');
    expect(islandVariant('?island=d')).toBe('classic');
    expect(islandVariant('')).toBe('classic');
  });
  it('rehearsal needs island=c and rehearsal=1', () => {
    expect(rehearsalEnabled('?island=c&rehearsal=1')).toBe(true);
    expect(rehearsalEnabled('?rehearsal=1')).toBe(false);
    expect(rehearsalEnabled('?island=c')).toBe(false);
  });
});

describe('tier pure logic', () => {
  it('table values', () => {
    expect(TIER.high).toEqual({ shadowMap: 2048, dprMax: 1.75, scatterFraction: 1 });
    expect(TIER.low).toEqual({ shadowMap: 1024, dprMax: 1.5, scatterFraction: 0.4 });
    expect(MEASURE_SECONDS).toBe(4);
    expect(MIN_FPS).toBe(30);
  });
  it('forcedTier', () => {
    expect(forcedTier('?tier=low')).toBe('low');
    expect(forcedTier('?tier=high')).toBe('high');
    expect(forcedTier('?tier=mid')).toBeNull();
    expect(forcedTier('')).toBeNull();
  });
  it('initialTier', () => {
    expect(initialTier({ coarsePointer: true, minScreenSide: 390 })).toBe('low');
    expect(initialTier({ coarsePointer: false, minScreenSide: 720 })).toBe('high');
    expect(initialTier({ coarsePointer: true, minScreenSide: 900 })).toBe('high');
  });
  it('shouldStepDown', () => {
    expect(shouldStepDown(Array(120).fill(40))).toBe(true);
    expect(shouldStepDown(Array(120).fill(20))).toBe(false);
    expect(shouldStepDown(Array(10).fill(100))).toBe(false);
    expect(shouldStepDown(Array(20).fill(100))).toBe(true);
    expect(shouldStepDown(Array(19).fill(100))).toBe(false);
  });
});

describe('useTier', () => {
  const adv = (h: { r: { advanceFrames: (n: number, d: number) => Promise<void> } }, n: number, d: number) => act(async () => { await h.r.advanceFrames(n, d); });
  afterEach(() => vi.unstubAllGlobals());
  const env = (search = '', coarse = false, side = 1000) => ({ search, coarsePointer: coarse, minScreenSide: side });

  async function mount(ready: boolean, e = env()) {
    const seen: Tier[] = [];
    function Probe({ ready }: { ready: boolean }) {
      seen.push(useTier(ready, e));
      return <mesh name="marker" />;
    }
    const r = await ReactThreeTestRenderer.create(<Probe ready={ready} />);
    const marker = () => r.scene.findAll((n) => n.instance.name === 'marker')[0]!.instance;
    const rerender = (ready: boolean) => act(async () => { await r.update(<Probe ready={ready} />); });
    return { r, seen, marker, rerender, last: () => seen[seen.length - 1] };
  }

  it('step down keeps scene objects', async () => {
    const h = await mount(true);
    const before = h.marker();
    expect(h.last()).toBe('high');
    await adv(h, 110, 0.04);
    expect(h.last()).toBe('low');
    expect(h.marker()).toBe(before);
  });
  it('no measurement before ready', async () => {
    const h = await mount(false);
    await adv(h, 200, 0.04);
    expect(h.last()).toBe('high');
    await h.rerender(true);
    await adv(h, 110, 0.04);
    expect(h.last()).toBe('low');
  });
  it('no second change after stepping down', async () => {
    const h = await mount(true);
    await adv(h, 110, 0.04);
    const n = h.seen.length;
    await adv(h, 300, 0.04);
    expect(h.seen.length).toBe(n);
    expect(h.last()).toBe('low');
  });
  it('one 5 s gap restarts the window, 120 fast frames stay high', async () => {
    const h = await mount(true);
    await adv(h, 1, 5);
    await adv(h, 120, 0.016);
    expect(h.last()).toBe('high');
    await adv(h, 200, 0.016);
    expect(h.last()).toBe('high');
  });
  it('third over-long frame (restart 3) steps down', async () => {
    const h = await mount(true);
    await adv(h, 2, 1.5);
    expect(h.last()).toBe('high');
    await adv(h, 1, 1.5);
    expect(h.last()).toBe('low');
  });
  it('frames while document.hidden are ignored', async () => {
    const h = await mount(true);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    try {
      await adv(h, 5, 1.5);
      await adv(h, 200, 0.04);
      expect(h.last()).toBe('high');
    } finally {
      delete (document as unknown as { hidden?: boolean }).hidden;
    }
    await adv(h, 110, 0.04);
    expect(h.last()).toBe('low');
  });
  it('too few samples (500 ms frames) steps down', async () => {
    const h = await mount(true);
    await adv(h, 9, 0.5);
    expect(h.last()).toBe('low');
  });
  it('forced tier never changes', async () => {
    const h = await mount(true, env('?tier=high'));
    await adv(h, 200, 0.04);
    expect(h.last()).toBe('high');
    const s = await mount(true, env('?tier=high'));
    await adv(s, 4, 2);
    expect(s.last()).toBe('high');
    const l = await mount(true, env('?tier=low'));
    expect(l.last()).toBe('low');
  });
  it('starts low on coarse small screens', async () => {
    const h = await mount(true, env('', true, 390));
    expect(h.last()).toBe('low');
  });
});

describe('useTier and tab visibility', () => {
  const adv = (h: { r: { advanceFrames: (n: number, d: number) => Promise<void> } }, n: number, d: number) => act(async () => { await h.r.advanceFrames(n, d); });
  const setHidden = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  afterEach(() => {
    delete (document as unknown as { hidden?: boolean }).hidden;
  });

  it('the first frame after the tab is visible again is not a restart', async () => {
    const seen: Tier[] = [];
    function Probe() {
      seen.push(useTier(true, { search: '', coarsePointer: false, minScreenSide: 1000 }));
      return null;
    }
    const r = await ReactThreeTestRenderer.create(<Probe />);
    const h = { r };
    // A hidden tab runs no frames; the first frame back spans the whole hidden time.
    for (let i = 0; i < 3; i++) {
      await act(async () => setHidden(true));
      await act(async () => setHidden(false));
      await adv(h, 1, 5);
      await adv(h, 5, 0.016);
    }
    expect(seen[seen.length - 1]).toBe('high');
    await adv(h, 300, 0.016);
    expect(seen[seen.length - 1]).toBe('high');
    // A long frame without a visibility change still counts.
    await adv(h, 3, 1.5);
    expect(seen[seen.length - 1]).toBe('high'); // the window already finished high: no second change
  });

  it('long frames without a visibility change still step down', async () => {
    const seen: Tier[] = [];
    function Probe() {
      seen.push(useTier(true, { search: '', coarsePointer: false, minScreenSide: 1000 }));
      return null;
    }
    const r = await ReactThreeTestRenderer.create(<Probe />);
    await act(async () => setHidden(true));
    await act(async () => setHidden(false));
    await act(async () => { await r.advanceFrames(1, 5); }); // skipped
    await act(async () => { await r.advanceFrames(3, 1.5); }); // three real stalls
    expect(seen[seen.length - 1]).toBe('low');
  });
});

describe('useIslandReady', () => {
  const env = { search: '', coarsePointer: false, minScreenSide: 1000 };
  interface Compile { calls: number; resolve: () => void }
  async function mount(files: boolean, compile: 'controlled' | 'never' = 'controlled') {
    const ready: boolean[] = [];
    const tiers: Tier[] = [];
    const c: Compile = { calls: 0, resolve: () => {} };
    function Probe({ files }: { files: boolean }) {
      const gl = useThree((s) => s.gl) as WebGLRenderer;
      gl.compileAsync = (() => {
        c.calls += 1;
        return compile === 'never' ? new Promise(() => {}) : new Promise((res) => (c.resolve = () => res(undefined as never)));
      }) as WebGLRenderer['compileAsync'];
      const isReady = useIslandReady(files);
      ready.push(isReady);
      tiers.push(useTier(isReady, env));
      return null;
    }
    const r = await ReactThreeTestRenderer.create(<Probe files={files} />);
    const frames = (n: number, d: number) => act(async () => { await r.advanceFrames(n, d); });
    const update = (files: boolean) => act(async () => { await r.update(<Probe files={files} />); });
    return { r, c, frames, update, ready: () => ready[ready.length - 1], tier: () => tiers[tiers.length - 1] };
  }

  it('waits for the files, an idle loading manager, the shader compile and an unsampled warm-up', async () => {
    const h = await mount(false);
    await h.frames(50, 0.04);
    expect(h.ready()).toBe(false);
    expect(h.c.calls).toBe(0);
    // Files settled, but a monster model is still loading.
    DefaultLoadingManager.itemStart('monster.glb');
    await h.update(true);
    await h.frames(200, 0.04); // 8 s of slow frames while loading: never sampled
    expect(h.ready()).toBe(false);
    expect(h.c.calls).toBe(0);
    expect(h.tier()).toBe('high');
    DefaultLoadingManager.itemEnd('monster.glb');
    await h.frames(5, 0.04);
    expect(h.c.calls).toBe(1);
    expect(h.ready()).toBe(false);
    await act(async () => h.c.resolve());
    await h.frames(Math.floor(WARMUP_S / 0.04) - 1, 0.04);
    expect(h.ready(), 'still warming up').toBe(false);
    await h.frames(3, 0.04);
    expect(h.ready()).toBe(true);
    expect(h.tier()).toBe('high');
    // Now the measurement runs: slow frames step down.
    await h.frames(110, 0.04);
    expect(h.tier()).toBe('low');
  });

  it('one long frame cannot finish the warm-up on its own', async () => {
    const h = await mount(true);
    await h.frames(1, 0.04);
    await act(async () => h.c.resolve());
    await h.frames(1, 0.04);
    await h.frames(1, 0.6); // a stall right after load (or the first frame after a hidden tab)
    expect(h.ready(), 'a 0.6 s frame adds at most GATE_STEP_S').toBe(false);
    await h.frames(Math.ceil(WARMUP_S / 0.04), 0.04);
    expect(h.ready()).toBe(true);
  });

  it('a load that starts during the warm-up restarts it', async () => {
    const h = await mount(true);
    await h.frames(1, 0.04);
    await act(async () => h.c.resolve());
    await h.frames(10, 0.04); // 0.4 s of warm-up
    DefaultLoadingManager.itemStart('late.glb');
    await h.frames(20, 0.04);
    expect(h.ready()).toBe(false);
    DefaultLoadingManager.itemEnd('late.glb');
    await h.frames(10, 0.04);
    expect(h.ready(), 'the warm-up starts again after the load').toBe(false);
    await h.frames(5, 0.04);
    expect(h.ready()).toBe(true);
  });

  it('a compile that never finishes, or a load that never ends, does not block the measurement for ever', async () => {
    const never = await mount(true, 'never');
    await never.frames(Math.ceil(COMPILE_GIVE_UP_S / 0.1) - 2, 0.1);
    expect(never.ready()).toBe(false);
    await never.frames(2 + Math.ceil(WARMUP_S / 0.1) + 1, 0.1);
    expect(never.ready()).toBe(true);

    DefaultLoadingManager.itemStart('hung.glb');
    try {
      const hung = await mount(true);
      await hung.frames(Math.ceil(IDLE_GIVE_UP_S / 0.5) - 2, 0.5);
      expect(hung.c.calls).toBe(0);
      await hung.frames(3, 0.5);
      expect(hung.c.calls).toBe(1);
    } finally {
      DefaultLoadingManager.itemEnd('hung.glb');
    }
  });
});
