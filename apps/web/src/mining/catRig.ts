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

/**
 * The kinds of cat. The engineer, the thief, the gentleman and the miner walk the mining island; the merchant and
 * the chemist stand in a room (the market, the atom chamber) and never walk.
 */
export type CatKind = 'engineer' | 'thief' | 'gentleman' | 'miner' | 'merchant' | 'chemist';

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
  /**
   * Standing at ease (a card): how far its hips bring it upright from the file's rest pose, and how far its arms
   * come down to its sides, in radians. For a file whose rest pose leans into a walk with its arms out. The chest
   * and the head follow the hips by fixed shares (EASE_CHEST, EASE_CHIN).
   */
  back: number;
  arms: number;
  /** 1: its right paw holds something up beside its head all the time (a card on a fingertip): that arm never swings. */
  carry: number;
  /** What it does at a stop on its way: it bends over something and hammers at it, or it ducks and looks about. */
  work: 'tinker' | 'peek' | 'none';
  /** Standing at ease, it looks slowly from side to side: how far its head turns each way, in radians. */
  turn: number;
  /** 1: its cape flutters all the time, a wave running from the collar to the hem. */
  flutter: number;
  /** What it holds on its `card` bone spins on its fingertip this many turns a second, and is tossed up now and then. */
  spin: number;
}

const STYLE: Record<CatKind, Style> = {
  // A brisk, upright march.
  engineer: { crouch: 0, lean: 0.06, swing: 0.8, hold: 0, scan: 0, lift: 1, bounce: 1.3, cape: 0.2, ears: 0, back: 0.16, arms: 0.45, carry: 0, work: 'tinker', turn: 0, flutter: 0, spin: 0 },
  // A creep: low, leaning in, hands up, on high careful steps, looking about.
  thief: { crouch: 0.03, lean: 0.22, swing: 0.1, hold: 1, scan: 0.35, lift: 1.5, bounce: 0.5, cape: 0.3, ears: 1, back: 0, arms: 0, carry: 0, work: 'peek', turn: 0, flutter: 0, spin: 0 },
  // A stroll: upright, unhurried, a card spinning on a fingertip of its raised left hand, its cape fluttering behind.
  gentleman: { crouch: 0, lean: 0.04, swing: 0.5, hold: 0, scan: 0.15, lift: 1, bounce: 0.8, cape: 0.35, ears: 0, back: 0, arms: 0, carry: 1, work: 'none', turn: 0, flutter: 1, spin: 1.4 },
  // A worker's walk, and at a stop it swings at the rock.
  miner: { crouch: 0, lean: 0.08, swing: 0.7, hold: 0, scan: 0, lift: 1, bounce: 1.1, cape: 0.2, ears: 0, back: 0, arms: 0, carry: 0, work: 'tinker', turn: 0, flutter: 0, spin: 0 },
  // The room's cats stand as their files hold them, breathe, and look from side to side.
  merchant: { crouch: 0, lean: 0, swing: 0, hold: 0, scan: 0, lift: 1, bounce: 1, cape: 0, ears: 0, back: 0, arms: 0, carry: 0, work: 'none', turn: 0.5, flutter: 0, spin: 0 },
  chemist: { crouch: 0, lean: 0, swing: 0, hold: 0, scan: 0, lift: 1, bounce: 1, cape: 0, ears: 0, back: 0, arms: 0, carry: 0, work: 'none', turn: 0.5, flutter: 0, spin: 0 },
};

/**
 * The legs (hip to knee to ankle, in the model's units) of the cats the walk was tuned on. The heights below are
 * for such legs: a cat on other legs has them in proportion (its `pace`), and its steps and speed with them (cat.ts).
 */
export const TUNED_LEG = 0.191;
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
/**
 * A breath at ease: the hips rise and fall this much (the model's units) and the chest tips back this far (radians),
 * the head tipping as far forward so the face stays still. On a card's cat, 300 px tall, about 3.5 px of rise.
 */
