import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({ setMuted: vi.fn(), setBusVolume: vi.fn() }));
vi.mock('../src/sound/engine', async () => {
  const { useSoundSettings } = await import('../src/sound/useSoundSettings');
  return {
    setMuted: (m: boolean) => { engine.setMuted(m); useSoundSettings.getState().setMuted(m); },
    setBusVolume: (b: 'music' | 'ambience' | 'sfx', v: number) => { engine.setBusVolume(b, v); useSoundSettings.getState().setVolume(b, v); },
  };
});
import { SoundButton } from '../src/sound/SoundButton';
import { SOUND_STORAGE_KEY, useSoundSettings } from '../src/sound/useSoundSettings';

const credits = [{ id: 'a', title: 'Tune', author: 'Ann', license: 'CC-BY 4.0', url: 'https://x.test/a' }];
const mockFetch = (ok: boolean) =>
  vi.stubGlobal('fetch', vi.fn(async () => (ok ? { ok: true, json: async () => credits } : Promise.reject(new Error('x')))));

beforeEach(() => {
  localStorage.clear();
  useSoundSettings.setState({ muted: false, music: 0.5, ambience: 0.4, sfx: 0.8 });
  engine.setMuted.mockClear();
  mockFetch(false);
});

const openPopover = () => fireEvent.click(screen.getByRole('button', { name: 'Mở cài đặt âm thanh' }));

describe('SoundButton', () => {
  it('has the speaker button and opens the popover with one tap', () => {
    render(<SoundButton />);
    expect(screen.getByRole('button', { name: 'Âm thanh' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    openPopover();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('toggles mute from the popover and the speaker', () => {
    render(<SoundButton />);
    openPopover();
    fireEvent.click(screen.getByRole('button', { name: 'Tắt tiếng' }));
    expect(engine.setMuted).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Bật tiếng' }));
    expect(engine.setMuted).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Âm thanh' }));
    expect(engine.setMuted).toHaveBeenLastCalledWith(true);
  });

  it('closes on Escape and outside click', () => {
    render(<SoundButton />);
    openPopover();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    openPopover();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('persists music 0 across re-mount', () => {
    const { unmount } = render(<SoundButton />);
    openPopover();
    fireEvent.change(screen.getByLabelText('Nhạc'), { target: { value: '0' } });
    expect(JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY)!).music).toBe(0);
    unmount();
    render(<SoundButton />);
    openPopover();
    expect(screen.getByLabelText('Nhạc')).toHaveValue('0');
  });

  it('survives throwing storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    render(<SoundButton />);
    openPopover();
    expect(() => fireEvent.change(screen.getByLabelText('Hiệu ứng'), { target: { value: '0.2' } })).not.toThrow();
    vi.restoreAllMocks();
  });

  it('lists credits from credits.json', async () => {
    mockFetch(true);
    render(<SoundButton />);
    openPopover();
    expect(await screen.findByRole('heading', { name: 'Âm thanh' })).toBeInTheDocument();
    expect(screen.getByText(/Ann/)).toBeInTheDocument();
    expect(screen.getByText(/CC-BY 4.0/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tune' })).toHaveAttribute('href', 'https://x.test/a');
  });

  it('hides credits when the fetch fails', async () => {
    render(<SoundButton />);
    openPopover();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Âm thanh' })).toBeNull();
  });

  it('exposes mute state with aria-pressed', () => {
    render(<SoundButton />);
    const b = screen.getByRole('button', { name: 'Âm thanh' });
    expect(b).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(b);
    expect(b).toHaveAttribute('aria-pressed', 'true');
  });

  it('moves focus into the popover and back to the toggle on Escape', () => {
    render(<SoundButton />);
    openPopover();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Mở cài đặt âm thanh' })).toHaveFocus();
  });
});
