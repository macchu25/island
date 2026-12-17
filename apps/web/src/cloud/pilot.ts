/*
 * The pilot cat's rounds, over Đồi Mây and round the hill on the home island (hill.ts), and how the wind moves it. It lies flat under a hang glider, its body level
 * with the ground. The glider and the paws on its bar are one stiff piece; the body hangs from the shoulders, and the
 * head, the ears, the legs, the tail and the scarf have bones of their own. It never walks, so the walking cats' pose
 * (mining/catRig.ts applyPose) is not for it; a bone is turned the same way, in the cat's own axes (x to its left, y
 * up, z forward).
 */
import { CatmullRomCurve3, Vector3, type Object3D } from 'three';
import { readJoint, setTurn, type Joint } from '../mining/catRig';
import { TAU } from './geometry';

export const PILOT_URL = '/assets/cats/cat-pilot.glb';
export const PILOT_BONES: readonly string[] = [
  'glider', 'body', 'head', 'earL', 'earR', 'legL', 'legR',
  'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'scarf1', 'scarf2', 'scarf3', 'scarf4',
];
/** Its size in the sky: the file's wings are 1.19 wide, so 3 units, about a third of the middle island. */
export const PILOT_SCALE = 2.5;

/**
 * The round, clockwise from above: behind the observatory, out past the right island, in between it and the near
 * balloon (here it comes toward the player), low across the falls, round the mill and back over the far side.
 */
const SKY_ROUTE: readonly RoundPoint[] = [
  [0, 5.9, -7.6], [6.5, 6.5, -8.3], [12.6, 6, -7.2], [15, 4.9, -2.6], [12.4, 4.2, 2], [7.2, 3.9, 3.9], [3.2, 3.2, 7.4],
  [-2.2, 2.7, 9], [-8, 3.1, 6.8], [-11.8, 4, 3.4], [-14.2, 5.1, -1.8], [-12, 6.3, -7], [-6, 6.2, -7.2],
];
const LEAN = 1.6;
/** 16 degrees: the owner wants it flying level with the ground, so a turn only tips the wing. */
const LEAN_MAX = 0.28;
/** The air's lift and roll on it, by layer: calm, a storm, a still night. */
export const GUST = [1, 1.9, 0.8];

export interface Flight {
  x: number; y: number; z: number;
  /** Heading, about the vertical: 0 faces the player. */
  yaw: number;
  /** Nose down is positive. */
  pitch: number;
  /** Left wing up is positive. */
  bank: number;
  /** Radians of turn a unit of way: positive to its left. */
  turn: number;
}

export type RoundPoint = readonly [x: number, y: number, z: number];

/** A closed flight through the air. */
export interface Round {
  /** How many times the file's size the cat is on it. */
  scale: number;
  /** Seconds once round. */
  lap: number;
  /** Where it hangs, in seconds into the round, for a player who asked for less motion: coming toward them. */
  parked: number;
  /** Where the cat is `seconds` into its flight; `gust`: the air's lift and roll on it, 1 in a calm sky. */
  flightAt: (seconds: number, gust?: number) => Flight;
  /** The flight's turn `seconds` into it (Flight.turn). */
  turnAt: (seconds: number) => number;
}

const wrap = (u: number) => u - Math.floor(u);
const [here, before, after, way] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** The round through `points`. speed: units a second. parked: a share of the round. */
export function makeRound(points: readonly RoundPoint[], { speed, scale, parked }: { speed: number; scale: number; parked: number }): Round {
  const route = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), true, 'centripetal');
  route.arcLengthDivisions = 400;
  const length = route.getLength();
  const lap = length / speed;
  /** Half the stretch over which a turn is measured, as a share of the round: long, so the bank comes on slowly. */
  const reach = (0.64 * scale) / length;
  /** The heading's change over the stretch about a point of the round. Leaves the two directions in `before` and `after`. */
  const bendAt = (u: number): number => {
    route.getTangentAt(wrap(u - reach), before);
    route.getTangentAt(wrap(u + reach), after);
    const a = Math.atan2(before.x, before.z), b = Math.atan2(after.x, after.z);
    return Math.atan2(Math.sin(b - a), Math.cos(b - a)) / (2 * reach * length);
  };
  return {
    scale,
    lap,
    parked: parked * lap,
    turnAt: (seconds) => bendAt(wrap(seconds / lap)),
    flightAt: (seconds, gust = 1) => {
      const u = wrap(seconds / lap);
      route.getPointAt(u, here);
      const turn = bendAt(u);
      way.addVectors(before, after).normalize();
      return {
        x: here.x,
        y: here.y + gust * scale * (0.04 * Math.sin(seconds * 0.9) + 0.014 * Math.sin(seconds * 2.3 + 1)),
        z: here.z,
        yaw: Math.atan2(way.x, way.z),
        pitch: -0.7 * Math.asin(way.y) - gust * 0.05 * Math.cos(seconds * 0.9),
        // The wing's small roll in the air is never enough to hide a turn's bank.
        bank: -LEAN_MAX * Math.tanh((LEAN * turn) / LEAN_MAX) + 0.03 * gust * Math.sin(seconds * 1.1 + 0.6),
        turn,
      };
    },
  };
}

