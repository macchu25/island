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

/** The last colour step: the tint times the mixed ground. */
const TINT = 'diffuseColor.rgb *= groundColor;';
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
  TINT,
].join('\n');

/**
 * The home island's lawn (`meadow`): the open grass is broken into patches of dry grass, clover and small pebbles, so
 * a wide lawn is not one colour. All of it comes from noise in world space: no texture, no triangles, and the same at
 * every quality level (plants are thinned at the lower ones). It applies only where grass is the ground, and the fine
 * detail fades out before it gets smaller than a pixel.
 */
const MEADOW_HEAD = [
  // Distance to the nearest pebble's rim in a grid of one pebble per cell (negative inside), and a random value of it.
  'vec2 meadowPebble( vec2 p ) {',
  '  vec2 i = floor( p );',
  '  vec2 best = vec2( 9.0, 0.0 );',
  '  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {',
  '    vec2 c = i + vec2( float( x ), float( y ) );',
  '    float h = terrainHash( c + 41.3 );',
  '    vec2 d = p - c - vec2( terrainHash( c + 7.7 ), terrainHash( c.yx + 3.1 ) );',
  '    float r = length( d ) - mix( 0.14, 0.4, terrainHash( c + 19.1 ) );',
  '    if ( r < best.x ) best = vec2( r, h );',
  '  }',
  '  return best;',
  '}',
].join('\n');

const MEADOW = [
  'float meadow = smoothstep( 0.55, 0.95, wGrass );',
  'float meadowPx = max( fwidth( vGround.x ), fwidth( vGround.y ) );',
  'float meadowRag = terrainNoise( vGround * 1.9 + 5.0 ) * 0.16 + terrainNoise( vGround * 4.7 ) * 0.1 - 0.13;',
  // Dry grass: patches about 9 and 3 units wide, yellower and lighter.
  'float meadowDry = terrainNoise( vGround * 0.12 + 17.0 ) * 0.62 + terrainNoise( vGround * 0.37 + 3.7 ) * 0.38 + meadowRag;',
  'meadowDry = smoothstep( 0.49, 0.62, meadowDry );',
  // Clover and moss: darker, bluer, between the dry patches.
  'float meadowClover = terrainNoise( vGround * 0.15 - 31.0 ) * 0.55 + terrainNoise( vGround * 0.46 + 11.3 ) * 0.45 + meadowRag;',
  'meadowClover = smoothstep( 0.47, 0.57, meadowClover ) * ( 1.0 - meadowDry );',
  'float meadowFine = 1.0 - smoothstep( 0.05, 0.16, meadowPx );',
  'float meadowTuft = terrainNoise( vGround * vec2( 6.1, 4.3 ) ) * 0.6 + terrainNoise( vGround * 11.0 + 2.0 ) * 0.4;',
  'vec3 meadowTint = mix( vec3( 1.0 ), vec3( 1.95, 1.38, 0.8 ), meadowDry * 0.85 );',
  'meadowTint = mix( meadowTint, vec3( 0.42, 0.7, 0.62 ), meadowClover * 0.85 );',
  'meadowTint *= 1.0 + ( meadowTuft - 0.5 ) * 0.55 * meadowFine;',
  'groundColor *= mix( vec3( 1.0 ), meadowTint, meadow );',
  // Small gravel patches (about 40 on the island, at most 4 units wide, 1.2 % of the ground): worn earth with pebbles of mixed sizes, grass at the rim. The
  // tint (vertex colour) is a lawn green: divided out, so that stone stays stone. Far away a patch is its mean colour.
  'float meadowStone = terrainNoise( vGround * 0.22 + 71.0 ) * 0.6 + terrainNoise( vGround * 0.6 - 13.0 ) * 0.4 + meadowRag * 0.7;',
  'meadowStone = smoothstep( 0.82, 0.89, meadowStone ) * meadow;',
  'vec2 pebbleA = meadowPebble( vGround * 2.3 );',
  'vec2 pebbleB = meadowPebble( vGround * 5.1 + 9.0 );',
  'float pebbleInA = ( 1.0 - smoothstep( -0.05, 0.03 + meadowPx * 2.3, pebbleA.x ) ) * step( 0.55, pebbleA.y );',
  'float pebbleInB = 1.0 - smoothstep( -0.05, 0.03 + meadowPx * 5.1, pebbleB.x );',
  'float pebbleIn = max( pebbleInA, pebbleInB * 0.85 );',
  'vec3 pebbleColor = mix( vec3( 0.2, 0.16, 0.125 ), vec3( 0.36, 0.3, 0.25 ), mix( pebbleB.y, pebbleA.y, pebbleInA ) ) * ( 0.8 + 0.35 * meadowTuft );',
  'vec3 earth = vec3( 0.13, 0.098, 0.066 ) * ( 0.75 + 0.5 * meadowTuft );',
  'vec3 gravel = mix( mix( earth, pebbleColor, pebbleIn ), vec3( 0.19, 0.152, 0.115 ), 1.0 - meadowFine );',
  'groundColor = mix( groundColor, gravel / max( vColor.rgb, vec3( 0.12 ) ), meadowStone * mix( 0.45, 1.0, max( pebbleIn, smoothstep( 0.5, 1.0, meadowStone ) ) ) );',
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
 *
 * `meadow` adds the home island's lawn patches (see MEADOW); the mining island does not ask for them.
 */
export function terrainMaterial({ meadow = false }: { meadow?: boolean } = {}): MeshStandardMaterial {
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
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}${meadow ? `\n${MEADOW_HEAD}` : ''}`)
      .replace('#include <map_fragment>', meadow ? COLOUR.replace(TINT, `${MEADOW}\n${TINT}`) : COLOUR)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}`);
  };
  // One program per form of the terrain material, apart from the other standard materials.
  m.customProgramCacheKey = () => (meadow ? 'home-terrain-1' : 'mining-terrain-2');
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
