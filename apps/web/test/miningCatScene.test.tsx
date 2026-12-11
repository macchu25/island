import ReactThreeTestRenderer from '@react-three/test-renderer';
import { Bone, BufferGeometry, Group, MeshBasicMaterial, Object3D, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The file's skeleton (art/blender/mining/cat.py), without the skin. glTF axes: y up, the cat looks along +z, its left is +x.
const file = vi.hoisted(() => ({ scene: null as unknown as Group }));
vi.mock('@react-three/drei', () => ({ useGLTF: () => ({ scene: file.scene }) }));
vi.mock('../src/island/IslandMonsters', () => ({ BlobShadow: () => null }));

import { LEGS, catPose, loop, type CatFrame } from '../src/mining/cat';
import { CAT_SCALE, MiningCat } from '../src/mining/MiningCat';

const route: [number, number, number][] = [[0, 0.5, 0], [0, 0.5, 20]];
const [FRONT, BACK, HALF_F, HALF_B, HIP, KNEE, ANKLE] = [0.2, 0.22, 0.16, 0.18, 0.33, 0.16, 0.04];
const frame: CatFrame = { front: FRONT * CAT_SCALE, back: BACK * CAT_SCALE, halfFront: HALF_F * CAT_SCALE, halfBack: HALF_B * CAT_SCALE };
const PAW = { fl: 'pawFL', fr: 'pawFR', bl: 'pawBL', br: 'pawBR' } as const;

function skeleton(skip: string[] = []): Group {
  const cat = new Group();
  cat.name = 'cat';
  const made = new Map<string, Object3D>([['cat', cat]]);
  const world = new Map<string, Vector3>([['cat', new Vector3()]]);
  const add = (name: string, parent: string, x: number, y: number, z: number) => {
    if (skip.includes(name)) return;
    const b = new Bone();
    b.name = name;
    const at = new Vector3(x, y, z);
    b.position.copy(at).sub(world.get(parent)!);
    made.get(parent)!.add(b);
    made.set(name, b);
    world.set(name, at);
  };
  add('body', 'cat', 0, 0.31, -0.03);
  add('pelvis', 'body', 0, 0.31, -0.03);
  add('chest', 'body', 0, 0.31, -0.03);
  add('belly', 'body', 0, 0.26, -0.04);
  add('head', 'chest', 0, 0.42, 0.25);
  add('tail1', 'pelvis', 0, 0.31, -0.38);
  add('tail2', 'tail1', 0, 0.36, -0.5);
  add('tail3', 'tail2', 0, 0.48, -0.575);
  add('tail4', 'tail3', 0, 0.62, -0.585);
  for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    add(`ear${side}`, 'head', s * 0.14, 0.66, 0.39);
    for (const [end, x, z, parent] of [['F', HALF_F, FRONT, 'chest'], ['B', HALF_B, -BACK, 'pelvis']] as const) {
      add(`leg${end}${side}1`, parent, s * x, HIP, z);
      add(`leg${end}${side}2`, `leg${end}${side}1`, s * x, KNEE, z);
      add(`paw${end}${side}`, `leg${end}${side}2`, s * x, ANKLE, z);
    }
  }
  return cat;
}

beforeEach(() => { file.scene = skeleton(); });
afterEach(() => vi.unstubAllGlobals());

type Renderer = Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
const find = (r: Renderer, name: string) => r.scene.findAll((n) => n.instance.name === name)[0]!.instance as Object3D;
const worldOf = (r: Renderer, name: string) => {
  const cat = find(r, 'mining-cat');
  cat.updateWorldMatrix(true, true);
  return find(r, name).getWorldPosition(new Vector3());
};
const step = (r: Renderer, frames: number, dt: number) => ReactThreeTestRenderer.act(async () => { await r.advanceFrames(frames, dt); });