const BREATH_RISE = 0.006;
const BREATH_TIP = 0.03;
/**
 * Standing at ease: the chest straightens by this share of the hips' turn again, and the head tips forward by this
 * share of it, so the face stays near level (it ends a tenth of a radian up: under a hat, the eyes show).
 */
const EASE_CHEST = 0.4;
const EASE_CHIN = 0.75;
const BREATH_ARMS = 0.04;
/**
 * The look from side to side of a cat at ease: one look there and back takes TURN_SECONDS; the head holds at each
 * side for a moment (TURN_HOLD shapes the swing: higher, a longer hold and a quicker crossing). The shoulders take
 * TURN_CHEST of the turn and the head the rest.
 */
const TURN_SECONDS = 9;
const TURN_HOLD = 1.6;
const TURN_CHEST = 0.4;
/**
 * A fluttering cape: each part lifts out behind by up to twice FLUTTER_LIFT (the next part down by FLUTTER_GROW
 * more), FLUTTER_BEATS times a second, each part FLUTTER_LAG of a beat after the one above it. A quicker, smaller
 * ripple rides on it. It only lifts away from the legs, never in toward them.
 */
const FLUTTER_LIFT = 0.07;
const FLUTTER_GROW = 0.05;
const FLUTTER_BEATS = 0.55;
const FLUTTER_LAG = 0.17;
/** A spinning card is tossed up from the fingertip every TOSS_EVERY seconds, TOSS_HIGH high (the model's units), for TOSS_SECONDS. */
const TOSS_EVERY = 3.6;
const TOSS_SECONDS = 0.9;
const TOSS_HIGH = 0.11;

const LEG_BONES: Record<Leg, readonly [upper: string, lower: string, foot: string]> = {
  l: ['legL1', 'legL2', 'footL'],
  r: ['legR1', 'legR2', 'footR'],
};
const TAIL = ['tail1', 'tail2', 'tail3'] as const;
const CAPE = ['cape', 'cape2', 'cape3'] as const;
/** The bones every cat file has. */
export const CAT_BONES = ['hips', 'chest', 'head', 'cape', 'earL', 'earR', 'armL1', 'armL2', 'armR1', 'armR2', ...TAIL, ...LEGS.flatMap((leg) => LEG_BONES[leg])];
/**
 * Bones a file may have besides: two more parts of a cape, hung one under the other from `cape`, and a `card` on a
 * forearm: the thing held, alone on its bone, lying along the bone's own length (its y axis) from the fingertip out.
 */
export const CAT_EXTRA = ['cape2', 'cape3', 'card'] as const;
/**
 * The carrying arm's turns, [pitch, yaw, roll] in radians, for its upper arm and its forearm. The gentleman's file
 * rests with that arm lowered; these two turns give back the pose its artist drew: forearm and card straight up
 * beside the hat, fingertip 0.62 high. The forearm's turn is taken in its upper arm's turned frame (the file's
 * recipe measured it in the cat's own, pitch -0.4093 and roll -1.1221 after the upper arm's: the same pose).
 */
const CARRY_UPPER = [0.3214, 0, -1.2217] as const;
const CARRY_LOWER = [0.0859, -0.6419, -1.042] as const;

export interface Joint {
  node: Object3D;
  /** Rest: local position and orientation, and the orientation and place in the cat's own space. */
  position: Vector3;
  local: Quaternion;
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
  /** The cat's build (`half` in the model's units), and its ankles' height over the ground. */
  frame: CatFrame;
  ankle: number;
  /** The rest orientation of the hips' parent: offsets of the hips are carried through it. */
  hipsParent: Quaternion;
}

