import { span } from '../market/span';
import { useJobs } from './useJobs';

/**
 * Running workshop jobs on the island (outside the workshop room): "Đang làm X, còn N phút", then "Nhận". After a
 * collect, a result line shows what came back. The workshop room draws the same jobs as fabricator bays.
 */
export function JobList({ label = 'Việc đang làm' }: { label?: string }) {
  const { running, now, name, error, result, collecting, collect, hideResult } = useJobs();
  if (running.length === 0 && !result && !error) return null;
  return (
    <section aria-label={label} className="rounded bg-black/60 p-3 text-white">
      <ul>
        {running.map((j) => {
          const left = new Date(j.readyAt).getTime() - now;
          return (
            <li key={j.id} data-testid="job" className="mb-1 flex items-center gap-2 text-sm">
              <span className="flex-1">{left > 0 ? `Đang làm ${name(j.productId)}, còn ${span(left)}` : `${name(j.productId)} đã xong`}</span>
              {left <= 0 && <button type="button" disabled={collecting} onClick={() => collect(j.id)}>Nhận</button>}
            </li>
          );
        })}
      </ul>
      {result && (
        <div data-testid="job-result" className="mt-1 flex items-start gap-2 text-sm text-emerald-300">
          <p className="flex-1">{result}</p>
          <button type="button" aria-label="Ẩn kết quả" onClick={hideResult}>✕</button>
        </div>
      )}
      {error && <p role="status" className="text-sm text-amber-300">{error}</p>}
    </section>
  );
}
