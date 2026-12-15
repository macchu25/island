import ReactThreeTestRenderer from '@react-three/test-renderer';
import { Bone, BufferGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A cat file's skeleton (art/blender/mining/catlib.py), without the skin. glTF axes: y up, the cat looks along +z, its left is +x.
const file = vi.hoisted(() => ({ scene: null as unknown as Group, broken: new Map<string, Group>() }));
vi.mock('@react-three/drei', () => ({
  useGLTF: (url: string) => ({ scene: [...file.broken].find(([end]) => url.endsWith(end))?.[1] ?? file.scene }),
}));
vi.mock('../src/island/IslandMonsters', () => ({ BlobShadow: () => null }));

import { LEGS, catPeriod, catPose, loop, stretch, type CatFrame } from '../src/mining/cat';
import { TUNED_LEG } from '../src/mining/catRig';
import { Standing } from '../src/mining/CatIdle';
import { CATS, CAT_SCALE, MiningCats } from '../src/mining/MiningCats';
import { useUi } from '../src/state/ui';

const route: [number, number, number][] = [[0, 0.5, 0], [0, 0.5, 40]];
const [HALF, HIP, ANKLE] = [0.105, 0.24, 0.05];
const frame: CatFrame = { half: HALF * CAT_SCALE, pace: 1 };
const FOOT = { l: 'footL', r: 'footR' } as const;
const [thief, engineer] = [CATS.find((c) => c.kind === 'thief')!, CATS.find((c) => c.kind === 'engineer')!];
const loopOf = (cat: (typeof CATS)[number]) => loop(stretch(route, cat.span[0], cat.span[1]));
/** The pose of a cat `seconds` after the island was drawn. */
const poseOf = (cat: (typeof CATS)[number], seconds: number) => catPose(loopOf(cat), frame, seconds + cat.start);

/** `hip`: the height of the hips' joints; the knees are half way down to the ankles, a hair forward. */
function skeleton(skip: string[] = [], hip = HIP): Group {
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
  add('hips', 'cat', 0, 0.25, 0);
  add('chest', 'hips', 0, 0.36, 0);
  add('head', 'chest', 0, 0.52, 0);
  add('cape', 'chest', 0, 0.5, -0.13);
  add('tail1', 'hips', 0, 0.24, -0.16);
  add('tail2', 'tail1', 0, 0.23, -0.29);
  add('tail3', 'tail2', 0, 0.31, -0.37);
  for (const [side, s] of [['L', 1], ['R', -1]] as const) {
    add(`ear${side}`, 'head', s * 0.14, 0.81, 0);
    add(`arm${side}1`, 'chest', s * 0.19, 0.46, 0);
    add(`arm${side}2`, `arm${side}1`, s * 0.25, 0.385, 0.005);
    add(`leg${side}1`, 'hips', s * HALF, hip, 0);
    add(`leg${side}2`, `leg${side}1`, s * HALF, (hip + ANKLE) / 2, 0.01);
    add(`foot${side}`, `leg${side}2`, s * HALF, ANKLE, 0);
  }
  return cat;
}

beforeEach(() => {
  file.scene = skeleton();
  file.broken.clear();
});
afterEach(() => vi.unstubAllGlobals());

type Renderer = Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;
const groups = (r: Renderer) => r.scene.findAll((n) => String(n.instance.name).startsWith('mining-cat-')).map((n) => n.instance as Object3D);
const catOf = (r: Renderer, kind: string) => groups(r).find((g) => g.name === `mining-cat-${kind}`)!;
const bone = (r: Renderer, kind: string, name: string) => catOf(r, kind).getObjectByName(name)!;
const worldOf = (r: Renderer, kind: string, name: string) => {
  catOf(r, kind).updateWorldMatrix(true, true);
  return bone(r, kind, name).getWorldPosition(new Vector3());
};
/** A bone's place in the cat's own space: x to its left, y up, z ahead, in the model's units. */
const inCat = (r: Renderer, kind: string, name: string) => catOf(r, kind).worldToLocal(worldOf(r, kind, name));
const turnOf = (o: Object3D) => o.quaternion.toArray().map((v) => v.toFixed(2)).join();
const step = (r: Renderer, frames: number, dt: number) => ReactThreeTestRenderer.act(async () => { await r.advanceFrames(frames, dt); });

describe('the cats on the island', () => {
  it('there are four, an engineer, a thief, a gentleman and a miner, each on its own stretch of the route with a gap between them', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 2, 0.1);
    expect(groups(r).map((g) => g.name).sort()).toEqual(['mining-cat-engineer', 'mining-cat-gentleman', 'mining-cat-miner', 'mining-cat-thief']);
    const spans = [...CATS].sort((a, b) => a.span[0] - b.span[0]);
    for (let i = 1; i < spans.length; i += 1) expect(spans[i]!.span[0] - spans[i - 1]!.span[1]).toBeGreaterThanOrEqual(0.04);   // of a route some 30 long: 1.2, over a cat's width
    for (const g of groups(r)) expect(g.scale.x).toBe(CAT_SCALE);
  });

  it('each stands where its walk puts it, and each ankle is over its foot\'s place on the ground', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 70, 0.1);                                                  // 7 s: both up to speed, on the way out
    for (const cat of CATS) {
      const pose = poseOf(cat, 7);
      expect(pose.moving, cat.kind).toBe(1);
      const g = catOf(r, cat.kind);
      expect(g.position.x).toBeCloseTo(pose.body.x, 6);
      expect(g.position.y).toBeCloseTo(0.5, 6);
      expect(g.position.z).toBeCloseTo(pose.body.z, 6);
      expect(g.rotation.y).toBeCloseTo(pose.body.yaw, 6);
      let down = 0;
      for (const leg of LEGS) {
        const [foot, ankle] = [pose.feet[leg], worldOf(r, cat.kind, FOOT[leg])];
        expect(ankle.x, `${cat.kind} ${leg}`).toBeCloseTo(foot.x, 2);
        expect(ankle.z, `${cat.kind} ${leg}`).toBeCloseTo(foot.z, 2);
        if (foot.swing === 0) {
          expect(ankle.y, `${cat.kind} ${leg}`).toBeCloseTo(0.5 + ANKLE * CAT_SCALE, 2);
          down += 1;
        } else expect(ankle.y, `${cat.kind} ${leg}`).toBeGreaterThan(0.5 + ANKLE * CAT_SCALE);
      }
      expect(down).toBeGreaterThanOrEqual(1);
    }
  });

  it('a cat on short legs walks a walk of its own size: every step of the way each foot reaches its place on the ground', async () => {
    const hip = 0.163;                                                       // legs 0.115 long: six tenths of the tuned ones
    const leg = 2 * Math.hypot((hip - ANKLE) / 2, 0.01);
    file.scene = skeleton([], hip);
    const small: CatFrame = { half: HALF * CAT_SCALE, pace: Math.round((leg / TUNED_LEG) * 100) / 100 };
    expect(small.pace).toBe(0.6);
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 70, 0.1);
    let [down, up, straightest] = [0, 0, 0];
    for (let i = 1; i <= 80; i += 1) {
      await step(r, 1, 0.025);                                               // two seconds: about four step cycles
      const pose = catPose(loopOf(engineer), small, 7 + i * 0.025 + engineer.start);
      expect(pose.moving).toBe(1);
      expect(catOf(r, 'engineer').position.z).toBeCloseTo(pose.body.z, 6);
      for (const side of LEGS) {
        const [foot, ankle, top] = [pose.feet[side], worldOf(r, 'engineer', FOOT[side]), worldOf(r, 'engineer', side === 'l' ? 'legL1' : 'legR1')];
        expect(ankle.x, `${side} at ${i}`).toBeCloseTo(foot.x, 3);
        expect(ankle.z, `${side} at ${i}`).toBeCloseTo(foot.z, 3);
        if (foot.swing === 0) {
          expect(ankle.y, `${side} at ${i}`).toBeCloseTo(0.5 + ANKLE * CAT_SCALE, 3);
          down += 1;
        } else up += 1;
        straightest = Math.max(straightest, top.distanceTo(ankle) / (leg * CAT_SCALE));
      }
    }
    expect(down).toBeGreaterThan(80);
    expect(up).toBeGreaterThan(40);
    expect(straightest).toBeLessThan(0.985);                                 // never pulled out straight: the knee does not snap
  });

  it('a foot that is down stays where it is while the body moves on over it', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 70, 0.1);
    for (const cat of CATS) {
      let [held, moved] = [0, 0];
      let before = { t: 7, at: new Map(LEGS.map((leg) => [leg, worldOf(r, cat.kind, FOOT[leg])])), z: catOf(r, cat.kind).position.z };
      const r2 = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
      await step(r2, 70, 0.1);
      for (let i = 1; i <= 60; i += 1) {
        await step(r2, 1, 0.02);
        const t = 7 + i * 0.02;
        const [a, b] = [poseOf(cat, before.t), poseOf(cat, t)];
        const now = new Map(LEGS.map((leg) => [leg, worldOf(r2, cat.kind, FOOT[leg])]));
        for (const leg of LEGS) {
          if (a.feet[leg].swing !== 0 || b.feet[leg].swing !== 0 || a.feet[leg].cycle !== b.feet[leg].cycle) continue;
          expect(now.get(leg)!.distanceTo(before.at.get(leg)!), `${cat.kind} ${leg} at ${t}`).toBeLessThan(0.004);
          held += 1;
        }
        const z = catOf(r2, cat.kind).position.z;
        moved += z - before.z;
        before = { t, at: now, z };
      }
      expect(held, cat.kind).toBeGreaterThan(50);
      expect(moved, cat.kind).toBeGreaterThan(0.5);                          // 1.2 s at full speed
      await ReactThreeTestRenderer.act(async () => { await r2.unmount(); });
    }
  });

  it('walks with its whole body: the hips shift over the standing foot and bounce, the chest turns, arms, tail and cape swing', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 70, 0.1);
    const seen: Record<string, Set<string>> = { x: new Set(), y: new Set(), hips: new Set(), chest: new Set(), arm: new Set(), tail: new Set(), cape: new Set() };
    const over: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      await step(r, 1, 0.03);
      const hips = bone(r, 'engineer', 'hips');
      seen.x!.add(hips.position.x.toFixed(3));
      seen.y!.add(hips.position.y.toFixed(3));
      seen.hips!.add(turnOf(hips));
      seen.chest!.add(turnOf(bone(r, 'engineer', 'chest')));
      seen.arm!.add(turnOf(bone(r, 'engineer', 'armL1')));
      seen.tail!.add(turnOf(bone(r, 'engineer', 'tail2')));
      seen.cape!.add(turnOf(bone(r, 'engineer', 'cape')));
      // While one foot is in the air, the hips are on the side of the other.
      const pose = poseOf(engineer, 7 + (i + 1) * 0.03);
      const side = inCat(r, 'engineer', 'hips').x;
      if (pose.feet.l.swing > 0.3 && pose.feet.l.swing < 0.7) over.push(-side);
      if (pose.feet.r.swing > 0.3 && pose.feet.r.swing < 0.7) over.push(side);
    }
    for (const [what, values] of Object.entries(seen)) expect(values.size, what).toBeGreaterThan(4);
    expect(over.length).toBeGreaterThan(4);
    for (const v of over) expect(v).toBeGreaterThan(0.005);
    expect(bone(r, 'engineer', 'hips').position.y).toBeLessThan(0.25);         // it stands on bent legs
  });

  it('the two walk differently: the engineer swings its arms, the thief creeps low with its hands held up in front', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 70, 0.1);
    const ahead: Record<string, number[]> = { engineer: [], thief: [] };
    const height: Record<string, number[]> = { engineer: [], thief: [] };
    for (let i = 0; i < 40; i += 1) {
      await step(r, 1, 0.03);
      for (const kind of ['engineer', 'thief']) {
        ahead[kind]!.push(inCat(r, kind, 'armL2').z - inCat(r, kind, 'armL1').z);      // the elbow, from the shoulder
        height[kind]!.push(inCat(r, kind, 'hips').y);
      }
    }
    expect(Math.min(...ahead.engineer!)).toBeLessThan(-0.02);                  // back
    expect(Math.max(...ahead.engineer!)).toBeGreaterThan(0.02);                // and forth
    expect(Math.min(...ahead.thief!)).toBeGreaterThan(0.03);                   // always in front
    expect(Math.max(...height.thief!)).toBeLessThan(Math.min(...height.engineer!));
  });

  it('the engineer\'s ears hold still under its hard hat, the thief\'s flick now and then', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    const seen: Record<string, Set<string>> = { engineer: new Set(), thief: new Set() };
    for (let i = 0; i < 120; i += 1) {
      await step(r, 1, 0.1);
      for (const kind of ['engineer', 'thief']) seen[kind]!.add(turnOf(bone(r, kind, 'earL')));
    }
    expect(seen.engineer!.size).toBe(1);
    expect(seen.thief!.size).toBeGreaterThan(1);
  });

  it('at its stop the engineer bends to its work and hammers with one arm, on two planted feet', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    const l = loopOf(engineer);
    const at = catPeriod(l, frame) / 2 - 3.5 - engineer.start;                        // the middle of the far stop
    expect(at).toBeGreaterThan(8);
    await step(r, Math.round(at / 0.25), 0.25);
    expect(poseOf(engineer, at).rest).toBe(1);
    const feet = LEGS.map((leg) => worldOf(r, 'engineer', FOOT[leg]));
    const [arm, other] = [new Set<string>(), new Set<string>()];
    for (let i = 0; i < 30; i += 1) {
      await step(r, 1, 0.03);
      arm.add(turnOf(bone(r, 'engineer', 'armR1')));
      other.add(turnOf(bone(r, 'engineer', 'armL1')));
    }
    expect(arm.size).toBeGreaterThan(6);
    expect(other.size).toBeLessThanOrEqual(2);
    expect(inCat(r, 'engineer', 'head').z).toBeGreaterThan(0.05);               // bent forward over its hands
    expect(inCat(r, 'engineer', 'armR2').z).toBeGreaterThan(inCat(r, 'engineer', 'armR1').z + 0.03);
    LEGS.forEach((leg, i) => expect(worldOf(r, 'engineer', FOOT[leg]).distanceTo(feet[i]!)).toBeLessThan(0.004));
  });

  it('at its stop the thief crouches and looks to both sides', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    const l = loopOf(thief);
    const at = catPeriod(l, frame) / 2 - 5.5 - thief.start;                           // early in the far stop
    await step(r, Math.round(at / 0.25), 0.25);
    expect(poseOf(thief, at).rest).toBe(1);
    const looks: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      await step(r, 1, 0.08);
      const head = bone(r, 'thief', 'head');
      const cat = catOf(r, 'thief');
      cat.updateWorldMatrix(true, true);
      const ahead = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(cat.quaternion.clone())).applyQuaternion(cat.quaternion.clone().invert());
      looks.push(ahead.x);
    }
    expect(Math.max(...looks)).toBeGreaterThan(0.3);                            // to its left
    expect(Math.min(...looks)).toBeLessThan(-0.3);                              // and to its right
    expect(inCat(r, 'thief', 'hips').y).toBeLessThan(0.25 - 0.05);
  });

  it('a system that asks for less motion does not stop the cats: they walk on, as the home island\'s creatures do', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }));
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 5, 0.1);
    const places = () => CATS.map((c) => catOf(r, c.kind).position.clone());
    const first = places();
    await step(r, 30, 0.1);
    const went = places().map((at, i) => at.distanceTo(first[i]!));
    for (const [i, cat] of CATS.entries()) expect(went[i], cat.kind).toBeGreaterThan(0.3);
  });

  it('nor does it freeze a cat on its card or in its room: the cat breathes, and the merchant looks from side to side', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }));
    const r = await ReactThreeTestRenderer.create(<Standing kind="merchant" face={0} />);
    const cat = () => r.scene.findAll((n) => n.instance.name === 'card-cat-merchant')[0]!.instance as Object3D;
    const heads: number[] = [];
    for (let i = 0; i < 18; i += 1) {
      await step(r, 5, 0.1);
      const q = cat().getObjectByName('head')!.quaternion;
      heads.push(2 * Math.atan2(q.y, q.w));
    }
    expect(Math.max(...heads) - Math.min(...heads)).toBeGreaterThan(0.3);
  });

  it('a click on a cat opens its card; a drag that ends on it does not', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 2, 0.1);
    const hit = r.scene.findAll((n) => n.instance.name === 'hit-cat-engineer');
    expect(hit).toHaveLength(1);
    expect((hit[0]!.instance as Mesh).visible && ((hit[0]!.instance as Mesh).material as MeshBasicMaterial).visible).toBe(false);
    await r.fireEvent(hit[0]!, 'click', { delta: 40, stopPropagation() {} });
    expect(useUi.getState().panel).not.toBe('cat');
    await r.fireEvent(hit[0]!, 'click', { delta: 0, stopPropagation() {} });
    expect(useUi.getState()).toMatchObject({ panel: 'cat', catKind: 'engineer' });
    await r.fireEvent(r.scene.findAll((n) => n.instance.name === 'hit-cat-thief')[0]!, 'click', { delta: 0, stopPropagation() {} });
    expect(useUi.getState().catKind).toBe('thief');
    useUi.getState().closeAll();
  });

  it('a cat whose picture holds its own light is shown as it is painted: the island\'s tone mapping leaves it alone, a lit cat keeps it', async () => {
    const [painted, lit] = [new MeshBasicMaterial(), new MeshStandardMaterial()];
    const [a, b] = [skeleton(), skeleton()];
    a.add(new Mesh(new BufferGeometry(), painted));
    b.add(new Mesh(new BufferGeometry(), lit));
    file.scene = b;
    file.broken.set('cat-engineer.glb', a);
    expect(painted.toneMapped).toBe(true);
    await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    expect(painted.toneMapped).toBe(false);
    expect(lit.toneMapped).toBe(true);
  });

  it('leaving the island gives back what each cat\'s own skeleton holds on the GPU', async () => {
    // Every visit makes its own copy of each skeleton (its bone matrices go to the GPU as a texture): a copy that
    // is not released is one texture leaked per trip.
    const bones: Bone[] = [];
    file.scene.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
    const skin = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
    skin.name = 'cat-skin';
    skin.bind(new Skeleton(bones));
    file.scene.add(skin);
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 2, 0.1);
    const mine = r.scene.findAll((n) => n.instance.name === 'cat-skin').map((n) => n.instance as SkinnedMesh);
    expect(mine).toHaveLength(CATS.length);
    expect(mine[0]!.skeleton).not.toBe(mine[1]!.skeleton);
    for (const m of mine) expect(m.skeleton).not.toBe(skin.skeleton);
    const released = mine.map((m) => vi.spyOn(m.skeleton, 'dispose'));
    const kept = [vi.spyOn(skin.skeleton, 'dispose'), vi.spyOn(skin.geometry, 'dispose'), vi.spyOn(skin.material as MeshBasicMaterial, 'dispose')];
    await ReactThreeTestRenderer.act(async () => { await r.unmount(); });
    for (const spy of released) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of kept) expect(spy).not.toHaveBeenCalled();                 // the cached files stay whole
  });

  it('the gentleman, too wide in its cape for a bridge, keeps to the ground before the bridge; the engineer alone crosses it', () => {
    const gentleman = CATS.find((c) => c.kind === 'gentleman')!;
    expect(gentleman.span[1]).toBeLessThanOrEqual(0.46);                        // the bridge lies past this share of the route
    expect(engineer.span[0]).toBeGreaterThan(gentleman.span[1]);
    expect(thief.span[1]).toBeLessThanOrEqual(0.46);
  });

  it('the miner, whose pickaxe reaches too far for a bridge, works the ground past the bridge up to Mỏ sắt; the engineer keeps the bridge', () => {
    const miner = CATS.find((c) => c.kind === 'miner')!;
    // The deck lies between 0.46 and 0.70 of the route (the ground climbs to the mine from there).
    expect(engineer.span[0]).toBeLessThanOrEqual(0.51);
    expect(engineer.span[1]).toBeGreaterThanOrEqual(0.7);
    expect(miner.span[0]).toBeGreaterThan(engineer.span[1]);
    expect(miner.span[0]).toBeGreaterThanOrEqual(0.74);
    expect(miner.span[1]).toBe(1);                                              // the route ends at the mine's rim
  });

  it('the gentleman strolls upright with its card held up: the arm that holds it does not swing with the steps, and it does not creep', async () => {
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    const [upper, lower, free, hips, low] = [new Set<string>(), new Set<string>(), new Set<string>(), [] as number[], [] as number[]];
    for (let i = 0; i < 40; i += 1) {
      await step(r, 1, 0.1);
      upper.add(turnOf(bone(r, 'gentleman', 'armR1')));
      lower.add(turnOf(bone(r, 'gentleman', 'armR2')));
      free.add(turnOf(bone(r, 'engineer', 'armR1')));
      hips.push(inCat(r, 'gentleman', 'hips').y); low.push(inCat(r, 'thief', 'hips').y);
    }
    // Held: one turn on its shoulder and one on its forearm through the whole walk; an arm that swings takes many.
    expect(upper.size).toBe(1);
    expect(lower.size).toBe(1);
    expect(free.size).toBeGreaterThan(5);
    const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
    expect(mean(hips)).toBeGreaterThan(mean(low) + 0.02);                       // the thief creeps lower
  });

  it('a file without the skeleton draws no cat, and the other cat is still there', async () => {
    file.broken.set('cat-engineer.glb', skeleton(['footR']));
    const r = await ReactThreeTestRenderer.create(<MiningCats points={route} />);
    await step(r, 3, 0.1);
    expect(groups(r).map((g) => g.name).sort()).toEqual(['mining-cat-gentleman', 'mining-cat-miner', 'mining-cat-thief']);
  });
});
