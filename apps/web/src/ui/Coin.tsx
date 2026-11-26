/** Gold Xu coin drawn inline (no image request), shared by Coin and the price on a Button. */
export function CoinIcon({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      <circle cx="12" cy="13.4" r="10" fill="#c98316" />
      <circle cx="12" cy="11.6" r="10" fill="#ffc93c" stroke="#c98316" strokeWidth="1.4" />
      <circle cx="12" cy="11.6" r="6.6" fill="#ffd968" stroke="#e8a722" strokeWidth="1.3" />
      <path d="M12 7.6l1.2 2.5 2.7.3-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.3z" fill="#e8a722" />
      <path d="M5.6 8.6a7.6 7.6 0 0 1 4-4" fill="none" stroke="#fff6d6" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const SIZES = {
  sm: { icon: 16, text: 'text-sm' },
  md: { icon: 22, text: 'text-base' },
} as const;

/** An amount of Xu: the coin and the number. Read aloud as "<amount> Xu". */
export function Coin({ amount, size = 'md', className = '' }: { amount: number; size?: 'sm' | 'md'; className?: string }) {
  const s = SIZES[size];
  return (
    <span role="img" aria-label={`${amount} Xu`} className={`inline-flex items-center gap-1 font-body font-extrabold tabular-nums text-ink ${s.text} ${className}`}>
      <CoinIcon size={s.icon} />
      <span aria-hidden="true">{amount}</span>
    </span>
  );
}
