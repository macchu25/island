import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CountChip } from '../../src/ui';

it('enough: one image named "<label> have/need", accent rim, no mark', () => {
  render(<CountChip label="Al" have={4} need={2} thumb={<img alt="" src="/al.png" />} />);
  const chip = screen.getByRole('img', { name: 'Al 4/2' });
  expect(chip).not.toHaveAttribute('data-short');
  expect(chip.className).toBe('hud-count');
  expect(chip.querySelector('.hud-hex')!.className).toBe('hud-hex hud-hex--sm');
  expect(chip.querySelector('.hud-count-mark')).toBeNull();
});

it('short: magenta rim and a "!" mark that is not read aloud', () => {
  render(<CountChip label="Cu" have={1} need={3} thumb={<img alt="" src="/cu.png" />} />);
  const chip = screen.getByRole('img', { name: 'Cu 1/3' });
  expect(chip).toHaveAttribute('data-short', '');
  expect(chip.className).toBe('hud-count hud-count--short');
  expect(chip.querySelector('.hud-hex')!.className).toBe('hud-hex hud-hex--sm hud-hex--alert');
  expect(chip.querySelector('.hud-count-num')).toHaveAttribute('aria-hidden', 'true');
  expect(chip.querySelector('.hud-count-mark')).toHaveTextContent('!');
});

it('exactly enough counts as enough', () => {
  render(<CountChip label="Fe" have={2} need={2} thumb={<span />} />);
  expect(screen.getByRole('img', { name: 'Fe 2/2' })).not.toHaveAttribute('data-short');
});
