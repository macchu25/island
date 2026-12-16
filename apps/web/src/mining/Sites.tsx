import { useThree, type ThreeEvent } from '@react-three/fiber';
import type { ExpeditionsResponse, ExpeditionView } from '@chemimon/shared';
import { useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { CylinderGeometry, MeshBasicMaterial } from 'three';
import { useExpeditions, useLabs } from '../api/queries';
import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { Sign } from '../island/Sign';
import { useUi } from '../state/ui';
import { LandContext } from './land';
import { MINING_LAYOUT, type Site } from './layout';
import { useMiningManifest } from './manifest';
import { MineModel } from './MineModels';
import { forcedFlagsVersion, forcedMineFlags, recordShownFlags, subscribeForcedFlags } from './probeFlags';
import { mineFlags, signText, siteStatus } from './state';
import { standinOf } from './standins';

type PlaceView = ExpeditionsResponse['places'][number];

// One shared invisible hit volume, as for the home island's buildings.
const HIT_GEO = new CylinderGeometry(1, 1, 1, 12);
const HIT_MAT = new MeshBasicMaterial({ visible: false });
const NO_TRIPS: ExpeditionView[] = [];
const NO_FLAGS: ReadonlySet<string> = new Set();

/** The current time, refreshed every second while `active` (a site with a trip on the way). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return active ? now : Date.now();
}

/** The stand-in shape of a site: behind the yards (towards -z), so it never hides a working monster from the start camera. */
function Shape({ id, r }: { id: string; r: number }) {
  const s = standinOf(id);
  return (
    <mesh name={`shape-${id}`} position={[0, s.h / 2, -0.25 * r]} castShadow receiveShadow>
      {s.shape === 'box' ? <boxGeometry args={[s.w, s.h, s.w * 0.8]} /> : s.shape === 'cone' ? <coneGeometry args={[s.w / 2, s.h, 24]} /> : <cylinderGeometry args={[s.w / 2, s.w / 2, s.h, 20]} />}
      <meshStandardMaterial color={s.color} roughness={0.9} />
    </mesh>
  );
}

/**
 * A mine without a model (yet): the stand-in shape, and on the flat stand-in ground a pale floor disc. On the
 * terrain the ground itself is the site's floor. A loaded model brings its own yards.
 */
function Standin({ id, r }: { id: string; r: number }) {
  const land = useContext(LandContext);
  return (
    <>
      {!land && (
        <mesh name={`floor-${id}`} position={[0, 0.0125, 0]} receiveShadow>
          <cylinderGeometry args={[r, r * 1.03, 0.025, 40]} />
          <meshStandardMaterial color="#8f8a7c" roughness={0.95} />
        </mesh>
      )}
      <Shape id={id} r={r} />
    </>
  );
}

/** Without the terrain the ground is flat at 0: a plain plinth carries a site up to its own height, so nothing floats. */
function Plinth({ id, site }: { id: string; site: Site }) {
  if (site.y <= 0) return <group name={`plinth-${id}`} />;
  return (
    <mesh name={`plinth-${id}`} position={[0, -site.y / 2, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[site.r * 1.02, site.r * 1.06, site.y, 40]} />
      <meshStandardMaterial color="#7d776b" roughness={0.95} />
    </mesh>
  );
}

/** Centre of the crate stack below (1.3 wide, 0.7 deep), measured from the group's origin. */
const CRATE_STACK = { x: 0.35, z: 0.05 };

/** What depends on the place's data and its trips: the sign, the fog of a locked site, the crates of a finished trip, the click. */
function SiteLive({ id, site, place, trips, crates, height }: { id: string; site: Site; place: PlaceView; trips: readonly ExpeditionView[]; crates: { x: number; z: number } | null; height: number | null }) {
  const openMine = useUi((s) => s.openMine);
  const gl = useThree((s) => s.gl);
  const hover = useHoverCursor();
  const mine = trips.filter((t) => t.placeId === id && t.status === 'running');
  // The tick lives here, per site and only while a trip is on the way: the scene and the camera controls never re-render from it.
  const now = useNow(mine.length > 0);
  const status = siteStatus(place, trips, now);
  // The model's own highest point when its file gives one; the stand-in's height otherwise.
  const top = Math.max(2, height ?? standinOf(id).h);
  // The static shadow map is drawn again when the fog or the crates come or go.
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, status.state]);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > CLICK_SLOP_PX) return;
    openMine(id);
  };
  return (
    <>
      {status.state === 'locked' && (
        <mesh name={`fog-${id}`} position={[0, 0.2, 0]} scale={[site.r * 0.95, Math.max(2.5, top * 0.75), site.r * 0.95]} renderOrder={4}>
          <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshBasicMaterial color="#cfd3d6" transparent opacity={0.6} depthWrite={false} />
        </mesh>
      )}
      {status.state === 'ready' && (
        // A model names its own flat spot; beside a stand-in shape the stack is at the left of the site.
        <group name={`crates-${id}`} position={crates ? [crates.x - CRATE_STACK.x, 0, crates.z - CRATE_STACK.z] : [-0.7 * site.r, 0, 0.05 * site.r]}>
          {([[0, 0.3, 0], [0.7, 0.3, 0.1], [0.3, 0.9, 0.05]] as const).map((p, i) => (
            <mesh key={i} position={[p[0], p[1], p[2]]} receiveShadow>
              <boxGeometry args={[0.6, 0.6, 0.6]} />
              <meshStandardMaterial color="#b0803f" roughness={0.85} />
            </mesh>
          ))}
        </group>
      )}
      {/* Hangs below the front rim, like the home island's boards: never covers the monsters in the yard. */}
      <Sign name={`sign-site-${id}`} text={signText(place, status, now)} hang="below" position={[0, 0.1, site.r]} />
      <mesh name={`hit-site-${id}`} geometry={HIT_GEO} material={HIT_MAT} position={[0, top / 2, 0]} scale={[site.r * 0.9, top, site.r * 0.9]} onClick={onClick} {...hover} />
    </>
  );
}

