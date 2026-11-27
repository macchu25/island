import type { CollectResponse } from '@chemimon/shared';
import { useCallback, useRef, useState } from 'react';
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
import { IslandScene } from '../island/IslandScene';
import { PauseBehindRooms } from '../island/PauseBehindRooms';
import { ExpeditionPanel } from '../expeditions/ExpeditionPanel';
import { WorkshopPanel } from '../workshop/WorkshopPanel';
import { MarketPanel } from '../market/MarketPanel';
import { LabsPanel } from '../labs/LabsPanel';

export function LabScreen() {
  const me = useMe().data;
  const panel = useUi((s) => s.panel);
  const behind = useUi((s) => s.behind);
  // The monster detail is a card over the panel it was opened from, which stays open (and mounted) under it.
  const room = panel === 'monster' ? behind : panel;
  const [result, setResult] = useState<CollectResponse | null>(null);
  const running = (me?.sessions ?? []).some((s) => s.status === 'running');
  const root = useRef<HTMLDivElement>(null);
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
  return (
    <div ref={root} className="relative h-screen w-screen">
      <Canvas
        data-testid="island"
        shadows
        dpr={[1, 1.75]}
        // near 1 (the closest zoom is 7 away) doubles depth precision for the island's 0.003-apart surfaces.
        camera={{ position: [0, 30, 30], fov: 45, near: 1, far: 400 }}
        gl={{ toneMapping: NeutralToneMapping }}
        onCreated={({ gl }) => {
          // Static scenery and a fixed sun: render the shadow map only when an asset loads.
          gl.shadowMap.autoUpdate = false;
          gl.shadowMap.needsUpdate = true;
        }}
      >
        <IslandScene running={running} hudRects={hudRects} />
        {/* Once per canvas, beside the scene: the island stops drawing under a room, whichever scene is shown. */}
        <PauseBehindRooms />
      </Canvas>
      <Hud room={room} onCollected={setResult} />
      {room === 'codex' && <CodexPanel />}
      {room === 'table' && <PeriodicTable />}
      {room === 'breeding' && <BreedingPanel onCollected={setResult} />}
      {room === 'market' && <MarketPanel />}
      {room === 'expedition' && <ExpeditionPanel />}
      {room === 'workshop' && <WorkshopPanel />}
      {room === 'labs' && <LabsPanel />}
      {panel === 'monster' && <MonsterDetail />}
      {result && <DiscoveryOverlay result={result} onClose={() => setResult(null)} />}
    </div>
  );
}
