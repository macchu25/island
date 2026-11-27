import { MAX_COUNT_PER_INPUT } from '@chemimon/shared';
import { formatFormula } from '../monsters/formatFormula';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { SwayThumb } from '../sway/SwayThumb';
import { SpecimenTank, Stepper } from '../ui';

export interface Slot {
  id: string;
  count: number;
}

/** One owned species as the room shows it. */
export interface Owned {
  id: string;
  name: string;
  formula: string;
  color: string;
  assetKey: string;
  count: number;
}

/** Size of the monster floating in a pod, px (the pod tank is 96 × 120 on a phone, 120 × 150 from 600 px). */
const SPECIMEN = 84;

/**
 * One pod of the breeding machine: a specimen tank and, beside or below it, what is in it.
 * Empty: a lit tank with its letter in the liquid and the hint ("Chọn quái bên dưới" for A, "(không bắt buộc)" for B).
 * Filled: the monster floats (and sways) in a tank tinted with its colour, the letter on the tank's base plate; its name
 * and formula, "Bỏ A" to take it out and the count stepper ("Giảm A", "Số lượng A", "Tăng A") up to min(4, owned).
 */
function Pod({ name, slot, info, onChange }: {
  name: 'A' | 'B';
  slot: Slot | null;
  info: Owned | undefined;
  onChange(s: Slot | null): void;
}) {
  const filled = slot && info;
  const max = info ? Math.min(MAX_COUNT_PER_INPUT, info.count) : 1;
  return (
    <div data-testid={`slot-${name}`} data-side={name === 'A' ? 'a' : 'b'} data-filled={filled ? '' : undefined} className="brd-pod">
      <span className="brd-pod-tank">
        {filled ? (
          <SpecimenTank seed={`pod-${info.id}`} tint={info.color} plate={<span className="brd-pod-plate">{name}</span>}>
            <SwayThumb kind="monsters" assetKey={info.assetKey} size={SPECIMEN}>
              <MonsterThumb assetKey={info.assetKey} color={info.color} formula={info.formula} size={SPECIMEN} loading="lazy" decoding="async" />
            </SwayThumb>
          </SpecimenTank>
        ) : (
          <SpecimenTank seed={`pod-${name}`}>
            <span className="brd-pod-letter">{name}</span>
          </SpecimenTank>
        )}
      </span>
      <div className="brd-pod-info">
        {filled ? (
          <>
            <div className="brd-pod-head">
              <div className="min-w-0 flex-1">
                <p className="brd-pod-name">{info.name}</p>
                <p className="brd-pod-formula">{formatFormula(info.formula)}</p>
              </div>
              <button type="button" aria-label={`Bỏ ${name}`} onClick={() => onChange(null)} className="hud-step brd-pod-drop">
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
                  <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
                </svg>
              </button>
            </div>
            <Stepper value={slot.count} max={max} onChange={(count) => onChange({ ...slot, count })}
              decLabel={`Giảm ${name}`} incLabel={`Tăng ${name}`} valueLabel={`Số lượng ${name}`} />
          </>
        ) : (
          <p className="brd-pod-hint">{name === 'A' ? 'Chọn quái bên dưới' : '(không bắt buộc)'}</p>
        )}
      </div>
    </div>
  );
}

/**
 * The breeding machine in the middle of the room: pod A and pod B, two specimen tanks joined by a conduit to the output
 * port between them. The conduit lights up while pod A holds a monster (the machine can start).
 */
export function BreedingMachine({ a, b, infoOf, onChangeA, onChangeB }: {
  a: Slot | null;
  b: Slot | null;
  infoOf(id: string | undefined): Owned | undefined;
  onChangeA(s: Slot | null): void;
  onChangeB(s: Slot | null): void;
}) {
  return (
    <div className="brd-machine hud-panel hud-panel--accent" data-flow={a ? '' : undefined}>
      <div className="brd-machine-in">
        <span aria-hidden="true" className="brd-conduit" />
        <Pod name="A" slot={a} info={infoOf(a?.id)} onChange={onChangeA} />
        <span aria-hidden="true" className="brd-port"><span>+</span></span>
        <Pod name="B" slot={b} info={infoOf(b?.id)} onChange={onChangeB} />
      </div>
    </div>
  );
}
