"""The mining dock on the home island (plot `dock`): on land the harbour house with its light, a cargo crane and the
way to the pier; in the sea beyond the pier a stone wharf with the warehouse, the clock tower and the big crane; along
the wharf the ship that sails to the mines.

    blender -b --factory-startup --python art/blender/home/dock.py -- --out DIR
    node art/blender/home/dock_pack.mjs DIR apps/web/public/assets/island-c

Writes DIR/dock.glb (uncompressed, one node, plot space: the plot's centre on the ground is the origin) and
DIR/dock.json (its lantern glows). The pack compresses it and enters it in the island's manifest as `files.dock`,
which also takes the stand-in off the plot. Only the island's shared slot materials and the lantern glow: 6 draw calls.

Where things stand comes from layout.json `harbour` (plot space) and from the manifest's pier. The house keeps to the
north of the square: the lane from the road to the pier runs through the plot's centre. The land round the plot is only
about 4 by 6 flat, so the harbour grows over the water: the wharf stands west of the shore's blocks and north of the
pier, in the island's own wall stone, and stays east of plot x -20 (the screen's edge at the zoom-out limit is near -23).
The ship's sails are three-cornered like those of the ship that crosses the screen on the way to the mines
(apps/web/src/mining/SailOverlay.tsx).

Axes: functions take three.js axes (x east, y up, z south); B() and V() turn a point into Blender's (x, -z, y).
"""
import json
import math
import os
import random
import types

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_RECIPE = os.path.join(HERE, '..', 'island_c', 'build.py')


def load_home_recipe():
    src = open(HOME_RECIPE, encoding='utf-8').read().rstrip()
    if not src.endswith('\nmain()'):
        raise RuntimeError('island_c/build.py no longer ends with main(): the dock recipe cannot load it')
    mod = types.ModuleType('island_c_build')
    mod.__file__ = os.path.abspath(HOME_RECIPE)
    exec(compile(src[:-len('main()')], mod.__file__, 'exec'), mod.__dict__)
    return mod


C = load_home_recipe()
WEB = os.path.join(C.ROOT, 'apps', 'web')
LAYOUT = json.load(open(C.arg('--layout', os.path.join(WEB, 'src', 'island', 'layout.json')), encoding='utf-8'))
TERRAIN = json.load(open(os.path.join(WEB, 'public', 'assets', 'island-c', 'manifest.json'), encoding='utf-8'))['terrain']
H = LAYOUT['harbour']
W = H['wharf']
PLOT = LAYOUT['buildings']['dock']
PIER = dict(x0=TERRAIN['pier']['start'][0] - PLOT['x'], x1=TERRAIN['pier']['end'][0] - PLOT['x'], top=TERRAIN['pier']['start'][1], half=1.1)
SEA = -1.25             # apps/web/src/island/c/look.ts FLAT_SEA.y; the plot's ground is 0
MAX_TRIS, MAX_DRAWS = 20_000, 6
G = 'dock'
GLOWS = []              # [x, y, z] of every lamp, three.js axes, plot space


def B(x, y, z):
    return (x, -z, y)


def V(x, y, z):
    return Vector((x, -z, y))


def tones():
    def paint(key, slot, tint):
        C.tm(key, slot, tint=tint, label='t_' + key)
    paint('d_stone', 'sandstone', (0.86, 0.8, 0.7))
    paint('d_roof', 'slate-roof', (0.8, 0.86, 1.0))
    paint('d_hull', 'timber', (0.95, 0.78, 0.6))
    paint('d_deck', 'timber', (1.0, 0.92, 0.74))
    paint('d_keel', 'timber', (0.4, 0.33, 0.3))
    paint('d_ore1', 'rock', (0.85, 0.45, 0.3))                  # iron ore, rust red
    paint('d_ore2', 'rock', (0.42, 0.78, 0.68))                 # copper ore, green
    paint('q_wall', 'rock', (0.74, 0.72, 0.69))                 # the island's retaining walls (terrain.py 'wall')
    paint('q_moss', 'rock', (0.52, 0.6, 0.44))                  # their lowest course ('wall_moss')
    paint('q_cope', 'sandstone', (0.5, 0.46, 0.41))             # their coping ('coping')
    for key, tint in dict(
            d_wall=(1.0, 0.95, 0.86), d_lit=(1.0, 0.74, 0.3), d_teal=(0.12, 0.5, 0.52), d_red=(0.82, 0.2, 0.14),
            d_sail=(1.0, 0.95, 0.84), d_sail2=(0.93, 0.86, 0.73), d_gold=(0.98, 0.68, 0.24), d_rope=(0.78, 0.66, 0.46),
            d_foam=(0.9, 0.96, 0.97)).items():
        paint(key, 'plaster', tint)


def fix_normals(o):
    """A closed shell's faces, turned to look out."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def bar(p, q, r, mkey, verts=4, r_top=None):
    """A round or square bar from p to q (Blender points)."""
    p, q = Vector(p), Vector(q)
    d = q - p
    return C.cyl((p + q) / 2, r, d.length, mkey, G, verts=verts, r_top=r_top, rot=d.to_track_quat('Z', 'Y').to_euler(), smooth=verts > 6)


def plank(p, q, width, thick, mkey):
    """A flat board from p to q."""
    p, q = Vector(p), Vector(q)
    d = q - p
    return C.box((p + q) / 2, (d.length, width, thick), mkey, G, rot=(0, -math.asin(d.z / d.length), math.atan2(d.y, d.x)))


def rope(p, q, sag, r=0.018, n=4):
    p, q = Vector(p), Vector(q)
    pts = [p.lerp(q, k / n) - Vector((0, 0, sag * 4 * (k / n) * (1 - k / n))) for k in range(n + 1)]
    for a, b in zip(pts, pts[1:]):
        bar(a, b, r, 'd_rope')


def lamp(x, y, z, s=0.2):
    """A lantern's light with its cap and floor; its glow goes to the manifest."""
    C.box(B(x, y, z), (s, s, s * 1.4), 'lamp', G)
    C.cyl(B(x, y + s * 0.98, z), s * 1.05, s * 0.6, 'iron', G, verts=4, r_top=0.02, rot=(0, 0, math.pi / 4), smooth=False)
    C.box(B(x, y - s * 0.76, z), (s * 1.35, s * 1.35, 0.04), 'iron', G)
    GLOWS.append([x, y, z])


