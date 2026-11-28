import {
  ACTIVATIONS,
  CATALYSTS,
  ENVIRONMENTS,
  PRESSURES_ATM,
  TEMPERATURES_C,
  type ConditionPrices,
  requiredItems,
  type Conditions,
  type Lab,
} from '@chemimon/shared';
import type { ReactNode } from 'react';
import { Instrument, OptionChip } from '../ui';
import { InstrumentPicture } from './InstrumentPicture';

export const DEFAULT_CONDITIONS: Conditions = {
  temperatureC: 25,
  pressureAtm: 1,
  catalyst: 'none',
  environment: 'air',
  activation: 'none',
};

const VI: Record<string, string> = {
  none: 'Không', air: 'Không khí', inert: 'Khí trơ', water: 'Nước', spark: 'Tia lửa', light: 'Ánh sáng', electric: 'Điện phân',
};
const vi = (v: string) => VI[v] ?? v;

/** The picked value's place in its list, 0..1 (the thermometer's column, the gauge's needle). */
const place = <T,>(values: readonly T[], v: T) => (values.length > 1 ? Math.max(0, values.indexOf(v)) / (values.length - 1) : 0);

/**
 * One condition as an instrument: its picture, its label and one chip per value. A chip keeps the value's text as its
 * accessible name; a price over 0 follows as "· N" (hidden from assistive tech), a locked value is disabled with "🔒"
 * and its reason ("Cần Lò cao"), which the chip shows on a second line.
 */
function Group<T extends string | number>({
  label,
  picture,
  values,
  value,
  fmt = String,
  price,
  lockedBy,
  onPick,
}: {
  label: string;
  picture: ReactNode;
  values: readonly T[];
  value: T;
  fmt?: (v: T) => string;
  price?: (v: T) => number;
  /** Text for why this value is locked (lab name, or a loading note); undefined when selectable. */
  lockedBy?: (v: T) => string | undefined;
  onPick(v: T): void;
}) {
  return (
    <Instrument role="group" aria-label={label} label={label} picture={picture} className="brd-instr">
      {values.map((v) => {
        const lock = lockedBy?.(v);
        return (
          <OptionChip key={String(v)} pressed={v === value} disabled={!!lock} onClick={() => onPick(v)}>
            {lock && <span aria-hidden>🔒 </span>}
            {fmt(v)}
            {lock && <span className="hud-opt-note">{lock}</span>}
            {price && price(v) > 0 && <span aria-hidden className="hud-opt-price">· {price(v)}</span>}
          </OptionChip>
        );
      })}
    </Instrument>
  );
}

/** The five condition instruments. Until `labs` (economy) loads, every non-default temperature, pressure, catalyst and activation is locked. With labs but no `owned`, only gated values are locked. */
export function ConditionPicker({ value, onChange, prices, labs, owned }: {
  value: Conditions;
  onChange(c: Conditions): void;
  prices?: ConditionPrices;
  labs?: Lab[];
  /** Item id to name for every lab and catalyst; owned ids are in `owned`. */
  owned?: { names: Record<string, string>; have: Set<string> };
}) {
  const lockedBy = <K extends keyof Conditions>(k: K) => (v: Conditions[K]): string | undefined => {
    if (!labs) return v === DEFAULT_CONDITIONS[k] || k === 'environment' ? undefined : 'Đang tải';
    const item = requiredItems({ ...DEFAULT_CONDITIONS, [k]: v }, labs)[0];
    if (!item) return undefined;
    if (!owned) return 'Đang tải';
    if (owned.have.has(item)) return undefined;
    const name = owned.names[item] ?? labs.find((l) => l.id === item)?.name ?? (item.startsWith('catalyst:') ? `Xúc tác ${item.slice(9)}` : item);
    return `Cần ${name}`;
  };
  const set = <K extends keyof Conditions>(k: K, v: Conditions[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="brd-instruments">
      <Group label="Nhiệt độ" picture={<InstrumentPicture kind="temperature" level={place(TEMPERATURES_C, value.temperatureC)} />}
        values={TEMPERATURES_C} value={value.temperatureC} fmt={(v) => `${String(v).replace('-', '−')} °C`} price={prices && ((v) => prices.temperatureC[v])} lockedBy={lockedBy('temperatureC')} onPick={(v) => set('temperatureC', v)} />
      <Group label="Áp suất" picture={<InstrumentPicture kind="pressure" level={place(PRESSURES_ATM, value.pressureAtm)} />}
        values={PRESSURES_ATM} value={value.pressureAtm} fmt={(v) => `${v} atm`} price={prices && ((v) => prices.pressureAtm[v])} lockedBy={lockedBy('pressureAtm')} onPick={(v) => set('pressureAtm', v)} />
      <Group label="Xúc tác" picture={<InstrumentPicture kind="catalyst" variant={value.catalyst} />}
        values={CATALYSTS} value={value.catalyst} fmt={vi} price={prices && ((v) => prices.catalyst[v])} lockedBy={lockedBy('catalyst')} onPick={(v) => set('catalyst', v)} />
      <Group label="Môi trường" picture={<InstrumentPicture kind="environment" variant={value.environment} />}
        values={ENVIRONMENTS} value={value.environment} fmt={vi} price={prices && ((v) => prices.environment[v])} onPick={(v) => set('environment', v)} />
      <Group label="Kích hoạt" picture={<InstrumentPicture kind="activation" variant={value.activation} />}
        values={ACTIVATIONS} value={value.activation} fmt={vi} price={prices && ((v) => prices.activation[v])} lockedBy={lockedBy('activation')} onPick={(v) => set('activation', v)} />
    </div>
  );
}
