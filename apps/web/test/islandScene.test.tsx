import { loadCatalog } from '@chemimon/content';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { ReactNode } from 'react';
import type { Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rendered = new Map<string, { label?: string; badge?: string; phase?: number }>();
vi.mock('../src/monsters/MonsterModel', () => ({
  MonsterModel: (p: { monster: { chemicalId: string }; label?: string; badge?: string; phase?: number }) => {
    rendered.set(p.monster.chemicalId, { label: p.label, badge: p.badge, phase: p.phase });
    return null;
  },
}));

import { Buildings } from '../src/island/Buildings';
import { habitatFor } from '../src/island/habitats';
import { IslandMonsters } from '../src/island/IslandMonsters';
import { LAYOUT } from '../src/island/layout';
import { FLOOR_Y, MONSTER_ISLAND_SCALE } from '../src/island/placement';
import { useUi } from '../src/state/ui';

const catalog = loadCatalog();
const STARTERS = catalog.chemicals.filter((c) => c.kind === 'element').map((c) => c.id);

function client(inventory: { chemicalId: string; count: number }[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], { player: { id: 'p', email: 'e', displayName: 'a' }, coins: 0, inventory, products: [], sessions: [], extractor: { nextClaimAt: null } });
  qc.setQueryData(['catalog'], catalog);
  return (children: ReactNode) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
type Instance = ReturnType<Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>['scene']['findAll']>[number];
const byName = (root: { findAll: (f: (n: Instance) => boolean) => Instance[] }, name: string) =>
  root.findAll((n) => (n.instance as Object3D).name === name);

beforeEach(() => {
  rendered.clear();
  useUi.setState({ panel: 'none', selectedChemicalId: null, pulse: null, hoverPlace: null });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ available: [] }))));
});
afterEach(() => vi.unstubAllGlobals());

describe('IslandMonsters', () => {
  it('renders EVERY owned species: 25 starter stacks never hide newly bred compounds (old shelf bug)', async () => {
    const inventory = [...STARTERS.map((id) => ({ chemicalId: id, count: id === 'na' ? 0 : 4 })), { chemicalId: 'h2o', count: 2 }, { chemicalId: 'nacl', count: 1 }];
    const wrap = client(inventory);
    await ReactThreeTestRenderer.create(wrap(<IslandMonsters />));
    const gases = ['h2', 'n2', 'o2']; // Cloud Hill shows none
    const expected = inventory.filter((s) => s.count > 0 && !gases.includes(s.chemicalId)).map((s) => s.chemicalId);
    expect([...rendered.keys()].sort()).toEqual(expected.sort());
    expect(rendered.get('h2o')).toMatchObject({ label: 'H₂O', badge: '×2' });
    expect(rendered.get('fe')).toMatchObject({ label: 'Fe', badge: '×4' });
    expect(rendered.has('na')).toBe(false);
  });

  it('all 46 species owned: each stands inside its own habitat plot, the three gases nowhere', async () => {
    const wrap = client(catalog.chemicals.map((c) => ({ chemicalId: c.id, count: 1 })));
    const r = await ReactThreeTestRenderer.create(wrap(<IslandMonsters />));
    expect(rendered.size).toBe(43);
    for (const c of catalog.chemicals) {
      if (habitatFor(c) === 'gas') {
        expect(byName(r.scene, `island-monster-${c.id}`), c.id).toHaveLength(0);
        continue;
      }
      const g = byName(r.scene, `island-monster-${c.id}`)[0]!.instance;
      const hab = LAYOUT.habitats[habitatFor(c)];
      expect(Math.hypot(g.position.x - hab.x, g.position.z - hab.z), c.id).toBeLessThan(hab.r);
      // On the plot's floor: its ground height plus FLOOR_Y.
      expect(g.position.y).toBe(hab.y + FLOOR_Y);
      expect(g.scale.x).toBe(MONSTER_ISLAND_SCALE);
    }
    expect(new Set([...rendered.values()].map((v) => v.phase)).size).toBe(43);
  });

  it('clicking a monster opens its detail panel; a drag that ends on it does not', async () => {
    const wrap = client([{ chemicalId: 'fe', count: 4 }]);
    const r = await ReactThreeTestRenderer.create(wrap(<IslandMonsters />));
    const hit = r.scene.findAll((n) => n.instance.name === 'hit')[0]!;
    await r.fireEvent(hit, 'click', { delta: 40 });
    expect(useUi.getState().panel).toBe('none');
    await r.fireEvent(hit, 'click', { delta: 0 });
    expect(useUi.getState()).toMatchObject({ panel: 'monster', selectedChemicalId: 'fe' });
  });
});

