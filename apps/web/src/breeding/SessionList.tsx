import type { CollectResponse } from '@chemimon/shared';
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
  return (
    <section aria-label="Máy đang chạy" className="w-80 rounded bg-black/60 p-3 text-white">
      <ul>
        {sessions.map((s) => {
          const left = new Date(s.readyAt).getTime() - now;
          return (
            <li key={s.id} data-testid="session" className="mb-1 flex items-center gap-2 text-sm">
              <span className="flex-1">{inputs(s)}</span>
              <span>{left > 0 ? formatRemaining(left) : 'Xong'}</span>
              <button type="button" disabled={left > 0 || collecting} onClick={() => doCollect(s.id)}>Thu hoạch</button>
            </li>
          );
        })}
      </ul>
      {error && <p role="status" className="text-sm text-amber-300">{error}</p>}
    </section>
  );
}
