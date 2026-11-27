import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import type { Owned } from './BreedingMachine';

/** Size of a monster's picture on a tray card, px. */
const THUMB = 56;

/**
 * The tray of owned monsters, in catalog order: one compact card per species with its picture (static), name, formula
 * and count. Tapping a card puts it in the machine (the panel's rules); a picked card is pressed, lit and shows the pod
 * it sits in ("A" or "B"). The cards scroll inside the tray.
 * The card pictures load eagerly, not lazily: the tray is its own scroller, and a lazy picture clipped by it may never
 * load (island.spec.ts waits for all 46 tray pictures). 46 small thumbs; the pods and incubators load theirs lazily.
 */
export function MonsterTray({ owned, podOf, onPick }: {
  owned: Owned[];
  /** The pod a species sits in, if any. */
  podOf(id: string): 'A' | 'B' | null;
  onPick(id: string): void;
}) {
  return (
    <section aria-label="Quái của bạn" className="brd-tray hud-panel">
      <h3 className="brd-tray-head">Quái của bạn ({owned.length})</h3>
      {owned.length === 0 ? (
        <p className="brd-tray-empty">Bạn chưa có quái nào. Dùng Máy chiết nguyên tố để nhận quái.</p>
      ) : (
        <div className="brd-tray-grid">
          {owned.map((o) => {
            const pod = podOf(o.id);
            return (
              <button key={o.id} type="button" data-testid={`pick-${o.id}`} aria-pressed={pod !== null}
                aria-label={`${o.name} ${formatFormula(o.formula)}, có ${o.count}`} onClick={() => onPick(o.id)}
                className="brd-card">
                <span className="brd-card-count">×{o.count}</span>
                {pod && <span aria-hidden="true" className="brd-card-pod">{pod}</span>}
                <MonsterThumb assetKey={o.assetKey} color={o.color} formula={o.formula} size={THUMB} />
                <span className="brd-card-name">{o.name}</span>
                <span className="brd-card-formula">{formatFormula(o.formula)}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
