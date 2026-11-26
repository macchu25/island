import type { ElementType, HTMLAttributes, ReactNode } from 'react';

const TONES = {
  paper: 'hud-panel',
  accent: 'hud-panel hud-panel--accent',
  muted: 'hud-panel hud-panel--muted',
} as const;

/**
 * Glass panel: dark glass, top-left and bottom-right corners cut, a thin lit edge and brackets on the two square corners
 * (tokens.css .hud-panel). Long Vietnamese words wrap instead of overflowing.
 */
export function Card({ as: Tag = 'div', tone = 'paper', className = '', children, ...rest }: {
  as?: ElementType;
  tone?: keyof typeof TONES;
  className?: string;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
  return (
    <Tag className={`min-w-0 break-words p-4 font-body text-fg ${TONES[tone]} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