/** A bone at rest, as `setTurn` turns it. The scene's matrices are up to date, and the scene stands at the origin. */
export function readJoint(node: Object3D): Joint {
  const world = node.getWorldQuaternion(new Quaternion());
  return { node, position: node.position.clone(), local: node.quaternion.clone(), world, at: node.getWorldPosition(new Vector3()), carry: node.quaternion.clone().multiply(world.clone().invert()) };
}

/** Reads the skeleton out of a copy of the file's scene (not yet in the island's scene). Null when a bone is missing. */
export function readRig(scene: Object3D): CatRig | null {
  scene.updateMatrixWorld(true);
  const joint: Record<string, Joint> = {};
  for (const name of [...CAT_BONES, ...CAT_EXTRA]) {
    const node = scene.getObjectByName(name);
    if (!node) {
      if ((CAT_EXTRA as readonly string[]).includes(name)) continue;
      return null;
    }
    joint[name] = readJoint(node);
  }
  const legs = {} as Record<Leg, LegRig>;
  for (const leg of LEGS) {
    const [upper, lower, foot] = LEG_BONES[leg].map((n) => joint[n]!) as [Joint, Joint, Joint];
    const [a, b] = [lower.at.clone().sub(upper.at), foot.at.clone().sub(lower.at)];
    legs[leg] = { upper, lower, foot, thigh: a.length(), shin: b.length(), down1: a.clone().normalize(), down2: b.clone().normalize() };
  }
  const [l, r] = [joint.footL!.at, joint.footR!.at];
  // To the nearest hundredth: a cat built on the tuned legs walks exactly the tuned walk.
  const pace = Math.round(((legs.l.thigh + legs.l.shin + legs.r.thigh + legs.r.shin) / 2 / TUNED_LEG) * 100) / 100;
  const parent = joint.hips!.node.parent;
  return {
    scene,
    joint,
    legs,
    frame: { half: (Math.abs(l.x) + Math.abs(r.x)) / 2, pace },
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
export function setTurn(j: Joint, x: number, y: number, z: number): void {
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
  /** Heights of the walk, in proportion to this cat's legs. */
  const k = rig.frame.pace;
  // Its work at a stop: one kind bends over something and hammers at it, another ducks and looks about.
  const [tinker, peek] = [s.work === 'tinker' ? pose.rest : 0, s.work === 'peek' ? pose.rest : 0];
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
  // At ease (a card's cat): it stands straighter, arms down, and its breath shows.
  const ease = pose.ease ?? 0;
  const inhale = ease * breath;
  // A room's cat looks to one side, holds, and looks to the other.
  const sweep = ease * alive * s.turn * Math.tanh(TURN_HOLD * Math.sin((seconds / TURN_SECONDS) * TAU)) / Math.tanh(TURN_HOLD);

  const hips = joint.hips!;
  const drop = k * (STAND_DROP + m * s.crouch + (tinker + peek) * WORK_DROP);
  v1.set(m * SWAY * over, -drop + k * m * BOB * s.bounce * bob + 0.003 * breath * (1 - ease) + BREATH_RISE * inhale, 0);
  hips.node.position.copy(hips.position).add(v1.applyQuaternion(q1.copy(rig.hipsParent).invert()));
  // At work the engineer leans from the hips, the chest and the neck, 0.35 radians in all: more, and a cat with a
  // big head under a hat's brim shows the camera above it nothing but the hat.
  const upright = s.back * ease;
  const lean = m * (s.lean + 0.4 * clamp(pose.body.slope, 0.3)) + 0.16 * tinker + 0.16 * peek - upright;
  const twist = -m * TWIST * land;
  setTurn(hips, lean, twist, -m * ROLL * over);
  // The shoulders turn against the hips and stay nearer level; the head stays level and looks ahead.
  const bend = 0.12 * tinker + 0.1 * peek - BREATH_TIP * inhale - EASE_CHEST * upright;
  setTurn(joint.chest!, bend, -1.7 * twist + TURN_CHEST * sweep, 0.5 * m * ROLL * over);
  const look = alive * m * s.scan * Math.sin(seconds * 1.1) + 0.65 * peek * glance;
  setTurn(joint.head!, -0.8 * m * s.lean + 0.07 * tinker - 0.3 * peek + m * NOD * bob + 0.015 * breath * (1 - ease) + BREATH_TIP * inhale + EASE_CHIN * upright, 0.7 * twist + look + (1 - TURN_CHEST) * sweep, 0.5 * m * ROLL * over + 0.12 * peek * glance);
  setTurn(joint.earL!, 0, 0, -0.35 * s.ears * alive * flick(seconds, peek > 0 ? 1.7 : 4.3, 0.4));
  setTurn(joint.earR!, 0, 0, 0.35 * s.ears * alive * flick(seconds, peek > 0 ? 2.3 : 5.9, 2.1));
  // The cape streams behind with the walk; a fluttering one also lifts in a wave that runs from the collar down.
  CAPE.forEach((name, i) => {
    const part = joint[name];
    if (!part) return;
    const beat = (seconds * FLUTTER_BEATS - i * FLUTTER_LAG) * TAU;
    const wave = alive * s.flutter * ((FLUTTER_LIFT + FLUTTER_GROW * i) * (1 + Math.sin(beat)) + 0.02 * (1 + Math.sin(2.7 * beat + i)));
    if (i === 0) setTurn(part, m * (s.cape + 0.08 * bob) + 0.02 * breath * (1 - s.flutter) + wave, 0, 0.08 * m * over);
    else setTurn(part, wave + 0.06 * m * s.flutter, 0, 0.5 * wave * Math.sin(0.5 * beat));
  });

  // The arms swing against the legs (the left arm is forward when the right foot is), bent a little on the way
  // forward; held up in front for a creep; at work they reach forward, and the engineer's right one hammers.
  const swing = m * s.swing * land;
  // A creep's raised hands are for the walk: at ease (a card) they come down.
  const hold = s.hold * (1 - ease);
  const reach = -(0.95 * hold + 1.3 * tinker + 0.45 * peek);
  const fold = -(0.7 * hold + 0.5 * tinker + 0.45 * peek);
  const inward = 0.3 * hold + 0.25 * tinker + 0.2 * peek;
  const elbow = 0.35 * m * s.swing;
  // At ease the arms come down to the sides, and the shoulders lift a little with each breath.
  const side = s.arms * ease - BREATH_ARMS * inhale;
  setTurn(joint.armL1!, swing + reach, -inward, -side);
  setTurn(joint.armL2!, fold - elbow * Math.max(0, -land), 0, 0);
  if (s.carry) {
    // The paw that carries is held where its artist put it, always: it does not swing, breathe or come to ease.
    setTurn(joint.armR1!, ...CARRY_UPPER);
    setTurn(joint.armR2!, ...CARRY_LOWER);
  } else {
    setTurn(joint.armR1!, -swing + reach + tinker * (-0.2 + 0.35 * hammer), inward, side);
    setTurn(joint.armR2!, fold - elbow * Math.max(0, land) + tinker * (-0.1 - 0.3 * hammer), 0, 0);
  }

  // What it holds on a fingertip spins about its own length, and now and then is tossed up along it and caught.
  const card = joint.card;
  if (card) {
    const toss = (seconds % TOSS_EVERY) / TOSS_SECONDS;
    const up = alive * s.spin > 0 && toss < 1 ? 4 * TOSS_HIGH * toss * (1 - toss) : 0;
    turn.setFromEuler(euler.set(0, alive * s.spin * seconds * TAU, 0, 'YXZ'));
    card.node.quaternion.copy(card.local).multiply(turn);
    card.node.position.copy(card.position).add(v1.set(0, up, 0).applyQuaternion(card.local));
  }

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
    aim.set(foot.x, foot.y + (rig.ankle + k * foot.lift * STEP_LIFT * s.lift) * size, foot.z).sub(hip);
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
