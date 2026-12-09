import type { CatalogResponse, Place } from '@chemimon/shared';
import { dropsText, formatDurationMinSec, RuleLine, TripSetup, type OwnedMonster } from './TripSetup';

export type { OwnedMonster } from './TripSetup';

/** One place: what it gives, its own rule, and either "Gửi quái" (which opens the trip setup) or the permit button. */
export function PlaceCard({ place, unlocked, picking, owned, catalog, ownedLabIds, labName, busy, onPick, onTogglePicker, onBuyPermit }: {
  place: Place;
  unlocked: boolean;
  picking: boolean;
  owned: OwnedMonster[];
  catalog: CatalogResponse | undefined;
  ownedLabIds: ReadonlySet<string>;
  labName(id: string): string;
  busy: boolean;
  onPick(chemicalId: string, optionId: string | undefined): void;
  onTogglePicker(): void;
  onBuyPermit(): void;
}) {
  return (
    <div data-testid="place" className="flex flex-col gap-2 rounded-lg bg-white/5 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-40 flex-1">
          <span className="block font-bold">{place.name}</span>
          <span className="text-xs opacity-80">
            {place.rule.kind === 'choice'
              ? place.rule.options.map((o) => o.label).join(' / ')
              : `${dropsText(place.drops, catalog)} · ${formatDurationMinSec(place.durationS)} · ${place.fee > 0 ? `phí ${place.fee} Xu` : 'miễn phí'}`}
          </span>
        </span>
        {unlocked ? (
          <button type="button" onClick={onTogglePicker} aria-expanded={picking}
            className="rounded bg-emerald-600 px-3 py-1 font-bold">Gửi quái</button>
        ) : (
          <button type="button" disabled={busy} onClick={onBuyPermit}
            className="rounded bg-amber-600 px-3 py-1 font-bold disabled:opacity-50">Mua giấy phép · {place.permitPrice} Xu</button>
        )}
      </div>
      <RuleLine place={place} />
      {unlocked && picking && (
        <TripSetup place={place} owned={owned} catalog={catalog} ownedLabIds={ownedLabIds} labName={labName} busy={busy} onSend={onPick} />
      )}
    </div>
  );
}
