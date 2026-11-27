import { useCatalog, useCodex } from '../api/queries';
import { useUi } from '../state/ui';
import { RoomShell } from '../ui';
import { CODEX_ART } from './codexArt';
import { periodicBlock, periodicLayout } from './periodicLayout';

/**
 * Bảng tuần hoàn: a holo wall display in the data archive (the Codex's room). 118 cells at their places in the table,
 * coloured by block (s, p, d, f) on an opaque dark fill. An element the player owns is a lit button with its monster's
 * colour dot and count, and opens the monster detail over the room; every other cell is a dim plate with its symbol.
 * On a narrow screen the table keeps its cell size and scrolls sideways inside its own frame.
 */
export function PeriodicTable() {
  const catalog = useCatalog().data;
  const codex = useCodex().data;
  const { open, close } = useUi();
  const byZ = new Map((catalog?.chemicals ?? []).filter((c) => c.atomicNumber).map((c) => [c.atomicNumber!, c]));
  const entries = new Map((codex?.entries ?? []).map((e) => [e.chemicalId, e]));
  return (
    <RoomShell name="Bảng tuần hoàn" accent="codex" backdrop={CODEX_ART.backdrop} band={CODEX_ART.band} onClose={close}
      testId="table-backdrop">
      <div className="cdx-table-frame hud-panel">
        <div className="cdx-table-scroll">
          <div className="cdx-table">
            {Object.entries(periodicLayout).map(([z, cell]) => {
              const { row, col, symbol } = cell;
              const chem = byZ.get(Number(z));
              const entry = chem ? entries.get(chem.id) : undefined;
              const monster = chem ? catalog?.monsters.find((m) => m.chemicalId === chem.id) : undefined;
              const live = !!chem && !!monster && !!entry && entry.state === 'owned';
              const style = { gridRow: row, gridColumn: col };
              const block = periodicBlock(cell);
              if (!live) return <div key={z} data-testid="cell" data-block={block} style={style} className="cdx-cell">{symbol}</div>;
              return (
                <button key={z} type="button" data-testid="cell" data-block={block} aria-label={symbol} style={style}
                  onClick={() => open('monster', chem.id)} className="cdx-cell cdx-cell--live">
                  <span aria-hidden="true" className="cdx-dot" style={{ background: monster.color }} />
                  {symbol}
                  <span className="cdx-cell-count">×{entry.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </RoomShell>
  );
}
