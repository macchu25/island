import { loadCatalog } from '@chemimon/content';
import { describe, expect, it } from 'vitest';
import { HABITAT_IDS, habitatMembers, habitatSlots } from '../src/island/habitats';
import { BUILDING_IDS, LAYOUT, type Plot } from '../src/island/layout';
import { MONSTER_ISLAND_SCALE } from '../src/island/placement';
import { SIGN_DEPTH } from '../src/island/signs';

/**
 * Widest horizontal extent (max of x and z, so any yaw is covered) of each real .glb, model units.
 * Measured from apps/web/public/assets/monsters on 2026-11-20 with GLTFLoader + Box3.
 */
const FOOTPRINT: Record<string, number> = { ag: 0.80, al: 0.92, al2o3: 1.36, ar: 0.73, au: 0.92, c: 1.14, ca: 1.14, cl2: 1.14, co: 0.92, co2: 1.23, cu: 0.85, cu2o: 1.11, cuo: 1.21, f2: 0.81, fe: 0.74, fe2o3: 1.21, fe3o4: 1.40, h2: 0.75, h2o: 0.98, hcl: 0.67, he: 0.68, hg: 1.42, i2: 0.68, k: 0.99, k2o2: 1.00, ko2: 0.92, mg: 0.78, mgo: 1.08, mgoh2: 0.93, n2: 1.25, na: 1.33, na2o: 1.22, na2o2: 0.95, nacl: 1.08, naoh: 1.09, nahco3: 0.97, ne: 1.17, nh3: 0.65, o2: 1.16, p4: 0.79, pb: 0.79, s8: 0.77, si: 1.38, sic: 1.48, sio2: 1.41, zn: 0.88 };
/** Air between two neighbours, world units. */
const GAP = 0.1;

it('at the island scale, no two monsters of a full habitat population overlap (real model widths)', () => {
  const catalog = loadCatalog();
  expect(MONSTER_ISLAND_SCALE).toBeGreaterThan(1);
  expect(MONSTER_ISLAND_SCALE).toBeLessThanOrEqual(1.5);
  for (const h of HABITAT_IDS) {
    const ids = habitatMembers(catalog.chemicals, h);
    const slots = habitatSlots(LAYOUT.habitats[h], ids.length);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const need = ((FOOTPRINT[ids[i]!]! + FOOTPRINT[ids[j]!]!) / 2) * MONSTER_ISLAND_SCALE + GAP;
        const got = Math.hypot(slots[i]!.x - slots[j]!.x, slots[i]!.z - slots[j]!.z);
        expect(got, `${h}: ${ids[i]} vs ${ids[j]}`).toBeGreaterThanOrEqual(need);
      }
    }
  }
});

