import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * The shipped ground of the home island (apps/web/public/assets/island-c), written by art/blender/home/terrain.py
 * and art/blender/home/pack.mjs, pinned against the layout (apps/web/src/island/layout.json, read as a file) and the
 * budgets: manifest version 2, the 13 plots, the coarse height grid, the mountains at the back, the walk, the bytes.
 */
const DIR = join(__dirname, '../public/assets/island-c');
const LAYOUT_FILE = join(__dirname, '../src/island/layout.json');

type V3 = [number, number, number];
interface Plot { x: number; y: number; z: number; r: number }
interface Layout { island: { cx: number; cz: number; rx: number; rz: number }; buildings: Record<string, Plot>; habitats: Record<string, Plot> }
interface Grid { x0: number; z0: number; step: number; nx: number; nz: number; y: number[] }
interface Manifest {
  version: number;
  slots: string[];
  files: Record<string, { file: string; tris: number; bytes: number; drawCalls: number }>;
  terrain: {
    file: string; tris: number; bytes: number; drawCalls: number; glows: { kind: string; x: number; y: number; z: number }[];
    plots: Record<string, V3>; heights: Grid; walk: V3[];
    river: { top: number; mouth: number }; bridges: { count: number; clearWidth: number; at: number[][] };
    wheels?: { x: number; y: number; z: number; yaw: number; r: number; speed: number; water: number }[];
    water?: Record<string, string>;
  };
  scatter: { file: string; bytes: number; kinds: { name: string; count: number; tris: number }[] };
}

const layout: Layout = JSON.parse(readFileSync(LAYOUT_FILE, 'utf8'));
const manifest: Manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'));
const plots: Record<string, Plot> = { ...layout.buildings, ...layout.habitats };

