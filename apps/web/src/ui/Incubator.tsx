import type { HTMLAttributes, ReactNode } from 'react';
import { SpecimenTank } from './SpecimenTank';
import { StatusLight } from './StatusLight';

export type IncubatorState = 'running' | 'done' | 'idle';

const PANEL: Record<IncubatorState, string> = {
  running: 'hud-panel',
  done: 'hud-panel hud-incub--done',
  idle: 'hud-panel hud-panel--muted',
};
const LIGHT = { running: 'standby', done: 'ok', idle: 'off' } as const;

/**
 * A timed process in a small specimen tank: the tank with its status light, the text beside it and a foot row (the
 * time left, or the action).
 * running: the tank lit with rising bubbles, a dim accent light. done: the tank lit but still, a mint light and a mint
 * edge (ready). idle: an empty bay, the tank powered down; the caller hides an idle bay from assistive tech.
 * The caller passes the time as text (with a TimeIcon); the incubator never shows a duration of its own.
 * Bubbles rise only while running (at most 10 in the small tank, as every kit tank).
 */
export function Incubator({ state, seed, tint, picture, children, foot, className = '', ...rest }: {
  state: IncubatorState;
  /** Seeds the tank's bubbles. */
  seed: string;
  /** The liquid's colour (#rrggbb); the room accent without it. */
  tint?: string;
  /** What incubates (a static picture); nothing in an idle bay. */
  picture?: ReactNode;
  children?: ReactNode;
  foot?: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  return (
    <div data-state={state} className={`hud-incub ${PANEL[state]} ${className}`.trim()} {...rest}>
      <span className="hud-incub-tank">
        <SpecimenTank size="sm" seed={seed} tint={tint} off={state === 'idle'} still={state === 'done'}>
          {picture}
        </SpecimenTank>
        <StatusLight tone={LIGHT[state]} className="hud-incub-light" />
      </span>
      <div className="hud-incub-body">{children}</div>
      {foot && <div className="hud-incub-foot">{foot}</div>}
    </div>
  );
}
