import { loadCatalog, loadEconomy } from '@chemimon/content';
import type { ExpeditionView } from '@chemimon/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { ReactNode } from 'react';
import type { Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rendered: string[] = [];
vi.mock('../src/monsters/MonsterModel', () => ({
  MonsterModel: (p: { monster: { chemicalId: string } }) => {
    rendered.push(p.monster.chemicalId);
    return null;
  },
}));

// Sign text is drawn into a canvas texture; the test records which texts were asked for.
const drawn: string[] = [];
vi.mock('../src/monsters/labelTextures', async (orig) => {
  const real = await orig<typeof import('../src/monsters/labelTextures')>();
  return { ...real, signTexture: (text: string) => (drawn.push(text), real.signTexture(text)) };
});

import { Buildings } from '../src/island/Buildings';
import { LAYOUT } from '../src/island/layout';
import { FLOOR_Y, MONSTER_ISLAND_SCALE } from '../src/island/placement';
import { MINING_LAYOUT, standPoint } from '../src/mining/layout';
import { MiningWorld } from '../src/mining/MiningScene';
import { useUi } from '../src/state/ui';

const catalog = loadCatalog();
const eco = loadEconomy();
const PLACES = eco.places.map((p) => ({ ...p, unlocked: p.permitPrice === 0 }));
const L = MINING_LAYOUT;
let n = 0;
const trip = (placeId: string, readyInS: number, extra: Partial<ExpeditionView> = {}): ExpeditionView => ({
  id: `t${++n}`, placeId, chemicalId: 'c', status: 'running', startedAt: new Date(Date.now() - 60_000 + n).toISOString(),
  readyAt: new Date(Date.now() + readyInS * 1000).toISOString(), result: [], optionId: null, ...extra,
});

function client(trips: ExpeditionView[], places: unknown[] = PLACES) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['expeditions'], { places, trips });
  // The mining manifest is answered and lists nothing: the island is on the flat stand-in ground.
  qc.setQueryData(['mining-manifest'], null);
  qc.setQueryData(['catalog'], catalog);
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null } });
  return (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
const world = (trips: ExpeditionView[] = [], places?: unknown[]) => ReactThreeTestRenderer.create(client(trips, places)(<MiningWorld />));
type Root = Awaited<ReturnType<typeof world>>['scene'];
const byName = (root: Root, name: string) => root.findAll((x) => (x.instance as Object3D).name === name);
const has = (root: Root, name: string) => byName(root, name).length > 0;

beforeEach(() => {
  rendered.length = 0;
  useUi.setState({ panel: 'none', behind: 'none', selectedChemicalId: null, pulse: null, scene: 'mining', mineId: null, sailing: null, focus: null });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ available: [] }))));
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('the mining island world', () => {
  it('draws the ground, the sea, the pier and one site per layout site, at its place and height', async () => {
    const r = await world();
    for (const name of ['mining-island', 'mining-ground', 'sea', 'plank-pier']) expect(has(r.scene, name), name).toBe(true);
    for (const [id, s] of Object.entries(L.sites)) {
      const g = byName(r.scene, `site-${id}`)[0]!.instance as Object3D;
      expect([g.position.x, g.position.y, g.position.z], id).toEqual([s.x, s.y, s.z]);
      expect(has(r.scene, `sign-site-${id}`), id).toBe(true);
      expect(has(r.scene, `hit-site-${id}`), id).toBe(true);
    }
  });

  it('a locked place is under fog; an unlocked one is not; nothing has crates without a finished trip', async () => {
    const r = await world();
    for (const p of PLACES) {
      expect(has(r.scene, `fog-${p.id}`), p.id).toBe(!p.unlocked);
      expect(has(r.scene, `crates-${p.id}`), p.id).toBe(false);
    }
  });

  it('a trip that is back puts crates at its site and its monster stays there until collected', async () => {
    const r = await world([trip('sand', -5, { chemicalId: 'h2' }), trip('salt', 300, { chemicalId: 'o2', optionId: 'long' })]);
    expect(has(r.scene, 'crates-sand')).toBe(true);
    expect(has(r.scene, 'crates-salt')).toBe(false);
    expect(byName(r.scene, 'island-monsters')[0]!.instance.children.map((c) => c.name).sort()).toEqual(['island-monster-h2', 'island-monster-o2']);
    expect(rendered.sort()).toEqual(['h2', 'o2']);
  });

  it('a monster on the black seam stands in the black yard, on the floor, at island scale', async () => {
    const r = await world([trip('iron', 300, { chemicalId: 'fe', optionId: 'black' })]);
    const g = byName(r.scene, 'island-monster-fe')[0]!.instance as Object3D;
    const p = standPoint(L.sites.iron!, 'black', 0);
    expect([g.position.x, g.position.y, g.position.z]).toEqual([p.x, p.y + FLOOR_Y, p.z]);
    expect(g.scale.x).toBe(MONSTER_ISLAND_SCALE);
  });

  it('two trips to the same yard stand side by side', async () => {
    const r = await world([trip('sand', 300, { chemicalId: 'c' }), trip('sand', 300, { chemicalId: 'na' })]);
    const xs = ['c', 'na'].map((id) => (byName(r.scene, `island-monster-${id}`)[0]!.instance as Object3D).position.x);
    expect(xs).toEqual([standPoint(L.sites.sand!, 'main', 0).x, standPoint(L.sites.sand!, 'main', 1).x]);
  });

  it('clicking a site opens its mine card; a drag that ends on it does not', async () => {
    const r = await world();
    const hit = byName(r.scene, 'hit-site-copper')[0]!;
    await r.fireEvent(hit, 'click', { delta: 40 });
    expect(useUi.getState().panel).toBe('none');
    await r.fireEvent(hit, 'click', { delta: 0 });
    expect(useUi.getState()).toMatchObject({ panel: 'mine', mineId: 'copper' });
  });

  it('a place the layout does not have is not drawn, its trip has no monster, and nothing throws', async () => {
    const moon = { ...PLACES[0]!, id: 'moon', name: 'Mặt trăng' };
    const r = await world([trip('moon', 300, { chemicalId: 'h2' }), trip('sand', 300, { chemicalId: 'o2' })], [...PLACES, moon]);
    expect(has(r.scene, 'site-moon')).toBe(false);
    expect(has(r.scene, 'site-sand')).toBe(true);
    expect(byName(r.scene, 'island-monsters')[0]!.instance.children.map((c) => c.name)).toEqual(['island-monster-o2']);
  });

  it('a site the server did not list keeps its shape but has no sign and cannot be clicked', async () => {
    const r = await world([], PLACES.filter((p) => p.id !== 'gold'));
    expect(has(r.scene, 'site-gold')).toBe(true);
    expect(has(r.scene, 'sign-site-gold')).toBe(false);
    expect(has(r.scene, 'hit-site-gold')).toBe(false);
  });
});

