import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groundHeight } from '../src/mining/manifest';
import { parseIslandCManifest } from '../src/island/c/manifest';
import { LAYOUT } from '../src/island/layout';

const DIR = join(__dirname, '../public/assets/island-c');
const SLOTS = ['cobblestone', 'stone-slabs', 'grass', 'rock', 'brick', 'sandstone', 'brass', 'timber', 'plaster', 'slate-roof'];
const GLOW_KINDS = ['lantern', 'fire', 'lab'];

interface FileEntry {
  file: string;
  tris: number;
  bytes: number;
  drawCalls: number;
  glows: { kind: string; x: number; y: number; z: number }[];
}
interface Manifest {
  version: number;
  slots: string[];
  files: { breeding: FileEntry; metal: FileEntry };
  terrain: FileEntry & {
    plots: Record<string, [number, number, number]>;
    heights: { x0: number; z0: number; step: number; nx: number; nz: number; y: number[] };
  };
  scatter: { file: string; bytes: number; kinds: { name: string; count: number; tris: number }[] };
}
interface GltfJson {
  images?: unknown[];
  accessors: { count: number }[];
  materials?: { name?: string; doubleSided?: boolean }[];
  meshes?: { primitives: { attributes: Record<string, number>; material?: number; indices?: number }[] }[];
  nodes?: {
    name?: string;
    mesh?: number;
    extensions?: { EXT_mesh_gpu_instancing?: { attributes: Record<string, number> } };
  }[];
}

const manifest = (): Manifest => JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8'));

