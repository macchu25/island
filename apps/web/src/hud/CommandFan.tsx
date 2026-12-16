import { useCallback, useEffect, useId, useRef, useState, type ComponentType, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import { useUi, type Panel } from '../state/ui';
import { BookIcon, BreedIcon, CloseIcon, CloudIcon, FlaskIcon, GearIcon, MarketIcon, ShipIcon, SlidersIcon, TableIcon } from './icons';
import { useReadyCounts, type ReadyCounts } from './useReadyCounts';

/** The rooms the fan opens, in the order the top bar had them. Each label is the button's accessible name. */
export const NAV: { panel: Panel; label: string; Icon: ComponentType<{ size?: number }>; pip?: keyof ReadyCounts }[] = [
  { panel: 'breeding', label: 'Lai tạo', Icon: BreedIcon, pip: 'breeding' },
  { panel: 'market', label: 'Chợ', Icon: MarketIcon },
  { panel: 'expedition', label: 'Khai thác', Icon: ShipIcon, pip: 'expedition' },
  { panel: 'workshop', label: 'Xưởng', Icon: GearIcon, pip: 'workshop' },
  { panel: 'labs', label: 'Thí nghiệm', Icon: FlaskIcon },
  { panel: 'codex', label: 'Codex', Icon: BookIcon },
  { panel: 'table', label: 'Bảng tuần hoàn', Icon: TableIcon },
];
export const SETTINGS_LABEL = 'Cài đặt';

/** Open animation: the item next to the command button first, then one every STAGGER_MS toward the left. */
export const STAGGER_MS = 28;

/** A mint count badge ("ready"); its digits extend the button's accessible description. */
function Pip({ id, n, className = '' }: { id: string; n: number; className?: string }) {
  return <span id={id} aria-hidden="true" className={`hud-pip ${className}`}>{n}</span>;
}

/**
 * The command button opens the rooms, Cloud Hill (from home) and settings in a row to its left.
 * Closed: a round button with the flask and a pulsing ring (still under reduced motion), and the total of the ready
 * pips. Open: an X; the items slide out one after another (transform and opacity only).
 * Clicking outside, Escape, or choosing an item closes it. Focus goes to the first item on open and back to the command
 * button on close (before a room or the settings panel opens, so they give focus back to it). Arrow keys, Home and End
 * move between the items. `onOpenChange` lets the HUD dim and disable the right column while the fan is open.
 */
export function CommandFan({ onSettings, onOpenChange }: { onSettings(): void; onOpenChange?(open: boolean): void }) {
  const openPanel = useUi((s) => s.open);
  const home = useUi((s) => s.scene === 'home');
  const fly = useUi((s) => s.fly);
  const counts = useReadyCounts();
  const total = counts.breeding + counts.workshop + counts.expedition;
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const cmd = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const fanId = useId();
  const pipId = useId();
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) cmd.current?.focus();
  }, []);

  useEffect(() => onOpenChangeRef.current?.(open), [open]);

  useEffect(() => {
    if (!open) return;
    items.current[0]?.focus();
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && wrap.current?.contains(e.target)) return;
      // Focus goes back to the command button only when it was in the fan (a click on another control keeps its own).
      close(wrap.current?.contains(document.activeElement) ?? false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  // Focus moved by keyboard to a control outside the fan and its button (Shift+Tab to a running row): close, and leave
  // focus where it went. A window blur (no element gets focus) keeps the fan open.
  const onFocusOut = (e: FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget;
    if (open && to instanceof Node && !wrap.current?.contains(to)) close(false);
  };

  const choose = (action: () => void) => {
    close(true);
    action();
  };

  const onFanKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const list = items.current.filter((b): b is HTMLButtonElement => b !== null);
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowUp: at - 1, ArrowLeft: at - 1, ArrowDown: at + 1, ArrowRight: at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list[(to + list.length) % list.length]?.focus();
  };

  const entries = [
    ...NAV.map(({ panel, label, Icon, pip }) => ({ key: panel, label, Icon, count: pip ? counts[pip] : 0, quiet: false, act: () => openPanel(panel) })),
    ...(home ? [{ key: 'cloud', label: 'Đồi Mây', Icon: CloudIcon, count: 0, quiet: false, act: () => fly('cloud') }] : []),
    { key: 'settings', label: SETTINGS_LABEL, Icon: SlidersIcon, count: 0, quiet: true, act: onSettings },
  ];

  return (
    <div ref={wrap} className="hud-cmd-wrap" data-open={open || undefined} onBlur={onFocusOut}>
      <ul id={fanId} className="hud-fan" inert={!open} onKeyDown={onFanKey}>
        {entries.map((it, i) => {
          const pid = `${fanId}-pip-${i}`;
          const style = { '--d': `${(entries.length - 1 - i) * STAGGER_MS}ms` } as CSSProperties;
          return (
            <li key={it.key} data-room={it.key} className="hud-fan-item" style={style}>
              <button
                ref={(el) => { items.current[i] = el; }}
                type="button"
                className={`hud-fan-btn${it.quiet ? ' hud-fan-btn--quiet' : ''}`}
                aria-describedby={it.count > 0 ? pid : undefined}
                onClick={() => choose(it.act)}
              >
                <span aria-hidden="true" className="hud-fan-glow" />
                <span aria-hidden="true" className="hud-fan-face"><it.Icon size={32} /></span>
                {it.count > 0 && <Pip id={pid} n={it.count} className="hud-fan-pip" />}
                <span className="hud-fan-label hud-panel">{it.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div data-hud className="hud-cmd-slot">
        <button
          ref={cmd}
          type="button"
          className="hud-cmd"
          aria-expanded={open}
          aria-controls={fanId}
          aria-label={open ? 'Đóng menu' : 'Mở menu'}
          aria-describedby={!open && total > 0 ? pipId : undefined}
          onClick={() => (open ? close(true) : setOpen(true))}
        >
          <span aria-hidden="true" className="hud-cmd-pulse" />
          <span aria-hidden="true" className="hud-cmd-glow" />
          <span aria-hidden="true" className="hud-cmd-face">
            <span className="hud-cmd-flask"><FlaskIcon size={54} /></span>
            <span className="hud-cmd-x"><CloseIcon size={46} /></span>
          </span>
        </button>
        {!open && total > 0 && <Pip id={pipId} n={total} className="hud-cmd-pip" />}
      </div>
    </div>
  );
}