def lump(x, y, z, r, mkey, seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=B(x, y, z))
    o = C.reg(C._active(), mkey, G, smooth=False)
    o.scale = (1.15, 1.0, 0.8)
    return C.lumpy(o, 0.25 * r, 1.6 / r, seed)


def crate(x, y, z, s, yaw, ore=None):
    C.box(B(x, y + s / 2, z), (s, s, s), 'timber', G, rot=(0, 0, yaw))
    for up in (0.04, s - 0.04):
        C.box(B(x, y + up, z), (s + 0.05, s + 0.05, 0.07), 'timber_dark', G, rot=(0, 0, yaw))
    if ore:
        rr = random.Random(int(1000 * (x + z)))
        for k in range(4):
            lump(x + rr.uniform(-0.3, 0.3) * s, y + s + 0.01 + 0.05 * (k == 0), z + rr.uniform(-0.3, 0.3) * s, 0.3 * s, ore, 7 * k + int(100 * s))


def barrel(x, y, z, r=0.24, h=0.62):
    o = C.cyl(B(x, y + h / 2, z), r, h, 'timber', G, verts=10)
    for v in o.data.vertices:                                           # its staves swell in the middle
        k = 1.0 + 0.1 * (1.0 - (v.co.z / (h / 2)) ** 2)
        v.co.x, v.co.y = v.co.x * k, v.co.y * k
    for up in (0.16, 0.84):
        C.torus(B(x, y + h * up, z), r * 1.04, 0.022, 'iron', G, maj=10, mn=4)


def lantern_post(x, z, yaw, hh=2.2, y0=0.0):
    ax, az = math.cos(yaw), math.sin(yaw)
    C.cyl(B(x, y0 + 0.08, z), 0.2, 0.24, 'd_stone', G, verts=7, smooth=False)
    C.box(B(x, y0 + hh / 2, z), (0.14, 0.14, hh), 'timber_dark', G, bevel=0.02)
    plank(V(x - ax * 0.08, y0 + hh - 0.12, z - az * 0.08), V(x + ax * 0.6, y0 + hh - 0.12, z + az * 0.6), 0.09, 0.09, 'timber_dark')
    bar(V(x, y0 + hh - 0.6, z), V(x + ax * 0.36, y0 + hh - 0.16, z + az * 0.36), 0.035, 'timber_dark')
    lx, lz = x + ax * 0.5, z + az * 0.5
    C.box(B(lx, y0 + hh - 0.26, lz), (0.03, 0.03, 0.2), 'iron', G)
    lamp(lx, y0 + hh - 0.5, lz, 0.18)