/** The JSON chunk of a .glb (header 12 bytes, then chunk length + type, then the JSON). */
function glbJson(file: string): GltfJson {
  const buf = readFileSync(join(DIR, file));
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

// Reads the SHIPPED manifest and files: version 2 (the terrain recipe, art/blender/home) replaces the corner base.glb.
describe('island C module manifest (shipped, version 2)', () => {
  it('has version 2, the 10 slots in order, the three place files, the terrain and the scatter; the game parses it', () => {
    const m = manifest();
    expect(m.version).toBe(2);
    expect(m.slots).toEqual(SLOTS);
    expect(Object.keys(m.files).sort()).toEqual(['breeding', 'dock', 'metal']);
    expect(m.terrain.file).toBe('terrain.glb');
    expect(m.scatter.file).toBe('scatter.glb');
    expect(existsSync(join(DIR, 'base.glb')), 'the corner base.glb is gone').toBe(false);
    const parsed = parseIslandCManifest(m);
    expect(parsed).not.toBeNull();
    expect(parsed!.terrain.heights).not.toBeNull();
    expect(parsed!.terrain.walk.length).toBeGreaterThanOrEqual(2);
  });

  it('places all 13 plots where the layout puts them, and its height grid covers the island and agrees with every plot height', () => {
    const { terrain } = manifest();
    const plots = [...Object.entries(LAYOUT.buildings), ...Object.entries(LAYOUT.habitats)];
    expect(Object.keys(terrain.plots).sort()).toEqual(plots.map(([id]) => id).sort());
    for (const [id, p] of plots) expect(terrain.plots[id], id).toEqual([p.x, p.y, p.z]);
    const h = terrain.heights;
    const { cx, cz, rx, rz } = LAYOUT.island;
    expect(h.step).toBe(2);
    expect(h.y).toHaveLength(h.nx * h.nz);
    expect(h.x0).toBeLessThanOrEqual(cx - rx);
    expect(h.z0).toBeLessThanOrEqual(cz - rz);
    expect(h.x0 + (h.nx - 1) * h.step).toBeGreaterThanOrEqual(cx + rx);
    expect(h.z0 + (h.nz - 1) * h.step).toBeGreaterThanOrEqual(cz + rz);
    // The camera's target rests on the grid: at a plot centre that is about the plot's height (the grid is 2 apart, so a
    // corner of the cell around a small plot's centre can lie on its slope: 0.3 of room).
    const ground = groundHeight(h);
    for (const [id, p] of plots) expect(Math.abs(ground(p.x, p.z) - p.y), id).toBeLessThanOrEqual(0.3);
  });

  it('lists real files with their exact byte size', () => {
    const m = manifest();
    for (const f of [...Object.values(m.files), m.terrain, m.scatter]) {
      expect(existsSync(join(DIR, f.file)), f.file).toBe(true);
      expect(statSync(join(DIR, f.file)).size, f.file).toBe(f.bytes);
    }
  });

  it('states the triangles and draw calls each file really holds', () => {
    const { files, terrain } = manifest();
    for (const f of [...Object.values(files), terrain]) {
      const g = glbJson(f.file);
      let prims = 0;
      let tris = 0;
      for (const mesh of g.meshes ?? []) {
        for (const pr of mesh.primitives) {
          prims += 1;
          const ai = pr.indices ?? pr.attributes.POSITION;
          tris += (g.accessors[ai as number]?.count ?? NaN) / 3;
        }
      }
      expect(prims, `${f.file} primitives`).toBe(f.drawCalls);
      expect(tris, `${f.file} triangles`).toBe(f.tris);
    }
  });

  it('keeps every file inside its budget', () => {
    const { files, scatter } = manifest();
    for (const key of ['breeding', 'metal'] as const) {
      expect(files[key].tris, key).toBeLessThanOrEqual(20000);
      expect(files[key].bytes, key).toBeLessThanOrEqual(500_000);
      expect(files[key].drawCalls, key).toBeLessThanOrEqual(6);
    }
    expect(scatter.bytes).toBeGreaterThan(0);
  });

  it('uses only the three glow kinds', () => {
    const m = manifest();
    for (const f of [...Object.values(m.files), m.terrain]) {
      for (const g of f.glows) expect(GLOW_KINDS).toContain(g.kind);
    }
  });

  it('has the four texture files for every slot, 4.5 MB at most in total', () => {
    let total = 0;
    for (const slot of SLOTS) {
      for (const name of [`${slot}.webp`, `${slot}@512.webp`, `${slot}_n.webp`, `${slot}_mr.webp`]) {
        const p = join(DIR, 'materials', name);
        expect(existsSync(p), name).toBe(true);
        total += statSync(p).size;
      }
    }
    expect(total).toBeLessThanOrEqual(4_500_000);
  });

  it('geometry files embed no image and name every material by the naming rule', () => {
    const m = manifest();
    // `look:terrain` is the ground the mining terrain material draws (terrainMaterial.ts).
    const rule = /^(slot:(cobblestone|stone-slabs|grass|rock|brick|sandstone|brass|timber|plaster|slate-roof)|flat:[a-z0-9_-]+|glass|water|look:terrain|glow:(lantern|fire|lab))$/;
    for (const f of [...Object.values(m.files), m.terrain, m.scatter]) {
      const g = glbJson(f.file);
      expect(g.images ?? [], f.file).toEqual([]);
      for (const mat of g.materials ?? []) expect(mat.name ?? '', f.file).toMatch(rule);
      // textured slots need UVs, or the shared textures cannot be applied
      for (const mesh of g.meshes ?? []) {
        for (const pr of mesh.primitives) {
          const name = pr.material === undefined ? '' : g.materials?.[pr.material]?.name ?? '';
          if (name.startsWith('slot:')) expect(pr.attributes.TEXCOORD_0, `${f.file} ${name}`).toBeDefined();
        }
      }
    }
  });

  it('exports only thin geometry double-sided (closed solids and ground seen from above are single-sided)', () => {
    const m = manifest();
    const two = (file: string) => (glbJson(file).materials ?? []).filter((x) => x.doubleSided).map((x) => x.name).sort();
    for (const f of Object.values(m.files)) expect(two(f.file), f.file).toEqual([]);
    // The ground and the water are surfaces seen from above (the recipe culls their back faces).
    for (const name of ['look:terrain', 'water']) expect(two(m.terrain.file), m.terrain.file).not.toContain(name);
    // Tufts and flower petals are single triangles; pines, bushes and moss share slot:grass with the tufts.
    for (const name of two(m.scatter.file)) expect(['flat:flowers', 'slot:grass']).toContain(name);
  });

  it('the terrain ground carries what the mining terrain material reads: ground weights (second UV set) and the tint (vertex colour)', () => {
    const g = glbJson(manifest().terrain.file);
    const ground = (g.meshes ?? []).flatMap((mesh) => mesh.primitives).filter((pr) => pr.material !== undefined && g.materials?.[pr.material]?.name === 'look:terrain');
    expect(ground.length).toBeGreaterThan(0);
    for (const pr of ground) {
      expect(pr.attributes.TEXCOORD_1, 'ground weights').toBeDefined();
      expect(pr.attributes.COLOR_0, 'tint').toBeDefined();
    }
  });

  it('stores each scatter kind as one instanced node', () => {
    const { scatter } = manifest();
    const g = glbJson(scatter.file);
    const instanced = (g.nodes ?? []).filter((n) => n.extensions?.EXT_mesh_gpu_instancing);
    expect(scatter.kinds.length).toBeGreaterThan(0);
    expect(instanced.length).toBe(scatter.kinds.length);
    expect(instanced.map((n) => n.name).sort()).toEqual(scatter.kinds.map((k) => k.name).sort());
    for (const k of scatter.kinds) {
      expect(k.count, k.name).toBeGreaterThan(1);
      const node = instanced.find((n) => n.name === k.name);
      const t = node?.extensions?.EXT_mesh_gpu_instancing?.attributes.TRANSLATION;
      expect(t, `${k.name} TRANSLATION`).toBeDefined();
      expect(g.accessors[t as number]?.count, `${k.name} instances`).toBe(k.count);
    }
  });
});
