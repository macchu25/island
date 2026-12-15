import { AgXToneMapping, Color, LinearSRGBColorSpace, MathUtils, Vector3 } from 'three';
import { LAYOUT } from '../layout';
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

/**
 * The home island's shadow box, fitted to the island: the bounds in light space of a solid over the island outline
 * (radii + SHADOW_SHORE), from the sea floor (-1.5) to the highest peak + SHADOW_HEADROOM. The sun stands far enough
 * along its direction that the whole solid lies between near and far. One static map, so a fit to the whole island
 * (not to the camera's view) is enough. Light space is three.js's shadow camera: it looks from the sun at the centre
 * with world up, so x = up x L and y = L x x, L the unit vector towards the sun.
 */
export function homeShadowBox(): Required<ShadowBox> {
  const { rx, rz } = LAYOUT.island;
  const top = Math.max(0, ...LAYOUT.peaks.map((p) => p.h)) + SHADOW_HEADROOM;
  const L = dirFrom(SUN.azimuth, SUN.elevation);
  const x = new Vector3(0, 1, 0).cross(L).normalize();
  const y = L.clone().cross(x);
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let upper = -Infinity;
  let toward = -Infinity;
  let away = Infinity;
  const p = new Vector3();
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    for (const h of [-1.5, top]) {
      p.set(Math.cos(a) * (rx + SHADOW_SHORE), h, Math.sin(a) * (rz + SHADOW_SHORE));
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
/**
 * The home island's fog, fixed (it no longer follows the island's size). At the zoom-out limit with the target at the
 * island centre, the far shore is 142 from the camera on 16:9 (limit 100) and 176 on 5:4 (limit 135); the 20-high
 * peak at most 129 and 161: all clear or under 5 % fog (linear from near to far). Panned to the south edge, the far
 * shore gets 6 % (16:9) to 14 % (5:4). The sea's edge (FLAT_SEA) lies past `far`, so it is lost in the fog.
 */
export const HOME_FOG = { factor: FOG.factor, near: 157, far: 574 } as const;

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
