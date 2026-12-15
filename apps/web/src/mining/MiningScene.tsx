import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { NdcRect } from '../island/camera';
import { Atmosphere, FillLights, SunLight } from '../island/c/IslandCScene';
import { FLAT_SEA, lin } from '../island/c/look';
import { PointerGate } from '../island/c/pointer';
import { pixelRatio, type Level } from '../island/c/quality';
import { publishLevelInUse } from '../island/c/qualityPref';
import { useIslandReady, useQuality, type QualityEnv } from '../island/c/useQuality';
import { E2EProbe, e2eProbeEnabled } from '../island/E2EProbe';
import { IslandControls, type CameraFocus } from '../island/IslandControls';
import { useUi } from '../state/ui';
import { useRoomOpen } from '../ui/roomPresence';
import { MINING_CENTRE, MINING_SHADOW_BOX, miningFrame, miningShadowMap } from './frame';
import { LandContext, type LandState } from './land';
import { MINING_LAYOUT } from './layout';
import { groundHeight, useMiningLand } from './manifest';
import { Sites } from './Sites';
import { MineModelsProvider } from './MineModels';
import { MiningCats, preloadCats } from './MiningCats';
import { miningQualityEnv } from './quality';
import { preloadScatter, Scatter, Terrain } from './Terrain';
import { STANDIN_TOPS } from './standins';
import { Workers } from './Workers';

const FRAME = miningFrame(MINING_LAYOUT, STANDIN_TOPS);

/** The flat sea of the home island. */
function Sea() {
  const { cx, cz } = MINING_LAYOUT.island;
  const sea = useMemo(() => lin(FLAT_SEA.color), []);
  return (
    <mesh name="sea" rotation={[-Math.PI / 2, 0, 0]} position={[cx, FLAT_SEA.y, cz]}>
      <circleGeometry args={[FLAT_SEA.radius, FLAT_SEA.segments]} />
      <meshBasicMaterial name="flat-sea" color={sea} fog />
    </mesh>
  );
}

/**
 * The ground when the terrain file is not drawn (not listed, still loading, failed): a flat rock-and-sand ellipse at
 * height 0 and a plank pier. The terrain file brings its own timber pier.
 */
function FlatGround() {
  const { cx, cz, rx, rz } = MINING_LAYOUT.island;
  const { pier } = MINING_LAYOUT;
  return (
    <>
      <group name="plank-pier" position={[pier.x, pier.y, pier.z]}>
        <mesh position={[0, 0.1, pier.r]} castShadow receiveShadow>
          <boxGeometry args={[2, 0.2, pier.r * 2]} />
          <meshStandardMaterial color="#7a5a3a" roughness={0.9} />
        </mesh>
      </group>
      <group name="mining-ground">
        <mesh position={[cx, -0.6, cz]} scale={[rx, 1, rz]} receiveShadow>
          <cylinderGeometry args={[1, 1.04, 1.2, 64]} />
          <meshStandardMaterial color="#7d776b" roughness={0.95} />
        </mesh>
        <mesh position={[cx, -0.75, cz]} scale={[rx + 1.6, 1, rz + 1.6]} receiveShadow>
          <cylinderGeometry args={[1, 1.03, 1.2, 64]} />
          <meshStandardMaterial color="#d9c9a0" roughness={1} />
        </mesh>
      </group>
    </>
  );
}

/**
 * The ground and the sites. A component of its own: its state (what the island stands on) and the manifest query
 * re-render only this part, never the working monsters beside it.
 */
function Land({ level, onSettled }: { level: Level; onSettled?: () => void }) {
  const { terrain, scatter, pending } = useMiningLand();
  const [drawn, setDrawn] = useState<LandState>('pending');
  const state: LandState = pending ? 'pending' : terrain ? drawn : 'flat';
  useEffect(() => {
    if (state !== 'pending') onSettled?.();
  }, [state, onSettled]);
  useEffect(() => {
    if (terrain && scatter) preloadScatter(scatter);
    if (terrain && terrain.walk.length >= 2) preloadCats();
  }, [terrain, scatter]);
  return (
    <MineModelsProvider>
      {state === 'flat' && <FlatGround />}
      {terrain && <Terrain file={terrain} onState={setDrawn} />}
      {/* Plants stand on the terrain's heights: without it they would float over the flat ground. */}
      {state === 'terrain' && scatter && <Scatter file={scatter} level={level} />}
      {/* The cats walk on the terrain's heights too. */}
      {state === 'terrain' && terrain && <MiningCats points={terrain.walk} />}
      {/* Until it is known what the island stands on, no mine is drawn: nothing floats, no failure state flashes. */}
      <LandContext.Provider value={state === 'terrain'}>{state !== 'pending' && <Sites />}</LandContext.Provider>
    </MineModelsProvider>
  );
}

