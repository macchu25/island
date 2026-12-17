import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUDS_FILE } from '../src/cloud/HillClouds';
import { ISLETS_FILE } from '../src/cloud/HillScenery';
import { cloudsFor, HILL_CLOUDS, rideHeight, RIDES } from '../src/cloud/hill';
import { LAYOUT } from '../src/island/layout';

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

  it('the file holds every node the game moves, only shared island materials, and stays small', () => {
    const g = glb(ISLETS_FILE);
    const names = g.nodes.map((n) => n.name);
    for (const n of [...Object.keys(RIDES), 'steps', 'sails']) expect(names, n).toContain(n);
    for (const m of g.materials) expect(m.name).toMatch(/^slot:/);
    const prims = g.meshes.flatMap((m) => m.primitives);
    expect(prims.length).toBeLessThanOrEqual(16);
    expect(prims.reduce((s, p) => s + g.accessors[p.indices]!.count / 3, 0)).toBeLessThanOrEqual(11_000);
    expect(statSync(join(DIR, ISLETS_FILE)).size).toBeLessThanOrEqual(240_000);
  });

  it('the cloud pictures are there and stay small', () => {
    expect(existsSync(join(DIR, CLOUDS_FILE))).toBe(true);
    expect(statSync(join(DIR, CLOUDS_FILE)).size).toBeLessThanOrEqual(200_000);
  });
});
