import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Bone, Group, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { standPose } from '../src/mining/cat';
import { CAT_BONES, CAT_EXTRA, applyPose, readRig, type CatKind } from '../src/mining/catRig';
import { catUrl } from '../src/mining/MiningCats';
import { MINING_DIR } from '../src/mining/manifest';

/**
 * What only some cats have or do: a cape in three parts that a wave runs down, a card on its own bone that spins on
 * a fingertip, and the slow look from side to side of a cat that stands in a room. Measured on a skeleton made
 * here, bones only: the pose code is the game's own.
 */
function skeleton(extra: readonly string[] = []): Group {
  const cat = new Group();
  cat.name = 'cat';
  const made = new Map<string, Object3D>([['cat', cat]]);
  const world = new Map<string, Vector3>([['cat', new Vector3()]]);
  const add = (name: string, parent: string, x: number, y: number, z: number) => {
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
    add(`leg${side}1`, 'hips', s * 0.07, 0.22, 0);
    add(`leg${side}2`, `leg${side}1`, s * 0.07, 0.14, 0.01);
    add(`foot${side}`, `leg${side}2`, s * 0.07, 0.06, 0);
  }
  if (extra.includes('cape2')) add('cape2', 'cape', 0, 0.34, -0.15);
  if (extra.includes('cape3')) add('cape3', 'cape2', 0, 0.2, -0.16);
  if (extra.includes('card')) add('card', 'armR2', -0.3, 0.33, 0.01);
  return cat;
}

/** A cat standing for its card or in its room, at one time: its rig and the node the pose moves. */
function stood(kind: CatKind, extra: readonly string[], seconds: number, alive = 1) {
  const rig = readRig(skeleton(extra))!;
  const g = new Group();
  g.add(rig.scene);
  applyPose(rig, g, standPose(rig.frame), seconds, alive, kind);
  g.updateWorldMatrix(true, true);
  return { rig, g };
}
/** Which way a bone faces, level: the angle of its own forward (z) axis about the vertical, positive to the cat's left. */
const facing = (o: Object3D) => {
  const z = new Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new Quaternion()));
  return Math.atan2(z.x, z.z);
};
const times = (to: number, step = 1 / 20) => Array.from({ length: Math.round(to / step) }, (_, i) => i * step);
const span = (vs: number[]) => Math.max(...vs) - Math.min(...vs);

describe('a cat\'s extra bones', () => {
  it('a file without them is a whole cat; with them, each is read', () => {
    expect(CAT_EXTRA).toEqual(['cape2', 'cape3', 'card']);
    const plain = readRig(skeleton())!;
    expect(CAT_EXTRA.map((n) => plain.joint[n])).toEqual([undefined, undefined, undefined]);
    const full = readRig(skeleton(CAT_EXTRA))!;
    for (const n of [...CAT_BONES, ...CAT_EXTRA]) expect(full.joint[n], n).toBeDefined();
  });

  it('a cat with a plain file is posed without them (the earlier files still walk)', () => {
    expect(() => stood('gentleman', [], 1.3)).not.toThrow();
  });
});

describe('a room\'s cat looks from side to side', () => {
  it.each(['merchant', 'chemist'] as const)('the %s, standing, turns its head a third of a radian or more to each side, slowly, its feet where they stand', (kind) => {
    const seen = times(14).map((t) => {
      const { rig } = stood(kind, [], t);
      return { head: facing(rig.joint.head!.node), chest: facing(rig.joint.chest!.node), foot: rig.joint.footL!.node.getWorldPosition(new Vector3()) };
    });
    const heads = seen.map((s) => s.head);
    expect(Math.max(...heads)).toBeGreaterThan(0.33);
    expect(Math.min(...heads)).toBeLessThan(-0.33);
    // The shoulders follow by less than the head; no frame jumps (20 frames a second: under 0.06 radians a frame).
    expect(span(seen.map((s) => s.chest))).toBeLessThan(span(heads) * 0.6);
    expect(span(seen.map((s) => s.chest))).toBeGreaterThan(0.15);
    for (let i = 1; i < heads.length; i += 1) expect(Math.abs(heads[i]! - heads[i - 1]!)).toBeLessThan(0.06);
    for (const s of seen) expect(s.foot.distanceTo(seen[0]!.foot)).toBeLessThan(1e-6);
  });

  it('it can be held still, and a cat of the island does not do it on its card', () => {
    expect(span(times(14, 0.5).map((t) => facing(stood('merchant', [], t, 0).rig.joint.head!.node)))).toBeLessThan(1e-9);
    expect(span(times(14, 0.5).map((t) => facing(stood('engineer', [], t).rig.joint.head!.node)))).toBeLessThan(0.02);
  });
});

