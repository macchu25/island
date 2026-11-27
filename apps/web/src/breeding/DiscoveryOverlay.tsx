import type { CollectResponse } from '@chemimon/shared';
import { Canvas } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useCatalog } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterModel } from '../monsters/MonsterModel';
import { Button, accentVars, isolateLayer, trapTab } from '../ui';

/**
 * What a harvest gave: each product revealed in 3D (its own small canvas, which draws even while a room pauses the
 * island), its name and count, and the "Khám phá mới!" and "Người khám phá đầu tiên!" badges. Shown over the island or
 * over the breeding room, in the breeding room's colours. A modal layer: everything behind is inert and Tab stays in
 * it. "Đóng" (or Escape) closes it; Escape closes only the result, not the room behind it.
 */
export function DiscoveryOverlay({ result, onClose }: { result: CollectResponse; onClose(): void }) {
  const catalog = useCatalog().data;
  const layerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    // Modal: everything behind (the island, its HUD, an open room) is inert while the result is open.
    const release = layerRef.current ? isolateLayer(layerRef.current) : () => {};
    // Focus goes to "Đóng"; on close it goes back to where it was, or, when that control is gone (the harvested
    // incubator), to the room behind, so the keyboard stays inside the open room.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.querySelector('button')?.focus();
    // Capture phase on window: runs before the room's own Escape handler, and stops it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      // Not inert any more first: an inert element cannot take focus.
      release();
      if (opener?.isConnected && opener !== document.body) opener.focus();
      else document.querySelector<HTMLElement>('.room-frame')?.focus();
    };
  }, []);

  return (
    <div ref={layerRef} role="dialog" aria-modal="true" aria-label="Kết quả" style={accentVars('breeding')}
      onKeyDown={(e) => { if (layerRef.current) trapTab(layerRef.current, e); }}
      className="room-accent brd-result fixed inset-0 z-40 flex items-center justify-center overflow-y-auto p-4 font-body text-fg">
      <div className="hud-panel hud-panel--accent brd-result-card">
        <ul className="brd-result-list">
          {result.products.map((p) => {
            const monster = catalog?.monsters.find((m) => m.chemicalId === p.chemicalId);
            const formula = catalog?.chemicals.find((c) => c.id === p.chemicalId)?.formula;
            const label = formula ? formatFormula(formula) : p.chemicalId;
            return (
              <li key={p.chemicalId} data-testid="product" className="brd-result-item">
                <div className="brd-result-stage">
                  {monster && (
                    <Canvas camera={{ position: [0, 1, 3], fov: 40 }}>
                      <ambientLight intensity={0.9} />
                      <directionalLight position={[3, 4, 3]} />
                      <MonsterModel monster={monster} label={label} animation="discover" />
                    </Canvas>
                  )}
                </div>
                <div className="brd-result-name">{monster?.displayName ?? p.chemicalId} ×{p.count}</div>
                {result.newDiscoveries.includes(p.chemicalId) && <div className="brd-badge">Khám phá mới!</div>}
                {result.firstDiscoveries.includes(p.chemicalId) && (
                  <div className="brd-badge brd-badge--first">Người khám phá đầu tiên!</div>
                )}
              </li>
            );
          })}
        </ul>
        <div ref={closeRef} className="brd-result-foot">
          <Button variant="primary" onClick={onClose}>Đóng</Button>
        </div>
      </div>
    </div>
  );
}
