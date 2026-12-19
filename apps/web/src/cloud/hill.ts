import { makeRound } from './pilot';

/** One cloud round Cloud Hill, in island space. */
export interface HillCloud {
  x: number;
  /** Height of the cloud's middle. */
  y: number;
  z: number;
  /** Width of its picture; the picture is twice as wide as high. */
  w: number;
  /** Cell of the atlas (clouds.webp, 2 columns and 4 rows): 0, 1 banks; 2 to 5 heaps; 6, 7 wisps. */
  cell: number;
  /** Left and right swapped, so a cell can be used twice. */
  flip?: boolean;
  opacity?: number;
}

const c = (x: number, y: number, z: number, w: number, cell: number, flip = false, opacity = 0.96): HillCloud => ({ x, y, z, w, cell, flip, opacity });

/**
 * The clouds of the hill, placed by hand for the player's view (from the south, looking down). None stands over the
 * stair that leads up, or between the player and the first of the floating steps.
 */
export const HILL_CLOUDS: readonly HillCloud[] = [
  // a sea of cloud behind the hill, pouring over the back of the range
  c(-10, 15, -66, 17, 0), c(8, 15, -67, 18, 1, true), c(22, 16, -64, 15, 4), c(-1, 17.5, -64, 15, 4),
  c(-15, 20, -61, 14, 1), c(-6, 22.4, -61.5, 13, 0, true), c(4.5, 23, -62, 15, 1), c(13.5, 21.8, -61, 14, 4, true), c(22, 22.5, -58.5, 12, 0),
  c(-11, 24.6, -60, 9, 2, true), c(10, 25, -60.5, 9.5, 3),
  // on its flanks, against the two mountains and over the pines
  c(-16, 24.5, -50.5, 10, 4), c(-14.5, 20.6, -46.5, 9.5, 2), c(-13, 18.6, -41.5, 8, 1), c(-19.5, 21.4, -43, 8, 3, true),
  c(19, 24.6, -50, 10, 2, true), c(17.5, 20, -46, 9.5, 3), c(15, 17.6, -40.5, 9, 0, true), c(22, 21.8, -44, 8, 5), c(19.5, 16.6, -38, 7.5, 1),
  // low over the meadow and before the hill's face
  c(-5.6, 17.6, -43.4, 7, 7), c(-2.8, 19.8, -47.6, 6.5, 6, true), c(0.4, 22.6, -49.6, 6, 3, true), c(-4.6, 20.8, -46.2, 4.6, 5),
  // in front, toward the player: two banks that roll down over the terrace's edge and leave the stair free between them
  c(-18.5, 19.2, -38.5, 10, 4, true), c(-12, 18, -38.2, 10.5, 0), c(-6.8, 16.9, -37.4, 7.5, 2, true), c(-15.5, 16.2, -34.6, 10, 1, true), c(-8.6, 15, -34.2, 8.5, 4),
  c(8, 17, -38, 8, 5, true), c(13.5, 17.8, -37.2, 10.5, 0, true), c(20.5, 19.2, -38.6, 10, 3), c(9.4, 15.2, -34.4, 8.5, 1), c(16.8, 16.6, -34.2, 9.5, 4, true),
  c(-4.9, 14.4, -32.4, 5.2, 6), c(6.2, 14.5, -32.6, 5.2, 7, true),
  // the floating islands ride on them
  c(4.6, 21.6, -47.8, 7.5, 4), c(9, 22.2, -49.6, 7, 2), c(6.8, 20.4, -46.8, 5.5, 6, true), c(2.6, 24.6, -50.4, 5, 5, true),
  c(-11.4, 21.6, -47, 7, 3), c(-5.8, 22, -48.6, 5.5, 0, true), c(-11.9, 23.6, -49.4, 4.6, 5),
  // the spray the fall goes down into
  c(-8.8, 18.9, -42.9, 5.6, 2), c(-9.6, 18.2, -42.4, 4.2, 5, true),
  c(-2.6, 25.4, -53.4, 6.6, 4, true), c(0.4, 26.6, -55, 4.6, 5), c(16.6, 25.4, -51, 6.2, 5), c(14.4, 26, -52, 4.8, 6),
  c(-15.4, 25.1, -53, 5.4, 2, true), c(15.8, 19.5, -43.2, 5, 7), c(-14, 18.9, -42.6, 4.6, 6),
  // high up
  c(-10, 33, -60, 9, 2, true, 0.88), c(9, 33.6, -60, 9, 3, true, 0.88), c(22, 30.4, -56, 7, 6, false, 0.88), c(-22, 31.5, -56, 7, 7, true, 0.88),
];

/** Below this opacity a cloud is a wisp: quality level 0 leaves the wisps out. */
export const WISP_BELOW = 0.9;

/** The clouds a quality level draws, far ones first (the player looks from the south): they blend in that order. */
export function cloudsFor(level: number): HillCloud[] {
  return HILL_CLOUDS.filter((k) => level > 0 || (k.opacity ?? 1) >= WISP_BELOW).sort((a, b) => a.z - b.z);
}

/** How a floating island rides: height in world units, seconds a ride, start. The stones of the way up hang still. */
export const RIDES: Readonly<Record<string, { lift: number; seconds: number; start: number }>> = {
  ride_a: { lift: 0.16, seconds: 9, start: 0 },
  ride_b: { lift: 0.26, seconds: 7.2, start: 2.1 },
  ride_c: { lift: 0.32, seconds: 6.1, start: 4.4 },
};
/** The mill's island carries the sails. Radians a second. */
export const SAILS_RIDE = 'ride_a';
export const SAILS_SPEED = 0.55;

export const rideHeight = (r: { lift: number; seconds: number; start: number }, t: number): number => r.lift * Math.sin((2 * Math.PI * t) / r.seconds + r.start);

/**
 * How much bigger than its file the flying cat is here. Its head is 0.312 wide in the file and a walking cat's 0.547
 * for a height of 1, so at this size it would stand 1.15 high: the doors and the balloon's basket of the floating
 * islands are built for that (CAT in islets.py).
 */
export const HILL_CAT_SCALE = 2;

/**
 * The flying cat's round of the floating islands: across the front over the terrace, up past the blossom tree, behind
 * its own house and the mill, out between the mill and the observatory, and back past the balloon.
 */
export const HILL_ROUND = makeRound(
  [
    [-13.6, 28.9, -48.4], [-17, 27.4, -44], [-13.8, 25.6, -38.6], [-6.4, 24.5, -35.8], [1.6, 23.8, -33.8], [9.5, 24.7, -36.2],
    [17, 26.4, -38.8], [22, 29.6, -44.5], [21.8, 32.6, -51.5], [15.5, 32.6, -57.4], [7.6, 31.7, -58.4], [2.8, 30.9, -53.8],
    [0.6, 30.2, -48], [-4.6, 29.8, -47.2], [-9.4, 30, -50],
  ],
  { speed: 2.4, scale: HILL_CAT_SCALE, parked: 0.825 },
);