def house():
    """The harbour house: stone to the sills, plaster and dark timber above, a slate roof, and on its seaward end the
    harbour light."""
    q = H['house']
    hx, hz, w, d = q['x'], q['z'], q['w'], q['d']
    base, wall, rise, ov = 0.3, 1.5, 0.95, 0.24
    top, fz, x0, x1 = base + wall, hz + d / 2, hx - w / 2, hx + w / 2
    C.box(B(hx, base / 2 - 0.3, hz), (w + 0.34, d + 0.34, base + 0.6), 'd_stone', G, bevel=0.04)
    C.box(B(hx, base + wall / 2, hz), (w, d, wall), 'd_wall', G)
    C.box(B(hx, base + 0.24, hz), (w + 0.1, d + 0.1, 0.5), 'd_stone', G, bevel=0.03)
    for sx in (-1, 1):
        for sz in (-1, 1):
            C.box(B(hx + sx * w / 2, base + wall / 2, hz + sz * d / 2), (0.16, 0.16, wall), 'timber_dark', G)
        C.box(B(hx + sx * w / 2, top - 0.07, hz), (0.13, d + 0.16, 0.14), 'timber_dark', G)
        C.box(B(hx + sx * 0.55 + 0.5, base + 0.5 + (wall - 0.5) / 2, fz), (0.1, 0.1, wall - 0.5), 'timber_dark', G)
    for sz in (-1, 1):
        C.box(B(hx, top - 0.07, hz + sz * d / 2), (w + 0.16, 0.13, 0.14), 'timber_dark', G)
    fix_normals(C.mesh('gable', [B(x0, top, hz - d / 2), B(x0, top, hz + d / 2), B(x0, top + rise, hz),
                                 B(x1, top, hz - d / 2), B(x1, top, hz + d / 2), B(x1, top + rise, hz)],
                       [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], 'd_wall', G, smooth=False))
    run = d / 2 + ov
    drop = rise * run / (d / 2)
    for sg in (-1, 1):                                                   # the roof: +1 is the south side, which rises to the north
        C.box(B(hx, top + rise - drop / 2 + 0.06, hz + sg * run / 2), (w + 2 * ov, math.hypot(run, drop), 0.12), 'd_roof', G,
              rot=(sg * math.atan2(rise, d / 2), 0, 0))
        for ex in (x0 - ov, x1 + ov):                                    # barge boards
            plank(V(ex, top + rise + 0.05, hz), V(ex, top + rise - drop + 0.05, hz + sg * run), 0.08, 0.16, 'timber_dark')
    C.box(B(hx, top + rise + 0.1, hz), (w + 2 * ov + 0.08, 0.16, 0.12), 'timber_dark', G)
    # the south face: a double door, two lit windows with shutters, a life ring between them
    dx = hx - 0.72
    C.box(B(dx, base + 0.6, fz + 0.02), (0.96, 0.1, 1.2), 'timber', G)
    C.box(B(dx, base + 0.6, fz + 0.05), (0.04, 0.08, 1.2), 'timber_dark', G)
    for sg in (-1, 1):
        C.box(B(dx + sg * 0.53, base + 0.63, fz + 0.03), (0.1, 0.14, 1.32), 'timber_dark', G)
        C.box(B(dx + sg * 0.24, base + 0.62, fz + 0.09), (0.05, 0.04, 0.16), 'd_gold', G)
        for up in (0.28, 0.95):
            C.box(B(dx + sg * 0.25, base + up, fz + 0.075), (0.4, 0.03, 0.07), 'iron', G)
    C.box(B(dx, base + 1.28, fz + 0.03), (1.24, 0.16, 0.13), 'timber_dark', G)
    C.box(B(dx, 0.08, fz + 0.34), (1.36, 0.52, 0.16), 'd_stone', G, bevel=0.03)
    C.box(B(dx, 0.2, fz + 0.16), (1.2, 0.3, 0.2), 'd_stone', G, bevel=0.03)
    for wx in (hx + 0.52, hx + 1.12):
        C.box(B(wx, base + 0.92, fz + 0.01), (0.44, 0.08, 0.52), 'd_lit', G)
        C.box(B(wx, base + 0.92, fz + 0.04), (0.04, 0.06, 0.52), 'timber_dark', G)
        C.box(B(wx, base + 0.92, fz + 0.04), (0.44, 0.06, 0.04), 'timber_dark', G)
        C.box(B(wx, base + 0.62, fz + 0.06), (0.56, 0.16, 0.07), 'd_stone', G)
    for sx in (hx + 0.52 - 0.3, hx + 1.12 + 0.3):
        C.box(B(sx, base + 0.92, fz + 0.03), (0.15, 0.05, 0.56), 'd_teal', G)
    C.torus(B(hx - 0.02, base + 0.98, fz + 0.07), 0.19, 0.06, 'd_red', G, rot=(math.pi / 2, 0, 0), maj=14, mn=6)
    C.box(B(dx, base + 1.52, fz + 0.2), (0.05, 0.4, 0.05), 'iron', G)
    lamp(dx, base + 1.36 + 0.0, fz + 0.38, 0.14)
    # the seaward gable: a round lit window; a chimney at the far end
    C.cyl(B(x0 - 0.01, top + 0.3, hz), 0.2, 0.08, 'd_lit', G, verts=10, rot=(0, math.pi / 2, 0), smooth=False)
    C.torus(B(x0 - 0.04, top + 0.3, hz), 0.21, 0.035, 'timber_dark', G, rot=(0, math.pi / 2, 0), maj=12, mn=4)
    C.box(B(x1 - 0.55, top + rise * 0.5 + 0.35, hz - 0.42), (0.34, 0.34, 0.95), 'd_stone', G, bevel=0.02)
    C.box(B(x1 - 0.55, top + rise * 0.5 + 0.85, hz - 0.42), (0.46, 0.46, 0.08), 'd_stone', G)
    # the harbour light: a small tower through the ridge, an open lantern stage under a pointed roof
    tx, ty = x0 + 0.6, top + rise
    C.box(B(tx, ty - 0.1, hz), (0.68, 0.68, 1.0), 'd_wall', G)
    for sx in (-1, 1):
        for sz in (-1, 1):
            C.box(B(tx + sx * 0.34, ty - 0.1, hz + sz * 0.34), (0.1, 0.1, 1.02), 'timber_dark', G)
            C.box(B(tx + sx * 0.31, ty + 0.75, hz + sz * 0.31), (0.06, 0.06, 0.6), 'timber_dark', G)
    C.box(B(tx, ty + 0.43, hz), (0.9, 0.9, 0.08), 'timber_dark', G)
    lamp(tx, ty + 0.76, hz, 0.27)
    C.cyl(B(tx, ty + 1.3, hz), 0.66, 0.52, 'd_roof', G, verts=4, r_top=0.03, rot=(0, 0, math.pi / 4), smooth=False)
    C.sphere(B(tx, ty + 1.6, hz), 0.07, 'd_gold', G, segs=8, rings=6)


def crane(q, y0=0.0, k=1.0, ore='d_ore1'):
    """A cargo crane: a king post on a stone foot, a jib out over the cargo, a crate of ore on its rope. k: its size."""
    cx, cz, tx, tz = q['x'], q['z'], q['tipX'], q['tipZ']
    ux, uz = tx - cx, tz - cz
    ul = math.hypot(ux, uz)
    ux, uz = ux / ul, uz / ul
    Y = lambda h: y0 + h * k
    C.cyl(B(cx, y0 + 0.14, cz), 0.5 * k, 0.3, 'd_stone', G, verts=10, r_top=0.44 * k, smooth=False)
    C.box(B(cx, (y0 + 0.28 + Y(2.98)) / 2, cz), (0.2 * k, 0.2 * k, Y(2.98) - y0 - 0.28), 'timber_dark', G, bevel=0.02)
    foot, tip = V(cx, Y(1.3), cz), V(tx, Y(3.05), tz)
    along = (tip - foot).normalized()
    bar(foot - along * 0.15, tip + along * 0.12, 0.085 * k, 'timber')
    bar(V(cx, Y(2.95), cz), tip, 0.02, 'd_rope')
    bar(V(cx, Y(0.55), cz), foot.lerp(tip, 0.4), 0.055 * k, 'timber_dark')
    bar(V(cx - ux * k, y0 + 0.3, cz - uz * k), V(cx, Y(2.4), cz), 0.06 * k, 'timber_dark')
    bar(V(cx - uz * 0.26, Y(0.95), cz + ux * 0.26), V(cx + uz * 0.26, Y(0.95), cz - ux * 0.26), 0.12, 'timber', verts=8)      # the winch
    bar(V(cx + uz * 0.3, Y(0.95), cz - ux * 0.3), V(cx + uz * 0.3, Y(0.95) + 0.25, cz - ux * 0.3), 0.025, 'iron')
    bar(V(cx, Y(1.0), cz), tip, 0.016, 'd_rope')
    C.sphere(B(tx, Y(3.05), tz), 0.09, 'iron', G, segs=8, rings=5)
    hook, s = Y(3.05) - 1.0, 0.46
    bar(tip, V(tx, hook, tz), 0.018, 'd_rope')
    floor = hook - 0.36 - s
    crate(tx, floor, tz, s, 0.5, ore)
    for sx in (-1, 1):
        for sz in (-1, 1):
            bar(V(tx, hook, tz), V(tx + sx * s * 0.4, floor + s, tz + sz * s * 0.4), 0.012, 'd_rope')


