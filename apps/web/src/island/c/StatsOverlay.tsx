import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import type { Tier } from './slots';
import { drawnCounts, getStats, publishStats, STATS_PERIOD_S, STATS_WINDOW, subscribeStats, summarize, type IslandStats } from './stats';
import { MAX_SAMPLE_MS } from './useTier';

/**
 * Inside the Canvas, rehearsal mode only. Each frame it runs before the render, so `gl.info.render` still
 * holds the previous frame's totals (three.js resets them at the start of every render, then draws the shadow
 * map, then the scene). A frame that renders the shadow map is flagged and its totals are skipped, so every
 * reading is one main pass without the shadow pass. Publishes a reading every STATS_PERIOD_S seconds.
 */
export function IslandStatsProbe({ tier }: { tier: Tier }) {
  const tierRef = useRef(tier);
  tierRef.current = tier;
  const r = useRef({ samples: [] as number[], since: 0, shadowFrame: true, tris: 0, calls: 0 });
  useEffect(() => () => publishStats(null), []);
  useFrame(({ gl, scene, camera }, delta) => {
    const s = r.current;
    if (!s.shadowFrame) {
      s.tris = gl.info.render.triangles;
      s.calls = gl.info.render.calls;
    }
    // Shadow refreshes come from React effects, never from a frame callback, so this flag holds for the render below.
    s.shadowFrame = gl.shadowMap.enabled && (gl.shadowMap.autoUpdate || gl.shadowMap.needsUpdate);
    const ms = delta * 1000;
    if (ms <= MAX_SAMPLE_MS) {
      s.samples.push(ms);
      if (s.samples.length > STATS_WINDOW) s.samples.shift();
    }
    s.since += delta;
    if (s.since < STATS_PERIOD_S) return;
    s.since = 0;
    const monsters = scene.getObjectByName('island-monsters');
    const m = monsters ? drawnCounts(monsters, camera) : { triangles: 0, calls: 0 };
    publishStats({
      ...summarize(s.samples),
      tris: s.tris,
      drawCalls: s.calls,
      tier: tierRef.current,
      dpr: gl.getPixelRatio(),
      monsters: monsters?.children.length ?? 0,
      monsterTris: m.triangles,
      islandTris: Math.max(0, s.tris - m.triangles),
      islandDrawCalls: Math.max(0, s.calls - m.calls),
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

export function statsText(s: IslandStats | null): string {
  if (!s) return 'stats: waiting';
  return [
    `fps    ${s.fps.toFixed(1)}  ${s.frameMs.toFixed(1)} ms`,
    `tris   ${int(s.tris)}`,
    `island ${int(s.islandTris)}`,
    `calls  ${s.drawCalls}  island ${s.islandDrawCalls}`,
    `tier   ${s.tier}  dpr ${s.dpr.toFixed(2)}`,
    `mons   ${s.monsters}`,
  ].join('\n');
}

/** DOM plate over the Canvas. The caller renders it only in rehearsal mode. */
export function StatsOverlay() {
  const s = useSyncExternalStore(subscribeStats, getStats, () => null);
  return (
    <pre data-testid="island-stats" style={PLATE}>
      {statsText(s)}
    </pre>
  );
}