describe('building plots', () => {
  const { cx, cz, rx, rz } = LAYOUT.island;
  const inIsland = (x: number, z: number) => ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 <= 1;
  // The nominal island ellipse, sampled every 0.1 degree (about 0.03 units apart).
  const outline = Array.from({ length: 3600 }, (_, i) => {
    const a = (i / 3600) * Math.PI * 2;
    return { x: cx + rx * Math.cos(a), z: cz + rz * Math.sin(a) };
  });
  const edgeDist = (x: number, z: number) => Math.min(...outline.map((o) => Math.hypot(o.x - x, o.z - z)));
  const allPlots = (): [string, Plot][] => [...Object.entries(LAYOUT.buildings), ...Object.entries(LAYOUT.habitats)];

  it('has six buildings, the market labelled "Chợ" with radius 2.2', () => {
    expect([...BUILDING_IDS].sort()).toEqual(['breeding', 'codex', 'dock', 'extractor', 'market', 'workshop']);
    expect(Object.keys(LAYOUT.buildings).sort()).toEqual(['breeding', 'codex', 'dock', 'extractor', 'market', 'workshop']);
    expect(LAYOUT.buildings.market).toMatchObject({ r: 2.2, label: 'Chợ' });
  });

  it('keeps at least 1.0 of open ground between the market plot and every other plot', () => {
    const m = LAYOUT.buildings.market;
    for (const [id, p] of allPlots()) {
      if (p === m) continue;
      expect(Math.hypot(m.x - p.x, m.z - p.z) - m.r - p.r, `market vs ${id}`).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('keeps every plot at least 1.0 of open ground from every other plot (the 13 plots are spread out: 11.8 at the closest, breeding and codex)', () => {
    const all = allPlots();
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, p] = all[i]!;
        const [b, q] = all[j]!;
        expect(Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r, `${a} vs ${b}`).toBeGreaterThanOrEqual(1.0);
      }
    }
  });

  it('keeps every habitat plot inside the island with at least 1.5 of land around it, on ground between sea level and the highest peak', () => {
    for (const [id, h] of Object.entries(LAYOUT.habitats)) {
      expect(inIsland(h.x, h.z), id).toBe(true);
      expect(edgeDist(h.x, h.z) - h.r, id).toBeGreaterThanOrEqual(1.5);
    }
    // A plot is a level terrace: never under the sea (0), always below the mountain tops it sits among.
    const top = Math.max(...LAYOUT.peaks.map((k) => k.h));
    for (const [id, p] of allPlots()) {
      expect(p.y, id).toBeGreaterThanOrEqual(0);
      expect(p.y, id).toBeLessThan(top);
    }
  });

  it('keeps every building plot inside the island with at least 1.5 of land around it', () => {
    // The dock is a pier on the shore: centre on land, far end over the water (no free-land margin, no sign-on-land rule).
    for (const id of BUILDING_IDS.filter((i) => i !== 'dock')) {
      const b = LAYOUT.buildings[id];
      expect(inIsland(b.x, b.z), id).toBe(true);
      expect(edgeDist(b.x, b.z) - b.r, id).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('hangs every building sign over land (front rim down to the bottom of the board)', () => {
    for (const id of BUILDING_IDS.filter((i) => i !== 'dock')) {
      const b = LAYOUT.buildings[id];
      expect(inIsland(b.x, b.z + b.r), `${id} sign top`).toBe(true);
      expect(inIsland(b.x, b.z + b.r + SIGN_DEPTH), `${id} sign bottom`).toBe(true);
    }
  });

  it('puts the expedition dock on the west shore, sea level, r 2.2, labelled "Bến khai thác", 1.0 of ground from every other plot', () => {
    const d = LAYOUT.buildings.dock;
    expect(d).toMatchObject({ y: 0, r: 2.2, label: 'Bến khai thác' });
    expect(inIsland(d.x, d.z)).toBe(true);
    // West shore: the plot reaches the outline (the pier's far end is over the water), on the island's west side.
    expect(edgeDist(d.x, d.z)).toBeLessThanOrEqual(d.r + 1);
    expect(d.x).toBeLessThan(cx - 0.8 * rx);
    for (const [id, p] of allPlots()) {
      if (p === d) continue;
      expect(Math.hypot(d.x - p.x, d.z - p.z) - d.r - p.r, `dock vs ${id}`).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('hangs the dock sign next to the pier signpost, over land (top and bottom of the board)', () => {
    const d = LAYOUT.buildings.dock;
    expect(d.sign).toBeDefined();
    const x = d.x + d.sign!.x;
    const z = d.z + d.sign!.z;
    expect(edgeDist(x, z), 'sign top').toBeGreaterThanOrEqual(0.5);
    expect(inIsland(x, z), 'sign top').toBe(true);
    expect(inIsland(x, z + SIGN_DEPTH), 'sign bottom').toBe(true);
    expect(edgeDist(x, z + SIGN_DEPTH), 'sign bottom').toBeGreaterThanOrEqual(0.5);
  });

  it('puts the workshop at the back of the island on a raised terrace, labelled "Xưởng chế tạo", at least 1.0 of ground from every other plot', () => {
    const w = LAYOUT.buildings.workshop;
    expect(w).toMatchObject({ r: 2.2, label: 'Xưởng chế tạo' });
    // The back is the north (-z, away from the start camera); a terrace is raised ground.
    expect(w.z).toBeLessThan(cz);
    expect(w.y).toBeGreaterThan(0);
    for (const [id, p] of allPlots()) {
      if (p === w) continue;
      expect(Math.hypot(w.x - p.x, w.z - p.z) - w.r - p.r, `workshop vs ${id}`).toBeGreaterThanOrEqual(1.0);
    }
  });
});
