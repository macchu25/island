import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import type { Object3D } from 'three';
import { useIslandCManifest } from './manifest';
import type { FileCounts } from './Modules';
import type { QualityState } from './useQuality';
import { drawnCounts, getStats, publishStats, SHADOW_NA_S, STATS_PERIOD_S, STATS_WINDOW, subscribeStats, summarize, type IslandStats } from './stats';
import { MAX_SAMPLE_MS } from './useQuality';

/**
 * Inside the Canvas, rehearsal mode only. Each frame it runs before the render, so `gl.info.render` still
 * holds the previous frame's totals (three.js resets them at the start of every render, then draws the shadow
 * map, then the scene). A frame that renders the shadow map is flagged and its totals are skipped, so every
 * reading is one main pass without the shadow pass. If no such frame comes for SHADOW_NA_S (shadowMap.autoUpdate
 * on), tris and calls are published as -1 (n/a), never as a stale 0. Frames over MAX_SAMPLE_MS stay out of the mean
 * but are counted as stalls, and the window's longest frame includes them. Publishes every STATS_PERIOD_S seconds.
 */
export function IslandStatsProbe({ quality, files }: { quality: QualityState; files: FileCounts }) {
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const filesRef = useRef(files);
  filesRef.current = files;
  const r = useRef({ samples: [] as number[], deltas: [] as number[], stalls: 0, since: 0, sinceSteady: 0, shadowFrame: true, tris: 0, calls: 0, sun: null as Object3D | null });
  useEffect(() => () => publishStats(null), []);
  useFrame(({ gl, scene, camera }, delta) => {
    const s = r.current;
    if (!s.shadowFrame) {
      s.tris = gl.info.render.triangles;
      s.calls = gl.info.render.calls;
      s.sinceSteady = 0;
    } else {
      s.sinceSteady += delta;
    }
    // Shadow refreshes come from React effects, never from a frame callback, so this flag holds for the render below.
    // With no shadow-casting light (level 0) three.js returns before clearing needsUpdate and draws no shadow pass.
    if (!s.sun || s.sun.parent === null) s.sun = scene.getObjectByName('sun') ?? null;
    const casts = s.sun ? s.sun.castShadow : true;
    s.shadowFrame = casts && gl.shadowMap.enabled && (gl.shadowMap.autoUpdate || gl.shadowMap.needsUpdate);
    const ms = delta * 1000;
    if (ms <= MAX_SAMPLE_MS) {
      s.samples.push(ms);
      if (s.samples.length > STATS_WINDOW) s.samples.shift();
    } else {
      s.stalls += 1;
    }
    s.deltas.push(ms);
    if (s.deltas.length > STATS_WINDOW) s.deltas.shift();
    s.since += delta;
    if (s.since < STATS_PERIOD_S) return;
    s.since = 0;
    const monsters = scene.getObjectByName('island-monsters');
    const m = monsters ? drawnCounts(monsters, camera) : { triangles: 0, calls: 0 };
    const na = casts && gl.shadowMap.enabled && gl.shadowMap.autoUpdate ? true : s.sinceSteady >= SHADOW_NA_S;
    publishStats({
      ...summarize(s.samples),
      stalls: s.stalls,
      maxFrameMs: Math.max(0, ...s.deltas),
      tris: na ? -1 : s.tris,
      drawCalls: na ? -1 : s.calls,
      level: qualityRef.current.level,
      ceiling: qualityRef.current.ceiling,
      source: qualityRef.current.source,
      dpr: gl.getPixelRatio(),
      monsters: monsters?.children.length ?? 0,
      monsterTris: m.triangles,
      islandTris: na ? -1 : Math.max(0, s.tris - m.triangles),
      islandDrawCalls: na ? -1 : Math.max(0, s.calls - m.calls),
      filesLoaded: filesRef.current.loaded,
      filesTotal: filesRef.current.total,
      filesFailed: filesRef.current.failed,
      texturesFailed: filesRef.current.texturesFailed,
    });
  });
  return null;
}

// Development readout, not player text: opaque plate, bottom left, never takes pointer input.
const PLATE: CSSProperties = {
  position: 'fixed',
  left: 0,
  bottom: 0,
  zIndex: 60,
  margin: 0,
  padding: 12,
  fontFamily: 'monospace',
  fontSize: 14,
  lineHeight: 1.35,
  whiteSpace: 'pre',
  background: '#111418',
  color: '#f2f4f5',
  pointerEvents: 'none',
};

const int = (n: number) => Math.round(n).toLocaleString('en-US');
const count = (n: number) => (n < 0 ? 'n/a' : int(n));

/** `classicShown`: the island C manifest failed and the classic island is drawn, so no reading is island C. */
export function statsText(s: IslandStats | null, classicShown = false): string {
  if (classicShown) return 'island c: not loaded (classic shown)';
  if (!s) return 'stats: waiting';
  return [
    `fps    ${s.fps.toFixed(1)}  ${s.frameMs.toFixed(1)} ms`,
    `tris   ${s.tris < 0 ? 'n/a (shadow auto)' : int(s.tris)}`,
    `island ${count(s.islandTris)}`,
    `calls  ${count(s.drawCalls)}  island ${count(s.islandDrawCalls)}`,
    `level  ${s.level}${s.ceiling < 4 ? `  max ${s.ceiling}` : ''}${s.source ? `  ${s.source}` : ''}  dpr ${s.dpr.toFixed(2)}`,
    `mons   ${s.monsters}`,
    `files  ${s.filesLoaded}/${s.filesTotal}  failed ${s.filesFailed}${s.texturesFailed > 0 ? `  tex failed ${s.texturesFailed}` : ''}`,
    `stall  ${s.stalls}  (max ${Math.round(s.maxFrameMs)} ms)`,
  ].join('\n');
}

/** DOM plate over the Canvas. The caller renders it only in rehearsal mode. */
export function StatsOverlay() {
  const s = useSyncExternalStore(subscribeStats, getStats, () => null);
  // Same query as the island view (no second fetch): failed means the classic island is showing.
  const classicShown = useIslandCManifest().failed;
  return (
    <pre data-testid="island-stats" style={PLATE}>
      {statsText(s, classicShown)}
    </pre>
  );
}
