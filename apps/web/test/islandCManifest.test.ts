import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
  files: { base: FileEntry; breeding: FileEntry; metal: FileEntry };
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

describe('island C module manifest', () => {
  it('has version 1, the 10 slots in order and the three files', () => {
    const m = manifest();
    expect(m.version).toBe(1);
    expect(m.slots).toEqual(SLOTS);
    expect(Object.keys(m.files).sort()).toEqual(['base', 'breeding', 'metal']);
  });

  it('lists real files with their exact byte size', () => {
    const m = manifest();
    for (const f of [...Object.values(m.files), m.scatter]) {
      expect(existsSync(join(DIR, f.file)), f.file).toBe(true);
      expect(statSync(join(DIR, f.file)).size, f.file).toBe(f.bytes);
    }
  });

  it('states the triangles and draw calls each file really holds', () => {
    const { files } = manifest();
    for (const f of Object.values(files)) {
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
    expect(files.base.tris).toBeLessThanOrEqual(30000);
    expect(files.base.bytes).toBeLessThanOrEqual(1_500_000);
    expect(scatter.bytes).toBeLessThanOrEqual(300_000);
  });

  it('uses only the three glow kinds', () => {
    for (const f of Object.values(manifest().files)) {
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
    const rule = /^(slot:(cobblestone|stone-slabs|grass|rock|brick|sandstone|brass|timber|plaster|slate-roof)|flat:[a-z0-9_-]+|glass|water|glow:(lantern|fire|lab))$/;
    for (const f of [...Object.values(m.files), m.scatter]) {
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
    // Tufts and flower petals are single triangles; pines, bushes and moss share slot:grass with the tufts.
    expect(two(m.scatter.file)).toEqual(['flat:flowers', 'slot:grass']);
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
