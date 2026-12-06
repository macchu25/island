import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MINING_LAYOUT } from '../src/mining/layout';

/**
 * The shipped mining files (apps/web/public/assets/mining), written by art/blender/mining/build.py and pack.mjs:
 * the manifest's numbers, the budget of design 6.5, and the contract the game reads from a mine's file.
 */
const DIR = `${join(__dirname, '../public/assets/mining')}/`;

interface Entry { file: string; tris: number; bytes: number; drawCalls: number; yardTop: number; glows: { kind: string; x: number; y: number; z: number }[]; crates?: { x: number; z: number } }
interface TerrainEntry { file: string; tris: number; bytes: number; drawCalls: number; siteY: Record<string, number> }
const manifest = (): { version: number; files: Record<string, Entry>; terrain?: TerrainEntry } => JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8'));

interface GltfNode { name?: string; translation?: [number, number, number] }
/** The JSON chunk of a .glb. */
function gltf(file: string): { nodes: GltfNode[]; materials: { name: string }[]; images?: unknown[]; extensionsUsed?: string[]; meshes: { primitives: { attributes: Record<string, number>; material: number }[] }[] } {
  const data = readFileSync(`${DIR}${file}`);
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'));
}

describe('shipped mining files', () => {
  it('the manifest lists Mỏ sắt, and every listed mine is a site of the layout with its file on disk', () => {
    const m = manifest();
    expect(m.version).toBe(1);
    expect(Object.keys(m.files)).toContain('iron');
    for (const [id, f] of Object.entries(m.files)) {
      expect(MINING_LAYOUT.sites[id], id).toBeDefined();
      expect(f.file).toBe(`${id}.glb`);
      expect(existsSync(`${DIR}${f.file}`), f.file).toBe(true);
      expect(statSync(`${DIR}${f.file}`).size, f.file).toBe(f.bytes);
    }
  });

  it('every mine is inside the budget: 20,000 triangles, 500 KB, 6 draw calls, a flat yard', () => {
    for (const [id, f] of Object.entries(manifest().files)) {
      expect(f.tris, id).toBeGreaterThan(0);
      expect(f.tris, id).toBeLessThanOrEqual(20_000);
      expect(f.bytes, id).toBeLessThanOrEqual(500_000);
      expect(f.drawCalls, id).toBeLessThanOrEqual(6);
      expect(f.yardTop, id).toBeLessThanOrEqual(0.1);
    }
  });

  it('glows are lanterns or fires only; Mỏ sắt has one lantern per yard, both on the camera side', () => {
    const m = manifest();
    for (const f of Object.values(m.files)) for (const g of f.glows) expect(['lantern', 'fire']).toContain(g.kind);
    const g = m.files.iron!.glows;
    expect(g).toHaveLength(2);
    expect(g.filter((p) => p.x < 0)).toHaveLength(1);
    expect(g.filter((p) => p.x > 0)).toHaveLength(1);
    for (const p of g) expect(p.z).toBeGreaterThan(0);
  });

  it('Mỏ sắt names a crate point on its own ground, in front of the standing monsters and behind the sign', () => {
    const c = manifest().files.iron!.crates!;
    expect(c).toBeDefined();
    const site = MINING_LAYOUT.sites.iron!;
    // The stack is 1.3 wide and 0.7 deep around the point (Sites.tsx).
    expect(Math.hypot(Math.abs(c.x) + 0.65, c.z + 0.35)).toBeLessThan(site.r);
    for (const y of Object.values(site.yards)) expect(c.z - 0.35, 'in front of the standing areas').toBeGreaterThan(y.z + 0.9);
  });

  it('the terrain is inside its budget (40,000 triangles, 1.5 MB) and flat at every site, at the height the layout gives', () => {
    const t = manifest().terrain!;
    expect(t).toBeDefined();
    expect(statSync(`${DIR}${t.file}`).size).toBe(t.bytes);
    expect(t.tris).toBeGreaterThan(10_000);
    expect(t.tris).toBeLessThanOrEqual(40_000);
    expect(t.bytes).toBeLessThanOrEqual(1_500_000);
    expect(t.drawCalls).toBeLessThanOrEqual(8);
    // Measured by the pack on the exported file, not taken from the recipe.
    expect(Object.keys(t.siteY).sort()).toEqual(Object.keys(MINING_LAYOUT.sites).sort());
    for (const [id, y] of Object.entries(t.siteY)) expect(Math.abs(y - MINING_LAYOUT.sites[id]!.y), id).toBeLessThanOrEqual(0.02);
  });

  it('terrain.glb: compressed, no images, the ground mesh carries the tint and the weights of its ground kinds', () => {
    const G = gltf('terrain.glb');
    expect(G.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(G.images ?? []).toHaveLength(0);
    const ground = G.meshes.flatMap((m) => m.primitives).find((p) => G.materials[p.material]!.name === 'look:terrain')!;
    expect(ground).toBeDefined();
    for (const a of ['POSITION', 'NORMAL', 'COLOR_0', 'TEXCOORD_1']) expect(ground.attributes[a], a).toBeDefined();
  });

  it('iron.glb: compressed, no images, slot and glow materials only, and the cart with the two ends of its run', () => {
    const G = gltf('iron.glb');
    expect(G.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(G.images ?? []).toHaveLength(0);
    for (const mat of G.materials) expect(mat.name).toMatch(/^(slot:(rock|timber|brass|sandstone)|glow:(lantern|fire))$/);
    const node = (name: string) => G.nodes.find((n) => n.name === name);
    for (const name of ['iron', 'cart', 'cart-a', 'cart-b']) expect(node(name), name).toBeDefined();
    const a = node('cart-a')!.translation ?? [0, 0, 0];
    const b = node('cart-b')!.translation ?? [0, 0, 0];
    expect(b[0]).toBeCloseTo(a[0], 4);
    expect(b[1]).toBeCloseTo(a[1], 4);
    // The cart runs toward the camera (+z): a model exported with a flipped axis fails here.
    expect(b[2] - a[2]).toBeGreaterThan(2.5);
  });
});
