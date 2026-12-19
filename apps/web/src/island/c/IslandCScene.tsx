import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  BackSide,
  Fog,
  Mesh,
  Object3D,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type DirectionalLight,
  type LightShadow,
  type Vector3,
} from 'three';
import { HillScenery } from '../../cloud/HillScenery';
import { miningShadowMap } from '../../mining/frame';
import { groundHeight } from '../../mining/manifest';
import { Buildings } from '../Buildings';
import { HOME_FRAME, type CameraFrame, type NdcRect } from '../camera';
import { smoothGround } from '../ground';
import { useRoomOpen } from '../../ui/roomPresence';
import { E2EProbe, e2eProbeEnabled } from '../E2EProbe';
import { IslandControls } from '../IslandControls';
import { IslandMonsters } from '../IslandMonsters';
import type { BuildingId } from '../layout';
import { Terrain } from '../Terrain';
import { Glow, type GlowPoint } from './Glow';
import { dirFrom, ENV_INTENSITY, FILL, FOG, HEMI, HOME_FOG, HOME_SHADOW_BOX, ISLAND_CENTRE, lin, MONSTER_FILL, SKY, SUN, TONE, type ShadowBox } from './look';
import { useIslandCManifest, type IslandCManifest } from './manifest';
import { ModuleLoader, ModulePlace, Modules, plotOf, type FileCounts, type ModuleKey } from './Modules';
import { StandinCopies } from './Standins';
import { PointerGate } from './pointer';
import { LEVELS, pixelRatio, type Level } from './quality';
import { publishLevelInUse } from './qualityPref';
import { useLevelStages } from './stages';
import { IslandStatsProbe } from './StatsOverlay';
import { useIslandReady, useQuality } from './useQuality';
import { Wheels } from './Wheels';

