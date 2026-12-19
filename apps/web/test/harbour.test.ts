import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIslandCManifest } from '../src/island/c/manifest';
import { LAYOUT } from '../src/island/layout';

// The mining dock on the home island (art/blender/home/dock.py): the SHIPPED file and where layout.json puts its parts.
const DIR = join(__dirname, '..', 'public', 'assets', 'island-c');
const raw = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as { terrain: { pier: { start: number[]; end: number[] } } };
const manifest = parseIslandCManifest(raw)!;
const plot = LAYOUT.buildings.dock;
const H = LAYOUT.harbour;
const W = H.wharf;
const PIER_HALF = 1.1; // art/blender/home/terrain.py PIER.half
const WEST_FRAME = -20; // plot space: at the zoom-out limit the screen's left edge is near x -23
const SHORE_BLOCKS = -6.8; // the terrain's shore blocks north of the pier reach about x -6.4
const pier = { start: raw.terrain.pier.start[0]! - plot.x, end: raw.terrain.pier.end[0]! - plot.x };
const hull = H.ship.length * H.ship.scale;
const stern = H.ship.x + H.ship.length / 2;
const bowTip = stern - hull - 0.5 * H.ship.scale;
const shipNorth = H.ship.z - (H.ship.beam * H.ship.scale) / 2;

describe('the mining dock on the home island', () => {
  it('ships its own place file within the place budget, lit by lanterns only', () => {
    const f = manifest.files.dock!;
    expect(f.file).toBe('dock.glb');
    expect(f.bytes).toBe(statSync(join(DIR, f.file)).size);
    expect(f.bytes).toBeLessThanOrEqual(400_000);
    expect(f.tris).toBeLessThanOrEqual(20_000);
    expect(f.drawCalls).toBeLessThanOrEqual(6);
    expect(f.glows.length).toBeGreaterThanOrEqual(4);
    expect(f.glows.every((g) => g.kind === 'lantern')).toBe(true);
  });

  it('keeps the house north of the way from the road to the pier', () => {
    expect(H.house.z + H.house.d / 2).toBeLessThanOrEqual(-0.9);
    expect(H.house.x - H.house.w / 2).toBeGreaterThan(pier.start);
  });

  it('builds the wharf in the sea: beside the pier, clear of the shore blocks, inside the zoom-out frame', () => {
    expect(W.z1).toBeLessThanOrEqual(-(PIER_HALF + 0.1));
    expect(W.x1).toBeLessThan(SHORE_BLOCKS);
    expect(W.x0).toBeGreaterThanOrEqual(WEST_FRAME);
    // the landing takes the pier's end at the pier's width
    expect(W.landing.x1).toBeLessThan(pier.end);
    expect(pier.end - W.landing.x1).toBeLessThan(0.2);
    expect(W.landing.z1).toBeCloseTo(PIER_HALF, 5);
    // the warehouse and the tower stand on it, a walk left in front of them
    expect(H.hall.x0).toBeGreaterThan(W.x0);
    expect(H.hall.z0).toBeGreaterThanOrEqual(W.z0);
    expect(W.z1 - H.hall.z1).toBeGreaterThan(1.2);
    expect(H.tower.x + H.tower.w / 2).toBeLessThan(W.x1);
    expect(H.tower.z - H.tower.w / 2).toBeGreaterThanOrEqual(W.z0);
  });

  it('moors the ship along the wharf, her whole length inside the frame', () => {
    expect(stern).toBeLessThan(W.landing.x0);
    expect(bowTip).toBeGreaterThan(WEST_FRAME);
    expect(shipNorth - W.z1).toBeGreaterThan(0.1);
    expect(shipNorth - W.z1).toBeLessThan(0.6);
    expect(hull).toBeGreaterThan(pier.start - pier.end); // longer than the pier: a ship, not a second rowing boat
  });

  it('has click volumes over the house, the pier, the hull, the sails and the buildings on the wharf', () => {
    expect(H.hits.map((h) => h.id)).toEqual(['house', 'pier', 'ship', 'sails', 'hall', 'wharf']);
    const inside = (id: string, x: number, z: number) => {
      const h = H.hits.find((q) => q.id === id)!;
      return Math.abs(x - h.x) <= h.w / 2 && Math.abs(z - h.z) <= h.d / 2;
    };
    expect(inside('house', H.house.x, H.house.z)).toBe(true);
    expect(inside('pier', pier.start, 0)).toBe(true);
    expect(inside('pier', pier.end, 0)).toBe(true);
    expect(inside('ship', stern, H.ship.z)).toBe(true);
    expect(inside('ship', bowTip, H.ship.z)).toBe(true);
    expect(inside('sails', (stern + bowTip) / 2, H.ship.z)).toBe(true);
    expect(inside('hall', (H.hall.x0 + H.hall.x1) / 2, (H.hall.z0 + H.hall.z1) / 2)).toBe(true);
    expect(inside('hall', H.tower.x, H.tower.z)).toBe(true);
    for (const [x, z] of [[W.x0, W.z0], [W.x1, W.z1], [H.wharfCrane.x, H.wharfCrane.z]] as const) expect(inside('wharf', x, z)).toBe(true);
    expect(H.plotTop).toBeLessThanOrEqual(H.hits[0]!.h);
  });
});
