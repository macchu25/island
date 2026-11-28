import ReactThreeTestRenderer from '@react-three/test-renderer';
import { useThree } from '@react-three/fiber';
import { act, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IslandControls } from '../src/island/IslandControls';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Controls = { dispose: () => void; connect: (el: unknown) => void };

describe('island camera controls', () => {
  it('a re-render of the scene (a level change, a refetch) never disconnects the controls, so a drag in progress keeps its pointerup', async () => {
    let controls: Controls | null = null;
    let rerender: () => void = () => {};
    function Grab() {
      controls = useThree((s) => s.controls) as unknown as Controls | null;
      return null;
    }
    function Scene() {
      const [n, setN] = useState(0);
      rerender = () => setN((x) => x + 1);
      return (
        <>
          <IslandControls key="c" avoid={undefined} />
          <Grab />
          <group name={`render-${n}`} />
        </>
      );
    }
    await ReactThreeTestRenderer.create(<Scene />);
    expect(controls).not.toBeNull();
    // drei's MapControls disposes (removes every listener, also the document pointerup of a drag in progress) and
    // connects again whenever its onStart / onChange props change identity.
    const dispose = vi.spyOn(controls!, 'dispose');
    const connect = vi.spyOn(controls!, 'connect');
    for (let i = 0; i < 3; i++) await act(async () => rerender());
    expect(dispose).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
});
