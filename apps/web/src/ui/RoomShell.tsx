import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ErrorStrip } from './ErrorStrip';
import { enterRoom } from './roomPresence';

/**
 * A room's accent. The three channels are "R G B" (CSS adds the alpha): the main accent (edges, primary buttons, rings),
 * its bright form (hover) and a pale form (highlights in lit glass). `ink` is the label colour on a filled accent plate
 * (keep it at 4.5:1 or more on `rgb`), `title` the glowing title letters.
 */
export interface AccentPalette {
  rgb: string;
  bright: string;
  pale: string;
  ink: string;
  title: string;
}

const CYAN: AccentPalette = { rgb: '34 227 245', bright: '125 242 252', pale: '160 248 255', ink: '#03202a', title: '#bff8ff' };
/* Industrial amber (#FF9F43): ink 8.6:1 on it, 7.7:1 on hull; title 12.7:1 on hull. */
const AMBER: AccentPalette = { rgb: '255 159 67', bright: '255 196 122', pale: '255 216 168', ink: '#2a1300', title: '#ffe2c0' };
/* Cold indigo (#7A8CFF), a saturated blue-violet, not a pastel: ink 6.4:1 on it, 5.3:1 on hull; title 12.5:1 on hull. */
const INDIGO: AccentPalette = { rgb: '122 140 255', bright: '166 180 255', pale: '196 206 255', ink: '#070b2e', title: '#dfe4ff' };
/* Ultraviolet (#BA68FF), the light of a sterile cloning lab: a saturated violet, not a pink or a pastel. Ink 6.0:1 on it,
   4.9:1 on hull; title 12.6:1 on hull. Hue 273°: 41° from indigo, 54° from the magenta of errors. */
const VIOLET: AccentPalette = { rgb: '186 104 255', bright: '208 150 255', pale: '226 196 255', ink: '#12052a', title: '#efe0ff' };
/* Ice silver (#C9D6E6), the cold light of a data archive. Its hue (213°) is only 19° from indigo and 28° from cyan: it is
   told apart from the four coloured accents by its low saturation (0.13 against 0.52 or more), a near-neutral metal,
   not a pastel tint. Ink 12.6:1 on it, 10.7:1 on hull; title 14.6:1 on hull. */
const SILVER: AccentPalette = { rgb: '201 214 230', bright: '228 236 245', pale: '240 245 251', ink: '#0b1420', title: '#f2f6fb' };

/** Accent of each room. Codex and the periodic table share 'codex'. Style 4: a room that has not moved to this style
 * yet glows cyan; it gets its own palette here when it moves. Lime stays the colour of Xu in every room. */
export const ROOM_ACCENTS = {
  market: CYAN,
  expedition: CYAN,
  workshop: AMBER,
  labs: INDIGO,
  breeding: VIOLET,
  codex: SILVER,
} as const satisfies Record<string, AccentPalette>;
export type RoomAccent = keyof typeof ROOM_ACCENTS;

/**
 * The CSS channels of a room's accent, for a layer that shows a room's colours outside its frame (a result shown over
 * the room). Put them on an element with the class `room-accent`, where tokens.css builds --hud, --line, ... from them.
 */
export function accentVars(accent: RoomAccent): CSSProperties {
  const palette: AccentPalette = ROOM_ACCENTS[accent];
  return {
    '--hud-rgb': palette.rgb,
    '--hud-bright-rgb': palette.bright,
    '--hud-pale-rgb': palette.pale,
    '--hud-ink': palette.ink,
    '--title': palette.title,
  } as CSSProperties;
}

export interface RoomTab {
  id: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
}

