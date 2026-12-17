import type { CollectResponse } from '@chemimon/shared';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { NeutralToneMapping } from 'three';
import { useMe } from '../api/queries';
import { Hud } from '../hud/Hud';
import { useUi } from '../state/ui';
import { BreedingPanel } from '../breeding/BreedingPanel';
import { DiscoveryOverlay } from '../breeding/DiscoveryOverlay';
import { CodexPanel } from '../codex/CodexPanel';
import { MonsterDetail } from '../codex/MonsterDetail';
import { PeriodicTable } from '../codex/PeriodicTable';
import type { NdcRect } from '../island/camera';
import { initialDpr, IslandView, type Dpr } from '../island/IslandView';
import { PauseBehindRooms } from '../island/PauseBehindRooms';
import { StatsOverlay } from '../island/c/StatsOverlay';
import { statsEnabled } from '../island/c/variant';
import { ExpeditionPanel } from '../expeditions/ExpeditionPanel';
import { MineCard } from '../mining/MineCard';
import { CatCard } from '../mining/CatCard';
import { MiningScene } from '../mining/MiningScene';
import { SailOverlay } from '../mining/SailOverlay';
import { miningEnabled } from '../mining/variant';
import { WorkshopPanel } from '../workshop/WorkshopPanel';
import { MarketPanel } from '../market/MarketPanel';
import { LabsPanel } from '../labs/LabsPanel';
import { SettingsPanel } from '../settings/SettingsPanel';
import { useCloudFlight } from '../cloud/flight';

// One object for the Canvas lifetime; island C sets its own tone mapping while mounted and restores this one.
const GL = { toneMapping: NeutralToneMapping };

export function LabScreen() {
  const me = useMe().data;
  const panel = useUi((s) => s.panel);
  const behind = useUi((s) => s.behind);
  const scene = useUi((s) => s.scene);
  const flight = useCloudFlight();
  const clouds = scene === 'cloud' ? flight.map : undefined;
  const player = me?.player.id;
  const wind = useMemo(() => clouds?.createWindStore(player), [clouds, player]);
  // The monster detail is a card over the panel it was opened from, which stays open (and mounted) under it.
  const room = panel === 'monster' ? behind : panel;
  const [result, setResult] = useState<CollectResponse | null>(null);
  // "Cài đặt": local to the game screen, so it never survives a log-out.
  const [settings, setSettings] = useState(false);
  const openSettings = useCallback(() => setSettings(true), []);
  const closeSettings = useCallback(() => setSettings(false), []);
  const running = (me?.sessions ?? []).some((s) => s.status === 'running');
  const root = useRef<HTMLDivElement>(null);
  // Read once: the island variant is fixed for the page (island C, or `?island=classic`).
  const [search] = useState(() => (typeof window === 'undefined' ? '' : window.location.search));
  // Pixel ratio: classic is a fixed range; island C reports its quality level's ratio (cap and pixel budget).
  // A change never remounts the Canvas.
  const [dpr, setDpr] = useState<Dpr>(() => initialDpr(search));
  // Screen areas the HUD covers, in canvas NDC; the island start view keeps habitats out of them.
  const hudRects = useCallback((): NdcRect[] => {
    const box = root.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return [];
    return [...(root.current?.querySelectorAll('[data-hud]') ?? [])].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        x0: ((r.left - box.left) / box.width) * 2 - 1,
        x1: ((r.right - box.left) / box.width) * 2 - 1,
        y0: 1 - ((r.bottom - box.top) / box.height) * 2,
        y1: 1 - ((r.top - box.top) / box.height) * 2,
      };
    });
  }, []);
  // overflow-clip: the game screen is not a scroll container. A HUD piece that sticks out (an animation frame, a
  // rounding pixel) is clipped instead of giving the page scrollbars, and no focus move can scroll the HUD away.
  return (
    <div ref={root} className="relative h-screen w-screen overflow-clip">
      <Canvas
        data-testid="island"
        shadows
        dpr={dpr}
        // near 1 (the closest zoom is 7 away) doubles depth precision for the island's 0.003-apart surfaces.
        // far 640: past the home island's fog end (574), so the sea fades out fully before it is cut.
        camera={{ position: [0, 30, 30], fov: 45, near: 1, far: 640 }}
        gl={GL}
        onCreated={({ gl }) => {
          // Static scenery and a fixed sun: render the shadow map only when an asset loads.
          gl.shadowMap.autoUpdate = false;
          gl.shadowMap.needsUpdate = true;
        }}
      >
        {clouds && wind ? (
          <clouds.CloudScene onDpr={setDpr} useWind={wind} />
        ) : scene === 'mining' && miningEnabled(search) ? (
          <MiningScene hudRects={hudRects} onDpr={setDpr} />
        ) : (
          <IslandView search={search} running={running} hudRects={hudRects} onDpr={setDpr} />
        )}
        {flight.camera}
        <PauseBehindRooms />
      </Canvas>
      <div inert={flight.busy} className="absolute inset-0 pointer-events-none">
        {clouds && wind ? <clouds.CloudHud useWind={wind} /> : <Hud room={room} onCollected={setResult} onSettings={openSettings} />}
      </div>
      {flight.veil}
      {room === 'codex' && <CodexPanel />}
      {room === 'table' && <PeriodicTable />}
      {room === 'breeding' && <BreedingPanel onCollected={setResult} />}
      {room === 'market' && <MarketPanel />}
      {room === 'expedition' && <ExpeditionPanel />}
      {room === 'workshop' && <WorkshopPanel />}
      {room === 'labs' && <LabsPanel />}
      {panel === 'monster' && <MonsterDetail />}
      {panel === 'mine' && <MineCard />}
      {panel === 'cat' && <CatCard />}
      {/* The trip between the islands; nothing while no trip is under way. */}
      <SailOverlay />
      {result && <DiscoveryOverlay result={result} onClose={() => setResult(null)} />}
      {settings && <SettingsPanel onClose={closeSettings} />}
      {/* Development readout over island C, `?stats=1` (alias `?rehearsal=1`) only. */}
      {statsEnabled(search) && <StatsOverlay />}
    </div>
  );
}
