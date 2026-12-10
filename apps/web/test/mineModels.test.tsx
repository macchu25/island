import { loadCatalog, loadEconomy } from '@chemimon/content';
import type { ExpeditionView } from '@chemimon/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { ReactNode } from 'react';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));

// The material library is tested on its own (islandCMaterials); here it only records what the mining scene asks of it.
const lib = vi.hoisted(() => ({ tiers: [] as unknown[][], applied: 0, disposed: 0 }));
vi.mock('../src/island/c/materials', async (orig) => ({
  ...(await orig<typeof import('../src/island/c/materials')>()),
  defaultTextureLoad: () => async () => null,
  MaterialLibrary: class {
    attach() {}
    step() {}
    apply() { lib.applied += 1; }
    async setTier(...a: unknown[]) { lib.tiers.push(a); }
    dispose() { lib.disposed += 1; }
  },
}));

const load = vi.hoisted(() => ({ urls: [] as string[], fail: false }));
function tri(name: string, material: string): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const m = new Mesh(g, new MeshStandardMaterial({ name: material }));
  m.name = name;
  return m;
}
function ironFile(): Group {
  const g = new Group();
  const a = new Object3D();
  a.name = 'cart-a';
  a.position.set(0, 0, -2);
  const b = new Object3D();
  b.name = 'cart-b';
  b.position.set(0, 0, 0.9);
  g.add(tri('iron', 'slot:rock'), tri('cart', 'slot:timber'), a, b);
  return g;
}
const files = new Map<string, Group>();
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  useGLTF: (url: string) => {
    load.urls.push(url);
    if (load.fail) throw new Error('file did not load');
    if (!files.has(url)) files.set(url, ironFile());
    return { scene: files.get(url)! };
  },
}));

import { MiningWorld } from '../src/mining/MiningScene';
import { MINING_LAYOUT } from '../src/mining/layout';
import { CART_PERIOD_S } from '../src/mining/motion';
import { useUi } from '../src/state/ui';

const catalog = loadCatalog();
const PLACES = loadEconomy().places.map((p) => ({ ...p, unlocked: true }));
const IRON = { file: 'iron.glb', tris: 9000, bytes: 100_000, drawCalls: 5, yardTop: 0.025, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }] };
const SITES = Object.keys(MINING_LAYOUT.sites);

