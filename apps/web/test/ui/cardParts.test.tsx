import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Button, CardFooter, Silhouette } from '../../src/ui';

it('Silhouette keeps the picture and adds only a hidden lock badge', () => {
  const { container } = render(<Silhouette><img alt="Chip" src="/chip.png" /></Silhouette>);
  const sealed = container.firstElementChild!;
  expect(sealed.className).toBe('hud-sealed');
  // The picture is a direct child: that is the part the CSS darkens.
  expect(sealed.querySelector(':scope > img')).toBe(screen.getByRole('img', { name: 'Chip' }));
  expect(sealed.querySelector('.hud-lock')).toHaveAttribute('aria-hidden', 'true');
  expect(sealed).toHaveTextContent(/^$/);
});

it('CardFooter puts the info first and the action after it, in their own slots', () => {
  const { container } = render(
    <CardFooter info={<span>Thời gian: 2 phút</span>} action={<Button variant="primary">Chế tạo</Button>} />,
  );
  const foot = container.firstElementChild!;
  expect(foot.className).toBe('hud-foot');
  const [info, act] = Array.from(foot.children);
  expect(info).toHaveClass('hud-foot-info');
  expect(info).toHaveTextContent('Thời gian: 2 phút');
  expect(act).toHaveClass('hud-foot-act');
  expect(act).toContainElement(screen.getByRole('button', { name: 'Chế tạo' }));
});
