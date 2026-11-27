import type { CollectResponse } from '@chemimon/shared';
import { ErrorNote } from '../hud/RunNotes';
import { Button, StatusLight, TimeIcon } from '../ui';
import { useSessions } from './useSessions';

export function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Running breeding sessions on the island (outside the breeding room): what went in, the time left, then "Thu hoạch".
 * The breeding room draws the same sessions as incubators (IncubatorRack).
 */
export function SessionList({ onCollected }: { onCollected(r: CollectResponse): void }) {
  const { sessions, now, error, collecting, doCollect, inputs } = useSessions(onCollected);
  if (sessions.length === 0) return null;
  // One kit row per session: a status light, what went in, the time left (or "Xong" in mint), "Thu hoạch".
  return (
    <section aria-label="Máy đang chạy" className="flex flex-col gap-2 font-body text-fg">
      <ul className="flex flex-col gap-2">
        {sessions.map((s) => {
          const left = new Date(s.readyAt).getTime() - now;
          const ready = left <= 0;
          return (
            <li key={s.id} data-testid="session" data-state={ready ? 'done' : 'running'}
              className={`hud-panel hud-run pointer-events-auto ${ready ? 'hud-incub--done' : ''}`}>
              <StatusLight tone={ready ? 'ok' : 'standby'} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="break-words font-semibold">{inputs(s)}</p>
                <p className={`mt-0.5 flex items-center gap-1.5 tabular-nums ${ready ? 'font-semibold text-ok' : 'text-fg-soft'}`}>
                  {!ready && <TimeIcon size={18} />}
                  <span>{ready ? 'Xong' : formatRemaining(left)}</span>
                </p>
              </div>
              <Button variant="primary" className="shrink-0" disabled={!ready || collecting} onClick={() => doCollect(s.id)}>Thu hoạch</Button>
            </li>
          );
        })}
      </ul>
      {error && <ErrorNote message={error} />}
    </section>
  );
}
