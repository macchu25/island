import { WORKSHOP_SLOTS, type WorkshopJobView } from '@chemimon/shared';
import type { ReactNode } from 'react';
import { span } from '../market/span';
import { ProductThumb } from '../products/ProductThumb';
import { Button, TimeIcon } from '../ui';
import { useJobs } from './useJobs';

/**
 * The workshop's fabricator bays, one per job slot (WORKSHOP_SLOTS). Each bay is a chamber with an emitter on top and a
 * pad below, and the job's copy on dark glass beside it:
 * - idle: the chamber is powered down (steel, empty pad); no text;
 * - running: the product on the pad under the amber emitter, a static time mark and "Đang làm X, còn N phút";
 * - done: the pad turns mint (done), "X đã xong" and "Nhận".
 * After a collect, "Nhận về: …" shows under the bays until it is hidden.
 */
export function FabricatorBays() {
  const { running, now, product, name, error, result, collecting, collect, hideResult } = useJobs();
  const slots: (WorkshopJobView | null)[] = Array.from({ length: Math.max(WORKSHOP_SLOTS, running.length) }, (_, i) => running[i] ?? null);
  return (
    <section aria-label="Việc đang làm" className="ws-bays-wrap">
      <ul className="ws-bays">
        {slots.map((j, i) => {
          const slot = String(i + 1).padStart(2, '0');
          if (!j) {
            return (
              <li key={`idle-${i}`} aria-hidden="true" data-bay="idle" className="ws-bay hud-panel hud-panel--muted">
                <Chamber slot={slot} state="idle" />
                <span className="ws-bay-standby">
                  <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0">
                    <path d="M9 7.5a9 9 0 1 0 10 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    <path d="M14 4v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <span className="ws-bay-standby-bars"><span /><span /></span>
                </span>
              </li>
            );
          }
          const left = new Date(j.readyAt).getTime() - now;
          const done = left <= 0;
          const p = product(j.productId);
          return (
            <li key={j.id} data-testid="job" data-bay={done ? 'done' : 'running'}
              className={`ws-bay hud-panel ${done ? 'hud-panel--accent' : ''}`}>
              <Chamber slot={slot} state={done ? 'done' : 'running'}>
                <ProductThumb assetKey={p?.assetKey ?? j.productId} name={name(j.productId)} size={64} />
              </Chamber>
              <div className="ws-bay-info">
                {!done && <TimeIcon size={34} />}
                <p className="min-w-0 flex-1 break-words font-semibold leading-snug text-fg">
                  {done ? `${name(j.productId)} đã xong` : `Đang làm ${name(j.productId)}, còn ${span(left)}`}
                </p>
                {done && (
                  <Button variant="primary" disabled={collecting} onClick={() => collect(j.id)} className="ws-bay-collect">Nhận</Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {result && (
        <div data-testid="job-result" className="hud-note hud-note--ok ws-result">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
            <path d="M3 9.5l4 4 8-9" fill="none" strokeWidth="2.4" strokeLinecap="square" style={{ stroke: 'var(--ok)' }} />
          </svg>
          <p className="min-w-0 flex-1 break-words font-semibold text-fg">{result}</p>
          <button type="button" aria-label="Ẩn kết quả" onClick={hideResult} className="hud-step ws-result-hide">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
            </svg>
          </button>
        </div>
      )}
      {error && (
        <div className="hud-note hud-note--err ws-result">
          <span aria-hidden="true" className="hud-mark text-sm">!</span>
          <p role="status" className="min-w-0 flex-1 break-words font-semibold text-fg">{error}</p>
        </div>
      )}
    </section>
  );
}

/** The fabrication chamber: emitter strip on top, two side rails, the pad, and the product standing on it. */
function Chamber({ slot, state, children }: { slot: string; state: 'idle' | 'running' | 'done'; children?: ReactNode }) {
  return (
    <span className="ws-chamber" data-state={state}>
      <span aria-hidden="true" className="ws-chamber-slot">{slot}</span>
      <span aria-hidden="true" className="ws-chamber-emitter" />
      <span aria-hidden="true" className="ws-chamber-beam" />
      <span aria-hidden="true" className="ws-chamber-pad" />
      {children && <span className="ws-chamber-item">{children}</span>}
    </span>
  );
}