/** Over Đồi Mây: 2.1 units a second, a little quicker than the balloons ride; parked past the right island. */
export const SKY_ROUND = makeRound(SKY_ROUTE, { speed: 2.1, scale: PILOT_SCALE, parked: 0.43 });
export const LAP_SECONDS = SKY_ROUND.lap;
export const PARKED = SKY_ROUND.parked;
export const turnAt = SKY_ROUND.turnAt;
/** Where the cat is over Đồi Mây `seconds` into its flight, at a layer of the sky. */
export const flightAt = (seconds: number, layer: number): Flight => SKY_ROUND.flightAt(seconds, GUST[layer] ?? 1);

export interface PilotRig { scene: Object3D; joint: Record<string, Joint> }

/** Reads the skeleton out of a copy of the file's scene (not yet in the sky). Null when a bone is missing. */
export function readPilot(scene: Object3D): PilotRig | null {
  scene.updateMatrixWorld(true);
  const joint: Record<string, Joint> = {};
  for (const name of PILOT_BONES) {
    const node = scene.getObjectByName(name);
    if (!node) return null;
    joint[name] = readJoint(node);
  }
  return { scene, joint };
}

/** The air about the cat. */
export interface Air {
  /** How hard it blows: 1 in a calm sky. */
  wind: number;
  /** 0 holds all that moves by itself still. */
  alive: number;
  /** The flight's turn at a moment: what hangs far back follows it later. */
  turnAt: (seconds: number) => number;
}
/** How hard the flight's wind blows, by layer: calm, a storm, a still night. */
export const WIND = [1, 1.4, 0.85];

/** The wind never blows evenly: it swells and drops between about 0.5 and 1.5, and the swells do not repeat within a lap. */
const gustAt = (s: number) => 1 + 0.28 * Math.sin(s * 0.83) + 0.22 * Math.sin(s * 1.71 + 2);
/** A clock that runs a little fast, then a little slow, so a beat is never a machine's. */
const uneven = (s: number) => s + 0.22 * Math.sin(s * 0.53) + 0.07 * Math.sin(s * 1.9 + 1);

const [TAIL, SCARF] = [6, 4];

/**
 * All that is not the glider, in the wind of the flight. A gust passes over the cat from front to back: the scarf and
 * the ears feel it first, then the body, which hangs from the shoulders, then the legs, last the tail. Waves run down
 * the tail and the scarf and grow toward the tip; a turn reaches the tail's tip about half a second late. The head
 * holds against the body's swing, as a cat's does, and the frame's bars pass close to the ears, so its turns are small.
 */
export function applyFlight(rig: PilotRig, seconds: number, { wind, alive, turnAt }: Air): void {
  const { joint } = rig;
  const t = uneven(seconds);
  const bend = (late: number) => Math.tanh(turnAt(seconds - late) * 6);
  /** The gust `late` seconds after it met the nose; 1 when held still. */
  const blow = (late: number) => 1 + alive * (wind * gustAt(seconds - late) - 1);

  const push = blow(0.15) - 1;
  const sag = alive * (0.05 * wind * Math.sin(t * 1.6) - 0.05 * push);
  const swing = alive * 0.05 * wind * Math.sin(t * 1.15 + 0.5) - 0.12 * bend(0.25);
  const roll = alive * 0.05 * wind * Math.sin(t * 1.9 + 2);
  setTurn(joint.body!, sag, swing, roll);

  const into = 0.1 * bend(0);
  setTurn(joint.head!, alive * 0.03 * Math.sin(t * 1.3) - 0.8 * sag, into + alive * 0.04 * Math.sin(t * 0.7) - 0.8 * swing, alive * 0.03 * Math.sin(t * 0.9 + 1) - 0.8 * roll - 0.3 * into);
  for (const [side, at] of [['L', 0], ['R', 1.7]] as const) {
    const air = alive * blow(0.05);
    setTurn(joint[`ear${side}`]!, -0.14 * air - 0.05 * air * Math.sin(t * 13 + at), 0, 0.03 * air * Math.sin(t * 9 + at));
    const kick = t * 2.6 + at * 1.5;
    setTurn(joint[`leg${side}`]!, alive * (0.15 * Math.sin(kick) + 0.04 * blow(0.3) * Math.sin(t * 7.3 + at) - 0.1 * (blow(0.3) - 1)), alive * 0.06 * Math.sin(kick * 0.7 + 1), 0);
  }

  for (let i = 0; i < TAIL; i += 1) {
    const grow = 0.35 + (0.65 * i) / (TAIL - 1);
    const late = 0.3 + 0.07 * i;
    const force = alive * blow(late) * grow;
    const side = force * (0.24 * Math.sin(t * 4.3 - i * 0.62) + 0.06 * Math.sin(t * 9.7 - i * 1.15 + 1));
    const up = force * (0.12 * Math.sin(t * 3.1 - i * 0.55 + 1.1) + 0.03 * Math.sin(t * 8.1 - i + 2));
    // The wind lays it back: most toward the tip, which curls up at rest.
    setTurn(joint[`tail${i + 1}`]!, up - 0.07 * grow * blow(late), side - 0.08 * bend(late), 0);
  }
  for (let i = 0; i < SCARF; i += 1) {
    const air = alive * blow(0.04 * i);
    const beat = t * 1.6 * TAU - i * 1.25;
    const flap = air * (0.06 + 0.07 * i) * (Math.sin(beat) + 0.35 * Math.sin(beat * 1.73 + 1));
    // At rest it points out to the cat's right and back; a turn to its right about the vertical brings it further behind.
    setTurn(joint[`scarf${i + 1}`]!, 0, (i === 0 ? -0.26 : -0.08) * blow(0.04 * i) + flap, air * (0.05 + 0.05 * i) * Math.sin(beat * 0.6 + 1));
  }
}
