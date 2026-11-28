import type { ReactNode } from 'react';
import type { DevicePower } from '../ui';

/*
 * Hologram blueprints of the four lab machines, drawn in the style-4 line language: thin lit strokes in the room accent
 * on the dark glass of a device screen. Every part is drawn twice: a wide faint stroke under a thin bright one, which
 * reads as a glow without a filter (paint rule R4). Guides (dashed, faint) are the blueprint's construction lines.
 * viewBox 120 × 120; drawn to read at 96 px and at 160 px.
 */

interface Drawing {
  /** Closed areas tinted with a faint accent fill (glass, bodies). */
  fill: ReactNode;
  /** The machine's outline and parts: the glowing strokes. */
  line: ReactNode;
  /** Small solid accents (a hot window, a needle hub). */
  hot?: ReactNode;
  /** Construction lines: dashed and faint. */
  guide?: ReactNode;
}

/** Ticks round a gauge dial: n ticks from `from` to `to` degrees (0 = right, clockwise), between radius r1 and r2. */
function ticks(cx: number, cy: number, r1: number, r2: number, from: number, to: number, n: number): string {
  return Array.from({ length: n }, (_, i) => {
    const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
    const p = (r: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    return `M${p(r1)}L${p(r2)}`;
  }).join('');
}

/** A six-armed frost star of radius r with small forks near each tip. */
function frost(cx: number, cy: number, r: number): string {
  return [0, 60, 120, 180, 240, 300].map((deg) => {
    const a = (deg * Math.PI) / 180;
    const at = (k: number, da = 0) => `${(cx + k * Math.cos(a + da)).toFixed(1)} ${(cy + k * Math.sin(a + da)).toFixed(1)}`;
    return `M${cx} ${cy}L${at(r)}M${at(r * 0.62)}L${at(r * 0.86, 0.32)}M${at(r * 0.62)}L${at(r * 0.86, -0.32)}`;
  }).join('');
}

/* Blast furnace: hearth, widening bosh and the tall stack narrowing to the throat; gas uptakes over the top, a hot-blast
   stove (cowper) beside it, the tuyere ring, and the glowing tap hole at the foot. */
const FURNACE: Drawing = {
  fill: <path d="M44 104V88L38 72L50 30V24H70V30L82 72L76 88V104Z M16 104V58Q23 46 30 58V104Z" />,
  line: (
    <>
      <path d="M44 104V88L38 72L50 30V24H70V30L82 72L76 88V104Z" />
      <path d="M54 24V14Q54 10 58 10H84Q88 10 88 14V34" />
      <path d="M66 24V14" />
      <path d="M16 104V58Q23 46 30 58V104" />
      <path d="M30 84H40M80 84H90" />
      <path d="M38 72H82" />
      <path d="M10 106H110" />
    </>
  ),
  hot: (
    <>
      <rect x="54" y="92" width="12" height="9" rx="1.5" />
      <path d="M60 88C57 85 58 82 60 79C62 82 63 85 60 88Z" />
    </>
  ),
  guide: <path d="M47 86L43 72L53 34M73 86L77 72L67 34M102 104L80 26" />,
};

/* Pressure vessel: an upright capsule on two legs with weld seams and a manway, a hand wheel on top, and a round gauge
   with ticks and its needle near the top of the scale. */
const PRESSURE: Drawing = {
  fill: (
    <>
      <path d="M38 40Q38 26 58 26Q78 26 78 40V88Q78 102 58 102Q38 102 38 88Z" />
      <circle cx="94" cy="24" r="12" />
    </>
  ),
  line: (
    <>
      <path d="M38 40Q38 26 58 26Q78 26 78 40V88Q78 102 58 102Q38 102 38 88Z" />
      <path d="M38 48H78M38 80H78" />
      <circle cx="58" cy="64" r="8" />
      <path d="M44 99L40 110M72 99L76 110M34 110H82" />
      <path d="M58 26V18" />
      <circle cx="58" cy="12" r="6" />
      <path d="M52 12H64M58 6V18" />
      <path d="M78 38H88V35" />
      <circle cx="94" cy="24" r="12" />
      <path d={ticks(94, 24, 8, 10.5, 150, 390, 7)} />
      <path d="M94 24L101.5 18.5" />
    </>
  ),
  hot: <circle cx="94" cy="24" r="2" />,
  guide: <path d="M24 26V102M21 26H27M21 102H27M58 64m-4.5 0a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0" />,
};

/* Cold room: an insulated cabinet with a window and a frost star inside, a cooling unit with vents on top, and frost
   fins down both sides. */
const COLD: Drawing = {
  fill: (
    <>
      <rect x="32" y="24" width="56" height="80" rx="3" />
      <rect x="44" y="38" width="32" height="32" rx="2" />
    </>
  ),
  line: (
    <>
      <rect x="32" y="24" width="56" height="80" rx="3" />
      <rect x="44" y="38" width="32" height="32" rx="2" />
      <path d={frost(60, 54, 11)} />
      <path d="M81 76V90" />
      <rect x="42" y="10" width="36" height="14" rx="2" />
      <path d="M48 14V20M54 14V20M60 14V20M66 14V20M72 14V20" />
      <path d="M20 34H32M20 46H32M20 58H32M20 70H32M20 82H32M20 94H32" />
      <path d="M88 34H100M88 46H100M88 58H100M88 70H100M88 82H100M88 94H100" />
      <path d="M36 104V109M84 104V109M10 110H110" />
    </>
  ),
  hot: <circle cx="60" cy="54" r="2.2" />,
  guide: <path d="M38 30H82V98H38Z M20 28V100M100 28V100" />,
};

/* Electrolysis cell: an open tank with a wavy liquid surface, two electrode plates dipped in it, wires to a power unit
   with the battery symbol, and gas bubbles rising at both plates. */
const ELECTROLYSIS: Drawing = {
  fill: (
    <>
      <path d="M22 62Q31 58 40 62T58 62T76 62T98 62V100Q98 102 96 102H24Q22 102 22 100Z" />
      <rect x="38" y="34" width="8" height="60" />
      <rect x="74" y="34" width="8" height="60" />
    </>
  ),
  line: (
    <>
      <path d="M20 50V100Q20 104 24 104H96Q100 104 100 100V50" />
      <path d="M15 50H25M95 50H105" />
      <path d="M22 62Q31 58 40 62T58 62T76 62T98 62" />
      <rect x="38" y="34" width="8" height="60" />
      <rect x="74" y="34" width="8" height="60" />
      <path d="M42 34V21H50M78 34V21H70" />
      <rect x="50" y="13" width="20" height="16" rx="2" />
      <path d="M57 16V26M63 18.5V23.5" />
      <circle cx="51" cy="86" r="2" />
      <circle cx="53" cy="76" r="1.6" />
      <circle cx="50" cy="69" r="1.3" />
      <circle cx="69" cy="88" r="2" />
      <circle cx="67" cy="78" r="1.6" />
      <circle cx="70" cy="70" r="1.3" />
    </>
  ),
  hot: <path d="M33 25H39M36 22V28M81 25H87" />,
  guide: <path d="M10 110H110M60 34V100" />,
};

/* Anything else: a lab flask. */
const FLASK: Drawing = {
  fill: <path d="M54 48L36 96Q34 102 40 102H80Q86 102 84 96L66 48Z" />,
  line: (
    <>
      <path d="M50 20H70M54 20V48L36 96Q34 102 40 102H80Q86 102 84 96L66 48V20" />
      <path d="M42 80H78" />
      <path d="M10 108H110" />
    </>
  ),
  guide: <path d="M60 20V102" />,
};

const DRAWINGS: Record<string, Drawing> = { furnace: FURNACE, pressure: PRESSURE, cold: COLD, electrolysis: ELECTROLYSIS };

/** Which drawing a lab id gets: the four known machines, else the flask. */
export function schematicFor(id: string): 'furnace' | 'pressure' | 'cold' | 'electrolysis' | 'flask' {
  return id in DRAWINGS ? (id as 'furnace' | 'pressure' | 'cold' | 'electrolysis') : 'flask';
}

/**
 * The blueprint of one lab machine. Power: on (lit: bright strokes and glow), standby (dimmer strokes, faint glow),
 * off (steel, no glow: the caller adds the locked treatment). Decorative.
 */
export function LabSchematic({ id, power }: { id: string; power: DevicePower }) {
  const d = DRAWINGS[id] ?? FLASK;
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" data-schematic={schematicFor(id)} data-power={power}
      className="lab-schem">
      <g className="lab-schem-fill">{d.fill}</g>
      {d.guide && <g className="lab-schem-guide">{d.guide}</g>}
      <g className="lab-schem-glow">{d.line}</g>
      <g className="lab-schem-line">{d.line}</g>
      {d.hot && <g className="lab-schem-hot">{d.hot}</g>}
    </svg>
  );
}
