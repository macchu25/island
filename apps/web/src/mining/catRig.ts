/*
 * The cat's skeleton, and how a pose (cat.ts) bends it. The file (art/blender/mining/cat.py) holds one skin over
 * named bones and no animation: every frame the trunk, head, tail, ears and belly are turned from the walk's
 * rhythm, and each leg is solved from its hip to its foot's place on the ground (two-bone inverse kinematics), so
 * the feet stand still on the ground while the body moves over them.
 *
 * Turns are written in the cat's own axes at rest (x to its left, y up, z forward), whatever axes the file gave
 * each bone: a bone's rest orientation is read once and every turn is carried through it.
 */
import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import { LEGS, type CatFrame, type CatPose, type Leg } from './cat';

const TAU = Math.PI * 2;

/** All in the model's own units (the cat's scale multiplies them on the island). */
/** The trunk rides this much under its rest height, so the legs are never quite straight. */
const STAND_DROP = 0.045;
/** Lying down lowers the trunk by this much more: onto its belly. */
const LIE_DROP = 0.045;
/** A foot's height at the top of a step. */
const STEP_LIFT = 0.055;
/** The walk's bounce (one dip per footfall), rock, side shift, roll, twist and nod at full speed. */
const BOB = 0.007;
const ROCK = 0.045;
const SWAY = 0.02;
const ROLL = 0.06;
const TWIST = 0.1;
const NOD = 0.035;
/** How far the belly swings behind the trunk's sway, in radians. */
const BELLY_SWING = 0.2;

const LEG_BONES: Record<Leg, readonly [upper: string, lower: string, paw: string]> = {
  fl: ['legFL1', 'legFL2', 'pawFL'],
  fr: ['legFR1', 'legFR2', 'pawFR'],
  bl: ['legBL1', 'legBL2', 'pawBL'],
  br: ['legBR1', 'legBR2', 'pawBR'],
};
const TAIL = ['tail1', 'tail2', 'tail3', 'tail4'] as const;
const NAMES = ['body', 'pelvis', 'chest', 'belly', 'head', 'earL', 'earR', ...TAIL, ...LEGS.flatMap((leg) => LEG_BONES[leg])];

interface Joint {
  node: Object3D;
  /** Rest: local orientation and position, and the orientation and place in the cat's own space. */
  local: Quaternion;
  position: Vector3;
  world: Quaternion;
  at: Vector3;
  /** local * inverse(world): a turn T in the cat's axes becomes the local orientation `carry * T * world`. */
  carry: Quaternion;
}

interface LegRig {
  upper: Joint;
  lower: Joint;
  paw: Joint;
  thigh: number;
  shin: number;
  /** Rest directions hip to knee and knee to ankle, in the cat's space. */
  down1: Vector3;
  down2: Vector3;
  /** 1 for a back leg (the knee folds forward), -1 for a front leg (the elbow folds back). */
  fold: number;
}

export interface CatRig {
  scene: Object3D;
  joint: Record<string, Joint>;
  legs: Record<Leg, LegRig>;
  /** The cat's build in the model's units, and its ankles' height over the ground. */
  frame: CatFrame;
  ankle: number;
  /** The rest orientation of the body bone's parent: offsets of the trunk are carried through it. */
  bodyParent: Quaternion;
}

