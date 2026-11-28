import { parseFormula } from '@chemimon/chem-engine';
import { useState } from 'react';
import { useCatalog, useCodex } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { useUi } from '../state/ui';
import { Button, HexFrame, OptionChip, RoomShell, Silhouette } from '../ui';
import { CODEX_ART } from './codexArt';

type Filter = 'all' | 'element' | 'compound';
const FILTERS: [Filter, string][] = [['all', 'Tất cả'], ['element', 'Nguyên tố'], ['compound', 'Hợp chất']];
/** Size of a monster's picture in a card's hex frame, px. */
const THUMB = 52;

/**
 * The Codex: a room in the data archive (shared with the periodic table), with an index card per chemical in catalog
 * order. A known chemical shows its monster's static picture in a hex frame, its name, formula and count, and "Xem"
 * opens the monster detail over the room. An unknown one shows a dark silhouette and "???" (a compound also its
 * elements; an element nothing, as its symbol would name it). Pictures load lazily: 46 cards, most below the fold.
 * The room's heading is a direct child of its frame: tests find the Codex from its heading.
 */
export function CodexPanel() {
  const catalog = useCatalog().data;
  const codex = useCodex().data;
  const close = useUi((s) => s.close);
  const open = useUi((s) => s.open);
  const [filter, setFilter] = useState<Filter>('all');
  const chems = new Map((catalog?.chemicals ?? []).map((c) => [c.id, c]));
  const cards = (codex?.entries ?? []).flatMap((entry) => {
    const chem = chems.get(entry.chemicalId);
    return chem && (filter === 'all' || chem.kind === filter) ? [{ entry, chem }] : [];
  });
  return (
    <RoomShell name="Codex" accent="codex" backdrop={CODEX_ART.backdrop} band={CODEX_ART.band} onClose={close}
      testId="codex-backdrop" headingInFrame>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([f, label]) => (
          <OptionChip key={f} pressed={filter === f} onClick={() => setFilter(f)}>{label}</OptionChip>
        ))}
      </div>
      <div className="cdx-grid">
        {cards.map(({ entry, chem }) => {
          const monster = catalog?.monsters.find((m) => m.chemicalId === chem.id);
          return entry.state === 'unknown' ? (
            <div key={chem.id} className="cdx-card hud-panel hud-panel--muted">
              <HexFrame tone="muted">
                {/* A plain picture, never the thumb's text fallback: that would print the formula. */}
                {monster && (
                  <Silhouette>
                    <img src={`/assets/monsters/thumbs/${monster.assetKey}.png`} alt="" width={THUMB} height={THUMB}
                      loading="lazy" decoding="async" draggable={false} style={{ width: THUMB, height: THUMB }} />
                  </Silhouette>
                )}
              </HexFrame>
              <p className="cdx-unknown">???</p>
              {/* An unknown compound hints at its elements. An unknown element shows nothing: its symbol would name it. */}
              {chem.kind === 'compound' && (
                <div className="cdx-syms">
                  {Object.keys(parseFormula(chem.formula)).map((sym) => <span key={sym} className="cdx-sym">{sym}</span>)}
                </div>
              )}
            </div>
          ) : (
            <div key={chem.id} className="cdx-card hud-panel">
              <HexFrame>
                {monster && <MonsterThumb assetKey={monster.assetKey} color={monster.color} formula={chem.formula} size={THUMB} loading="lazy" decoding="async" />}
              </HexFrame>
              <p className="cdx-name">{chem.name}</p>
              <p className="cdx-formula">{formatFormula(chem.formula)}</p>
              {(entry.state === 'owned' || entry.count > 0) && <p className="cdx-count">×{entry.count}</p>}
              {/* Mined but never bred: compound quests do not count it yet. */}
              {entry.state === 'discovered' && !entry.bred && <p className="cdx-note">chưa lai tạo</p>}
              {entry.firstDiscoverer && <p className="cdx-by">Khám phá bởi {entry.firstDiscoverer.displayName}</p>}
              {monster && <Button variant="ghost" className="cdx-open" onClick={() => open('monster', chem.id)}>Xem</Button>}
            </div>
          );
        })}
      </div>
    </RoomShell>
  );
}
