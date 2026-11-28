import { useRef, useState } from 'react';
import { useBuyLab, useCatalog, useEconomy, useLabs } from '../api/queries';
import { useUi } from '../state/ui';
import { RoomShell, StatusLine } from '../ui';
import { CatalystRack } from './CatalystRack';
import { labError } from './errors';
import { LabDevice } from './LabDevice';
import { LABS_ART } from './labsArt';

const FAILED = 'Không tải được Phòng thí nghiệm, thử lại sau.';

/**
 * The experiment rooms: buy a lab or a catalyst once, to open breeding conditions. Opened from the header button
 * "Thí nghiệm". The four machines stand in device bays on top, the catalyst rack below. A refused buy shows its reason
 * at the head of the room; a successful one clears it.
 */
export function LabsPanel() {
  const labsQuery = useLabs();
  const economyLabs = useEconomy().data?.labs;
  const catalog = useCatalog().data;
  const items = labsQuery.data?.items ?? [];
  const close = useUi((s) => s.close);
  const buy = useBuyLab();
  const inFlight = useRef(false);
  const [status, setStatus] = useState<string | null>(null);

  const names = { ...Object.fromEntries((economyLabs ?? []).map((l) => [l.id, l.name])), ...Object.fromEntries(items.map((i) => [i.id, i.name])) };
  const purchase = (itemId: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(null);
    buy.mutate({ itemId }, { onSuccess: () => setStatus(null), onError: (e) => setStatus(labError(e, names)), onSettled: () => { inFlight.current = false; } });
  };

  const devices = items.filter((i) => i.kind === 'lab');
  const catalysts = items.filter((i) => i.kind === 'catalyst');
  const monsters = new Map((catalog?.monsters ?? []).map((m) => [m.chemicalId, m]));

  return (
    <RoomShell name="Phòng thí nghiệm" accent="labs" backdrop={LABS_ART.backdrop} band={LABS_ART.band}
      onClose={close} testId="labs-backdrop" error={labsQuery.isError && !labsQuery.data ? FAILED : null}>
      <div className="mx-auto flex min-h-full w-full max-w-[1320px] flex-col">
        <div className="my-auto">
          <StatusLine note={status ? { text: status, ok: false } : null} />
          {labsQuery.isPending && <p className="lab-loading">Đang tải…</p>}
          <section aria-label="Danh sách" className="lab-list">
            {devices.length > 0 && (
              <div className="lab-devices">
                {devices.map((i) => <LabDevice key={i.id} item={i} busy={buy.isPending} onBuy={() => purchase(i.id)} />)}
              </div>
            )}
            {catalysts.length > 0 && <CatalystRack items={catalysts} monsters={monsters} busy={buy.isPending} onBuy={purchase} />}
          </section>
        </div>
      </div>
    </RoomShell>
  );
}
