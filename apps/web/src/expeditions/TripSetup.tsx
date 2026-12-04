import { tripBase, tripPlan, type CatalogResponse, type Place } from '@chemimon/shared';
import { useState } from 'react';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';

export interface OwnedMonster {
  id: string;
  name: string;
  formula: string;
  color: string;
  assetKey: string;
  count: number;
}

const RULE_KIND: Record<Place['rule']['kind'], string> = {
  none: 'Không luật',
  choice: 'Chọn chuyến',
  lab: 'Theo thiết bị',
  sender: 'Theo quái',
  gate: 'Chỉ nhận',
};

export const formatDurationMinSec = (s: number) => (s % 60 === 0 ? `${s / 60} phút` : `${Math.floor(s / 60)} phút ${s % 60} giây`);
const feeText = (fee: number) => (fee > 0 ? `phí ${fee} Xu` : 'miễn phí');

/** "4×SiO₂, 2×Fe": drops with real formulas from the catalog. */
export function dropsText(list: readonly { chemicalId: string; count: number }[], catalog: CatalogResponse | undefined): string {
  return list.map((d) => {
    const f = catalog?.chemicals.find((c) => c.id === d.chemicalId)?.formula;
    return `${d.count}×${f ? formatFormula(f) : d.chemicalId}`;
  }).join(', ');
}

/** The place's own rule: its kind, the rule in one sentence and the real-world reason. Nothing when the data has no text. */
export function RuleLine({ place }: { place: Place }) {
  if (!place.ruleText && !place.reason) return null;
  return (
    <p data-testid={`rule-${place.id}`} className="text-xs">
      <b className="mr-1 rounded bg-white/15 px-1.5 py-0.5">{RULE_KIND[place.rule.kind]}</b>
      <span className="font-semibold">{place.ruleText}</span>
      {place.reason && <span className="ml-1 opacity-70">{place.reason}</span>}
    </p>
  );
}

/**
 * Setting up one trip to a place: its options (a choice place), what an owned lab changes, and the monster tray with
 * the exact result per monster. Every number shown comes from the shared trip calculation the server also uses.
 * Self-contained: the dock panel hosts it today, the mining island's mine card hosts the same block.
 */
export function TripSetup({ place, owned, catalog, ownedLabIds, labName, busy, onSend }: {
  place: Place;
  owned: OwnedMonster[];
  catalog: CatalogResponse | undefined;
  ownedLabIds: ReadonlySet<string>;
  labName(id: string): string;
  busy: boolean;
  onSend(chemicalId: string, optionId: string | undefined): void;
}) {
  const { rule } = place;
  const [chosen, setChosen] = useState<string | undefined>(rule.kind === 'choice' ? rule.options[0]!.id : undefined);
  // An option that left the data (content reload) falls back to the first one.
  const optionId = rule.kind === 'choice' ? (rule.options.find((o) => o.id === chosen) ?? rule.options[0]!).id : undefined;
  const base = tripBase(place, optionId, ownedLabIds);
  if (base === 'UNKNOWN') return null;
  return (
    <div className="flex flex-col gap-2">
      {rule.kind === 'choice' && (
        <div role="group" aria-label="Phương án" className="flex flex-wrap gap-2">
          {rule.options.map((o) => (
            <button key={o.id} type="button" data-testid={`option-${o.id}`} aria-pressed={o.id === optionId} onClick={() => setChosen(o.id)}
              className={`rounded-lg px-3 py-1 text-left text-xs ${o.id === optionId ? 'bg-emerald-700 font-bold' : 'bg-white/10 hover:bg-white/20'}`}>
              <span className="block text-sm">{o.label}</span>
              {dropsText(o.drops, catalog)} · {formatDurationMinSec(o.durationS)} · {feeText(o.fee)}
            </button>
          ))}
        </div>
      )}
      {rule.kind === 'lab' && (
        <p data-testid="lab-hint" className={`text-xs ${base.labApplied ? 'text-emerald-300' : 'opacity-80'}`}>
          {base.labApplied ? `Đang dùng ${labName(rule.labId)}.` : `Có ${labName(rule.labId)} sẽ mang về nhiều hơn.`}
        </p>
      )}
      <p data-testid="trip-summary" className="text-xs opacity-80">
        Chuyến này: {dropsText(base.drops, catalog)} · {formatDurationMinSec(base.durationS)} · {feeText(base.fee)}
      </p>
      {owned.length === 0 ? <p className="text-sm opacity-80">Bạn chưa có quái nào để gửi.</p> : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
          {owned.map((o) => {
            const chem = catalog?.chemicals.find((c) => c.id === o.id);
            const plan = chem ? tripPlan(place, chem, optionId, ownedLabIds) : null;
            const refused = plan !== null && !plan.ok;
            return (
              <button key={o.id} type="button" data-testid={`pick-${o.id}`} disabled={busy || refused} aria-disabled={busy || refused}
                aria-label={`${o.name} ${formatFormula(o.formula)}, có ${o.count}${refused ? `. ${place.ruleText}` : ''}`}
                onClick={() => onSend(o.id, optionId)}
                className="relative flex flex-col items-center rounded-lg bg-white/5 p-1 hover:bg-white/15 disabled:opacity-50 disabled:hover:bg-white/5">
                <span className="absolute right-1 top-0.5 text-xs font-bold">×{o.count}</span>
                <MonsterThumb assetKey={o.assetKey} color={o.color} formula={o.formula} size={64} />
                <span className="w-full truncate text-xs font-bold">{o.name}</span>
                {refused ? <span className="text-xs text-amber-300">{place.ruleText}</span> : (
                  <span className="text-xs">{dropsText(plan?.ok ? plan.drops : base.drops, catalog)}{plan?.ok && plan.bonus && <b className="ml-1 text-emerald-300">+50%</b>}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
