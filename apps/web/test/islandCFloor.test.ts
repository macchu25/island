import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/island/layout';

// Floor contract (design 4): a habitat floor is flat with its top at y = 0.025 in the file's own space (the scene puts
// the file at its plot's ground height `y`, so the floor is at y + 0.025 in the world); inside 0.8 x r of the plot centre
// nothing is taller than 0.1 above it. Checked on the shipped, meshopt-compressed place file of the metal habitat.
const FILE = join(__dirname, '../public/assets/island-c/metal.glb');
const FLOOR_TOP = 0.025;
const MAX_ABOVE_FLOOR = 0.1;
const R = LAYOUT.habitats.metal.r;

type V3 = [number, number, number];
interface Tri { a: V3; b: V3; c: V3; material: string }

/** Every triangle of the file in file space (place files are plot-centred), node transforms and quantization applied. */
function triangles(doc: Document): Tri[] {
  const out: Tri[] = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    const world = (p: number[]): V3 => [
      m[0] * p[0]! + m[4] * p[1]! + m[8] * p[2]! + m[12],
      m[1] * p[0]! + m[5] * p[1]! + m[9] * p[2]! + m[13],
      m[2] * p[0]! + m[6] * p[1]! + m[10] * p[2]! + m[14],
    ];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!;
      const idx = prim.getIndices();
      const n = idx ? idx.getCount() : pos.getCount();
      const at = (i: number) => world(pos.getElement(idx ? idx.getScalar(i) : i, []));
      const material = prim.getMaterial()?.getName() ?? '';
      for (let i = 0; i + 2 < n; i += 3) out.push({ a: at(i), b: at(i + 1), c: at(i + 2), material });
    }
  }
  return out;
}

/** Highest surface y over the ground point (x, z), or null when no triangle covers it. */
function surfaceY(tris: Tri[], x: number, z: number): number | null {
  let top: number | null = null;
  for (const { a, b, c } of tris) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-12) continue; // vertical triangle: no area seen from above
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    const w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    const y = u * a[1] + v * b[1] + w * c[1];
    if (top === null || y > top) top = y;
  }
  return top;
}

describe('island C metal habitat floor contract (shipped metal.glb)', () => {
  let tris: Tri[] = [];
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    tris = triangles(await io.read(FILE));
  });

  it('decodes the file', () => {
    expect(tris.length).toBe(7632);
    expect(tris.some((t) => t.material === 'slot:stone-slabs')).toBe(true);
  });

  it('the floor top is at 0.025 +- 0.005', () => {
    const slabs = tris.filter((t) => t.material === 'slot:stone-slabs');
    const top = Math.max(...slabs.flatMap((t) => [t.a[1], t.b[1], t.c[1]]));
    expect(Math.abs(top - FLOOR_TOP)).toBeLessThanOrEqual(0.005);
    // The plot centre stands on that floor.
    const centre = surfaceY(tris, 0, 0);
    expect(centre).not.toBeNull();
    expect(Math.abs(centre! - FLOOR_TOP)).toBeLessThanOrEqual(0.005);
  });

  it('inside 0.8 x r no vertex is higher than 0.1 above the floor top', () => {
    const all = tris.flatMap((t) => [t.a, t.b, t.c]);
    const inside = all.filter((p) => Math.hypot(p[0], p[2]) < 0.8 * R);
    // The floor cap is one polygon fanned from its rim, so today no vertex lies inside 0.8 x r and this check
    // passes on an empty list; the sampled-surface test below is the one that covers the inside. The rim itself
    // must be there, or the radius maths above is wrong.
    expect(all.filter((p) => Math.abs(Math.hypot(p[0], p[2]) - R) < 0.01).length, 'floor rim vertices at r').toBeGreaterThan(0);
    expect(Math.max(FLOOR_TOP, ...inside.map((p) => p[1]))).toBeLessThanOrEqual(FLOOR_TOP + MAX_ABOVE_FLOOR);
  });

  it('inside 0.8 x r no surface is higher than 0.1 above the floor top (sampled every 0.25)', () => {
    let samples = 0;
    for (let x = -0.8 * R; x <= 0.8 * R; x += 0.25) {
      for (let z = -0.8 * R; z <= 0.8 * R; z += 0.25) {
        if (Math.hypot(x, z) >= 0.8 * R) continue;
        const y = surfaceY(tris, x, z);
        expect(y, `floor under (${x.toFixed(2)}, ${z.toFixed(2)})`).not.toBeNull();
        expect(y!, `(${x.toFixed(2)}, ${z.toFixed(2)})`).toBeLessThanOrEqual(FLOOR_TOP + MAX_ABOVE_FLOOR);
        samples += 1;
      }
    }
    expect(samples).toBeGreaterThan(500);
  });
});