describe('the gentleman\'s cape and card', () => {
  const pitch = (o: Object3D) => {
    const y = new Vector3(0, 1, 0).applyQuaternion(o.quaternion);
    return Math.atan2(y.z, y.y);
  };
  const CAPE = ['cape', 'cape2', 'cape3'] as const;

  it('a wave runs down the cape: each part swings, the hem more than the collar and later than it, and never in toward the legs', () => {
    const seen = times(6).map((t) => {
      const { rig } = stood('gentleman', CAT_EXTRA, t);
      return CAPE.map((n) => pitch(rig.joint[n]!.node));
    });
    const of = (i: number) => seen.map((s) => s[i]!);
    for (let i = 0; i < 3; i += 1) expect(span(of(i)), CAPE[i]).toBeGreaterThan(0.08);
    expect(span(of(2))).toBeGreaterThan(span(of(0)));
    // Later: the hem's highest moment is not the collar's.
    const peak = (vs: number[]) => vs.indexOf(Math.max(...vs.slice(0, 40)));
    expect(peak(of(2))).not.toBe(peak(of(0)));
    // Out behind is one sign of the turn (the collar's part at rest hangs at 0): it never goes the other way.
    const out = Math.sign(of(0).reduce((a, b) => a + b, 0));
    for (const v of of(0)) expect(v * out).toBeGreaterThanOrEqual(-1e-9);
  });

  it('held still the cape hangs; a file with one cape bone still flutters on it', () => {
    for (const n of CAPE) expect(span(times(6, 0.25).map((t) => pitch(stood('gentleman', CAT_EXTRA, t, 0).rig.joint[n]!.node)))).toBeLessThan(1e-9);
    expect(span(times(6).map((t) => pitch(stood('gentleman', [], t).rig.joint.cape!.node)))).toBeGreaterThan(0.08);
  });

  it('the cape of a cat that does not flutter keeps to its breath: the engineer\'s moves under a twentieth of a radian', () => {
    expect(span(times(6).map((t) => pitch(stood('engineer', CAT_EXTRA, t).rig.joint.cape!.node)))).toBeLessThan(0.05);
  });

  it('the card spins on the fingertip about its own length, more than a turn a second, and its length keeps pointing where the hand holds it', () => {
    const rest = readRig(skeleton(CAT_EXTRA))!.joint.card!.node;
    const [axis0, side0] = [new Vector3(0, 1, 0).applyQuaternion(rest.quaternion), new Vector3(1, 0, 0).applyQuaternion(rest.quaternion)];
    let [turned, last] = [0, 0];
    for (const t of times(3, 1 / 60)) {
      const card = stood('gentleman', CAT_EXTRA, t).rig.joint.card!.node;
      expect(new Vector3(0, 1, 0).applyQuaternion(card.quaternion).angleTo(axis0)).toBeLessThan(1e-6);
      const side = new Vector3(1, 0, 0).applyQuaternion(card.quaternion);
      const angle = Math.atan2(side.clone().cross(side0).dot(axis0), side.dot(side0));
      turned += Math.abs(Math.atan2(Math.sin(angle - last), Math.cos(angle - last)));
      last = angle;
    }
    expect(turned).toBeGreaterThan(3 * Math.PI * 2);
  });

  it('the card flies: now and then it leaves the fingertip along its own length, a twentieth of the cat\'s height or more, and comes back down onto it', () => {
    const rest = readRig(skeleton(CAT_EXTRA))!.joint.card!.node;
    const axis = new Vector3(0, 1, 0).applyQuaternion(rest.quaternion);
    const up = times(12, 1 / 30).map((t) => {
      const off = stood('gentleman', CAT_EXTRA, t).rig.joint.card!.node.position.clone().sub(rest.position);
      // Only along its length: nothing sideways.
      expect(off.clone().cross(axis).length()).toBeLessThan(1e-9);
      return off.dot(axis);
    });
    expect(Math.max(...up)).toBeGreaterThan(0.05);
    expect(Math.max(...up)).toBeLessThan(0.3);
    expect(Math.min(...up)).toBeGreaterThanOrEqual(0);
    // It is on the fingertip for a good part of the time, and it flies more than once in twelve seconds.
    expect(up.filter((v) => v < 0.002).length).toBeGreaterThan(up.length * 0.3);
    const flights = up.filter((v, i) => v > 0.05 && up[i - 1]! <= 0.05).length;
    expect(flights).toBeGreaterThanOrEqual(2);
  });

  it('held still the card rests on the fingertip, not turning', () => {
    const rest = readRig(skeleton(CAT_EXTRA))!.joint.card!.node;
    for (const t of [0.4, 1.7, 5.2]) {
      const card = stood('gentleman', CAT_EXTRA, t, 0).rig.joint.card!.node;
      expect(card.quaternion.angleTo(rest.quaternion)).toBeLessThan(1e-9);
      expect(card.position.distanceTo(rest.position)).toBeLessThan(1e-9);
    }
  });
});

