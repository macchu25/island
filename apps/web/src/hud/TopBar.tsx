import type { ComponentType } from 'react';
import { useLogout, useMe } from '../api/queries';
import { CoinCounter } from '../lab/CoinCounter';
import { useUi, type Panel } from '../state/ui';
import { BookIcon, BreedIcon, ExitIcon, FlaskIcon, GearIcon, MarketIcon, ShipIcon, TableIcon } from './icons';

/** The top bar's buttons, in the order they have always had. Each label is the button's accessible name. */
export const NAV: { panel: Panel; label: string; Icon: ComponentType<{ size?: number }> }[] = [
  { panel: 'breeding', label: 'Lai tạo', Icon: BreedIcon },
  { panel: 'market', label: 'Chợ', Icon: MarketIcon },
  { panel: 'expedition', label: 'Khai thác', Icon: ShipIcon },
  { panel: 'workshop', label: 'Xưởng', Icon: GearIcon },
  { panel: 'labs', label: 'Thí nghiệm', Icon: FlaskIcon },
  { panel: 'codex', label: 'Codex', Icon: BookIcon },
  { panel: 'table', label: 'Bảng tuần hoàn', Icon: TableIcon },
];

/**
 * The command bar over the island: brand, player name, Xu, then the navigation and "Đăng xuất". One plate (the kit
 * glass panel) across the top. From 640 px the navigation is a row inside the bar; below that the same buttons (one set
 * in the DOM, moved by CSS) form a 4 x 2 dock at the bottom of the screen. The header and the dock each carry `data-hud`,
 * so the island's start view keeps its buildings out of both.
 */
export function TopBar() {
  const me = useMe().data;
  const logout = useLogout();
  const open = useUi((s) => s.open);
  return (
    <header data-hud className="relative shrink-0 px-2 pt-2 sm:px-3 sm:pt-3">
      <div className="hud-panel pointer-events-auto flex flex-wrap items-center gap-x-4 px-4 py-1.5 font-body text-fg">
        <h1 className="hud-brand font-display text-lg font-semibold leading-[3rem]">CHEMIMON</h1>
        <span className="min-w-0 flex-1 basis-16 truncate text-sm leading-[3rem] text-fg-soft">{me?.player.displayName}</span>
        <CoinCounter />
        <nav data-hud className="hud-nav hud-panel pointer-events-auto sm:ml-auto">
          {NAV.map(({ panel, label, Icon }) => (
            <button key={panel} type="button" className="hud-nav-btn" onClick={() => open(panel)}>
              <Icon />
              <span>{label}</span>
            </button>
          ))}
          <span aria-hidden="true" className="hud-nav-sep" />
          <button type="button" className="hud-nav-btn hud-nav-btn--quiet" onClick={() => logout.mutate(undefined)}>
            <ExitIcon />
            <span>Đăng xuất</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
