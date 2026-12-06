import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/api/client', async (orig) => ({ ...(await orig<typeof import('../src/api/client')>()), apiFetch: vi.fn(async () => undefined) }));
import { apiFetch } from '../src/api/client';
import { PREF_KEY, publishLevelInUse, resetQualityPrefForTests, subscribeQualityPref } from '../src/island/c/qualityPref';
import { QUALITY_OPTIONS, SettingsPanel } from '../src/settings/SettingsPanel';
import { parseSound, readSound, SOUND_DEFAULTS, SOUND_KEY, useSoundSettings } from '../src/sound/useSoundSettings';

/** The page behind the panel: a button that opens it (the command button's place) and a control behind it. */
function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <main>
        <button type="button" onClick={() => setOpen(true)}>Mở menu</button>
        <button type="button">behind</button>
      </main>
      {open && <SettingsPanel onClose={() => setOpen(false)} />}
    </>
  );
}

function show(manifestFailed = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  if (manifestFailed) qc.setQueryData(['island-c-manifest'], null);
  else qc.setQueryData(['island-c-manifest'], { version: 1, slots: [], files: {} });
  return render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>);
}
async function openPanel() {
  const u = userEvent.setup();
  await u.click(screen.getByRole('button', { name: 'Mở menu' }));
  return { u, dialog: screen.getByRole('dialog', { name: 'Cài đặt' }) };
}

beforeEach(() => {
  localStorage.clear();
  act(() => {
    useSoundSettings.getState().reload();
    resetQualityPrefForTests(null);
    publishLevelInUse(null);
  });
  window.history.replaceState({}, '', '/');
  vi.mocked(apiFetch).mockClear();
});
afterEach(() => window.history.replaceState({}, '', '/'));

