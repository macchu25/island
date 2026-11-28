import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act } from 'react';
import { DefaultLoadingManager, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { islandVariant, standinsEnabled, statsEnabled } from '../src/island/c/variant';
import { PointerGate } from '../src/island/c/pointer';
import type { Level, LevelStore } from '../src/island/c/quality';
import { useIslandReady, useQuality, type QualityEnv, type QualityState } from '../src/island/c/useQuality';
import { COMPILE_GIVE_UP_S, IDLE_GIVE_UP_S, WARMUP_S } from '../src/island/c/tier';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('variant', () => {
  it('island C is the default map; classic only with island=classic', () => {
    expect(islandVariant('')).toBe('c');
    expect(islandVariant('?e2e')).toBe('c');
    expect(islandVariant('?island=c&e2e')).toBe('c');
    expect(islandVariant('?island=d')).toBe('c');
    expect(islandVariant('?island=classic')).toBe('classic');
    expect(islandVariant('?e2e=1&island=classic')).toBe('classic');
  });
  it('stand-ins are on by default on island C; standins=0 turns them off', () => {
    expect(standinsEnabled('')).toBe(true);
    expect(standinsEnabled('?island=c')).toBe(true);
    expect(standinsEnabled('?standins=1')).toBe(true);
    expect(standinsEnabled('?standins=0')).toBe(false);
    expect(standinsEnabled('?island=classic')).toBe(false);
  });
  it('the readout needs stats=1 (rehearsal=1 is an alias), on island C only', () => {
    expect(statsEnabled('')).toBe(false);
    expect(statsEnabled('?stats=1')).toBe(true);
    expect(statsEnabled('?rehearsal=1')).toBe(true);
    expect(statsEnabled('?island=c&stats=1')).toBe(true);
    expect(statsEnabled('?stats=0')).toBe(false);
    expect(statsEnabled('?island=classic&stats=1')).toBe(false);
  });
});

const memStore = (): LevelStore => {
  let v: Level | null = null;
  return { read: () => v, write: (l) => void (v = l), clear: () => void (v = null) };
};
const qenv = (search = ''): QualityEnv => ({ search, store: memStore() });

describe('useQuality in the frame loop', () => {
  const adv = (r: { advanceFrames: (n: number, d: number) => Promise<void> }, n: number, d: number) => act(async () => { await r.advanceFrames(n, d); });
  afterEach(() => {
    delete (document as unknown as { hidden?: boolean }).hidden;
  });

  async function mount(ready: boolean, env = qenv(), gate: PointerGate | null = null) {
    const seen: QualityState[] = [];
    let assets: (l: Level) => void = () => {};
    let canvas: HTMLCanvasElement | null = null;
    function Probe({ ready }: { ready: boolean }) {
      canvas = useThree((s) => s.gl).domElement;
      const q = useQuality(ready, gate, false, env);
      assets = q.assetsReady;
      seen.push(q.state);
      return <mesh name="marker" />;
    }
    const r = await ReactThreeTestRenderer.create(<Probe ready={ready} />);
    const marker = () => r.scene.findAll((n) => n.instance.name === 'marker')[0]!.instance;
    const rerender = (ready: boolean) => act(async () => { await r.update(<Probe ready={ready} />); });
    const last = () => seen[seen.length - 1]!;
    return { r, seen, marker, rerender, last, assets: () => assets(last().level), canvas: () => canvas! };
  }

  it('starts at 1, climbs on fast frames after ready and keeps scene objects', async () => {
    const h = await mount(false);
    const before = h.marker();
    expect(h.last().level).toBe(1);
    await adv(h.r, 300, 0.016);
    expect(h.last().level, 'nothing measured before ready').toBe(1);
    await h.rerender(true);
    await adv(h.r, 130, 0.016);
    expect(h.last().level).toBe(2);
    expect(h.marker()).toBe(before);
  });

  it('slow frames drop to 0; a forced level never changes', async () => {
    const h = await mount(true);
    await adv(h.r, 60, 0.04);
    expect(h.last().level).toBe(0);
    const f = await mount(true, qenv('?quality=3'));
    await adv(f.r, 60, 0.04);
    await adv(f.r, 3, 2);
    expect(f.last()).toMatchObject({ level: 3, source: 'forced' });
  });

  it('a pointer down on the canvas holds the change until 300 ms after the release', async () => {
    let t = 0;
    const gate = new PointerGate(() => t);
    const h = await mount(true, qenv(), gate);
    gate.press(1);
    await adv(h.r, 60, 0.04);
    expect(h.last().level).toBe(1);
    gate.release(1);
    t += 100;
    await adv(h.r, 3, 0.016);
    expect(h.last().level, '100 ms after the release').toBe(1);
    t += 250;
    await adv(h.r, 1, 0.016);
    expect(h.last().level).toBe(0);
  });

  it('the first frame after the tab is visible again is ignored; the next long one is not', async () => {
    const h = await mount(true);
    const setHidden = (hidden: boolean) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    for (let i = 0; i < 3; i++) {
      await act(async () => setHidden(true));
      await act(async () => setHidden(false));
      await adv(h.r, 1, 5);
      await adv(h.r, 5, 0.016);
    }
    expect(h.last().level).toBe(1);
    await adv(h.r, 1, 1.5);
    expect(h.last().level).toBe(0);
  });

  it('a room over the island (paused) is like a hidden tab: no sample, no drop, the resume hitch is not judged', async () => {
    const seen: QualityState[] = [];
    const env = qenv();
    function Probe({ paused }: { paused: boolean }) {
      seen.push(useQuality(true, null, paused, env).state);
      return null;
    }
    const r = await ReactThreeTestRenderer.create(<Probe paused={false} />);
    const last = () => seen[seen.length - 1]!;
    await adv(r, 25, 0.04); // half a slow window
    await act(async () => { await r.update(<Probe paused />); });
    // The test renderer draws frames even with the loop stopped: stand-ins for frames that slip through.
    await adv(r, 5, 2);
    expect(last().level, 'nothing sampled behind the room').toBe(1);
    await act(async () => { await r.update(<Probe paused={false} />); });
    await adv(r, 1, 30); // the first frame after the room (skipped)
    await adv(r, 2, 1.8); // hitch frames of the settle
    expect(last().level, 'the resume hitch is not judged').toBe(1);
    await adv(r, 70, 0.016); // the settle ends unsampled
    await adv(r, 1, 1.5);
    expect(last().level, 'a stall after the settle is real').toBe(0);
  });

  it('watchdog: frames stop for 3 s, the next frame drops two levels (pointer down or not); the timer runs without the readout', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    try {
      const store = memStore();
      store.write(3);
      let down = true;
      const gate = { quiet: () => !down } as unknown as PointerGate;
      const h = await mount(true, { search: '', store }, gate);
      h.assets();
      await adv(h.r, 70, 0.016); // the start level has landed and settled
      expect(h.last().level).toBe(3);
      // No frame: the 500 ms timer sees the gap.
      await act(async () => void vi.advanceTimersByTime(3500));
      expect(h.last().level, 'nothing changes without a frame').toBe(3);
      await adv(h.r, 1, 3.5);
      expect(h.last().level, 'two levels down on the next frame, while the pointer is down').toBe(1);
      down = false;
    } finally {
      vi.useRealTimers();
    }
  });

  it('context loss: preventDefault, drop one level, no sampling; restore bumps the rebuild generation once', async () => {
    const h = await mount(true);
    await adv(h.r, 130, 0.016); // -> 2
    expect(h.last().level).toBe(2);
    const lost = new Event('webglcontextlost', { cancelable: true });
    await act(async () => void h.canvas().dispatchEvent(lost));
    expect(lost.defaultPrevented).toBe(true);
    expect(h.last()).toMatchObject({ level: 1, ceiling: 1, contextLost: 1, phase: 'lost', generation: 0 });
    await adv(h.r, 20, 1.5);
    expect(h.last().level, 'no sampling while lost').toBe(1);
    await act(async () => void h.canvas().dispatchEvent(new Event('webglcontextrestored')));
    expect(h.last()).toMatchObject({ contextRestored: 1, generation: 1 });
    await act(async () => void h.canvas().dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
    expect(h.last()).toMatchObject({ level: 0, ceiling: 0, contextLost: 2 });
  });
});

describe('useIslandReady', () => {
  interface Compile { calls: number; resolve: () => void }
  async function mount(files: boolean, compile: 'controlled' | 'never' = 'controlled') {
    const env = qenv();
    const ready: boolean[] = [];
    const tiers: Level[] = [];
    const c: Compile = { calls: 0, resolve: () => {} };
    function Probe({ files }: { files: boolean }) {
      const gl = useThree((s) => s.gl) as WebGLRenderer;
      gl.compileAsync = (() => {
        c.calls += 1;
        return compile === 'never' ? new Promise(() => {}) : new Promise((res) => (c.resolve = () => res(undefined as never)));
      }) as WebGLRenderer['compileAsync'];
      const isReady = useIslandReady(files);
      ready.push(isReady);
      tiers.push(useQuality(isReady, null, false, env).state.level);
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
    expect(h.tier()).toBe(1);
    DefaultLoadingManager.itemEnd('monster.glb');
    await h.frames(5, 0.04);
    expect(h.c.calls).toBe(1);
    expect(h.ready()).toBe(false);
    await act(async () => h.c.resolve());
    await h.frames(Math.floor(WARMUP_S / 0.04) - 1, 0.04);
    expect(h.ready(), 'still warming up').toBe(false);
    await h.frames(3, 0.04);
    expect(h.ready()).toBe(true);
    expect(h.tier()).toBe(1);
    // Now the measurement runs: slow frames drop a level.
    await h.frames(60, 0.04);
    expect(h.tier()).toBe(0);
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

describe('development sweep (qsweep=1)', () => {
  it('starts at 0 once ready and steps 0,1,2,3,4,3,2,1,0 every 3 s, logging each step', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const seen: QualityState[] = [];
      function Probe({ ready }: { ready: boolean }) {
        seen.push(useQuality(ready, null, false, qenv('?qsweep=1')).state);
        return null;
      }
      const r = await ReactThreeTestRenderer.create(<Probe ready={false} />);
      const last = () => seen[seen.length - 1]!;
      expect(last()).toMatchObject({ level: 0, source: 'forced' });
      await act(async () => void vi.advanceTimersByTime(10_000));
      expect(last().level, 'not before ready').toBe(0);
      await act(async () => { await r.update(<Probe ready />); });
      const levels: Level[] = [];
      for (let i = 0; i < 9; i++) {
        await act(async () => { await r.advanceFrames(2, 0.016); });
        levels.push(last().level);
        await act(async () => void vi.advanceTimersByTime(3000));
      }
      expect(levels).toEqual([0, 1, 2, 3, 4, 3, 2, 1, 0]);
      const log = window.__islandSweepLog!;
      expect(log.map((s) => s.level)).toEqual([0, 1, 2, 3, 4, 3, 2, 1, 0]);
      expect(log.every((s) => s.frames === 2 && s.maxUploadsPerFrame === 0)).toBe(true);
      await act(async () => void vi.advanceTimersByTime(30_000));
      expect(last().level, 'the sweep ends at 0').toBe(0);
    } finally {
      vi.useRealTimers();
      delete window.__islandSweepLog;
    }
  });
});
