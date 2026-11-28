export interface StepperProps {
  value: number;
  /** Lowest value; "−" is disabled at it. Default 1. */
  min?: number;
  /** Highest value; "+" is disabled at it. */
  max: number;
  onChange: (value: number) => void;
  /** Accessible names of the "−" and "+" buttons and of the number, e.g. "Giảm h2o", "Tăng h2o", "Số lượng h2o". */
  decLabel: string;
  incLabel: string;
  valueLabel: string;
}

/** A quantity picker: "−", the number, "+". Both buttons are 48 px cut-corner plates (tokens.css .hud-step). */
export function Stepper({ value, min = 1, max, onChange, decLabel, incLabel, valueLabel }: StepperProps) {
  return (
    <span className="flex items-center gap-1">
      <button type="button" aria-label={decLabel} disabled={value <= min} onClick={() => onChange(value - 1)} className="hud-step">
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M2 7h10" stroke="currentColor" strokeWidth="2.4" /></svg>
      </button>
      <span aria-label={valueLabel} className="w-8 text-center font-display text-xl font-semibold tabular-nums">{value}</span>
      <button type="button" aria-label={incLabel} disabled={value >= max} onClick={() => onChange(value + 1)} className="hud-step">
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14"><path d="M2 7h10M7 2v10" stroke="currentColor" strokeWidth="2.4" /></svg>
      </button>
    </span>
  );
}
