"""Render sway sprite sheets: each monster (from its .glb) and each product (from its recipe) turns about its vertical
axis from -25 to +25 degrees with sinusoidal easing, in 24 frames. Same light, world, lens and view as the thumbnails
(thumbs.py), and the camera stays fixed for all frames, framed on the model at 0 degrees, so the middle of the sway
matches the thumbnail.

  blender -b -t 6 -P art/blender/sway.py -- [--products] [--samples 16] [--keep] [<id> ...]   (no ids = all)

Writes one sheet per id, 6 columns x 4 rows of 192 px frames (1152 x 768), WebP with alpha, row by row from the top
left: apps/web/public/assets/monsters/sway/<id>.webp, apps/web/public/assets/products/sway/<id>.webp. The quality steps
down from 86 until the sheet is at most 150 KB. Each folder gets a manifest.json listing the ids that have a sheet.
--keep leaves the frame PNGs in art/renders/sway/<id>/ for checking.
"""
import importlib
import json
import math
import os
import shutil
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import thumbs  # noqa: E402  (same folder; main() only runs when thumbs.py is the script)

ROOT = thumbs.ROOT
MONSTERS = thumbs.MONSTERS
OUT = {'monsters': os.path.join(MONSTERS, 'sway'), 'products': os.path.join(ROOT, 'apps', 'web', 'public', 'assets', 'products', 'sway')}
FRAMES_DIR = os.path.join(ROOT, 'art', 'renders', 'sway')

FRAME = 192
COLS, ROWS = 6, 4
N = COLS * ROWS
SWING = 25.0
MAX_BYTES = 150_000


def angle(i):
    """Degrees at frame i: -25 at frame 0, +25 at frame 23, sinusoidal (slow at the ends, fast through the middle)."""
    return -SWING + 2 * SWING * (1 - math.cos(math.pi * i / (N - 1))) / 2


def load(kind, key):
    """Fresh scene with the model in it; returns the thumbnail view for it."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if kind == 'monsters':
        bpy.ops.import_scene.gltf(filepath=os.path.join(MONSTERS, key + '.glb'))
        return thumbs.MONSTER_VIEW
    import chemilib
    chemilib.reset()
    spec = importlib.import_module('products.' + key).build() or {}
    chemilib._join()
    return spec.get('view', (0.6, -2.4, 1.3))


def pivot_at(centre):
    """An empty under the model's centre that every top-level object hangs from, so turning it turns the model in place."""
    piv = bpy.data.objects.new('sway-pivot', None)
    bpy.context.scene.collection.objects.link(piv)
    piv.location = (centre.x, centre.y, 0)
    bpy.context.view_layer.update()
    for o in [o for o in bpy.context.scene.objects if o.parent is None and o.type not in ('CAMERA', 'LIGHT') and o is not piv]:
        m = o.matrix_world.copy()
        o.parent = piv
        o.matrix_world = m
    return piv


def render_frames(kind, key, samples):
    view = load(kind, key)
    centre, span = thumbs.bounds()
    thumbs.stage(FRAME, view, centre, span, samples=samples)
    sc = bpy.context.scene
    sc.cycles.seed = 0
    sc.cycles.use_animated_seed = False
    piv = pivot_at(centre)
    folder = os.path.join(FRAMES_DIR, key)
    os.makedirs(folder, exist_ok=True)
    paths = []
    for i in range(N):
        piv.rotation_euler = (0, 0, math.radians(angle(i)))
        sc.render.filepath = os.path.join(folder, '%02d.png' % i)
        bpy.ops.render.render(write_still=True)
        paths.append(sc.render.filepath)
    return paths


def pixels(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)   # row 0 = bottom of the picture
    bpy.data.images.remove(img)
    return px


def save_sheet(paths, dst):
    """Frames row by row from the top left into one 1152 x 768 WebP with alpha; quality steps down to fit 150 KB."""
    sheet = np.zeros((ROWS * FRAME, COLS * FRAME, 4), dtype=np.float32)
    for i, p in enumerate(paths):
        r, c = divmod(i, COLS)
        top = (ROWS - 1 - r) * FRAME                                    # bottom-up rows
        sheet[top:top + FRAME, c * FRAME:(c + 1) * FRAME] = pixels(p)
    img = bpy.data.images.new('sheet', COLS * FRAME, ROWS * FRAME, alpha=True)
    img.pixels = sheet.ravel()
    sc = bpy.context.scene
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    st = sc.render.image_settings
    st.file_format = 'WEBP'
    st.color_mode = 'RGBA'
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    q = 86
    while True:
        st.quality = q
        img.save_render(dst, scene=sc)
        size = os.path.getsize(dst)
        if size <= MAX_BYTES or q <= 40:
            break
        q -= 4
    bpy.data.images.remove(img)
    return size, q


def write_manifest(kind):
    folder = OUT[kind]
    ids = sorted(f[:-5] for f in os.listdir(folder) if f.endswith('.webp'))
    with open(os.path.join(folder, 'manifest.json'), 'w') as fh:
        json.dump({'available': ids, 'frame': FRAME, 'cols': COLS, 'rows': ROWS}, fh, indent=1)
        fh.write('\n')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    kind = 'monsters'
    samples = 16
    keep = False
    if '--products' in argv:
        argv.remove('--products')
        kind = 'products'
    if '--keep' in argv:
        argv.remove('--keep')
        keep = True
    if '--samples' in argv:
        samples = int(argv[argv.index('--samples') + 1])
        del argv[argv.index('--samples'):argv.index('--samples') + 2]
    if kind == 'products':
        from products import IDS
        ids = argv or IDS
    else:
        ids = argv or sorted(f[:-4] for f in os.listdir(MONSTERS) if f.endswith('.glb'))
    t0 = time.time()
    total = 0
    for key in ids:
        t = time.time()
        paths = render_frames(kind, key, samples)
        size, q = save_sheet(paths, os.path.join(OUT[kind], key + '.webp'))
        total += size
        if not keep:
            shutil.rmtree(os.path.join(FRAMES_DIR, key), ignore_errors=True)
        print('SWAY %s %s bytes=%d q=%d %.1fs' % (kind, key, size, q, time.time() - t), flush=True)
    write_manifest(kind)
    print('SWAY_OK %s %d sheet(s) %d bytes %.0fs' % (kind, len(ids), total, time.time() - t0), flush=True)


main()