/** Every site of the layout. A site the server did not list (yet) keeps its shape but has no sign and takes no click. Must be inside MineModelsProvider. */
export function Sites() {
  const data = useExpeditions().data;
  const places = data?.places;
  const trips = data?.trips ?? NO_TRIPS;
  const models = useMiningManifest();
  const land = useContext(LandContext);
  const labs = useLabs().data?.items;
  const ownedLabIds = new Set((labs ?? []).filter((l) => l.owned).map((l) => l.id));
  // Re-renders when the e2e probe forces a site's flags.
  useSyncExternalStore(subscribeForcedFlags, forcedFlagsVersion);
  const flagsOf = (id: string): ReadonlySet<string> => {
    const place = places?.find((p) => p.id === id);
    return forcedMineFlags(id) ?? (place ? mineFlags(place, trips, ownedLabIds) : NO_FLAGS);
  };
  const flags = new Map(Object.keys(MINING_LAYOUT.sites).map((id) => [id, flagsOf(id)]));
  const shown = [...flags].map(([id, f]) => `${id}=${[...f].sort().join(',')}`).join(' ');
  // What each site shows, for the e2e probe (`mineFlags(id)`).
  useEffect(() => {
    const ids = shown.split(' ').map((entry) => {
      const [id, list] = entry.split('=') as [string, string];
      recordShownFlags(id, list ? list.split(',') : []);
      return id;
    });
    return () => ids.forEach((id) => recordShownFlags(id, null));
  }, [shown]);
  return (
    <group name="mining-sites">
      {Object.entries(MINING_LAYOUT.sites).map(([id, site]) => {
        const place = places?.find((p) => p.id === id);
        return (
          <group key={id} name={`site-${id}`} position={[site.x, site.y, site.z]}>
            {!land && <Plinth id={id} site={site} />}
            {models[id] ? <MineModel id={id} file={models[id]} flags={flags.get(id)!} fallback={<Standin id={id} r={site.r} />} /> : <Standin id={id} r={site.r} />}
            {place && <SiteLive id={id} site={site} place={place} trips={trips} crates={models[id]?.crates ?? null} height={models[id]?.top ?? null} />}
          </group>
        );
      })}
    </group>
  );
}
