import type { HTMLAttributes, ReactNode } from 'react';
import { StatusLight } from './StatusLight';

export type DevicePower = 'on' | 'standby' | 'off';

const PANEL: Record<DevicePower, string> = {
  on: 'hud-panel hud-panel--accent',
  standby: 'hud-panel',
  off: 'hud-panel hud-panel--muted',
};
const LIGHT = { on: 'ok', standby: 'standby', off: 'off' } as const;

/**
 * A machine in its bay: a dark glass screen with a blueprint grid that shows the machine's picture, a status light in the
 * screen's corner, the text beside it and a foot row under a thin rule (a state label or the action).
 * Power: on (lit accent edge, mint light: the player owns it), standby (plain glass, dim light: it can be bought),
 * off (steel edge, unlit: not usable yet; the caller darkens the picture). The screen is decorative.
 * The bay is its own size container: from 320 px wide the screen sits left of the text (112 px square), below that the
 * screen spans the bay's width on top (170 px tall).
 */
export function DeviceBay({ power, picture, foot, children, className = '', ...rest }: {
  power: DevicePower;
  /** The machine's picture (an inline SVG or an image); it fills the screen's square. */
  picture: ReactNode;
  /** The row under the rule: a state label or a button. */
  foot: ReactNode;
  children: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  return (
    <div data-power={power} className={`hud-device ${PANEL[power]} ${className}`.trim()} {...rest}>
      <div className="hud-device-in">
        <span aria-hidden="true" className="hud-device-screen">
          <span className="hud-device-pic">{picture}</span>
          <StatusLight tone={LIGHT[power]} className="hud-device-light" />
        </span>
        <div className="hud-device-body">{children}</div>
        <div className="hud-device-foot">{foot}</div>
      </div>
    </div>
  );
}
