import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { NdcRect } from '../island/camera';
import { Atmosphere, FillLights, SunLight } from '../island/c/IslandCScene';
import { FLAT_SEA, lin } from '../island/c/look';
import { E2EProbe, e2eProbeEnabled } from '../island/E2EProbe';
import { IslandControls, type CameraFocus } from '../island/IslandControls';
import { useUi } from '../state/ui';
import { MINING_CENTRE, MINING_SHADOW_BOX, miningFrame } from './frame';
import { LandContext, type LandState } from './land';
import { MINING_LAYOUT } from './layout';
import { groundHeight, useMiningLand } from './manifest';
import { Sites } from './Sites';
import { MineModelsProvider } from './MineModels';
import { preloadScatter, Scatter, Terrain } from './Terrain';
import { STANDIN_TOPS } from './standins';
import { Workers } from './Workers';

/**
 * The mining island runs at one fixed quality (the quality ladder is not mounted here yet): pixel ratio 1 and the
 * 2048 shadow map of level 3, because its shadow box is 1.5 times the box a 1024 map was chosen for.
 */
export const MINING_DPR = 1;
const MINING_LEVEL = 3;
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
function Land() {
  const { terrain, scatter, pending } = useMiningLand();
  const [drawn, setDrawn] = useState<LandState>('pending');
  const state: LandState = pending ? 'pending' : terrain ? drawn : 'flat';
  useEffect(() => {
    if (terrain && scatter) preloadScatter(scatter);
  }, [terrain, scatter]);
  return (
    <MineModelsProvider>
      {state === 'flat' && <FlatGround />}
      {terrain && <Terrain file={terrain} onState={setDrawn} />}
      {/* Plants stand on the terrain's heights: without it they would float over the flat ground. */}
      {state === 'terrain' && scatter && <Scatter file={scatter} />}
      {/* Until it is known what the island stands on, no mine is drawn: nothing floats, no failure state flashes. */}
      <LandContext.Provider value={state === 'terrain'}>{state !== 'pending' && <Sites />}</LandContext.Provider>
    </MineModelsProvider>
  );
}

/** Everything of the mining island that stands in the world: ground, sea, pier, sites and the working monsters. */
export function MiningWorld() {
  return (
    <>
      <group name="mining-island">
        <Sea />
        <Land />
      </group>
      <Workers />
    </>
  );
}

/**
 * The mining island: its own scene, mounted instead of the home island (one island at a time). It shares the home
 * island's sky, lights, camera controls, signs, monster models and e2e probe; its layout is mining/layout.json.
 * `onDpr` reports its fixed pixel ratio to the Canvas owner, as island C does with its own.
 */
export function MiningScene({ hudRects, onDpr }: { hudRects?: () => NdcRect[]; onDpr?: (dpr: number) => void }) {
  const gl = useThree((s) => s.gl);
  const setDpr = useThree((s) => s.setDpr);
  useLayoutEffect(() => {
    onDpr?.(MINING_DPR);
    setDpr(MINING_DPR);
    gl.shadowMap.needsUpdate = true;
  }, [gl, setDpr, onDpr]);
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
      <Atmosphere />
      <SunLight level={MINING_LEVEL} centre={MINING_CENTRE} box={MINING_SHADOW_BOX} />
      <FillLights centre={MINING_CENTRE} />
      <MiningWorld />
      <IslandControls frame={frame} avoid={hudRects} focus={focus} />
      {e2eProbeEnabled() && <E2EProbe island={MINING_LAYOUT.island} />}
    </>
  );
}