def quay():
    """The way across the square's lawn, from the road's cobbles to the pier, in dressed slabs; and what stands about the
    square, all of it off that way."""
    rr = random.Random(11)
    x = 1.95
    while x > PIER['x0'] + 0.2:
        w = rr.uniform(0.62, 0.86)
        split = rr.uniform(-0.2, 0.2)
        for z0, z1 in ((-0.98, split - 0.03), (split + 0.03, 0.98)):
            C.box(B(x - w / 2, 0.02 + rr.uniform(0.0, 0.012), (z0 + z1) / 2), (w - 0.06, z1 - z0, 0.08), 'd_stone', G, bevel=0.02)
        x -= w
    lantern_post(-1.95, -1.5, 0.6)
    lantern_post(1.3, 2.6, math.pi + 0.5)
    crate(2.72, 0.1, -1.4, 0.44, 0.15, 'd_ore1')
    crate(2.7, 0.1, -0.88, 0.4, -0.2, 'd_ore2')
    crate(2.74, 0.54, -1.38, 0.34, 0.5)
    barrel(3.16, 0.14, -1.08)
    # a hand cart of ore, set down by the crane
    x, z = 0.3, 2.35
    C.box(B(x, 0.42, z), (0.9, 0.56, 0.26), 'timber', G)
    C.box(B(x, 0.3, z), (1.0, 0.62, 0.05), 'timber_dark', G)
    for sz in (-1, 1):
        C.cyl(B(x - 0.1, 0.24, z + sz * 0.33), 0.24, 0.06, 'timber_dark', G, verts=12, rot=(math.pi / 2, 0, 0), smooth=False)
        C.cyl(B(x - 0.1, 0.24, z + sz * 0.36), 0.07, 0.05, 'iron', G, verts=8, rot=(math.pi / 2, 0, 0), smooth=False)
        bar(V(x + 0.4, 0.4, z + sz * 0.22), V(x + 1.05, 0.2, z + sz * 0.22), 0.03, 'timber_dark')
    for k, (dx, dz) in enumerate(((-0.22, -0.1), (0.05, 0.1), (0.26, -0.08), (-0.02, -0.06))):
        lump(x + dx, 0.58 + 0.06 * (k == 3), z + dz, 0.15, 'd_ore2' if k % 2 else 'd_ore1', 30 + k)
    for k in range(3):                                                    # a coil of rope by the crane's foot
        C.torus(B(-0.85, 0.05 + 0.07 * k, 2.3), 0.2 - 0.02 * k, 0.04, 'd_rope', G, maj=12, mn=5)


