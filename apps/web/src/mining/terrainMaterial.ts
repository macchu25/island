import { MeshStandardMaterial, type Texture } from 'three';
import type { MaterialLibrary } from '../island/c/materials';

/** Texture repeats per world unit on the ground (the slot textures cover about 4.5 units). */
export const TERRAIN_TILE = 0.22;
/**
 * Height blending: where two grounds meet, only the ones within this much of the highest (weight + texture
 * brightness) show. Smaller is a harder edge that follows the texture's grain; 1 is the plain linear mix.
 */
export const TERRAIN_BLEND_DEPTH = 0.2;

export interface TerrainUniforms {
  tGrass: { value: Texture | null };
  tRock: { value: Texture | null };
  tSand: { value: Texture | null };
  nGrass: { value: Texture | null };
  nRock: { value: Texture | null };
  nSand: { value: Texture | null };
  uTile: { value: number };
  uBlendDepth: { value: number };
}

const FRAGMENT_HEAD = [
  'uniform sampler2D tGrass;',
  'uniform sampler2D tRock;',
  'uniform sampler2D tSand;',
  'uniform sampler2D nGrass;',
  'uniform sampler2D nRock;',
  'uniform sampler2D nSand;',
  'uniform float uTile;',
  'uniform float uBlendDepth;',
  'varying vec2 vSplat;',
  'varying vec2 vGround;',
  // Value noise on the ground plane: no texture, the same on every machine.
  'float terrainHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  'float terrainNoise( vec2 p ) {',
  '  vec2 i = floor( p );',
  '  vec2 f = fract( p );',
  '  f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( terrainHash( i ), terrainHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( terrainHash( i + vec2( 0.0, 1.0 ) ), terrainHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );',
  '}',
  'float terrainLum( vec3 c ) { return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }',
].join('\n');

const COLOUR = [
  'vec2 groundUv = vGround * uTile;',
  'vec3 cGrass = texture2D( tGrass, groundUv ).rgb;',
  'vec3 cRock = texture2D( tRock, groundUv ).rgb;',
  'vec3 cSand = texture2D( tSand, groundUv ).rgb;',
  // The file's weights, with the band between two grounds pushed in and out by noise (about 1 unit and 0.4 units
  // wide). A weight of exactly 0 or 1 stays: a mine's own ground is not touched.
  'float wobble = terrainNoise( vGround * 0.9 ) * 0.6 + terrainNoise( vGround * 2.3 ) * 0.4 - 0.5;',
  'float wRock = clamp( vSplat.x, 0.0, 1.0 );',
  'wRock = clamp( wRock + wobble * 2.4 * wRock * ( 1.0 - wRock ), 0.0, 1.0 );',
  'float wSand = clamp( vSplat.y, 0.0, 1.0 - wRock );',
  'wSand = clamp( wSand + wobble * 2.4 * wSand * ( 1.0 - wSand ), 0.0, 1.0 - wRock );',
  'float wGrass = 1.0 - wRock - wSand;',
  // Height blend: each ground stands as high as its weight plus its texture brightness; the highest ones show.
  'float hGrass = wGrass + terrainLum( cGrass );',
  'float hRock = wRock + terrainLum( cRock );',
  'float hSand = wSand + terrainLum( cSand );',
  'float hTop = max( hGrass, max( hRock, hSand ) ) - uBlendDepth;',
  'float bGrass = max( hGrass - hTop, 0.0 ) * step( 0.004, wGrass );',
  'float bRock = max( hRock - hTop, 0.0 ) * step( 0.004, wRock );',
  'float bSand = max( hSand - hTop, 0.0 ) * step( 0.004, wSand );',
  'float bSum = max( bGrass + bRock + bSand, 1e-4 );',
  'bGrass /= bSum;',
  'bRock /= bSum;',
  'bSand /= bSum;',
  'vec3 groundColor = cGrass * bGrass + cRock * bRock + cSand * bSand;',
  // Lighter and darker patches about 6 units wide, and a finer mottle: a wide field is not one flat colour.
  'groundColor *= 0.86 + 0.2 * terrainNoise( vGround * 0.16 ) + 0.08 * terrainNoise( vGround * 1.7 );',
  'diffuseColor.rgb *= groundColor;',
].join('\n');

const RELIEF = [
  // Tangent space of a texture laid on the ground plane: u along world +x, v along world +z. The maps follow the
  // glTF convention (green points to the image's top, which is -v with unflipped textures).
  'vec3 groundN = ( texture2D( nGrass, groundUv ).xyz * bGrass + texture2D( nRock, groundUv ).xyz * bRock + texture2D( nSand, groundUv ).xyz * bSand ) * 2.0 - 1.0;',
  'vec3 groundT = ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz;',
  'groundT = normalize( groundT - normal * dot( groundT, normal ) );',
  'vec3 groundB = cross( groundT, normal );',
  'normal = normalize( groundT * groundN.x - groundB * groundN.y + normal * groundN.z );',
].join('\n');

/**
 * The ground of the mining island: one lit material that mixes the colour and normal maps of three texture slots
 * (grass, rock, and plaster, whose plain grain reads as sand). The file's second UV set holds (rock weight, sand
 * weight) per vertex; grass is the rest. The weights are height-blended in the shader (TERRAIN_BLEND_DEPTH), so
 * two grounds meet along an uneven edge that follows the textures' grain, not in an even blurred band. The vertex
 * colour is the tint (each mine colours the land around it). Textures are looked up by world position, so the
 * ground needs no UV unwrap and no tangents.
 *
 * The maps belong to the shared slot material library. `userData.sync(library)` copies the ones it shows now; call it
 * every frame, because the library swaps them when the texture set changes. Without the full set the library shows
 * flat normal maps, and the ground is lit as a smooth surface.
 */
export function terrainMaterial(): MeshStandardMaterial {
  const uniforms: TerrainUniforms = {
    tGrass: { value: null },
    tRock: { value: null },
    tSand: { value: null },
    nGrass: { value: null },
    nRock: { value: null },
    nSand: { value: null },
    uTile: { value: TERRAIN_TILE },
    uBlendDepth: { value: TERRAIN_BLEND_DEPTH },
  };
  const m = new MeshStandardMaterial({ name: 'look:terrain', vertexColors: true, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nvarying vec2 vSplat;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = uv1;\nvGround = ( modelMatrix * vec4( position, 1.0 ) ).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <map_fragment>', COLOUR)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}`);
  };
  // One program for every terrain material, apart from the other standard materials.
  m.customProgramCacheKey = () => 'mining-terrain-2';
  m.userData.uniforms = uniforms;
  m.userData.sync = (library: MaterialLibrary) => {
    const grass = library.material('grass');
    const rock = library.material('rock');
    const sand = library.material('plaster');
    uniforms.tGrass.value = grass.map;
    uniforms.tRock.value = rock.map;
    uniforms.tSand.value = sand.map;
    uniforms.nGrass.value = grass.normalMap;
    uniforms.nRock.value = rock.normalMap;
    uniforms.nSand.value = sand.normalMap;
  };
  return m;
}
