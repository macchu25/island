import {
  Color,
  DataTexture,
  FrontSide,
  ImageBitmapLoader,
  LinearSRGBColorSpace,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  type ColorSpace,
  type Material,
  type Mesh,
  type Object3D,
  type Side,
} from 'three';
import { SLOTS, type Slot, type Tier } from './slots';
import { LOAD_TIMEOUT_MS } from './tier';

export { SLOTS };
export type { Slot, Tier };

const BASE = '/assets/island-c/materials';
const DEFAULT_FALLBACK = 0x808080;
const SLOT_PREFIX = 'slot:';
/** After a texture set is switched in, its retired textures wait this many steps (frames), then go one per step. */
export const RETIRE_DELAY_STEPS = 3;

/** The "high" set has 1024 colour maps and (unless `normalMaps` is false) normal maps; the "low" set 512 colour maps and none. */
export function textureUrls(slot: Slot, tier: Tier, normalMaps = tier === 'high'): { map: string; normalMap?: string; mr: string } {
  if (tier === 'low') return { map: `${BASE}/${slot}@512.webp`, mr: `${BASE}/${slot}_mr.webp` };
  const set = { map: `${BASE}/${slot}.webp`, mr: `${BASE}/${slot}_mr.webp` };
  return normalMaps ? { ...set, normalMap: `${BASE}/${slot}_n.webp` } : set;
}

