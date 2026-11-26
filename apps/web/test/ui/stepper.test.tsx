import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Stepper } from '../../src/ui';

const labels = { decLabel: 'Giảm h2o', incLabel: 'Tăng h2o', valueLabel: 'Số lượng h2o' };

it('shows the value under its label and steps by one each way', () => {
  const onChange = vi.fn();
  render(<Stepper value={3} max={5} onChange={onChange} {...labels} />);
  expect(screen.getByLabelText('Số lượng h2o')).toHaveTextContent('3');
  fireEvent.click(screen.getByRole('button', { name: 'Tăng h2o' }));
  fireEvent.click(screen.getByRole('button', { name: 'Giảm h2o' }));
  expect(onChange.mock.calls).toEqual([[4], [2]]);
});

it('disables "−" at the minimum (1 by default) and "+" at the maximum', () => {
  const { rerender } = render(<Stepper value={1} max={4} onChange={vi.fn()} {...labels} />);
  expect(screen.getByRole('button', { name: 'Giảm h2o' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Tăng h2o' })).toBeEnabled();
  rerender(<Stepper value={4} max={4} onChange={vi.fn()} {...labels} />);
  expect(screen.getByRole('button', { name: 'Giảm h2o' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Tăng h2o' })).toBeDisabled();
  rerender(<Stepper value={2} min={2} max={4} onChange={vi.fn()} {...labels} />);
  expect(screen.getByRole('button', { name: 'Giảm h2o' })).toBeDisabled();
});
