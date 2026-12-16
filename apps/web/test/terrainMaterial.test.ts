import { MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { FLAT_NORMAL, MaterialLibrary } from '../src/island/c/materials';
import { TERRAIN_BLEND_DEPTH, TERRAIN_TILE, terrainMaterial, type TerrainUniforms } from '../src/mining/terrainMaterial';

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

  it('gives the ground relief and uneven edges: normal maps of the three grounds, mixed by height-blended weights', () => {
    const m = terrainMaterial();
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: 'void main() {\n#include <common>\n#include <begin_vertex>\n}',
      fragmentShader: 'void main() {\n#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n}',
    };
    m.onBeforeCompile(shader as never, null as never);
    for (const name of ['nGrass', 'nRock', 'nSand', 'uBlendDepth']) expect(shader.uniforms[name], name).toBe(uniformsOf(m)[name as keyof TerrainUniforms]);
    expect(uniformsOf(m).uBlendDepth.value).toBe(TERRAIN_BLEND_DEPTH);
    for (const sampler of ['nGrass', 'nRock', 'nSand']) expect(shader.fragmentShader).toContain(`texture2D( ${sampler},`);
    // The stock normal map step stays (it does nothing without a normalMap); the ground's own normal follows it.
    const at = shader.fragmentShader.indexOf('#include <normal_fragment_maps>');
    expect(at).toBeGreaterThan(-1);
    expect(shader.fragmentShader.indexOf('normal = normalize(', at)).toBeGreaterThan(at);
    // One set of weights for colour and relief: the blended ones.
    expect(shader.fragmentShader).toContain('uBlendDepth');
    expect(shader.fragmentShader.match(/float bRock/g)).toHaveLength(1);
  });

  it('takes the normal maps the library shows: flat ones with the low set, the real ones with the full set', async () => {
    const lib = new MaterialLibrary(load);
    const m = terrainMaterial();
    const sync = m.userData.sync as (l: MaterialLibrary) => void;
    await lib.setTier('low');
    sync(lib);
    expect(uniformsOf(m).nGrass.value).toBe(FLAT_NORMAL);
    await lib.setTier('high');
    sync(lib);
    expect(uniformsOf(m).nGrass.value?.name).toBe('/assets/island-c/materials/grass_n.webp');
    expect(uniformsOf(m).nRock.value?.name).toBe('/assets/island-c/materials/rock_n.webp');
    expect(uniformsOf(m).nSand.value?.name).toBe('/assets/island-c/materials/plaster_n.webp');
    lib.dispose();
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

  it('has a meadow form for the home island: patches of dry grass, clover and pebbles on open grass only', () => {
    const compile = (m: MeshStandardMaterial) => {
      const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_maps>' };
      m.onBeforeCompile(shader as never, null as never);
      return shader.fragmentShader;
    };
    const plain = terrainMaterial();
    const meadow = terrainMaterial({ meadow: true });
    expect(compile(plain)).not.toContain('meadow');
    const f = compile(meadow);
    // The patches change the mixed ground before the tint multiplies it, and only where grass is the ground.
    expect(f.indexOf('float meadow = smoothstep(')).toBeGreaterThan(f.indexOf('vec3 groundColor ='));
    expect(f.indexOf('float meadow = smoothstep(')).toBeLessThan(f.indexOf('diffuseColor.rgb *= groundColor;'));
    expect(f).toContain('wGrass');
    // The fine detail fades out before it is smaller than a pixel: no flicker when zoomed out.
    expect(f).toContain('fwidth( vGround');
    // Two programs: the mining island's shader is not the home island's.
    expect(meadow.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });

  it('maps the home island\'s rock from three sides, so a cliff shows no drawn-out streaks', () => {
    const compile = (m: MeshStandardMaterial) => {
      const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_maps>' };
      m.onBeforeCompile(shader as never, null as never);
      return shader;
    };
    const plain = compile(terrainMaterial());
    const home = compile(terrainMaterial({ meadow: true }));
    expect(plain.fragmentShader).not.toContain('cliff');
    expect(plain.vertexShader).not.toContain('vGroundN');
    expect(home.vertexShader).toContain('vGroundN = mat3( modelMatrix ) * normal;');
    // Colour and relief: one lookup per side each, all inside a branch that needs rock in the file's weights.
    for (const map of ['tRock', 'nRock']) for (const side of ['cliffX', 'cliffY', 'cliffZ']) expect(home.fragmentShader).toContain(`${side}( ${map}, cliffP )`);
    expect(home.fragmentShader).toContain('if ( vSplat.x > 0.004 ) {');
    // The line between grass and rock also changes with height; the noise from above alone is gone.
    expect(home.fragmentShader).toContain('vGround + vGroundY * vec2(');
    expect(home.fragmentShader.match(/float wobble =/g)).toHaveLength(1);
    expect(home.fragmentShader.match(/wRock = clamp\( wRock \* \( 1.0 - 0.75 \* cliffMoss \)/g)).toHaveLength(1);
  });
});
