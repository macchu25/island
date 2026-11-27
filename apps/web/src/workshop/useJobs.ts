import { useEffect, useRef, useState } from 'react';
import { useCollectJob, useWorkshop } from '../api/queries';
import { workshopError } from './errors';

/**
 * The running workshop jobs on a 1 s clock, and "Nhận" for a finished one. Shared by the island's job list and the
 * workshop room's fabricator bays: both show the same copy ("Đang làm X, còn N phút", "X đã xong", "Nhận về: …").
 */
export function useJobs() {
  const data = useWorkshop().data;
  const collect = useCollectJob();
  const busy = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const running = (data?.jobs ?? []).filter((j) => j.status === 'running');
  const product = (id: string) => data?.products.find((p) => p.id === id);
  const name = (id: string) => product(id)?.name ?? id;
  const doCollect = (id: string) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    collect.mutate(id, {
      onSuccess: (body) => setResult(`Nhận về: ${body.product.count} ${name(body.product.productId)}`),
      onError: (e) => { setResult(null); setError(workshopError(e)); },
      onSettled: () => { busy.current = false; },
    });
  };
  return {
    running, now, product, name, error, result,
    collecting: collect.isPending,
    collect: doCollect,
    hideResult: () => setResult(null),
  };
}
