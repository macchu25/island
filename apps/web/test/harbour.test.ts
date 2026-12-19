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
const PIER_HALF = 1.1; // art/blender/home/terrain.py PIER.half
const pier = { start: raw.terrain.pier.start[0]! - plot.x, end: raw.terrain.pier.end[0]! - plot.x };
const yaw = (H.ship.yaw * Math.PI) / 180;
const stern = { x: H.ship.x + H.ship.length / 2, z: H.ship.z };
const bow = { x: stern.x - H.ship.length * Math.cos(yaw), z: stern.z + H.ship.length * Math.sin(yaw) };

describe('the mining dock on the home island', () => {
  it('ships its own place file within the place budget, lit by lanterns only', () => {
    const f = manifest.files.dock!;
    expect(f.file).toBe('dock.glb');
    expect(f.bytes).toBe(statSync(join(DIR, f.file)).size);
    expect(f.bytes).toBeLessThanOrEqual(260_000);
    expect(f.tris).toBeLessThanOrEqual(20_000);
    expect(f.drawCalls).toBeLessThanOrEqual(6);
    expect(f.glows.length).toBeGreaterThanOrEqual(4);
    expect(f.glows.every((g) => g.kind === 'lantern')).toBe(true);
  });

  it('keeps the house north of the way from the road to the pier', () => {
    expect(H.house.z + H.house.d / 2).toBeLessThanOrEqual(-0.9);
    expect(H.house.x - H.house.w / 2).toBeGreaterThan(pier.start);
  });

  it('moors the ship stern-to off the end of the pier, in line with it', () => {
    expect(stern.x).toBeLessThan(pier.end);
    expect(pier.end - stern.x).toBeLessThan(1);
    expect(Math.abs(stern.z) + H.ship.beam / 2).toBeLessThanOrEqual(PIER_HALF + 0.3);
    expect(H.ship.length).toBeGreaterThan(pier.start - pier.end - 1); // about as long as the pier: a ship, not a second rowing boat
  });

  it('has a click volume over the house and one over the pier and the whole hull', () => {
    expect(H.hits.map((h) => h.id)).toEqual(['house', 'ship', 'sails']);
    const inside = (id: string, x: number, z: number) => {
      const h = H.hits.find((q) => q.id === id)!;
      return Math.abs(x - h.x) <= h.w / 2 && Math.abs(z - h.z) <= h.d / 2;
    };
    expect(inside('house', H.house.x, H.house.z)).toBe(true);
    expect(inside('ship', stern.x, stern.z)).toBe(true);
    expect(inside('ship', bow.x, bow.z)).toBe(true);
    expect(inside('ship', pier.start, 0)).toBe(true);
    expect(inside('sails', (stern.x + bow.x) / 2, (stern.z + bow.z) / 2)).toBe(true);
  });
});
