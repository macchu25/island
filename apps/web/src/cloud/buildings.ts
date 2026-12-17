import { at, Batch, type Point, TAU } from './geometry';

const walnut = '#69382b', oak = '#a45d34', gold = '#f6b844', ivory = '#fff1cd', teal = '#287e83';
const face: Point = [Math.PI / 2, 0, 0];

export const MILL: Point = [-9.35, 0.95, -3.3];
export const HUB = at(MILL, 0, 3.25, 1.42);

/** Limewash masonry, two galleries, exposed timbers, a copper cap and a little dormer. */
export function windmill(b: Batch) {
  const p = (x: number, y: number, z: number) => at(MILL, x, y, z);
  b.column(p(0, 1.74, 0), 1.23, 0.76, 3.48, ivory, 16);
  for (const [y, r] of [[0.15, 1.32], [1.42, 1.16], [1.56, 1.12], [3.4, 0.94]] as const)
    b.column(p(0, y, 0), r, r, 0.12, walnut, 16);
  for (let i = 0; i < 12; i++) {
    const a = TAU * i / 12;
    const x = Math.sin(a), z = Math.cos(a);
    b.beam(p(1.23 * x, 0, 1.23 * z), p(0.78 * x, 3.45, 0.78 * z), 0.09, oak);
    if (i % 2) {
      b.box(p(0.96 * x, 2.16, 0.96 * z), [0.32, 0.58, 0.12], walnut, [-0.13, a, 0]);
      b.box(p(x, 2.16, z), [0.21, 0.43, 0.1], '#ffd25d', [0, a, 0]);
    }
  }
  for (let j = 0; j < 4; j++) {
    const r = 1.29 - j * 0.29;
    b.column(p(0, 3.67 + j * 0.32, 0), r, r - 0.34, 0.39, ['#ab3b29', '#ca4a2b', '#df5d37', '#f07c40'][j]!, 16);
  }
  b.column(p(0, 4.99, 0), 0.13, 0.08, 0.75, gold);
  b.rock(p(0, 5.37, 0), [0.15, 0.15, 0.15], gold);
  b.tri(p(0, 5.25, 0), p(0.95, 5.06, 0), p(0, 4.88, 0), teal);
  b.box(p(0, 0.52, 1.2), [0.68, 1.04, 0.12], walnut);
  b.box(p(0, 0.48, 1.28), [0.49, 0.94, 0.09], teal);
  b.column(p(0, 3.25, 1.03), 0.24, 0.26, 0.9, walnut, 12, face);
}

export function sails() {
  const b = new Batch();
  for (let j = 0; j < 4; j++) {
    const a = j * Math.PI / 2;
    const p = (x: number, y: number, z = 0): Point => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, z];
    b.beam(p(0, 0), p(0, 2.68), 0.12, walnut);
    b.quad(p(0, 0.62), p(0.36, 0.77), p(0.71, 2.54), p(0, 2.65), ivory);
    b.quad(p(0.05, 2.17, 0.02), p(0.63, 2.09, 0.02), p(0.68, 2.35, 0.02), p(0.05, 2.43, 0.02), '#e05a31');
    b.beam(p(0.36, 0.77), p(0.71, 2.54), 0.055, oak);
    for (let k = 0; k <= 5; k++) b.beam(p(0, 0.8 + k * 0.36, 0.04), p(0.36 + k * 0.07, 0.75 + k * 0.36, 0.04), 0.044, oak);
  }
  b.column([0, 0, 0], 0.33, 0.29, 0.41, walnut, 12, face);
  b.column([0, 0, 0.23], 0.23, 0.16, 0.12, gold, 12, face);
  return b.finish();
}