def slab(x0, x1, z0, z1, y0, y1, mkey):
    """A stone block between two corners."""
    return C.box(B((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, z1 - z0, y1 - y0), mkey, G)


def gabled(x0, x1, z0, z1, y0, wall, rise, ov):
    """A plastered, timber-framed storey under a slate roof whose ridge runs east-west; returns the ridge's height."""
    cx, cz, w, d, top = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y0 + wall
    C.box(B(cx, y0 + wall / 2, cz), (w, d, wall), 'd_wall', G)
    fix_normals(C.mesh('gable', [B(x0, top, z0), B(x0, top, z1), B(x0, top + rise, cz), B(x1, top, z0), B(x1, top, z1), B(x1, top + rise, cz)],
                       [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], 'd_wall', G, smooth=False))
    run = d / 2 + ov
    drop = rise * run / (d / 2)
    for sg in (-1, 1):
        C.box(B(cx, top + rise - drop / 2 + 0.06, cz + sg * run / 2), (w + 2 * ov, math.hypot(run, drop), 0.12), 'd_roof', G,
              rot=(sg * math.atan2(rise, d / 2), 0, 0))
        for ex in (x0 - ov, x1 + ov):
            plank(V(ex, top + rise + 0.05, cz), V(ex, top + rise - drop + 0.05, cz + sg * run), 0.08, 0.16, 'timber_dark')
    C.box(B(cx, top + rise + 0.1, cz), (w + 2 * ov + 0.08, 0.16, 0.12), 'timber_dark', G)
    for sx in (x0, x1):
        for sz in (z0, z1):
            C.box(B(sx, y0 + wall / 2, sz), (0.16, 0.16, wall), 'timber_dark', G)
    for sz in (z0, z1):
        C.box(B(cx, top - 0.07, sz), (w + 0.16, 0.13, 0.14), 'timber_dark', G)
    return top + rise


def window(x, y, z, w=0.44, h=0.52, shutters=True):
    """A lit window in a south face (z: the wall's face)."""
    C.box(B(x, y, z + 0.01), (w, 0.08, h), 'd_lit', G)
    C.box(B(x, y, z + 0.04), (0.04, 0.06, h), 'timber_dark', G)
    C.box(B(x, y, z + 0.04), (w, 0.06, 0.04), 'timber_dark', G)
    C.box(B(x, y - h / 2 - 0.04, z + 0.06), (w + 0.12, 0.16, 0.07), 'd_stone', G)
    if shutters:
        for sg in (-1, 1):
            C.box(B(x + sg * (w / 2 + 0.08), y, z + 0.03), (0.15, 0.05, h + 0.04), 'd_teal', G)


def wharf_body():
    """The stone wharf standing in the sea beyond the pier: the island's own wall stone on a mossy foot under dressed
    slabs, a landing one step lower where the pier comes in, stairs from it down to the water, a parapet round its
    landward corner."""
    x0, x1, z0, z1, top, L = W['x0'], W['x1'], W['z0'], W['z1'], W['top'], W['landing']
    floor = SEA - 0.9

    def block(a0, a1, b0, b1, t):
        slab(a0 - 0.06, a1 + 0.06, b0 - 0.06, b1 + 0.06, floor, SEA + 0.32, 'q_moss')
        slab(a0, a1, b0, b1, SEA + 0.32, t - 0.14, 'q_wall')
        slab(a0 - 0.09, a1 + 0.09, b0 - 0.09, b1 + 0.09, t - 0.14, t, 'd_stone')

    block(x0, x1, z0, z1, top)
    low = top - 0.115
    block(L['x0'], L['x1'], z1 - 0.3, L['z1'], low)
    for z in (z0 + 0.9, z1 - 1.0):                                         # buttresses on the seaward end
        slab(x0 - 0.34, x0, z - 0.3, z + 0.3, floor, top - 0.5, 'q_wall')
        slab(x0 - 0.4, x0, z - 0.36, z + 0.36, top - 0.5, top - 0.38, 'q_cope')
    y = low
    for i in range(8):                                                     # the water stairs
        y -= 0.18
        slab(L['x0'] + 0.12, L['x1'] - 0.12, L['z1'] + 0.3 * i, L['z1'] + 0.3 * (i + 1) + 0.02, floor, y, 'd_stone' if i < 6 else 'q_moss')
    for a0, a1, b0, b1 in ((x1 - 0.28, x1, z0, z1 - 0.9), (H['tower']['x'] + H['tower']['w'] / 2, x1, z0, z0 + 0.28)):
        slab(a0, a1, b0, b1, top, top + 0.55, 'q_wall')
        slab(a0 - 0.05, a1 + 0.05, b0 - 0.05, b1 + 0.05, top + 0.55, top + 0.65, 'q_cope')


def wharf_hall():
    """The harbour's warehouse along the back of the wharf: a stone floor of four cargo doors, a jettied plastered
    floor of lit windows above, a hoist at its seaward gable."""
    q, y0 = H['hall'], W['top']
    x0, x1, z0, z1 = q['x0'], q['x1'], q['z0'], q['z1']
    cz, g, n = (z0 + z1) / 2, 1.5, 4
    slab(x0, x1, z0, z1, y0, y0 + g, 'd_stone')
    slab(x0 - 0.07, x1, z0 - 0.07, z1 + 0.07, y0, y0 + 0.26, 'q_wall')
    bay = (x1 - x0) / n
    for i in range(n + 1):
        slab(x0 + bay * i - 0.16, x0 + bay * i + 0.16, z1, z1 + 0.14, y0, y0 + g, 'q_wall')
    for i in range(n):
        bx = x0 + bay * (i + 0.5)
        C.box(B(bx, y0 + 0.64, z1 + 0.02), (bay - 0.56, 0.1, 1.28), 'timber', G)
        C.box(B(bx, y0 + 0.64, z1 + 0.05), (0.05, 0.08, 1.28), 'timber_dark', G)
        for up in (0.3, 1.0):
            C.box(B(bx, y0 + up, z1 + 0.075), (bay - 0.6, 0.03, 0.07), 'iron', G)
        slab(bx - bay / 2 + 0.16, bx + bay / 2 - 0.16, z1, z1 + 0.11, y0 + 1.28, y0 + g, 'q_cope')
    j, yb = 0.16, y0 + g + 0.12
    slab(x0 - 0.1, x1, z0 - 0.05, z1 + j + 0.06, y0 + g, yb, 'timber_dark')
    ridge = gabled(x0, x1, z0, z1 + j, yb, 1.25, 1.15, 0.26)
    for i in range(n):
        window(x0 + bay * (i + 0.5), yb + 0.68, z1 + j)
        if i:
            C.box(B(x0 + bay * i, yb + 0.625, z1 + j), (0.1, 0.1, 1.25), 'timber_dark', G)
    rz = cz + j / 2
    C.box(B(x0 - 0.02, yb + 0.6, rz), (0.08, 0.7, 1.0), 'timber', G)                     # the loft door
    bar(V(x0 + 0.1, ridge - 0.3, rz), V(x0 - 1.0, ridge - 0.3, rz), 0.05, 'timber_dark')
    bar(V(x0 - 0.85, ridge - 0.3, rz), V(x0 - 0.85, y0 + 1.5, rz), 0.015, 'd_rope')
    lump(x0 - 0.85, y0 + 1.3, rz, 0.26, 'd_sail2', 5)
    for fx in (0.3, 0.72):                                                               # chimneys
        px = x0 + (x1 - x0) * fx
        slab(px - 0.17, px + 0.17, rz - 0.55, rz - 0.21, ridge - 0.6, ridge + 0.4, 'd_stone')
        slab(px - 0.23, px + 0.23, rz - 0.61, rz - 0.15, ridge + 0.4, ridge + 0.48, 'q_cope')


def wharf_tower():
    """The harbour's clock tower at the head of the landing: dressed stone with the wall's stone at its corners, a
    lit clock, a bell in an open stage under a slate spire. It carries no beam: the island's lighthouse stands south
    of the cove."""
    q, y0 = H['tower'], W['top']
    x, z, w, sh = q['x'], q['z'], q['w'], 4.6
    slab(x - w / 2, x + w / 2, z - w / 2, z + w / 2, y0, y0 + sh, 'd_stone')
    slab(x - w / 2 - 0.12, x + w / 2 + 0.12, z - w / 2 - 0.12, z + w / 2 + 0.12, y0, y0 + 0.6, 'q_wall')
    for up in (1.95, 3.15):
        slab(x - w / 2 - 0.05, x + w / 2 + 0.05, z - w / 2 - 0.05, z + w / 2 + 0.05, y0 + up, y0 + up + 0.1, 'q_cope')
    for sx in (-1, 1):
        for sz in (-1, 1):
            for k in range(7):
                a, b = (0.15, 0.1) if k % 2 else (0.1, 0.15)
                C.box(B(x + sx * w / 2, y0 + 0.78 + 0.56 * k, z + sz * w / 2), (2 * a, 2 * b, 0.3), 'q_wall', G)
    s = z + w / 2
    C.box(B(x, y0 + 0.7, s + 0.02), (0.74, 0.1, 1.4), 'timber', G)
    C.box(B(x, y0 + 0.7, s + 0.05), (0.04, 0.08, 1.4), 'timber_dark', G)
    slab(x - 0.52, x + 0.52, s, s + 0.16, y0 + 1.4, y0 + 1.6, 'q_cope')
    window(x, y0 + 2.6, s, 0.34, 0.5, shutters=False)
    cy = y0 + 3.9
    C.cyl(B(x, cy, s + 0.02), 0.5, 0.08, 'd_lit', G, verts=16, rot=(math.pi / 2, 0, 0), smooth=False)
    C.torus(B(x, cy, s + 0.05), 0.52, 0.05, 'timber_dark', G, rot=(math.pi / 2, 0, 0), maj=16, mn=5)
    bar(V(x, cy, s + 0.09), V(x, cy + 0.36, s + 0.09), 0.022, 'iron')
    bar(V(x, cy, s + 0.09), V(x + 0.24, cy - 0.1, s + 0.09), 0.028, 'iron')
    by = y0 + sh
    slab(x - w / 2 - 0.15, x + w / 2 + 0.15, z - w / 2 - 0.15, z + w / 2 + 0.15, by, by + 0.12, 'q_cope')
    for sx in (-1, 1):
        for sz in (-1, 1):
            C.box(B(x + sx * (w / 2 - 0.12), by + 0.67, z + sz * (w / 2 - 0.12)), (0.22, 0.22, 1.1), 'd_stone', G)
    slab(x - w / 2 - 0.05, x + w / 2 + 0.05, z - w / 2 - 0.05, z + w / 2 + 0.05, by + 1.22, by + 1.36, 'q_cope')
    C.sphere(B(x, by + 0.7, z), 0.3, 'd_gold', G, segs=10, rings=6)
    bar(V(x, by + 0.95, z), V(x, by + 1.22, z), 0.03, 'iron')
    C.cyl(B(x, by + 1.36 + 0.95, z), (w + 0.5) * 0.7071, 1.9, 'd_roof', G, verts=4, r_top=0.03, rot=(0, 0, math.pi / 4), smooth=False)
    C.sphere(B(x, by + 3.33, z), 0.09, 'd_gold', G, segs=8, rings=6)
    bar(V(x, by + 3.3, z), V(x, by + 4.05, z), 0.02, 'iron')
    C.mesh('pennant', [V(x, by + 4.05, z), V(x, by + 3.72, z), V(x + 0.85, by + 3.86, z + 0.05)], [(0, 1, 2), (0, 2, 1)], 'd_red', G, smooth=False)


def wharf_things():
    """On the wharf: bollards and lanterns along its edge, cargo by the warehouse's doors, the big crane at its seaward end."""
    top, face, hz = W['top'], W['z1'], H['hall']['z1']
    for x in W['bollards']:
        C.cyl(B(x, top + 0.17, face - 0.3), 0.13, 0.34, 'iron', G, verts=8, r_top=0.11, smooth=False)
        C.cyl(B(x, top + 0.36, face - 0.3), 0.17, 0.06, 'iron', G, verts=8, smooth=False)
    for x in (-12.3, -14.9, -17.5):
        lantern_post(x, face - 0.32, 0.0, 2.3, top)
    lantern_post(W['x1'] - 0.7, face - 0.4, math.pi, 2.3, top)
    crate(-12.1, top, hz + 0.6, 0.5, 0.2, 'd_ore1')
    crate(-12.7, top, hz + 0.55, 0.42, -0.15, 'd_ore2')
    crate(-12.15, top + 0.5, hz + 0.57, 0.36, 0.5)
    barrel(-15.3, top, hz + 0.5)
    barrel(-15.85, top, hz + 0.55, 0.22, 0.55)
    crate(-16.6, top, hz + 0.55, 0.46, 0.1)
    barrel(W['x1'] - 0.8, top, W['z0'] + 0.75)
    barrel(W['x1'] - 1.3, top, W['z0'] + 0.7, 0.22, 0.55)
    crate(W['x1'] - 0.85, top, W['z0'] + 1.4, 0.44, 0.3, 'd_ore1')
    for k in range(3):
        C.torus(B(-13.9, top + 0.05 + 0.07 * k, face - 0.75), 0.2 - 0.02 * k, 0.04, 'd_rope', G, maj=12, mn=5)
    crane(H['wharfCrane'], top, 1.4, 'd_ore2')


def section(s):
    """The hull at s (0 the stern, 1 the bow): its place along the keel, half its beam, its rail's and its keel's height."""
    q = H['ship']
    f = 0.72 + 0.28 * math.sin(math.pi / 2 * min(1.0, s / 0.42)) if s < 0.42 else 1.0 - ((s - 0.42) / 0.58) ** 2.4
    rail = SEA + 0.78 + 0.5 * (max(0.0, s - 0.55) / 0.45) ** 2 + 0.3 * (max(0.0, 0.3 - s) / 0.3) ** 2
    keel = SEA - 0.38 + 0.9 * (max(0.0, s - 0.7) / 0.3) ** 2.2 + 0.15 * (max(0.0, 0.15 - s) / 0.15) ** 2
    return q['x'] + q['length'] * (0.5 - s), max(0.03, q['beam'] / 2 * f), rail, keel


DECK = 0.24             # the deck lies this far under the rail


def hull():
    sz, n, m = H['ship']['z'], 15, 5
    per = 2 * m + 5
    verts, faces, mats = [], [], []
    for i in range(n):
        x, hb, rail, keel = section(i / (n - 1))
        for j in range(-m, m + 1):
            th = abs(j) / m * math.pi / 2
            verts.append(B(x, rail - (rail - keel) * math.cos(th) ** 1.1, sz + math.copysign(hb * math.sin(th) ** 0.7, j)))
        hi, hd = max(hb - 0.08, 0.0), max(hb - 0.1, 0.0)
        verts += [B(x, rail, sz - hi), B(x, rail - DECK, sz - hd), B(x, rail - DECK, sz + hd), B(x, rail, sz + hi)]
    chain = [0, 2 * m + 1, 2 * m + 2, 2 * m + 3, 2 * m + 4, 2 * m]        # rail, inside of the bulwark, deck, and up again
    for i in range(n - 1):
        a, b = i * per, (i + 1) * per
        for j in range(2 * m):
            faces.append((a + j, a + j + 1, b + j + 1, b + j))
            up = min(abs(j - m), abs(j + 1 - m))                           # strakes counted up from the keel
            mats.append(2 if up == m - 1 else 0 if up == m - 2 else 1)
        for k, (c0, c1) in enumerate(zip(chain, chain[1:])):
            faces.append((a + c0, b + c0, b + c1, a + c1))
            mats.append(3 if k == 2 else 4)
    end = list(range(2 * m + 1)) + [2 * m + 4, 2 * m + 3, 2 * m + 2, 2 * m + 1]
    faces += [tuple(end), tuple((n - 1) * per + k for k in reversed(end))]
    mats += [0, 0]
    o = C.mesh('hull', verts, faces, 'd_hull', G, smooth=False)
    if len(o.data.polygons) != len(mats):
        raise RuntimeError('the hull lost faces')
    for key in ('d_keel', 'd_teal', 'd_deck', 'timber_dark'):
        o.data.materials.append(C.M[key][0])
    for p, k in zip(o.data.polygons, mats):
        p.material_index = k
        p.use_smooth = k < 3
    fix_normals(o)
    # white water where the hull meets the sea
    ring = []
    for i in range(n):
        x, hb, rail, keel = section(i / (n - 1))
        if keel >= SEA:
            break
        th = math.acos(min(1.0, ((rail - SEA) / (rail - keel)) ** (1 / 1.1)))
        ring.append((x, hb * math.sin(th) ** 0.7, 0.1 + 0.035 * math.sin(1.9 * i)))
    verts = []
    for x, hw, out in ring:
        verts += [B(x, SEA + 0.012, sz - hw - out), B(x, SEA + 0.012, sz - hw + 0.03), B(x, SEA + 0.012, sz + hw - 0.03), B(x, SEA + 0.012, sz + hw + out)]
    faces = [(4 * i + k, 4 * i + k + 1, 4 * i + k + 5, 4 * i + k + 4) for i in range(len(ring) - 1) for k in (0, 2)]
    faces += [(0, 3, 2, 1)]
    o = C.mesh('foam', verts, faces, 'd_foam', G, smooth=False)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
    bm.to_mesh(o.data)
    bm.free()


def tri_sail(tack, clew, head, belly, rows=6):
    """A three-cornered sail, full of wind toward the player (south): two sheets back to back, cloth in panels."""
    a, b, c = Vector(tack), Vector(clew), Vector(head)
    nrm = (b - a).cross(c - a).normalized()
    if nrm.y > 0:
        nrm = -nrm
    idx, verts = [], []
    for r in range(rows + 1):
        lr, er = a.lerp(c, r / rows), b.lerp(c, r / rows)
        m = rows - r + 1
        row = []
        for t in range(m):
            u = t / (m - 1) if m > 1 else 0.0
            row.append(len(verts))
            verts.append(lr.lerp(er, u) + nrm * belly * math.sin(math.pi * u) * math.sin(math.pi * (0.1 + 0.8 * r / rows)))
        idx.append(row)
    tris, cols = [], []
    for r in range(rows):
        for t in range(len(idx[r]) - 1):
            tris.append((idx[r][t], idx[r][t + 1], idx[r + 1][t]))
            cols.append(t % 2)
            if t + 1 < len(idx[r + 1]):
                tris.append((idx[r][t + 1], idx[r + 1][t + 1], idx[r + 1][t]))
                cols.append(t % 2)
    nv = len(verts)
    o = C.mesh('sail', verts + [v - nrm * 0.03 for v in verts], tris + [(k[0] + nv, k[2] + nv, k[1] + nv) for k in tris], 'd_sail', G, smooth=True)
    o.data.materials.append(C.M['d_sail2'][0])
    for p, k in zip(o.data.polygons, cols + cols):
        p.material_index = k
    if o.data.polygons[0].normal.dot(nrm) < 0:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
    return o


def ship():
    """The ship for the mines: a two-masted cargo ketch lying along the wharf's south face, her bow to the open sea.
    Built at the hull's own size, then scaled about her stern at the waterline."""
    q = H['ship']
    sz, k = q['z'], q['scale']
    start, glow0 = len(C.PARTS), len(GLOWS)
    hull()
    at = lambda s: section(s)[0]
    deck = lambda s: section(s)[2] - DECK
    ms, mh, zs, zh = 0.6, 4.7, 0.22, 3.5                                  # main and mizzen: where along the hull, how tall
    xm, dm, xz, dz = at(ms), deck(ms), at(zs), deck(zs)
    bar(V(xm, dm - 0.1, sz), V(xm, dm + mh, sz), 0.08, 'timber', verts=8, r_top=0.04)
    bar(V(xm - 0.05, dm + 0.86, sz), V(xm + 2.1, dm + 1.0, sz), 0.045, 'timber', verts=6)
    tri_sail(V(xm + 0.07, dm + 0.98, sz), V(xm + 2.0, dm + 1.09, sz), V(xm + 0.05, dm + mh - 0.2, sz), 0.3)
    bar(V(xz, dz - 0.1, sz), V(xz, dz + zh, sz), 0.065, 'timber', verts=8, r_top=0.035)
    bar(V(xz - 0.05, dz + 0.95, sz), V(xz + 1.8, dz + 1.05, sz), 0.04, 'timber', verts=6)
    tri_sail(V(xz + 0.06, dz + 1.05, sz), V(xz + 1.7, dz + 1.13, sz), V(xz + 0.04, dz + zh - 0.15, sz), 0.22, rows=4)
    tip = V(at(1) - 0.5, section(1)[2] + 0.22, sz)
    bar(V(at(0.9), section(0.9)[2] - 0.06, sz), tip, 0.055, 'timber', verts=6, r_top=0.035)
    tri_sail(tip + Vector((0.08, 0, 0.04)), V(xm - 0.25, dm + 0.95, sz), V(xm - 0.06, dm + mh - 0.6, sz), 0.22, rows=5)
    bar(V(xm, dm + mh - 0.1, sz), V(xz, dz + zh - 0.05, sz), 0.012, 'd_rope')
    for xx, yy, ss in ((xm, dm + mh - 1.0, ms), (xz, dz + zh - 0.8, zs)):
        for sg in (-1, 1):
            for dx in (-0.3, 0.3):
                bar(V(xx, yy, sz), V(xx + dx, section(ss)[2], sz + sg * (section(ss)[1] - 0.04)), 0.012, 'd_rope')
    for xx, yy in ((xm, dm + mh), (xz, dz + zh)):
        C.mesh('pennant', [V(xx, yy, sz), V(xx, yy - 0.28, sz), V(xx + 0.75, yy - 0.18, sz + 0.06)], [(0, 1, 2), (0, 2, 1)], 'd_red', G, smooth=False)
        C.sphere(B(xx, yy + 0.03, sz), 0.05, 'd_gold', G, segs=8, rings=5)
    # the cabin aft, lit; the hatch; the cargo forward
    xc, dc = at(0.17), deck(0.17)
    wc = 2 * section(0.17)[1] - 0.46
    C.box(B(xc, dc + 0.3, sz), (1.05, wc, 0.62), 'd_wall', G)
    C.box(B(xc, dc + 0.64, sz), (1.24, wc + 0.16, 0.08), 'timber_dark', G)
    C.box(B(xc - 0.53, dc + 0.27, sz), (0.05, 0.36, 0.5), 'timber', G)
    for sg in (-1, 1):
        for dx in (-0.26, 0.26):
            C.cyl(B(xc + dx, dc + 0.36, sz + sg * (wc / 2 + 0.005)), 0.09, 0.05, 'd_lit', G, verts=8, rot=(math.pi / 2, 0, 0), smooth=False)
    C.box(B(at(0.42), deck(0.42) + 0.05, sz), (0.7, 0.62, 0.1), 'timber_dark', G)
    crate(at(0.68), deck(0.68), sz - 0.2, 0.36, 0.2, 'd_ore2')
    crate(at(0.74), deck(0.74), sz + 0.2, 0.32, -0.3, 'd_ore1')
    barrel(at(0.8), deck(0.8), sz - 0.04, 0.17, 0.42)
    xs, rs = at(0.0), section(0.0)[2]
    C.box(B(xs + 0.07, SEA + 0.1, sz), (0.1, 0.06, 1.1), 'timber_dark', G)                 # the rudder
    for sg in (-1, 1):                                                                       # the stern windows
        C.cyl(B(xs + 0.02, SEA + 0.66, sz + sg * 0.27), 0.1, 0.05, 'd_lit', G, verts=8, rot=(0, math.pi / 2, 0), smooth=False)
    bar(V(xs - 0.04, rs - 0.05, sz + 0.45), V(xs + 0.12, rs + 0.8, sz + 0.45), 0.03, 'timber_dark')
    lamp(xs + 0.12, rs + 0.94, sz + 0.45, 0.15)
    parts = C.PARTS[start:]
    C.bake(parts)
    pivot = V(xs, SEA, sz)
    turn = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(q['yaw']), 4, 'Z') @ Matrix.Scale(k, 4) @ Matrix.Translation(-pivot)
    for o in parts:
        o.data.transform(turn)
        o.data.update()
    for g in GLOWS[glow0:]:
        p = turn @ V(*g)
        g[:] = [p.x, p.z, -p.y]
    # made fast to the wharf: a gangplank from its edge down to her waist, a line from a bollard to each end
    top, face = W['top'], W['z1']
    waist = turn @ V(at(0.45), section(0.45)[2] + 0.02, sz - section(0.45)[1] + 0.2)
    plank(V(waist.x, top + 0.03, face - 0.35), waist, 0.5, 0.05, 'timber')
    for ss, bx in ((0.05, W['bollards'][0]), (0.9, W['bollards'][-1])):
        rope(V(bx, top + 0.3, face - 0.3), turn @ V(at(ss), section(ss)[2] + 0.02, sz - section(ss)[1] * 0.7), 0.3)


