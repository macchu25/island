import { loadCatalog, loadEconomy } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { ReactNode } from 'react';
import { BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));
// The real material library with a texture loader that needs no network.
vi.mock('../src/island/c/materials', async (orig) => {
  const { Texture } = await import('three');
  return { ...(await orig<typeof import('../src/island/c/materials')>()), defaultTextureLoad: () => async () => new Texture() };
});

const load = vi.hoisted(() => ({ fail: false, failScatter: false, pending: false, urls: [] as string[] }));
const NEVER = new Promise<never>(() => {});
function tri(name: string, material: string): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const m = new Mesh(g, new MeshStandardMaterial({ name: material }));
  m.name = name;
  return m;
}
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  useGLTF: (url: string) => {
    load.urls.push(url);
    if (url.endsWith('cat.glb')) {
      // The cat's skeleton, as bare nodes: each leg is a chain hanging 0.1 per bone, the rest sit on the root.
      const cat = new Group();
      cat.name = 'cat';
      const bone = (name: string, parent: Group, x = 0, y = 0, z = 0) => {
        const b = new Group();
        b.name = name;
        b.position.set(x, y, z);
        parent.add(b);
        return b;
      };
      for (const name of ['body', 'pelvis', 'chest', 'belly', 'head', 'earL', 'earR', 'tail1', 'tail2', 'tail3', 'tail4']) bone(name, cat, 0, 0.3, 0);
      for (const [leg, x, z] of [['FL', 0.16, 0.2], ['FR', -0.16, 0.2], ['BL', 0.18, -0.22], ['BR', -0.18, -0.22]] as const) {
        bone(`paw${leg}`, bone(`leg${leg}2`, bone(`leg${leg}1`, cat, x, 0.3, z), 0, -0.15, 0), 0, -0.11, 0);
      }
      return { scene: cat };
    }
    if (url.endsWith('scatter.glb')) {
      if (load.failScatter) throw new Error('file did not load');
      // One kind as the file holds it: 100 instanced copies.
      const tufts = new InstancedMesh(tri('t', 'slot:grass').geometry, new MeshStandardMaterial({ name: 'slot:grass' }), 100);
      tufts.name = 'tuft-a';
      return { scene: new Group().add(tri('pine-a', 'slot:grass'), tufts) };
    }
    if (load.fail) throw new Error('file did not load');
    if (load.pending) throw NEVER; // still loading: React suspends
    return { scene: new Group().add(tri('terrain', 'look:terrain')) };
  },
}));

import type { Level } from '../src/island/c/quality';
import { dropLibraryNow } from '../src/island/c/sharedLibrary';
import { MiningWorld } from '../src/mining/MiningScene';
import { MINING_LAYOUT } from '../src/mining/layout';
import { useUi } from '../src/state/ui';

// As the parser hands it on: no height grid, no walking route.
const TERRAIN = { file: 'terrain.glb', tris: 28000, bytes: 500_000, drawCalls: 1, glows: [], heights: null, walk: [] as [number, number, number][] };
const WALK: [number, number, number][] = [[0, 1, 0], [0, 1, 6]];
const SCATTER = { file: 'scatter.glb', bytes: 200_000, kinds: [{ name: 'pine-a', count: 40, tris: 858 }] };

function world(manifest: unknown, level?: Level, onSettled?: () => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['expeditions'], { places: loadEconomy().places.map((p) => ({ ...p, unlocked: true })), trips: [] });
  qc.setQueryData(['catalog'], loadCatalog());
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['mining-manifest'], manifest);
  const wrap = (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return ReactThreeTestRenderer.create(wrap(<MiningWorld level={level} onSettled={onSettled} />));
}
type Root = Awaited<ReturnType<typeof world>>['scene'];
const byName = (root: Root, name: string) => root.findAll((x) => (x.instance as Object3D).name === name);
const has = (root: Root, name: string) => byName(root, name).length > 0;
const SITES = Object.keys(MINING_LAYOUT.sites);

beforeEach(() => {
  load.fail = false;
  load.failScatter = false;
  load.pending = false;
  load.urls.length = 0;
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'mining', mineId: null, sailing: null, focus: null });
});
afterEach(() => {
  dropLibraryNow();
  vi.restoreAllMocks();
});

/** The flat stand-in ground, with a plain plinth under every site so nothing floats above it. */
function expectFlatGround(root: Root) {
  expect(has(root, 'mining-terrain')).toBe(false);
  expect(has(root, 'mining-ground')).toBe(true);
  for (const id of SITES) {
    const plinth = byName(root, `plinth-${id}`)[0]!.instance as Mesh;
    const box = (plinth.geometry.computeBoundingBox(), plinth.geometry.boundingBox!);
    // from the flat ground (0) up to the site's height, in the site's own space (the site group stands at its y)
    expect(plinth.position.y + box.max.y * plinth.scale.y, id).toBeCloseTo(0, 5);
    expect(plinth.position.y + box.min.y * plinth.scale.y, id).toBeLessThanOrEqual(-MINING_LAYOUT.sites[id]!.y + 1e-6);
  }
  expect(has(root, 'floor-sand')).toBe(true);
  // The plank stand-in pier belongs to the flat ground; the terrain file brings the timber pier.
  expect(has(root, 'plank-pier')).toBe(true);
}