export interface RoomShellProps {
  /** Accessible name of the dialog, and the text on the holo title plate. */
  name: string;
  accent: RoomAccent;
  /** Scene image behind the room from 640 px wide. Optional: without it the room is the deep-sea colour. */
  backdrop?: string;
  /** Scene strip (about 160 px) at the top of the room on a phone. Optional: without it the strip is a night gradient. */
  band?: string;
  onClose: () => void;
  tabs?: RoomTab[];
  /** Shown as the error strip at the head of the room (role="alert"). */
  error?: string | null;
  /** Sticky action bar under the scrolling body. */
  footer?: ReactNode;
  /** data-testid of the room's outer layer (keeps the panels' existing ids, e.g. "market-backdrop"). Clicking it does nothing. */
  testId?: string;
  /** The title is a direct child of the room frame (no header row), so the heading's parent is the whole room. For a
   *  room without tabs whose tests find the room from its heading (the Codex). Looks the same. */
  headingInFrame?: boolean;
  children?: ReactNode;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The frame every room uses. It covers the whole screen at every size (100dvh, inside the phone's safe areas).
 * From 640 px the scene fills the screen behind the room; on a phone the scene band sits on top and the dark body below.
 * Only Escape and the "Đóng" button close it. Focus moves into the room when it opens and goes back to the opener
 * when it closes.
 */
export function RoomShell({ name, accent, backdrop, band, onClose, tabs, error, footer, testId = 'room-backdrop', headingInFrame = false, children }: RoomShellProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // The room covers the whole screen: what is behind it (the island) may stop drawing while it is open.
  useEffect(() => enterRoom(), []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);

  // Keep Tab inside the room while it is open (modal dialog).
  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };

  // The accent goes on the room frame; tokens.css builds --hud, --line, ... from it there.
  const style = {
    ...accentVars(accent),
    ...(backdrop ? { '--room-backdrop': `url("${backdrop}")` } : {}),
  } as CSSProperties;

  const title = (
    <h2 className={`${headingInFrame ? 'room-title relative z-10 ' : ''}hud-plate hud-plate--title max-w-full break-words font-display text-[1.75rem] font-semibold leading-tight sm:text-[2rem]`}>
      <svg aria-hidden="true" width="16" height="18" viewBox="0 0 16 18" className="shrink-0">
        <path d="M8 1.5l6 3.5v8L8 16.5 2 13V5z" fill="none" strokeWidth="1.6" style={{ stroke: 'var(--hud)' }} />
        <path d="M8 6l2.6 1.5v3L8 12l-2.6-1.5v-3z" style={{ fill: 'var(--xu)' }} />
      </svg>
      {name}
    </h2>
  );
  const tabList = tabs && tabs.length > 0 && (
    <div role="tablist" className={`${headingInFrame ? 'room-title-tabs ' : ''}flex flex-wrap gap-1.5`}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.selected} onClick={t.onSelect} className="hud-tab">
          {t.label}
        </button>
      ))}
    </div>
  );

  return (
    <div data-testid={testId} className="room-viewport fixed inset-x-0 top-0 z-20 bg-abyss">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} onKeyDown={trapTab}
        data-backdrop={backdrop ? '' : undefined} style={style}
        className="room-frame relative flex h-full w-full flex-col overflow-hidden font-body text-fg outline-none motion-safe:animate-room-in">
        {/* Phone scene band: height reserved with or without its image. */}
        <div aria-hidden="true" className="room-band shrink-0 sm:hidden"
          style={band ? ({ '--room-band': `url("${band}")` } as CSSProperties) : undefined} />

        <button type="button" aria-label="Đóng" onClick={onClose} className="room-close hud-close z-20">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />
          </svg>
        </button>

        {headingInFrame ? (
          <>
            {/* The same header, flat: the title, the tabs and the lit rule are children of the frame. */}
            {title}
            {tabList}
            <div aria-hidden="true" className="room-rule shrink-0" />
          </>
        ) : (
          <div className="room-head relative z-10 flex shrink-0 flex-col items-start gap-3 px-4 pb-3 max-sm:-mt-9 sm:flex-row sm:items-center sm:gap-8 sm:px-8 sm:pb-4 sm:pr-24 sm:pt-5">
            {title}
            {tabList}
          </div>
        )}

        {error && <ErrorStrip message={error} className="mx-4 mt-3 shrink-0 sm:mx-8" />}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4 sm:px-8">{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-line bg-[var(--glass-deep)] px-4 py-3 sm:px-8">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
