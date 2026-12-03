import type { MotionStyle } from './motion';

/** Size of a loaded monster .glb in its own units (about 1 tall, standing on y = 0). */
export interface Measured {
  top: number;
  /** Lowest point; above HOVER_EPSILON for a floater. */
  bottom: number;
  /** Larger of the X and Z extents. */
  width: number;
  hovering: boolean;
}

// A .glb whose lowest point floats above this was built with `hover` > 0: a gas or a glowing orb.
export const HOVER_EPSILON = 0.05;
// The air gap is baked into a floater's file, so it gets no extra lift, only the bob. A standing model does not bob.
export const GLTF_FLOAT: MotionStyle = { lift: 0, bob: 0.06 };
export const GLTF_STANDING: MotionStyle = { lift: 0, bob: 0 };

/**
 * Sizes of the models loaded so far, by asset key. The model component writes one when its file arrives; the island's
 * effect batch (MonsterFx) reads them each frame, so it needs no access to the model's scene graph.
 */
const sizes = new Map<string, Measured>();
export const setModelSize = (assetKey: string, size: Measured): void => void sizes.set(assetKey, size);
export const modelSize = (assetKey: string): Measured | undefined => sizes.get(assetKey);
