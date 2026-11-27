import { useMe } from '../api/queries';
import { CoinIcon } from '../ui';

/** The balance in the top bar: the lime hex coin and "<n> Xu" (the label "Số Xu" and the text are what tests read). */
export function CoinCounter() {
  const coins = useMe().data?.coins ?? 0;
  return (
    <span aria-label="Số Xu" className="hud-xu-glow inline-flex min-h-12 items-center gap-2 whitespace-nowrap font-display text-lg font-semibold tabular-nums text-xu">
      <CoinIcon size={20} />
      {coins} Xu
    </span>
  );
}
