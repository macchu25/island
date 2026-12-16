import type { HeightGrid } from '../mining/manifest';
import type { IslandLayout } from './layout';

/**
 * Width (world units) over which the camera target's ground is smoothed: a 4 high wall becomes a ramp about this wide,
 * so the view glides up and down instead of jumping when the target crosses it. Plots, glows, signs and monsters keep
 * the exact heights (they never read the smoothed copy).
 */
export const TARGET_SMOOTH_WIDTH = 7;

/**
 * A smoothed copy of a height grid, sampled bilinearly (as groundHeight samples the exact one; sea cells count as 0).
 * The filter is a box applied twice along each axis (a tent): half-width k cells with 4k step about `width`, at
 * least one cell. Built once; a lookup is a few multiplications.
 */
export function smoothGround(grid: HeightGrid | null, width = TARGET_SMOOTH_WIDTH): (x: number, z: number) => number {
  if (!grid) return () => 0;
  const { x0, z0, step, nx, nz } = grid;
  const k = Math.max(1, Math.round(width / (4 * step)));
  let a = Float64Array.from(grid.y, (v) => Math.max(0, v));
  let b = new Float64Array(a.length);
  const pass = (src: Float64Array, dst: Float64Array, alongX: boolean) => {
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        let s = 0;
        for (let d = -k; d <= k; d++) {
          const ii = alongX ? Math.min(nx - 1, Math.max(0, i + d)) : i;
          const jj = alongX ? j : Math.min(nz - 1, Math.max(0, j + d));
          s += src[jj * nx + ii]!;
        }
        dst[j * nx + i] = s / (2 * k + 1);
      }
    }
  };
  for (const alongX of [true, true, false, false]) {
    pass(a, b, alongX);
    [a, b] = [b, a];
  }
  const y = a;
  return (x, z) => {
    const fx = Math.min(Math.max((x - x0) / step, 0), nx - 1);
    const fz = Math.min(Math.max((z - z0) / step, 0), nz - 1);
    const i = Math.min(Math.floor(fx), nx - 2);
    const j = Math.min(Math.floor(fz), nz - 2);
    const u = fx - i;
    const v = fz - j;
    const at = (p: number, q: number) => y[q * nx + p]!;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/**
 * The ground the layout promises, for a camera target before (or without) a terrain grid: every plot is flat at its y
 * inside r, and between plots the height blends by inverse squared distance to each plot's rim. Smooth everywhere,
 * exact on the plots. Peaks are left out: the target rests on the land the plots stand on, not on mountain tops.
 */
export function layoutGround(layout: Pick<IslandLayout, 'buildings' | 'habitats'>): (x: number, z: number) => number {
  const plots = [...Object.values(layout.buildings), ...Object.values(layout.habitats)];
  return (x, z) => {
    let sw = 0;
    let sy = 0;
    for (const p of plots) {
      const e = Math.max(0, Math.hypot(x - p.x, z - p.z) - p.r);
      const w = 1 / (e * e + 0.01);
      sw += w;
      sy += w * p.y;
    }
    return sw > 0 ? sy / sw : 0;
  };
}