describe('the cat on the island', () => {
  it('stands where the walk puts it, and every ankle is over its foot\'s place on the ground', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await step(r, 70, 0.1);                                                  // 7 s: up to speed, on the way out
    const pose = catPose(loop(route), frame, 7);
    expect(pose.moving).toBe(1);
    const cat = find(r, 'mining-cat');
    expect(cat.position.x).toBeCloseTo(pose.body.x, 6);
    expect(cat.position.y).toBeCloseTo(0.5, 6);
    expect(cat.position.z).toBeCloseTo(pose.body.z, 6);
    expect(cat.rotation.y).toBeCloseTo(pose.body.yaw, 6);
    let down = 0;
    for (const leg of LEGS) {
      const [foot, ankle] = [pose.feet[leg], worldOf(r, PAW[leg])];
      expect(ankle.x, leg).toBeCloseTo(foot.x, 2);
      expect(ankle.z, leg).toBeCloseTo(foot.z, 2);
      if (foot.swing === 0) {
        expect(ankle.y, leg).toBeCloseTo(0.5 + ANKLE * CAT_SCALE, 2);
        down += 1;
      } else expect(ankle.y, leg).toBeGreaterThan(0.5 + ANKLE * CAT_SCALE);
    }
    expect(down).toBeGreaterThanOrEqual(3);
  });

  it('a foot that is down stays where it is while the body moves on over it', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await step(r, 70, 0.1);
    const l = loop(route);
    let [held, moved] = [0, 0];
    let before = { t: 7, at: new Map(LEGS.map((leg) => [leg, worldOf(r, PAW[leg])])), z: find(r, 'mining-cat').position.z };
    for (let i = 1; i <= 40; i += 1) {
      await step(r, 1, 0.02);
      const t = 7 + i * 0.02;
      const [a, b] = [catPose(l, frame, before.t), catPose(l, frame, t)];
      const now = new Map(LEGS.map((leg) => [leg, worldOf(r, PAW[leg])]));
      for (const leg of LEGS) {
        if (a.feet[leg].swing !== 0 || b.feet[leg].swing !== 0 || a.feet[leg].cycle !== b.feet[leg].cycle) continue;
        expect(now.get(leg)!.distanceTo(before.at.get(leg)!), `${leg} at ${t}`).toBeLessThan(0.004);
        held += 1;
      }
      const z = find(r, 'mining-cat').position.z;
      moved += z - before.z;
      before = { t, at: now, z };
    }
    expect(held).toBeGreaterThan(100);
    expect(moved).toBeGreaterThan(0.5);                                      // 0.8 s at full speed
  });

  it('walks with its whole body: the trunk sways and bounces, the belly swings behind it, the tail waves', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await step(r, 70, 0.1);
    const seen = { x: new Set<string>(), y: new Set<string>(), pelvis: new Set<string>(), belly: new Set<string>(), tail: new Set<string>() };
    for (let i = 0; i < 30; i += 1) {
      await step(r, 1, 0.03);
      seen.x.add(find(r, 'body').position.x.toFixed(3));
      seen.y.add(find(r, 'body').position.y.toFixed(3));
      seen.pelvis.add(find(r, 'pelvis').quaternion.toArray().map((v) => v.toFixed(2)).join());
      seen.belly.add(find(r, 'belly').quaternion.toArray().map((v) => v.toFixed(2)).join());
      seen.tail.add(find(r, 'tail3').quaternion.toArray().map((v) => v.toFixed(2)).join());
    }
    for (const [what, values] of Object.entries(seen)) expect(values.size, what).toBeGreaterThan(4);
    expect(find(r, 'body').position.y).toBeLessThan(0.31);                    // it stands on bent legs
  });

  it('with reduced motion it lies at the near stop and nothing moves', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }));
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await step(r, 5, 0.1);
    const snap = () => ['mining-cat', 'body', 'head', 'tail2', 'belly', 'legFL1', 'earL'].map((n) => [...find(r, n).position.toArray(), ...find(r, n).quaternion.toArray()].map((v) => v.toFixed(5)).join());
    const first = snap();
    await step(r, 30, 0.1);
    expect(snap()).toEqual(first);
    expect(find(r, 'body').position.y).toBeLessThan(0.31 - 0.04);             // down on its belly
    expect(find(r, 'mining-cat').position.z).toBeCloseTo(catPose(loop(route), frame, 0).body.z, 6);
  });

  it('leaving the island gives back what this cat\'s own skeleton holds on the GPU', async () => {
    // Every visit makes its own copy of the skeleton (its bone matrices go to the GPU as a texture): a copy that
    // is not released is one texture leaked per trip.
    const bones: Bone[] = [];
    file.scene.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
    const skin = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
    skin.name = 'cat-skin';
    skin.bind(new Skeleton(bones));
    file.scene.add(skin);
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await step(r, 2, 0.1);
    const mine = find(r, 'cat-skin') as SkinnedMesh;
    expect(mine.skeleton).not.toBe(skin.skeleton);
    const [released, shared] = [vi.spyOn(mine.skeleton, 'dispose'), vi.spyOn(skin.skeleton, 'dispose')];
    const [geometry, material] = [vi.spyOn(skin.geometry, 'dispose'), vi.spyOn(skin.material as MeshBasicMaterial, 'dispose')];
    await ReactThreeTestRenderer.act(async () => { await r.unmount(); });
    expect(released).toHaveBeenCalledTimes(1);
    for (const kept of [shared, geometry, material]) expect(kept).not.toHaveBeenCalled();     // the cached file stays whole
  });

  it('without a route there is no cat', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCat points={[]} />);
    expect(r.scene.findAll((n) => n.instance.name === 'mining-cat')).toHaveLength(0);
  });

  it('a file without the skeleton draws no cat', async () => {
    file.scene = skeleton(['pawBR']);
    const r = await ReactThreeTestRenderer.create(<MiningCat points={route} />);
    await step(r, 3, 0.1);
    expect(r.scene.findAll((n) => n.instance.name === 'mining-cat')).toHaveLength(0);
  });
});
