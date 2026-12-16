import { DoubleSide, Frustum, Matrix4, type Camera, type InstancedMesh, type Material, type Mesh, type Object3D, type Sprite } from 'three';
import type { Level, QualitySource } from './quality';

/**
 * Island C stats (development only, `stats=1`, alias `rehearsal=1`). `tris` and `drawCalls` are the renderer's own
 * counters for one main-pass frame: frames that also render the shadow map are skipped, so the shadow pass is
 * never included. `islandTris` / `islandDrawCalls` subtract what the monsters drew in that frame.
 */
export interface IslandStats {
  /** Mean over the last STATS_WINDOW frames, stalls excluded. */
  fps: number;
  frameMs: number;
  /** -1 (shown as n/a) when no frame without the shadow pass was seen for SHADOW_NA_S, e.g. shadowMap.autoUpdate on. */
  tris: number;
  drawCalls: number;
  /** Shader programs the renderer holds (`renderer.info.programs`): the same number at every quality level. */
  programs: number;
  /** A level change is still landing (stages.ts); `level` is its target. */
  changing: boolean;
  /** Frames longer than MAX_SAMPLE_MS since the probe started (kept out of the mean). */
  stalls: number;
  /** Longest frame of the last STATS_WINDOW frames, stalls included. */
  maxFrameMs: number;
  /** Quality level, the session's ceiling (4 = none) and whether the level was forced or stored. */
  level: Level;
  ceiling: Level;
  source: QualitySource;
  dpr: number;
  /** Monster instances standing on the island. */
  monsters: number;
  monsterTris: number;
  islandTris: number;
  islandDrawCalls: number;
  /** Island files of the load queue (terrain, places, scatter): loaded, total, failed or timed out. */
  filesLoaded: number;
  filesTotal: number;
  filesFailed: number;
  /** Textures of the active level's set that failed or timed out. */
  texturesFailed: number;
  /** Unmasked renderer string (WEBGL_debug_renderer_info), else RENDERER, else 'unknown'. */
  gpu: string;
  /** Canvas drawing buffer in device pixels. */
  canvasWidth: number;
  canvasHeight: number;
  /** WebGL context lost and restored events of this session. */
  contextLost: number;
  contextRestored: number;
}

declare global {
  interface Window {
    __islandStats?: IslandStats;
  }
}

/** Frame samples in the mean. */
export const STATS_WINDOW = 120;
/** Seconds between two published readings (twice per second). */
export const STATS_PERIOD_S = 0.5;
/** Seconds without a frame free of the shadow pass after which tris and calls read n/a (-1). */
export const SHADOW_NA_S = 1;

/** Mean over the last STATS_WINDOW frame times (ms); zeros when there is no sample. */
export function summarize(frameMs: readonly number[]): { fps: number; frameMs: number } {
  const last = frameMs.slice(-STATS_WINDOW);
  if (last.length === 0) return { fps: 0, frameMs: 0 };
  const mean = last.reduce((a, b) => a + b, 0) / last.length;
  return { fps: 1000 / mean, frameMs: mean };
}

const frustum = new Frustum();
const projScreen = new Matrix4();

function drawCount(mesh: Mesh, start: number, count: number): number {
  const g = mesh.geometry;
  const total = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
  const s = Math.max(start, g.drawRange.start, 0);
  const e = Math.min(start + count, g.drawRange.start + g.drawRange.count, total);
  return Math.max(0, e - s);
}

/**
 * Triangles and draw calls the main pass draws for `root` (same visibility, layer, material and frustum
 * tests as the three.js renderer, which counts `instances x indices / 3` per draw; a transparent double-sided
 * material is drawn twice, back faces then front faces). Uses the world matrices of the last render.
 */
export function drawnCounts(root: Object3D, camera: Camera): { triangles: number; calls: number } {
  projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projScreen, camera.coordinateSystem);
  const out = { triangles: 0, calls: 0 };
  const visit = (o: Object3D) => {
    if (!o.visible) return;
    if (o.layers.test(camera.layers)) {
      const sprite = o as Sprite;
      const mesh = o as Mesh;
      if (sprite.isSprite) {
        if ((!o.frustumCulled || frustum.intersectsSprite(sprite)) && sprite.material.visible) {
          out.triangles += 2;
          out.calls += 1;
        }
      } else if (mesh.isMesh && (!o.frustumCulled || frustum.intersectsObject(o))) {
        const instances = (o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : 1;
        const draw = (m: Material | undefined, start: number, count: number) => {
          if (!m?.visible || instances === 0) return;
          const n = drawCount(mesh, start, count);
          if (n === 0) return;
          const passes = m.transparent && m.side === DoubleSide && !m.forceSinglePass ? 2 : 1;
          out.triangles += (passes * instances * n) / 3;
          out.calls += passes;
        };
        if (Array.isArray(mesh.material)) {
          for (const g of mesh.geometry.groups) draw(mesh.material[g.materialIndex ?? 0], g.start, g.count);
        } else {
          draw(mesh.material, 0, Infinity);
        }
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return out;
}

// Latest reading for the DOM overlay (outside the Canvas) and for scripts (`window.__islandStats`).
let current: IslandStats | null = null;
const listeners = new Set<() => void>();

export function publishStats(s: IslandStats | null): void {
  current = s;
  if (typeof window !== 'undefined') {
    if (s) window.__islandStats = s;
    else delete window.__islandStats;
  }
  for (const l of listeners) l();
}

export function subscribeStats(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getStats = (): IslandStats | null => current;

/**
 * When the last frame ran (performance.now() ms) and the longest gap between two frames this session. Stamped on
 * every frame by the probe (not through the twice-a-second publish), read by the plate's own timer, so a
 * scene whose frame loop stopped shows a growing number.
 */
const clock = { lastFrameAt: -1, longestGapMs: 0 };

export function markFrame(now: number): void {
  if (clock.lastFrameAt >= 0) clock.longestGapMs = Math.max(clock.longestGapMs, now - clock.lastFrameAt);
  clock.lastFrameAt = now;
}

/** The tab became visible again: the hidden time is not a gap. */
export function restartFrameGap(now: number): void {
  if (clock.lastFrameAt >= 0) clock.lastFrameAt = now;
}

export function resetFrameClock(): void {
  clock.lastFrameAt = -1;
  clock.longestGapMs = 0;
}

export const frameClock = (): { lastFrameAt: number; longestGapMs: number } => ({ ...clock });
