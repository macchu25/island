import { loadCatalog, loadEconomy } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act, type ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import type { DirectionalLight, WebGLRenderer } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PointerGate } from '../src/island/c/pointer';
import type { Level, LevelStore } from '../src/island/c/quality';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The controller itself is tested in islandCLevel.test.tsx. Here: what the mining scene hands it and does with its level.
const q = vi.hoisted(() => ({
  calls: [] as { ready: boolean; gate: PointerGate | null; paused: boolean; store: LevelStore; pref: unknown }[],
  level: 3 as Level,
  assetsReady: vi.fn<(level: Level) => void>(),
}));
vi.mock('../src/island/c/useQuality', async (orig) => ({
  ...(await orig<typeof import('../src/island/c/useQuality')>()),
  useIslandReady: (settled: boolean) => settled,
  useQuality: (ready: boolean, gate: PointerGate | null, paused: boolean, surroundings: { store: LevelStore; pref?: unknown }) => {
    q.calls.push({ ready, gate, paused, store: surroundings.store, pref: surroundings.pref });
    return { state: { level: q.level, generation: 0 }, assetsReady: q.assetsReady };
  },
}));
vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
vi.mock('../src/island/IslandControls', () => ({ IslandControls: () => null }));
vi.mock('../src/island/c/IslandCScene', async (orig) => ({
  ...(await orig<typeof import('../src/island/c/IslandCScene')>()),
  Atmosphere: () => null,
}));

import { STORAGE_KEY, STORAGE_VERSION } from '../src/island/c/quality';
import { publishLevelInUse, resetQualityPrefForTests, useLevelInUse } from '../src/island/c/qualityPref';
import { MiningScene } from '../src/mining/MiningScene';
import { MINING_STORAGE_KEY, miningLevelStore } from '../src/mining/quality';
import { enterRoom } from '../src/ui/roomPresence';
import { useUi } from '../src/state/ui';

let grabbed: WebGLRenderer | null = null;
function GrabGl() {
  grabbed = useThree((s) => s.gl);
  return null;
}

function wrap(children: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['expeditions'], { places: loadEconomy().places.map((p) => ({ ...p, unlocked: true })), trips: [] });
  qc.setQueryData(['mining-manifest'], null); // answered, lists nothing: the flat ground settles at once
  qc.setQueryData(['catalog'], loadCatalog());
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
const scene = (onDpr?: (v: number) => void) => wrap(<><GrabGl /><MiningScene onDpr={onDpr} /></>);
const last = () => q.calls.at(-1)!;
const put = (key: string, level: number) => window.localStorage.setItem(key, JSON.stringify({ v: STORAGE_VERSION, level }));
const get = (key: string) => window.localStorage.getItem(key);

beforeEach(() => {
  q.calls.length = 0;
  q.level = 3;
  q.assetsReady.mockClear();
  window.localStorage.clear();
  resetQualityPrefForTests(null);
  publishLevelInUse(null);
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'mining', mineId: null, sailing: null, focus: null });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ available: [] }))));
});
afterEach(() => vi.unstubAllGlobals());

describe('the stored quality level of the mining island', () => {
  it('starts from the home island\'s level, then keeps its own: neither island overwrites the other\'s', () => {
    const store = miningLevelStore();
    expect(store.read()).toBeNull();
    put(STORAGE_KEY, 2);
    expect(store.read()).toBe(2);
    store.write(4);
    expect(store.read()).toBe(4);
    expect(get(STORAGE_KEY), 'the home island\'s level is untouched').toBe(JSON.stringify({ v: STORAGE_VERSION, level: 2 }));
    expect(get(MINING_STORAGE_KEY)).toBe(JSON.stringify({ v: STORAGE_VERSION, level: 4 }));
    store.clear();
    expect(get(STORAGE_KEY)).not.toBeNull();
    expect(store.read(), 'back to the home island\'s level').toBe(2);
  });
});

describe('the quality controller in the mining scene', () => {
  it('gets the mining store, is ready once the ground has settled, and is told when its level is in place', async () => {
    put(STORAGE_KEY, 1);
    const r = await ReactThreeTestRenderer.create(scene());
    expect(last().ready).toBe(true);
    expect(last().paused).toBe(false);
    expect(last().store.read()).toBe(1);
    last().store.write(3);
    expect(get(MINING_STORAGE_KEY)).not.toBeNull();
    expect(JSON.parse(get(STORAGE_KEY)!).level, 'the home island keeps its own').toBe(1);
    expect(q.assetsReady).toHaveBeenLastCalledWith(3);
    q.level = 1;
    await act(async () => { await r.update(scene()); });
    expect(q.assetsReady).toHaveBeenLastCalledWith(1);
  });

  it(`starts from the player's choice in "Cài đặt", and shows there the level it draws at; nothing once it is gone`, async () => {
    resetQualityPrefForTests(2);
    const inUse = renderHook(() => useLevelInUse());
    const r = await ReactThreeTestRenderer.create(scene());
    expect(last().pref).toBe(2);
    expect(inUse.result.current).toBe(3);
    q.level = 1;
    await act(async () => { await r.update(scene()); });
    expect(inUse.result.current).toBe(1);
    await act(async () => { await r.unmount(); });
    expect(inUse.result.current).toBeNull();
  });

  it('holds changes while a pointer is down on the canvas, and is paused while a room covers the island', async () => {
    const r = await ReactThreeTestRenderer.create(scene());
    const gate = last().gate!;
    expect(gate.quiet()).toBe(true);
    grabbed!.domElement.dispatchEvent(new Event('pointerdown'));
    expect(gate.quiet(), 'a drag on the canvas').toBe(false);
    const leave = enterRoom();
    await act(async () => { await r.update(scene()); });
    expect(last().paused).toBe(true);
    leave();
    await act(async () => { await r.update(scene()); });
    expect(last().paused).toBe(false);
  });

  it('applies the level: canvas pixel ratio, shadow map size', async () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const seen: number[] = [];
    const onDpr = (v: number) => void seen.push(v);
    const r = await ReactThreeTestRenderer.create(scene(onDpr));
    const sun = () => r.scene.findAll((n) => n.instance.name === 'sun')[0]!.instance as DirectionalLight;
    expect(seen.at(-1)).toBe(1.5);
    expect(sun().shadow.mapSize.x).toBe(4096);
    q.level = 1;
    await act(async () => { await r.update(scene(onDpr)); });
    expect(seen.at(-1)).toBe(1);
    expect(sun().shadow.mapSize.x).toBe(2048);
  });
});
