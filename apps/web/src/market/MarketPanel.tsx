import type { SellResponse } from '@chemimon/shared';
import { useRef, useState } from 'react';
import { useCatalog, useEconomy, useMe, useSell, useWorkshop } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { useUi } from '../state/ui';
import { ProductThumb } from '../products/ProductThumb';
import { SwayThumb } from '../sway/SwayThumb';
import { RoomShell, StatusLine, type StatusNote } from '../ui';
import { CrateCard } from './CrateCard';
import { RoomCat } from '../mining/RoomCat';
import { MARKET_ART } from './marketArt';
import { OrdersSection } from './OrdersSection';

const MAX_SELL = 99;

/** Market copy for a refused sale (the market does not reuse the breeding messages). */
function sellErrorMessage(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'INSUFFICIENT_PRODUCTS') return 'Không đủ hàng để bán.';
  if (code === 'INSUFFICIENT_MONSTERS') return 'Không đủ hàng để bán.';
  if (code === 'UNKNOWN_CHEMICAL') return 'Chất này không bán được.';
  return 'Có lỗi, thử lại.';
}

/** The market: opened by clicking the market building (or the header button). Sells owned chemicals at the floor price. */
export function MarketPanel() {
  const me = useMe().data;
  const catalog = useCatalog().data;
  const floor = useEconomy().data?.floorPrices ?? {};
  const close = useUi((s) => s.close);
  const workshopProducts = useWorkshop().data?.products ?? [];
  const sell = useSell();
  const inFlight = useRef(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [status, setStatus] = useState<StatusNote | null>(null);
  const [tab, setTab] = useState<'sell' | 'orders'>('sell');

  const counts = new Map((me?.inventory ?? []).filter((s) => s.count > 0).map((s) => [s.chemicalId, s.count]));
  const owned = (catalog?.monsters ?? []).filter((m) => counts.has(m.chemicalId)).map((m) => ({
    id: m.chemicalId,
    name: m.displayName,
    formula: catalog?.chemicals.find((c) => c.id === m.chemicalId)?.formula ?? m.chemicalId,
    color: m.color,
    assetKey: m.assetKey,
    count: counts.get(m.chemicalId)!,
  }));

  const ownedProducts = (me?.products ?? []).filter((p) => p.count > 0).map((p) => ({
    ...p,
    def: workshopProducts.find((d) => d.id === p.productId),
  }));

  const submitProduct = (id: string, name: string, count: number, price: number) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(null);
    sell.mutate({ productId: id, count }, {
      onSuccess: () => {
        setQty((q) => ({ ...q, [`p:${id}`]: 1 }));
        setStatus({ text: `Đã bán ${count} ${name}: +${count * price} Xu`, ok: true });
      },
      onError: (e) => setStatus({ text: sellErrorMessage(e), ok: false }),
      onSettled: () => { inFlight.current = false; },
    });
  };

  const submit = (id: string, formula: string, count: number, price: number) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(null);
    sell.mutate({ chemicalId: id, count }, {
      onSuccess: (_res: SellResponse) => {
        setQty((q) => ({ ...q, [id]: 1 }));
        setStatus({ text: `Đã bán ${count} ${formatFormula(formula)}: +${count * price} Xu`, ok: true });
      },
      onError: (e) => setStatus({ text: sellErrorMessage(e), ok: false }),
      onSettled: () => { inFlight.current = false; },
    });
  };

  const tabs = ([['sell', 'Thu mua'], ['orders', 'Đơn hàng']] as const).map(([id, label]) => ({
    id, label, selected: tab === id, onSelect: () => setTab(id),
  }));

  return (
    <RoomShell name="Chợ" accent="market" backdrop={MARKET_ART.backdrop} band={MARKET_ART.band}
      onClose={close} tabs={tabs} testId="market-backdrop">
      {/* Centred in the calm middle of the scene; on a tall screen the content sits at mid-height, never cropped. */}
      <div className="market-floor mx-auto flex min-h-full w-full">
        {/* The keeper cat stands left of the goods on both tabs: from 1024 px wide the floor is shared 3 to 7. */}
        <RoomCat kind="merchant" className="market-host" />
        <div className="market-goods flex min-h-full flex-col">
        <div className="my-auto">
        {tab === 'orders' && <OrdersSection />}
        {tab === 'sell' && <StatusLine note={status} />}
        {tab === 'sell' && <section aria-label="Thu mua" className="market-shelves">
          {owned.length === 0 && ownedProducts.length === 0 && (
            <div className="market-pod-empty hud-panel hud-panel--muted col-span-full flex w-full flex-col items-center gap-3 px-4 py-7 text-center">
              <svg aria-hidden="true" width="72" height="72" viewBox="0 0 72 72">
                <path d="M14 60V28a22 22 0 0 1 44 0v32z" strokeWidth="1.5" style={{ fill: 'rgb(var(--hud-rgb) / 0.06)', stroke: 'rgb(var(--hud-rgb) / 0.4)' }} />
                <ellipse cx="36" cy="58" rx="16" ry="4" fill="none" strokeOpacity="0.6" strokeWidth="1.5" style={{ stroke: 'var(--hud)' }} />
                <path d="M8 64h56" strokeWidth="1.5" style={{ stroke: 'rgb(var(--hud-rgb) / 0.35)' }} />
              </svg>
              <p className="font-semibold text-fg-soft">Bạn chưa có gì để bán.</p>
            </div>
          )}
          {owned.map((o) => {
            const max = Math.min(MAX_SELL, o.count);
            const n = Math.max(1, Math.min(qty[o.id] ?? 1, max));
            const price = floor[o.id] ?? 0;
            return (
              <CrateCard key={o.id} id={o.id} testId="crate" name={o.name} tint={o.color}
                thumb={<SwayThumb kind="monsters" assetKey={o.assetKey} size={104}><MonsterThumb assetKey={o.assetKey} color={o.color} formula={o.formula} size={104} /></SwayThumb>}
                sub={`${formatFormula(o.formula)} ×${o.count}`} priceTag={`${price} Xu / con`}
                n={n} max={max} canSell={!sell.isPending && price >= 1}
                onStep={(v) => setQty((q) => ({ ...q, [o.id]: v }))}
                onSell={() => submit(o.id, o.formula, n, price)} />
            );
          })}
          {ownedProducts.map((o) => {
            const key = `p:${o.productId}`;
            const name = o.def?.name ?? o.productId;
            const max = Math.min(MAX_SELL, o.count);
            const n = Math.max(1, Math.min(qty[key] ?? 1, max));
            const price = o.def?.floorPrice ?? 0;
            return (
              <CrateCard key={key} id={o.productId} testId="product-row" name={name}
                thumb={<SwayThumb kind="products" assetKey={o.def?.assetKey ?? o.productId} size={88}><ProductThumb assetKey={o.def?.assetKey ?? o.productId} name={name} size={88} /></SwayThumb>}
                sub={`×${o.count}`} priceTag={`Giá sàn: ${price} Xu`}
                n={n} max={max} canSell={!sell.isPending && price >= 1}
                onStep={(v) => setQty((q) => ({ ...q, [key]: v }))}
                onSell={() => submitProduct(o.productId, name, n, price)} />
            );
          })}
        </section>}
        </div>
        </div>
      </div>
    </RoomShell>
  );
}
