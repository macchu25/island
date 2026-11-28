import { useSyncExternalStore } from 'react';

/*
 * How many full-screen rooms are open right now. RoomShell counts itself in while mounted, so anything behind the rooms
 * (the 3D island) can stop drawing while a room covers it, without knowing which panels are rooms.
 */
let open = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Count a room in; the returned function counts it out (use it as an effect cleanup). */
export function enterRoom(): () => void {
  open += 1;
  emit();
  let left = false;
  return () => {
    if (left) return;
    left = true;
    open -= 1;
    emit();
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** True while at least one full-screen room is open. */
export function useRoomOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open > 0, () => false);
}
