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

/**
 * The home island's size over the 21 x 17 island the look's distances were tuned for (fog, sea): the larger of the
 * two radius ratios. 36.5 x 29.5 gives 1.74.
 */
export const HOME_SCALE = Math.max(LAYOUT.island.rx / 21, LAYOUT.island.rz / 17);

export const SUN = {
  azimuth: 158,
  elevation: 17,
  color: [1.0, 0.64, 0.36] as Rgb,
  intensity: 5.0,
  /** Light position = island centre + direction x distance. */
  distance: 60,
  bias: -0.0005,
  normalBias: 0.04,
  radius: 3,
  /**
   * Shadow camera box around the island centre, in light space. The mining island's box (+-38 across the light,
   * +-27 up it, for a 30 x 24 island) scaled by the home island's radii: +-46.2 x +-33.2 for 36.5 x 29.5. Along the
   * light the island spans about 23..97 from the 60-unit sun (peaks included); 5..135 as on the mining island.
   */
  box: {
    left: -38 * (LAYOUT.island.rx / 30),
    right: 38 * (LAYOUT.island.rx / 30),
    top: 27 * (LAYOUT.island.rz / 24),
    bottom: -27 * (LAYOUT.island.rz / 24),
    near: 5,
    far: 135,
  },
} as const;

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
/** The home island's fog: FOG's distances times HOME_SCALE (157..574), so the far shore at the zoom-out limit stays clear. */
export const HOME_FOG = { factor: FOG.factor, near: FOG.near * HOME_SCALE, far: FOG.far * HOME_SCALE } as const;

export const TONE = { mapping: AgXToneMapping, exposure: 1.0 } as const;

/** scene.environment is the sky gradient prefiltered (PMREM), at this intensity. */
export const ENV_INTENSITY = 0.5;

/**
 * The sea (the owner's call: no detailed sea water): one disc at the old exported water height, unlit single colour
 * (linear RGB), fogged into the horizon, no shadow, no environment. Its radius (556) follows the home fog's far
 * distance, so its edge is lost in the fog; the mining island draws the same disc.
 */
export const FLAT_SEA = { color: [0.17, 0.28, 0.36] as Rgb, y: -1.25, radius: 320 * HOME_SCALE, segments: 64 } as const;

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
