import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUDS_FILE } from '../src/cloud/HillClouds';
import { ISLETS_FILE } from '../src/cloud/HillScenery';
import { cloudsFor, HILL_CAT_SCALE, HILL_CLOUDS, HILL_ROUND, rideHeight, RIDES } from '../src/cloud/hill';
import { parseIslandCManifest } from '../src/island/c/manifest';
import { LAYOUT } from '../src/island/layout';
import { groundHeight } from '../src/mining/manifest';

const DIR = join(__dirname, '../public/assets/island-c');

/** The JSON part of a .glb. */
function glb(file: string) {
  const b = readFileSync(join(DIR, file));
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as {
    nodes: { name?: string }[];
    materials: { name: string }[];
    meshes: { primitives: { indices: number }[] }[];
    accessors: { count: number }[];
  };
}

describe('Cloud Hill\'s clouds', () => {
  it('each one names a cell of the atlas, and they are drawn far to near', () => {
    for (const c of HILL_CLOUDS) {
      expect(Number.isInteger(c.cell) && c.cell >= 0 && c.cell < 8).toBe(true);
      expect(c.w).toBeGreaterThan(2);
    }
    const z = cloudsFor(4).map((c) => c.z);
    expect(z).toEqual([...z].sort((a, b) => a - b));
  });

  it('none lies over the stair that leads up or the first floating step', () => {
    const [x, , z] = LAYOUT.cloudHill.steps[0]!;
    for (const p of [{ x: 0, z: -39 }, { x, z }]) {
      for (const c of HILL_CLOUDS) {
        // A cloud is half as high as wide; one south of the spot would stand before it.
        if (c.z > p.z - 1) expect(Math.abs(c.x - p.x), JSON.stringify(c)).toBeGreaterThan(c.w / 2);
      }
    }
  });

  it('quality level 0 draws fewer', () => {
    expect(cloudsFor(0).length).toBeLessThan(cloudsFor(1).length);
    expect(cloudsFor(1)).toHaveLength(HILL_CLOUDS.length);
  });
});

describe('Cloud Hill\'s floating islands', () => {
  it('ride up and down round the place they were built at', () => {
    for (const r of Object.values(RIDES)) {
      const h = Array.from({ length: 100 }, (_, i) => rideHeight(r, (i / 100) * r.seconds));
      expect(Math.max(...h)).toBeCloseTo(r.lift, 2);
      expect(Math.min(...h)).toBeCloseTo(-r.lift, 2);
    }
  });

  it('the file holds every node the game moves, only shared island materials and the river\'s water, and stays small', () => {
    const g = glb(ISLETS_FILE);
    const names = g.nodes.map((n) => n.name);
    for (const n of [...Object.keys(RIDES), 'steps', 'sails']) expect(names, n).toContain(n);
    for (const m of g.materials) expect(m.name).toMatch(/^slot:|^water$/);
    expect(g.materials.map((m) => m.name)).toContain(parseIslandCManifest(JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')))!.terrain.water!.river);
    const prims = g.meshes.flatMap((m) => m.primitives);
    expect(prims.length).toBeLessThanOrEqual(21);
    expect(prims.reduce((s, p) => s + g.accessors[p.indices]!.count / 3, 0)).toBeLessThanOrEqual(19_000);
    expect(statSync(join(DIR, ISLETS_FILE)).size).toBeLessThanOrEqual(400_000);
  });

  it('the cloud pictures are there and stay small', () => {
    expect(existsSync(join(DIR, CLOUDS_FILE))).toBe(true);
    expect(statSync(join(DIR, CLOUDS_FILE)).size).toBeLessThanOrEqual(200_000);
  });
});

describe('the cat that flies round the floating islands', () => {
  const laps = (n: number) => Array.from({ length: n }, (_, i) => (i / n) * HILL_ROUND.lap);
  /** Measured in the file: how far each island reaches from its middle (the cat house's deck counts) and how high what stands on it is. The mill's tower and sails are apart: they rise over the trees. */
  const SIZE: Record<string, { out: number; up: number }> = {
    mill: { out: 5, up: 3.4 }, tower: { out: 2.6, up: 5.7 }, west: { out: 4.1, up: 3.3 }, high: { out: 2.8, up: 3.6 }, east: { out: 4.9, up: 3.1 }, far: { out: 2.2, up: 5 }, low: { out: 2.1, up: 3.4 }, pebble: { out: 1.6, up: 1.3 },
  };
  /** Half the glider (the file's is 1.19 wide), with a little air. */
  const WING = 0.6 * HILL_CAT_SCALE + 0.3;

  it('is as big as the doors on the islands are made for: 1.15 high if it stood', () => {
    expect(HILL_CAT_SCALE * (0.312 / 0.547)).toBeCloseTo(1.15, 1);
  });

  it('touches no island, no step, and keeps well over the land', () => {
    const ground = groundHeight(parseIslandCManifest(JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')))!.terrain.heights!);
    for (const t of laps(400)) {
      const f = HILL_ROUND.flightAt(t);
      const at = `${t.toFixed(1)} s: ${[f.x, f.y, f.z].map((v) => v.toFixed(1))}`;
      expect(f.y - ground(f.x, f.z), at).toBeGreaterThan(3);
      for (const i of [...LAYOUT.cloudHill.islets, { ...LAYOUT.cloudHill.islets[0]!, id: 'tower' }]) {
        const away = Math.hypot(f.x - i.x, f.z - i.z) - SIZE[i.id]!.out;
        const over = f.y - (i.y + SIZE[i.id]!.up), under = i.y - 1.15 * i.depth - f.y;
        expect(Math.max(away - WING, over - 1, under - 1), `${i.id} at ${at}`).toBeGreaterThan(0);
      }
      for (const [x, y, z, r] of LAYOUT.cloudHill.steps) expect(Math.hypot(f.x - x, f.y - y, f.z - z) - r, at).toBeGreaterThan(WING);
    }
  });

  it('flies without a jump, crosses the front of the hill, and hangs facing the player for one who wants less motion', () => {
    let last = HILL_ROUND.flightAt(0);
    for (let t = 1 / 30; t <= HILL_ROUND.lap + 1 / 30; t += 1 / 30) {
      const f = HILL_ROUND.flightAt(t);
      expect(Math.hypot(f.x - last.x, f.y - last.y, f.z - last.z)).toBeLessThan(0.14);
      expect(Math.abs(Math.atan2(Math.sin(f.yaw - last.yaw), Math.cos(f.yaw - last.yaw)))).toBeLessThan(0.06);
      last = f;
    }
    expect(laps(200).filter((t) => HILL_ROUND.flightAt(t).z > -42).length / 200).toBeGreaterThan(0.3);
    expect(Math.cos(HILL_ROUND.flightAt(HILL_ROUND.parked).yaw)).toBeGreaterThan(0.6);
  });
});
