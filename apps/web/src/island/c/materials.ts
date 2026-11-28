import {
  Color,
  FrontSide,
  LinearSRGBColorSpace,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Material,
  type Mesh,
  type Object3D,
  type Side,
  type Texture,
} from 'three';
import { SLOTS, type Slot, type Tier } from './slots';
import { LOAD_TIMEOUT_MS } from './tier';

export { SLOTS };
export type { Slot, Tier };

const BASE = '/assets/island-c/materials';
const DEFAULT_FALLBACK = 0x808080;
const SLOT_PREFIX = 'slot:';

/** The "high" set has 1024 colour maps and (unless `normalMaps` is false) normal maps; the "low" set 512 colour maps and none. */
export function textureUrls(slot: Slot, tier: Tier, normalMaps = tier === 'high'): { map: string; normalMap?: string; mr: string } {
  if (tier === 'low') return { map: `${BASE}/${slot}@512.webp`, mr: `${BASE}/${slot}_mr.webp` };
  const set = { map: `${BASE}/${slot}.webp`, mr: `${BASE}/${slot}_mr.webp` };
  return normalMaps ? { ...set, normalMap: `${BASE}/${slot}_n.webp` } : set;
}

export interface SetTierOptions {
  /** High set only: false leaves the normal maps out (quality level 2). Default true. */
  normalMaps?: boolean;
  /** Awaited after the textures loaded and before they are applied (the pointer gate: no swap during a drag). */
  beforeApply?: () => Promise<void>;
}

interface Maps {
  map: Texture | null;
  normalMap: Texture | null;
  mr: Texture | null;
}

interface Entry {
  /** One shared instance per variant key (see `variantKey`). */
  variants: Map<string, MeshStandardMaterial>;
  /** The active tier's maps, so a variant made later starts with them. */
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

/** One shared textured material per (slot, hasVertexColor, side, hasTangent). */
export class MaterialLibrary {
  private entries = new Map<Slot, Entry>();
  private cache = new Map<string, Promise<Texture | null>>();
  private tierToken = 0;
  /** Textures of the active tier that failed or timed out (their maps stay empty). Set by `setTier`. */
  failedTextures = 0;

  /** A texture not loaded after `timeoutMs` counts as failed (null): its slot keeps the flat colour or tier maps. */
  constructor(
    private load: (url: string) => Promise<Texture>,
    private timeoutMs = LOAD_TIMEOUT_MS,
  ) {}

  private entry(slot: Slot): Entry {
    let e = this.entries.get(slot);
    if (!e) {
      e = {
        variants: new Map(),
        maps: { map: null, normalMap: null, mr: null },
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

  private assignMaps(m: MeshStandardMaterial, maps: Maps): void {
    m.map = maps.map;
    m.normalMap = maps.normalMap;
    m.roughnessMap = maps.mr;
    m.metalnessMap = maps.mr;
    m.needsUpdate = true;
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

  /** White when a colour map is present (map multiplies colour), else the flat fallback. */
  private refreshColor(e: Entry): void {
    for (const m of e.variants.values()) {
      if (m.map) m.color.set(0xffffff);
      else m.color.copy(e.fallback);
      if (m.roughnessMap) {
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
          t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace;
          t.flipY = false; // glTF UVs have v down (three's GLTFLoader does the same)
          t.wrapS = t.wrapT = RepeatWrapping;
          t.anisotropy = 4;
          return t;
        },
        () => null,
      );
      p = Promise.race([loaded, timeout]).finally(() => clearTimeout(timer));
      this.cache.set(url, p);
    }
    return p;
  }

  async setTier(tier: Tier, options: SetTierOptions = {}): Promise<void> {
    const token = ++this.tierToken;
    const normalMaps = options.normalMaps ?? true;
    const results = await Promise.all(
      SLOTS.map(async (slot) => {
        const u = textureUrls(slot, tier, tier === 'high' && normalMaps);
        const [map, normalMap, mr] = await Promise.all([
          this.fetch(u.map, true),
          u.normalMap ? this.fetch(u.normalMap, false) : Promise.resolve(null),
          this.fetch(u.mr, false),
        ]);
        const failed = [map, u.normalMap ? normalMap : true, mr].filter((t) => t === null).length;
        return { slot, map, normalMap, mr, failed };
      }),
    );
    if (token !== this.tierToken) return; // superseded by a newer setTier call
    if (options.beforeApply) await options.beforeApply();
    if (token !== this.tierToken) return;
    this.failedTextures = results.reduce((n, r) => n + r.failed, 0);
    const keep = new Set<Texture>();
    for (const { slot, map, normalMap, mr } of results) {
      const e = this.entry(slot);
      e.maps = { map, normalMap, mr };
      for (const m of e.variants.values()) this.assignMaps(m, e.maps);
      this.refreshColor(e);
      for (const t of [map, normalMap, mr]) if (t) keep.add(t);
    }
    // Drop cached textures no longer used by the active tier.
    for (const [url, p] of this.cache) {
      const t = await p;
      if (t && !keep.has(t)) {
        t.dispose();
        this.cache.delete(url);
      }
    }
  }

  dispose(): void {
    this.tierToken++;
    for (const e of this.entries.values()) for (const m of e.variants.values()) m.dispose();
    this.entries.clear();
    for (const p of this.cache.values()) void p.then((t) => t?.dispose());
    this.cache.clear();
  }
}
