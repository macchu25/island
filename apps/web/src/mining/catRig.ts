/*
 * A cat's skeleton, and how a pose (cat.ts) bends it. Every cat file (art/blender/mining/catlib.py) holds one skin
 * over the same named bones and no animation: every frame the hips, chest, head, arms, tail, ears and cape are
 * turned from the walk's rhythm, and each leg is solved from its hip to its foot's place on the ground (two-bone
 * inverse kinematics), so the feet stand still on the ground while the body moves over them.
 *
 * Turns are written in the cat's own axes at rest (x to its left, y up, z forward), whatever axes the file gave
 * each bone: a bone's rest orientation is read once and every turn is carried through it.
 */
import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import { LEGS, type CatFrame, type CatPose, type Leg } from './cat';

const TAU = Math.PI * 2;

export type CatKind = 'engineer' | 'thief';

/** How a kind of cat carries itself. Lengths are in the model's own units (the cat's scale multiplies them). */
interface Style {
  /** The hips ride this much lower while it walks. */
  crouch: number;
  /** It leans this far forward while it walks, in radians. */
  lean: number;
  /** How far each arm swings against the legs, in radians. */
  swing: number;
  /** 0 to 1: the arms are held up in front of the chest instead of hanging. */
  hold: number;
  /** How far the head looks from side to side on the way, in radians. */
  scan: number;
  /** A step's height and the walk's bounce, as shares of the common ones. */
  lift: number;
  bounce: number;
  /** How far the cape streams behind at a full walk, in radians. */
  cape: number;
  /** 1: the ears flick now and then. 0 under a hat they would pass through. */
  ears: number;
}

const STYLE: Record<CatKind, Style> = {
  // A brisk, upright march.
  engineer: { crouch: 0, lean: 0.06, swing: 0.8, hold: 0, scan: 0, lift: 1, bounce: 1.3, cape: 0.2, ears: 0 },
  // A creep: low, leaning in, hands up, on high careful steps, looking about.
  thief: { crouch: 0.03, lean: 0.22, swing: 0.1, hold: 1, scan: 0.35, lift: 1.5, bounce: 0.5, cape: 0.3, ears: 1 },
};

/** The hips ride this much under their rest height, so the legs are never quite straight. */
const STAND_DROP = 0.032;
/** At its work a cat goes down by this much more. */
const WORK_DROP = 0.05;
/** A foot's height at the top of a step. */
const STEP_LIFT = 0.045;
/** The walk's bounce, side shift, roll, twist and nod at full speed. */
const BOB = 0.008;
const SWAY = 0.024;
const ROLL = 0.07;
const TWIST = 0.16;
const NOD = 0.04;

const LEG_BONES: Record<Leg, readonly [upper: string, lower: string, foot: string]> = {
  l: ['legL1', 'legL2', 'footL'],
  r: ['legR1', 'legR2', 'footR'],
};
const TAIL = ['tail1', 'tail2', 'tail3'] as const;
/** The bones every cat file has. */
export const CAT_BONES = ['hips', 'chest', 'head', 'cape', 'earL', 'earR', 'armL1', 'armL2', 'armR1', 'armR2', ...TAIL, ...LEGS.flatMap((leg) => LEG_BONES[leg])];

interface Joint {
  node: Object3D;
  /** Rest: local position, and the orientation and place in the cat's own space. */
  position: Vector3;
  world: Quaternion;
  at: Vector3;
  /** local * inverse(world): a turn T in the cat's axes becomes the local orientation `carry * T * world`. */
  carry: Quaternion;
}

interface LegRig {
  upper: Joint;
  lower: Joint;
  foot: Joint;
  thigh: number;
  shin: number;
  /** Rest directions hip to knee and knee to ankle, in the cat's space. */
  down1: Vector3;
  down2: Vector3;
}

export interface CatRig {
  scene: Object3D;
  joint: Record<string, Joint>;
  legs: Record<Leg, LegRig>;
  /** The cat's build in the model's units, and its ankles' height over the ground. */
  frame: CatFrame;
  ankle: number;
  /** The rest orientation of the hips' parent: offsets of the hips are carried through it. */
  hipsParent: Quaternion;
}

