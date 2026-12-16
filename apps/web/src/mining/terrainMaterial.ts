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
/** The noise that pushes the band between two grounds in and out, and the rock's weight with it. */
const WOBBLE = 'float wobble = terrainNoise( vGround * 0.9 ) * 0.6 + terrainNoise( vGround * 2.3 ) * 0.4 - 0.5;';
const ROCK_WEIGHT = 'wRock = clamp( wRock + wobble * 2.4 * wRock * ( 1.0 - wRock ), 0.0, 1.0 );';
const ROCK_LOOKUP = 'vec3 cRock = texture2D( tRock, groundUv ).rgb;';
const COLOUR = [
  'vec2 groundUv = vGround * uTile;',
  'vec3 cGrass = texture2D( tGrass, groundUv ).rgb;',
  ROCK_LOOKUP,
  'vec3 cSand = texture2D( tSand, groundUv ).rgb;',
  // The file's weights, with the band between two grounds pushed in and out by noise (about 1 unit and 0.4 units
  // wide). A weight of exactly 0 or 1 stays: a mine's own ground is not touched.
  WOBBLE,
  'float wRock = clamp( vSplat.x, 0.0, 1.0 );',
  ROCK_WEIGHT,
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
  'meadowStone = smoothstep( 0.82, 0.89, meadowStone ) * meadow * smoothstep( 0.88, 0.96, normalize( vGroundN ).y );',   // on a slope the pebbles would be drawn out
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

/**
 * The home island's rock (`meadow` form only): looked up from above, a texture is drawn out into long vertical streaks
 * on a cliff, and so is the noise that cuts the line between grass and rock. Here rock is mapped from three sides
 * (triplanar, by the world normal), the noise also runs down a face, and grass settles on the rock's flatter parts and
 * creeps in from its edges, so a rock grows out of the lawn. The extra lookups run only where the file says rock.
 */
const CLIFF_HEAD = [
  'varying vec3 vGroundN;',
  'varying float vGroundY;',
  'float meadowWidth( vec2 p ) { return max( fwidth( p.x ), fwidth( p.y ) ); }',
  'vec3 cliffSides( vec3 n ) { vec3 w = pow( abs( n ), vec3( 5.0 ) ); return w / max( w.x + w.y + w.z, 1e-4 ); }',
  'vec3 cliffDx;',
  'vec3 cliffDy;',
  // One lookup per side: (z, -y) on faces turned to x, (x, z) from above, (x, -y) on faces turned to z.
  'vec3 cliffX( sampler2D t, vec3 p ) { return texture2DGradEXT( t, vec2( p.z, - p.y ), vec2( cliffDx.z, - cliffDx.y ), vec2( cliffDy.z, - cliffDy.y ) ).rgb; }',
  'vec3 cliffY( sampler2D t, vec3 p ) { return texture2DGradEXT( t, p.xz, cliffDx.xz, cliffDy.xz ).rgb; }',
  'vec3 cliffZ( sampler2D t, vec3 p ) { return texture2DGradEXT( t, vec2( p.x, - p.y ), vec2( cliffDx.x, - cliffDx.y ), vec2( cliffDy.x, - cliffDy.y ) ).rgb; }',
].join('\n');

/**
 * The rock's colour: not the dressed walls' cracked stone but a natural one, so that a cliff and a wall beside it read
 * as two things. A plain grain, the crack texture faintly and twice as large, and uneven beds lying across the face
 * (each a little lighter or darker, with a dark line under it). `cRock` from above stays where the file has no rock.
 */
const CLIFF_COLOUR = [
  'vec3 cliffN = normalize( vGroundN );',
  'vec3 cliffW = cliffSides( cliffN );',
  'vec3 cliffP = vec3( vGround.x, vGroundY, vGround.y ) * uTile * 0.62;',
  'cliffDx = dFdx( cliffP );',
  'cliffDy = dFdy( cliffP );',
  'float cliffSteep = 1.0 - smoothstep( 0.62, 0.86, cliffN.y );',
  'float cliffPx = max( fwidth( vGroundY ), meadowWidth( vGround ) );',
  'float cliffLevel = vGroundY * 1.15 + terrainNoise( vGround * 0.28 ) * 2.2 + terrainNoise( vGround * 0.9 + vGroundY * 0.7 ) * 0.5;',
  'float cliffBed = fract( cliffLevel );',
  // The beds come and go along a face (a mountain with even lines all round reads as a contour map).
  'float cliffShow = cliffSteep * ( 1.0 - smoothstep( 0.1, 0.32, cliffPx ) ) * ( 0.2 + 0.8 * smoothstep( 0.36, 0.62, terrainNoise( vGround * 0.24 + vGroundY * vec2( 0.33, - 0.21 ) + 17.0 ) ) );',
  'if ( vSplat.x > 0.004 ) {',
  '  cRock = cliffX( tRock, cliffP ) * cliffW.x + cliffY( tRock, cliffP ) * cliffW.y + cliffZ( tRock, cliffP ) * cliffW.z;',
  '  vec3 cliffGrain = cliffX( tSand, cliffP ) * cliffW.x + cliffY( tSand, cliffP ) * cliffW.y + cliffZ( tSand, cliffP ) * cliffW.z;',
  '  float cliffMark = terrainLum( cliffGrain ) / 0.534 * mix( 1.0, terrainLum( cRock ) / 0.189, 0.45 );',
  '  float cliffLine = smoothstep( 0.0, 0.14, cliffBed ) * ( 1.0 - 0.5 * smoothstep( 0.9, 1.0, cliffBed ) );',
  '  float cliffShade = mix( 0.5, 1.0, cliffLine ) * ( 0.84 + 0.36 * terrainHash( vec2( floor( cliffLevel ), 3.7 ) ) );',
  '  cRock = vec3( 0.172, 0.155, 0.126 ) * cliffMark * mix( 1.0, cliffShade, cliffShow );',
  '  cRock *= 0.82 + 0.36 * terrainNoise( vGround * 0.45 + vGroundY * vec2( 0.31, 0.22 ) );',
  '}',
].join('\n');

/** Where rock ends: noise that also changes with height, and grass on the flatter parts of the rock. */
const CLIFF_EDGE = [
  'vec2 cliffQ = vGround + vGroundY * vec2( 0.83, - 0.57 );',
  'float wobble = terrainNoise( cliffQ * 0.8 ) * 0.5 + terrainNoise( cliffQ * 2.1 + 4.0 ) * 0.32 + terrainNoise( cliffQ * 5.3 ) * 0.18 - 0.5;',
  'float cliffPatch = terrainNoise( cliffQ * 0.55 + 23.0 ) * 0.6 + terrainNoise( cliffQ * 1.9 - 8.0 ) * 0.4;',
  // Grass holds on the flatter rock, and in tufts on the top of a bed.
  'float cliffMoss = max( smoothstep( 0.45, 0.8, cliffN.y ) * smoothstep( 0.34, 0.56, cliffPatch ), 0.9 * smoothstep( 0.62, 0.95, cliffBed ) * smoothstep( 0.52, 0.66, cliffPatch ) );',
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

/** The grass darkens where it runs into rock, so the rock sits in the lawn instead of lying on it. */
const CONTACT = 'groundColor *= 1.0 - 0.32 * smoothstep( 0.02, 0.35, wRock ) * ( 1.0 - smoothstep( 0.45, 0.95, wRock ) );';
/** The home island's colour step: the lawn's patches before the tint, the rock from three sides, its own edge. */
const HOME_COLOUR = COLOUR.replace(TINT, `${MEADOW}\n${CONTACT}\n${TINT}`)
  .replace(ROCK_LOOKUP, `${ROCK_LOOKUP}\n${CLIFF_COLOUR}`)
  .replace(WOBBLE, CLIFF_EDGE)
  .replace(ROCK_WEIGHT, 'wRock = clamp( wRock * ( 1.0 - 0.75 * cliffMoss ) + wobble * 3.2 * wRock * ( 1.0 - wRock ), 0.0, 1.0 );');

/** The relief of the rock from three sides (each map's tilt added to the face's own normal), mixed in by its weight. */
const CLIFF_RELIEF = [
  'if ( bRock > 0.004 ) {',
  '  vec3 cliffTx = cliffX( nRock, cliffP ) * 2.0 - 1.0;',
  '  vec3 cliffTy = cliffY( nRock, cliffP ) * 2.0 - 1.0;',
  '  vec3 cliffTz = cliffZ( nRock, cliffP ) * 2.0 - 1.0;',
  '  cliffN.y += ( cliffBed - 0.42 ) * 0.9 * cliffShow;',   // a bed's top leans back, its foot overhangs
  '  vec3 cliffR = cliffN + vec3( 0.0, cliffTx.y, cliffTx.x ) * cliffW.x + vec3( cliffTy.x, 0.0, - cliffTy.y ) * cliffW.y + vec3( cliffTz.x, cliffTz.y, 0.0 ) * cliffW.z;',
  '  normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( cliffR, 0.0 ) ).xyz ), bRock ) );',
  '}',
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
 * `meadow` is the home island's form: lawn patches (see MEADOW) and rock mapped from three sides (see CLIFF_HEAD); the
 * mining island does not ask for it.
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
      .replace('#include <common>', `#include <common>\nattribute vec2 uv1;\nvarying vec2 vSplat;\nvarying vec2 vGround;${meadow ? '\nvarying vec3 vGroundN;\nvarying float vGroundY;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSplat = uv1;\nvGround = ( modelMatrix * vec4( position, 1.0 ) ).xz;${meadow ? '\nvGroundN = mat3( modelMatrix ) * normal;\nvGroundY = ( modelMatrix * vec4( position, 1.0 ) ).y;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}${meadow ? `\n${MEADOW_HEAD}\n${CLIFF_HEAD}` : ''}`)
      .replace('#include <map_fragment>', meadow ? HOME_COLOUR : COLOUR)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}${meadow ? `\n${CLIFF_RELIEF}` : ''}`);
  };
  // One program per form of the terrain material, apart from the other standard materials.
  m.customProgramCacheKey = () => (meadow ? 'home-terrain-4' : 'mining-terrain-2');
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
