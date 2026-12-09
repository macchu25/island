import ReactThreeTestRenderer from '@react-three/test-renderer';
import { Group, Object3D } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The file's node tree (art/blender/mining/cat.py), without meshes.
const file = vi.hoisted(() => ({ scene: null as unknown as Group }));
vi.mock('@react-three/drei', () => ({ useGLTF: () => ({ scene: file.scene }) }));
vi.mock('../src/island/IslandMonsters', () => ({ BlobShadow: () => null }));

import { CAT_SPEED } from '../src/mining/cat';
import { MiningCat } from '../src/mining/MiningCat';

const route: [number, number, number][] = [[0, 0.5, 0], [0, 0.5, 20]];

beforeEach(() => {
  const cat = new Group();
  cat.name = 'cat';
  const names = ['body', 'head', 'tail-1', 'leg-fl', 'leg-fr', 'leg-bl', 'leg-br'];
  for (const n of names) {
    const o = new Object3D();
    o.name = n;
    cat.add(o);
  }
  const tip = new Object3D();
  tip.name = 'tail-2';
  cat.getObjectByName('tail-1')!.add(tip);
  file.scene = cat;
});
afterEach(() => vi.unstubAllGlobals());

const find = (r: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>, name: string) => r.scene.findAll((n) => n.instance.name === name)[0]!.instance as Object3D;

describe('the cat on the island', () => {
  it('walks along the route at its speed, on the route\'s height, swinging its legs in diagonal pairs', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(20, 0.1); });     // 2 s
    const cat = find(r, 'mining-cat');
    expect(cat.position.z).toBeCloseTo(2 * CAT_SPEED, 5);
    expect(cat.position.y).toBeCloseTo(0.5, 5);
    expect(cat.rotation.y).toBeCloseTo(0, 5);                                              // looking along +z
    const turn = (name: string) => find(r, name).rotation.x;
    expect(Math.abs(turn('leg-fl'))).toBeGreaterThan(0.05);
    expect(turn('leg-fl')).toBeCloseTo(turn('leg-br'), 5);
    expect(turn('leg-fl')).toBeCloseTo(-turn('leg-fr'), 5);
  });

  it('with reduced motion it sits at the start of the route and does not move', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }));
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(30, 0.1); });
    const cat = find(r, 'mining-cat');
    expect(cat.position.z).toBe(0);
    expect(find(r, 'leg-bl').rotation.x).toBeLessThan(-1);      // folded forward under the sitting cat
    expect(find(r, 'tail-1').rotation.z).toBe(0);
  });

  it('without a route there is no cat', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCat points={[]} />);
    expect(r.scene.findAll((n) => n.instance.name === 'mining-cat')).toHaveLength(0);
  });
});
