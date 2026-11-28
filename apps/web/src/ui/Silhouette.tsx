import type { ReactNode } from 'react';

/**
 * A locked item's picture: darkened to a silhouette under scan lines, with a padlock badge in the middle. Decorative
 * marks only; the picture itself is passed in (an <img> is the part that gets darkened).
 */
export function Silhouette({ children }: { children: ReactNode }) {
  return (
    <span className="hud-sealed">
      {children}
      <span aria-hidden="true" className="hud-lock">
        <svg width="16" height="18" viewBox="0 0 16 18">
          <path d="M4.5 8V5.5a3.5 3.5 0 0 1 7 0V8" fill="none" strokeWidth="1.8" style={{ stroke: 'var(--fg-soft)' }} />
          <rect x="2" y="8" width="12" height="9" rx="1" style={{ fill: 'var(--fg-soft)' }} />
          <rect x="7.2" y="11" width="1.6" height="3.4" style={{ fill: 'var(--abyss)' }} />
        </svg>
      </span>
    </span>
  );
}
