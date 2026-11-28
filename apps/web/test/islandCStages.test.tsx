import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useFrame } from '@react-three/fiber';
import { act, useLayoutEffect } from 'react';
import { DirectionalLight, type WebGLRenderTarget } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { resizeShadowMap } from '../src/island/c/IslandCScene';
import type { Level } from '../src/island/c/quality';
import { LevelStages, STAGE_GAP_FRAMES, useLevelStages, type StageName } from '../src/island/c/stages';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Ticks `seq` for n frames; a stage asked for lands at once (as a layout effect at the next commit). */
function run(seq: LevelStages, n: number, log: { frame: number; step: StageName | 'done' }[], frame = { n: 0 }) {
  for (let i = 0; i < n; i++) {
    frame.n += 1;
    const step = seq.tick();
    if (step) log.push({ frame: frame.n, step });
    if (step && step !== 'done') seq.landed();
  }
  return frame;
}

describe('level change stages', () => {
  it('textures, then scene, then shadow, then ratio, each on its own frame; done once', () => {
    const seq = new LevelStages(1);
    const log: { frame: number; step: StageName | 'done' }[] = [];
    const f = run(seq, 5, log);
    expect(log, 'nothing before the first texture set').toEqual([]);
    seq.texturesApplied(1);
    run(seq, 5, log, f);
    expect(log.map((l) => l.step), 'the first set: every other stage already holds the level').toEqual(['done']);
    log.length = 0;
    seq.setTarget(3);
    expect(seq.changing).toBe(true);
    run(seq, 10, log, f);
    expect(log, 'the scene waits for the textures').toEqual([]);
    seq.texturesApplied(3);
    run(seq, 20, log, f);
    expect(log.map((l) => l.step)).toEqual(['scene', 'shadow', 'ratio', 'done']);
    const frames = log.map((l) => l.frame);
    for (let i = 1; i < frames.length; i++) expect(frames[i]! - frames[i - 1]!).toBeGreaterThanOrEqual(STAGE_GAP_FRAMES);
    expect(seq.levels).toEqual({ textures: 3, scene: 3, shadow: 3, ratio: 3 });
    expect(seq.changing).toBe(false);
  });

  it('a stage that has not landed holds the next one back', () => {
    const seq = new LevelStages(2);
    seq.texturesApplied(2);
    seq.setTarget(1);
    seq.texturesApplied(1);
    const steps: (StageName | 'done' | null)[] = [];
    for (let i = 0; i < 10; i++) steps.push(seq.tick());
    expect(steps.filter((s) => s !== null)).toEqual(['scene']);
    seq.landed();
    for (let i = 0; i < 10; i++) steps.push(seq.tick());
    expect(steps.filter((s) => s !== null)).toEqual(['scene', 'shadow']);
  });

  it('a new target during a change: every stage follows the new target, in the same order', () => {
    const seq = new LevelStages(4);
    seq.texturesApplied(4);
    const log: { frame: number; step: StageName | 'done' }[] = [];
    const f = run(seq, 3, log);
    log.length = 0;
    seq.setTarget(3);
    seq.texturesApplied(3);
    run(seq, 3, log, f); // scene -> 3 only
    expect(log.map((l) => l.step)).toEqual(['scene']);
    seq.setTarget(1); // a drop arrives
    run(seq, 10, log, f);
    expect(log.map((l) => l.step), 'the shadow and ratio wait for the textures of 1').toEqual(['scene']);
    expect(seq.levels).toMatchObject({ scene: 3, shadow: 4, ratio: 4 });
    seq.texturesApplied(1);
    run(seq, 20, log, f);
    expect(log.map((l) => l.step)).toEqual(['scene', 'scene', 'shadow', 'ratio', 'done']);
    expect(seq.levels).toEqual({ textures: 1, scene: 1, shadow: 1, ratio: 1 });
  });

  it('in the frame loop: each stage commits on its own frame and is drawn alone before the next one', async () => {
    const landed: { stage: string; frame: number }[] = [];
    const done: Level[] = [];
    let frame = 0;
    let onTextures: (l: Level) => void = () => {};
    function Counter() {
      useFrame(() => void (frame += 1));
      return null;
    }
    function Applier({ stage, level }: { stage: string; level: Level }) {
      useLayoutEffect(() => void landed.push({ stage, frame }), [stage, level]);
      return null;
    }
    function Probe({ target }: { target: Level }) {
      const s = useLevelStages(target, (l) => done.push(l));
      onTextures = s.onTextures;
      return (
        <>
          <Applier stage="scene" level={s.scene} />
          <Applier stage="shadow" level={s.shadow} />
          <Applier stage="ratio" level={s.ratio} />
        </>
      );
    }
    const r = await ReactThreeTestRenderer.create(
      <>
        <Counter />
        <Probe target={1} />
      </>,
    );
    const frames = (n: number) => act(async () => { await r.advanceFrames(n, 0.016); });
    onTextures(1);
    await frames(5);
    expect(done).toEqual([1]);
    landed.length = 0;
    await act(async () => {
      await r.update(
        <>
          <Counter />
          <Probe target={4} />
        </>,
      );
    });
    await frames(5);
    expect(landed, 'nothing before the textures are switched in').toEqual([]);
    onTextures(4);
    // One frame per act, so React commits between frames as it does in the browser.
    for (let i = 0; i < 20; i++) await frames(1);
    expect(landed.map((l) => l.stage)).toEqual(['scene', 'shadow', 'ratio']);
    // A stage lands at a commit after frame n, so frame n+1 draws it; the next one lands after a frame that drew the previous alone.
    for (let i = 1; i < landed.length; i++) expect(landed[i]!.frame - landed[i - 1]!.frame).toBeGreaterThanOrEqual(STAGE_GAP_FRAMES);
    expect(done).toEqual([1, 4]);
  });
});

describe('shadow map resize', () => {
  it('a new size disposes the old render target and its depth texture and clears the map; the same size keeps it', () => {
    const shadow = new DirectionalLight().shadow;
    shadow.mapSize.set(2048, 2048);
    const depth = { dispose: vi.fn() };
    const map = { dispose: vi.fn(), depthTexture: depth as unknown };
    shadow.map = map as unknown as WebGLRenderTarget;
    expect(resizeShadowMap(shadow, 2048)).toBe(false);
    expect(map.dispose).not.toHaveBeenCalled();
    expect(shadow.map).toBe(map);
    expect(resizeShadowMap(shadow, 512)).toBe(true);
    expect(depth.dispose).toHaveBeenCalledTimes(1);
    expect(map.dispose).toHaveBeenCalledTimes(1);
    expect(map.depthTexture).toBeNull();
    expect(shadow.map).toBeNull();
    expect([shadow.mapSize.x, shadow.mapSize.y]).toEqual([512, 512]);
    // No map yet (never rendered): only the size changes.
    expect(resizeShadowMap(shadow, 1024)).toBe(true);
    expect(shadow.map).toBeNull();
  });
});
