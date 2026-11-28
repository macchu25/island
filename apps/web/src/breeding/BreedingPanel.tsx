import { MAX_COUNT_PER_INPUT, conditionFee, type BreedingRequest, type CollectResponse, type Conditions } from '@chemimon/shared';
import { useRef, useState } from 'react';
import { useCatalog, useEconomy, useLabs, useMe } from '../api/queries';
import { useUi } from '../state/ui';
import { Button, Card, PriceTag, RoomShell } from '../ui';
import { labError } from '../labs/errors';
import { BreedingMachine, type Owned, type Slot } from './BreedingMachine';
import { BREEDING_ART } from './breedingArt';
import { ConditionPicker, DEFAULT_CONDITIONS } from './ConditionPicker';
import { IncubatorRack } from './IncubatorRack';
import { MonsterTray } from './MonsterTray';
import { errorMessage, useStartBreeding } from './useBreeding';

const noop = () => {};

/**
 * The breeding room: opened by clicking the breeding building (or the header button "Lai tạo").
 * The machine (pods A and B) sits on top with the monster tray under it; the condition instruments and the incubators
 * (running sessions) beside them from 1024 px, below them on a phone. The fee and "Bắt đầu" stay in the action bar at the
 * foot of the room. `onCollected` receives a harvest made in the room (LabScreen shows the result over the room).
 */
export function BreedingPanel({ onCollected = noop }: { onCollected?(r: CollectResponse): void }) {
  const me = useMe().data;
  const catalog = useCatalog().data;
  const economy = useEconomy().data;
  const prices = economy?.conditionPrices;
  const labsQuery = useLabs();
  const labItems = labsQuery.data?.items;
  const lockInfo = labItems && { names: Object.fromEntries(labItems.map((i) => [i.id, i.name])), have: new Set(labItems.filter((i) => i.owned).map((i) => i.id)) };
  const close = useUi((s) => s.close);
  const start = useStartBreeding();
  const inFlight = useRef(false);
  const [a, setA] = useState<Slot | null>(null);
  const [b, setB] = useState<Slot | null>(null);
  const [conditions, setConditions] = useState<Conditions>(DEFAULT_CONDITIONS);
  // The start's result: an outcome of the game (no reaction) or an error, each in its own notice style.
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);

  const counts = new Map((me?.inventory ?? []).filter((s) => s.count > 0).map((s) => [s.chemicalId, s.count]));
  // Catalog order (elements first, then compounds), only species the player owns now.
  const owned: Owned[] = (catalog?.monsters ?? [])
    .filter((m) => counts.has(m.chemicalId))
    .map((m) => ({
      id: m.chemicalId,
      name: m.displayName,
      formula: catalog?.chemicals.find((c) => c.id === m.chemicalId)?.formula ?? m.chemicalId,
      color: m.color,
      assetKey: m.assetKey,
      count: counts.get(m.chemicalId)!,
    }));
  const infoOf = (id: string | undefined) => owned.find((o) => o.id === id);

  const clampSlot = (s: Slot | null): Slot | null => {
    if (!s) return null;
    const max = Math.min(MAX_COUNT_PER_INPUT, counts.get(s.id) ?? 0);
    return max < 1 ? null : { id: s.id, count: Math.max(1, Math.min(s.count, max)) };
  };
  const ea = clampSlot(a);
  const eb = clampSlot(b);

  // Taking A out moves B up, so a single picked species always sits in A (the request needs A).
  const removeA = () => { setA(eb); setB(null); };

  // Tap a picture: it fills the first empty slot; tap a picked one again to take it out; with both full, it replaces B.
  const pick = (id: string) => {
    setToast(null);
    if (ea?.id === id) return removeA();
    if (eb?.id === id) return setB(null);
    if (!ea) return setA({ id, count: 1 });
    setB({ id, count: 1 });
  };

  const fee = prices ? conditionFee(conditions, prices) : 0;
  const coins = me?.coins ?? 0;
  const short = Math.max(0, fee - coins);

  const submit = () => {
    if (!ea || inFlight.current) return;
    inFlight.current = true;
    setToast(null);
    const inputs = [ea, ...(eb ? [eb] : [])].map((s) => ({ chemicalId: s.id, count: s.count }));
    const req: BreedingRequest = { inputs, conditions };
    start.mutate(req, {
      onSuccess: (res) => {
        if (res.status === 'NO_REACTION') setToast({ text: 'Không có phản ứng. Thử đổi điều kiện hoặc tỷ lệ.', error: false });
        else { setA(null); setB(null); close(); }
      },
      onError: (e) => setToast({ error: true, text: (e as { code?: string })?.code === 'LAB_LOCKED' ? labError(e, { ...Object.fromEntries((economy?.labs ?? []).map((l) => [l.id, l.name])), ...lockInfo?.names }) : errorMessage(e) }),
      onSettled: () => { inFlight.current = false; },
    });
  };

  const footer = (
    <>
      {toast && (
        <div data-tone={toast.error ? 'error' : 'info'} className={`hud-note ${toast.error ? 'hud-note--err' : 'hud-note--info'} brd-note brd-toast`}>
          {toast.error ? (
            <span aria-hidden="true" className="hud-mark text-sm">!</span>
          ) : (
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" className="shrink-0">
              <circle cx="10" cy="10" r="8" fill="none" strokeWidth="1.6" style={{ stroke: 'var(--hud)' }} />
              <path d="M10 9v5M10 6v.5" strokeWidth="2" strokeLinecap="round" style={{ stroke: 'var(--hud-bright)' }} />
            </svg>
          )}
          <p role="status" className="min-w-0 flex-1 break-words font-semibold text-fg">{toast.text}</p>
        </div>
      )}
      {prices && (
        <span data-testid="breeding-fee" className="brd-fee">
          Chi phí: <PriceTag>{fee} Xu</PriceTag>
        </span>
      )}
      <Button variant="primary" disabled={!ea || !prices || start.isPending || short > 0} reason={short > 0 ? `Thiếu ${short} Xu` : undefined}
        onClick={submit} className="brd-start">
        Bắt đầu
      </Button>
    </>
  );

  return (
    <RoomShell name="Phòng lai tạo" accent="breeding" backdrop={BREEDING_ART.backdrop} band={BREEDING_ART.band}
      onClose={close} testId="breeding-backdrop" footer={footer}>
      <div className="brd-room">
        <div className="brd-main">
          <BreedingMachine a={ea} b={eb} infoOf={infoOf} onChangeA={(s) => (s ? setA(s) : removeA())} onChangeB={setB} />
          <MonsterTray owned={owned} podOf={(id) => (ea?.id === id ? 'A' : eb?.id === id ? 'B' : null)} onPick={pick} />
        </div>
        <div className="brd-side">
          <Card className="brd-conds">
            <ConditionPicker value={conditions} onChange={setConditions} prices={prices} labs={economy?.labs} owned={lockInfo} />
            {labsQuery.isError && (
              <div className="hud-note hud-note--err brd-note mt-3">
                <span aria-hidden="true" className="hud-mark text-sm">!</span>
                <p className="min-w-0 flex-1 break-words text-sm font-semibold text-fg">Không tải được Phòng thí nghiệm, thử lại sau.</p>
              </div>
            )}
            <p className="brd-conds-hint">Mở thêm điều kiện ở Phòng thí nghiệm.</p>
          </Card>
          <IncubatorRack onCollected={onCollected} />
        </div>
      </div>
    </RoomShell>
  );
}
