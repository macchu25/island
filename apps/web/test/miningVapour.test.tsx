import ReactThreeTestRenderer from '@react-three/test-renderer';
import type { InstancedMesh, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { MineVapour } from '../src/mining/manifest';
import { Vapour } from '../src/mining/Vapour';

const POINTS: MineVapour[] = [
  { kind: 'cold', x: 0, y: 0.5, z: 0, r: 0.5, h: 1.6 },
  { kind: 'hot', x: 1, y: 3, z: -1, r: 0.9, h: 2.6 },
];

async function vapour(still: boolean) {
  const r = await ReactThreeTestRenderer.create(<Vapour points={POINTS} still={still} />);
  const mesh = r.scene.findAll((x) => (x.instance as InstancedMesh).isInstancedMesh)[0]!.instance as InstancedMesh;
  return { r, mesh, time: () => (mesh.material as ShaderMaterial).uniforms.uTime!.value as number };
}

describe('vapour', () => {
  it('two points are one instanced mesh of 12 puffs, blended over the scene without writing depth or casting a shadow', async () => {
    const { r, mesh } = await vapour(false);
    expect(r.scene.findAll((x) => (x.instance as InstancedMesh).isInstancedMesh)).toHaveLength(1);
    expect(mesh.count).toBe(12);
    const mat = mesh.material as ShaderMaterial;
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mesh.castShadow).toBe(false);
  });

  it('moves by one time uniform: it advances with the frames', async () => {
    const { r, time } = await vapour(false);
    const t0 = time();
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(3, 0.5); });
    expect(time()).toBeCloseTo(t0 + 1.5, 6);
  });

  it('still: the time uniform is set once and never again', async () => {
    const { r, time } = await vapour(true);
    const t0 = time();
    await ReactThreeTestRenderer.act(async () => { await r.advanceFrames(5, 0.5); });
    expect(time()).toBe(t0);
  });
});
