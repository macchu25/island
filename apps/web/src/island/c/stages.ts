import { useFrame } from '@react-three/fiber';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Level } from './quality';

/**
 * A level change lands in stages, each in its own frame, in this order:
 * 1. textures: the next level's textures are uploaded over frames (one per frame) and then switched in (materials.ts);
 * 2. scene: scatter counts and glow pool visibility;
 * 3. shadow: the sun's shadow map size and one shadow re-render;
 * 4. ratio: the canvas pixel ratio.
 * No stage changes a shader program, so each costs a few milliseconds.
 */
export type StageName = 'scene' | 'shadow' | 'ratio';
export const STAGE_ORDER: readonly StageName[] = ['scene', 'shadow', 'ratio'];

/** A stage is asked for only this many frames after the previous one landed, so one frame drew the previous one alone. */
export const STAGE_GAP_FRAMES = 2;

export interface StageLevels {
  /** Level whose texture set is switched in; null before the first set. */
  textures: Level | null;
  scene: Level;
  shadow: Level;
  ratio: Level;
}

/**
 * The stage sequencer as a plain state machine, stepped once per rendered frame (`tick`). `tick` returns the stage
 * to apply now (its level is already set in `levels`); the caller applies it and reports `landed()` when it is in
 * place (a layout effect, at the commit). The next stage is asked for only STAGE_GAP_FRAMES frames later. A new
 * target during a change carries on from where it is: every stage that differs from the new target follows it, in
 * the same order. `tick` returns 'done' once each time every stage holds the target.
 */
export class LevelStages {
  private s: StageLevels;
  private target: Level;
  private frame = 0;
  private lastAt = 0;
  private waiting: StageName | null = null;
  private doneFor: Level | null = null;

  constructor(level: Level) {
    this.target = level;
    this.s = { textures: null, scene: level, shadow: level, ratio: level };
  }

  get levels(): StageLevels {
    return { ...this.s };
  }

  get targetLevel(): Level {
    return this.target;
  }

  /** True until every stage holds the target. */
  get changing(): boolean {
    const { textures, scene, shadow, ratio } = this.s;
    return textures !== this.target || scene !== this.target || shadow !== this.target || ratio !== this.target;
  }

  setTarget(level: Level): void {
    if (level === this.target) return;
    this.target = level;
    this.doneFor = null;
  }

  /** The texture set of `level` is switched in (it happened in this frame or an earlier one). */
  texturesApplied(level: Level): void {
    this.s.textures = level;
    this.lastAt = this.frame;
  }

  /** The stage asked for last is in place. */
  landed(): void {
    if (this.waiting === null) return;
    this.waiting = null;
    this.lastAt = this.frame;
  }

  tick(): StageName | 'done' | null {
    this.frame += 1;
    if (this.waiting !== null) return null;
    if (this.frame - this.lastAt < STAGE_GAP_FRAMES) return null;
    if (this.s.textures !== this.target) return null;
    for (const st of STAGE_ORDER) {
      if (this.s[st] !== this.target) {
        this.s[st] = this.target;
        this.waiting = st;
        return st;
      }
    }
    if (this.doneFor === this.target) return null;
    this.doneFor = this.target;
    return 'done';
  }
}

export interface Stages {
  scene: Level;
  shadow: Level;
  ratio: Level;
  /** Give to the texture loader (ModuleLoader `onTextures`). */
  onTextures: (level: Level) => void;
  /** True while a change is landing (the readout's `changing` mark). */
  isChanging: () => boolean;
}

/**
 * Runs LevelStages in the frame loop for `target`. The stage levels are React state; every consumer applies its
 * stage in a layout effect, and this hook's own layout effect (a parent's runs after its children's) reports the
 * landing. `onDone(level)` is called once every stage holds `level` (the quality controller's `assetsReady`).
 */
export function useLevelStages(target: Level, onDone: (level: Level) => void): Stages {
  const [seq] = useState(() => new LevelStages(target));
  seq.setTarget(target);
  const [levels, setLevels] = useState(() => seq.levels);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useLayoutEffect(() => {
    seq.landed();
  }, [seq, levels.scene, levels.shadow, levels.ratio]);
  useFrame(() => {
    const step = seq.tick();
    if (step === 'done') onDoneRef.current(seq.targetLevel);
    else if (step !== null) setLevels(seq.levels);
  });
  const onTextures = useCallback((level: Level) => seq.texturesApplied(level), [seq]);
  const isChanging = useCallback(() => seq.changing, [seq]);
  return { scene: levels.scene, shadow: levels.shadow, ratio: levels.ratio, onTextures, isChanging };
}
