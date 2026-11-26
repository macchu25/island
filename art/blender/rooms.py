"""Render room art to apps/web/public/assets/rooms/<room>/.

  blender -b -P art/blender/rooms.py -- market [--only backdrop|band|keepers|props] [--draft]

--only runs one part (several --only flags are allowed). --draft renders the backdrop at half size with few
samples into the git-ignored masters folder and writes no WebP (for quick looks while authoring).
PNG masters go to art/renders/rooms/<room>/ (git-ignored); WebP files are encoded from them to fit the budgets.
"""
import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from rooms import ROOMS  # noqa: E402  (the rooms/ package wins over this script's own name)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = [argv[i + 1] for i, a in enumerate(argv) if a == '--only']
    draft = '--draft' in argv
    names = [a for i, a in enumerate(argv) if not a.startswith('--') and (i == 0 or argv[i - 1] != '--only')]
    names = names or ROOMS
    for name in names:
        mod = importlib.import_module('rooms.' + name)
        parts = only or list(mod.PARTS)
        for part in parts:
            if part not in mod.PARTS:
                raise SystemExit('rooms: %s has no part %r (parts: %s)' % (name, part, ', '.join(mod.PARTS)))
            mod.PARTS[part](draft)
    print('ROOMS_OK %s' % ' '.join(names))


main()
