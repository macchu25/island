import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DeviceBay, SpecimenTank, StatusLight } from '../../src/ui';
import { bubblesFor } from '../../src/ui/specimen';

it.each([
  ['ok', 'hud-light hud-light--ok'],
  ['standby', 'hud-light hud-light--standby'],
  ['off', 'hud-light'],
] as const)('StatusLight %s is a hidden lamp with its tone', (tone, cls) => {
  const { container } = render(<StatusLight tone={tone} />);
  const light = container.firstElementChild!;
  expect(light.className).toBe(cls);
  expect(light).toHaveAttribute('data-tone', tone);
  expect(light).toHaveAttribute('aria-hidden', 'true');
  expect(light).toHaveTextContent(/^$/);
});

it.each([
  ['on', 'hud-panel--accent', 'ok'],
  ['standby', null, 'standby'],
  ['off', 'hud-panel--muted', 'off'],
] as const)('DeviceBay %s: panel tone and status light', (power, tone, light) => {
  const { container } = render(
    <DeviceBay power={power} picture={<svg data-testid="pic" />} foot={<button type="button">Mua</button>} aria-label="Lò cao" role="group">
      <p>Lò cao</p>
    </DeviceBay>,
  );
  const bay = container.firstElementChild!;
  expect(bay).toHaveClass('hud-device', 'hud-panel');
  if (tone) expect(bay).toHaveClass(tone);
  else expect(bay.className).not.toMatch(/hud-panel--/);
  expect(bay).toHaveAttribute('data-power', power);
  expect(bay.querySelector('.hud-device-screen .hud-light')).toHaveAttribute('data-tone', light);
  // The screen is decorative; the text and the foot are what a screen reader gets.
  expect(bay.querySelector('.hud-device-screen')).toHaveAttribute('aria-hidden', 'true');
  expect(bay.querySelector('.hud-device-screen')).toContainElement(screen.getByTestId('pic'));
  expect(bay.querySelector('.hud-device-body')).toHaveTextContent('Lò cao');
  expect(bay.querySelector('.hud-device-foot')).toContainElement(screen.getByRole('button', { name: 'Mua' }));
  expect(screen.getByRole('group', { name: 'Lò cao' })).toBe(bay);
});

it('SpecimenTank off: marked powered down, no bubbles; on by default with its bubbles', () => {
  const { container, rerender } = render(<SpecimenTank seed="catalyst:Pt" off><img alt="" src="/x.png" /></SpecimenTank>);
  const tank = container.firstElementChild!;
  expect(tank).toHaveAttribute('data-off');
  expect(tank.querySelectorAll('.hud-tank-bubble')).toHaveLength(0);
  expect(tank.querySelector('.hud-tank-item img')).not.toBeNull();
  rerender(<SpecimenTank seed="catalyst:Pt"><img alt="" src="/x.png" /></SpecimenTank>);
  expect(container.firstElementChild).not.toHaveAttribute('data-off');
  expect(container.querySelectorAll('.hud-tank-bubble')).toHaveLength(bubblesFor('catalyst:Pt').length);
});
