import { BREEDING_SLOTS, type CollectResponse, type SessionView } from '@chemimon/shared';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { Button, Incubator, TimeIcon } from '../ui';
import { formatRemaining } from './SessionList';
import { useSessions } from './useSessions';

/** Size of the monster picture in an incubator tank, px. */
const THUMB = 40;

/**
 * The breeding room's incubators, one per breeding slot (BREEDING_SLOTS). A session is an incubator with what went in
 * ("2×H₂ + 1×O₂"), the time left beside a static time mark, and "Thu hoạch", disabled until it is ready, exactly as
 * the island list. Running: bubbles rise in the lit tank. Ready: the tank stands still, the light and the edge turn mint
 * and the time reads "Xong". Free slots are empty, powered-down bays, hidden from assistive tech.
 */
export function IncubatorRack({ onCollected }: { onCollected(r: CollectResponse): void }) {
  const { sessions, now, error, collecting, doCollect, inputs, monster, formulaOf } = useSessions(onCollected);
  const idle = Math.max(0, BREEDING_SLOTS - sessions.length);
  const bays = Array.from({ length: idle }, (_, i) => (
    <li key={`idle-${i}`} aria-hidden="true">
      <Incubator state="idle" seed={`idle-${i}`} />
    </li>
  ));
  if (sessions.length === 0) return <ul aria-hidden="true" className="brd-incubators">{bays}</ul>;

  const bay = (s: SessionView) => {
    const left = new Date(s.readyAt).getTime() - now;
    const done = left <= 0;
    const first = monster(s.inputs[0]?.chemicalId ?? '');
    return (
      <li key={s.id} data-testid="session">
        <Incubator state={done ? 'done' : 'running'} seed={`session-${s.id}`} tint={first?.color}
          picture={first && <MonsterThumb assetKey={first.assetKey} color={first.color} formula={formulaOf(first.chemicalId)} size={THUMB} loading="lazy" decoding="async" />}
          foot={(
            <>
              <span className={`brd-incub-time ${done ? 'brd-incub-time--done' : ''}`}>
                {done ? (
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
                    <path d="M3 9.5l4 4 8-9" fill="none" strokeWidth="2.4" strokeLinecap="square" style={{ stroke: 'var(--ok)' }} />
                  </svg>
                ) : <TimeIcon size={26} />}
                <span>{done ? 'Xong' : formatRemaining(left)}</span>
              </span>
              <Button variant="primary" disabled={!done || collecting} onClick={() => doCollect(s.id)} className="brd-harvest">Thu hoạch</Button>
            </>
          )}>
          <p className="break-words font-semibold leading-snug text-fg">{inputs(s)}</p>
        </Incubator>
      </li>
    );
  };

  return (
    <section aria-label="Máy đang chạy" className="brd-sessions">
      <ul className="brd-incubators">
        {sessions.map(bay)}
        {bays}
      </ul>
      {error && (
        <div className="hud-note hud-note--err brd-note">
          <span aria-hidden="true" className="hud-mark text-sm">!</span>
          <p role="status" className="min-w-0 flex-1 break-words font-semibold text-fg">{error}</p>
        </div>
      )}
    </section>
  );
}
