import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Button } from '../../src/ui';

it('with a price shows the coin and the number but keeps a passed aria-label', () => {
  render(<Button variant="buy" price={150} aria-label="Mua (150 Xu)">Mua</Button>);
  const button = screen.getByRole('button', { name: 'Mua (150 Xu)' });
  expect(button).toHaveTextContent('Mua');
  expect(button).toHaveTextContent('150');
});

it('with a price and a text label, defaults the name to "<label> (<price> Xu)"', () => {
  render(<Button variant="buy" price={40}>Mua</Button>);
  expect(screen.getByRole('button', { name: 'Mua (40 Xu)' })).toBeInTheDocument();
});

it('calls onClick when enabled', () => {
  const onClick = vi.fn();
  render(<Button variant="primary" onClick={onClick}>Giao</Button>);
  fireEvent.click(screen.getByRole('button', { name: 'Giao' }));
  expect(onClick).toHaveBeenCalledTimes(1);
});

it('when disabled with a reason, shows the reason below and links it with aria-describedby', () => {
  render(<Button variant="primary" disabled reason="Cần 2 Cl₂ (bạn có 1)">Giao</Button>);
  const button = screen.getByRole('button', { name: 'Giao' });
  expect(button).toBeDisabled();
  expect(screen.getByText('Cần 2 Cl₂ (bạn có 1)')).toBeVisible();
  expect(button).toHaveAccessibleDescription('Cần 2 Cl₂ (bạn có 1)');
});

it('keeps a caller aria-describedby next to the reason', () => {
  render(<><span id="hint">Gợi ý</span><Button variant="ghost" disabled reason="Hết hàng" aria-describedby="hint">Bán</Button></>);
  expect(screen.getByRole('button', { name: 'Bán' })).toHaveAccessibleDescription('Gợi ý Hết hàng');
});

it('does not show the reason while enabled', () => {
  render(<Button variant="primary" reason="Hết hàng">Bán</Button>);
  expect(screen.queryByText('Hết hàng')).not.toBeInTheDocument();
});

it('puts className on the element that sizes the button, so a width class works', () => {
  const { container } = render(<Button variant="primary" className="w-40">Giao</Button>);
  expect(container.firstElementChild).toHaveClass('w-40');
  expect(screen.getByRole('button', { name: 'Giao' })).toHaveClass('w-full');
});
