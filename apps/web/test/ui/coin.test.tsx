import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Coin, ProgressRing } from '../../src/ui';

it('shows the amount with the label "<amount> Xu"', () => {
  render(<Coin amount={150} />);
  const coin = screen.getByRole('img', { name: '150 Xu' });
  expect(coin).toHaveTextContent('150');
});

it('supports the small size', () => {
  render(<Coin amount={7} size="sm" />);
  expect(screen.getByRole('img', { name: '7 Xu' })).toBeInTheDocument();
});

it('progress ring reports its value as a progressbar', () => {
  render(<ProgressRing value={0.42} label="Còn 4 giờ" />);
  const ring = screen.getByRole('progressbar', { name: 'Còn 4 giờ' });
  expect(ring).toHaveAttribute('aria-valuenow', '42');
});

it('progress ring clamps out-of-range values', () => {
  render(<ProgressRing value={3} label="Xong" />);
  expect(screen.getByRole('progressbar', { name: 'Xong' })).toHaveAttribute('aria-valuenow', '100');
});
