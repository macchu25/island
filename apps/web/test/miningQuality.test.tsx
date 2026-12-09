import ReactThreeTestRenderer from '@react-three/test-renderer';
import { act } from 'react';
import type { DirectionalLight } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Level } from '../src/island/c/quality';
import { miningShadowMap } from '../src/mining/frame';
import { MiningRatio, MiningSun } from '../src/mining/MiningScene';
import { scatterCount } from '../src/mining/Terrain';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

describe('the quality level on the mining island', () => {
  it('the shadow map is twice the level\'s size (the box is 1.5 times the home box), at most 4096 and what the GPU takes', () => {
    expect(([4, 3, 2, 1, 0] as Level[]).map((l) => miningShadowMap(l, 16384))).toEqual([4096, 4096, 2048, 2048, 1024]);
    expect(miningShadowMap(4, 2048)).toBe(2048);
    expect(miningShadowMap(0, 512)).toBe(512);
  });

  it('the share of plants drawn follows the level; a kind with two or more copies keeps at least two', () => {
    expect(scatterCount(100, 4)).toBe(100);
    expect(scatterCount(100, 2)).toBe(60);
    expect(scatterCount(100, 0)).toBe(15);
    expect(scatterCount(3, 0)).toBe(2);
    expect(scatterCount(1, 0)).toBe(1);
    expect(scatterCount(0, 4)).toBe(0);
  });

  it('the sun casts with the mining shadow map of the level and follows a level change', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningSun level={4} />);
    const sun = () => r.scene.findAll((n) => (n.instance as DirectionalLight).isDirectionalLight === true && n.instance.name === 'sun')[0]!.instance as DirectionalLight;
    expect(sun().castShadow).toBe(true);
    expect(sun().shadow.mapSize.x).toBe(4096);
    await act(async () => { await r.update(<MiningSun level={0} />); });
    expect([sun().shadow.mapSize.x, sun().shadow.mapSize.y]).toEqual([1024, 1024]);
  });

  it('the canvas pixel ratio is the level\'s: capped at 1.75 on a dense screen at level 4, 1 at level 1, never above the screen\'s own', async () => {
    const seen: number[] = [];
    const onDpr = (v: number) => void seen.push(v);
    vi.stubGlobal('devicePixelRatio', 2);
    const r = await ReactThreeTestRenderer.create(<MiningRatio level={4} onDpr={onDpr} />);
    expect(seen.at(-1)).toBe(1.75);
    await act(async () => { await r.update(<MiningRatio level={1} onDpr={onDpr} />); });
    expect(seen.at(-1)).toBe(1);
    vi.stubGlobal('devicePixelRatio', 1);
    await act(async () => { await r.update(<MiningRatio level={3} onDpr={onDpr} />); });
    expect(seen.at(-1)).toBe(1);
  });
});
