import { ErrorNote, ResultNote } from '../hud/RunNotes';
import { span } from '../market/span';
import { Button, StatusLight, TimeIcon } from '../ui';
import { useJobs } from './useJobs';

/**
 * Running workshop jobs on the island (outside the workshop room): "Đang làm X, còn N phút", then "Nhận". After a
 * collect, a result line shows what came back. The workshop room draws the same jobs as fabricator bays.
 */
export function JobList({ label = 'Việc đang làm' }: { label?: string }) {
  const { running, now, name, error, result, collecting, collect, hideResult } = useJobs();
  if (running.length === 0 && !result && !error) return null;
  // One kit row per job: a status light, "Đang làm X, còn N" after a clock (or "X đã xong" in mint), then "Nhận".
  return (
    <section aria-label={label} className="flex flex-col gap-2 font-body text-fg">
      <ul className="flex flex-col gap-2">
        {running.map((j) => {
          const left = new Date(j.readyAt).getTime() - now;
          const ready = left <= 0;
          return (
            <li key={j.id} data-testid="job" data-state={ready ? 'done' : 'running'}
              className={`hud-panel hud-run pointer-events-auto ${ready ? 'hud-incub--done' : ''}`}>
              <StatusLight tone={ready ? 'ok' : 'standby'} />
              {!ready && <TimeIcon size={18} />}
              {/* On a phone the line is cut before "còn N", so the time stays whole; the text is the same sentence. */}
              <p className={`min-w-0 flex-1 break-words text-sm max-sm:flex ${ready ? 'font-semibold text-ok' : ''}`}>
                {ready ? <span className="max-sm:truncate">{`${name(j.productId)} đã xong`}</span> : (
                  <>
                    <span className="max-sm:min-w-0 max-sm:truncate">{`Đang làm ${name(j.productId)}, `}</span>
                    <span className="max-sm:ml-1 max-sm:shrink-0 max-sm:whitespace-nowrap">{`còn ${span(left)}`}</span>
                  </>
                )}
              </p>
              {ready && <Button variant="primary" className="shrink-0" disabled={collecting} onClick={() => collect(j.id)}>Nhận</Button>}
            </li>
          );
        })}
      </ul>
      {result && <ResultNote testId="job-result" onHide={hideResult}><p>{result}</p></ResultNote>}
      {error && <ErrorNote message={error} />}
    </section>
  );
}