/** Reads the skeleton out of a copy of the file's scene (not yet in the island's scene). Null when a bone is missing. */
export function readRig(scene: Object3D): CatRig | null {
  scene.updateMatrixWorld(true);
  const joint: Record<string, Joint> = {};
  for (const name of CAT_BONES) {
    const node = scene.getObjectByName(name);
    if (!node) return null;
    const world = node.getWorldQuaternion(new Quaternion());
    joint[name] = { node, position: node.position.clone(), world, at: node.getWorldPosition(new Vector3()), carry: node.quaternion.clone().multiply(world.clone().invert()) };
  }
  const legs = {} as Record<Leg, LegRig>;
  for (const leg of LEGS) {
    const [upper, lower, foot] = LEG_BONES[leg].map((n) => joint[n]!) as [Joint, Joint, Joint];
    const [a, b] = [lower.at.clone().sub(upper.at), foot.at.clone().sub(lower.at)];
    legs[leg] = { upper, lower, foot, thigh: a.length(), shin: b.length(), down1: a.clone().normalize(), down2: b.clone().normalize() };
  }
  const [l, r] = [joint.footL!.at, joint.footR!.at];
  const parent = joint.hips!.node.parent;
  return {
    scene,
    joint,
    legs,
    frame: { half: (Math.abs(l.x) + Math.abs(r.x)) / 2 },
    ankle: (l.y + r.y) / 2,
    hipsParent: parent ? parent.getWorldQuaternion(new Quaternion()) : new Quaternion(),
  };
}

const euler = new Euler();
const turn = new Quaternion();
const [q1, q2, q3, groupQ] = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
const [v1, v2, v3, hip, aim, knee, ahead] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/**
 * Turns a bone in the cat's axes: x is a pitch (positive tips a head nose down, and swings a hanging arm back),
 * y a yaw (positive to the cat's left), z a roll (positive lifts its left side).
 */
function setTurn(j: Joint, x: number, y: number, z: number): void {
  turn.setFromEuler(euler.set(x, y, z, 'YXZ'));
  j.node.quaternion.copy(j.carry).multiply(turn).multiply(j.world);
}

/** A short pulse now and then (an ear's flick): 0 most of the time, up to 1. */
const flick = (seconds: number, every: number, shift: number) => Math.max(0, Math.sin((seconds / every) * TAU + shift)) ** 24;
const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

/**
 * Puts a cat in a pose. `group` is the cat's node on the island (it is moved and turned here; its scale is the
 * cat's size), `seconds` drives what does not follow the steps (breathing, the tail's idle wave, ears, its work at
 * a stop) and `alive` = 0 holds those still.
 */
