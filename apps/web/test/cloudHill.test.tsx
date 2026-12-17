import ReactThreeTestRenderer from '@react-three/test-renderer';
import { Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { CloudEntrance } from '../src/cloud/CloudEntrance';
import { createWindStore } from '../src/cloud/CloudMap';
import { FLIGHT_TARGET } from '../src/cloud/flight';
import { aligned, atLevel, collect, initialWind, rotate } from '../src/cloud/wind';
import { landscape } from '../src/cloud/land';
import { LAYOUT } from '../src/island/layout';
import { useUi } from '../src/state/ui';

afterEach(() => {
  useUi.getState().closeAll();
  localStorage.removeItem('chemimon.cloud.v1.p1');
});

describe('Cloud Hill passage', () => {
  it('distinguishes a pan from a tap on the cloud gate', async () => {
    const view = await ReactThreeTestRenderer.create(<CloudEntrance />);
    const gate = view.scene.findAll(n => typeof n.props.onClick === 'function')[0]!;
    await view.fireEvent(gate, 'click', { delta: 18 });
    expect(useUi.getState().flight).toBeNull();
    await view.fireEvent(gate, 'click', { delta: 0 });
    expect(useUi.getState()).toMatchObject({ flight: 'cloud', scene: 'home' });
    await view.unmount();
  });

  it('stands on the plot\'s own ground, sign, gate and hit disc, and the camera dives to it', async () => {
    const plot = LAYOUT.habitats.gas;
    expect(plot.y).toBeGreaterThan(1);
    const view = await ReactThreeTestRenderer.create(<CloudEntrance />);
    const heightOf = (name: string) => view.scene.findAll((n) => n.props.name === name)[0]!.instance.getWorldPosition(new Vector3()).y;
    for (const name of ['sign-gas', 'cloud-meadow', 'cloud-arch', 'cloud-platform']) {
      expect(heightOf(name) - plot.y, name).toBeGreaterThanOrEqual(0);
      expect(heightOf(name) - plot.y, name).toBeLessThan(1.5);
    }
    expect(FLIGHT_TARGET.y - plot.y).toBeCloseTo(0.85, 5);
    await view.unmount();
  });

  it('does not switch before the whiteout, accept a second trip or sail out of the clouds', () => {
    const ui = useUi.getState();
    ui.fly('cloud');
    ui.fly('home');
    ui.sail('mining');
    expect(useUi.getState()).toMatchObject({ scene: 'home', sailing: null, flight: 'cloud' });
    ui.crossClouds();
    ui.finishFlight();
    ui.sail('mining');
    expect(useUi.getState()).toMatchObject({ scene: 'cloud', sailing: null, flight: null });
    ui.fly('home');
    ui.crossClouds();
    ui.finishFlight();
    expect(useUi.getState()).toMatchObject({ scene: 'home', flight: null });
  });

  it('ignores a flight during a sea trip, in a room or after logout', () => {
    const ui = useUi.getState();
    ui.open('labs');
    ui.fly('cloud');
    expect(useUi.getState().flight).toBeNull();
    ui.sail('mining');
    ui.fly('cloud');
    expect(useUi.getState().flight).toBeNull();
    ui.closeAll();
    ui.fly('cloud');
    ui.closeAll();
    ui.crossClouds();
    expect(useUi.getState()).toMatchObject({ scene: 'home', flight: null });
  });
});

describe('wind vanes', () => {
  it.each([[0, [0, 1, 2, 2]], [1, [0, 1, 2]], [2, [0, 1, 2]]] as const)('can solve layer %i with its linked vanes', (i, presses) => {
    let w = atLevel(i, i);
    expect(collect(w)).toBe(w);
    for (const j of presses) w = rotate(w, j);
    expect(aligned(w)).toBe(true);
    expect(rotate(w, 1)).toBe(w);
    const next = collect(w);
    expect(next.collected).toBe(i + 1);
    expect(collect(next)).toBe(next);
  });

  it('keeps the journal per player and never skips a locked stage', () => {
    const game = createWindStore('p1').getState();
    game.travel(2);
    for (const i of [0, 1, 2, 2]) game.turn(i);
    game.catchRare();
    game.catchRare();
    const restored = createWindStore('p1');
    expect(restored.getState().wind.collected).toBe(1);
    restored.getState().travel(2);
    expect(restored.getState().wind.level).not.toBe(2);
    expect(createWindStore('p2').getState().wind.collected).toBe(0);
    for (const bad of ['-1', '1.2', '4', 'NaN']) expect(initialWind(bad)).toEqual(atLevel(0, 0));
  });

  it('batches finite scenery at every altitude', () => {
    for (const i of [0, 1, 2]) {
      const mesh = landscape(i);
      const pos = mesh.getAttribute('position');
      expect(pos.count / 3).toBeLessThan(100_000);
      expect(pos.count).toBe(mesh.getAttribute('color').count);
      expect(pos.array.every(Number.isFinite)).toBe(true);
      mesh.dispose();
    }
  });
});