describe('Buildings', () => {
  const renderBuildings = (running = false) => ReactThreeTestRenderer.create(client([])(<Buildings running={running} />));

  it('places the six buildings at their layout positions with primitive fallbacks and name signs', async () => {
    const r = await renderBuildings();
    for (const id of ['breeding', 'extractor', 'codex', 'market', 'dock', 'workshop'] as const) {
      const g = byName(r.scene, `building-${id}`)[0]!.instance;
      expect(g.position.toArray()).toEqual([LAYOUT.buildings[id].x, LAYOUT.buildings[id].y, LAYOUT.buildings[id].z]);
      expect(g.getObjectByName(`sign-${id}`)).toBeTruthy();
    }
    expect(byName(r.scene, 'breeding-machine')).toHaveLength(1);
    expect(byName(r.scene, 'extractor-fallback')).toHaveLength(1);
    expect(byName(r.scene, 'codex-fallback')).toHaveLength(1);
    expect(byName(r.scene, 'market-fallback')).toHaveLength(1);
  });

  it('a name board shows only while the pointer is over its building; leaving one place does not hide the next', async () => {
    const r = await renderBuildings();
    const sign = (id: string) => byName(r.scene, `sign-${id}`)[0]!.instance;
    for (const id of ['breeding', 'market', 'codex'] as const) expect(sign(id).visible, id).toBe(false);
    await r.fireEvent(byName(r.scene, 'hit-market')[0]!, 'pointerOver', { stopPropagation: () => {} });
    expect(sign('market').visible).toBe(true);
    expect(sign('codex').visible).toBe(false);
    // The pointer reaches the next building before the first one reports it left.
    await r.fireEvent(byName(r.scene, 'hit-codex')[0]!, 'pointerOver', { stopPropagation: () => {} });
    await r.fireEvent(byName(r.scene, 'hit-market')[0]!, 'pointerOut');
    expect(sign('market').visible).toBe(false);
    expect(sign('codex').visible).toBe(true);
    await r.fireEvent(byName(r.scene, 'hit-codex')[0]!, 'pointerOut');
    expect(sign('codex').visible).toBe(false);
  });

  it('market building opens the market panel', async () => {
    const r = await renderBuildings();
    await r.fireEvent(byName(r.scene, 'hit-market')[0]!, 'click', { delta: 0 });
    expect(useUi.getState().panel).toBe('market');
    expect(useUi.getState().pulse).toBeNull();
  });

  it('codex building opens the codex; breeding building opens the breeding room; extractor pulses its HUD widget', async () => {
    const r = await renderBuildings();
    await r.fireEvent(byName(r.scene, 'hit-codex')[0]!, 'click', { delta: 0 });
    expect(useUi.getState().panel).toBe('codex');
    await r.fireEvent(byName(r.scene, 'hit-breeding')[0]!, 'click', { delta: 0 });
    expect(useUi.getState().panel).toBe('breeding');
    expect(useUi.getState().pulse).toBeNull();
    await r.fireEvent(byName(r.scene, 'hit-extractor')[0]!, 'click', { delta: 0 });
    expect(useUi.getState().pulse).toBe('extractor');
  });

  it('shows the running glow only while a breeding session runs', async () => {
    expect(byName((await renderBuildings(false)).scene, 'breeding-running')).toHaveLength(0);
    expect(byName((await renderBuildings(true)).scene, 'breeding-running')).toHaveLength(1);
  });
});
