import { loadCatalog, loadEconomy } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { ReactNode } from 'react';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D, Texture } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/monsters/MonsterModel', () => ({ MonsterModel: () => null }));

function tri(name: string, material: string): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const m = new Mesh(g, new MeshStandardMaterial({ name: material }));
  m.name = name;
  return m;
}
const file = vi.hoisted(() => ({ scene: null as unknown }));
vi.mock('@react-three/drei', async (orig) => ({
  ...(await orig<typeof import('@react-three/drei')>()),
  useGLTF: () => ({ scene: file.scene }),
}));

import { MaterialLibrary } from '../src/island/c/materials';
import { acquireLibrary, dropLibraryNow } from '../src/island/c/sharedLibrary';
import { MiningWorld } from '../src/mining/MiningScene';
import { useUi } from '../src/state/ui';

/**
 * The real material library under the mining scene (mineModels.test.tsx replaces it with a recorder). The texture
 * loader is the only fake: each texture carries the URL it was asked for as its name.
 */
const asked: string[] = [];
const load = async (url: string) => {
  asked.push(url);
  const t = new Texture();
  t.name = url;
  return t;
};
const ROCK = '/assets/island-c/materials/rock.webp';
const ROCK_N = '/assets/island-c/materials/rock_n.webp';
const IRON = { file: 'iron.glb', tris: 9000, bytes: 100_000, drawCalls: 5, yardTop: 0.025, glows: [] };

function world() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['expeditions'], { places: loadEconomy().places.map((p) => ({ ...p, unlocked: true })), trips: [] });
  qc.setQueryData(['catalog'], loadCatalog());
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['mining-manifest'], { version: 1, files: { iron: IRON } });
  const wrap = (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return ReactThreeTestRenderer.create(wrap(<MiningWorld />));
}
type World = Awaited<ReturnType<typeof world>>;
const rockOf = (r: World) => (r.scene.findAll((x) => (x.instance as Object3D).name === 'iron')[0]!.instance as Mesh).material as MeshStandardMaterial;
/** Frames until the rock of the mine shows the full set: later sets go to the GPU one texture per frame. */
async function settle(r: World) {
  await vi.waitFor(async () => {
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(10, 0.016); });
    expect(rockOf(r).map?.name).toBe(ROCK);
  }, { timeout: 4000 });
}

beforeEach(() => {
  asked.length = 0;
  const g = new Group();
  const a = new Object3D();
  a.name = 'cart-a';
  const b = new Object3D();
  b.name = 'cart-b';
  g.add(tri('iron', 'slot:rock'), tri('cart', 'slot:timber'), a, b);
  file.scene = g;
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'mining', mineId: null, sailing: null, focus: null });
});
afterEach(() => dropLibraryNow());

describe('the texture set of a mine model does not depend on how the player came', () => {
  it('after a reload on the mining island (a library without textures) the rock gets the 1024 map and its normal map', async () => {
    acquireLibrary(() => new MaterialLibrary(load));
    const r = await world();
    await settle(r);
    expect(rockOf(r).normalMap?.name).toBe(ROCK_N);
  });

  it('after a sail from a home island still on its small set (512 maps, no normal maps) the rock ends on the same full set', async () => {
    const lib = acquireLibrary(() => new MaterialLibrary(load));
    await lib.setTier('low');
    expect(lib.material('rock').map?.name).toBe('/assets/island-c/materials/rock@512.webp');
    const r = await world();
    await settle(r);
    expect(rockOf(r).normalMap?.name).toBe(ROCK_N);
  });
});