export function observatory(b: Batch, base: Point) {
  const p = (x: number, y: number, z: number) => at(base, x, y, z);
  b.column(p(0, 0.85, 0), 1.43, 1.32, 1.7, '#eec698', 16);
  b.rock(p(0, 1.8, 0), [1.41, 1.48, 1.41], '#278589', 0, true);
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12;
    const arc = (t: number) => p(Math.sin(a) * 1.37 * Math.cos(t), 1.8 + 1.46 * Math.sin(t), Math.cos(a) * 1.37 * Math.cos(t));
    for (let j = 0; j < 5; j++) b.beam(arc(j * 0.3), arc((j + 1) * 0.3), 0.064, gold);
    const wall = (r: number) => p(r * Math.sin(a), 0.96, r * Math.cos(a));
    b.box(wall(1.34), [0.47, 0.91, 0.16], walnut, [0, a, 0]);
    b.box(wall(1.39), [0.36, 0.76, 0.14], '#ffd979', [0, a, 0]);
    b.box(wall(1.47), [0.045, 0.78, 0.035], oak, [0, a, 0]);
  }
  for (const y of [0.2, 1.56, 1.82]) b.column(p(0, y, 0), 1.51, 1.51, 0.13, walnut, 20);
  b.column(p(0, 3.25, 0), 0.42, 0.3, 0.28, gold, 12);
  b.column(p(0, 3.65, 0), 0.1, 0.04, 0.74, walnut);
  b.rock(p(0, 4.06, 0), [0.21, 0.21, 0.21], gold);
  const telescope: Point = [0.98, -0.67, 0.4];
  const tube = (d: number) => p(-0.62 * d, 1.91 + 0.44 * d, 0.65 * d);
  b.column(tube(1.36), 0.29, 0.47, 1.78, '#325667', 16, telescope);
  for (const d of [1.26, 1.83, 2.24]) b.column(tube(d), 0.27 + 0.112 * d, 0.27 + 0.112 * d, 0.14, gold, 16, telescope);
  b.column(tube(2.32), 0.43, 0.42, 0.03, '#62dce1', 16, telescope);
}

/** Panel seams follow the envelope down to the throat. Basket and suspension stay in the same local frame. */
export function balloon() {
  const b = new Batch();
  const rings = [[1, 0.34], [1.22, 0.46], [1.73, 0.86], [2.46, 1.23], [2.98, 1.31], [3.52, 1.2], [3.96, 0.88], [4.25, 0.42], [4.31, 0]] as const;
  const atRing = (i: number, j: number): Point => {
    const [h, r] = rings[j]!;
    const a = TAU * i / 40, s = r * (i % 4 === 0 ? 0.943 : 1);
    return [s * Math.sin(a), h, s * Math.cos(a)];
  };
  for (let i = 0; i < 40; i++) {
    for (let j = 0; j < rings.length - 1; j++) {
      b.quad(atRing(i, j), atRing(i + 1, j), atRing(i + 1, j + 1), atRing(i, j + 1),
        j === 0 || j === 7 ? gold : Math.floor(i / 4) % 2 ? '#ec5135' : '#fff2c1');
      if (i % 4 === 0) b.beam(atRing(i, j), atRing(i, j + 1), 0.022, '#a8512e');
    }
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.beam([x * 0.24, 0.2, z * 0.24], [x * 0.42, 1.51, z * 0.42], 0.032, walnut);
  b.column([0, 0.97, 0], 0.32, 0.35, 0.15, walnut);
  b.column([0, 0.66, 0], 0.08, 0.03, 0.35, '#ffbe31');
  b.column([0, 0, 0], 0.35, 0.42, 0.49, oak, 8);
  for (const y of [-0.18, 0.2]) b.column([0, y, 0], 0.44, 0.44, 0.065, walnut, 8);
  for (let i = 0; i < 8; i++) b.rock([0.39 * Math.cos(i * TAU / 8), 0, 0.39 * Math.sin(i * TAU / 8)], [0.084, 0.13, 0.084], '#f5bd66');
  return b.finish();
}

export function bridge(b: Batch, from: Point, to: Point) {
  const dx = to[0] - from[0], dz = to[2] - from[2];
  const length = Math.hypot(dx, dz);
  const steps = Math.ceil(length / 0.26);
  const pos = (i: number, side: number, h: number): Point => {
    const t = i / steps;
    return at(from, t * dx + side * dz / length, t * (to[1] - from[1]) - 0.48 * Math.sin(t * Math.PI) + h, t * dz - side * dx / length);
  };
  for (let i = 0; i <= steps; i++) {
    b.box(pos(i, 0, 0), [1.38, 0.13, length / steps * 0.91], i % 3 ? '#c47c48' : '#e3a666', [0, Math.atan2(dx, dz), 0]);
    for (const side of [-0.56, 0.56]) {
      if (i % 4 === 0 || i === steps) {
        b.beam(pos(i, side, -0.17), pos(i, side, 0.85), 0.1, walnut);
        b.rock(pos(i, side, 0.87), [0.1, 0.11, 0.1], gold);
      }
      if (i > 0) for (const height of [-0.11, 0.34, 0.72]) b.beam(pos(i - 1, side, height), pos(i, side, height), 0.053, height > 0 ? '#b06e36' : walnut);
    }
  }
}
