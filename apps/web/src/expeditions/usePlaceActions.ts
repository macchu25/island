import type { CatalogResponse, ExpeditionsResponse, ExpeditionView } from '@chemimon/shared';
import { useRef, useState } from 'react';
import { useBuyPermit, useCatalog, useExpeditions, useLabs, useMe, useStartExpedition } from '../api/queries';
import { expeditionError } from './errors';
import type { OwnedMonster } from './TripSetup';

const NO_PLACES: ExpeditionsResponse['places'] = [];
const NO_TRIPS: ExpeditionView[] = [];

export interface PlaceActions {
  places: ExpeditionsResponse['places'];
  trips: ExpeditionView[];
  /** The player's monsters (count > 0), for the tray. */
  owned: OwnedMonster[];
  catalog: CatalogResponse | undefined;
  ownedLabIds: ReadonlySet<string>;
  labName(id: string): string;
  /** A send or a permit purchase is on its way. */
  busy: boolean;
  /** The message of the last refused send or purchase (Vietnamese), cleared by the next one. */
  status: string | null;
  send(placeId: string, chemicalId: string, optionId: string | undefined, onSent?: () => void): void;
  buy(placeId: string): void;
}

/**
 * Everything a place needs to send a monster or buy its permit: the data, the player's monsters and labs, and the two
 * actions with one request in flight at a time. Shared by the dock's list panel and the mining island's mine card.
 */
export function usePlaceActions(): PlaceActions {
  const me = useMe().data;
  const catalog = useCatalog().data;
  const expeditions = useExpeditions().data;
  const labs = useLabs().data?.items ?? [];
  const ownedLabIds = new Set(labs.filter((l) => l.owned).map((l) => l.id));
  const labName = (id: string) => labs.find((l) => l.id === id)?.name ?? id;
  const start = useStartExpedition();
  const permit = useBuyPermit();
  const inFlight = useRef(false);
  const [status, setStatus] = useState<string | null>(null);

  const counts = new Map((me?.inventory ?? []).filter((s) => s.count > 0).map((s) => [s.chemicalId, s.count]));
  const owned: OwnedMonster[] = (catalog?.monsters ?? []).filter((m) => counts.has(m.chemicalId)).map((m) => ({
    id: m.chemicalId,
    name: m.displayName,
    formula: catalog?.chemicals.find((c) => c.id === m.chemicalId)?.formula ?? m.chemicalId,
    color: m.color,
    assetKey: m.assetKey,
    count: counts.get(m.chemicalId)!,
  }));

  const run = (fn: (done: () => void) => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(null);
    fn(() => { inFlight.current = false; });
  };
  const send: PlaceActions['send'] = (placeId, chemicalId, optionId, onSent) => run((done) =>
    start.mutate({ placeId, chemicalId, optionId }, {
      onSuccess: () => onSent?.(),
      onError: (e) => setStatus(expeditionError(e)),
      onSettled: done,
    }));
  const buy = (placeId: string) => run((done) =>
    permit.mutate({ placeId }, { onError: (e) => setStatus(expeditionError(e)), onSettled: done }));

  return {
    places: expeditions?.places ?? NO_PLACES,
    trips: expeditions?.trips ?? NO_TRIPS,
    owned, catalog, ownedLabIds, labName,
    busy: start.isPending || permit.isPending,
    status, send, buy,
  };
}
