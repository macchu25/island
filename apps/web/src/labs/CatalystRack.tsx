import type { LabItemView, MonsterDef } from '@chemimon/shared';
import { SpecimenTank, StatusLight } from '../ui';
import { CATALYST_TINT, CatalystPicture, catalystCode } from './CatalystPicture';
import { LabFoot } from './LabFoot';
import { labState } from './labState';

const LIGHT = { owned: 'ok', buy: 'standby', off: 'off' } as const;
/** Size of the specimen floating in a rack tank, px. */
const SPECIMEN = 60;

/**
 * The catalyst rack: one glass panel with a shelf rail, each catalyst a specimen tank standing on it with its status
 * light, its name, what it opens and its state. Owned: the tank lit, a mint light, "Đã có". Can be bought: the tank lit,
 * a dim light, "Mua". Not usable yet: the tank powered down, the specimen dark behind the lock, "Chưa dùng được".
 * Phone: one catalyst per row, the tank left of its text. From 768 px: the four tanks side by side on one shelf.
 */
export function CatalystRack({ items, monsters, busy, onBuy }: {
  items: LabItemView[];
  /** Catalog monsters by chemical id (a catalyst "Fe" is the chemical "fe"). */
  monsters: Map<string, MonsterDef>;
  busy: boolean;
  onBuy(id: string): void;
}) {
  return (
    <div className="lab-rack hud-panel">
      <div className="lab-rack-in">
        {items.map((i) => {
          const state = labState(i);
          const code = catalystCode(i.id);
          const monster = monsters.get(code.toLowerCase());
          const off = state === 'off';
          return (
            <div key={i.id} data-testid="lab-item" data-state={state} role="group" aria-label={i.name} className="lab-slot">
              <span aria-hidden="true" className="lab-slot-bay">
                <span className="lab-slot-tank">
                  <SpecimenTank seed={i.id} tint={monster?.color ?? CATALYST_TINT[code]} off={off}>
                    <CatalystPicture code={code} monster={monster} size={SPECIMEN} off={off} />
                  </SpecimenTank>
                </span>
                <StatusLight tone={LIGHT[state]} className="lab-slot-light" />
              </span>
              <div className="lab-slot-text">
                <p className={`break-words font-display text-[1.05rem] font-semibold leading-tight ${off ? 'text-fg-soft' : 'text-fg'}`}>{i.name}</p>
                <p className="break-words text-sm leading-snug text-fg-soft">{i.opens}</p>
              </div>
              <div className="lab-slot-foot">
                <LabFoot state={state} price={i.price} busy={busy} onBuy={() => onBuy(i.id)} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
