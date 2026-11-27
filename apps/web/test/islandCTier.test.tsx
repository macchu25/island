import ReactThreeTestRenderer from '@react-three/test-renderer';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { islandVariant, rehearsalEnabled } from '../src/island/c/variant';
import { forcedTier, initialTier, MEASURE_SECONDS, MIN_FPS, shouldStepDown, TIER } from '../src/island/c/tier';
import { useTier } from '../src/island/c/useTier';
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
