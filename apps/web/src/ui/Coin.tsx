/**
 * The Xu coin: a lime hexagon drawn inline (no image request), shared by Coin and the price on a Button. Three faces of
 * one lime, lit from the top left, around a small bright core. Flat fills from the --xu tokens only, so no ids collide
 * between coins.
 */
export function CoinIcon({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={Math.round(size * 1.08)} viewBox="0 0 24 26" className="shrink-0">
      <path d="M12 1L22.4 7v12L12 25 1.6 19V7z" style={{ fill: 'var(--xu-deep)' }} />
      <path d="M12 1L22.4 7 12 13 1.6 7z" style={{ fill: 'var(--xu-light)' }} />
      <path d="M1.6 7L12 13v12L1.6 19z" style={{ fill: 'var(--xu)' }} />
      <path d="M12 7.6l4.7 2.7v5.4L12 18.4l-4.7-2.7v-5.4z" opacity="0.28" style={{ fill: 'var(--xu-ink)' }} />
      <path d="M12 9.6l2.9 1.7v3.4L12 16.4l-2.9-1.7v-3.4z" style={{ fill: 'var(--xu-core)' }} />
    </svg>
  );
}

const SIZES = {
  sm: { icon: 15, text: 'text-sm' },
  md: { icon: 19, text: 'text-base' },
} as const;

/** An amount of Xu: the hex coin and the number, in lime. Read aloud as "<amount> Xu". */
export function Coin({ amount, size = 'md', className = '' }: { amount: number; size?: 'sm' | 'md'; className?: string }) {
  const s = SIZES[size];
  return (
    <span role="img" aria-label={`${amount} Xu`}
      className={`inline-flex items-center gap-1.5 font-body font-semibold tabular-nums text-xu hud-xu-glow ${s.text} ${className}`}>
      <CoinIcon size={s.icon} />
      <span aria-hidden="true">{amount}</span>
    </span>
  );
}
