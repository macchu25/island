import { at, Batch, type Point, randomSequence, TAU } from './geometry';
import { bridge, observatory, windmill } from './buildings';

export const STATIONS: Point[] = [[-8.55, 0.98, -0.75], [0, 0.03, 2.67], [8.42, 1.37, -0.6]];
/** The balloons: the near one rides up and down by `ride`, the far one hangs still. */
export const BALLOONS: readonly { at: Point; scale: number; ride: number }[] = [
  { at: [8.65, 0.65, 7.2], scale: 0.92, ride: 0.35 },
  { at: [-6.7, 4.25, -10], scale: 0.48, ride: 0 },
];
const gold = '#f6bf50', timber = '#76462f';

function lantern(b: Batch, p: Point) {
  b.column(at(p, 0, 0.46, 0), 0.085, 0.075, 1, timber, 7);
  b.column(at(p, 0, 0.96, 0), 0.21, 0.14, 0.12, '#663729', 6);
  b.column(at(p, 0, 1.15, 0), 0.135, 0.185, 0.31, '#ffda6c', 6);
  b.column(at(p, 0, 1.43, 0), 0.24, 0, 0.26, '#5c4340', 6);
}

export function landscape(layer: number) {
  const b = new Batch();
  const random = randomSequence(82356);
  const pick = (colors: string[]) => colors[Math.floor(random() * colors.length)]!;
  const grass = ['#89bc51', '#699c8e', '#6db8b0'][layer]!;
  const cliff = ['#84716b', '#796564', '#675861', '#8a7c72', '#9a826a'];
  const pine = ['#216856', '#29795c', '#26825d', '#4c9a5c'];
  function tree(p: Point, h: number) {
    b.rock(at(p, 0, 0.012, 0), [h * 0.31, 0.037, h * 0.32], '#588445', h);
    b.column(at(p, 0, h * 0.23, 0), 0.076 * h, 0.04 * h, h * 0.53, timber, 6);
    // Scalloped branch tips, staggered so the sunlight breaks up the silhouette.
    for (let i = 0; i < 4; i++) {
      const r = h * (0.31 - i * 0.054);
      const y = h * (0.21 + i * 0.17);
      const crown = at(p, 0, y + 0.413 * h, 0);
      const knot = at(p, 0, y + 0.08 * h, 0);
      const edge = (j: number) => {
        const a = TAU * j / 18 + h * 6 + i;
        const s = j % 2 ? 0.72 : 1;
        return at(p, Math.sin(a) * s * r, y + (j % 2 ? 0.084 : 0) * h + Math.cos(3 * a) * h * 0.025, Math.cos(a) * s * r);
      };
      for (let j = 0; j < 18; j++) {
        const color = layer === 2 && i >= 2 ? ['#adcee4', '#edfaff'][i - 2]! : pine[i]!;
        b.tri(edge(j), edge(j + 1), crown, color);
        b.tri(edge(j + 1), edge(j), knot, '#235548');
      }
    }
  }

  function island(center: Point, radius: number, depth: number, detail = true) {
    const n = detail ? 26 : 13;
    const place = (a: number, r: number, y = 0) => at(center, Math.sin(a) * r * radius, y, Math.cos(a) * r * radius);
    const jitter = Array.from({ length: n }, () => 0.94 + random() * 0.11);
    const ring = (i: number, k: number, y: number) => place(i * TAU / n, k * jitter[i % n]!, y);
    const bands = [[0.97, 0], [1.01, -0.19], [0.98, -0.39], [0.85, -depth * 0.42], [0.58, -depth * 0.71], [0.18, -depth], [0, -depth * 1.04]] as const;
    for (let i = 0; i < n; i++) {
      b.tri(center, ring(i, 0.97, 0), ring(i + 1, 0.97, 0), grass);
      for (let band = 0; band < bands.length - 1; band++) {
        const [r, y] = bands[band]!, [r2, y2] = bands[band + 1]!;
        const color = band === 0 ? '#9cbe4d' : band === 1 ? '#527947' : band >= 4 ? '#544965' : pick(cliff);
        b.quad(ring(i, r, y), ring(i, r2, y2), ring(i + 1, r2, y2), ring(i + 1, r, y), color);
      }
      const a = i * TAU / n;
      const size = radius * (0.1 + random() * 0.129);
      b.rock(place(a, 0.8, -depth * 0.31), [size, depth * (0.22 + 0.35 * random()), size], pick(cliff), a);
      if (i % 2 === 0) b.rock(place(a + 0.2, 0.51, -depth * 0.64), [size, depth * 0.34, size], '#665664', a);
      if (!detail) continue;
      b.rock(place(a, 0.95, -0.13), [size * 0.63, 0.18 + random() * 0.16, size * 0.5], pick([grass, '#759f47', '#9fbe4a']), a);
      if (i % 3 === 0) {
        for (let j = 0; j < 6; j++) b.rock(place(a + 0.027 * Math.sin(j), 0.986 - 0.008 * j, -0.26 - j * 0.2),
          [0.19 - 0.015 * j, 0.24, 0.16], j % 2 ? '#528045' : '#376947');
      }
    }
    if (!detail) {
      for (let i = 0; i < 5; i++) tree(place(i * 4, random() * 0.68), radius * (0.39 + random() * 0.6));
      return;
    }
    for (let i = 0; i < 140; i++) {
      const a = random() * TAU;
      const p = place(a, 0.45 + random() * 0.49);
      if (Math.abs(p[0]) < 1.34 && p[2] > 0) continue;
      if (STATIONS.some(([x, , z]) => Math.hypot(x - p[0], z - p[2]) < 1.1)) continue;
      const s = 0.042 + 0.09 * random();
      if (i % 4 === 0) {
        b.rock(p, [s * 3.2, 0.025, s * 2.6], pick([grass, '#a5c952', '#6caa4b']), a);
        for (let j = -1; j < 2; j++) {
          const v = at(p, j * s, 0, j * j * s);
          b.tri(at(v, -0.07, 0, 0), at(v, 0.13, s * (1.3 + random()), 0.03), at(v, 0.04, 0, 0), '#518c42');
        }
      } else b.rock(p, [s, s * 1.22, s], pick(['#ffb535', '#faf0b8', '#f17c5c', '#9c81e4', '#aacc43']));
    }
  }

  island([0, 0, 0.7], 5.15, 5.4);
  island([-9, 0.95, -2.56], 3.38, 4.3);
  island([9, 1.34, -2.7], 3.45, 4.62);
  // Keep the route fixed. The landmarks above the cloud line change with altitude.
  for (const side of [-1, 1]) {
    const perch: Point = [side * 4.8, 1.9, -14];
    island(perch, 1.85, 3.35, false);
    if (layer === 1) {
      for (let j = 0; j < 4; j++) {
        const r = 0.48 - j * 0.085;
        b.column(at(perch, 0, 0.41 + j * 0.75, 0), r, r * 0.7, 0.82, '#41435c', 8);
        b.column(at(perch, 0, 0.79 + j * 0.75, 0), r + 0.18, r + 0.18, 0.13, gold, 12);
      }
      b.rock(at(perch, 0, 3.35, 0), [0.4, 0.63, 0.4], '#dfa4ff', 0, true);
    }
    if (layer === 2) {
      for (let i = -2; i <= 2; i++) {
        const h = 3.6 - Math.abs(i) * 0.85;
        const x = 0.52 * i;
        const color = i % 2 ? '#9f82f5' : '#67eace';
        b.column(at(perch, x, h / 2, 0), 0.36, 0.33, h, color, 6);
        b.column(at(perch, x, h + 0.35, 0), 0.33, 0, 0.7, '#b3fff5', 6);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const a = i * TAU / 9, d = 24 + random() * 8;
    island([Math.cos(a) * d, -7 + random() * 6, Math.sin(a) * d], 0.95 + random() * 1.45, 3 + random() * 3, false);
  }
  for (const side of [-1, 1]) {
    const h = side < 0 ? 0.95 : 1.34;
    bridge(b, [side * 4.14, 0.14, 0.37], [side * 6.63, h + 0.1, -1.58]);
    for (let i = 0; i < 20; i++) {
      const s = i * 0.2;
      const pos: Point = [side * s, 0.017, 1.2 + Math.sin(s * 1.23) * 0.55 + random() * 0.43];
      b.rock(pos, [0.34, 0.051, 0.36], pick(['#d4b284', '#dfc696', '#e9cd92']), s);
    }
    for (let i = 0; i < 8; i++) {
      const a = side * (1.73 + 0.16 * i);
      const h0 = 1.05 + random() * 2;
      tree([Math.sin(a) * 4.02, 0, 0.6 + Math.cos(a) * 3.96], h0);
      b.rock([Math.sin(a) * 3.6, 0.18, 0.6 + Math.cos(a) * 3.6], [0.58, 0.52, 0.65], pick(['#83a339', '#5d963f', '#95bc46', '#ea9b38']), a, true);
    }
    for (let i = 0; i < 6; i++) {
      const a = side * (0.94 + 0.52 * i);
      tree([side * 9 + Math.sin(a) * 2.58, h, -2.7 + Math.cos(a) * 2.62], 1.3 + random() * 1.61);
    }
    for (let i = 0; i < 12; i++) {
      const a = side * (0.5 + 0.079 * i);
      const foot: Point = [4.65 * Math.sin(a), 0, 0.7 + 4.65 * Math.cos(a)];
      const r = random() * 0.32 + 0.26;
      b.rock(foot, [r * 1.48, r * 1.15, r], pick(['#3b824f', '#609c48', '#adc742', '#83b34f']), a, true);
      if (i % 4 === 0) tree(foot, 1.25 + r * 1.4);
    }
    for (const pos of [[side * 4, 0, 1.33], [side * 6.9, h, -0.59], [side * 1.52, 0, 3.72]] as Point[]) lantern(b, pos);
  }
  windmill(b);
  observatory(b, [9.35, 1.34, -3.55]);
  // The pool and spillway share one lip. A small arched walkway crosses over the head of the falls.
  b.column([0, 0.045, 4.18], 1.24, 1.26, 0.08, '#37cddd', 24);
  b.box([0, 0.058, 5.12], [1.48, 0.075, 1.43], '#37cddd');
  for (let i = 0; i < 19; i++) {
    const x = (random() - 0.5) * 1.36;
    b.rock([x, 0.103, 3.72 + random() * 1.92], [0.045 + random() * 0.16, 0.007, 0.033], i % 2 ? '#aafff5' : '#6de1e2', 0.15);
  }
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    b.rock([side * (1 + 0.29 * Math.sin(i * 0.81)), 0.06, 3.52 + i * 0.39], [0.35, 0.27, 0.38], pick(['#958576', '#b4a391', '#9c997b']), i);
  }
  // Circular navigation plinth in the meadow, with inlaid brass points.
  for (const [r, y, color] of [[1.97, 0.078, timber], [1.93, 0.1, gold], [1.84, 0.12, '#367b7d'], [1.59, 0.14, '#edce8c']] as const)
    b.column([0, y, -0.54], r, r, 0.056, color, 36);
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const point = (angle: number, r: number): Point => [Math.sin(angle) * r, 0.18, -0.54 + Math.cos(angle) * r];
    b.tri(point(a - 0.5, 0.43), point(a + 0.5, 0.43), point(a, i % 2 ? 1 : 1.76), i % 2 ? '#ae6337' : '#376671');
  }
  b.column([0, 0.19, -0.54], 0.51, 0.49, 0.06, gold, 16);
  for (const p of STATIONS) {
    b.column(at(p, 0, 0.19, 0), 0.81, 0.7, 0.39, '#684538', 12);
    b.column(at(p, 0, 0.41, 0), 0.75, 0.75, 0.1, gold, 16);
    b.column(at(p, 0, 0.48, 0), 0.66, 0.66, 0.09, '#224858', 16);
  }
  return b.finish();
}
