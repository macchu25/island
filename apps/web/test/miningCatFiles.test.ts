import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Bone, Group, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LEGS, catPeriod, catPose, loop, standPose, type CatFrame, type Leg, type RoutePoint } from '../src/mining/cat';
import { CAT_BONES, applyPose, readRig, type CatKind } from '../src/mining/catRig';
import { CAT_SCALE } from '../src/mining/MiningCats';

/**
 * Each shipped cat file, walked by the game's own pose code on its real joints (no skin, no renderer): a file whose
 * legs cannot do the walk the game gives it shows here, whatever it looks like at rest.
 */
const DIR = `${join(__dirname, '../public/assets/mining')}/`;

interface Node { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }

/** The file's node tree as three.js objects: every joint where the file puts it at rest. */
function skeletonOf(file: string): Group {
  const data = readFileSync(`${DIR}${file}`);
  const G = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8')) as { nodes: Node[]; scenes: { nodes: number[] }[] };
  const made = G.nodes.map((n) => {
    const o = CAT_BONES.includes(n.name ?? '') ? new Bone() : new Object3D();
    o.name = n.name ?? '';
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  G.nodes.forEach((n, i) => n.children?.forEach((c) => made[i]!.add(made[c]!)));
  const scene = new Group();
  for (const i of G.scenes[0]!.nodes) scene.add(made[i]!);
  return scene;
}

const route: RoutePoint[] = [[0, 0.5, 0], [0, 0.5, 40]];
const FOOT: Record<Leg, string> = { l: 'footL', r: 'footR' };
const HIP: Record<Leg, string> = { l: 'legL1', r: 'legR1' };
const FPS = 60;

/** Two seconds of a full walk at 60 frames a second, measured. */
function walked(kind: CatKind, paceAs?: number) {
  const rig = readRig(skeletonOf(`cat-${kind}.glb`))!;
  if (paceAs !== undefined) rig.frame.pace = paceAs;
  const frame: CatFrame = { half: rig.frame.half * CAT_SCALE, pace: rig.frame.pace };
  const group = new Group();
  group.scale.setScalar(CAT_SCALE);
  group.add(rig.scene);
  const l = loop(route);
  const leg = (rig.legs.l.thigh + rig.legs.l.shin) * CAT_SCALE;
  const out = { pace: rig.frame.pace, miss: 0, straightest: 0, turn: 0, turned: '', legTurn: 0, planted: 0 };
  const last = new Map<string, Quaternion>();
  const [ankle, hip] = [new Vector3(), new Vector3()];
  for (let i = 0; i <= 2 * FPS; i += 1) {
    const pose = catPose(l, frame, 8 + i / FPS);
    expect(pose.moving).toBe(1);
    applyPose(rig, group, pose, 8 + i / FPS, 1, kind);
    group.updateWorldMatrix(true, true);
    for (const side of LEGS) {
      rig.joint[FOOT[side]]!.node.getWorldPosition(ankle);
      rig.joint[HIP[side]]!.node.getWorldPosition(hip);
      const foot = pose.feet[side];
      out.miss = Math.max(out.miss, Math.hypot(ankle.x - foot.x, ankle.z - foot.z));
      out.straightest = Math.max(out.straightest, hip.distanceTo(ankle) / leg);
      if (foot.swing === 0) out.planted += 1;
    }
    for (const name of CAT_BONES) {
      const q = rig.joint[name]!.node.quaternion;
      const was = last.get(name);
      if (was) {
        const a = was.angleTo(q);
        if (a > out.turn) [out.turn, out.turned] = [a, name];
        if (name.startsWith('leg')) out.legTurn = Math.max(out.legTurn, a);
      }
      last.set(name, q.clone());
    }
  }
  return out;
}

describe('the engineer\'s picture', () => {
  it('holds its own light: its one material is marked unlit, the standard mark, with the picture as its colour', () => {
    const data = readFileSync(`${DIR}cat-engineer.glb`);
    const G = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8')) as {
      materials: { extensions?: Record<string, unknown>; pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
    };
    expect(G.materials).toHaveLength(1);
    expect(G.materials[0]!.extensions).toHaveProperty('KHR_materials_unlit');
    expect(G.materials[0]!.pbrMetallicRoughness?.baseColorTexture).toBeDefined();
  });
});

describe('the shipped cats, walked by the game', () => {
  it.each(['engineer', 'thief', 'gentleman', 'miner'] as const)('the %s\'s feet reach every place the walk gives them, with a bend left in the knee', (kind) => {
    const w = walked(kind);
    expect(w.planted).toBeGreaterThan(100);
    expect(w.miss, 'ankle to its place, in ground units').toBeLessThan(0.002);
    expect(w.straightest, 'hip to ankle as a share of the leg').toBeLessThan(0.985);
  });

  it.each(['engineer', 'thief', 'gentleman', 'miner'] as const)('no joint of the %s snaps: from one frame to the next every bone turns a little', (kind) => {
    const w = walked(kind);
    expect(w.turn, w.turned).toBeLessThan(0.3);                             // radians in 1/60 s: a leg held back by its length jumps further
  });

  it('the engineer\'s legs are shorter than the ones the walk was tuned on, and its walk is its own size: its legs fold and open more slowly', () => {
    const [own, tuned] = [walked('engineer'), walked('engineer', 1)];
    expect(own.pace).toBeLessThan(0.8);
    expect(own.legTurn).toBeLessThan(0.75 * tuned.legTurn);
    expect(walked('thief').pace).toBe(1);
  });

  it('at its work the engineer leans to its hands without burying its face: its head tips forward by less than 0.4 radians', () => {
    const rig = readRig(skeletonOf('cat-engineer.glb'))!;
    const frame: CatFrame = { half: rig.frame.half * CAT_SCALE, pace: rig.frame.pace };
    const group = new Group();
    group.scale.setScalar(CAT_SCALE);
    group.add(rig.scene);
    const l = loop(route);
    const head = rig.joint.head!.node;
    const inCat = () => {
      group.updateWorldMatrix(true, true);
      return group.getWorldQuaternion(new Quaternion()).invert().multiply(head.getWorldQuaternion(new Quaternion()));
    };
    const rest = inCat();
    const at = catPeriod(l, frame) / 2 - 3.5;                               // the middle of the far stop
    const pose = catPose(l, frame, at);
    expect(pose.rest).toBe(1);
    applyPose(rig, group, pose, at, 0, 'engineer');
    const tip = rest.angleTo(inCat());
    expect(tip).toBeGreaterThan(0.2);
    expect(tip).toBeLessThan(0.4);
  });
});

/** A cat as its card shows it: at the origin at its own size, standing at ease, over one breath at 30 frames a second. */
function standing(kind: CatKind, alive: number) {
  const rig = readRig(skeletonOf(`cat-${kind}.glb`))!;
  const group = new Group();
  group.add(rig.scene);
  group.updateWorldMatrix(true, true);
  const at = (name: string) => rig.joint[name]!.node.getWorldPosition(new Vector3());
  const turnOf = (name: string) => rig.joint[name]!.node.getWorldQuaternion(new Quaternion());
  /** How far each elbow hangs under its shoulder: [left, right]. */
  const hang = () => [at('armL1').y - at('armL2').y, at('armR1').y - at('armR2').y] as [number, number];
  const file = { hang: hang(), elbowL: at('armL2'), elbowR: at('armR2'), footL: at('footL'), footR: at('footR'), head: at('head'), hipsTurn: turnOf('hips'), headTurn: turnOf('head') };
  const pose = standPose(rig.frame);
  const out = { rig, file, chest: [] as number[], face: 0, feet: 0, elbowL: new Vector3(), elbowR: new Vector3(), ankles: [new Vector3(), new Vector3()], head: new Vector3(), backTurn: 0, faceTurn: 0, hang: [0, 0] as [number, number] };
  let first: Quaternion | null = null;
  for (let i = 0; i <= 120; i += 1) {
    applyPose(rig, group, pose, i / 30, alive, kind);
    group.updateWorldMatrix(true, true);
    out.chest.push(at('chest').y);
    const head = rig.joint.head!.node.getWorldQuaternion(new Quaternion());
    first ??= head;
    out.face = Math.max(out.face, first.angleTo(head));
    const ankles = [at('footL'), at('footR')];
    if (i === 0) out.ankles = ankles;
    out.feet = Math.max(out.feet, ankles[0]!.distanceTo(out.ankles[0]!), ankles[1]!.distanceTo(out.ankles[1]!));
    if (i === 0) {
      [out.elbowL, out.elbowR, out.head] = [at('armL2'), at('armR2'), at('head')];
      out.hang = hang();
      [out.backTurn, out.faceTurn] = [file.hipsTurn.angleTo(turnOf('hips')), file.headTurn.angleTo(head)];
    }
  }
  return out;
}

describe('the shipped cats, standing for their picture', () => {
  it.each(['engineer', 'thief', 'gentleman', 'miner'] as const)('the %s breathes so that a card can show it: its chest rises and falls about a hundredth of its height, its face and its feet stay still', (kind) => {
    const s = standing(kind, 1);
    const swing = Math.max(...s.chest) - Math.min(...s.chest);
    expect(swing).toBeGreaterThan(0.008);                                   // about 3 px on a cat drawn 300 px tall
    expect(swing).toBeLessThan(0.02);
    expect(s.face).toBeLessThan(0.012);
    expect(s.feet).toBeLessThan(1e-4);
  });

  it.each(['engineer', 'thief', 'gentleman', 'miner'] as const)('the %s stands square: its ankles side by side, each over its place, at the height the file gives', (kind) => {
    const s = standing(kind, 1);
    const [l, r] = s.ankles as [Vector3, Vector3];
    expect(l.x).toBeCloseTo(s.rig.frame.half, 4);
    expect(r.x).toBeCloseTo(-s.rig.frame.half, 4);
    expect(l.z).toBeCloseTo(0, 4);
    expect(r.z).toBeCloseTo(0, 4);
    expect(l.y).toBeCloseTo(s.rig.ankle, 4);
    expect(r.y).toBeCloseTo(s.rig.ankle, 4);
  });

  it('the engineer stands at ease: its arms hang lower and nearer its body than the file holds them', () => {
    const s = standing('engineer', 0);
    expect(s.elbowL.y).toBeLessThan(s.file.elbowL.y - 0.01);
    expect(s.elbowR.y).toBeLessThan(s.file.elbowR.y - 0.01);
    expect(s.elbowL.x).toBeLessThan(s.file.elbowL.x - 0.005);
    expect(s.elbowR.x).toBeGreaterThan(s.file.elbowR.x + 0.005);
  });

  it('the engineer straightens up: its back comes upright and its head back over its feet, while its face stays near level', () => {
    const s = standing('engineer', 0);
    expect(s.backTurn).toBeGreaterThan(0.14);                               // the file leans into a walk
    expect(s.head.z).toBeLessThan(s.file.head.z - 0.04);
    expect(s.faceTurn).toBeLessThan(0.12);                                  // or the hat's brim hides its eyes
  });

  it.each(['thief', 'gentleman', 'miner'] as const)('the %s, built standing, is not straightened', (kind) => {
    const s = standing(kind, 0);
    expect(s.backTurn).toBeLessThan(1e-6);
    expect(s.faceTurn).toBeLessThan(1e-6);
  });

  it('the thief stands with its hands down on its card: the creep\'s raised hands are for the walk', () => {
    const s = standing('thief', 0);
    expect(s.hang[0]).toBeGreaterThan(s.file.hang[0] - 0.005);
    expect(s.hang[1]).toBeGreaterThan(s.file.hang[1] - 0.005);
  });

  it('the gentleman holds its card up on a fingertip of its right paw, alive and held still: the card stands upright beside its head', () => {
    for (const alive of [0, 1]) {
      const { rig } = standing('gentleman', alive);
      const card = rig.joint.card!;
      expect(card.node.parent!.name).toBe('armR2');
      // The card lies along its bone's own length (y): that length stands within a tenth of a radian of straight up.
      const length = new Vector3(0, 1, 0).applyQuaternion(card.node.getWorldQuaternion(new Quaternion()));
      expect(length.angleTo(new Vector3(0, 1, 0)), `alive ${alive}`).toBeLessThan(0.1);
      // The fingertip is where the artist held it (0.62 up, 0.3 to the cat's right), less the stand's small drop.
      const tip = card.node.getWorldPosition(new Vector3());
      expect(tip.x).toBeCloseTo(-0.295, 1);
      expect(tip.y).toBeGreaterThan(0.56);
      // Alive, the card is tossed up to 0.11 off the fingertip now and then; held still it rests on it.
      expect(tip.y).toBeLessThan(alive ? 0.75 : 0.64);
    }
  });

  it('on its walk the gentleman\'s card stays up: its length never tips more than a third of a radian from upright, and the cape\'s hem keeps off the ground', () => {
    const rig = readRig(skeletonOf('cat-gentleman.glb'))!;
    const group = new Group();
    group.scale.setScalar(CAT_SCALE);
    group.add(rig.scene);
    const frame: CatFrame = { half: rig.frame.half * CAT_SCALE, pace: rig.frame.pace };
    const l = loop(route);
    for (let i = 0; i < 240; i += 1) {
      applyPose(rig, group, catPose(l, frame, 3 + i / 30), 3 + i / 30, 1, 'gentleman');
      group.updateWorldMatrix(true, true);
      const length = new Vector3(0, 1, 0).applyQuaternion(rig.joint.card!.node.getWorldQuaternion(new Quaternion()));
      expect(length.angleTo(new Vector3(0, 1, 0)), `frame ${i}`).toBeLessThan(0.34);
      // The lowest cape bone's joint stays over the ground it walks on (the route here is level at 0.5).
      expect(rig.joint.cape3!.node.getWorldPosition(new Vector3()).y, `hem at ${i}`).toBeGreaterThan(0.5);
    }
  });

  it.each(['engineer', 'gentleman', 'miner'] as const)('the %s, turned on its card, keeps its feet side by side under its hips: the turn is the pose\'s own, not a turn of the stage', (kind) => {
    const rig = readRig(skeletonOf(`cat-${kind}.glb`))!;
    const group = new Group();
    group.add(rig.scene);
    const pose = standPose(rig.frame, 0.4);
    expect(pose.body.yaw).toBe(0.4);
    applyPose(rig, group, pose, 0, 0, kind);
    group.updateWorldMatrix(true, true);
    expect(group.rotation.y).toBeCloseTo(0.4, 6);
    // In the cat's own frame (x to its left, z ahead) the ankles are level fore and aft, one hips' half to each side.
    const own = (name: string) => group.worldToLocal(rig.joint[name]!.node.getWorldPosition(new Vector3()));
    const [l, r] = [own('footL'), own('footR')];
    expect(l.z - r.z).toBeCloseTo(0, 2);
    expect(l.x).toBeCloseTo(rig.frame.half, 2);
    expect(r.x).toBeCloseTo(-rig.frame.half, 2);
  });

  it('held still it stands without breathing', () => {
    const s = standing('engineer', 0);
    expect(Math.max(...s.chest) - Math.min(...s.chest)).toBeLessThan(1e-6);
    expect(s.face).toBeLessThan(1e-6);
  });
});
