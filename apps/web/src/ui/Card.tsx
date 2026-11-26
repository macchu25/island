import type { ElementType, HTMLAttributes, ReactNode } from 'react';

const TONES = {
  paper: 'bg-paper border-line',
  accent: 'bg-room-tint border-room-edge',
  muted: 'bg-[#f4e7cf] border-line border-dashed',
} as const;

/** Paper card: radius 20 px, 2 px border, soft shadow. Long Vietnamese words wrap instead of overflowing. */
export function Card({ as: Tag = 'div', tone = 'paper', className = '', children, ...rest }: {
  as?: ElementType;
  tone?: keyof typeof TONES;
  className?: string;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>) {
  return (
    <Tag className={`min-w-0 break-words rounded-card border-2 p-4 font-body text-ink shadow-card ${TONES[tone]} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
