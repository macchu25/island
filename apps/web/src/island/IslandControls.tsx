import { MapControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { CAMERA_LIMITS, cameraFloor, clampTargetInto, HOME_FRAME, panFraction, resizePlan, type CameraFrame, type NdcRect } from './camera';

/** A camera focus comes no farther from its point than this. */
export const FOCUS_DISTANCE = 24;
/** A ground point to look at; a new `key` moves the camera again (also to the same point). */
export interface CameraFocus {
  x: number;
  z: number;
  key: number;
  /** Pan only: the camera keeps its distance instead of coming within FOCUS_DISTANCE. */
  keepDistance?: boolean;
}

/**
 * Drag pans over the ground, wheel / pinch zooms towards the cursor, tilt is limited, the target stays on the island
 * and rests on the frame's ground, and the camera stays CAMERA_CLEARANCE above the land below it.
 * `frame` is the island the camera serves (default: home). `focus` moves the target to a ground point, keeping the
 * view angle and coming no farther than FOCUS_DISTANCE (unless it keeps its distance); it counts as the player's own move (a resize keeps it).
 */
export function IslandControls({ onStartDistance, avoid, frame = HOME_FRAME, focus = null }: {
  onStartDistance?: (d: number) => void;
  avoid?: () => NdcRect[];
  frame?: CameraFrame;
  focus?: CameraFocus | null;
}) {
  const ref = useRef<ComponentRef<typeof MapControls>>(null);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  // Set on the first drag, wheel or pinch: from then on a resize keeps the player's view.
  const userMoved = useRef(false);
  const scratch = useMemo(() => ({ x: 0, z: 0 }), []);

  /** The camera stays CAMERA_CLEARANCE above the land straight below it (turned low, or zoomed in beside a hill). */
  const lift = useCallback(() => {
    const floor = cameraFloor(frame, camera.position.x, camera.position.z);
    if (camera.position.y < floor) camera.position.y = floor;
  }, [camera, frame]);

  // Every size change (window resize, phone rotation) recomputes the zoom-out limit for the new aspect.
  useEffect(() => {
    const c = ref.current;
    if (!c || size.width === 0 || size.height === 0) return;
    const plan = resizePlan(size.width / size.height, camera.fov, avoid?.() ?? [], userMoved.current, frame);
    c.maxDistance = plan.maxDistance;
    if (plan.view) {
      camera.position.set(...plan.view.position);
      c.target.set(...plan.view.target);
      lift();
      onStartDistance?.(camera.position.distanceTo(c.target));
    }
    c.update();
  }, [camera, size, onStartDistance, avoid, frame, lift]);

  const focusKey = focus?.key;
  useEffect(() => {
    const c = ref.current;
    if (!c || !focus) return;
    // A drag leaves the camera gliding (damping). One update without damping applies what is left of the glide
    // and clears it, so it cannot carry the camera off the focus point afterwards.
    c.enableDamping = false;
    c.update();
    c.enableDamping = true;
    const offset = camera.position.clone().sub(c.target);
    if (!focus.keepDistance) offset.setLength(Math.min(offset.length(), FOCUS_DISTANCE));
    c.target.set(focus.x, frame.groundY?.(focus.x, focus.z) ?? 0, focus.z);
    camera.position.copy(c.target).add(offset);
    lift();
    userMoved.current = true;
    c.update();
    // Only a new key moves the camera: the same focus object re-rendered must not pull the view back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, camera]);

  // Stable callbacks: drei's MapControls disposes the controls and connects them again whenever its onStart / onChange
  // props change identity. A dispose during a drag removes the drag's document pointerup listener, so the controls
  // keep a stuck pointer and ignore every later drag and wheel. Any re-render of the scene (a quality level change, a
  // query refetch on window focus) would do that if these were new functions on every render.
  const onStart = useCallback(() => {
    userMoved.current = true;
  }, []);
  const clamp = useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const t = c.target;
    // Only an island that starts on a part of itself (the home island) is drawn to its centre near the zoom-out limit.
    const pan = frame.start ? panFraction(camera.position.distanceTo(t), c.maxDistance) : CAMERA_LIMITS.targetFraction;
    const k = clampTargetInto(t.x, t.z, scratch, frame.island, pan);
    const dx = k.x - t.x;
    const dz = k.z - t.z;
    // The target rests on the ground (0 on a flat island): at the closest zoom the camera then stays above the
    // land it looks at, also where the land is high.
    const y = frame.groundY?.(k.x, k.z) ?? 0;
    if (dx !== 0 || dz !== 0 || t.y !== y) {
      // Move the camera by the same offset so the view angle and distance do not change.
      camera.position.x += dx;
      camera.position.z += dz;
      camera.position.y += y - t.y;
      t.set(k.x, y, k.z);
    }
    lift();
  }, [camera, scratch, frame, lift]);

  return (
    <MapControls
      ref={ref}
      makeDefault
      minDistance={CAMERA_LIMITS.minDistance}
      maxDistance={CAMERA_LIMITS.maxDistance}
      minPolarAngle={CAMERA_LIMITS.minPolar}
      maxPolarAngle={CAMERA_LIMITS.maxPolar}
      zoomToCursor
      enableDamping
      dampingFactor={0.12}
      onStart={onStart}
      onChange={clamp}
    />
  );
}
