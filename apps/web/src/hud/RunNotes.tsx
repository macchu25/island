import type { ReactNode } from 'react';
import { StatusLight } from '../ui';

/**
 * The notices under a running list (sessions, jobs, trips), on the kit's opaque notice well. An error: magenta edge and
 * the "!" mark, the sentence alone in its status role. A result: mint edge, a mint light, the lines, and "Ẩn kết quả".
 */
export function ErrorNote({ message }: { message: string }) {
  return (
    <div className="hud-note hud-note--err pointer-events-auto flex items-center gap-2.5 px-3 py-3">
      <span aria-hidden="true" className="hud-mark text-sm">!</span>
      <p role="status" className="min-w-0 break-words text-sm font-semibold text-fg">{message}</p>
    </div>
  );
}

export function ResultNote({ testId, onHide, children }: { testId: string; onHide(): void; children: ReactNode }) {
  return (
    <div data-testid={testId} className="hud-note hud-note--ok pointer-events-auto flex items-center gap-2.5 py-1 pl-3 pr-1 text-sm font-semibold text-fg">
      <StatusLight tone="ok" />
      <div className="min-w-0 flex-1 break-words py-2">{children}</div>
      <button type="button" aria-label="Ẩn kết quả" onClick={onHide} className="hud-dismiss">✕</button>
    </div>
  );
}
