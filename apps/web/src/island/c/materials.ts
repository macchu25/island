import {
  Color,
  LinearSRGBColorSpace,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three';
import { SLOTS, type Slot, type Tier } from './slots';

export { SLOTS };
export type { Slot, Tier };

const BASE = '/assets/island-c/materials';
const DEFAULT_FALLBACK = 0x808080;
const SLOT_PREFIX = 'slot:';

export function textureUrls(slot: Slot, tier: Tier): { map: string; normalMap?: string; mr: string } {
  if (tier === 'low') return { map: `${BASE}/${slot}@512.webp`, mr: `${BASE}/${slot}_mr.webp` };
  return { map: `${BASE}/${slot}.webp`, normalMap: `${BASE}/${slot}_n.webp`, mr: `${BASE}/${slot}_mr.webp` };
}

interface Entry {
  /** vertexColors on (default instance) and off (for meshes without a colour attribute). */
  withColor: MeshStandardMaterial;
  noColor: MeshStandardMaterial | null;
  fallback: Color;
  fallbackSet: boolean;
  fbRoughness: number;
  fbMetalness: number;
}

/**
 * One shared textured material per (slot, hasVertexColor). Exported meshes carry their
 * tints in COLOR_0, so the default instance multiplies texture by vertex colour; meshes
 * lacking that attribute get a second instance (vertexColors on without the attribute
 * would render black).
 */
export class MaterialLibrary {
  private entries = new Map<Slot, Entry>();
  private cache = new Map<string, Promise<Texture | null>>();
  private tierToken = 0;

  constructor(private load: (url: string) => Promise<Texture>) {}

  private entry(slot: Slot): Entry {
    let e = this.entries.get(slot);
    if (!e) {
      e = { withColor: this.make(true, DEFAULT_FALLBACK), noColor: null, fallback: new Color(DEFAULT_FALLBACK), fallbackSet: false, fbRoughness: 0.9, fbMetalness: 0 };
      this.entries.set(slot, e);
    }
    return e;
  }

  private make(vertexColors: boolean, color: Color | number): MeshStandardMaterial {
    return new MeshStandardMaterial({ color, vertexColors });
  }

  material(slot: Slot): MeshStandardMaterial {
    return this.entry(slot).withColor;
  }

  private materialFor(slot: Slot, hasColor: boolean): MeshStandardMaterial {
    const e = this.entry(slot);
    if (hasColor) return e.withColor;
    if (!e.noColor) {
      e.noColor = this.make(false, e.fallback);
      this.copyTextures(e.withColor, e.noColor);
    }
    return e.noColor;
  }

  private copyTextures(from: MeshStandardMaterial, to: MeshStandardMaterial): void {
    to.map = from.map;
    to.normalMap = from.normalMap;
    to.roughnessMap = from.roughnessMap;
    to.metalnessMap = from.metalnessMap;
    to.roughness = from.roughness;
    to.metalness = from.metalness;
    to.color.copy(from.color);
    to.needsUpdate = true;
  }

  apply(root: Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const hasColor = !!mesh.geometry?.getAttribute('color');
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
        return this.materialFor(slot, hasColor);
      });
      mesh.material = Array.isArray(mesh.material) ? next : (next[0] as Material);
    });
  }

  /** White when a colour map is present (map multiplies colour), else the flat fallback. */
  private refreshColor(e: Entry): void {
    for (const m of [e.withColor, e.noColor]) {
      if (!m) continue;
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
      p = this.load(url).then(
        (t) => {
          t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace;
          t.wrapS = t.wrapT = RepeatWrapping;
          t.anisotropy = 4;
          return t;
        },
        () => null,
      );
      this.cache.set(url, p);
    }
    return p;
  }

  async setTier(tier: Tier): Promise<void> {
    const token = ++this.tierToken;
    const results = await Promise.all(
      SLOTS.map(async (slot) => {
        const u = textureUrls(slot, tier);
        const [map, normalMap, mr] = await Promise.all([
          this.fetch(u.map, true),
          u.normalMap ? this.fetch(u.normalMap, false) : Promise.resolve(null),
          this.fetch(u.mr, false),
        ]);
        return { slot, map, normalMap, mr };
      }),
    );
    if (token !== this.tierToken) return; // superseded by a newer setTier call
    const keep = new Set<Texture>();
    for (const { slot, map, normalMap, mr } of results) {
      const e = this.entry(slot);
      for (const m of [e.withColor, e.noColor]) {
        if (!m) continue;
        m.map = map;
        m.normalMap = normalMap;
        m.roughnessMap = mr;
        m.metalnessMap = mr;
        m.needsUpdate = true;
      }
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
    for (const e of this.entries.values()) {
      e.withColor.dispose();
      e.noColor?.dispose();
    }
    this.entries.clear();
    for (const p of this.cache.values()) void p.then((t) => t?.dispose());
    this.cache.clear();
  }
}
