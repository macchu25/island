import { act, render, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { RoomShell, useRoomOpen } from '../../src/ui';
import { enterRoom } from '../../src/ui/roomPresence';

it('a room counts itself in while mounted; the island hook sees it, and sees it leave', () => {
  const { result } = renderHook(() => useRoomOpen());
  expect(result.current).toBe(false);
  const room = render(<RoomShell name="Chợ" accent="market" onClose={() => {}} />);
  expect(result.current).toBe(true);
  room.unmount();
  expect(result.current).toBe(false);
});

it('stays open until the last room closes; leaving twice counts once', () => {
  const { result } = renderHook(() => useRoomOpen());
  let a!: () => void;
  let b!: () => void;
  act(() => { a = enterRoom(); b = enterRoom(); });
  act(() => { a(); a(); });
  expect(result.current).toBe(true);
  act(() => b());
  expect(result.current).toBe(false);
});
