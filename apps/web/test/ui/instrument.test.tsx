import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Incubator, Instrument, OptionChip, SpecimenTank } from '../../src/ui';

it('Instrument: a decorative screen, the label and the options; the caller names the group', () => {
  render(
    <Instrument role="group" aria-label="Nhiệt độ" label="Nhiệt độ" picture={<svg data-testid="pic" />}>
      <OptionChip pressed>25 °C</OptionChip>
      <OptionChip pressed={false}>200 °C</OptionChip>
    </Instrument>,
  );
  const group = screen.getByRole('group', { name: 'Nhiệt độ' });
  expect(group).toHaveClass('hud-instr');
  expect(screen.getByTestId('pic').parentElement).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('button', { name: '25 °C' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: '200 °C' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: '200 °C' })).toHaveAttribute('type', 'button');
});

it.each([
  ['running', 'hud-panel', 'standby', false, false],
  ['done', 'hud-incub--done', 'ok', false, true],
  ['idle', 'hud-panel--muted', 'off', true, false],
] as const)('Incubator %s: panel, light and tank', (state, cls, light, off, still) => {
  const { container } = render(<Incubator state={state} seed="s" picture={<img alt="" />} foot={<span>foot</span>}><p>2×H₂</p></Incubator>);
  const el = container.firstElementChild!;
  expect(el).toHaveClass('hud-incub', cls);
  expect(el).toHaveAttribute('data-state', state);
  expect(el.querySelector('.hud-light')).toHaveAttribute('data-tone', light);
  const tank = el.querySelector('.hud-tank')!;
  expect(tank.hasAttribute('data-off')).toBe(off);
  expect(tank.hasAttribute('data-still')).toBe(still);
  expect(el.querySelectorAll('.hud-tank-bubble').length > 0).toBe(state === 'running');
});

it('SpecimenTank still: lit (not powered down), no bubbles; CSS stops its float', () => {
  const { container } = render(<SpecimenTank seed="x" still><span /></SpecimenTank>);
  const tank = container.firstElementChild!;
  expect(tank).toHaveAttribute('data-still', '');
  expect(tank).not.toHaveAttribute('data-off');
  expect(tank.querySelectorAll('.hud-tank-bubble')).toHaveLength(0);
  const css = readFileSync(join(__dirname, '../../src/ui/tank.css'), 'utf8');
  expect(css).toMatch(/\.hud-tank\[data-still\] \.hud-tank-float \{\s*animation: none;/);
});
