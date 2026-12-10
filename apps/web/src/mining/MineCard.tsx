import { EXPEDITION_SLOTS, type ExpeditionCollectResponse, type ExpeditionView } from '@chemimon/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { useCollectExpedition } from '../api/queries';
import { formatRemaining } from '../breeding/SessionList';
import { expeditionError } from '../expeditions/errors';
import { dropsText, formatDurationMinSec, RuleLine, TripSetup } from '../expeditions/TripSetup';
import { usePlaceActions } from '../expeditions/usePlaceActions';
import { ErrorNote, ResultNote } from '../hud/RunNotes';
import { formatFormula } from '../monsters/formatFormula';
import { useUi } from '../state/ui';
import { accentVars, Button, StatusLight, TimeIcon, useModalLayer } from '../ui';
import './mining.css';

/**
 * The card of one mine on the mining island: what it gives, its own rule, then the permit button (locked), or this
 * mine's trips and the trip setup (open). A modal layer over the island, which keeps drawing behind it: after a send
 * the card stays open, so the player sees the monster arrive at the mine and the new row in the card.
 */
export function MineCard() {
  const mineId = useUi((s) => s.mineId);
  const close = useUi((s) => s.close);
  const actions = usePlaceActions();
  const place = actions.places.find((p) => p.id === mineId);
  if (!place) return null;
  return <Card key={place.id} place={place} actions={actions} onClose={close} />;
}

type Actions = ReturnType<typeof usePlaceActions>;

function Card({ place, actions, onClose }: { place: Actions['places'][number]; actions: Actions; onClose(): void }) {
  const { trips, owned, catalog, ownedLabIds, labName, busy, status, send, buy } = actions;
  const layerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const onKeyDown = useModalLayer(layerRef, onClose, () => closeRef.current);
  const collect = useCollectExpedition();
  const collecting = useRef(false);
  const [result, setResult] = useState<ExpeditionCollectResponse | null>(null);
  const [collectError, setCollectError] = useState<string | null>(null);

  const running = trips.filter((t) => t.status === 'running');
  const mine = running.filter((t) => t.placeId === place.id);
  // One tick a second while a trip of this mine is on the way: the countdown, and the switch to "Nhận" when it is back.
  const [now, setNow] = useState(() => Date.now());
  const ticking = mine.length > 0;
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  const fmt = (id: string) => {
    const f = catalog?.chemicals.find((c) => c.id === id)?.formula;
    return f ? formatFormula(f) : id;
  };
  const monsterName = (id: string) => catalog?.monsters.find((m) => m.chemicalId === id)?.displayName ?? fmt(id);
  const tripTitle = (t: ExpeditionView) => {
    const option = place.rule.kind === 'choice' ? place.rule.options.find((o) => o.id === t.optionId) : undefined;
    return `${option ? `${option.label} · ` : ''}${fmt(t.chemicalId)}`;
  };
  const doCollect = (id: string) => {
    if (collecting.current) return;
    collecting.current = true;
    setCollectError(null);
    collect.mutate(id, {
      onSuccess: (body) => setResult(body),
      onError: (e) => { setResult(null); setCollectError(expeditionError(e)); },
      onSettled: () => { collecting.current = false; },
    });
  };

  return (
    <div ref={layerRef} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="mine-card" style={accentVars('workshop')} onKeyDown={onKeyDown}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="mine-layer room-accent fixed inset-0 z-30 flex p-4 font-body text-fg">
      <div className="mine-card hud-panel hud-panel--accent">
        <button ref={closeRef} type="button" aria-label="Đóng" onClick={onClose} className="hud-close mine-card-close">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
          </svg>
        </button>
        <h2 id={titleId} className="mine-card-name">{place.name}</h2>
        <p className="text-sm text-fg-soft">
          {place.rule.kind === 'choice'
            ? place.rule.options.map((o) => o.label).join(' / ')
            : `${dropsText(place.drops, catalog)} · ${formatDurationMinSec(place.durationS)} · ${place.fee > 0 ? `phí ${place.fee} Xu` : 'miễn phí'}`}
        </p>
        <RuleLine place={place} />
        {status && <ErrorNote message={status} />}
        {!place.unlocked ? (
          <Button variant="primary" disabled={busy} onClick={() => buy(place.id)}>Mua giấy phép · {place.permitPrice} Xu</Button>
        ) : (
          <>
            {mine.length > 0 && (
              <ul className="flex flex-col gap-2">
                {mine.map((t) => {
                  const left = new Date(t.readyAt).getTime() - now;
                  const ready = left <= 0;
                  return (
                    <li key={t.id} data-testid="mine-trip" data-state={ready ? 'done' : 'running'} className={`hud-panel hud-run ${ready ? 'hud-incub--done' : ''}`}>
                      <StatusLight tone={ready ? 'ok' : 'standby'} />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="break-words font-semibold">{tripTitle(t)}</p>
                        {!ready && <p className="mt-0.5 flex items-center gap-1.5 tabular-nums text-fg-soft"><TimeIcon size={18} /><span>{formatRemaining(left)}</span></p>}
                      </div>
                      {ready && <Button variant="primary" className="shrink-0" disabled={collect.isPending} onClick={() => doCollect(t.id)}>Nhận</Button>}
                    </li>
                  );
                })}
              </ul>
            )}
            {result && (
              <ResultNote testId="trip-result" onHide={() => setResult(null)}>
                <p>Nhận về: {[monsterName(result.returned.chemicalId), ...result.products.map((p) => `+${p.count} ${fmt(p.chemicalId)}`)].join(', ')}</p>
                {result.newDiscoveries.length > 0 && <p>Khám phá mới: {result.newDiscoveries.map(fmt).join(', ')}</p>}
              </ResultNote>
            )}
            {collectError && <ErrorNote message={collectError} />}
            {running.length < EXPEDITION_SLOTS ? (
              <TripSetup place={place} owned={owned} catalog={catalog} ownedLabIds={ownedLabIds} labName={labName} busy={busy}
                onSend={(chemicalId, optionId) => send(place.id, chemicalId, optionId)} />
            ) : (
              <p className="text-sm text-fg-soft">Cả {EXPEDITION_SLOTS} ô chuyến đang bận.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
