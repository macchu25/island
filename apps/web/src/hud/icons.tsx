import type { ReactNode } from 'react';

/*
 * Line icons of the island HUD, in the kit's line language: a 24-unit grid, thin round strokes in currentColor, no fill,
 * readable at 20 to 24 px. All are decorative (aria-hidden): the label next to each icon is the accessible name.
 */

export function CloudIcon({ size }: { size?: number }) {
  return <Line size={size}><path d="M6 17a4 4 0 1 1 .6-8A6.2 6.2 0 0 1 18.5 10a3.5 3.5 0 0 1 0 7H15M5 20h7a2 2 0 1 0-2-2M4 14h7" /></Line>;
}

function Line({ size = 22, children }: { size?: number; children: ReactNode }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      {children}
    </svg>
  );
}

type IconProps = { size?: number };

/** Lai tạo: two pods joined by a tube, a bubble in each. */
export const BreedIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <rect x="2.5" y="5" width="7" height="14" rx="3.5" />
    <rect x="14.5" y="5" width="7" height="14" rx="3.5" />
    <path d="M9.5 12h5" />
    <circle cx="6" cy="14.5" r="1.1" />
    <circle cx="18" cy="10" r="1.1" />
  </Line>
);

/** Chợ: a stall, its scalloped awning over a counter and a door. */
export const MarketIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M3 9.5L5 4h14l2 5.5" />
    <path d="M3 9.5a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0" />
    <path d="M5 12.2V20h14v-7.8" />
    <path d="M10 20v-4.5h4V20" />
  </Line>
);

/** Khai thác: a ship with a mast and two sails over a wave. */
export const ShipIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M12 3v12" />
    <path d="M12 4.5l6 8.5h-6" />
    <path d="M12 7l-4.5 6H12" />
    <path d="M3.5 15h17l-2.6 4H6.1z" />
    <path d="M3 21.5c1.5 0 1.5-.8 3-.8s1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8" />
  </Line>
);

/** Outline of a gear with 8 teeth around (12, 12), as one closed path. */
const GEAR = (() => {
  const pts: string[] = [];
  const at = (r: number, a: number) => `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
  const step = Math.PI / 4;
  for (let i = 0; i < 8; i++) {
    const a = i * step;
    pts.push(at(6.6, a - step * 0.42), at(9.4, a - step * 0.24), at(9.4, a + step * 0.24), at(6.6, a + step * 0.42));
  }
  return `M${pts.join('L')}Z`;
})();

/** Xưởng: a gear. */
export const GearIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d={GEAR} />
    <circle cx="12" cy="12" r="2.8" />
  </Line>
);

/** Thí nghiệm: a flask with a liquid line. */
export const FlaskIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M9 3h6" />
    <path d="M10 3v6.2L4.6 18.6A1.6 1.6 0 006 21h12a1.6 1.6 0 001.4-2.4L14 9.2V3" />
    <path d="M7.3 15h9.4" />
  </Line>
);

/** Codex: an open book, the spine in the middle. */
export const BookIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M12 6.5C10 5 7 4.5 3 5v13.5c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5z" />
    <path d="M12 6.5V20" />
  </Line>
);

/** Bảng tuần hoàn: the table's outline in cells (two tall end columns, a gap at the top in the middle). */
export const TableIcon = ({ size }: IconProps) => {
  const cells: [number, number][] = [[0, 0], [4, 0], [0, 1], [1, 1], [3, 1], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2]];
  return (
    <Line size={size}>
      {cells.map(([c, r]) => <rect key={`${c}-${r}`} x={2 + c * 4} y={5 + r * 5} width="3.2" height="4" rx="0.6" />)}
    </Line>
  );
};

/** Đăng xuất: a door frame with an arrow going out. */
export const ExitIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M13.5 4H5v16h8.5" />
    <path d="M10 12h10.5" />
    <path d="M17.5 8.5L21 12l-3.5 3.5" />
  </Line>
);

/** Cài đặt: three sliders (the gear is Xưởng's). */
export const SlidersIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M4 6h10M18 6h2M4 12h3M11 12h9M4 18h12" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </Line>
);

/** A speaker with two sound waves (the volume rows). */
export const SpeakerIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M3.5 9.5H7L11.5 5.5v13L7 14.5H3.5z" />
    <path d="M15 9a4 4 0 010 6" />
    <path d="M17.8 6.4a7.6 7.6 0 010 11.2" />
  </Line>
);

/** Close: an X (the open command button, "Đóng"). */
export const CloseIcon = ({ size }: IconProps) => (
  <Line size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Line>
);

/** The extractor: a housing with a gauge, a probe going down into a sample. Drawn on a 32-unit grid. */
export function ExtractorIcon({ size = 32 }: IconProps) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor"
      strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <rect x="5" y="3" width="22" height="12" rx="2" />
      <circle cx="11" cy="9" r="2.6" />
      <path d="M11 9l1.4-1.4" />
      <path d="M17 7h6M17 11h6" />
      <path d="M10 15v3h12v-3" />
      <path d="M16 18v4" />
      <path d="M16 22l-3.5 2v3.5L16 29.5l3.5-2V24z" />
    </svg>
  );
}

/** A small downward chevron (the chooser and the quest toggle). */
export function Chevron({ size = 12 }: IconProps) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 12 12" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M2.5 4.5L6 8l3.5-3.5" />
    </svg>
  );
}
