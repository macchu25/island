import { useEffect, useState } from 'react';
import { useUi } from '../state/ui';
import { PlaceCard } from './PlaceCard';
import { TripList } from './TripList';
import { usePlaceActions } from './usePlaceActions';

/** The dock: opened by clicking the dock building (or the header button). Sends monsters to places, buys permits, collects trips. */
export function ExpeditionPanel() {
  const { places, owned, catalog, ownedLabIds, labName, busy, status, send, buy } = usePlaceActions();
  const close = useUi((s) => s.close);
  const [picking, setPicking] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div data-testid="expedition-backdrop" className="absolute inset-0 z-20 bg-black/50"
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div role="dialog" aria-modal="true" aria-label="Bến khai thác"
      className="expedition-sheet absolute flex flex-col gap-3 overflow-auto rounded-xl bg-slate-900 p-4 text-white shadow-2xl">
      <div className="flex items-center">
        <h2 className="flex-1 text-lg font-bold">Bến khai thác</h2>
        <button type="button" aria-label="Đóng" onClick={close}>✕</button>
      </div>
      {status && <p role="status" className="text-sm text-amber-300">{status}</p>}
      <TripList />
      <section aria-label="Nơi khai thác" className="flex flex-col gap-2">
        {places.map((p) => (
          <PlaceCard key={p.id} place={p} unlocked={p.unlocked} picking={picking === p.id} owned={owned} catalog={catalog}
            ownedLabIds={ownedLabIds} labName={labName}
            busy={busy}
            onTogglePicker={() => setPicking(picking === p.id ? null : p.id)}
            onPick={(id, optionId) => send(p.id, id, optionId, () => setPicking(null))} onBuyPermit={() => buy(p.id)} />
        ))}
      </section>
    </div>
    </div>
  );
}
