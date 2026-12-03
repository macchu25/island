import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameScreen } from '../src/App';

/** A stand-in for the game chunk's module. */
const ok = () => Promise.resolve({ LabScreen: () => <p>game screen</p> });
const fail = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

beforeEach(() => {
  // React reports the caught error on the console; the test checks the screen instead.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('the game chunk fails to load: the connection-error block; "Thử lại" asks for the chunk again and shows the game screen', async () => {
  const load = vi.fn().mockImplementationOnce(fail).mockImplementation(ok);
  const reload = vi.fn();
  render(<GameScreen load={load} reload={reload} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ.');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('game screen')).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
  expect(reload).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('the retried chunk fails too: the block again, and "Thử lại" now reloads the page', async () => {
  const load = vi.fn(fail);
  const reload = vi.fn();
  render(<GameScreen load={load} reload={reload} />);
  const u = userEvent.setup();
  await screen.findByRole('alert');
  await u.click(screen.getByRole('button', { name: 'Thử lại' }));
  await act(async () => {});
  expect(load).toHaveBeenCalledTimes(2);
  expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ.');
  await u.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledTimes(2);
});
