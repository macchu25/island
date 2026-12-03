import { useEffect, useState } from 'react';
import { useExpeditions, useMe, useWorkshop } from '../api/queries';

export interface ReadyCounts {
  /** Breeding sessions finished and not harvested. */
  breeding: number;
  /** Workshop jobs finished and not collected. */
  workshop: number;
  /** Expedition trips back and not collected. */
  expedition: number;
}

const due = (readyAt: string, now: number) => new Date(readyAt).getTime() <= now;

/**
 * What is ready to collect, from the data the island's running lists already hold (no new request), on the lists' own
 * rule: a row is ready once its `readyAt` has passed (a 1 s clock), whatever its status says until the next refetch.
 */
export function useReadyCounts(): ReadyCounts {
  const sessions = useMe().data?.sessions;
  const jobs = useWorkshop().data?.jobs;
  const trips = useExpeditions().data?.trips;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return {
    breeding: (sessions ?? []).filter((s) => s.status !== 'collected' && due(s.readyAt, now)).length,
    workshop: (jobs ?? []).filter((j) => j.status === 'running' && due(j.readyAt, now)).length,
    expedition: (trips ?? []).filter((t) => t.status === 'running' && due(t.readyAt, now)).length,
  };
}
