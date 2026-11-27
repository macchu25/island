import { EXTRACTOR_CAP, EXTRACTOR_ELEMENTS } from '@chemimon/shared';
import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { useCatalog, useClaimExtractor, useMe } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { Chevron, ExtractorIcon } from '../hud/icons';
import { PULSE_CLASSES, useUi } from '../state/ui';
import { Button } from '../ui';

const ERRORS: Record<string, string> = {
  EXTRACTOR_NOT_ELIGIBLE: 'Nguyên tố này không nhận được.',
  EXTRACTOR_COOLDOWN: 'Máy chiết xuất đang nghỉ, hãy chờ thêm.',
  EXTRACTOR_CAP: 'Bạn đã có đủ 12 nguyên tố này.',
};

export function ExtractorButton() {
  const me = useMe().data;
  const catalog = useCatalog().data;
  const optionLabel = (chemicalId: string) => {
    const chem = catalog?.chemicals.find((c) => c.id === chemicalId);
    return chem ? `${formatFormula(chem.formula)} · ${chem.name}` : chemicalId;
  };
  const claim = useClaimExtractor();
  const pulsing = useUi((s) => s.pulse === 'extractor');
  const [id, setId] = useState<string>(EXTRACTOR_ELEMENTS[0]);
  const [now, setNow] = useState(() => Date.now());
  const next = me?.extractor.nextClaimAt ? Date.parse(me.extractor.nextClaimAt) : 0;
  useEffect(() => {
    if (next <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [next]);
  const wait = Math.max(0, Math.ceil((next - now) / 1000));
  const count = me?.inventory.find((s) => s.chemicalId === id)?.count ?? 0;
  const capped = count >= EXTRACTOR_CAP;
  const label = capped ? `Đã đủ ${EXTRACTOR_CAP}` : wait > 0 ? `Chờ ${wait}s` : 'Nhận';
  const err = claim.error instanceof ApiError ? (ERRORS[claim.error.code] ?? claim.error.message) : claim.error ? 'Lỗi không xác định.' : null;
  // A machine tile: the extractor's schematic, the element chooser (a real <select>), "Nhận" (or the wait / cap text).
  return (
    <div data-testid="extractor" data-pulse={pulsing || undefined}
      className={`hud-panel flex flex-col gap-2.5 p-3 font-body text-fg ${pulsing ? PULSE_CLASSES : ''}`}>
      <div className="flex items-center gap-2.5">
        <span className="text-hud"><ExtractorIcon /></span>
        <span className="hud-select flex-1">
          <select aria-label="Nguyên tố" value={id} onChange={(e) => setId(e.target.value)}>
            {EXTRACTOR_ELEMENTS.map((e) => <option key={e} value={e}>{optionLabel(e)}</option>)}
          </select>
          <Chevron />
        </span>
        <Button variant="primary" className="shrink-0" disabled={capped || wait > 0 || claim.isPending}
          onClick={() => claim.mutate({ chemicalId: id })}>{label}</Button>
      </div>
      {err && (
        <div className="hud-note hud-note--err flex items-center gap-2.5 px-3 py-3">
          <span aria-hidden="true" className="hud-mark text-sm">!</span>
          <p role="alert" className="min-w-0 break-words text-sm font-semibold">{err}</p>
        </div>
      )}
    </div>
  );
}
