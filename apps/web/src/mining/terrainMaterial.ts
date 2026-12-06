import { MeshStandardMaterial, type Texture } from 'three';
import type { MaterialLibrary } from '../island/c/materials';

/** Texture repeats per world unit on the ground (the slot textures cover about 4.5 units). */
export const TERRAIN_TILE = 0.22;

export interface TerrainUniforms {
  tGrass: { value: Texture | null };
  tRock: { value: Texture | null };
  tSand: { value: Texture | null };
  uTile: { value: number };
}

/**
 * The ground of the mining island: one lit material that mixes the colour maps of three texture slots (grass, rock,
 * and plaster, whose plain grain reads as sand) by per-vertex weights, so two ground kinds meet in a band and not along a line. The file's second UV
 * set holds (rock weight, sand weight); grass is the rest. The vertex colour is the tint (each mine colours the land
 * around it). Textures are looked up by world position, so the ground needs no UV unwrap and tiles evenly on slopes.
 *
 * The maps belong to the shared slot material library. `userData.sync(library)` copies the ones it shows now; call it
 * every frame, because the library swaps them when the texture set changes.
 */
export function terrainMaterial(): MeshStandardMaterial {
  const uniforms: TerrainUniforms = { tGrass: { value: null }, tRock: { value: null }, tSand: { value: null }, uTile: { value: TERRAIN_TILE } };
  const m = new MeshStandardMaterial({ name: 'look:terrain', vertexColors: true, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nvarying vec2 vSplat;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = uv1;\nvGround = ( modelMatrix * vec4( position, 1.0 ) ).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGrass;\nuniform sampler2D tRock;\nuniform sampler2D tSand;\nuniform float uTile;\nvarying vec2 vSplat;\nvarying vec2 vGround;')
      .replace(
        '#include <map_fragment>',
        [
          'vec2 groundUv = vGround * uTile;',
          'float wRock = clamp( vSplat.x, 0.0, 1.0 );',
          'float wSand = clamp( vSplat.y, 0.0, 1.0 - wRock );',
          'vec3 groundColor = texture2D( tGrass, groundUv ).rgb * ( 1.0 - wRock - wSand )',
          '  + texture2D( tRock, groundUv ).rgb * wRock',
          '  + texture2D( tSand, groundUv ).rgb * wSand;',
          'diffuseColor.rgb *= groundColor;',
        ].join('\n'),
      );
  };
  // One program for every terrain material, apart from the other standard materials.
  m.customProgramCacheKey = () => 'mining-terrain';
  m.userData.uniforms = uniforms;
  m.userData.sync = (library: MaterialLibrary) => {
    uniforms.tGrass.value = library.material('grass').map;
    uniforms.tRock.value = library.material('rock').map;
    uniforms.tSand.value = library.material('plaster').map;
  };
  return m;
}