export function applyPose(rig: CatRig, group: Object3D, pose: CatPose, seconds: number, alive: number, kind: CatKind): void {
  const { joint } = rig;
  const s = STYLE[kind];
  const m = pose.moving;
  // Its work at a stop: the engineer bends over something and hammers at it, the thief ducks and looks about.
  const [tinker, peek] = [kind === 'engineer' ? pose.rest : 0, kind === 'thief' ? pose.rest : 0];
  group.position.set(pose.body.x, pose.body.y, pose.body.z);
  group.rotation.set(0, pose.body.yaw, 0);

  // The walk's rhythm. The left foot comes down at a whole cycle and is in the air around 0.8 of it, the right
  // around 0.3: the hips are over the foot that stands, highest while the other passes, and turned to the foot
  // that has just landed in front.
  const p = TAU * pose.phase;
  const over = -Math.cos(p - TAU * 0.8);                                  // 1: over the left foot
  const bob = Math.cos(2 * (p - TAU * 0.3));
  const land = Math.cos(p);                                               // 1: the left foot is in front
  const breath = alive * Math.sin(seconds * 2.1);
  const hammer = alive * Math.sin(seconds * 9);
  const glance = alive * Math.sin(seconds * 1.3);

  const hips = joint.hips!;
  const drop = STAND_DROP + m * s.crouch + (tinker + peek) * WORK_DROP;
  v1.set(m * SWAY * over, -drop + m * BOB * s.bounce * bob + 0.003 * breath, 0);
  hips.node.position.copy(hips.position).add(v1.applyQuaternion(q1.copy(rig.hipsParent).invert()));
  const lean = m * (s.lean + 0.4 * clamp(pose.body.slope, 0.3)) + 0.3 * tinker + 0.16 * peek;
  const twist = -m * TWIST * land;
  setTurn(hips, lean, twist, -m * ROLL * over);
  // The shoulders turn against the hips and stay nearer level; the head stays level and looks ahead.
  const bend = 0.25 * tinker + 0.1 * peek;
  setTurn(joint.chest!, bend, -1.7 * twist, 0.5 * m * ROLL * over);
  const look = alive * m * s.scan * Math.sin(seconds * 1.1) + 0.65 * peek * glance;
  setTurn(joint.head!, -0.8 * m * s.lean + 0.12 * tinker - 0.3 * peek + m * NOD * bob + 0.015 * breath, 0.7 * twist + look, 0.5 * m * ROLL * over + 0.12 * peek * glance);
  setTurn(joint.earL!, 0, 0, -0.35 * s.ears * alive * flick(seconds, peek > 0 ? 1.7 : 4.3, 0.4));
  setTurn(joint.earR!, 0, 0, 0.35 * s.ears * alive * flick(seconds, peek > 0 ? 2.3 : 5.9, 2.1));
  setTurn(joint.cape!, m * (s.cape + 0.08 * bob) + 0.02 * breath, 0, 0.08 * m * over);

  // The arms swing against the legs (the left arm is forward when the right foot is), bent a little on the way
  // forward; held up in front for a creep; at work they reach forward, and the engineer's right one hammers.
  const swing = m * s.swing * land;
  const reach = -(0.95 * s.hold + 1.3 * tinker + 0.45 * peek);
  const fold = -(0.7 * s.hold + 0.5 * tinker + 0.45 * peek);
  const inward = 0.3 * s.hold + 0.25 * tinker + 0.2 * peek;
  const elbow = 0.35 * m * s.swing;
  setTurn(joint.armL1!, swing + reach, -inward, 0);
  setTurn(joint.armL2!, fold - elbow * Math.max(0, -land), 0, 0);
  setTurn(joint.armR1!, -swing + reach + tinker * (-0.2 + 0.35 * hammer), inward, 0);
  setTurn(joint.armR2!, fold - elbow * Math.max(0, land) + tinker * (-0.1 - 0.3 * hammer), 0, 0);

  // The tail: a wave runs along it with the steps, a slower one all the time, a quick swish while the thief waits.
  TAIL.forEach((name, i) => {
    const wave = m * (0.16 + 0.08 * i) * Math.sin(p - i * 0.9) + alive * (0.07 + 0.04 * i) * Math.sin(seconds * 1.6 - i * 0.7) + alive * peek * 0.25 * Math.sin(seconds * 4.5 - i);
    setTurn(joint[name]!, 0, wave, 0.3 * wave);
  });

  // The legs, from where the hips now hold each one to where its foot stands.
  group.updateWorldMatrix(true, true);
  group.getWorldQuaternion(groupQ);
  const size = group.getWorldScale(v1).x;
  ahead.set(0, 0, 1).applyQuaternion(groupQ);
  for (const leg of LEGS) {
    const [l, foot] = [rig.legs[leg], pose.feet[leg]];
    const [thigh, shin] = [l.thigh * size, l.shin * size];
    l.upper.node.getWorldPosition(hip);
    aim.set(foot.x, foot.y + (rig.ankle + foot.lift * STEP_LIFT * s.lift) * size, foot.z).sub(hip);
    const far = Math.min(Math.max(aim.length(), Math.abs(thigh - shin) + 1e-4), (thigh + shin) * 0.9995);
    aim.normalize();
    // The knee: on the circle where the two bones meet, on the side ahead of the cat.
    const along = (thigh * thigh + far * far - shin * shin) / (2 * far);
    const out = Math.sqrt(Math.max(0, thigh * thigh - along * along));
    v2.copy(ahead).addScaledVector(aim, -ahead.dot(aim));
    if (v2.lengthSq() < 1e-8) v2.copy(ahead);
    v2.normalize();
    knee.copy(aim).multiplyScalar(along).addScaledVector(v2, out);            // from the hip
    v3.copy(aim).multiplyScalar(far).sub(knee).normalize();                   // knee to ankle
    knee.normalize();
    // Each bone's orientation in the world: its rest one, swung so that it points down its new line.
    q1.setFromUnitVectors(v1.copy(l.down1).applyQuaternion(groupQ), knee).multiply(groupQ).multiply(l.upper.world);
    l.upper.node.parent!.getWorldQuaternion(q3);
    l.upper.node.quaternion.copy(q3.invert()).multiply(q1);
    q2.setFromUnitVectors(v1.copy(l.down2).applyQuaternion(groupQ), v3).multiply(groupQ).multiply(l.lower.world);
    l.lower.node.quaternion.copy(q3.copy(q1).invert()).multiply(q2);
    // The foot stays level, toes down a little while it is in the air.
    turn.setFromEuler(euler.set(0.35 * foot.lift, 0, 0, 'YXZ'));
    q1.copy(groupQ).multiply(turn).multiply(l.foot.world);
    l.foot.node.quaternion.copy(q2.invert()).multiply(q1);
  }
}
