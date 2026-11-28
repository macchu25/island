import type { ReactNode } from 'react';

/**
 * The foot of a card, under a thin rule: what the player should know (usually a TimeIcon and the time) and the action.
 * The action sits beside the info when the footer is 360 px wide or more, else it takes a full row below it.
 */
export function CardFooter({ info, action }: { info: ReactNode; action: ReactNode }) {
  return (
    <div className="hud-foot">
      <span className="hud-foot-info">{info}</span>
      <span className="hud-foot-act">{action}</span>
    </div>
  );
}
