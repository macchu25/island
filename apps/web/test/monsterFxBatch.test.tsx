import ReactThreeTestRenderer from '@react-three/test-renderer';
import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { fxSlots, fxSpecFor } from '../src/monsters/fx';
import { MonsterFx, type FxItem } from '../src/monsters/MonsterFx';
import { setModelSize } from '../src/monsters/modelSize';

const item = (key: string, formula: string, phase: 'gas' | 'liquid' | 'solid', x: number): FxItem => ({
  key, assetKey: `fx-test-${key}`, spec: fxSpecFor({ formula, phaseAt25C: phase }, { color: '#9AD8FF' }), x, y: 0, z: 0, scale: 1.3, phase: 0,
});

function read(mesh: InstancedMesh, i: number) {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return { pos: new Vector3().setFromMatrixPosition(m), size: new Vector3().setFromMatrixScale(m).x };
}

describe('MonsterFx', () => {
  it('is one instanced mesh for all monsters, with a slot per aura, atom and phase particle', async () => {
    const items = [item('h2', 'H2', 'gas', 0), item('h2o', 'H2O', 'liquid', 3), item('fe', 'Fe', 'solid', 6)];
    const r = await ReactThreeTestRenderer.create(<MonsterFx items={items} />);
    const meshes = r.scene.findAll((n) => n.instance.name === 'monster-fx');
    expect(meshes).toHaveLength(1);
    const mesh = meshes[0]!.instance as InstancedMesh;
    expect(mesh.count).toBe(items.reduce((n, it) => n + fxSlots(it.spec), 0));
    expect(mesh.castShadow).toBe(false);
  });

  it('draws nothing for a monster whose model has not loaded; once it has, the aura sits on the body and the atoms orbit outside it', async () => {
    const items = [item('late', 'H2O', 'liquid', 0), item('ready', 'CO2', 'gas', 4)];
    setModelSize('fx-test-ready', { top: 1.16, bottom: 0.16, width: 0.8, hovering: true });
    const r = await ReactThreeTestRenderer.create(<MonsterFx items={items} />);
    await r.advanceFrames(2, 0.1);
    const mesh = r.scene.findAll((n) => n.instance.name === 'monster-fx')[0]!.instance as InstancedMesh;
    const lateSlots = fxSlots(items[0]!.spec);
    for (let i = 0; i < lateSlots; i++) expect(read(mesh, i).size, `slot ${i} of the unloaded monster`).toBe(0);

    const aura = read(mesh, lateSlots);
    expect(aura.pos.x).toBeCloseTo(4);
    expect(aura.pos.z).toBeCloseTo(0);
    expect(aura.pos.y).toBeGreaterThan(0.16 * 1.3); // inside the body's height, which starts at the air gap
    expect(aura.pos.y).toBeLessThan(1.16 * 1.3 + 0.2);
    expect(aura.size).toBeGreaterThan(0.8 * 1.3);

    const half = (0.8 * 1.3) / 2;
    for (let a = 1; a <= 3; a++) {
      const atom = read(mesh, lateSlots + a);
      expect(Math.hypot(atom.pos.x - 4, atom.pos.y - aura.pos.y, atom.pos.z), `atom ${a} distance from the body centre`).toBeGreaterThan(half);
      expect(atom.size).toBeGreaterThan(0);
    }
  });
});