describe('where a cat\'s file is', () => {
  it('a cat of the island is with the island\'s files; a room\'s cat is not, so a room never asks for an island file', () => {
    for (const kind of ['engineer', 'thief', 'gentleman', 'miner'] as const) expect(catUrl(kind)).toBe(`${MINING_DIR}/cat-${kind}.glb`);
    for (const kind of ['merchant', 'chemist'] as const) {
      expect(catUrl(kind)).toMatch(new RegExp(`/assets/cats/cat-${kind}\\.glb$`));
      expect(catUrl(kind)).not.toContain('/assets/mining/');
    }
  });
});

/** The room cats' shipped files (a cat is added here when its file ships). */
const ROOM_FILES = ['merchant', 'chemist'] as const;

interface FileNode { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }
interface FileJson {
  nodes: FileNode[];
  scenes: { nodes: number[] }[];
  skins?: { joints: number[] }[];
  meshes: unknown[];
  animations?: unknown[];
  extensionsUsed?: string[];
}
const fileOf = (kind: string) => join(__dirname, '../public', catUrl(kind as CatKind));
function jsonOf(kind: string): FileJson {
  const data = readFileSync(fileOf(kind));
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8')) as FileJson;
}
/** The file's node tree as three.js objects: every joint where the file puts it at rest. */
function skeletonOf(kind: string): Group {
  const G = jsonOf(kind);
  const made = G.nodes.map((n) => {
    const o = new Object3D();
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

describe('the room cats\' files', () => {
  it.each(ROOM_FILES)('the %s is one painted skin over the cats\' skeleton, with no stored animation, under 450 KB', (kind) => {
    const G = jsonOf(kind);
    expect(G.skins).toHaveLength(1);
    expect(G.meshes).toHaveLength(1);
    expect(G.animations ?? []).toHaveLength(0);
    const joints = G.skins![0]!.joints.map((i) => G.nodes[i]!.name!);
    for (const bone of CAT_BONES) expect(joints, bone).toContain(bone);
    expect(joints.filter((j) => !CAT_BONES.includes(j) && !(CAT_EXTRA as readonly string[]).includes(j))).toEqual([]);
    expect(G.extensionsUsed).toContain('KHR_materials_unlit');
    expect(statSync(fileOf(kind)).size).toBeLessThan(450_000);
  });

  it.each(ROOM_FILES)('the %s stands on its own legs in the game\'s pose: both ankles where the stand puts them, and it breathes and looks to both sides', (kind) => {
    const seen = times(14, 0.1).map((t) => {
      const rig = readRig(skeletonOf(kind))!;
      const g = new Group();
      g.add(rig.scene);
      const pose = standPose(rig.frame);
      applyPose(rig, g, pose, t, 1, kind as CatKind);
      g.updateWorldMatrix(true, true);
      const at = (n: string) => rig.joint[n]!.node.getWorldPosition(new Vector3());
      // Each ankle over its foot's place, at the file's own ankle height: the legs reach (no overstretched knee).
      for (const [leg, bone] of [['l', 'footL'], ['r', 'footR']] as const) {
        const [a, f] = [at(bone), pose.feet[leg]];
        expect(Math.hypot(a.x - f.x, a.y - (f.y + rig.ankle), a.z - f.z), `${bone} at ${t}`).toBeLessThan(2e-3);
      }
      return { head: facing(rig.joint.head!.node), chest: at('chest').y };
    });
    expect(Math.max(...seen.map((s) => s.head))).toBeGreaterThan(0.33);
    expect(Math.min(...seen.map((s) => s.head))).toBeLessThan(-0.33);
    expect(span(seen.map((s) => s.chest))).toBeGreaterThan(0.005);
  });
});
