import { BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, LinearSRGBColorSpace, RepeatWrapping, Texture, type Side } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MaterialLibrary, textureUrls } from '../src/island/c/materials';
import { SLOTS } from '../src/island/c/slots';

const fakeLoad = () => vi.fn(async (_url: string) => new Texture());

function meshNamed(slot: string, color?: number, withColorAttr = false, side: Side = FrontSide, tangent = false): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  if (withColorAttr) g.setAttribute('color', new BufferAttribute(new Float32Array(9), 3));
  if (tangent) g.setAttribute('tangent', new BufferAttribute(new Float32Array(12), 4));
  const m = new Mesh(g, new MeshStandardMaterial({ name: slot, color: color ?? 0xffffff, side }));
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
  it('level 2 set: 1024 colour maps without normal maps; a held apply waits for its gate', async () => {
    expect(textureUrls('grass', 'high', false)).toEqual({ map: '/assets/island-c/materials/grass.webp', mr: '/assets/island-c/materials/grass_mr.webp' });
    const load = fakeLoad();
    const lib = new MaterialLibrary(load);
    const root = new Group();
    root.add(meshNamed('slot:grass', 0x336622, true));
    lib.apply(root);
    await lib.setTier('high', { normalMaps: false });
    expect(lib.material('grass').map).toBeInstanceOf(Texture);
    expect(lib.material('grass').normalMap).toBeNull();
    expect(load.mock.calls.some(([u]) => u.endsWith('_n.webp'))).toBe(false);
    let open: () => void = () => {};
    const gate = new Promise<void>((res) => (open = res));
    let done = false;
    void lib.setTier('high', { beforeApply: () => gate }).then(() => (done = true));
    await new Promise((res) => setTimeout(res, 10));
    expect(done).toBe(false);
    expect(lib.material('grass').normalMap, 'not applied while the gate is closed').toBeNull();
    open();
    await vi.waitFor(() => expect(done).toBe(true));
    expect(lib.material('grass').normalMap).toBeInstanceOf(Texture);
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
    // Counted for the readout: one texture of the active tier is missing.
    expect(lib.failedTextures).toBe(1);
    await lib.setTier('low');
    expect(lib.failedTextures).toBe(0);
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
  it('slot textures are not flipped: glTF UVs expect flipY false', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    lib.apply(new Group().add(meshNamed('slot:brick', 0x884422, true)));
    await lib.setTier('high');
    const m = lib.material('brick');
    for (const t of [m.map, m.normalMap, m.roughnessMap]) {
      expect(t).toBeInstanceOf(Texture);
      expect(t!.flipY).toBe(false);
    }
  });
  it('normal map green follows GLTFLoader: normalScale.y is -1 without a tangent attribute', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    const plain = meshNamed('slot:brick', 0x884422, true);
    const tangent = meshNamed('slot:brick', 0x884422, true, FrontSide, true);
    lib.apply(new Group().add(plain, tangent));
    await lib.setTier('high');
    const a = plain.material as MeshStandardMaterial;
    const b = tangent.material as MeshStandardMaterial;
    expect(a).not.toBe(b);
    expect([a.normalScale.x, a.normalScale.y]).toEqual([1, -1]);
    expect([b.normalScale.x, b.normalScale.y]).toEqual([1, 1]);
    expect(b.normalMap).toBe(a.normalMap);
  });
  it('side follows the exported material: one shared instance per (slot, colour, side)', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    const one = meshNamed('slot:rock', 0x777777, true, FrontSide);
    const two = meshNamed('slot:rock', 0x777777, true, DoubleSide);
    const two2 = meshNamed('slot:rock', 0x777777, true, DoubleSide);
    const twoNoColor = meshNamed('slot:rock', 0x777777, false, DoubleSide);
    lib.apply(new Group().add(one, two, two2, twoNoColor));
    const mat = (m: Mesh) => m.material as MeshStandardMaterial;
    expect(mat(one).side).toBe(FrontSide);
    expect(mat(two).side).toBe(DoubleSide);
    expect(mat(two)).toBe(mat(two2));
    expect(mat(two)).not.toBe(mat(one));
    expect(mat(twoNoColor).side).toBe(DoubleSide);
    expect(mat(twoNoColor).vertexColors).toBe(false);
    await lib.setTier('high');
    // Every variant gets the tier's maps, also one created after setTier.
    for (const m of [one, two, twoNoColor]) expect(mat(m).map).toBe(lib.material('rock').map);
    const late = meshNamed('slot:rock', 0x777777, false, FrontSide);
    lib.apply(new Group().add(late));
    expect(mat(late).map).toBe(lib.material('rock').map);
    expect(mat(late).normalMap).toBe(lib.material('rock').normalMap);
    expect(mat(late).roughness).toBe(1);
    expect(mat(late).color.getHex()).toBe(0xffffff);
    expect(mat(late).normalScale.y).toBe(-1);
    await lib.setTier('low');
    for (const m of [one, two, twoNoColor, late]) expect(mat(m).normalMap, 'low tier drops normal maps').toBeNull();
  });
  it('covers every slot', () => {
    expect(SLOTS).toHaveLength(10);
  });
});
