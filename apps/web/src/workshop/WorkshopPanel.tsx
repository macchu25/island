import { WORKSHOP_SLOTS } from '@chemimon/shared';
import { useRef, useState } from 'react';
import { useBuyBlueprint, useCatalog, useMe, useStartJob, useWorkshop } from '../api/queries';
import { useUi } from '../state/ui';
import { RoomShell, StatusLine, type StatusNote } from '../ui';
import { workshopError } from './errors';
import { FabricatorBays } from './FabricatorBays';
import { ProductCard, type IngredientView } from './ProductCard';
import { WORKSHOP_ART } from './workshopArt';

const NO_COLOR = '#888888';

/**
 * The workshop: opened by clicking the workshop building (or the header button). The fabricator bays (one per job slot)
 * sit on top, the recipe bank below: craft a product, or buy its blueprint.
 */
export function WorkshopPanel() {
  const me = useMe().data;
  const catalog = useCatalog().data;
  const data = useWorkshop().data;
  const close = useUi((s) => s.close);
  const start = useStartJob();
  const buy = useBuyBlueprint();
  const inFlight = useRef(false);
  const [status, setStatus] = useState<StatusNote | null>(null);

  const products = data?.products ?? [];
  const running = (data?.jobs ?? []).filter((j) => j.status === 'running').length;
  const counts = new Map((me?.inventory ?? []).map((s) => [s.chemicalId, s.count]));
  const formulas = new Map((catalog?.chemicals ?? []).map((c) => [c.id, c.formula]));
  const monsters = new Map((catalog?.monsters ?? []).map((m) => [m.chemicalId, m]));

  const run = (fn: (done: () => void) => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(null);
    fn(() => { inFlight.current = false; });
  };
  const fail = (text: string) => setStatus({ text, ok: false });

  return (
    <RoomShell name="Xưởng chế tạo" accent="workshop" backdrop={WORKSHOP_ART.backdrop} band={WORKSHOP_ART.band}
      onClose={close} testId="workshop-backdrop">
      <div className="mx-auto flex min-h-full w-full max-w-[1320px] flex-col min-[90rem]:max-w-[1520px]">
        <div className="my-auto">
          <StatusLine note={status} />
          <FabricatorBays />
          <section aria-label="Sản phẩm" className="ws-recipes">
            {products.map((p) => {
              const ingredients: IngredientView[] = p.ingredients.map((i) => ({
                chemicalId: i.chemicalId,
                formula: formulas.get(i.chemicalId) ?? i.chemicalId,
                assetKey: monsters.get(i.chemicalId)?.assetKey ?? i.chemicalId,
                color: monsters.get(i.chemicalId)?.color ?? NO_COLOR,
                need: i.count,
                have: counts.get(i.chemicalId) ?? 0,
              }));
              return (
                <ProductCard key={p.id} product={p} ingredients={ingredients}
                  canCraft={ingredients.every((i) => i.have >= i.need)}
                  slotsFull={running >= WORKSHOP_SLOTS}
                  busy={start.isPending || buy.isPending}
                  onStart={() => run((done) => start.mutate(p.id, {
                    onError: (e) => fail(workshopError(e)),
                    onSettled: done,
                  }))}
                  onBuy={() => run((done) => buy.mutate(p.id, {
                    onError: (e) => fail(workshopError(e, { needed: p.blueprintPrice, have: me?.coins ?? 0 })),
                    onSettled: done,
                  }))} />
              );
            })}
          </section>
        </div>
      </div>
    </RoomShell>
  );
}
