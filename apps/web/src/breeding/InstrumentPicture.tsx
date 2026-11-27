/**
 * The pictures on the condition instruments, in the room's line language: each part drawn twice, a wide faint stroke
 * under a thin bright one, so it glows with no filter (breeding.css .brd-schem). Each picture shows the picked value:
 * the thermometer's column rises, the gauge's needle turns, the jar holds a catalyst or not, the dome holds air, gas or
 * water, the switch is off or thrown. Decorative: the instrument's chips carry the value as text. viewBox 40.
 */

type Kind = 'temperature' | 'pressure' | 'catalyst' | 'environment' | 'activation';

/** One shape twice: the glow under the line. */
function Glow({ d }: { d: string }) {
  return (
    <>
      <path d={d} className="brd-schem-glow" />
      <path d={d} className="brd-schem-line" />
    </>
  );
}

/**
 * @param level 0..1 for the thermometer and the gauge (the picked value's place in its list).
 * @param variant the picked value for the jar, the dome and the switch.
 */
export function InstrumentPicture({ kind, level = 0, variant = 'none' }: { kind: Kind; level?: number; variant?: string }) {
  const l = Math.min(1, Math.max(0, level));
  return (
    <svg viewBox="0 0 40 40" width="40" height="40" className="brd-schem" data-kind={kind}>
      {kind === 'temperature' && <Thermometer level={l} />}
      {kind === 'pressure' && <Gauge level={l} />}
      {kind === 'catalyst' && <Jar filled={variant !== 'none'} />}
      {kind === 'environment' && <Dome variant={variant} />}
      {kind === 'activation' && <Switch variant={variant} />}
    </svg>
  );
}

function Thermometer({ level }: { level: number }) {
  // The column: from the bulb (y 29) up to y 9 at the top of the scale.
  const top = 27 - level * 18;
  return (
    <>
      <Glow d="M17 26.5V7a3 3 0 0 1 6 0v19.5a6 6 0 1 1-6 0z" />
      <rect x="19" y={top} width="2" height={30 - top} className="brd-schem-hot" />
      <circle cx="20" cy="31" r="3.6" className="brd-schem-hot" />
      {[10, 15, 20].map((y) => <path key={y} d={`M25 ${y}h3`} className="brd-schem-tick" />)}
    </>
  );
}

function Gauge({ level }: { level: number }) {
  // The needle sweeps 240° from lower left (low) to lower right (high).
  const a = ((-210 + level * 240) * Math.PI) / 180;
  const x = 20 + Math.cos(a) * 11;
  const y = 22 + Math.sin(a) * 11;
  const ticks = Array.from({ length: 7 }, (_, i) => {
    const t = ((-210 + i * 40) * Math.PI) / 180;
    return `M${20 + Math.cos(t) * 12.5} ${22 + Math.sin(t) * 12.5}L${20 + Math.cos(t) * 15} ${22 + Math.sin(t) * 15}`;
  });
  return (
    <>
      <Glow d="M20 5.5a16.5 16.5 0 1 1 0 33a16.5 16.5 0 1 1 0-33z" />
      {ticks.map((d) => <path key={d} d={d} className="brd-schem-tick" />)}
      <path d={`M20 22L${x.toFixed(2)} ${y.toFixed(2)}`} className="brd-schem-needle" />
      <circle cx="20" cy="22" r="2.2" className="brd-schem-hot" />
    </>
  );
}

function Jar({ filled }: { filled: boolean }) {
  return (
    <>
      <Glow d="M14 6h12M15 6v4l-4 5v17a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3V15l-4-5V6" />
      <path d="M11 20h18" className="brd-schem-tick" />
      {filled && (
        <>
          <path d="M12 28l4-4 3 3 4-5 3 3 3-2v9H12z" className="brd-schem-fill" />
          <path d="M12 28l4-4 3 3 4-5 3 3 3-2" className="brd-schem-line" />
          <circle cx="16" cy="31" r="1.2" className="brd-schem-hot" />
          <circle cx="24" cy="30" r="1.2" className="brd-schem-hot" />
        </>
      )}
    </>
  );
}

function Dome({ variant }: { variant: string }) {
  return (
    <>
      <Glow d="M7 30a13 13 0 0 1 26 0" />
      <Glow d="M4 30h32M8 34h24" />
      {variant === 'inert' && [[15, 24], [21, 21], [26, 26], [18, 27.5], [23, 16]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" className="brd-schem-hot" />
      ))}
      {variant === 'water' && (
        <>
          <path d="M9.5 24h21v6h-21z" className="brd-schem-fill" />
          <path d="M9.5 24c2.5-2 4.5 2 7 0s4.5 2 7 0 4.5 2 7 0" className="brd-schem-line" />
        </>
      )}
      {variant === 'air' && <path d="M12 23c3-1.5 5 1.5 8 0s5 1.5 8 0M14 27c2-1 4 1 6 0s4 1 6 0" className="brd-schem-tick" />}
    </>
  );
}

function Switch({ variant }: { variant: string }) {
  const on = variant !== 'none';
  return (
    <>
      <Glow d="M9 26h22v8H9z" />
      {/* The lever: down to the left when off, thrown up to the right when on. */}
      <path d={on ? 'M20 26l7-15' : 'M20 26l-9-9'} className="brd-schem-needle" />
      <circle cx={on ? 27 : 11} cy={on ? 11 : 17} r="2.6" className={on ? 'brd-schem-hot' : 'brd-schem-line'} />
      <circle cx="20" cy="26" r="2" className="brd-schem-line" />
      {variant === 'spark' && <path d="M31 4l-3 5h3l-3 5" className="brd-schem-hot-line" />}
      {variant === 'light' && <path d="M27 3v2.5M33 6l-2 2M35 11h-2.5" className="brd-schem-hot-line" />}
      {variant === 'electric' && <path d="M31 4h4M33 2v4M31 10h4" className="brd-schem-hot-line" />}
    </>
  );
}
