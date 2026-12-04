import { Vector3 } from 'three';
import type { CameraFrame } from '../island/camera';
import type { ShadowBox } from '../island/c/IslandCScene';
import { MINING_LAYOUT, type MiningLayout } from './layout';

/** Height above its ground that a site's ring of frame points reaches when no top is given. */
const DEFAULT_TOP = 4;
const PIER_TOP = 2.5;

function ring(out: Vector3[], x: number, y: number, z: number, r: number, h: number) {
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    out.push(new Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r), new Vector3(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r));
  }
}

/**
 * The camera frame of the mining island: its outline, and a ring of points around every site and the pier at the
 * site's ground height and at its top (`tops[id]` above the ground, else DEFAULT_TOP), so the start view shows them all.
 */
export function miningFrame(layout: MiningLayout, tops: Readonly<Record<string, number>> = {}): CameraFrame {
  const points: Vector3[] = [];
  for (const [id, s] of Object.entries(layout.sites)) ring(points, s.x, s.y, s.z, s.r, tops[id] ?? DEFAULT_TOP);
  ring(points, layout.pier.x, layout.pier.y, layout.pier.z, layout.pier.r, PIER_TOP);
  return { island: layout.island, points };
}

/** Light target of the mining island. */
export const MINING_CENTRE = new Vector3(MINING_LAYOUT.island.cx, 0, MINING_LAYOUT.island.cz);

/**
 * The sun's shadow box for the mining island (30 x 24 radii; home is 21 x 17 with a +-26 / +-18 box): the home box
 * scaled by the larger outline, with the same depth range moved out for the longer island.
 */
export const MINING_SHADOW_BOX: ShadowBox = { left: -38, right: 38, top: 27, bottom: -27, near: 10, far: 125 };