describe('the panel as a modal layer', () => {
  it('a titled modal dialog; focus starts on "Đóng"; everything behind is inert; Escape closes it and focus goes back', async () => {
    show();
    const { u, dialog } = await openPanel();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toHaveFocus();
    expect(screen.getByRole('main', { hidden: true })).toHaveAttribute('inert');
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('main')).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveFocus();
  });

  it('"Đóng" and a click on the dim layer close it; a click on the card does not', async () => {
    show();
    let { u, dialog } = await openPanel();
    await u.click(within(dialog).getByRole('heading', { name: 'Cài đặt' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
    ({ u, dialog } = await openPanel());
    await u.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Mở menu' })).toHaveFocus();
  });

  it('Tab stays inside: from "Đăng xuất" (last) it goes back to "Đóng" (first)', async () => {
    show();
    const { u, dialog } = await openPanel();
    within(dialog).getByRole('button', { name: 'Đăng xuất' }).focus();
    await u.tab();
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toHaveFocus();
    await u.tab({ shift: true });
    expect(within(dialog).getByRole('button', { name: 'Đăng xuất' })).toHaveFocus();
  });

  it('"Đăng xuất" calls the same log-out as before (POST /api/auth/logout)', async () => {
    show();
    const { u, dialog } = await openPanel();
    await u.click(within(dialog).getByRole('button', { name: 'Đăng xuất' }));
    expect(vi.mocked(apiFetch).mock.calls.map((c) => [c[0], (c[2] as RequestInit | undefined)?.method])).toContainEqual(['/api/auth/logout', 'POST']);
  });
});

describe('volume', () => {
  it('three real range inputs, 0 to 100 step 1, with the stored values (defaults 80, 50, 80) and their percent', async () => {
    show();
    const { dialog } = await openPanel();
    expect(within(dialog).getByRole('heading', { name: 'Âm lượng' })).toBeInTheDocument();
    const sliders = within(dialog).getAllByRole('slider');
    expect(sliders.map((s) => s.getAttribute('aria-label') ?? (s as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Tổng', 'Nhạc', 'Hiệu ứng']);
    for (const s of sliders) {
      expect(s).toHaveAttribute('type', 'range');
      expect(s).toHaveAttribute('min', '0');
      expect(s).toHaveAttribute('max', '100');
      expect(s).toHaveAttribute('step', '1');
    }
    expect(sliders.map((s) => (s as HTMLInputElement).value)).toEqual(['80', '50', '80']);
    expect([...dialog.querySelectorAll('output')].map((o) => o.textContent)).toEqual(['80%', '50%', '80%']);
  });

  it('moving a slider writes the store and localStorage; "Hiệu ứng" sets sfx and ambience; the values survive a reload', async () => {
    show();
    const { dialog } = await openPanel();
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Tổng' }), { target: { value: '35' } });
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Nhạc' }), { target: { value: '0' } });
    fireEvent.change(within(dialog).getByRole('slider', { name: 'Hiệu ứng' }), { target: { value: '100' } });
    expect(within(dialog).getByRole('slider', { name: 'Tổng' })).toHaveValue('35');
    expect(within(dialog).getByRole('slider', { name: 'Tổng' }).style.getPropertyValue('--p')).toBe('35%');
    expect(JSON.parse(localStorage.getItem(SOUND_KEY)!)).toEqual({ muted: false, master: 0.35, music: 0, ambience: 1, sfx: 1 });
    // A reload: the store reads the storage again.
    act(() => useSoundSettings.setState({ ...SOUND_DEFAULTS }));
    act(() => useSoundSettings.getState().reload());
    expect(useSoundSettings.getState()).toMatchObject({ master: 0.35, music: 0, sfx: 1, ambience: 1 });
  });

  it('malformed or partial storage falls back field by field; a storage that throws reads the defaults', () => {
    expect(parseSound(null)).toEqual(SOUND_DEFAULTS);
    expect(parseSound('not json')).toEqual(SOUND_DEFAULTS);
    expect(parseSound('[1,2]')).toEqual(SOUND_DEFAULTS);
    expect(parseSound('{"music":0.2,"sfx":7,"master":"0.5","muted":true,"ambience":-1}')).toEqual({ ...SOUND_DEFAULTS, music: 0.2, muted: true });
    expect(SOUND_DEFAULTS).toEqual({ muted: false, master: 0.8, music: 0.5, ambience: 0.4, sfx: 0.8 });
    expect(readSound(() => { throw new Error('denied'); })).toEqual(SOUND_DEFAULTS);
  });

  it('a storage that throws on write keeps the value for the page', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    try {
      show();
      const { dialog } = await openPanel();
      fireEvent.change(within(dialog).getByRole('slider', { name: 'Nhạc' }), { target: { value: '20' } });
      expect(useSoundSettings.getState().music).toBe(0.2);
    } finally {
      set.mockRestore();
    }
  });
});

describe('graphics quality', () => {
  it('six options in one group, "Tự động" chosen by default; choosing one stores the preference', async () => {
    show();
    const { u, dialog } = await openPanel();
    const group = within(dialog).getByRole('group', { name: 'Chất lượng hình ảnh' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Tự động', 'Tối thiểu', 'Thấp', 'Vừa', 'Cao', 'Rất cao']);
    expect(QUALITY_OPTIONS.map((o) => o.pref)).toEqual(['auto', 0, 1, 2, 3, 4]);
    expect(within(group).getByRole('radio', { name: 'Tự động' })).toBeChecked();
    await u.click(within(group).getByRole('radio', { name: 'Cao' }));
    expect(within(group).getByRole('radio', { name: 'Cao' })).toBeChecked();
    expect(localStorage.getItem(PREF_KEY)).toBe('3');
    await u.click(within(group).getByRole('radio', { name: 'Tự động' }));
    expect(localStorage.getItem(PREF_KEY)).toBe('auto');
  });

  it('the stored preference is shown when the panel opens', async () => {
    localStorage.setItem(PREF_KEY, '1');
    act(() => resetQualityPrefForTests(null));
    show();
    const { dialog } = await openPanel();
    expect(within(dialog).getByRole('radio', { name: 'Thấp' })).toBeChecked();
  });

  it('"Đang dùng" names the level the scene published, not the choice; hidden until the scene publishes one', async () => {
    show();
    const { u, dialog } = await openPanel();
    expect(within(dialog).queryByText(/Đang dùng/)).toBeNull();
    act(() => publishLevelInUse(1));
    expect(within(dialog).getByText(/Đang dùng/)).toHaveTextContent('Đang dùng: Thấp');
    await u.click(within(dialog).getByRole('radio', { name: 'Rất cao' }));
    // The change is still landing: the line keeps the level the scene is at.
    expect(within(dialog).getByText(/Đang dùng/)).toHaveTextContent('Đang dùng: Thấp');
    act(() => publishLevelInUse(4));
    expect(within(dialog).getByText(/Đang dùng/)).toHaveTextContent('Đang dùng: Rất cao');
  });

  it('choosing the chosen level again (after a safety drop the scene is lower) sends it again; the selection stays', async () => {
    localStorage.setItem(PREF_KEY, '4');
    act(() => resetQualityPrefForTests(null));
    show();
    const { u, dialog } = await openPanel();
    act(() => publishLevelInUse(2));
    expect(within(dialog).getByText(/Đang dùng/)).toHaveTextContent('Đang dùng: Vừa');
    const heard = vi.fn();
    const off = subscribeQualityPref(heard);
    const top = within(dialog).getByRole('radio', { name: 'Rất cao' });
    expect(top).toBeChecked();
    await u.click(top);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(top).toBeChecked();
    // Another option: one call too (not two).
    await u.click(within(dialog).getByRole('radio', { name: 'Cao' }));
    expect(heard).toHaveBeenCalledTimes(2);
    off();
  });

  it.each(['?quality=0', '?quality=auto', '?tier=high'])('a URL quality override (%s): the control is off, shows the stored choice, and "Đang dùng" stays', async (search) => {
    window.history.replaceState({}, '', `/${search}`);
    localStorage.setItem(PREF_KEY, '3');
    act(() => resetQualityPrefForTests(null));
    show();
    const { dialog } = await openPanel();
    const group = within(dialog).getByRole('group', { name: 'Chất lượng hình ảnh' });
    expect(group).toBeDisabled();
    for (const r of within(group).getAllByRole('radio')) expect(r).toBeDisabled();
    expect(within(group).getByRole('radio', { name: 'Cao' })).toBeChecked();
    act(() => publishLevelInUse(0));
    expect(within(dialog).getByText(/Đang dùng/)).toHaveTextContent('Đang dùng: Tối thiểu');
  });

  it('no override in the URL (quality=9 is not one): the control is on', async () => {
    window.history.replaceState({}, '', '/?quality=9&island=c');
    show();
    const { dialog } = await openPanel();
    expect(within(dialog).getByRole('group', { name: 'Chất lượng hình ảnh' })).toBeEnabled();
  });

  it('classic island (island=classic): the control is off, shows "Tự động", and "Đang dùng" is hidden', async () => {
    window.history.replaceState({}, '', '/?island=classic');
    localStorage.setItem(PREF_KEY, '3');
    act(() => resetQualityPrefForTests(null));
    show();
    const { dialog } = await openPanel();
    const group = within(dialog).getByRole('group', { name: 'Chất lượng hình ảnh' });
    expect(group).toBeDisabled();
    for (const r of within(group).getAllByRole('radio')) expect(r).toBeDisabled();
    expect(within(group).getByRole('radio', { name: 'Tự động' })).toBeChecked();
    act(() => publishLevelInUse(2));
    expect(within(dialog).queryByText(/Đang dùng/)).toBeNull();
  });

  it('island C fell back to the classic island (manifest failed): the control is off too', async () => {
    show(true);
    const { dialog } = await openPanel();
    expect(within(dialog).getByRole('group', { name: 'Chất lượng hình ảnh' })).toBeDisabled();
  });
});
