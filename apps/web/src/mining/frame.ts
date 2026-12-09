import { Vector3 } from 'three';
import type { CameraFrame } from '../island/camera';
import type { ShadowBox } from '../island/c/IslandCScene';
import { LEVELS, type Level } from '../island/c/quality';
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
 * site's ground height and at its top (`tops[id]` above the ground, else DEFAULT_TOP). `points` is every site (the
 * zoom-out limit shows them all); `start` is the pier and the sites of the near half, so a mine is not smaller on
 * screen at the start view when the island grows.
 */
export function miningFrame(layout: MiningLayout, tops: Readonly<Record<string, number>> = {}): CameraFrame {
  const points: Vector3[] = [];
  const start: Vector3[] = [];
  for (const [id, s] of Object.entries(layout.sites)) {
    ring(points, s.x, s.y, s.z, s.r, tops[id] ?? DEFAULT_TOP);
    if (s.z > layout.island.cz) ring(start, s.x, s.y, s.z, s.r, tops[id] ?? DEFAULT_TOP);
  }
  ring(points, layout.pier.x, layout.pier.y, layout.pier.z, layout.pier.r, PIER_TOP);
  ring(start, layout.pier.x, layout.pier.y, layout.pier.z, layout.pier.r, PIER_TOP);
  return { island: layout.island, points, start };
}

/** Light target of the mining island. */
export const MINING_CENTRE = new Vector3(MINING_LAYOUT.island.cx, 0, MINING_LAYOUT.island.cz);

/**
 * The sun's shadow box for the mining island: the box of the 30 x 24 island (+-38 across, +-27 up the light; home
 * is 21 x 17 with a +-26 / +-18 box) times the layout's size number, with the depth range opened for the longer island.
 */
const K = MINING_LAYOUT.scale;
export const MINING_SHADOW_BOX: ShadowBox = { left: -38 * K, right: 38 * K, top: 27 * K, bottom: -27 * K, near: 5, far: 135 };

/**
 * The sun's shadow map size on the mining island: twice the level's size, because its box is 1.5 times the home
 * island's (the next power of two keeps the home island's texel size), at most 4096 and what the GPU takes.
 */
export function miningShadowMap(level: Level, maxTextureSize: number): number {
  return Math.min(2 * LEVELS[level].shadowMap, 4096, maxTextureSize);
}
