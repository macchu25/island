import { loadCatalog, loadEconomy } from '@chemimon/content';
import type { ExpeditionView } from '@chemimon/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { ReactNode } from 'react';
import { BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three';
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
/** A mine with one spinning part (`rotor`, built off its own origin), two state parts and a part that stays. */
function saltFile(): Group {
  const g = new Group();
  const rotor = tri('rotor', 'slot:timber');
  rotor.position.set(0.5, 1, 0);
  g.add(tri('m', 'slot:rock'), rotor, tri('dry', 'slot:plaster'), tri('wet', 'water'));
  return g;
}
const files = new Map<string, Group>();
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  useGLTF: (url: string) => {
    load.urls.push(url);
    if (load.fail) throw new Error('file did not load');
    if (!files.has(url)) files.set(url, url.endsWith('/salt.glb') ? saltFile() : ironFile());
    return { scene: files.get(url)! };
  },
}));

import { MiningWorld } from '../src/mining/MiningScene';
import { MINING_LAYOUT } from '../src/mining/layout';
import { CART_PERIOD_S } from '../src/mining/motion';
import { forceMineFlags } from '../src/mining/probeFlags';
import { useUi } from '../src/state/ui';

const catalog = loadCatalog();
const PLACES = loadEconomy().places.map((p) => ({ ...p, unlocked: true }));
const IRON = { file: 'iron.glb', tris: 9000, bytes: 100_000, drawCalls: 5, yardTop: 0.025, glows: [{ kind: 'lantern', x: -3.8, y: 1.6, z: 1.4 }] };
const SITES = Object.keys(MINING_LAYOUT.sites);

function world(manifest: unknown, trips: ExpeditionView[] = [], ownedLabs: string[] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['expeditions'], { places: PLACES, trips });
  qc.setQueryData(['catalog'], catalog);
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['mining-manifest'], manifest);
  const lab = (id: string) => ({ id, kind: 'lab', name: id, opens: id, price: 10, owned: ownedLabs.includes(id), useful: true });
  qc.setQueryData(['labs'], { items: [lab('cold'), lab('pressure')] });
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

