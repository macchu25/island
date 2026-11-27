"""Render room art to apps/web/public/assets/rooms/<room>/.

  blender -b -P art/blender/rooms.py -- market [--only keepers|props] [--draft]
  blender -b -P art/blender/rooms.py -- market --only backdrop --backdrop    # the old Blender backdrop: see below

--only runs one part (several --only flags are allowed). --draft renders the backdrop at half size with few
samples into the git-ignored masters folder and writes no WebP (for quick looks while authoring).
PNG masters go to art/renders/rooms/<room>/ (git-ignored); WebP files are encoded from them to fit the budgets.

The shipped backdrop.webp and band.webp of every room are painted (made by the image agent), not rendered here. The
backdrop and band parts would overwrite them with the old Blender render, so they run only with --backdrop: without
it a plain run skips them, and asking for them with --only stops with an error before anything is written.
"""
import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from rooms import ROOMS  # noqa: E402  (the rooms/ package wins over this script's own name)

# Parts whose shipped files are painted, not rendered here (band falls back to rendering the backdrop master).
PAINTED = ('backdrop', 'band')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = [argv[i + 1] for i, a in enumerate(argv) if a == '--only']
    draft = '--draft' in argv
    backdrop = '--backdrop' in argv
    names = [a for i, a in enumerate(argv) if not a.startswith('--') and (i == 0 or argv[i - 1] != '--only')]
    names = names or ROOMS
    painted = [p for p in only if p in PAINTED]
    if painted and not backdrop:
        raise SystemExit('rooms: %s would overwrite the painted %s; add --backdrop to render them anyway'
                         % (', '.join(painted), ', '.join('%s.webp' % p for p in painted)))
    for name in names:
        mod = importlib.import_module('rooms.' + name)
        parts = only or [p for p in mod.PARTS if backdrop or p not in PAINTED]
        for part in parts:
            if part not in mod.PARTS:
                raise SystemExit('rooms: %s has no part %r (parts: %s)' % (name, part, ', '.join(mod.PARTS)))
            mod.PARTS[part](draft)
    print('ROOMS_OK %s' % ' '.join(names))


main()
