import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, LinearSRGBColorSpace, RepeatWrapping, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MaterialLibrary, textureUrls } from '../src/island/c/materials';
import { SLOTS } from '../src/island/c/slots';

const fakeLoad = () => vi.fn(async (_url: string) => new Texture());

function meshNamed(slot: string, color?: number, withColorAttr = false): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  if (withColorAttr) g.setAttribute('color', new BufferAttribute(new Float32Array(9), 3));
  const m = new Mesh(g, new MeshStandardMaterial({ name: slot, color: color ?? 0xffffff }));
  m.material.name = slot;
  return m;
}

describe('island C material library', () => {
  it('textureUrls high tier', () => {
    expect(textureUrls('grass', 'high')).toEqual({
      map: '/assets/island-c/materials/grass.webp',
      normalMap: '/assets/island-c/materials/grass_n.webp',
      mr: '/assets/island-c/materials/grass_mr.webp',
    });
  });
  it('textureUrls low tier uses @512 and no normal map', () => {
    const u = textureUrls('grass', 'low');
    expect(u.map.endsWith('grass@512.webp')).toBe(true);
    expect(u.normalMap).toBeUndefined();
  });
  it('apply shares one material per slot and leaves other names alone', () => {
    const lib = new MaterialLibrary(fakeLoad());
    const root = new Group();
    const a = meshNamed('slot:rock', 0xff0000, true);
    const b = meshNamed('slot:rock', 0x00ff00, true);
    const c = meshNamed('flat:roof', 0x0000ff);
    const orig = c.material;
    root.add(a, b, c);
    lib.apply(root);
    expect(a.material).toBe(b.material);
    expect(a.material).toBe(lib.material('rock'));
    expect(c.material).toBe(orig);
  });
  it('material(slot) is stable and has vertexColors on', () => {
    const lib = new MaterialLibrary(fakeLoad());
    expect(lib.material('brick')).toBe(lib.material('brick'));
    expect(lib.material('brick').vertexColors).toBe(true);
  });
  it('meshes without a colour attribute get a shared vertexColors-off instance', () => {
    const lib = new MaterialLibrary(fakeLoad());
    const root = new Group();
    const withC = meshNamed('slot:rock', 0xff0000, true);
    const without1 = meshNamed('slot:rock', 0xff0000, false);
    const without2 = meshNamed('slot:rock', 0xff0000, false);
    root.add(withC, without1, without2);
    lib.apply(root);
    expect((withC.material as MeshStandardMaterial).vertexColors).toBe(true);
    expect((without1.material as MeshStandardMaterial).vertexColors).toBe(false);
    expect(without1.material).toBe(without2.material);
    expect(without1.material).not.toBe(withC.material);
  });
  it('setTier high sets all maps with correct settings; low clears normalMap', async () => {
    const load = fakeLoad();
    const lib = new MaterialLibrary(load);
    const root = new Group();
    const noColor = meshNamed('slot:grass', 0x336622, false);
    root.add(meshNamed('slot:grass', 0x336622, true), noColor);
    lib.apply(root);
    await lib.setTier('high');
    for (const m of [lib.material('grass'), noColor.material as MeshStandardMaterial]) {
      expect(m.map).toBeInstanceOf(Texture);
      expect(m.normalMap).toBeInstanceOf(Texture);
      expect(m.roughnessMap).toBeInstanceOf(Texture);
      expect(m.metalnessMap).toBe(m.roughnessMap);
      expect(m.roughness).toBe(1);
      expect(m.metalness).toBe(1);
      expect(m.map!.colorSpace).toBe(SRGBColorSpace);
      expect(m.normalMap!.colorSpace).toBe(LinearSRGBColorSpace);
      expect(m.roughnessMap!.colorSpace).toBe(LinearSRGBColorSpace);
      expect(m.map!.wrapS).toBe(RepeatWrapping);
      expect(m.map!.wrapT).toBe(RepeatWrapping);
      expect(m.map!.anisotropy).toBe(4);
      expect(m.color.getHex()).toBe(0xffffff);
    }
    await lib.setTier('low');
    expect(lib.material('grass').normalMap).toBeNull();
    expect(lib.material('grass').map).toBeInstanceOf(Texture);
  });
  it('texture failure keeps the flat colour', async () => {
    const load = vi.fn(async (url: string) => {
      if (url.endsWith('rock.webp')) throw new Error('404');
      return new Texture();
    });
    const lib = new MaterialLibrary(load);
    const root = new Group();
    root.add(meshNamed('slot:rock', 0x123456, true));
    lib.apply(root);
    await expect(lib.setTier('high')).resolves.toBeUndefined();
    const m = lib.material('rock');
    expect(m.map).toBeNull();
    expect(m.color.getHex()).toBe(new Color(0x123456).getHex());
    expect(load.mock.calls.filter(([u]) => u.endsWith('/rock.webp'))).toHaveLength(1);
  });
  it('keeps original roughness/metalness when mr fails, factors 1 when it loads', async () => {
    const mk = () => {
      const root = new Group();
      const m = meshNamed('slot:brass', 0xaa8833, true);
      Object.assign(m.material as MeshStandardMaterial, { metalness: 1, roughness: 0.32 });
      root.add(m);
      return root;
    };
    const bad = new MaterialLibrary(async (u) => {
      if (u.endsWith('brass_mr.webp')) throw new Error('404');
      return new Texture();
    });
    bad.apply(mk());
    expect(bad.material('brass').metalness).toBe(1);
    await bad.setTier('high');
    expect(bad.material('brass').roughnessMap).toBeNull();
    expect(bad.material('brass').metalness).toBe(1);
    expect(bad.material('brass').roughness).toBe(0.32);
    const ok = new MaterialLibrary(async () => new Texture());
    ok.apply(mk());
    await ok.setTier('high');
    expect(ok.material('brass').roughnessMap).toBeInstanceOf(Texture);
    expect(ok.material('brass').metalness).toBe(1);
    expect(ok.material('brass').roughness).toBe(1);
  });
  it('covers every slot', () => {
    expect(SLOTS).toHaveLength(10);
  });
});
