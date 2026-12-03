import { useProgress } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import { e2eProbeEnabled } from '../E2EProbe';
import { guardStaleDeletes } from './contextGuard';
import { getQualityPref, subscribeQualityPref } from './qualityPref';
import type { PointerGate } from './pointer';
import {
  localLevelStore,
  QualityController,
  sweepEnabled,
  SWEEP_LEVELS,
  SWEEP_STEP_MS,
  WATCHDOG_TICK_MS,
  type Level,
  type LevelChange,
  type LevelStore,
  type QualityPref,
  type QualitySnapshot,
} from './quality';
import { COMPILE_GIVE_UP_S, GATE_STEP_S, IDLE_GIVE_UP_S, WARMUP_S } from './tier';

/** Frames above this are stalls: kept out of the readout's mean. */
export const MAX_SAMPLE_MS = 1000;
/** A waiting level change is also applied from a timer, so a stalled frame loop cannot hold it. */
export const POLL_MS = 250;

/** One step of the development sweep (`qsweep=1`). */
export interface SweepStep {
  level: Level;
  /** renderer.info.programs before the step and at its end. */
  progsBefore: number;
  progsAfter: number;
  /** Longest frame of the step (ms). */
  longestFrameMs: number;
  /** Most `initTexture` calls in one frame of the step. */
  maxUploadsPerFrame: number;
  /** Most new GPU textures (rise of renderer.info.memory.textures) in one frame of the step, shadow map frames apart. */
  maxNewTexturesPerFrame: number;
  /** Same, in frames where the shadow map was resized (its new depth texture). */
  maxNewTexturesShadowFrame: number;
  frames: number;
}

declare global {
  interface Window {
    /** Level changes of this page (`?e2e` only): when, from, to, why. */
    __islandLevelLog?: LevelChange[];
    /** The development sweep's steps (`qsweep=1`). */
    __islandSweepLog?: SweepStep[];
  }
}

export interface QualityEnv {
  search: string;
  store: LevelStore;
  /** The player's preference at mount (default 'auto'); later choices come from the live store (qualityPref.ts). */
  pref?: QualityPref;
}

export function readQualityEnv(): QualityEnv {
  return { search: typeof window === 'undefined' ? '' : window.location.search, store: localLevelStore(), pref: getQualityPref() };
}

const DEV = import.meta.env.DEV;

/** The controller's snapshot plus `generation`, which counts restored WebGL contexts (the rebuild key). */
export interface QualityState extends QualitySnapshot {
  generation: number;
}

/**
 * Runs the quality controller (quality.ts) in the frame loop. Before `ready` nothing is sampled. A change waits
 * until `gate` is quiet (no pointer down on the canvas, POINTER_QUIET_MS after the release). The canvas'
 * `webglcontextlost` is prevented (so the browser may restore the context) and drops a level; `webglcontextrestored`
 * bumps `generation` so the scene rebuilds what three.js does not (environment, static shadow map).
 * `assetsReady(level)` tells the controller that level's textures are applied.
 * `paused` is true while a full-screen room covers the island (PauseBehindRooms stops the frame loop): treated like
 * a hidden tab, so nothing is sampled, nothing changes, and the frames right after it are not judged. The resume is
 * signalled from the first frame after the pause (a frame can run before an effect would).
 * A WATCHDOG_TICK_MS timer runs the controller's watchdog (no frame for WATCHDOG_MS: two levels down on the next frame).
 * The player's preference starts from `env.pref` (by default the live, in-memory one, so a failed storage write does
 * not matter); every choice in the live store ("Cài đặt"), the same level again included, goes to the controller at
 * once, which ignores what changes nothing (behind a room it is applied on resume, by the first frame after it).
 */