function world(manifest: unknown, trips: ExpeditionView[] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['expeditions'], { places: PLACES, trips });
  qc.setQueryData(['catalog'], catalog);
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['mining-manifest'], manifest);
  const wrap = (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return ReactThreeTestRenderer.create(wrap(<MiningWorld />));
}
type Root = Awaited<ReturnType<typeof world>>['scene'];
const byName = (root: Root, name: string) => root.findAll((x) => (x.instance as Object3D).name === name);
const has = (root: Root, name: string) => byName(root, name).length > 0;
const reduced = (on: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
const trip = (readyInS: number): ExpeditionView => ({
  id: 't1', placeId: 'iron', chemicalId: 'c', status: 'running', startedAt: new Date(Date.now() - 60_000).toISOString(),
  readyAt: new Date(Date.now() + readyInS * 1000).toISOString(), result: [], optionId: 'black',
});

beforeEach(() => {
  load.urls.length = 0;
  load.fail = false;
  lib.tiers.length = 0;
  files.clear();
  reduced(false);
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'mining', mineId: null, sailing: null, focus: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('mine models on the mining island', () => {
  it('without a manifest every mine is its stand-in and no model file is asked for', async () => {
    const r = await world(null);
    for (const id of SITES) {
      expect(has(r.scene, `shape-${id}`), id).toBe(true);
      expect(has(r.scene, `floor-${id}`), id).toBe(true);
      expect(has(r.scene, `model-${id}`), id).toBe(false);
    }
    expect(load.urls).toEqual([]);
  });

  it('a mine in the manifest shows its model in place of the stand-in and its floor disc; the others keep theirs', async () => {
    const r = await world({ version: 1, files: { iron: IRON } });
    expect(load.urls).toContain('/assets/mining/iron.glb');
    expect(has(r.scene, 'model-iron')).toBe(true);
    expect(has(r.scene, 'shape-iron')).toBe(false);
    expect(has(r.scene, 'floor-iron')).toBe(false);
    for (const id of SITES.filter((s) => s !== 'iron')) expect(has(r.scene, `shape-${id}`), id).toBe(true);
    // The file's materials went through the shared library, and the glow of its lantern is drawn.
    expect(lib.applied).toBeGreaterThan(0);
    expect(has(r.scene, 'glow')).toBe(true);
  });

  it('a file that fails to load leaves the stand-in in place', async () => {
    load.fail = true;
    // React reports the error its boundary caught to the console and the window; both are expected here.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', swallow);
    onTestFinished(() => window.removeEventListener('error', swallow));
    const r = await world({ version: 1, files: { iron: IRON } });
    expect(has(r.scene, 'model-iron')).toBe(false);
    expect(has(r.scene, 'shape-iron')).toBe(true);
    expect(has(r.scene, 'floor-iron')).toBe(true);
  });

  it('with a model, the sign, the click target, the working monster and the crates of a finished trip are unchanged', async () => {
    const r = await world({ version: 1, files: { iron: IRON } }, [trip(-5)]);
    for (const name of ['sign-site-iron', 'hit-site-iron', 'crates-iron', 'island-monster-c']) expect(has(r.scene, name), name).toBe(true);
    await r.fireEvent(byName(r.scene, 'hit-site-iron')[0]!, 'click', { delta: 0 });
    expect(useUi.getState()).toMatchObject({ panel: 'mine', mineId: 'iron' });
  });

  it('the cart runs from one end to the other and back, and casts no shadow into the static shadow map', async () => {
    const r = await world({ version: 1, files: { iron: IRON } });
    const run = byName(r.scene, 'cart-run')[0]!.instance as Object3D;
    expect(run.position.toArray()).toEqual([0, 0, 0]);
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(1, CART_PERIOD_S / 2); });
    expect(run.position.z).toBeCloseTo(2.9, 4);
    expect(run.position.x).toBeCloseTo(0, 6);
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(1, CART_PERIOD_S / 2); });
    expect(run.position.z).toBeCloseTo(0, 4);
    const cart = byName(r.scene, 'cart')[0]!.instance as Mesh;
    expect(cart.castShadow).toBe(false);
    expect((byName(r.scene, 'iron')[0]!.instance as Mesh).castShadow).toBe(true);
    // Its soft shadow moves with it.
    expect(has(r.scene, 'cart-shadow')).toBe(true);
  });

  it('with reduced motion the cart stays at its first end', async () => {
    reduced(true);
    const r = await world({ version: 1, files: { iron: IRON } });
    const run = byName(r.scene, 'cart-run')[0]!.instance as Object3D;
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(3, CART_PERIOD_S / 4); });
    expect(run.position.toArray()).toEqual([0, 0, 0]);
  });

  // What the set does to the materials is tested with the real library in mineModelsLibrary.test.tsx.
  it('the scene asks for the full texture set once', async () => {
    await world({ version: 1, files: { iron: IRON } });
    expect(lib.tiers).toEqual([['high', { normalMaps: true }]]);
  });

  it('a finished trip at a model that names a crate point puts its crates there; a mine without one keeps the stand-in spot', async () => {
    const r = await world({ version: 1, files: { iron: { ...IRON, crates: { x: 0, z: 4.2 } } } }, [trip(-5), { ...trip(-5), id: 't2', placeId: 'copper', optionId: 'shallow' }]);
    const at = (id: string) => (byName(r.scene, `crates-${id}`)[0]!.instance as Object3D).position.toArray();
    // The stack is 1.3 wide and 0.7 deep; the point is its centre.
    expect(at('iron')[0]).toBeCloseTo(-0.35, 6);
    expect(at('iron')[2]).toBeCloseTo(4.15, 6);
    const copper = MINING_LAYOUT.sites.copper!;
    expect(at('copper')[0]).toBeCloseTo(-0.7 * copper.r, 6);
    expect(at('copper')[2]).toBeCloseTo(0.05 * copper.r, 6);
  });

  it('leaving the scene does not dispose the library at once: the home island takes it over', async () => {
    const before = lib.disposed;
    const r = await world({ version: 1, files: { iron: IRON } });
    await r.unmount();
    expect(lib.disposed).toBe(before);
  });
});
