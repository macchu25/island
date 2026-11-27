import type { MarketOrderView, StallView } from '@chemimon/shared';
import { useEffect, useRef, useState } from 'react';
import { useCatalog, useDeliverOrder, useMarketOrders, useMe, useWorkshop } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { ProductThumb } from '../products/ProductThumb';
import { SwayThumb } from '../sway/SwayThumb';
import { StatusLine, type StatusNote } from '../ui';
import { orderError } from './orderErrors';
import { StallCard, type StallOrder } from './StallCard';
import { span } from './span';

const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const TICK_MS = 30_000;
const SLACK_MS = 250;
const RETRY_MS = 5_000;

/** Orders tab of the market: one display bay per stall (open order, cooling, or empty). */
export function OrdersSection() {
  const orders = useMarketOrders();
  const me = useMe().data;
  const catalog = useCatalog().data;
  const products = useWorkshop().data?.products ?? [];
  const deliver = useDeliverOrder();
  const busy = useRef(false);
  const [, setTick] = useState(0);
  const now = Date.now(); // fresh on every render, so new data never meets a stale clock
  const [status, setStatus] = useState<StatusNote | null>(null);
  const stalls = orders.data?.stalls ?? [];
  const refetch = orders.refetch;

  // Display tick, so "Còn N phút" stays current.
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), TICK_MS);
    return () => clearInterval(t);
  }, []);

  // Refetch once when the next readyAt/expiresAt passes, so the card refreshes without a reload.
  const times = stalls.flatMap((s) => [s.readyAt, s.order?.expiresAt]).filter((x): x is string => !!x).map((x) => new Date(x).getTime());
  const key = times.join(',');
  useEffect(() => {
    const at = Date.now();
    const next = times.filter((t) => t > at).sort((a, b) => a - b)[0];
    // Only past times left (client clock ahead of server): retry shortly; each refetch re-arms via dataUpdatedAt.
    const wait = next === undefined ? (times.length > 0 ? RETRY_MS : null) : Math.min(next - at + SLACK_MS, MAX_TIMEOUT_MS);
    if (wait === null) return;
    const t = setTimeout(() => { setTick((n) => n + 1); void refetch(); }, wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refetch, orders.dataUpdatedAt]);

  const counts = new Map((me?.inventory ?? []).map((s) => [s.chemicalId, s.count]));
  const productCounts = new Map((me?.products ?? []).map((s) => [s.productId, s.count]));
  const info = (id: string) => {
    const formula = catalog?.chemicals.find((c) => c.id === id)?.formula ?? id;
    const monster = catalog?.monsters.find((m) => m.chemicalId === id);
    return { formula, monster };
  };

  const give = (o: MarketOrderView) => {
    if (busy.current) return;
    busy.current = true;
    setStatus(null);
    const f = o.productId !== undefined
      ? (products.find((p) => p.id === o.productId)?.name ?? o.productId)
      : formatFormula(info(o.chemicalId ?? '').formula);
    deliver.mutate(o.id, {
      onSuccess: () => setStatus({ text: `Đã giao ${o.count} ${f} cho ${o.buyer}: +${o.reward} Xu`, ok: true }),
      onError: (e) => setStatus({ text: orderError(e), ok: false }),
      onSettled: () => { busy.current = false; },
    });
  };

  const slip = (o: MarketOrderView): StallOrder => {
    const left = new Date(o.expiresAt).getTime() - now;
    const timeLeft = left > 0 ? `Còn ${span(left)}` : 'Đã hết hạn';
    if (o.productId !== undefined) {
      const product = products.find((p) => p.id === o.productId);
      const name = product?.name ?? o.productId;
      const have = productCounts.get(o.productId) ?? 0;
      return {
        buyer: o.buyer, line: o.line, reward: o.reward, timeLeft,
        thumb: <SwayThumb kind="products" assetKey={product?.assetKey ?? o.productId} size={44}><ProductThumb assetKey={product?.assetKey ?? o.productId} name={name} size={44} /></SwayThumb>,
        seed: o.productId,
        need: `Cần ${o.count} ${name}`, have: `(bạn có ${have})`, enough: have >= o.count,
        canGive: !(have < o.count || left <= 0 || deliver.isPending),
        onGive: () => give(o),
      };
    }
    const chemicalId = o.chemicalId ?? '';
    const { formula, monster } = info(chemicalId);
    const have = counts.get(chemicalId) ?? 0;
    return {
      buyer: o.buyer, line: o.line, reward: o.reward, timeLeft,
      thumb: <SwayThumb kind="monsters" assetKey={monster?.assetKey ?? chemicalId} size={58}><MonsterThumb assetKey={monster?.assetKey ?? chemicalId} color={monster?.color ?? '#888888'} formula={formula} size={58} /></SwayThumb>,
      seed: chemicalId, tint: monster?.color,
      need: `Cần ${o.count} ${formatFormula(formula)}`, have: `(bạn có ${have})`, enough: have >= o.count,
      canGive: !(have < o.count || left <= 0 || deliver.isPending),
      onGive: () => give(o),
    };
  };

  const card = (s: StallView) => {
    const ready = s.readyAt ? new Date(s.readyAt).getTime() : null;
    const order = s.order && (s.order.productId !== undefined || s.order.chemicalId !== undefined) ? slip(s.order) : null;
    return (
      <StallCard key={s.id} id={s.id} name={s.name} order={order}
        cooling={!order && ready !== null ? `Đơn mới sau ${span(ready - now)}` : null} />
    );
  };

  return (
    <section aria-label="Đơn hàng">
      <StatusLine note={status} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 min-[75rem]:grid-cols-4 min-[75rem]:gap-4">{stalls.map(card)}</div>
    </section>
  );
}