/** Sunset gradient by view elevation (the viewer's sky shader), with a warm halo around the sun. */
function skyMaterial(strength: number): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      cH: { value: lin(SKY.horizon) },
      cL: { value: lin(SKY.low) },
      cM: { value: lin(SKY.mid) },
      cT: { value: lin(SKY.top) },
      k: { value: strength },
      sunDir: { value: dirFrom(SUN.azimuth, SUN.elevation) },
    },
    vertexShader: /* glsl */ `varying vec3 vDir;
      void main() {
        vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w; // on the far plane: behind everything, never clipped
      }`,
    fragmentShader: /* glsl */ `uniform vec3 cH, cL, cM, cT, sunDir; uniform float k; varying vec3 vDir;
      void main() {
        float h = clamp(normalize(vDir).y, 0.0, 1.0);
        vec3 c = mix(cH, cL, smoothstep(0.0, ${SKY.stops.low}, h));
        c = mix(c, cM, smoothstep(${SKY.stops.low}, ${SKY.stops.mid}, h));
        c = mix(c, cT, smoothstep(${SKY.stops.mid}, ${SKY.stops.top}, h));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        c += cH * (pow(s, 48.0) * 1.5 + pow(s, 6.0) * 0.25);
        gl_FragColor = vec4(c * k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Sky dome, fog, AgX tone mapping and the sky as environment, all restored when variant C unmounts. `fog` is the
 * fog's colour factor and distances (default FOG, the mining island's; the home island passes HOME_FOG).
 * `generation` counts restored WebGL contexts: the PMREM environment is a render target that three.js does not
 * refill after a restore (it would sample as black), so each new generation builds it again (new texture, so the
 * water's own envMap follows it too).
 */
export function Atmosphere({ generation = 0, fog = FOG }: { generation?: number; fog?: { factor: number; near: number; far: number } }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const sky = useMemo(() => {
    const m = new Mesh(new SphereGeometry(500, 32, 16), skyMaterial(SKY.strength));
    m.name = 'sky';
    m.frustumCulled = false;
    m.renderOrder = -1;
    return m;
  }, []);
  useEffect(
    () => () => {
      sky.geometry.dispose();
      (sky.material as ShaderMaterial).dispose();
    },
    [sky],
  );
  // Before the first frame, so nothing is drawn with the classic tone mapping.
  useLayoutEffect(() => {
    const prev = { toneMapping: gl.toneMapping, exposure: gl.toneMappingExposure, fog: scene.fog };
    gl.toneMapping = TONE.mapping;
    gl.toneMappingExposure = TONE.exposure;
    scene.fog = new Fog(lin(SKY.horizon).multiplyScalar(fog.factor), fog.near, fog.far);
    return () => {
      gl.toneMapping = prev.toneMapping;
      gl.toneMappingExposure = prev.exposure;
      scene.fog = prev.fog;
    };
  }, [gl, scene, fog]);
  useLayoutEffect(() => {
    const prev = { env: scene.environment, envI: scene.environmentIntensity };
    let dispose = () => {};
    try {
      const pmrem = new PMREMGenerator(gl);
      const envScene = new Scene();
      const dome = new Mesh(new SphereGeometry(50, 32, 16), skyMaterial(SKY.strength));
      envScene.add(dome);
      const rt = pmrem.fromScene(envScene, 0.02, 0.1, 200);
      scene.environment = rt.texture;
      scene.environmentIntensity = ENV_INTENSITY;
      dispose = () => {
        rt.dispose();
        pmrem.dispose();
        dome.geometry.dispose();
        (dome.material as ShaderMaterial).dispose();
      };
    } catch {
      // No environment on a context that cannot render to a cube target: lights alone still work.
    }
    return () => {
      scene.environment = prev.env;
      scene.environmentIntensity = prev.envI;
      dispose();
    };
  }, [gl, scene, generation]);
  return <primitive object={sky} />;
}

export type { ShadowBox } from './look';

/**
 * A new shadow map size: the old render target (and its depth texture, as three.js's WebGLShadowMap does) is disposed
 * and `shadow.map` set to null, so three.js allocates the new size at the next shadow render. Returns true when the
 * size changed. (three.js 0.187 would also resize by itself: its shadow pass calls `map.setSize`, which disposes the
 * GPU target, when `mapSize` differs from the map; doing it here makes the release explicit and testable.)
 */
export function resizeShadowMap(shadow: LightShadow, size: number): boolean {
  if (shadow.mapSize.x === size && shadow.mapSize.y === size) return false;
  shadow.mapSize.set(size, size);
  const map = shadow.map;
  if (map) {
    if (map.depthTexture) {
      map.depthTexture.dispose();
      map.depthTexture = null;
    }
    map.dispose();
    shadow.map = null;
  }
  return true;
}

/**
 * The low golden-hour sun with the island's one static shadow map. It casts at every level (so the shader programs
 * never change); level 0 uses a 512 map. A change of `level` (the shadow stage of a level change, which lands after
 * the scatter stage) sets the map size and asks for exactly one shadow re-render, also when the size stays (the
 * scatter share may have changed). A restored WebGL context (`generation`) asks for one re-render too: the static
 * map's contents are not kept by three.js. A layout effect: the change is in place at the stage's commit.
 * `centre` and `box` are the island the sun serves (default: home): the light aims at the centre and the shadow
 * camera box must cover that island. `mapSize` replaces the level's own map size (an island with a larger box).
 */
export function SunLight({ level, generation = 0, centre = ISLAND_CENTRE, box = HOME_SHADOW_BOX, mapSize }: { level: Level; generation?: number; centre?: Vector3; box?: ShadowBox; mapSize?: number }) {
  const gl = useThree((s) => s.gl);
  const [light, setLight] = useState<DirectionalLight | null>(null);
  const target = useMemo(() => new Object3D(), []);
  const distance = box.distance ?? SUN.distance;
  const position = useMemo(() => centre.clone().addScaledVector(dirFrom(SUN.azimuth, SUN.elevation), distance).toArray(), [centre, distance]);
  const color = useMemo(() => lin(SUN.color), []);
  const size = mapSize ?? LEVELS[level].shadowMap;
  useLayoutEffect(() => {
    if (!light) return;
    light.castShadow = true;
    resizeShadowMap(light.shadow, size);
    // Read on every run: three.js replaces gl.shadowMap when it restores a lost context.
    gl.shadowMap.needsUpdate = true;
  }, [light, level, size, gl, generation]);
  const { left, right, top, bottom, near, far } = box;
  return (
    <>
      <primitive object={target} position={centre.toArray()} />
      <directionalLight
        ref={setLight}
        name="sun"
        target={target}
        position={position}
        intensity={SUN.intensity}
        color={color}
        castShadow
        shadow-bias={SUN.bias}
        shadow-normalBias={SUN.normalBias}
        shadow-radius={SUN.radius}
        shadow-camera-left={left}
        shadow-camera-right={right}
        shadow-camera-top={top}
        shadow-camera-bottom={bottom}
        shadow-camera-near={near}
        shadow-camera-far={far}
      />
    </>
  );
}

export function FillLights({ centre = ISLAND_CENTRE }: { centre?: Vector3 }) {
  const target = useMemo(() => new Object3D(), []);
  const l = useMemo(
    () => ({
      fillPos: centre.clone().addScaledVector(dirFrom(FILL.azimuth, FILL.elevation), 60).toArray(),
      fillColor: lin(FILL.color),
      // From the start camera's side (+Z), high: lights the faces the player sees.
      monsterPos: centre.clone().addScaledVector(dirFrom(270, MONSTER_FILL.elevation), 60).toArray(),
      monsterColor: lin(MONSTER_FILL.color),
      hemiSky: lin(HEMI.sky),
      hemiGround: lin(HEMI.ground),
    }),
    [centre],
  );
  return (
    <>
      <primitive object={target} position={centre.toArray()} />
      <directionalLight name="fill" target={target} position={l.fillPos} intensity={FILL.intensity} color={l.fillColor} />
      <directionalLight name="monster-fill" target={target} position={l.monsterPos} intensity={MONSTER_FILL.intensity} color={l.monsterColor} />
      <hemisphereLight args={[l.hemiSky, l.hemiGround, HEMI.intensity]} />
    </>
  );
}

/**
 * Glow points of the files that loaded, in world space. The terrain's are in island space, with their light pools on
 * the ground under them (the height grid); a place file's are plot-centred at the plot's ground height.
 */
export function glowPoints(manifest: IslandCManifest, loaded: ReadonlySet<ModuleKey>): GlowPoint[] {
  const out: GlowPoint[] = [];
  if (loaded.has('terrain')) {
    const ground = groundHeight(manifest.terrain.heights);
    for (const g of manifest.terrain.glows) out.push({ kind: g.kind, x: g.x, y: g.y, z: g.z, groundY: ground(g.x, g.z) });
  }
  for (const [key, f] of Object.entries(manifest.files)) {
    const p = plotOf(key);
    if (!loaded.has(key) || !p) continue;
    for (const g of f.glows) out.push({ kind: g.kind, x: g.x + p.x, y: g.y + p.y, z: g.z + p.z, groundY: p.y });
  }
  return out;
}

/**
 * The home frame with the terrain's ground heights: the camera's target rests on a smoothed copy of the height grid
 * (TARGET_SMOOTH_WIDTH wide, so the view glides over a wall), and the camera stays above the exact land.
 */
export function homeFrame(manifest: IslandCManifest): CameraFrame {
  return { ...HOME_FRAME, groundY: smoothGround(manifest.terrain.heights), landY: groundHeight(manifest.terrain.heights) };
}

/**
 * Everything of island C that depends on the quality level: lights, shadow, files, glow, terrain group and
 * buildings, the water wheels (Wheels.tsx) and Cloud Hill's floating islands and clouds (cloud/), after the terrain. `level` comes from the caller so it can be driven directly; it sets the texture set. `sceneLevel`
 * (scatter share, glow pools) and `shadowLevel` (shadow map size) default to `level`; IslandCScene feeds them from
 * the stages of a level change (stages.ts). The shadow map is twice the level's size (at most 4096 and what the GPU
 * takes, as on the mining island): the home box (HOME_SHADOW_BOX, fitted to the island) is about 112 x 64, so a 4096
 * map gives 37 and 64 texels a unit across and up the light. `standins` adds the stand-in copies on the plots that have no file yet (Standins.tsx).
 * `onTextures`: see ModuleLoader.
 */
export function IslandCWorld({
  manifest,
  level,
  sceneLevel = level,
  shadowLevel = level,
  running = false,
  standins = false,
  onReady,
  onFiles,
  onTextures,
  generation = 0,
}: {
  manifest: IslandCManifest;
  level: Level;
  sceneLevel?: Level;
  shadowLevel?: Level;
  generation?: number;
  running?: boolean;
  standins?: boolean;
  onReady?: () => void;
  onFiles?: (counts: FileCounts) => void;
  onTextures?: (level: Level) => void;
}) {
  const [loaded, setLoaded] = useState<ReadonlySet<ModuleKey>>(new Set());
  const [scenes, setScenes] = useState<Readonly<Record<ModuleKey, Object3D>>>({});
  const onScene = useCallback((key: ModuleKey, scene: Object3D | null) => {
    setScenes((s) => {
      const next = { ...s };
      if (scene) next[key] = scene;
      else delete next[key];
      return next;
    });
  }, []);
  const onFile = useCallback((key: ModuleKey, ok: boolean) => {
    if (ok) setLoaded((s) => new Set(s).add(key));
  }, []);
  const points = useMemo(() => glowPoints(manifest, loaded), [manifest, loaded]);
  const ground = useMemo(() => groundHeight(manifest.terrain.heights), [manifest]);
  const model = useCallback((id: BuildingId, onTop: (top: number) => void) => <ModulePlace id={id} onTop={onTop} />, []);
  const gl = useThree((s) => s.gl);
  const mapSize = miningShadowMap(shadowLevel, gl.capabilities?.maxTextureSize ?? 4096);
  return (
    <>
      <SunLight level={shadowLevel} generation={generation} mapSize={mapSize} />
      <FillLights />
      <ModuleLoader
        manifest={manifest}
        level={level}
        sceneLevel={sceneLevel}
        generation={generation}
        onReady={onReady}
        onFile={onFile}
        onFiles={onFiles}
        onScene={standins ? onScene : undefined}
        onTextures={onTextures}
      >
        <Terrain model={<Modules />} />
        <Buildings running={running} model={model} />
        <Wheels wheels={manifest.terrain.wheels} sceneLevel={sceneLevel} />
        <HillScenery level={sceneLevel} ground={ground} />
      </ModuleLoader>
      {standins && <StandinCopies manifest={manifest} scenes={scenes} />}
      <Glow points={points} pools={LEVELS[sceneLevel].glowPools} />
    </>
  );
}

/**
 * Island C (the map; `?island=classic` shows the old one): same props and scene contract as IslandScene. The quality level starts low and
 * is measured once every file has settled and the scene is ready (useIslandReady, useQuality). A level change lands
 * in stages, one per frame (stages.ts): textures, then scatter and glow, then the shadow map, then the pixel ratio.
 * `onPixelRatio` reports the ratio stage's pixel ratio (cap and pixel budget for the canvas size) to the Canvas
 * owner, and the canvas takes it at the stage's commit (r3f `setDpr`; the owner's `dpr` prop then holds the same
 * value); it is recomputed on resize. `standins` (default on, `&standins=0` off) adds the stand-in copies; `stats` (`&stats=1`)
 * adds the stats probe. While a full-screen room covers the island (PauseBehindRooms), the quality controller and
 * the probe treat the pause like a hidden tab. The camera frame is the home frame with the terrain's ground heights.
 */
export function IslandCScene({
  running = false,
  standins = false,
  stats = false,
  hudRects,
  onPixelRatio,
}: {
  running?: boolean;
  standins?: boolean;
  stats?: boolean;
  hudRects?: () => NdcRect[];
  onPixelRatio?: (ratio: number) => void;
}) {
  const manifest = useIslandCManifest().data;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const [filesSettled, setFilesSettled] = useState(false);
  const onReady = useCallback(() => setFilesSettled(true), []);
  const [files, setFiles] = useState<FileCounts>({ loaded: 0, failed: 0, total: 0, texturesFailed: 0 });
  const setDpr = useThree((s) => s.setDpr);
  const [gate] = useState(() => new PointerGate());
  // Test hook (`?e2e` only): the probe bumps this to re-render the scene at a chosen moment.
  const [, setRenders] = useState(0);
  const rerender = useCallback(() => setRenders((n) => n + 1), []);
  useEffect(() => gate.attach(gl.domElement), [gate, gl]);
  const paused = useRoomOpen();
  const { state: quality, assetsReady } = useQuality(useIslandReady(filesSettled), gate, paused);
  const level = quality.level;
  // Every stage of a change has landed: the controller hears it, and "Cài đặt" shows it as the level in use.
  const landed = useCallback((l: Level) => {
    assetsReady(l);
    publishLevelInUse(l);
  }, [assetsReady]);
  useEffect(() => () => publishLevelInUse(null), []);
  const stages = useLevelStages(level, landed);
  const ratioLevel = stages.ratio;
  useLayoutEffect(() => {
    if (!onPixelRatio || typeof window === 'undefined') return;
    const update = () => {
      const ratio = pixelRatio(ratioLevel, window.devicePixelRatio || 1, size.width, size.height);
      onPixelRatio(ratio);
      setDpr(ratio);
    };
    update();
    // Browser zoom and a move to another monitor change devicePixelRatio and fire resize.
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [ratioLevel, size.width, size.height, onPixelRatio, setDpr]);
  const frame = useMemo(() => (manifest ? homeFrame(manifest) : HOME_FRAME), [manifest]);
  if (!manifest) return null;
  return (
    <>
      <Atmosphere generation={quality.generation} fog={HOME_FOG} />
      <IslandCWorld
        manifest={manifest}
        level={level}
        sceneLevel={stages.scene}
        shadowLevel={stages.shadow}
        generation={quality.generation}
        running={running}
        standins={standins}
        onReady={onReady}
        onFiles={stats ? setFiles : undefined}
        onTextures={stages.onTextures}
      />
      <IslandMonsters />
      {stats && <IslandStatsProbe quality={quality} files={files} paused={paused} changing={stages.isChanging} />}
      <IslandControls frame={frame} avoid={hudRects} />
      {e2eProbeEnabled() && <E2EProbe onRerender={rerender} level={level} />}
    </>
  );
}
