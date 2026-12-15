import { CatIdle } from './CatIdle';
import type { CatKind } from './catRig';
import './roomCat.css';

/**
 * A cat that keeps a room: it stands on a lit pedestal, facing the player, breathing and looking from side to
 * side (CatIdle draws it in 3D with the game's own pose code). Decoration: nothing in it takes a click or the
 * keyboard. The room places and sizes the box by `className`; the box keeps its own proportions.
 */
export function RoomCat({ kind, className = '' }: { kind: CatKind; className?: string }) {
  return (
    <div aria-hidden="true" data-testid={`room-cat-${kind}`} className={`room-cat ${className}`}>
      <span className="room-cat-beam" />
      <span className="room-cat-disc" />
      <div className="room-cat-stage">
        <CatIdle kind={kind} face={0} />
      </div>
      <span className="room-cat-lip" />
    </div>
  );
}
