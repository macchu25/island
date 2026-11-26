import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ErrorStrip } from './ErrorStrip';

/** Accent colour of each room (Global Constraints of the UI rooms plan). Codex and the periodic table share 'codex'. */
export const ROOM_ACCENTS = {
  market: 'var(--pink)',
  expedition: 'var(--water)',
  workshop: 'var(--brick)',
  labs: 'var(--violet)',
  breeding: 'var(--grass)',
  codex: 'var(--codex)',
} as const;
export type RoomAccent = keyof typeof ROOM_ACCENTS;

export interface RoomTab {
  id: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
}

export interface RoomShellProps {
  /** Accessible name of the dialog, and the text on the wooden sign. */
  name: string;
  accent: RoomAccent;
  /** Scene image behind the room from 640 px wide. Optional: without it the room is paper. */
  backdrop?: string;
  /** Scene strip (about 160 px) at the top of the room on a phone. Optional: without it the strip is the accent tint. */
  band?: string;
  onClose: () => void;
  tabs?: RoomTab[];
  /** Shown as the coral strip at the head of the room (role="alert"). */
  error?: string | null;
  /** Sticky action bar under the scrolling body. */
  footer?: ReactNode;
  /** data-testid of the dimmed margin (keeps the panels' existing ids, e.g. "market-backdrop"). */
  testId?: string;
  children?: ReactNode;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The frame every room uses. Desktop (>= 640 px): the room is inset over the dimmed island; a click on that margin closes it.
 * Phone: full screen, the scene band on top and the paper body below. Escape and the round "Đóng" button close it everywhere.
 * Focus moves into the room when it opens and goes back to the opener when it closes.
 */
export function RoomShell({ name, accent, backdrop, band, onClose, tabs, error, footer, testId = 'room-backdrop', children }: RoomShellProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // A drag or text selection that starts in the room and ends on the margin also fires click on the margin:
  // close only when the press began on the margin too.
  const pressedOnMargin = useRef(false);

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

  const style = {
    '--room-accent': ROOM_ACCENTS[accent],
    ...(backdrop ? { '--room-backdrop': `url("${backdrop}")` } : {}),
  } as CSSProperties;

  return (
    <div data-testid={testId}
      className="absolute inset-0 z-20 bg-[rgb(58_40_26/0.5)] motion-safe:animate-margin-in sm:p-6 lg:px-[6%] lg:py-8"
      onMouseDown={(e) => { pressedOnMargin.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        const fromMargin = pressedOnMargin.current;
        pressedOnMargin.current = false;
        if (fromMargin && e.target === e.currentTarget) onClose();
      }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} onKeyDown={trapTab}
        data-backdrop={backdrop ? '' : undefined} style={style}
        className="room-scope room-frame relative mx-auto flex h-full w-full max-w-[1600px] flex-col overflow-hidden font-body text-ink outline-none motion-safe:animate-room-in sm:rounded-[28px] sm:border-4 sm:border-wood sm:shadow-[0_6px_0_var(--wood-dark),0_24px_60px_-12px_rgb(30_20_10/0.6)]">
        {/* Phone scene band: height reserved with or without its image. */}
        <div aria-hidden="true" className="room-band h-40 shrink-0 sm:hidden"
          style={band ? ({ '--room-band': `url("${band}")` } as CSSProperties) : undefined} />

        <div className="relative z-10 flex shrink-0 items-start justify-center px-4 max-sm:-mt-8 sm:px-16 sm:pt-5">
          <h2 className="room-sign max-w-full break-words rounded-2xl px-9 pb-1.5 pt-2 text-center font-display text-2xl font-bold leading-tight text-wood-light sm:px-11 sm:text-[2rem]">
            {name}
          </h2>
        </div>
        <button type="button" aria-label="Đóng" onClick={onClose}
          className="absolute right-3 top-3 z-20 grid size-12 place-items-center rounded-full border-[3px] border-wood bg-paper text-wood shadow-[0_3px_0_var(--wood-dark)] outline-none enabled:hover:bg-white focus-visible:ring-4 focus-visible:ring-[var(--water)] motion-safe:transition-transform motion-safe:active:translate-y-[3px] motion-safe:active:shadow-none">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
            <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        </button>

        {tabs && tabs.length > 0 && (
          <div role="tablist" className="flex shrink-0 flex-wrap justify-center gap-2 px-4 pt-4">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={t.selected} onClick={t.onSelect}
                className={`min-h-12 rounded-full border-2 px-5 pb-1 font-display text-lg font-bold text-ink outline-none focus-visible:ring-4 focus-visible:ring-[var(--water)] ${
                  t.selected
                    ? 'border-room-edge bg-room-tint shadow-[0_3px_0_var(--room-edge)]'
                    : 'border-line bg-paper/90 text-ink-soft enabled:hover:bg-paper'
                }`}>
                {t.label}
              </button>
            ))}
          </div>
        )}

        {error && <ErrorStrip message={error} className="mx-4 mt-3 shrink-0 sm:mx-8" />}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4 sm:px-8">{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t-2 border-line bg-paper px-4 py-3 shadow-[0_-6px_16px_-10px_rgb(74_55_40/0.35)] sm:px-8">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