/** Reads the skeleton out of a copy of the file's scene (not yet in the island's scene). Null when a bone is missing. */
export function readRig(scene: Object3D): CatRig | null {
  scene.updateMatrixWorld(true);
  const joint: Record<string, Joint> = {};
  for (const name of NAMES) {
    const node = scene.getObjectByName(name);
    if (!node) return null;
    const world = node.getWorldQuaternion(new Quaternion());
    joint[name] = { node, local: node.quaternion.clone(), position: node.position.clone(), world, at: node.getWorldPosition(new Vector3()), carry: node.quaternion.clone().multiply(world.clone().invert()) };
  }
  const legs = {} as Record<Leg, LegRig>;
  for (const leg of LEGS) {
    const [upper, lower, paw] = LEG_BONES[leg].map((n) => joint[n]!) as [Joint, Joint, Joint];
    const [a, b] = [lower.at.clone().sub(upper.at), paw.at.clone().sub(lower.at)];
    legs[leg] = { upper, lower, paw, thigh: a.length(), shin: b.length(), down1: a.clone().normalize(), down2: b.clone().normalize(), fold: leg === 'bl' || leg === 'br' ? 1 : -1 };
  }
  const [fl, bl] = [joint.pawFL!.at, joint.pawBL!.at];
  const parent = joint.body!.node.parent;
  return {
    scene,
    joint,
    legs,
    frame: { front: fl.z, back: -bl.z, halfFront: Math.abs(fl.x), halfBack: Math.abs(bl.x) },
    ankle: (fl.y + bl.y) / 2,
    bodyParent: parent ? parent.getWorldQuaternion(new Quaternion()) : new Quaternion(),
  };
}

const euler = new Euler();
const turn = new Quaternion();
const [q1, q2, q3, groupQ] = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
const [v1, v2, v3, hip, aim, knee, ahead] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** Turns a bone by pitch (about x, nose down positive), yaw (about y, to the left positive) and roll (about z, left side up positive), in the cat's axes. */
function setTurn(j: Joint, x: number, y: number, z: number): void {
  turn.setFromEuler(euler.set(x, y, z, 'YXZ'));
  j.node.quaternion.copy(j.carry).multiply(turn).multiply(j.world);
}

/** A short pulse now and then (an ear's flick, the tail tip's twitch): 0 most of the time, up to 1. */
const flick = (seconds: number, every: number, shift: number) => Math.max(0, Math.sin((seconds / every) * TAU + shift)) ** 24;

/**
 * Puts the cat in a pose. `group` is the cat's node on the island (it is moved and turned here; its scale is the
 * cat's size), `seconds` drives what does not follow the steps (breathing, the tail's idle wave, ears, looking
 * round) and `alive` = 0 holds those still.
 */
