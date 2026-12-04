import { BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, LinearSRGBColorSpace, RepeatWrapping, Texture, type Side } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BITMAP_OPTIONS, defaultTextureLoad, FLAT_NORMAL, imageBitmapsUsable, MaterialLibrary, RETIRE_DELAY_STEPS, textureUrls, WHITE_MAP, WHITE_MR } from '../src/island/c/materials';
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
  it('setTier high sets all maps with correct settings; low puts the flat normal in', async () => {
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
    expect(lib.material('grass').normalMap, 'never null: same shader program').toBe(FLAT_NORMAL);
    expect(lib.material('grass').map).toBeInstanceOf(Texture);
  });
  it('a slot material has every map from the start: placeholders until its set loads', () => {
    const lib = new MaterialLibrary(fakeLoad());
    const m = lib.material('rock');
    expect([m.map, m.normalMap, m.roughnessMap, m.metalnessMap]).toEqual([WHITE_MAP, FLAT_NORMAL, WHITE_MR, WHITE_MR]);
    expect(Array.from(FLAT_NORMAL.image.data as Uint8Array)).toEqual([128, 128, 255, 255]);
    expect([FLAT_NORMAL.image.width, FLAT_NORMAL.image.height]).toEqual([1, 1]);
  });
  it('level 2 set: 1024 colour maps without normal map files (the flat normal instead)', async () => {
    expect(textureUrls('grass', 'high', false)).toEqual({ map: '/assets/island-c/materials/grass.webp', mr: '/assets/island-c/materials/grass_mr.webp' });
    const load = fakeLoad();
    const lib = new MaterialLibrary(load);
    const root = new Group();
    root.add(meshNamed('slot:grass', 0x336622, true));
    lib.apply(root);
    await lib.setTier('high', { normalMaps: false });
    expect(lib.material('grass').map).toBeInstanceOf(Texture);
    expect(lib.material('grass').normalMap).toBe(FLAT_NORMAL);
    expect(load.mock.calls.some(([u]) => u.endsWith('_n.webp'))).toBe(false);
    await lib.setTier('high');
    expect(lib.material('grass').normalMap).not.toBe(FLAT_NORMAL);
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
    expect(m.map, 'the white placeholder: map x colour = the flat colour').toBe(WHITE_MAP);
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
    expect(bad.material('brass').roughnessMap).toBe(WHITE_MR);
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
    for (const m of [one, two, twoNoColor, late]) expect(mat(m).normalMap, 'low tier: the flat normal').toBe(FLAT_NORMAL);
  });
  it('ImageBitmap path: decode off the main thread, rows kept as stored (no flipY), no premultiplied alpha', async () => {
    // three.js ignores Texture.flipY for an ImageBitmap: the orientation is decided by the createImageBitmap options.
    expect(BITMAP_OPTIONS).not.toHaveProperty('imageOrientation');
    expect(imageBitmapsUsable('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe(false); // jsdom: no createImageBitmap
    const bitmap = { width: 4, height: 4, close: vi.fn() };
    const create = vi.fn(async (_blob: Blob, _opts?: ImageBitmapOptions) => bitmap);
    vi.stubGlobal('createImageBitmap', create);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))));
    try {
      expect(imageBitmapsUsable('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe(true);
      expect(imageBitmapsUsable('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Safari/605.1.15')).toBe(false);
      expect(imageBitmapsUsable('Mozilla/5.0 (Windows NT 10.0; rv:97.0) Gecko/20100101 Firefox/97.0')).toBe(false);
      const lib = new MaterialLibrary(defaultTextureLoad());
      lib.apply(new Group().add(meshNamed('slot:brick', 0x884422, true)));
      await lib.setTier('high');
      expect(create).toHaveBeenCalled();
      for (const [, opts] of create.mock.calls) {
        expect(opts?.imageOrientation).not.toBe('flipY');
        expect(opts?.premultiplyAlpha).toBe('none');
        expect(opts?.colorSpaceConversion).toBe('none');
      }
      const m = lib.material('brick');
      expect(m.map!.image).toBe(bitmap);
      expect(m.map!.version, 'marked for upload').toBeGreaterThan(0);
      expect(m.map!.flipY).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('a later set is uploaded one texture per frame and switched in only when all of it is on the GPU; old textures go later, one per frame', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    const variants = [meshNamed('slot:grass', 0x336622, true), meshNamed('slot:grass', 0x336622, false), meshNamed('slot:rock', 0x777777, true, DoubleSide)];
    lib.apply(new Group().add(...variants));
    const mats = () => [...new Set([...SLOTS.map((s) => lib.material(s)), ...variants.map((v) => v.material as MeshStandardMaterial)])];
    await lib.setTier('low'); // the first set: at once (the load queue waits for it)
    const low = new Set(mats().flatMap((m) => [m.map, m.roughnessMap]));
    let frame = 0;
    const perFrame = new Map<number, number>();
    const uploaded = new Set<Texture>();
    lib.attach({
      initTexture: (t) => {
        perFrame.set(frame, (perFrame.get(frame) ?? 0) + 1);
        uploaded.add(t);
      },
    });
    const disposed: Texture[] = [];
    for (const t of low) t?.addEventListener('dispose', () => disposed.push(t));
    let done = false;
    void lib.setTier('high').then(() => (done = true));
    await new Promise((res) => setTimeout(res, 0));
    const seen = (m: MeshStandardMaterial) => [m.map, m.normalMap, m.roughnessMap].filter((t) => t !== WHITE_MAP && t !== FLAT_NORMAL && t !== WHITE_MR);
    let switchFrame = -1;
    for (frame = 1; frame <= 80; frame++) {
      lib.step();
      await Promise.resolve();
      // Every material only ever holds textures that were initialised (or the first set's, or placeholders).
      for (const m of mats()) for (const t of seen(m)) expect(uploaded.has(t!) || low.has(t), `frame ${frame}`).toBe(true);
      if (switchFrame < 0 && lib.material('grass').normalMap !== FLAT_NORMAL) switchFrame = frame;
    }
    expect(done).toBe(true);
    expect(Math.max(...perFrame.values()), 'never more than one initTexture per frame').toBe(1);
    // 10 slots x (1024 colour, normal, roughness-metalness): 30 textures. The roughness-metalness maps are the low set's
    // (shared files): the first set was switched in at once, so they are initialised too (a no-op upload in three.js).
    expect(uploaded.size).toBe(30);
    expect(switchFrame, 'the switch comes in the frame after the last upload').toBe(31);
    for (const m of mats()) expect(seen(m).every((t) => uploaded.has(t!) || !low.has(t) || m.roughnessMap === t)).toBe(true);
    // The 10 low colour maps are retired from RETIRE_DELAY_STEPS frames after the switch, one per frame; the shared maps stay.
    expect(disposed).toHaveLength(10);
    expect(disposed.every((t) => !mats().some((m) => m.roughnessMap === t))).toBe(true);
  });
  it('a retired texture is disposed one per frame, starting RETIRE_DELAY_STEPS frames after the switch', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    lib.apply(new Group().add(meshNamed('slot:grass', 0x336622, true)));
    await lib.setTier('low');
    const lowMaps = SLOTS.map((s) => lib.material(s).map!);
    lib.attach({ initTexture: () => {} });
    const disposedAt: number[] = [];
    let frame = 0;
    for (const t of lowMaps) t.addEventListener('dispose', () => disposedAt.push(frame));
    void lib.setTier('high', { normalMaps: false });
    await new Promise((res) => setTimeout(res, 0));
    let switched = -1;
    for (frame = 1; frame <= 40; frame++) {
      lib.step();
      if (switched < 0 && lib.material('grass').map !== lowMaps[SLOTS.indexOf('grass')]) switched = frame;
    }
    expect(switched).toBe(21); // 10 colour maps and the 10 shared roughness-metalness maps, then the switch
    expect(disposedAt).toEqual(Array.from({ length: 10 }, (_, i) => switched + RETIRE_DELAY_STEPS + 1 + i));
    expect(lib.busy).toBe(false);
  });
  it('the first set is switched in at once; with an uploader its textures still go to the GPU one per frame, so a later set uploads only its new textures', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    lib.apply(new Group().add(meshNamed('slot:grass', 0x336622, true)));
    const perStep: number[] = [];
    let calls = 0;
    lib.attach({ initTexture: () => void (calls += 1) });
    await lib.setTier('low');
    expect(lib.material('grass').map).not.toBe(WHITE_MAP);
    expect(lib.busy).toBe(true);
    for (let i = 0; i < 25; i++) {
      const before = calls;
      lib.step();
      perStep.push(calls - before);
    }
    expect(Math.max(...perStep)).toBe(1);
    expect(calls, '10 colour and 10 roughness-metalness maps of the low set').toBe(20);
    expect(lib.busy).toBe(false);
    calls = 0;
    void lib.setTier('high');
    await new Promise((res) => setTimeout(res, 0));
    let switched = -1;
    for (let i = 1; i <= 40 && switched < 0; i++) {
      lib.step();
      if (lib.material('grass').normalMap !== FLAT_NORMAL) switched = i;
    }
    expect(calls, '10 colour and 10 normal maps: the shared maps are on the GPU already').toBe(20);
    expect(switched).toBe(21);
  });
  it('a texture a newer set asked for is never retired while that set still loads', async () => {
    let hold = false;
    const held: (() => void)[] = [];
    const load = vi.fn((_url: string) =>
      hold ? new Promise<Texture>((res) => held.push(() => res(new Texture()))) : Promise.resolve(new Texture()),
    );
    const lib = new MaterialLibrary(load);
    lib.apply(new Group().add(meshNamed('slot:grass', 0x336622, true)));
    lib.attach({ initTexture: () => {} });
    await lib.setTier('low');
    for (let i = 0; i < 25; i++) lib.step(); // the low set on the GPU
    const disposed = new Set<Texture>();
    const watch = () => {
      for (const s of SLOTS) {
        const m = lib.material(s);
        for (const t of [m.map!, m.roughnessMap!]) if (!t.hasEventListener('dispose', onDispose)) t.addEventListener('dispose', onDispose);
      }
    };
    function onDispose(this: unknown, e: { target: Texture }) {
      disposed.add(e.target);
    }
    watch();
    void lib.setTier('high');
    await new Promise((res) => setTimeout(res, 0));
    let n = 0;
    while (lib.material('grass').map === lib.material('grass').map && n < 40 && !SLOTS.every((s) => lib.material(s).normalMap !== FLAT_NORMAL)) {
      lib.step();
      n++;
    }
    for (let i = 0; i < RETIRE_DELAY_STEPS + 3; i++) lib.step(); // the first low colour maps are disposed
    expect(disposed.size).toBeGreaterThan(0);
    expect(disposed.size).toBeLessThan(10);
    // Back to low while the disposed ones load again (held): the others come from the cache.
    hold = true;
    let done = false;
    void lib.setTier('low').then(() => (done = true));
    await new Promise((res) => setTimeout(res, 0));
    for (let i = 0; i < 12; i++) lib.step();
    hold = false;
    for (const r of held) r();
    await new Promise((res) => setTimeout(res, 0));
    for (let i = 0; i < 40 && !done; i++) {
      lib.step();
      await Promise.resolve();
    }
    expect(done).toBe(true);
    for (const s of SLOTS) {
      const m = lib.material(s);
      for (const t of [m.map!, m.roughnessMap!]) expect(disposed.has(t), `${s}: an assigned texture was disposed`).toBe(false);
    }
  });
  it('asking again for the set already shown settles without a frame (a scene that comes back to a kept library)', async () => {
    const lib = new MaterialLibrary(fakeLoad());
    lib.apply(new Group().add(meshNamed('slot:grass', 0x336622, true)));
    expect(lib.hasSet).toBe(false);
    let calls = 0;
    lib.attach({ initTexture: () => void (calls += 1) });
    await lib.setTier('low');
    expect(lib.hasSet).toBe(true);
    for (let i = 0; i < 5; i++) lib.step(); // only 5 of its 20 textures are on the GPU yet
    const map = lib.material('grass').map;
    // The scene goes and another one takes the library over: no step runs between these lines.
    lib.attach(null);
    lib.attach({ initTexture: () => void (calls += 1) });
    let settled = false;
    void lib.setTier('low').then(() => void (settled = true));
    await new Promise((res) => setTimeout(res, 0));
    expect(settled).toBe(true);
    expect(lib.material('grass').map).toBe(map);
    // The rest of the set still goes to the GPU one per frame.
    for (let i = 0; i < 25; i++) lib.step();
    expect(calls).toBe(20);
    expect(lib.busy).toBe(false);
  });
  it('covers every slot', () => {
    expect(SLOTS).toHaveLength(10);
  });
});
