import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import type { Object3D, WebGLRenderer } from 'three';
import { useIslandCManifest } from './manifest';
import type { FileCounts } from './Modules';
import type { QualityState } from './useQuality';
import {
  drawnCounts,
  frameClock,
  getStats,
  markFrame,
  publishStats,
  resetFrameClock,
  restartFrameGap,
  SHADOW_NA_S,
  STATS_PERIOD_S,
  STATS_WINDOW,
  subscribeStats,
  summarize,
  type IslandStats,
} from './stats';
import { MAX_SAMPLE_MS } from './useQuality';

const now = () => (typeof performance === 'undefined' ? Date.now() : performance.now());

/** The unmasked renderer string, else RENDERER; 'unknown' when neither can be read (mock or lost context). */
export function gpuName(gl: WebGLRenderer): string {
  try {
    const ctx = gl.getContext();
    const ext = ctx.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
    const v: unknown = ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
    return typeof v === 'string' && v.length > 0 ? v : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Inside the Canvas, `stats=1` (alias `rehearsal=1`) only. Every frame (unless the context is lost) stamps the frame clock. Each frame it runs before the render, so `gl.info.render` still
 * holds the previous frame's totals (three.js resets them at the start of every render, then draws the shadow
 * map, then the scene). A frame that renders the shadow map is flagged and its totals are skipped, so every
 * reading is one main pass without the shadow pass. If no such frame comes for SHADOW_NA_S (shadowMap.autoUpdate
 * on), tris and calls are published as -1 (n/a), never as a stale 0. Frames over MAX_SAMPLE_MS stay out of the mean
 * but are counted as stalls, and the window's longest frame includes them. Publishes every STATS_PERIOD_S seconds.
 */
export function IslandStatsProbe({
  quality,
  files,
  paused = false,
  changing,
}: {
  quality: QualityState;
  files: FileCounts;
  paused?: boolean;
  /** True while a level change is landing. */
  changing?: () => boolean;
}) {
  const changingRef = useRef(changing);
  changingRef.current = changing;
  // Behind a room (paused) no frame is drawn; the pause, like a hidden tab, is not a gap.
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const wasPaused = useRef(false);
  useEffect(() => {
    if (paused) wasPaused.current = true;
  }, [paused]);
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const filesRef = useRef(files);
  filesRef.current = files;
  const r = useRef({ samples: [] as number[], deltas: [] as number[], stalls: 0, since: 0, sinceSteady: 0, shadowFrame: true, tris: 0, calls: 0, sun: null as Object3D | null, gpu: '' });
  useEffect(() => {
    resetFrameClock();
    const onVisibility = () => {
      if (!document.hidden) restartFrameGap(now());
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      publishStats(null);
      resetFrameClock();
    };
  }, []);
  useFrame(({ gl, scene, camera }, delta) => {
    const s = r.current;
    if (pausedRef.current) return;
    if (wasPaused.current) {
      wasPaused.current = false;
      restartFrameGap(now());
    }
    // A lost context draws nothing (also with a forced level, whose controller ignores the loss): the frame clock
    // keeps the last real frame and the frame is not a sample.
    const lost = qualityRef.current.contextLost > qualityRef.current.contextRestored;
    if (lost) {
      s.since += delta;
      if (s.since < STATS_PERIOD_S) return;
      s.since = 0;
      // Only the quality fields move; the last real reading stays.
      const prev = getStats();
      const q = qualityRef.current;
      if (prev) publishStats({ ...prev, level: q.level, ceiling: q.ceiling, source: q.source, contextLost: q.contextLost, contextRestored: q.contextRestored });
      return;
    }
    markFrame(now());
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
    if (!s.gpu) s.gpu = gpuName(gl);
    const q = qualityRef.current;
    publishStats({
      ...summarize(s.samples),
      stalls: s.stalls,
      maxFrameMs: Math.max(0, ...s.deltas),
      tris: na ? -1 : s.tris,
      drawCalls: na ? -1 : s.calls,
      programs: gl.info.programs?.length ?? 0,
      changing: changingRef.current?.() ?? false,
      level: q.level,
      ceiling: q.ceiling,
      source: q.source,
      dpr: gl.getPixelRatio(),
      monsters: monsters?.children.length ?? 0,
      monsterTris: m.triangles,
      islandTris: na ? -1 : Math.max(0, s.tris - m.triangles),
      islandDrawCalls: na ? -1 : Math.max(0, s.calls - m.calls),
      filesLoaded: filesRef.current.loaded,
      filesTotal: filesRef.current.total,
      filesFailed: filesRef.current.failed,
      texturesFailed: filesRef.current.texturesFailed,
      gpu: s.gpu,
      canvasWidth: gl.domElement.width,
      canvasHeight: gl.domElement.height,
      contextLost: q.contextLost,
      contextRestored: q.contextRestored,
    });
  });
  return null;
}

// Development readout, not player text: opaque plate, bottom left; only the copy button takes pointer input.
/**
 * Top of the plate (css px): at the left edge just below the HUD's player plate (top left, about 120 px tall with its
 * margin), so it covers no HUD piece (the running rows sit bottom left, the extractor and the quests in the right
 * column, the command button bottom right).
 */
export const PLATE_TOP = 136;

const PLATE: CSSProperties = {
  position: 'fixed',
  left: 0,
  top: PLATE_TOP,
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

const COPY: CSSProperties = {
  position: 'absolute',
  top: 6,
  right: 6,
  padding: '2px 8px',
  fontFamily: 'monospace',
  fontSize: 12,
  background: '#2a3038',
  color: '#f2f4f5',
  border: '1px solid #4a525c',
  borderRadius: 4,
  cursor: 'pointer',
  pointerEvents: 'auto',
};

/** Renderer strings longer than this are cut on the plate (the copied text keeps them whole). */
export const GPU_CHARS = 40;
/** The plate's own timer (ms): the last frame line grows even when no frame runs. */
export const PLATE_TICK_MS = 500;

const int = (n: number) => Math.round(n).toLocaleString('en-US');
const count = (n: number) => (n < 0 ? 'n/a' : int(n));
const secs = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1);

export interface TextClock {
  now?: number;
  lastFrameAt?: number;
  longestGapMs?: number;
  /** Whole renderer string (the copied text). */
  full?: boolean;
}

/** `classicShown`: the island C manifest failed and the classic island is drawn, so no reading is island C. */
export function statsText(s: IslandStats | null, classicShown = false, clock: TextClock = {}): string {
  if (classicShown) return 'island c: not loaded (classic shown)';
  if (!s) return 'stats: waiting';
  const gpu = clock.full || s.gpu.length <= GPU_CHARS ? s.gpu : `${s.gpu.slice(0, GPU_CHARS - 1)}…`;
  const t = clock.now ?? now();
  const last = clock.lastFrameAt ?? -1;
  const gap = last >= 0 ? t - last : 0;
  return [
    `fps    ${s.fps.toFixed(1)}  ${s.frameMs.toFixed(1)} ms`,
    `tris   ${s.tris < 0 ? 'n/a (shadow auto)' : int(s.tris)}`,
    `island ${count(s.islandTris)}`,
    `calls  ${count(s.drawCalls)}  island ${count(s.islandDrawCalls)}`,
    `progs  ${s.programs}`,
    `level  ${s.level}${s.changing ? '  changing' : ''}${s.ceiling < 4 ? `  max ${s.ceiling}` : ''}${s.source ? `  ${s.source}` : ''}`,
    `px     ${s.canvasWidth}x${s.canvasHeight}  ${((s.canvasWidth * s.canvasHeight) / 1e6).toFixed(1)} MP  ratio ${s.dpr.toFixed(2)}`,
    `gpu    ${gpu}`,
    `mons   ${s.monsters}`,
    `files  ${s.filesLoaded}/${s.filesTotal}  failed ${s.filesFailed}${s.texturesFailed > 0 ? `  tex failed ${s.texturesFailed}` : ''}`,
    `ctx    lost ${s.contextLost}  restored ${s.contextRestored}`,
    last >= 0 ? `last frame ${secs(gap)} s  longest gap ${secs(Math.max(clock.longestGapMs ?? 0, gap))} s` : 'last frame n/a',
    `stall  ${s.stalls}  (max ${Math.round(s.maxFrameMs)} ms)`,
  ].join('\n');
}

/** Clipboard API when there is one (secure context), else a hidden textarea and execCommand('copy'). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Not allowed (plain http, no focus): try the old way.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** DOM plate over the Canvas. The caller renders it only with `stats=1` (alias `rehearsal=1`). */
export function StatsOverlay() {
  const s = useSyncExternalStore(subscribeStats, getStats, () => null);
  // Same query as the island view (no second fetch): failed means the classic island is showing.
  const classicShown = useIslandCManifest().failed;
  // Re-render from a timer, not from the frame loop: a frozen scene shows a growing `last frame`.
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setT(now()), PLATE_TICK_MS);
    return () => clearInterval(id);
  }, []);
  const [copied, setCopied] = useState<'copy' | 'copied' | 'failed'>('copy');
  useEffect(() => {
    if (copied === 'copy') return;
    const id = setTimeout(() => setCopied('copy'), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  const onCopy = () => {
    void copyText(statsText(getStats(), classicShown, { now: now(), ...frameClock(), full: true })).then((ok) => setCopied(ok ? 'copied' : 'failed'));
  };
  return (
    <pre data-testid="island-stats" style={PLATE}>
      <span>{statsText(s, classicShown, { now: t, ...frameClock() })}</span>
      <button type="button" style={COPY} onClick={onCopy}>
        {copied}
      </button>
    </pre>
  );
}
