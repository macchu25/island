import { useId, useRef } from 'react';
import { useUi } from '../state/ui';
import { useModalLayer } from '../ui';
import { PilotStage } from '../cloud/Pilot';
import { CAT_CARDS, RARITY_LABEL, type CardCat } from './catCards';
import { CatIdle } from './CatIdle';
import './mining.css';

/**
 * The card of one cat of the mining island, opened by a click on the cat. One side tells what the cat is: its
 * rarity, its name, its type and what it does. The other side shows the cat itself in 3D, standing and breathing.
 * A modal layer over the island, which keeps drawing behind it. It wears the island's map skin (wood board, brass
 * rim), as the settings panel does: the mining island is not one of the two science-fiction rooms.
 */
export function CatCard() {
  const kind = useUi((s) => s.catKind);
  const close = useUi((s) => s.close);
  if (!kind) return null;
  return <Card key={kind} kind={kind} onClose={close} />;
}

function Card({ kind, onClose }: { kind: CardCat; onClose(): void }) {
  const card = CAT_CARDS[kind];
  const layerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const onKeyDown = useModalLayer(layerRef, onClose, () => closeRef.current);
  return (
    <div ref={layerRef} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="cat-card" onKeyDown={onKeyDown}
      className="map-ui cat-layer fixed inset-0 z-30 flex p-4 font-body text-fg">
      <div className="cat-card hud-panel" data-rarity={card.rarity}>
        <button ref={closeRef} type="button" aria-label="Đóng" onClick={onClose} className="hud-close mine-card-close">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
          </svg>
        </button>
        <div className="cat-card-info" data-testid="cat-card-info">
          <p className="cat-card-rarity"><span className="sr-only">Độ hiếm: </span>{RARITY_LABEL[card.rarity]}</p>
          <h2 id={titleId} className="mine-card-name">{card.name}</h2>
          <dl className="cat-card-facts">
            <div>
              <dt>Loại mèo</dt>
              <dd>{card.type}</dd>
            </div>
            <div>
              <dt>Chức năng</dt>
              <dd>{card.job}</dd>
            </div>
          </dl>
        </div>
        <div className="cat-card-stage" data-testid="cat-card-stage" aria-hidden="true">
          {kind === 'pilot' ? <PilotStage /> : <CatIdle kind={kind} />}
        </div>
      </div>
    </div>
  );
}
