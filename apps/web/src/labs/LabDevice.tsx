import type { LabItemView } from '@chemimon/shared';
import { DeviceBay, Silhouette } from '../ui';
import { LabFoot } from './LabFoot';
import { LabSchematic } from './LabSchematic';
import { POWER, labState } from './labState';

/**
 * One lab machine in its device bay: its blueprint on the screen, its name and what it opens, and its state.
 * Owned: the blueprint lit in the accent, a mint light, "Đã có". Can be bought: the blueprint on standby and "Mua".
 * Not usable yet: the blueprint in dark steel behind scan lines and a lock badge, "Chưa dùng được".
 */
export function LabDevice({ item, busy, onBuy }: { item: LabItemView; busy: boolean; onBuy(): void }) {
  const state = labState(item);
  const power = POWER[state];
  const picture = <LabSchematic id={item.id} power={power} />;
  return (
    <DeviceBay data-testid="lab-item" data-state={state} role="group" aria-label={item.name} power={power}
      picture={state === 'off' ? <Silhouette>{picture}</Silhouette> : picture}
      foot={<LabFoot state={state} price={item.price} busy={busy} onBuy={onBuy} />}>
      <p className={`break-words font-display text-[1.1rem] font-semibold leading-tight ${state === 'off' ? 'text-fg-soft' : 'text-fg'}`}>
        {item.name}
      </p>
      <p className="break-words text-sm leading-snug text-fg-soft">{item.opens}</p>
    </DeviceBay>
  );
}