def main():
    out_dir = C.arg('--out', None)
    if not out_dir:
        raise SystemExit('usage: blender -b --python dock.py -- --out DIR')
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    C.T.make_standins(force=False)
    C.make_materials()
    tones()
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k
    house()
    crane(H['crane'])
    quay()
    wharf_body()
    wharf_hall()
    wharf_tower()
    wharf_things()
    ship()
    parts = list(C.PARTS)
    C.bake(parts)
    for o in parts:
        C.box_uv(o)
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
    o = C.join(parts, 'dock')
    path = os.path.join(out_dir, 'dock.glb')
    C.set_sides(set())
    C.export_selected(path, [o])
    stats = C.check_file(path, set())
    print('DOCK', json.dumps(stats))
    if stats['tris'] > MAX_TRIS or stats['drawCalls'] > MAX_DRAWS:
        raise RuntimeError('dock.glb has %d triangles and %d draw calls, budget %d and %d' % (stats['tris'], stats['drawCalls'], MAX_TRIS, MAX_DRAWS))
    glows = [dict(kind='lantern', x=round(x, 3), y=round(y, 3), z=round(z, 3)) for x, y, z in GLOWS]
    json.dump(dict(glows=glows), open(os.path.join(out_dir, 'dock.json'), 'w'))


main()
