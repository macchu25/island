const SEGMENTS = 12;

/**
 * A static mark next to a time text ("Còn 3 giờ", "Đơn mới sau 25 phút"): an even ring of 12 equal segments with two
 * clock hands. Every segment looks the same, so it shows no progress; the time is read from the text. Decorative only.
 */
export function TimeIcon({ size = 40, className = '' }: { size?: number; className?: string }) {
  const stroke = Math.max(2.5, Math.round(size / 12));
  const r = size / 2 - stroke / 2 - 2;
  const c = 2 * Math.PI * r;
  const seg = c / SEGMENTS;
  const dash = seg * 0.55;
  const cx = size / 2;
  const hand = Math.max(1.6, stroke * 0.6);
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={`shrink-0 ${className}`}>
      <circle cx={cx} cy={cx} r={r} fill="none" strokeWidth={stroke} strokeDasharray={`${dash} ${seg - dash}`}
        strokeDashoffset={dash / 2} style={{ stroke: 'rgb(var(--hud-rgb) / 0.5)' }} />
      <path d={`M${cx} ${cx}V${cx - r * 0.58}M${cx} ${cx}l${r * 0.36} ${r * 0.2}`} fill="none" strokeWidth={hand}
        strokeLinecap="round" style={{ stroke: 'var(--hud)' }} />
      <circle cx={cx} cy={cx} r={hand} style={{ fill: 'var(--hud)' }} />
    </svg>
  );
}
