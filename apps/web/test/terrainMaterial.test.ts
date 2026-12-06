import { MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { MaterialLibrary } from '../src/island/c/materials';
import { TERRAIN_TILE, terrainMaterial, type TerrainUniforms } from '../src/mining/terrainMaterial';

const load = async (url: string) => {
  const t = new Texture();
  t.name = url;
  return t;
};
const uniformsOf = (m: MeshStandardMaterial) => m.userData.uniforms as TerrainUniforms;

describe('the ground material of the mining island', () => {
  it('is a lit material that takes the tint from the vertex colour', () => {
    const m = terrainMaterial();
    expect(m).toBeInstanceOf(MeshStandardMaterial);
    expect(m.name).toBe('look:terrain');
    expect(m.vertexColors).toBe(true);
    expect(m.metalness).toBe(0);
    expect(uniformsOf(m).uTile.value).toBe(TERRAIN_TILE);
  });

  it('mixes three ground textures by the weights of the second UV set, in world space', () => {
    const m = terrainMaterial();
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: 'void main() {\n#include <common>\n#include <begin_vertex>\n}',
      fragmentShader: 'void main() {\n#include <common>\n#include <map_fragment>\n}',
    };
    m.onBeforeCompile(shader as never, null as never);
    for (const name of ['tGrass', 'tRock', 'tSand', 'uTile']) expect(shader.uniforms[name], name).toBe(uniformsOf(m)[name as keyof TerrainUniforms]);
    expect(shader.vertexShader).toContain('attribute vec2 uv1;');
    expect(shader.vertexShader).toContain('modelMatrix');
    expect(shader.vertexShader).toContain('#include <begin_vertex>');
    for (const sampler of ['tGrass', 'tRock', 'tSand']) expect(shader.fragmentShader).toContain(`texture2D( ${sampler},`);
    // The stock single-map lookup is replaced, not kept beside the mix.
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb *=');
  });

  it('takes the maps the shared library shows now, and follows a texture set switch', async () => {
    const lib = new MaterialLibrary(load);
    const m = terrainMaterial();
    const sync = m.userData.sync as (l: MaterialLibrary) => void;
    await lib.setTier('low');
    sync(lib);
    expect(uniformsOf(m).tGrass.value?.name).toBe('/assets/island-c/materials/grass@512.webp');
    expect(uniformsOf(m).tRock.value?.name).toBe('/assets/island-c/materials/rock@512.webp');
    expect(uniformsOf(m).tSand.value?.name).toBe('/assets/island-c/materials/plaster@512.webp');
    await lib.setTier('high');
    sync(lib);
    expect(uniformsOf(m).tGrass.value?.name).toBe('/assets/island-c/materials/grass.webp');
    expect(uniformsOf(m).tSand.value?.name).toBe('/assets/island-c/materials/plaster.webp');
    lib.dispose();
  });
});
