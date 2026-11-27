import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { HexFrame } from '../../src/ui';

it('defaults to the medium accent frame and wraps the picture in the well', () => {
  const { container } = render(<HexFrame><img alt="" src="/x.png" /></HexFrame>);
  const frame = container.firstElementChild!;
  expect(frame.className).toBe('hud-hex');
  expect(frame.querySelector('.hud-hex-in img')).not.toBeNull();
});

it.each([
  ['sm', 'muted', 'hud-hex hud-hex--sm hud-hex--muted'],
  ['lg', 'alert', 'hud-hex hud-hex--lg hud-hex--alert'],
  ['lg', 'accent', 'hud-hex hud-hex--lg'],
] as const)('size %s, tone %s', (size, tone, cls) => {
  const { container } = render(<HexFrame size={size} tone={tone}><span /></HexFrame>);
  expect(container.firstElementChild!.className).toBe(cls);
});