describe('the dock on the home island', () => {
  const dock = async () => {
    const r = await ReactThreeTestRenderer.create(client([])(<Buildings />));
    await r.fireEvent(byName(r.scene, 'hit-dock')[0]!, 'click', { delta: 0 });
  };
  it('opens the list panel without the switch', async () => {
    useUi.setState({ scene: 'home' });
    await dock();
    expect(useUi.getState()).toMatchObject({ panel: 'expedition', sailing: null });
  });
  const DOCK = LAYOUT.buildings.dock!.label;
  const dockSign = async (trips: ExpeditionView[]) => {
    drawn.length = 0;
    await ReactThreeTestRenderer.create(client(trips)(<Buildings />));
    return drawn.filter((t) => t.startsWith(DOCK));
  };
  it('with mining=1 its sign gets a dot while a trip waits to be collected, and none while the trip is still out', async () => {
    window.history.replaceState({}, '', '/?mining=1');
    expect(await dockSign([trip('sand', -5)])).toEqual([`${DOCK} •`]);
    expect(await dockSign([trip('sand', 600)])).toEqual([DOCK]);
    expect(await dockSign([])).toEqual([DOCK]);
  });
  it('without the switch its sign never changes', async () => {
    window.history.replaceState({}, '', '/');
    expect(await dockSign([trip('sand', -5)])).toEqual([DOCK]);
  });
  it('sails to the mining island with mining=1', async () => {
    useUi.setState({ scene: 'home' });
    window.history.replaceState({}, '', '/?mining=1');
    await dock();
    expect(useUi.getState()).toMatchObject({ panel: 'none', sailing: 'mining' });
  });
});
