import type { CollectResponse, SessionView } from '@chemimon/shared';
import { useEffect, useRef, useState } from 'react';
import { useCatalog, useMe } from '../api/queries';
import { formatFormula } from '../monsters/formatFormula';
import { errorMessage, useCollect } from './useBreeding';

/**
 * The player's breeding sessions that are not collected yet, a clock that ticks every second, and "Thu hoạch" with its
 * double-tap guard and error text. Shared by the list on the island (SessionList) and the incubators in the room.
 */
export function useSessions(onCollected: (r: CollectResponse) => void) {
  const me = useMe().data;
  const catalog = useCatalog().data;
  const collect = useCollect();
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const sessions: SessionView[] = (me?.sessions ?? []).filter((s) => s.status !== 'collected');
  const formulaOf = (id: string) => catalog?.chemicals.find((c) => c.id === id)?.formula ?? id;
  const label = (id: string) => {
    const f = catalog?.chemicals.find((c) => c.id === id)?.formula;
    return f ? formatFormula(f) : id;
  };
  const monster = (id: string) => catalog?.monsters.find((m) => m.chemicalId === id);
  const doCollect = (id: string) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    collect.mutate(id, {
      onSuccess: onCollected,
      onError: (e) => setError(errorMessage(e)),
      onSettled: () => { busy.current = false; },
    });
  };
  /** What went in, as the list has always written it: "2×H₂ + 1×O₂". */
  const inputs = (s: SessionView) => s.inputs.map((i) => `${i.count}×${label(i.chemicalId)}`).join(' + ');
  return { sessions, now, error, collecting: collect.isPending, doCollect, inputs, monster, formulaOf };
}
