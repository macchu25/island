import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acquireLibrary, dropLibraryNow, LIBRARY_LINGER_MS, releaseLibrary } from '../src/island/c/sharedLibrary';
import type { MaterialLibrary } from '../src/island/c/materials';

let made: { dispose: ReturnType<typeof vi.fn> }[] = [];
const create = () => {
  const lib = { dispose: vi.fn() };
  made.push(lib);
  return lib as unknown as MaterialLibrary;
};

beforeEach(() => {
  vi.useFakeTimers();
  made = [];
});
afterEach(() => {
  dropLibraryNow();
  vi.useRealTimers();
});

describe('the material library shared by the two islands', () => {
  it('lingers 10 s after its last user', () => expect(LIBRARY_LINGER_MS).toBe(10_000));

  it('two users get the same library; it is made once', () => {
    expect(acquireLibrary(create)).toBe(acquireLibrary(create));
    expect(made).toHaveLength(1);
  });

  it('a user that comes inside the linger time gets the same library, and it is never disposed', () => {
    const a = acquireLibrary(create);
    releaseLibrary();
    vi.advanceTimersByTime(LIBRARY_LINGER_MS - 1);
    expect(acquireLibrary(create)).toBe(a);
    vi.advanceTimersByTime(LIBRARY_LINGER_MS * 3);
    expect(made[0]!.dispose).not.toHaveBeenCalled();
  });

  it('with no user for the whole linger time it is disposed once, and the next user gets a new one', () => {
    const a = acquireLibrary(create);
    releaseLibrary();
    vi.advanceTimersByTime(LIBRARY_LINGER_MS);
    expect(made[0]!.dispose).toHaveBeenCalledTimes(1);
    expect(acquireLibrary(create)).not.toBe(a);
    expect(made).toHaveLength(2);
  });

  it('one of two users leaving does not dispose it', () => {
    acquireLibrary(create);
    acquireLibrary(create);
    releaseLibrary();
    vi.advanceTimersByTime(LIBRARY_LINGER_MS * 2);
    expect(made[0]!.dispose).not.toHaveBeenCalled();
  });

  it('a release without a user is ignored', () => {
    releaseLibrary();
    acquireLibrary(create);
    releaseLibrary();
    releaseLibrary();
    expect(acquireLibrary(create)).toBe(made[0]);
  });
});
