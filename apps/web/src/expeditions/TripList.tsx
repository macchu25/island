import type { ExpeditionCollectResponse } from '@chemimon/shared';
import { useEffect, useRef, useState } from 'react';
import { useCatalog, useCollectExpedition, useExpeditions } from '../api/queries';
import { formatRemaining } from '../breeding/SessionList';
import { ErrorNote, ResultNote } from '../hud/RunNotes';
import { formatFormula } from '../monsters/formatFormula';
import { useUi } from '../state/ui';
import { Button, StatusLight, TimeIcon } from '../ui';
import { expeditionError } from './errors';

/**
 * Running expedition trips: countdown, then "Nhận". After a collect, a result line shows what came back
 * and which chemicals are new to the Codex. Used in the dock panel and the lab's bottom-left list.
 */
export function TripList({ label = 'Chuyến khai thác' }: { label?: string }) {
  const data = useExpeditions().data;
  const trips = data?.trips ?? [];
  const places = data?.places ?? [];
  const catalog = useCatalog().data;
  const collect = useCollectExpedition();
  // On the mining island a row's title is a button that sends the camera to its mine.
  const onMining = useUi((s) => s.scene === 'mining');
  const focusMine = useUi((s) => s.focusMine);
  const busy = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExpeditionCollectResponse | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const running = trips.filter((t) => t.status === 'running');
  // The collected trip leaves the list: keep the panel up while there is a result or an error to show.
  if (running.length === 0 && !result && !error) return null;
  const fmt = (id: string) => {
    const f = catalog?.chemicals.find((c) => c.id === id)?.formula;
    return f ? formatFormula(f) : id;
  };
  // "Mỏ sắt · Vỉa đen": the place, then the option the trip took (a choice place only).
  const tripTitle = (t: { placeId: string; optionId: string | null }) => {
    const place = places.find((p) => p.id === t.placeId);
    const option = place?.rule?.kind === 'choice' ? place.rule.options.find((o) => o.id === t.optionId) : undefined;
    return `${place?.name ?? t.placeId}${option ? ` · ${option.label}` : ''}`;
  };
  const monsterName = (id: string) => catalog?.monsters.find((m) => m.chemicalId === id)?.displayName ?? fmt(id);
  const doCollect = (id: string) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    collect.mutate(id, {
      onSuccess: (body) => setResult(body),
      onError: (e) => { setResult(null); setError(expeditionError(e)); },
      onSettled: () => { busy.current = false; },
    });
  };
  // One kit row per trip: a status light, "place · formula", the time left after a clock, then "Nhận" when it is back.
  return (
    <section aria-label={label} className="flex flex-col gap-2 font-body text-fg">
      <ul className="flex flex-col gap-2">
        {running.map((t) => {
          const left = new Date(t.readyAt).getTime() - now;
          const ready = left <= 0;
          return (
            <li key={t.id} data-testid="trip" data-state={ready ? 'done' : 'running'}
              className={`hud-panel hud-run pointer-events-auto ${ready ? 'hud-incub--done' : ''}`}>
              <StatusLight tone={ready ? 'ok' : 'standby'} />
              <div className="min-w-0 flex-1 text-sm max-sm:flex max-sm:items-center max-sm:gap-2">
                <p className="break-words font-semibold max-sm:min-w-0 max-sm:flex-1 max-sm:truncate">
                  {onMining ? (
                    <button type="button" className="text-left underline-offset-2 hover:underline" aria-label={`${tripTitle(t)} · ${fmt(t.chemicalId)}: tới mỏ`} onClick={() => focusMine(t.placeId)}>
                      {tripTitle(t)} · {fmt(t.chemicalId)}
                    </button>
                  ) : (
                    <>{tripTitle(t)} · {fmt(t.chemicalId)}</>
                  )}
                </p>
                {!ready && (
                  <p className="mt-0.5 flex shrink-0 items-center gap-1.5 tabular-nums text-fg-soft max-sm:mt-0"><TimeIcon size={18} /><span>{formatRemaining(left)}</span></p>
                )}
              </div>
              {ready && <Button variant="primary" className="shrink-0" disabled={collect.isPending} onClick={() => doCollect(t.id)}>Nhận</Button>}
            </li>
          );
        })}
      </ul>
      {result && (
        <ResultNote testId="trip-result" onHide={() => setResult(null)}>
          <p>Nhận về: {[monsterName(result.returned.chemicalId), ...result.products.map((p) => `+${p.count} ${fmt(p.chemicalId)}`)].join(', ')}</p>
          {result.newDiscoveries.length > 0 && <p>Khám phá mới: {result.newDiscoveries.map(fmt).join(', ')}</p>}
        </ResultNote>
      )}
      {error && <ErrorNote message={error} />}
    </section>
  );
}
