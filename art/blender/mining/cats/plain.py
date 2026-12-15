"""The base cat with no costume: the smallest recipe, and the check that the base still builds.

  blender -b --python art/blender/mining/cats/plain.py -- --out DIR [--render DIR]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import catlib as C  # noqa: E402

cat = C.Cat()
cat.fuse()
cat.face()
cat.finish('cat-plain', C.arg('--out', '.'), C.arg('--render'))