export function useQuality(
  ready: boolean,
  gate: PointerGate | null,
  paused = false,
  env: QualityEnv = readQualityEnv(),
): { state: QualityState; assetsReady: (level: Level) => void } {
  const gl = useThree((s) => s.gl);
  const sweep = sweepEnabled(env.search, DEV);
  // The sweep starts at level 0 as a forced level (never measured, never stored).
  const [ctl] = useState(() => new QualityController(sweep ? '?quality=0' : env.search, env.store, undefined, env.pref ?? 'auto'));
  const [state, setState] = useState<QualityState>(() => ({ ...ctl.snapshot(), generation: 0 }));
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const quiet = useCallback(() => gateRef.current?.quiet() ?? true, []);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  useEffect(() => {
    if (paused) ctl.pause();
  }, [paused, ctl]);
  const publish = useCallback((restored = false) => setState((s) => ({ ...ctl.snapshot(), generation: s.generation + (restored ? 1 : 0) })), [ctl]);

  useEffect(() => {
    if (e2eProbeEnabled()) window.__islandLevelLog = ctl.changes;
  }, [ctl]);

  // The live preference: every choice goes to the controller (choosing the level in use after a safety drop puts it
  // back); the controller itself ignores a choice that changes nothing.
  useEffect(
    () => subscribeQualityPref(() => {
      if (ctl.setPreference(getQualityPref())) publish();
    }),
    [ctl, publish],
  );

  // A hidden tab runs no frames, so the first frame after it is visible again spans the hidden time: skip it.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (!document.hidden) ctl.tabVisible();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [ctl]);

  // Registered after the renderer's own listeners, so three.js has restored its GL state before the rebuild runs.
  // The delete guard (contextGuard.ts) keeps disposals after a restore from deleting objects of the lost context.
  useEffect(() => {
    const canvas = gl.domElement;
    let guard: { remove(): void } | null = null;
    try {
      guard = guardStaleDeletes(gl.getContext(), canvas);
    } catch {
      // No context to guard (a mocked renderer): nothing to delete either.
    }
    const onLost = (e: Event) => {
      e.preventDefault();
      ctl.contextLost(quiet());
      publish();
    };
    const onRestored = () => {
      ctl.contextRestored(quiet());
      publish(true);
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost, false);
      canvas.removeEventListener('webglcontextrestored', onRestored, false);
      guard?.remove();
    };
  }, [gl, ctl, quiet, publish]);

  useEffect(() => {
    const t = setInterval(() => {
      if (ctl.poll(quiet())) publish();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [ctl, quiet, publish]);

  useQualitySweep(sweep && ready, ctl, publish);

  // The watchdog: a frame loop that stopped (frames stamped by `frame`) drops two levels when frames come back.
  // Its own timer, so it runs whether or not the readout is shown.
  useEffect(() => {
    const t = setInterval(() => {
      ctl.watchdog(typeof document === 'undefined' || !document.hidden);
    }, WATCHDOG_TICK_MS);
    return () => clearInterval(t);
  }, [ctl]);

  useFrame((_, delta) => {
    if (ready) ctl.ready();
    // A frame between the room opening and the loop stopping is not a sample either.
    if (pausedRef.current) return;
    if (ctl.isPaused && ctl.resume()) publish();
    if (typeof document !== 'undefined' && document.hidden) return;
    if (ctl.frame(delta * 1000, quiet())) publish();
  });

  const assetsReady = useCallback((level: Level) => ctl.assetsReady(level), [ctl]);
  return { state, assetsReady };
}

/**
 * True once the scene is ready to be measured (design 6.3: after everything has loaded and textures are
 * uploaded): the island files have settled, the loading manager is idle (monster models included), the
 * shaders are compiled (`gl.compileAsync`, best effort) and WARMUP_S of rendered frames have passed with the
 * manager still idle. A load that starts during the warm-up restarts it. A manager that stays busy for
 * IDLE_GIVE_UP_S (a hung request) or a compile that does not report done within COMPILE_GIVE_UP_S is not
 * waited for. One frame adds at most GATE_STEP_S to the warm-up and compile counters, so a stall cannot finish
 * them alone (the idle give-up counts real time). Never goes back to false.
 */
export function useIslandReady(filesSettled: boolean): boolean {
  const [ready, setReady] = useState(false);
  const s = useRef({ waited: 0, compile: 'none' as 'none' | 'running' | 'done', compileWaited: 0, warm: 0 });
  useFrame(({ gl, scene, camera }, delta) => {
    if (ready || !filesSettled) return;
    const st = s.current;
    st.waited += delta;
    const idle = !useProgress.getState().active || st.waited >= IDLE_GIVE_UP_S;
    if (!idle) {
      st.warm = 0;
      return;
    }
    if (st.compile === 'none') {
      st.compile = 'running';
      const done = () => {
        st.compile = 'done';
      };
      try {
        void Promise.resolve(gl.compileAsync(scene, camera)).then(done, done);
      } catch {
        done();
      }
    }
    const step = Math.min(delta, GATE_STEP_S);
    if (st.compile === 'running') {
      st.compileWaited += step;
      if (st.compileWaited < COMPILE_GIVE_UP_S) return;
      st.compile = 'done';
    }
    st.warm += step;
    if (st.warm >= WARMUP_S) setReady(true);
  });
  return ready;
}

/**
 * `qsweep=1`, development builds only: once the scene is ready, steps the (forced) level through SWEEP_LEVELS every SWEEP_STEP_MS and logs,
 * per step, the shader program count before and after, the longest frame, the most `initTexture` calls in one frame
 * and the largest rise of renderer.info.memory.textures in one frame (`window.__islandSweepLog`).
 */
function useQualitySweep(on: boolean, ctl: QualityController, publish: () => void) {
  const gl = useThree((s) => s.gl);
  const rec = useRef<{ step: SweepStep | null; uploads: number; textures: number; shadowAt: number }>({ step: null, uploads: 0, textures: -1, shadowAt: -1 });
  useEffect(() => {
    if (!on) return;
    const log: SweepStep[] = [];
    window.__islandSweepLog = log;
    const r = rec.current;
    const init = gl.initTexture.bind(gl);
    gl.initTexture = (t) => {
      r.uploads += 1;
      init(t);
    };
    const begin = (level: Level) => {
      if (r.step) r.step.progsAfter = gl.info.programs?.length ?? 0;
      r.step = { level, progsBefore: gl.info.programs?.length ?? 0, progsAfter: 0, longestFrameMs: 0, maxUploadsPerFrame: 0, maxNewTexturesPerFrame: 0, maxNewTexturesShadowFrame: 0, frames: 0 };
      log.push(r.step);
    };
    begin(ctl.level);
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      if (i >= SWEEP_LEVELS.length) {
        if (r.step) r.step.progsAfter = gl.info.programs?.length ?? 0;
        r.step = null;
        clearInterval(t);
        return;
      }
      begin(SWEEP_LEVELS[i]!);
      if (ctl.force(SWEEP_LEVELS[i]!)) publish();
    }, SWEEP_STEP_MS);
    return () => {
      clearInterval(t);
      gl.initTexture = init;
    };
  }, [on, gl, ctl, publish]);
  // Runs before the scene's own frame callbacks of the same frame are counted: the numbers of frame n are read at n + 1.
  useFrame((_, delta) => {
    const r = rec.current;
    const step = r.step;
    const textures = gl.info.memory.textures;
    if (!on || !step) {
      r.textures = textures;
      return;
    }
    step.frames += 1;
    step.longestFrameMs = Math.max(step.longestFrameMs, Math.round(delta * 1000));
    step.maxUploadsPerFrame = Math.max(step.maxUploadsPerFrame, r.uploads);
    const rise = r.textures >= 0 ? textures - r.textures : 0;
    if (r.shadowAt === gl.info.render.frame - 1) step.maxNewTexturesShadowFrame = Math.max(step.maxNewTexturesShadowFrame, rise);
    else step.maxNewTexturesPerFrame = Math.max(step.maxNewTexturesPerFrame, rise);
    r.uploads = 0;
    r.textures = textures;
    // The shadow pass of the coming render (a static map renders only on request).
    r.shadowAt = gl.shadowMap.needsUpdate ? gl.info.render.frame : -1;
  });
}