/** Bilinear height of the grid at (x, z), the way the game's camera reads it. */
function gridHeight(g: Grid, x: number, z: number): number {
  const fx = (x - g.x0) / g.step;
  const fz = (z - g.z0) / g.step;
  const i = Math.min(Math.floor(fx), g.nx - 2);
  const j = Math.min(Math.floor(fz), g.nz - 2);
  const u = fx - i;
  const v = fz - j;
  const at = (a: number, b: number) => g.y[b * g.nx + a]!;
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** The JSON chunk of a .glb. */
function gltf(file: string): { meshes: { primitives: unknown[] }[]; extensionsUsed?: string[]; images?: unknown[] } {
  const data = readFileSync(join(DIR, file));
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'));
}

describe('shipped home island ground (island-c)', () => {
  it('manifest version 2: slots, files.breeding and files.metal kept, files.base and base.glb gone, terrain and scatter listed', () => {
    expect(manifest.version).toBe(2);
    expect(manifest.slots.length).toBeGreaterThan(0);
    expect(Object.keys(manifest.files)).toEqual(expect.arrayContaining(['breeding', 'metal']));
    expect(manifest.files).not.toHaveProperty('base');
    expect(manifest.files.breeding!.file).toBe('breeding.glb');
    expect(manifest.files.metal!.file).toBe('metal.glb');
    expect(existsSync(join(DIR, 'base.glb'))).toBe(false);
    expect(manifest.terrain.file).toBe('terrain.glb');
    expect(manifest.scatter.file).toBe('scatter.glb');
    for (const k of ['file', 'tris', 'bytes', 'drawCalls', 'glows', 'plots', 'heights', 'walk']) expect(manifest.terrain).toHaveProperty(k);
    for (const k of ['file', 'bytes', 'kinds']) expect(manifest.scatter).toHaveProperty(k);
    for (const g of manifest.terrain.glows) {
      expect(g.kind).toBe('lantern');
      expect([g.x, g.y, g.z].every(Number.isFinite)).toBe(true);
    }
  });

  it('terrain.plots holds all 13 plots of the layout at their x, y, z', () => {
    expect(Object.keys(manifest.terrain.plots).sort()).toEqual(Object.keys(plots).sort());
    expect(Object.keys(plots)).toHaveLength(13);
    for (const [id, p] of Object.entries(plots)) expect(manifest.terrain.plots[id]).toEqual([p.x, p.y, p.z]);
  });

  it('the height grid is within 0.1 of every plot\'s y at its centre', () => {
    const g = manifest.terrain.heights;
    expect(g.step).toBe(2);
    expect(g.y).toHaveLength(g.nx * g.nz);
    for (const [id, p] of Object.entries(plots)) {
      expect(Math.abs(gridHeight(g, p.x, p.z) - p.y), id).toBeLessThanOrEqual(0.1);
    }
  });

  it('the highest point of the grid is at least 12 and stands in the back half of the island', () => {
    const g = manifest.terrain.heights;
    let top = -Infinity;
    let at = -1;
    g.y.forEach((y, k) => {
      if (y > top) {
        top = y;
        at = k;
      }
    });
    expect(top).toBeGreaterThanOrEqual(12);
    const z = g.z0 + Math.floor(at / g.nx) * g.step;
    expect(z).toBeLessThan(layout.island.cz);
  });

  it('the walk is a closed route of at least 150 units, points about 1 apart', () => {
    const w = manifest.terrain.walk;
    expect(w.length).toBeGreaterThan(100);
    let length = 0;
    w.forEach(([x, y, z], i) => {
      expect([x, y, z].every(Number.isFinite)).toBe(true);
      const [nx, , nz] = w[(i + 1) % w.length]!;
      const step = Math.hypot(nx - x, nz - z);
      expect(step).toBeLessThan(1.6);
      length += step;
    });
    expect(length).toBeGreaterThanOrEqual(150);
    expect(Math.hypot(w[0]![0] - w[w.length - 1]![0], w[0]![2] - w[w.length - 1]![2])).toBeLessThanOrEqual(1.5);
  });

  it('five water wheels, each with its paddles in water: the axle above the water, the rim below it', () => {
    const wheels = manifest.terrain.wheels ?? [];
    expect(wheels).toHaveLength(5);
    for (const w of wheels) {
      expect(w.r).toBeGreaterThanOrEqual(0.3);
      expect(w.r).toBeLessThanOrEqual(4);
      expect(w.speed).toBeGreaterThan(0);
      expect(w.water).toBeLessThan(w.y);
      expect(w.water).toBeGreaterThan(w.y - w.r);
    }
    expect(manifest.terrain.water).toEqual({ river: 'water', falls: 'water' });
  });

  it('three bridges at least 2.2 clear, and the river runs down to the sea', () => {
    expect(manifest.terrain.bridges.count).toBe(3);
    expect(manifest.terrain.bridges.clearWidth).toBeGreaterThanOrEqual(2.2);
    expect(manifest.terrain.river.top).toBeGreaterThan(manifest.terrain.river.mouth);
    // The water mesh ends at the shoreline, just above the sea (-1.25): the sea plane fills the bed from there.
    expect(manifest.terrain.river.mouth).toBeLessThanOrEqual(-1.0);
    expect(manifest.terrain.river.mouth).toBeGreaterThan(-1.25);
  });

  it('files on disk match the manifest and stay in budget', () => {
    const t = statSync(join(DIR, 'terrain.glb')).size;
    const s = statSync(join(DIR, 'scatter.glb')).size;
    expect(manifest.terrain.bytes).toBe(t);
    expect(manifest.scatter.bytes).toBe(s);
    expect(t).toBeLessThanOrEqual(3_200_000); // round 5 land levels budget
    expect(s).toBeLessThanOrEqual(700_000);
    expect(manifest.terrain.tris).toBeLessThanOrEqual(240_000);
    expect(manifest.terrain.drawCalls).toBeLessThanOrEqual(12);
    expect(manifest.scatter.kinds.length).toBeLessThanOrEqual(24);
    expect(manifest.scatter.kinds.reduce((n, k) => n + k.count, 0)).toBeLessThanOrEqual(9500);
    expect(manifest.scatter.kinds.reduce((n, k) => n + k.count * k.tris, 0)).toBeLessThanOrEqual(750_000);
    const tg = gltf('terrain.glb');
    expect(tg.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(tg.images ?? []).toHaveLength(0);
    expect(tg.meshes.reduce((n, m) => n + m.primitives.length, 0)).toBe(manifest.terrain.drawCalls);
    const sg = gltf('scatter.glb');
    expect(sg.extensionsUsed).toContain('EXT_mesh_gpu_instancing');
  });
});

describe('the shipped river runs downhill', () => {
  // [x, y, z, v] of the moving water (u in 0..1; still water has u = 2). The scene moves the pattern towards larger v.
  const water: [number, number, number, number][] = [];
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.read(join(DIR, manifest.terrain.file));
    for (const node of doc.getRoot().listNodes()) {
      const m = node.getWorldMatrix();
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        if (prim.getMaterial()?.getName() !== manifest.terrain.water?.river) continue;
        const pos = prim.getAttribute('POSITION')!;
        const uv = prim.getAttribute('TEXCOORD_0')!;
        for (let i = 0; i < pos.getCount(); i++) {
          const [px, py, pz] = pos.getElement(i, [0, 0, 0]) as V3;
          const [u, v] = uv.getElement(i, [0, 0]) as [number, number];
          if (u < -0.01 || u > 1.01) continue;
          const at = (r: number) => m[r]! * px + m[r + 4]! * py + m[r + 8]! * pz + m[r + 12]!;
          water.push([at(0), at(1), at(2), v]);
        }
      }
    }
    water.sort((a, b) => a[3] - b[3]);
  });

  it('the surface falls as the flow coordinate grows, from the waterfall to the sea', () => {
    expect(water.length).toBeGreaterThan(500);
    const n = 24;
    const mean = (k: number) => {
      const part = water.slice(Math.floor((k * water.length) / n), Math.floor(((k + 1) * water.length) / n));
      return part.reduce((sum, p) => sum + p[1], 0) / part.length;
    };
    for (let k = 1; k < n; k++) expect(mean(k), `part ${k} of ${n}`).toBeLessThanOrEqual(mean(k - 1) + 0.05);
    expect(mean(0) - mean(n - 1)).toBeGreaterThan(15);
  });

  it('the lowest paddles of every wheel move with the water', () => {
    for (const w of manifest.terrain.wheels ?? []) {
      const near = water.filter(([x, y, z]) => Math.hypot(x - w.x, z - w.z) < 4 && Math.abs(y - w.water) < 0.3);
      expect(near.length, `water at the wheel (${w.x}, ${w.z})`).toBeGreaterThan(4);
      const [a, b] = [near[0]!, near[near.length - 1]!];
      expect(Math.cos(w.yaw) * (b[0] - a[0]) - Math.sin(w.yaw) * (b[2] - a[2]), `wheel at (${w.x}, ${w.z})`).toBeGreaterThan(0);
    }
  });
});