function placeholder(name: string, rgba: [number, number, number, number], colorSpace: ColorSpace): DataTexture {
  const t = new DataTexture(new Uint8Array(rgba), 1, 1);
  t.name = name;
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * One shared 1x1 texture per role, assigned whenever a slot has no real texture for it (not loaded yet, failed, or
 * normal maps off at this level). A slot material therefore always has a colour map, a normal map and a
 * roughness-metalness map, so its shader program (three.js keys it on which maps are present) is the same at every
 * quality level. White times the colour factor is the flat colour; white roughness-metalness keeps the factors; the
 * flat normal (128, 128, 255) bends nothing. Never disposed: four bytes each.
 */
export const FLAT_NORMAL = placeholder('flat-normal', [128, 128, 255, 255], LinearSRGBColorSpace);
export const WHITE_MAP = placeholder('white-map', [255, 255, 255, 255], SRGBColorSpace);
export const WHITE_MR = placeholder('white-mr', [255, 255, 255, 255], LinearSRGBColorSpace);
const PLACEHOLDERS: ReadonlySet<Texture> = new Set([FLAT_NORMAL, WHITE_MAP, WHITE_MR]);

/** Uploads a texture to the GPU now (three.js `renderer.initTexture`). */
export interface TextureUploader {
  initTexture(texture: Texture): void;
}

/**
 * Browsers where three.js's GLTFLoader trusts createImageBitmap (decode off the main thread): not Safari before 17,
 * not Firefox before 98, and only where createImageBitmap exists (jsdom has none).
 */
export function imageBitmapsUsable(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  if (typeof createImageBitmap === 'undefined') return false;
  const safari = /^((?!chrome|android).)*safari/i.test(userAgent);
  const safariVersion = Number(userAgent.match(/Version\/(\d+)/)?.[1] ?? -1);
  const firefoxVersion = Number(userAgent.match(/Firefox\/(\d+)\./)?.[1] ?? -1);
  if (safari && safariVersion < 17) return false;
  if (userAgent.includes('Firefox') && firefoxVersion < 98) return false;
  return true;
}

/**
 * createImageBitmap options for slot textures. `imageOrientation` stays at the browser default ("from-image", or
 * "none" in older browsers: both keep the rows as stored), because glTF UVs expect an unflipped image; three.js
 * ignores `Texture.flipY` for an ImageBitmap, so this is the only place the orientation is decided. 'flipY' here
 * would flip every slot texture (the brick furnace would show it first). Not passing the option also avoids a
 * TypeError in a browser that does not know one of the newer values. No premultiplied alpha, as an image element.
 * (three.js's ImageBitmapLoader adds colorSpaceConversion 'none', which is also what three.js uses for an sRGB image
 * element when the working colour space has the same primaries.)
 */
export const BITMAP_OPTIONS: ImageBitmapOptions = { premultiplyAlpha: 'none' };

/** The production loader: ImageBitmapLoader (decode off the main thread) where usable, else TextureLoader. */
export function defaultTextureLoad(): (url: string) => Promise<Texture> {
  if (imageBitmapsUsable()) {
    const loader = new ImageBitmapLoader();
    loader.setOptions(BITMAP_OPTIONS);
    return async (url) => {
      const bitmap = (await loader.loadAsync(url)) as ImageBitmap;
      const t = new Texture(bitmap);
      t.needsUpdate = true;
      return t;
    };
  }
  const loader = new TextureLoader();
  return (url) => loader.loadAsync(url);
}

interface Maps {
  map: Texture;
  normalMap: Texture;
  mr: Texture;
}

interface Entry {
  /** One shared instance per variant key (see `variantKey`). */
  variants: Map<string, MeshStandardMaterial>;
  /** The maps every variant has now (real or placeholder), so a variant made later starts with them. */
  maps: Maps;
  fallback: Color;
  fallbackSet: boolean;
  fbRoughness: number;
  fbMetalness: number;
}

/**
 * Exported meshes carry their tints in COLOR_0: with the attribute, the instance multiplies texture by vertex
 * colour; without it, vertexColors must be off (on without the attribute renders black). `side` follows the
 * exported material (glTF doubleSided). Without a tangent attribute three.js derives tangents from the UVs, and
 * a glTF normal map then needs normalScale.y = -1, the rule three's GLTFLoader applies (assignFinalMaterial).
 */
const variantKey = (hasColor: boolean, side: Side, tangent: boolean) => `${hasColor ? 'c' : '-'}${side}${tangent ? 't' : '-'}`;

interface PendingSet {
  token: number;
  next: Map<Slot, Maps>;
  /** Real textures of the set, in upload order. */
  textures: Texture[];
  resolve: () => void;
}

/**
 * One shared textured material per (slot, hasVertexColor, side, hasTangent).
 * Texture sets (`setTier`): the first set, and every set while no uploader is attached, is switched in as soon as it
 * has loaded (with an uploader, `step` then puts its textures on the GPU one per frame). After that, with an uploader attached (`attach`), a set is put on the GPU over several frames: each
 * `step()` (one per rendered frame) uploads at most one texture with `initTexture`; only when every texture of the
 * set is on the GPU does one step switch the materials to it (pointer assignments, no shader change); the textures
 * no slot uses any more are disposed from RETIRE_DELAY_STEPS steps later, one per step.
 */
export class MaterialLibrary {
  private entries = new Map<Slot, Entry>();
  private cache = new Map<string, Promise<Texture | null>>();
  private loaded = new Map<string, Texture>();
  private tierToken = 0;
  private switched = false;
  private uploader: TextureUploader | null = null;
  private uploaded = new Set<Texture>();
  private pending: PendingSet | null = null;
  /** Textures switched in at once (the first set) that were not put on the GPU by `step` yet. */
  private warm: Texture[] = [];
  private retire: string[] = [];
  private retireWait = 0;
  /** URLs of the newest set asked for: never retired while that set loads, waits or is in use. */
  private wanted = new Set<string>();
  /** Textures of the active tier that failed or timed out (their slot keeps what it showed). Set by `setTier`. */
  failedTextures = 0;

  /** A texture not loaded after `timeoutMs` counts as failed (null): its slot keeps the texture it shows. */
  constructor(
    private load: (url: string) => Promise<Texture>,
    private timeoutMs = LOAD_TIMEOUT_MS,
  ) {}

  /** Later texture sets go through `step()` (one upload per call). Null: switch at once (tests, no renderer). */
  attach(uploader: TextureUploader | null): void {
    this.uploader = uploader;
  }

  /** A restored WebGL context has none of the textures: every texture counts as not uploaded again. */
  contextRestored(): void {
    this.uploaded.clear();
  }

  private realTextures(next: Map<Slot, Maps>): Texture[] {
    return [...new Set([...next.values()].flatMap((m) => [m.map, m.normalMap, m.mr]))].filter((t) => !PLACEHOLDERS.has(t));
  }

  /** True while a set waits for uploads, switched-in textures wait for their upload, or retired textures for disposal. */
  get busy(): boolean {
    return this.pending !== null || this.warm.length > 0 || this.retire.length > 0;
  }

  private entry(slot: Slot): Entry {
    let e = this.entries.get(slot);
    if (!e) {
      e = {
        variants: new Map(),
        maps: { map: WHITE_MAP, normalMap: FLAT_NORMAL, mr: WHITE_MR },
        fallback: new Color(DEFAULT_FALLBACK),
        fallbackSet: false,
        fbRoughness: 0.9,
        fbMetalness: 0,
      };
      this.entries.set(slot, e);
    }
    return e;
  }

  /** The default instance: vertex colours on, front side, no tangent attribute (what the exporter writes). */
  material(slot: Slot): MeshStandardMaterial {
    return this.materialFor(slot, true, FrontSide, false);
  }

  private materialFor(slot: Slot, hasColor: boolean, side: Side, tangent: boolean): MeshStandardMaterial {
    const e = this.entry(slot);
    const key = variantKey(hasColor, side, tangent);
    let m = e.variants.get(key);
    if (!m) {
      m = new MeshStandardMaterial({ color: e.fallback, vertexColors: hasColor, side });
      m.normalScale.set(1, tangent ? 1 : -1);
      e.variants.set(key, m);
      this.assignMaps(m, e.maps);
      this.refreshColor(e);
    }
    return m;
  }

  /**
   * Pointer assignments only. Every map is always set (a real texture or a placeholder), so no swap changes which
   * maps are present and no `needsUpdate` is needed: three.js refreshes a material's texture uniforms at its first
   * draw in every frame.
   */
  private assignMaps(m: MeshStandardMaterial, maps: Maps): void {
    m.map = maps.map;
    m.normalMap = maps.normalMap;
    m.roughnessMap = maps.mr;
    m.metalnessMap = maps.mr;
  }

  apply(root: Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const hasColor = !!mesh.geometry?.getAttribute('color');
      const tangent = !!mesh.geometry?.getAttribute('tangent');
      const next = mats.map((orig: Material) => {
        if (!orig.name.startsWith(SLOT_PREFIX)) return orig;
        const slot = orig.name.slice(SLOT_PREFIX.length) as Slot;
        if (!SLOTS.includes(slot)) return orig;
        const e = this.entry(slot);
        if (!e.fallbackSet) {
          const c = (orig as MeshStandardMaterial).color;
          if (c) e.fallback.copy(c);
          const o = orig as MeshStandardMaterial;
          if (typeof o.roughness === 'number') e.fbRoughness = o.roughness;
          if (typeof o.metalness === 'number') e.fbMetalness = o.metalness;
          e.fallbackSet = true;
          this.refreshColor(e);
        }
        return this.materialFor(slot, hasColor, orig.side, tangent);
      });
      mesh.material = Array.isArray(mesh.material) ? next : (next[0] as Material);
    });
  }

  /** White when a real colour map is present (map multiplies colour), else the flat fallback. */
  private refreshColor(e: Entry): void {
    for (const m of e.variants.values()) {
      if (m.map && m.map !== WHITE_MAP) m.color.set(0xffffff);
      else m.color.copy(e.fallback);
      if (m.roughnessMap && m.roughnessMap !== WHITE_MR) {
        m.roughness = 1;
        m.metalness = 1;
      } else {
        m.roughness = e.fbRoughness;
        m.metalness = e.fbMetalness;
      }
    }
  }

  private fetch(url: string, srgb: boolean): Promise<Texture | null> {
    let p = this.cache.get(url);
    if (!p) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), this.timeoutMs);
      });
      const loaded = this.load(url).then(
        (t) => {
          // Set before the upload (initTexture) and never changed after it.
          t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace;
          t.flipY = false; // glTF UVs have v down (three's GLTFLoader does the same; ignored for an ImageBitmap, see BITMAP_OPTIONS)
          t.wrapS = t.wrapT = RepeatWrapping;
          t.anisotropy = 4;
          this.loaded.set(url, t);
          return t;
        },
        () => null,
      );
      p = Promise.race([loaded, timeout]).finally(() => clearTimeout(timer));
      this.cache.set(url, p);
    }
    return p;
  }

  /** True once a texture set has been asked for (setTier). A library without one shows the flat fallback colours. */
  get hasSet(): boolean {
    return this.tierToken > 0;
  }

  async setTier(tier: Tier, options: { normalMaps?: boolean } = {}): Promise<void> {
    const token = ++this.tierToken;
    const normalMaps = tier === 'high' && (options.normalMaps ?? true);
    const urls = SLOTS.map((slot) => textureUrls(slot, tier, normalMaps));
    // A retired texture this set asks for (already in the cache) must not be disposed while the set still loads.
    this.wanted = new Set(urls.flatMap((u) => [u.map, u.mr, ...(u.normalMap ? [u.normalMap] : [])]));
    const results = await Promise.all(
      SLOTS.map(async (slot, i) => {
        const u = urls[i]!;
        const [map, normalMap, mr] = await Promise.all([
          this.fetch(u.map, true),
          u.normalMap ? this.fetch(u.normalMap, false) : Promise.resolve(null),
          this.fetch(u.mr, false),
        ]);
        const failed = [map, u.normalMap ? normalMap : true, mr].filter((t) => t === null).length;
        return { slot, map, normalMap, mr, failed, wantsNormal: !!u.normalMap };
      }),
    );
    if (token !== this.tierToken) return; // superseded by a newer setTier call
    this.failedTextures = results.reduce((n, r) => n + r.failed, 0);
    // A failed texture leaves its slot on what it shows now (a placeholder before the first set): never null.
    const next = new Map<Slot, Maps>();
    for (const r of results) {
      const now = this.entry(r.slot).maps;
      next.set(r.slot, { map: r.map ?? now.map, normalMap: r.wantsNormal ? (r.normalMap ?? now.normalMap) : FLAT_NORMAL, mr: r.mr ?? now.mr });
    }
    // The set already shown (the library is shared and outlives a scene; the next scene asks again): nothing to
    // switch, so nothing to wait for. Its textures not on the GPU yet still go there one per frame.
    const shown = this.switched && [...next].every(([slot, m]) => {
      const now = this.entry(slot).maps;
      return now.map === m.map && now.normalMap === m.normalMap && now.mr === m.mr;
    });
    if (shown) {
      const waiting = this.pending;
      this.pending = null;
      waiting?.resolve();
      if (this.uploader) this.warm = this.realTextures(next).filter((t) => !this.uploaded.has(t));
      return;
    }
    if (!this.uploader || !this.switched) {
      this.switchTo(next);
      this.disposeRetired();
      // Switched in at once (the first set, during the load): `step` still puts each texture on the GPU, one per
      // frame, so a later set does not spend its frames on them.
      if (this.uploader) this.warm = this.realTextures(next).filter((t) => !this.uploaded.has(t));
      return;
    }
    const textures = this.realTextures(next);
    const previous = this.pending;
    await new Promise<void>((resolve) => {
      this.pending = { token, next, textures, resolve };
      previous?.resolve();
    });
  }

  /**
   * One frame's texture work, at most one of: upload one texture of the waiting set; switch the materials to the set
   * once all of it is on the GPU; dispose one retired texture (RETIRE_DELAY_STEPS steps after a switch).
   */
  step(): void {
    const p = this.pending;
    if (p && this.uploader) {
      const t = p.textures.find((x) => !this.uploaded.has(x));
      if (t) {
        this.uploader.initTexture(t);
        this.uploaded.add(t);
        return;
      }
      this.pending = null;
      this.switchTo(p.next);
      this.retireWait = RETIRE_DELAY_STEPS;
      p.resolve();
      return;
    }
    if (this.uploader) {
      const t = this.warm.shift();
      if (t) {
        if (!this.uploaded.has(t) && this.inUse(t)) {
          this.uploader.initTexture(t);
          this.uploaded.add(t);
        }
        return;
      }
    }
    if (this.retire.length === 0) return;
    if (this.retireWait > 0) {
      this.retireWait -= 1;
      return;
    }
    const url = this.retire.shift()!;
    const t = this.loaded.get(url);
    // A waiting or loading set may need it again.
    if (t && !this.inUse(t) && !this.wanted.has(url)) this.drop(url, t);
  }

  private inUse(t: Texture): boolean {
    for (const e of this.entries.values()) if (e.maps.map === t || e.maps.normalMap === t || e.maps.mr === t) return true;
    return !!this.pending?.textures.includes(t);
  }

  private drop(url: string, t: Texture): void {
    t.dispose();
    // A retired bitmap is never used again (a texture in use keeps its bitmap: a restored context uploads it again).
    const image = t.image as { close?: () => void } | null;
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close?.();
    this.cache.delete(url);
    this.loaded.delete(url);
    this.uploaded.delete(t);
  }

  private switchTo(next: Map<Slot, Maps>): void {
    this.switched = true;
    for (const [slot, maps] of next) {
      const e = this.entry(slot);
      e.maps = maps;
      for (const m of e.variants.values()) this.assignMaps(m, maps);
      this.refreshColor(e);
    }
    for (const [url, t] of this.loaded) if (!this.inUse(t) && !this.retire.includes(url)) this.retire.push(url);
  }

  private disposeRetired(): void {
    for (const url of this.retire.splice(0)) {
      const t = this.loaded.get(url);
      if (t && !this.inUse(t) && !this.wanted.has(url)) this.drop(url, t);
    }
  }

  dispose(): void {
    this.tierToken++;
    this.pending?.resolve();
    this.pending = null;
    this.warm = [];
    this.retire = [];
    for (const e of this.entries.values()) for (const m of e.variants.values()) m.dispose();
    this.entries.clear();
    for (const p of this.cache.values()) void p.then((t) => t?.dispose());
    this.cache.clear();
    this.loaded.clear();
    this.uploaded.clear();
  }
}