describe('the ground of the mining island', () => {
  it('with a terrain in the manifest the island stands on it: no flat ground, no plinths, no stand-in floor discs', async () => {
    const r = await world({ version: 1, files: {}, terrain: TERRAIN });
    expect(load.urls).toContain('/assets/mining/terrain.glb');
    expect(has(r.scene, 'mining-terrain')).toBe(true);
    expect(has(r.scene, 'mining-ground')).toBe(false);
    expect(has(r.scene, 'plank-pier')).toBe(false);
    for (const id of SITES) {
      expect(has(r.scene, `plinth-${id}`), id).toBe(false);
      expect(has(r.scene, `floor-${id}`), id).toBe(false);
      expect(has(r.scene, `shape-${id}`), id).toBe(true);
    }
    const ground = byName(r.scene, 'terrain')[0]!.instance as Mesh;
    const material = ground.material as MeshStandardMaterial;
    expect(material.name).toBe('look:terrain');
    expect(material.vertexColors).toBe(true);
    expect(typeof material.userData.sync).toBe('function');
    expect(ground.receiveShadow).toBe(true);
    expect(has(r.scene, 'sea')).toBe(true);
  });

  it('while the terrain is still loading nothing of the failure state shows: no flat ground, no plinths, no mines yet', async () => {
    load.pending = true;
    const r = await world({ version: 1, files: {}, terrain: TERRAIN, scatter: SCATTER });
    expect(has(r.scene, 'mining-ground')).toBe(false);
    expect(has(r.scene, 'plank-pier')).toBe(false);
    for (const id of SITES) {
      expect(has(r.scene, `plinth-${id}`), id).toBe(false);
      expect(has(r.scene, `shape-${id}`), id).toBe(false);
    }
    expect(has(r.scene, 'sea')).toBe(true);
  });

  it('plants and stones are drawn on the terrain, and only on it', async () => {
    const r = await world({ version: 1, files: {}, terrain: TERRAIN, scatter: SCATTER });
    expect(load.urls).toContain('/assets/mining/scatter.glb');
    expect(has(r.scene, 'mining-scatter')).toBe(true);
    expect(has(r.scene, 'pine-a')).toBe(true);
    // No terrain listed: the plants would float over the flat ground, so their file is not even asked for.
    load.urls.length = 0;
    const flat = await world({ version: 1, files: {}, scatter: SCATTER });
    expect(load.urls).toEqual([]);
    expect(has(flat.scene, 'mining-scatter')).toBe(false);
  });

  it('the quality level sets the share of each plant kind that is drawn; the file\'s own buffers are shared', async () => {
    const full = await world({ version: 1, files: {}, terrain: TERRAIN, scatter: SCATTER });
    expect((byName(full.scene, 'tuft-a')[0]!.instance as InstancedMesh).count).toBe(100);
    const low = await world({ version: 1, files: {}, terrain: TERRAIN, scatter: SCATTER }, 0);
    expect((byName(low.scene, 'tuft-a')[0]!.instance as InstancedMesh).count).toBe(15);
  });

  it('reports once it is known what the island stands on: the terrain drawn, or the flat ground', async () => {
    const onTerrain = vi.fn();
    await world({ version: 1, files: {}, terrain: TERRAIN }, 4, onTerrain);
    expect(onTerrain).toHaveBeenCalled();
    const onFlat = vi.fn();
    await world({ version: 1, files: {} }, 4, onFlat);
    expect(onFlat).toHaveBeenCalled();
    load.pending = true;
    const onPending = vi.fn();
    await world({ version: 1, files: {}, terrain: TERRAIN }, 4, onPending);
    expect(onPending).not.toHaveBeenCalled();
  });

  it('the cat is on the island only when the terrain is drawn and brings a walking route', async () => {
    const has = (r: Awaited<ReturnType<typeof world>>) => r.scene.findAll((n) => n.instance.name === 'mining-cat').length;
    expect(has(await world({ version: 1, files: {}, terrain: { ...TERRAIN, walk: WALK } }))).toBe(1);
    expect(has(await world({ version: 1, files: {}, terrain: TERRAIN }))).toBe(0);
    expect(has(await world({ version: 1, files: {} }))).toBe(0);            // the flat stand-in ground: no route to walk
  });

  it('a scatter file that fails to load leaves the terrain in place, without plants', async () => {
    load.failScatter = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', swallow);
    onTestFinished(() => window.removeEventListener('error', swallow));
    const r = await world({ version: 1, files: {}, terrain: TERRAIN, scatter: SCATTER });
    expect(has(r.scene, 'mining-terrain')).toBe(true);
    expect(has(r.scene, 'mining-scatter')).toBe(false);
  });

  it('without a terrain in the manifest the island is on the flat ground, each site on a plinth', async () => {
    const r = await world({ version: 1, files: {} });
    expect(load.urls).toEqual([]);
    expectFlatGround(r.scene);
    expect(has(r.scene, 'sea')).toBe(true);
  });

  it('a terrain file that fails to load leaves the flat ground and the plinths', async () => {
    load.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', swallow);
    onTestFinished(() => window.removeEventListener('error', swallow));
    const r = await world({ version: 1, files: {}, terrain: TERRAIN });
    expectFlatGround(r.scene);
  });
});
