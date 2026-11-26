const SEGMENTS = 20;

/**
 * Waiting state: a segmented accent ring that fills clockwise from the top. value 0..1; label is the accessible name (for
 * example the time left). Lit segments get a soft halo from a wider faint copy of themselves (no filter).
 */
export function ProgressRing({ value, size = 40, label, className = '' }: { value: number; size?: number; label: string; className?: string }) {
  const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const stroke = Math.max(3, Math.round(size / 10));
  const r = (size - stroke) / 2 - 2;
  const c = 2 * Math.PI * r;
  const seg = c / SEGMENTS;
  const dash = seg * 0.62;
  const gap = seg - dash;
  const lit = Math.round(v * SEGMENTS);
  // The lit run: `lit` dashes, then one long gap. The group turns -90° so the circle starts at 12 o'clock.
  const litPattern = lit === 0 ? `0 ${c}` : `${Array.from({ length: lit }, () => `${dash} ${gap}`).join(' ')} 0 ${c}`;
  const cx = size / 2;
  return (
    <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      className={`relative inline-grid shrink-0 place-items-center ${className}`} style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <g transform={`rotate(-90 ${cx} ${cx})`}>
        <circle cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke} style={{ stroke: 'rgb(var(--hud-rgb) / 0.16)' }}
          strokeDasharray={`${dash} ${gap}`} />
        <circle cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke + 4} style={{ stroke: 'rgb(var(--hud-rgb) / 0.22)' }}
          strokeDasharray={litPattern} />
        <circle cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke} style={{ stroke: 'var(--hud)' }}
          strokeDasharray={litPattern} />
        </g>
      </svg>
      <span aria-hidden="true" className="absolute size-1.5 bg-hud/70" />
    </span>
  );
}
