/** Waiting state: a ring that fills clockwise. value 0..1; label is the accessible name (for example the time left). */
export function ProgressRing({ value, size = 40, label, className = '' }: { value: number; size?: number; label: string; className?: string }) {
  const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const stroke = Math.max(4, Math.round(size / 7));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      className={`relative inline-grid shrink-0 place-items-center ${className}`} style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="var(--paper)" stroke="var(--line)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--grass-base)" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
      </svg>
      <span aria-hidden="true" className="absolute size-1.5 rounded-full bg-line-strong" />
    </span>
  );
}
