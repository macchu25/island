import { AgXToneMapping, Color, LinearSRGBColorSpace, MathUtils, Vector3 } from 'three';
import { CAMERA_LIMITS, centred, HOME_FRAME, layoutFrame } from '../camera';
import { LAYOUT, type IslandLayout } from '../layout';
import type { GlowKind } from './manifest';

/**
 * Island C look. Numbers copied from art/blender/island_c/viewer/index.html (which copies build.py):
 * golden hour, low warm sun from the back-left, cool fill from the front-right, sunset sky.
 * Colours are LINEAR RGB triples, as in the viewer; build them with `lin`, never as hex strings.
 */
export type Rgb = readonly [number, number, number];

export const lin = (c: Rgb) => new Color().setRGB(c[0], c[1], c[2], LinearSRGBColorSpace);

/** Unit vector towards a light at azimuth / elevation in degrees (three.js axes, same formula as the viewer). */
export function dirFrom(azimuthDeg: number, elevationDeg: number): Vector3 {
  const a = MathUtils.degToRad(azimuthDeg);
  const e = MathUtils.degToRad(elevationDeg);
  return new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e));
}

export const SUN = {
  azimuth: 158,
  elevation: 17,
  color: [1.0, 0.64, 0.36] as Rgb,
  intensity: 5.0,
  /** Light position = island centre + direction x distance. The mining island's; the home island's is HOME_SHADOW_BOX.distance. */
  distance: 60,
  bias: -0.0005,
  normalBias: 0.04,
  radius: 3,
} as const;

/**
 * The sun's shadow camera box, in light space around the island centre. `distance` is the sun's distance from that
 * centre along its direction; absent, SUN.distance (the mining island's box leaves it out).
 */
export interface ShadowBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
  distance?: number;
}

/** Room the home shadow box keeps past the shore (rocks, the pier) and above the highest peak (trees on its top). */
export const SHADOW_SHORE = 2;
export const SHADOW_HEADROOM = 6;
/** Depth room past the nearest and farthest island point, so nothing touches the shadow camera's near or far plane. */
const SHADOW_DEPTH_ROOM = 10;

type LandLayout = Pick<IslandLayout, 'island' | 'buildings' | 'habitats' | 'peaks' | 'levels' | 'ridge' | 'spurs'>;

/** The level the layout puts (x, z) on: heights[k], k the number of edge lines the point lies north of. 0 without levels. */
export function levelAt(layout: Pick<IslandLayout, 'levels'>, x: number, z: number): number {
  const lv = layout.levels;
  if (!lv) return 0;
  let k = 0;
  lv.edges.forEach((line, i) => {
    for (let j = 0; j + 1 < line.length; j++) {
      const [ax, az] = line[j]!;
      const [bx, bz] = line[j + 1]!;
      if (x < Math.min(ax, bx) || x > Math.max(ax, bx) || ax === bx) continue;
      if (z < az + ((x - ax) / (bx - ax)) * (bz - az)) k = Math.max(k, i + 1);
      break;
    }
  });
  return lv.heights[Math.min(k, lv.heights.length - 1)] ?? 0;
}

/** Crest points of the range and its spurs, [x, z, height]. */
const crests = (layout: LandLayout): [number, number, number][] => [...(layout.ridge ?? []), ...(layout.spurs ?? []).flat()];

/** A peak's height at distance s from its top: the higher of a cone and a cosine bell over its foot radius r. */
const peakAt = (h: number, r: number, s: number) => (s >= r ? 0 : h * Math.max(1 - s / r, (1 + Math.cos((Math.PI * s) / r)) / 2));
/** A plot whose rim comes this close to the outline stands at the shore. */
const SHORE_BAND = 6;

/**
 * The highest land at the shore, from the layout: the land level at every outline point (levelAt), plots whose rim
 * lies within SHORE_BAND of the outline, crest points of the range and its spurs within SHORE_BAND of it, and every
 * peak's flank where it reaches the outline (peakAt). At least 0.
 */
