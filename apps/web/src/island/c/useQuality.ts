import { useProgress } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import { e2eProbeEnabled } from '../E2EProbe';
import type { PointerGate } from './pointer';
import { localLevelStore, QualityController, type Level, type LevelChange, type LevelStore, type QualitySnapshot } from './quality';
import { COMPILE_GIVE_UP_S, GATE_STEP_S, IDLE_GIVE_UP_S, WARMUP_S } from './tier';

/** Frames above this are stalls: kept out of the readout's mean. */
export const MAX_SAMPLE_MS = 1000;
/** A waiting level change is also applied from a timer, so a stalled frame loop cannot hold it. */
export const POLL_MS = 250;

declare global {
  interface Window {
    /** Level changes of this page (`?e2e` only): when, from, to, why. */
    __islandLevelLog?: LevelChange[];
  }
}

export interface QualityEnv {
  search: string;
  store: LevelStore;
}

export function readQualityEnv(): QualityEnv {
  return { search: typeof window === 'undefined' ? '' : window.location.search, store: localLevelStore() };
}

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
 */
export function useQuality(
  ready: boolean,
  gate: PointerGate | null,
  paused = false,
  env: QualityEnv = readQualityEnv(),
): { state: QualityState; assetsReady: (level: Level) => void } {
  const gl = useThree((s) => s.gl);
  const [ctl] = useState(() => new QualityController(env.search, env.store));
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
  useEffect(() => {
    const canvas = gl.domElement;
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
    };
  }, [gl, ctl, quiet, publish]);

  useEffect(() => {
    const t = setInterval(() => {
      if (ctl.poll(quiet())) publish();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [ctl, quiet, publish]);

  useFrame((_, delta) => {
    if (ready) ctl.ready();
    // A frame between the room opening and the loop stopping is not a sample either.
    if (pausedRef.current) return;
    if (ctl.isPaused) ctl.resume();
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
