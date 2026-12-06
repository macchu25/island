import { useMe } from '../api/queries';
import { CoinIcon } from '../ui';

/** The balance on the player plate: the lime hex coin and "<n> Xu" in a lime hex capsule (the label "Số Xu" and the
 *  text are what tests read). */
export function CoinCounter() {
  const coins = useMe().data?.coins ?? 0;
  return (
    <span aria-label="Số Xu" className="hud-xu-cap hud-xu-glow font-display tabular-nums">
      <CoinIcon size={22} />
      {coins} Xu
    </span>
  );
}