/**
 * Everything of the mining island that stands in the world: ground, sea, pier, sites and the working monsters.
 * `level` is the quality level (the share of plants drawn); `onSettled` is called once it is known what the island
 * stands on (the terrain is drawn, or the flat ground stands in for it).
 */
export function MiningWorld({ level = 4, onSettled }: { level?: Level; onSettled?: () => void }) {
  return (
    <>
      <group name="mining-island">
        <Sea />
        <Land level={level} onSettled={onSettled} />
      </group>
      <Workers />
    </>
  );
}

/** The sun of the mining island: the home island's sun over the mining box, with the mining shadow map of the level. */
export function MiningSun({ level, generation = 0 }: { level: Level; generation?: number }) {
  const gl = useThree((s) => s.gl);
  const mapSize = miningShadowMap(level, gl.capabilities?.maxTextureSize ?? 4096);
  return <SunLight level={level} generation={generation} centre={MINING_CENTRE} box={MINING_SHADOW_BOX} mapSize={mapSize} />;
}

/**
 * Sets the canvas pixel ratio of the level (its cap and pixel budget for the canvas size, never above the screen's
 * own) and reports it to the Canvas owner, as island C does. Recomputed on resize: browser zoom and a move to
 * another monitor change devicePixelRatio and fire resize.
 */
export function MiningRatio({ level, onDpr }: { level: Level; onDpr?: (dpr: number) => void }) {
  const size = useThree((s) => s.size);
  const setDpr = useThree((s) => s.setDpr);
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => {
      const ratio = pixelRatio(level, window.devicePixelRatio || 1, size.width, size.height);
      onDpr?.(ratio);
      setDpr(ratio);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [level, size.width, size.height, onDpr, setDpr]);
  return null;
}

/**
 * The mining island: its own scene, mounted instead of the home island (one island at a time). It shares the home
 * island's sky, lights, camera controls, signs, monster models and e2e probe; its layout is mining/layout.json.
 * The home island's quality controller runs here too (useQuality: the same measurement), with the mining island's
 * own stored level (mining/quality.ts; `quality` replaces the controller's surroundings in tests).
 * The level sets the canvas pixel ratio (reported through `onDpr`), the shadow map size and the share of plants
 * drawn; the texture set is always the full one (MineModels), so no stage waits for textures and a level change
 * lands in one commit, when the controller's pointer gate is quiet.
 */
export function MiningScene({ hudRects, onDpr, quality: qualityEnv }: { hudRects?: () => NdcRect[]; onDpr?: (dpr: number) => void; quality?: QualityEnv }) {
  const gl = useThree((s) => s.gl);
  const [gate] = useState(() => new PointerGate());
  useEffect(() => gate.attach(gl.domElement), [gate, gl]);
  const [settled, setSettled] = useState(false);
  const onSettled = useCallback(() => setSettled(true), []);
  const [env] = useState(() => qualityEnv ?? miningQualityEnv());
  const { state: quality, assetsReady } = useQuality(useIslandReady(settled), gate, useRoomOpen(), env);
  const level = quality.level;
  // Nothing of a level waits for a download here: the level is in place at its commit. The controller hears it,
  // and "Cài đặt" shows it as the level in use.
  useLayoutEffect(() => {
    assetsReady(level);
    publishLevelInUse(level);
    gl.shadowMap.needsUpdate = true;
  }, [level, assetsReady, gl, quality.generation]);
  useEffect(() => () => publishLevelInUse(null), []);
  // The camera's target rests on the terrain's heights (a coarse grid in the manifest); 0 without them.
  const heights = useMiningLand().terrain?.heights ?? null;
  const frame = useMemo(() => ({ ...FRAME, groundY: groundHeight(heights) }), [heights]);
  const request = useUi((s) => s.focus);
  const focus = useMemo<CameraFocus | null>(() => {
    const site = request ? MINING_LAYOUT.sites[request.placeId] : undefined;
    return request && site ? { x: site.x, z: site.z, key: request.key, keepDistance: !request.zoom } : null;
  }, [request]);
  return (
    <>
      <Atmosphere generation={quality.generation} />
      <MiningSun level={level} generation={quality.generation} />
      <MiningRatio level={level} onDpr={onDpr} />
      <FillLights centre={MINING_CENTRE} />
      <MiningWorld level={level} onSettled={onSettled} />
      <IslandControls frame={frame} avoid={hudRects} focus={focus} />
      {e2eProbeEnabled() && <E2EProbe island={MINING_LAYOUT.island} level={level} />}
    </>
  );
}