export function shoreTop(layout: LandLayout = LAYOUT): number {
  const { cx, cz, rx, rz } = layout.island;
  const rim: [number, number][] = [];
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    rim.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  const toRim = (x: number, z: number) => Math.min(...rim.map(([px, pz]) => Math.hypot(px - x, pz - z)));
  let top = 0;
  for (const [x, z] of rim) top = Math.max(top, levelAt(layout, x, z));
  for (const [x, z, h] of crests(layout)) if (toRim(x, z) <= SHORE_BAND) top = Math.max(top, h);
  for (const p of [...Object.values(layout.buildings), ...Object.values(layout.habitats)]) if (toRim(p.x, p.z) <= p.r + SHORE_BAND) top = Math.max(top, p.y);
  for (const k of layout.peaks) top = Math.max(top, peakAt(k.h, k.r, toRim(k.x, k.z)));
  return top;
}

/** Heights above a plot's ground its buildings, monsters and trees may reach (the tallest roofs). */
const PLOT_TOP = 6;

/**
 * The home island's shadow box, fitted to the island's layout: the bounds in light space of the island outline
 * (radii + SHADOW_SHORE) from the sea floor (-1.5) to the highest land at the shore (shoreTop) + SHADOW_HEADROOM,
 * every peak's and crest point's top + SHADOW_HEADROOM and every plot's ground + PLOT_TOP. Land inside the outline lies under those
 * points (it is lower than the peaks and plots it rises to). The sun stands far enough along its direction that the
 * whole set lies between near and far. One static map, so a fit to the whole island (not to the camera's view) is
 * enough. Light space is three.js's shadow camera: it looks from the sun at the centre with world up, so x = up x L
 * and y = L x x, L the unit vector towards the sun.
 */
export function homeShadowBox(layout: LandLayout = LAYOUT): Required<ShadowBox> {
  const { cx, cz, rx, rz } = layout.island;
  const pts: Vector3[] = [];
  const shore = shoreTop(layout) + SHADOW_HEADROOM;
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    for (const h of [-1.5, shore]) pts.push(new Vector3(Math.cos(a) * (rx + SHADOW_SHORE), h, Math.sin(a) * (rz + SHADOW_SHORE)));
  }
  for (const k of layout.peaks) pts.push(new Vector3(k.x - cx, k.h + SHADOW_HEADROOM, k.z - cz));
  for (const [x, z, h] of crests(layout)) pts.push(new Vector3(x - cx, h + SHADOW_HEADROOM, z - cz));
  for (const p of [...Object.values(layout.buildings), ...Object.values(layout.habitats)]) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pts.push(new Vector3(p.x - cx + Math.cos(a) * p.r, p.y + PLOT_TOP, p.z - cz + Math.sin(a) * p.r));
    }
  }
  const L = dirFrom(SUN.azimuth, SUN.elevation);
  const x = new Vector3(0, 1, 0).cross(L).normalize();
  const y = L.clone().cross(x);
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let upper = -Infinity;
  let toward = -Infinity;
  let away = Infinity;
  for (const p of pts) {
    const u = p.dot(x);
    const v = p.dot(y);
    const w = p.dot(L);
    left = Math.min(left, u);
    right = Math.max(right, u);
    bottom = Math.min(bottom, v);
    upper = Math.max(upper, v);
    toward = Math.max(toward, w);
    away = Math.min(away, w);
  }
  // Depth from the sun = distance - (p . L): the nearest point is `toward`, the farthest `away`.
  const distance = Math.ceil(toward + SHADOW_DEPTH_ROOM);
  return { left, right, top: upper, bottom, near: SHADOW_DEPTH_ROOM / 2, far: Math.ceil(distance - away + SHADOW_DEPTH_ROOM), distance };
}

export const HOME_SHADOW_BOX = homeShadowBox();

export const FILL = { azimuth: SUN.azimuth + 160, elevation: 38, color: [0.55, 0.62, 1.0] as Rgb, intensity: 0.45 } as const;

export const HEMI = { sky: [0.5, 0.52, 0.85] as Rgb, ground: [0.55, 0.38, 0.22] as Rgb, intensity: 0.35 } as const;

/** Sky gradient stops by view elevation (sin of the angle above the horizon) and the overall strength. */
export const SKY = {
  horizon: [1.0, 0.56, 0.3] as Rgb,
  low: [0.86, 0.52, 0.46] as Rgb,
  mid: [0.52, 0.45, 0.6] as Rgb,
  top: [0.26, 0.3, 0.52] as Rgb,
  stops: { low: 0.07, mid: 0.22, top: 0.55 },
  strength: 0.8,
} as const;

