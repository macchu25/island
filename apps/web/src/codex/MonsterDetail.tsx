import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useId, useRef, type ReactNode } from 'react';
import { NeutralToneMapping } from 'three';
import { useCatalog, useCodex } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterModel } from '../monsters/MonsterModel';
import { useUi } from '../state/ui';
import { LocalEnvironment } from '../three/LocalEnvironment';
import { accentVars, useModalLayer } from '../ui';

/**
 * The monster detail: a floating card over whatever it was opened from (the Codex, the periodic table or the island),
 * with no backdrop of its own, in the archive's colours. Its own small 3D canvas shows the model (it draws even while a
 * room pauses the island). A modal layer: everything behind is inert, Tab stays in the card, focus starts on "Đóng" and
 * goes back to the opener; "Đóng" or Escape closes only the card, and the room under it stays open.
 */
export function MonsterDetail() {
  const id = useUi((s) => s.selectedChemicalId);
  const close = useUi((s) => s.close);
  const catalog = useCatalog().data;
  const codex = useCodex().data;
  const chem = catalog?.chemicals.find((c) => c.id === id);
  const monster = catalog?.monsters.find((m) => m.chemicalId === id);
  const first = codex?.entries.find((e) => e.chemicalId === id)?.firstDiscoverer;
  if (!chem || !monster) return null;
  return (
    <DetailLayer onClose={close}>
      {(titleId) => (
        <>
          <div className="hud-stage cdx-stage">
            <Canvas camera={{ position: [0, 1.1, 3.2], fov: 45 }} gl={{ toneMapping: NeutralToneMapping }}>
              {/* Same light recipe as the island so .glb (Principled) materials look the same in both views. */}
              <hemisphereLight args={['#e6f4ff', '#7c9a5c', 1.1]} />
              <directionalLight position={[3, 5, 2]} intensity={1.6} />
              <LocalEnvironment />
              <MonsterModel monster={monster} />
              <OrbitControls enablePan={false} target={[0, 0.5, 0]} />
            </Canvas>
          </div>
          <h2 id={titleId} className="cdx-detail-name">{monster.displayName}</h2>
          <p className="cdx-detail-formula">{formatFormula(chem.formula)} · {chem.name}</p>
          <p className="cdx-detail-blurb">{monster.blurb}</p>
          <p className="cdx-detail-meta">Độ hiếm: {monster.rarity}</p>
          {first && <p className="cdx-detail-meta">Khám phá bởi {first.displayName}</p>}
        </>
      )}
    </DetailLayer>
  );
}

/** The modal layer and the card frame. The heading, "Đóng" and the texts are all direct children of the card. */
function DetailLayer({ onClose, children }: { onClose(): void; children: (titleId: string) => ReactNode }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const onKeyDown = useModalLayer(layerRef, onClose, () => closeRef.current);
  return (
    <div ref={layerRef} role="dialog" aria-modal="true" aria-labelledby={titleId} style={accentVars('codex')} onKeyDown={onKeyDown}
      className="room-accent fixed inset-0 z-30 flex overflow-y-auto p-4 font-body text-fg">
      <div className="cdx-detail hud-panel hud-panel--accent">
        <button ref={closeRef} type="button" aria-label="Đóng" onClick={onClose} className="hud-close cdx-detail-close">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
          </svg>
        </button>
        {children(titleId)}
      </div>
    </div>
  );
}