describe('the moving parts, state parts and lights a mine file lists', () => {
  const SALT = {
    file: 'salt.glb', tris: 900, bytes: 20_000, drawCalls: 4, yardTop: 0.02, crates: null, top: 2.6,
    glows: [{ kind: 'lantern', x: 1, y: 1.6, z: 1 }, { kind: 'lantern', x: -1, y: 1.6, z: 1, when: 'trip:deep' }],
    motions: [
      { node: 'rotor', kind: 'spin', a: [0, 1, 0], b: [0, 2, 0], period: 4 },
      { node: 'ghost', kind: 'loop', a: [0, 0, 0], b: [1, 0, 0], period: 2 },
    ],
    states: [{ node: 'dry', when: 'trip:long' }, { node: 'wet', when: '!trip:long' }],
    vapours: [{ kind: 'cold', x: 0, y: 0.5, z: 0, r: 0.5, h: 1.6 }],
  };
  const salt = (over: Partial<ExpeditionView> = {}) => ({ ...trip(30), id: 'ts', placeId: 'salt', optionId: 'long', ...over });
  const obj = (root: Root, name: string) => byName(root, name)[0]!.instance as Object3D;
  afterEach(() => forceMineFlags('salt', null));

  it('a part named by a spin motion turns in a group of its own around its axis; the file still mounts though one motion names a missing node', async () => {
    const r = await world({ version: 1, files: { salt: SALT } });
    expect(has(r.scene, 'model-salt')).toBe(true);
    const pivot = obj(r.scene, 'rotor-run');
    expect(obj(r.scene, 'rotor').parent).toBe(pivot);
    expect(pivot.quaternion.angleTo(new Quaternion())).toBe(0);
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(1, 1); });
    expect(pivot.quaternion.angleTo(new Quaternion())).toBeCloseTo(Math.PI / 2, 4);
    // About the up axis through (0, 1, 0): the axis from a to b.
    const axis = new Vector3(pivot.quaternion.x, pivot.quaternion.y, pivot.quaternion.z).normalize();
    expect(axis.y).toBeCloseTo(1, 6);
  });

  it('the pivot group leaves the part where the file put it while at rest, whatever the part\'s own transform', async () => {
    reduced(true);
    const r = await world({ version: 1, files: { salt: SALT } });
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(3, 0.5); });
    expect(obj(r.scene, 'rotor-run').quaternion.angleTo(new Quaternion())).toBe(0);
    const at = (name: string) => obj(r.scene, name).getWorldPosition(new Vector3());
    const off = at('rotor').sub(at('m'));
    expect(off.x).toBeCloseTo(0.5, 6);
    expect(off.y).toBeCloseTo(1, 6);
    expect(off.z).toBeCloseTo(0, 6);
  });

  it('a moving part casts no shadow into the static shadow map; the rest of the file does', async () => {
    const r = await world({ version: 1, files: { salt: SALT } });
    expect((obj(r.scene, 'rotor') as Mesh).castShadow).toBe(false);
    expect((obj(r.scene, 'm') as Mesh).castShadow).toBe(true);
  });

  it('a state part shows only while its `when` matches the site\'s flags', async () => {
    const idle = await world({ version: 1, files: { salt: SALT } });
    expect(obj(idle.scene, 'dry').visible).toBe(false);
    expect(obj(idle.scene, 'wet').visible).toBe(true);
    const long = await world({ version: 1, files: { salt: SALT } }, [salt()]);
    expect(obj(long.scene, 'dry').visible).toBe(true);
    expect(obj(long.scene, 'wet').visible).toBe(false);
    const short = await world({ version: 1, files: { salt: SALT } }, [salt({ optionId: 'short' })]);
    expect(obj(short.scene, 'dry').visible).toBe(false);
  });

  it('batches lights from different elevations in island space', async () => {
    const r = await world({ version: 1, files: { iron: IRON, salt: SALT } });
    const sprites = byName(r.scene, 'glow-sprites');
    expect(sprites).toHaveLength(1);
    const mesh = sprites[0]!.instance as InstancedMesh;
    const m = new Matrix4();
    const positions = Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, m);
      return new Vector3().setFromMatrixPosition(m);
    });
    const site = MINING_LAYOUT.sites.salt!;
    expect(positions.some(p => p.distanceTo(new Vector3(site.x + 1, site.y + 1.6, site.z + 1)) < 0.001)).toBe(true);
  });

  it('a glow point with a `when` is drawn only while it matches; the flags of a site can be forced by the e2e probe', async () => {
    const r = await world({ version: 1, files: { salt: SALT } });
    const sprites = () => (byName(r.scene, 'glow-sprites')[0]!.instance as InstancedMesh).count;
    expect(sprites()).toBe(1);
    await ReactThreeTestRenderer.act(async () => forceMineFlags('salt', ['trip:deep']));
    expect(sprites()).toBe(2);
    await ReactThreeTestRenderer.act(async () => forceMineFlags('salt', null));
    expect(sprites()).toBe(1);
  });

  it('a state part with `when: lab` shows at a lab place while the player owns that lab', async () => {
    // Tháp tách khí (air) is a lab place for the lab `cold`; the mocked file is the same small mine.
    const AIR = { ...SALT, states: [{ node: 'dry', when: 'lab' }] };
    const owned = await world({ version: 1, files: { air: AIR } }, [], ['cold']);
    expect(obj(owned.scene, 'dry').visible).toBe(true);
    const other = await world({ version: 1, files: { air: AIR } }, [], ['pressure']);
    expect(obj(other.scene, 'dry').visible).toBe(false);
  });

  it('the click volume of a site is as tall as the file\'s highest point; without one, as its stand-in', async () => {
    const tall = await world({ version: 1, files: { salt: { ...SALT, top: 5.5 } } });
    expect(obj(tall.scene, 'hit-site-salt').scale.y).toBe(5.5);
    const none = await world({ version: 1, files: { salt: { ...SALT, top: null } } });
    expect(obj(none.scene, 'hit-site-salt').scale.y).toBe(2);
  });

  it('draws the file\'s vapours', async () => {
    const r = await world({ version: 1, files: { salt: SALT } });
    expect((byName(r.scene, 'vapour')[0]!.instance as InstancedMesh).count).toBe(6);
  });
});