/** Fog colour = horizon x factor. Distances from the camera, tuned for the 21 x 17 island (the mining island keeps them). */
export const FOG = { factor: 0.8, near: 90, far: 330 } as const;
/** The home fog's far distance: the sea's edge (FLAT_SEA, radius 556) lies past it, so it is lost in the fog. */
export const HOME_FOG_FAR = 574;
/** Fog the farthest island point (far shore, peak tops) may get at the zoom-out cap with the target at the centre. */
export const HOME_FOG_ALLOW = 0.05;

/**
 * The home island's fog, fitted to the layout: with the camera at the zoom-out cap (CAMERA_LIMITS.maxDistance, the
 * start tilt, the target on the ground at the island centre), the farthest of the shore (at the sea and at shoreTop),
 * the peak tops and the range's crest gets HOME_FOG_ALLOW of fog (linear from near to far); everything nearer gets less. Panned to the
 * south edge the far shore gets more (about 6 to 14 %). Rounded down to a whole unit.
 */
export function homeFog(layout: LandLayout & Pick<IslandLayout, 'start'> = LAYOUT): { factor: number; near: number; far: number } {
  const { cx, cz, rx, rz } = layout.island;
  const frame = layout === LAYOUT ? HOME_FRAME : layoutFrame(layout);
  const v = centred(CAMERA_LIMITS.maxDistance, cx, frame.groundY?.(cx, cz) ?? 0, cz);
  const cam = new Vector3(...v.position);
  const top = shoreTop(layout);
  let far = 0;
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    for (const h of [0, top]) far = Math.max(far, cam.distanceTo(new Vector3(cx + Math.cos(a) * rx, h, cz + Math.sin(a) * rz)));
  }
  for (const k of layout.peaks) far = Math.max(far, cam.distanceTo(new Vector3(k.x, k.h, k.z)));
  for (const [x, z, h] of crests(layout)) far = Math.max(far, cam.distanceTo(new Vector3(x, h, z)));
  const near = Math.floor((far - HOME_FOG_ALLOW * HOME_FOG_FAR) / (1 - HOME_FOG_ALLOW));
  return { factor: FOG.factor, near, far: HOME_FOG_FAR };
}

export const HOME_FOG = homeFog();

export const TONE = { mapping: AgXToneMapping, exposure: 1.0 } as const;

/** scene.environment is the sky gradient prefiltered (PMREM), at this intensity. */
export const ENV_INTENSITY = 0.5;

/**
 * The sea (the owner's call: no detailed sea water): one disc at the old exported water height, unlit single colour
 * (linear RGB), fogged into the horizon, no shadow, no environment. Its radius is fixed at 556, about HOME_FOG.far:
 * seen from the start view its edge is past the fog's far distance, so it is lost in the fog; the mining island draws
 * the same disc.
 */
export const FLAT_SEA = { color: [0.17, 0.28, 0.36] as Rgb, y: -1.25, radius: 556, segments: 64 } as const;

/** Water material (the terrain's river and pond): the exported vertex colours and roughness, stronger sky reflection. */
export const WATER = { envMapIntensity: 1.1, maxRoughness: 0.15 } as const;

/** `glow:<kind>` meshes are drawn unlit: colour = exported emissive x this factor (the viewer's emissiveIntensity). */
export const GLOW_MATERIAL: Record<GlowKind, number> = { lantern: 0.6, fire: 0.75, lab: 0.8 };

/** Additive glow sprite per glow point: linear colour (already scaled by strength) and world size. */
export const GLOW_SPRITE: Record<GlowKind, { color: Rgb; size: number }> = {
  lantern: { color: [0.9, 0.42, 0.13], size: 1.1 },
  fire: { color: [1.0, 0.36, 0.08], size: 1.4 },
  lab: { color: [0.8, 0.37, 0.11], size: 1.8 },
};

/** Additive light pool on the ground under each lantern (world y 0.03), diameter in world units. */
export const LANTERN_POOL = { color: [0.24, 0.11, 0.035] as Rgb, size: 4.5, y: 0.03 } as const;

/**
 * Neutral fill for monsters, from the start-camera side. three.js lights cannot be limited to some objects,
 * so it also lifts the island's shade side a little. Without it, monster faces turned to the camera are in
 * the sun's shade, lit only by the cool fill, and colours drift blue and dark.
 */
export const MONSTER_FILL = { color: [1, 1, 1] as Rgb, intensity: 0.9, elevation: 50 } as const;

/** Light target: the island centre. */
export const ISLAND_CENTRE = new Vector3(LAYOUT.island.cx, 0, LAYOUT.island.cz);
