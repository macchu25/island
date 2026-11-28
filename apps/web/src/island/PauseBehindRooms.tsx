import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { useRoomOpen } from '../ui';

/**
 * While a full-screen room covers the island, the island draws no frames (r3f frameloop "never"); it draws again when
 * the last room closes. The room is opaque, so no pixel the player sees changes, and the GPU (or the software renderer)
 * is free for the room.
 * On resume the animation clock continues from where it stopped (r3f restarts it at 0 when the frameloop changes), so
 * monsters and buildings pick up their motion where it was. Camera, controls and the shadow map are untouched while
 * paused; a shadow refresh asked for meanwhile (gl.shadowMap.needsUpdate) is drawn by the first frame after.
 */
export function PauseBehindRooms() {
  const covered = useRoomOpen();
  const setFrameloop = useThree((s) => s.setFrameloop);
  const clock = useThree((s) => s.clock);
  useEffect(() => {
    if (!covered) return;
    const elapsed = clock.elapsedTime;
    setFrameloop('never');
    return () => {
      setFrameloop('always');
      clock.elapsedTime = elapsed;
    };
  }, [covered, setFrameloop, clock]);
  return null;
}