export function applyPose(rig: CatRig, group: Object3D, pose: CatPose, seconds: number, alive: number): void {
  const { joint } = rig;
  const [m, lying] = [pose.moving, pose.rest];
  group.position.set(pose.body.x, pose.body.y, pose.body.z);
  group.rotation.set(0, pose.body.yaw, 0);

  // The walk's rhythm. A girdle is highest, and leans away, while one of its legs is in the air: the back legs'
  // swings are centred on 0.9 and 0.4 of the cycle, the front legs' on 0.65 and 0.15.
  const [hind, fore] = [TAU * (pose.phase - 0.9), TAU * (pose.phase - 0.65)];
  const [swayH, swayF] = [-Math.cos(hind), -Math.cos(fore)];              // -1: leaning right (the left leg is up)
  const [bobH, bobF] = [Math.cos(2 * hind), Math.cos(2 * fore)];
  const breath = alive * Math.sin(seconds * 1.9);

  const body = joint.body!;
  v1.set(m * SWAY * (swayH + swayF) * 0.5, -STAND_DROP - lying * LIE_DROP + m * BOB * Math.cos(4 * hind) + 0.003 * breath, 0);
  body.node.position.copy(body.position).add(v1.applyQuaternion(q1.copy(rig.bodyParent).invert()));
  setTurn(body, -pose.body.pitch * (1 - lying) - m * ROCK * (bobF - bobH) * 0.5, 0, 0);

  const bend = Math.max(-1.2, Math.min(1.2, pose.body.bend)) * 0.28;       // the spine curves through a turn
  const [twistH, twistF] = [-m * TWIST * Math.cos(TAU * pose.phase), -m * TWIST * Math.cos(TAU * (pose.phase - 0.75))];
  setTurn(joint.pelvis!, 0, twistH - bend, -m * ROLL * swayH);
  setTurn(joint.chest!, 0.1 * lying, twistF + bend, -m * ROLL * swayF);
  // The head stays level over the rolling chest, nods a little with the front steps, and looks into a turn.
  const look = alive * lying * 0.5 * Math.sin(seconds * 0.55) * Math.sin(seconds * 0.17 + 1);
  setTurn(joint.head!, 0.16 * lying + m * NOD * bobF + 0.02 * breath * lying, -0.7 * twistF + bend * 0.6 + look, 0.7 * m * ROLL * swayF);
  setTurn(joint.earL!, 0, 0, -0.35 * alive * flick(seconds, 4.3, 0.4));
  setTurn(joint.earR!, 0, 0, 0.35 * alive * flick(seconds, 5.9, 2.1));

  // The belly hangs: it swings a beat behind the trunk's sway, bounces after the steps, and spreads on the ground.
  const belly = joint.belly!;
  setTurn(belly, 0, 0, m * BELLY_SWING * Math.cos(hind - 0.9));
  const squash = 0.12 * lying + m * 0.05 * Math.cos(2 * hind - 1.3) - 0.02 * breath;
  belly.node.scale.set(1 + squash * 0.8, 1 - squash, 1 + squash * 0.8);

  // The tail: a wave runs up it with the steps, a slower one all the time; lying, it comes down and curls round.
  TAIL.forEach((name, i) => {
    const wave = m * (0.1 + 0.05 * i) * Math.sin(TAU * pose.phase - i * 0.8) + alive * (0.05 + 0.03 * i) * Math.sin(seconds * 1.5 - i * 0.7);
    const curl = lying * (i === 0 ? 0 : 0.55) + lying * alive * (i === 3 ? 0.5 * flick(seconds, 2.7, 1) : 0);
    setTurn(joint[name]!, i === 0 ? -0.85 * lying : i === 1 ? -0.35 * lying : 0, wave * 0.5 + curl, wave);
  });

  // The legs, from where the trunk now holds each hip to where the foot stands.
  group.updateWorldMatrix(true, true);
  group.getWorldQuaternion(groupQ);
  const size = group.getWorldScale(v1).x;
  ahead.set(0, 0, 1).applyQuaternion(groupQ);
  for (const leg of LEGS) {
    const [l, foot] = [rig.legs[leg], pose.feet[leg]];
    const [thigh, shin] = [l.thigh * size, l.shin * size];
    l.upper.node.getWorldPosition(hip);
    aim.set(foot.x, foot.y + (rig.ankle + foot.lift * STEP_LIFT) * size, foot.z).sub(hip);
    const reach = Math.min(Math.max(aim.length(), Math.abs(thigh - shin) + 1e-4), (thigh + shin) * 0.9995);
    aim.normalize();
    // The knee: on the circle where the two bones meet, on the side the leg folds to.
    const along = (thigh * thigh + reach * reach - shin * shin) / (2 * reach);
    const out = Math.sqrt(Math.max(0, thigh * thigh - along * along));
    v2.copy(ahead).multiplyScalar(l.fold).addScaledVector(aim, -l.fold * ahead.dot(aim));
    if (v2.lengthSq() < 1e-8) v2.copy(ahead).multiplyScalar(l.fold);
    v2.normalize();
    knee.copy(aim).multiplyScalar(along).addScaledVector(v2, out);            // from the hip
    v3.copy(aim).multiplyScalar(reach).sub(knee).normalize();                 // knee to ankle
    knee.normalize();
    // Each bone's orientation in the world: its rest one, swung so that it points down its new line.
    q1.setFromUnitVectors(v1.copy(l.down1).applyQuaternion(groupQ), knee).multiply(groupQ).multiply(l.upper.world);
    l.upper.node.parent!.getWorldQuaternion(q3);
    l.upper.node.quaternion.copy(q3.invert()).multiply(q1);
    q2.setFromUnitVectors(v1.copy(l.down2).applyQuaternion(groupQ), v3).multiply(groupQ).multiply(l.lower.world);
    l.lower.node.quaternion.copy(q3.copy(q1).invert()).multiply(q2);
    // The paw stays level, toes down a little while it is in the air.
    turn.setFromEuler(euler.set(0.5 * foot.lift, 0, 0, 'YXZ'));
    q1.copy(groupQ).multiply(turn).multiply(l.paw.world);
    l.paw.node.quaternion.copy(q2.invert()).multiply(q1);
  }
}
