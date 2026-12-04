"""Mining island: how many triangles and bytes a height-map ground costs (design 6.5: at most 40,000 triangles
and 1.5 MB). A measurement only: it writes nothing under apps/web/public.

  blender -b --python art/blender/mining/terrain_probe.py

The ground is a height field over the island ellipse of apps/web/src/mining/layout.json: every site is flat at its
own height inside its radius (the blend to the hills is 1.5 wide), hills rise between the sites from seeded noise,
and the shore falls to the water line. Site heights are trial values (the layout has y 0 everywhere today).
For grid steps 1.0, 0.75 and 0.5 it prints the triangles, the bytes of an uncompressed .glb with normals, UVs and
vertex colours, and the largest height error against a 0.25 grid.
"""
import json
import math
import os
import tempfile

import bpy
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
LAYOUT = json.load(open(os.path.join(ROOT, 'apps', 'web', 'src', 'mining', 'layout.json')))
ISL = LAYOUT['island']
# Trial heights: the volcano and the copper cliff high at the back, the shore mines low (design 6.2).
TRIAL_Y = dict(sand=0.2, salt=0.2, well=1.0, gold=0.6, iron=1.2, air=2.2, copper=2.6, volcano=3.4)
BLEND = 1.5
WATER = -1.25


def smoothstep(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def island_f(x, z):
    return math.hypot((x - ISL['cx']) / ISL['rx'], (z - ISL['cz']) / ISL['rz'])


def height(x, z):
    f = island_f(x, z)
    hills = 1.4 + 1.6 * noise.noise(Vector((x * 0.09, z * 0.09, 4.2))) + 0.5 * noise.noise(Vector((x * 0.31, z * 0.31, 8.8)))
    hills = max(0.15, hills) * (0.35 + 0.65 * smoothstep(12.0, -14.0, z))      # higher toward the back
    h, w = hills, 1.0
    for key, s in LAYOUT['sites'].items():
        k = 1.0 - smoothstep(s['r'], s['r'] + BLEND, math.hypot(x - s['x'], z - s['z']))
        if k > 0:
            h = h * (1 - k) + TRIAL_Y.get(key, 0.0) * k
            w = min(w, 1 - k)
    shore = smoothstep(0.86, 1.0, f)
    return h * (1 - shore) + WATER * shore


def build(step):
    nx, nz = int(math.ceil(ISL['rx'] / step)), int(math.ceil(ISL['rz'] / step))
    idx, verts, faces = {}, [], []

    def vid(i, j):
        if (i, j) not in idx:
            x, z = ISL['cx'] + i * step, ISL['cz'] + j * step
            idx[(i, j)] = len(verts)
            verts.append((x, -z, height(x, z)))                      # Blender y = -three.js z
        return idx[(i, j)]
    for i in range(-nx, nx):
        for j in range(-nz, nz):
            if island_f(ISL['cx'] + (i + 0.5) * step, ISL['cz'] + (j + 0.5) * step) > 1.0:
                continue
            faces.append((vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)))
    me = bpy.data.meshes.new('ground-%s' % step)
    me.from_pydata(verts, [], faces)
    me.update()
    uv = me.uv_layers.new(name='UVMap').data
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for lp in me.loops:
        v = me.vertices[lp.vertex_index].co
        uv[lp.index].uv = (v.x / 3.0, v.y / 3.0)
        col.data[lp.index].color = (0.6, 0.55, 0.5, 1.0)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(me.name, me)
    bpy.context.collection.objects.link(o)
    return o, len(faces) * 2


def sample(step, x, z):
    """Height the grid of `step` gives at (x, z): bilinear inside its cell."""
    i, j = math.floor((x - ISL['cx']) / step), math.floor((z - ISL['cz']) / step)
    u, v = (x - ISL['cx']) / step - i, (z - ISL['cz']) / step - j
    c = [height(ISL['cx'] + (i + a) * step, ISL['cz'] + (j + b) * step) for a, b in ((0, 0), (1, 0), (0, 1), (1, 1))]
    return (c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[2] * (1 - u) + c[3] * u) * v


def max_error(step, fine=0.25, inside=0.84):
    worst, n = 0.0, int(math.ceil(ISL['rx'] / fine))
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            x, z = ISL['cx'] + i * fine, ISL['cz'] + j * fine
            if island_f(x, z) < inside:                               # the falling shore is not walked on
                worst = max(worst, abs(sample(step, x, z) - height(x, z)))
    return worst


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tmp = tempfile.mkdtemp(prefix='mining-terrain-')
    for step in (1.0, 0.75, 0.5):
        o, tris = build(step)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        path = os.path.join(tmp, 'ground-%s.glb' % step)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                                  export_animations=False, export_image_format='NONE', export_texcoords=True,
                                  export_normals=True, export_vertex_color='NAME', export_vertex_color_name='Col',
                                  export_all_vertex_colors=False, export_materials='NONE')
        print('TERRAIN step=%.2f tris=%d bytes=%d err=%.3f' % (step, tris, os.path.getsize(path), max_error(step)))
        bpy.data.objects.remove(o)
    print('TERRAIN_DIR', tmp)


main()
