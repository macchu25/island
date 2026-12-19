"""The floating islands over Cloud Hill (home island), from the layout's `cloudHill`.

    blender -b --factory-startup --python art/blender/home/islets.py -- --out apps/web/public/assets/island-c
    node art/blender/home/islets_pack.mjs apps/web/public/assets/island-c/islets.glb

Writes OUT/islets.glb in island space, uncompressed. One node per moving part, so the game can let them ride up and
down on their own (apps/web/src/cloud/HillScenery.tsx): `ride_a` (the mill's island), `ride_b`, `ride_c` (the small
ones), `steps` (the floating stones that lead up from the hill) and `sails` (origin at the mill's axle, turning about
its own z axis). Only the island's shared slot materials, the same grass and rock as the land below, and `water`, the
river's own material, which the game moves.

No two islands are alike. Three show what waits on the cloud map: the mill, the island with the falls and the
observatory. The small ones: the flying cat's house with its landing deck, a moored balloon, a blossom tree, a
lavender bed. Size: a standing cat is 1.15 high here (CAT); every door and the balloon's basket are made for it.

Axes: functions work in three.js axes (x, z ground, y up); a vertex is written as Blender (x, -z, y).
"""
import json
import math
import os
import random
import types

import bmesh
import bpy
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_RECIPE = os.path.join(HERE, '..', 'island_c', 'build.py')


def load_home_recipe():
    src = open(HOME_RECIPE, encoding='utf-8').read().rstrip()
    if not src.endswith('\nmain()'):
        raise RuntimeError('island_c/build.py no longer ends with main(): the islet recipe cannot load it')
    mod = types.ModuleType('island_c_build')
    mod.__file__ = os.path.abspath(HOME_RECIPE)
    exec(compile(src[:-len('main()')], mod.__file__, 'exec'), mod.__dict__)
    return mod


C = load_home_recipe()
LAYOUT = json.load(open(C.arg('--layout', os.path.join(C.ROOT, 'apps', 'web', 'src', 'island', 'layout.json')), encoding='utf-8'))
CH = LAYOUT['cloudHill']
MAX_TRIS, MAX_DRAWS = 19_000, 21
CAT = 1.15             # how tall a cat stands at the size the game flies it (apps/web/src/cloud/hill.ts)
G = 'islets'
RIDE = dict(mill='ride_a', west='ride_b', east='ride_b', pebble='ride_b', high='ride_c', far='ride_c', low='ride_c')

# The rock under each island, as (share of the rim's radius, share of the depth) from the top down.
LEDGES = [(0.95, 0.0), (0.97, 0.1), (0.9, 0.19), (0.94, 0.24), (0.76, 0.4), (0.8, 0.45), (0.58, 0.62), (0.6, 0.67), (0.36, 0.83), (0.2, 0.94)]
SPIRE = [(0.93, 0.0), (0.9, 0.06), (0.72, 0.13), (0.75, 0.18), (0.55, 0.3), (0.5, 0.42), (0.4, 0.55), (0.3, 0.7), (0.2, 0.83), (0.1, 0.94)]
BOWL = [(0.9, 0.0), (0.92, 0.1), (0.96, 0.22), (0.95, 0.34), (0.9, 0.48), (0.8, 0.62), (0.66, 0.75), (0.5, 0.86), (0.32, 0.94), (0.16, 0.99)]
PLATE = [(0.9, 0.0), (0.92, 0.12), (0.84, 0.2), (0.88, 0.32), (0.62, 0.42), (0.68, 0.54), (0.44, 0.62), (0.48, 0.74), (0.26, 0.84), (0.14, 0.95)]
# Per island: the rock's profile, how far the rim is drawn out along x and z, its turf and its rock.
SHAPE = dict(
    mill=dict(prof=LEDGES, sx=1.0, sz=1.0, grass=(0.84, 1.0, 0.66), rock=(0.78, 0.79, 0.79)),
    west=dict(prof=BOWL, sx=1.1, sz=0.96, grass=(0.7, 1.0, 0.7), rock=(0.7, 0.76, 0.8)),
    high=dict(prof=SPIRE, sx=1.0, sz=1.0, grass=(0.66, 0.9, 0.62), rock=(0.76, 0.76, 0.82)),
    east=dict(prof=PLATE, sx=1.2, sz=0.92, grass=(0.98, 1.0, 0.6), rock=(0.9, 0.82, 0.72)),
    far=dict(prof=PLATE, sx=1.08, sz=1.0, grass=(0.86, 1.0, 0.56), rock=(0.78, 0.79, 0.79)),
    low=dict(prof=BOWL, sx=1.0, sz=1.0, grass=(0.74, 1.0, 0.66), rock=(0.84, 0.78, 0.78)),
    pebble=dict(prof=LEDGES, sx=1.1, sz=1.0, grass=(0.8, 1.0, 0.7), rock=(0.74, 0.76, 0.84)),
)
POND = dict(x=-0.35, z=0.15, r=1.12, half=0.36, level=0.05)       # on `west`, off its centre; the channel runs south from it


def n3(x, y, z):
    return noise.noise(Vector((x, y, z)))


def tones():
    def paint(key, slot, tint):
        C.tm(key, slot, tint=tint, label='t_' + key)
    paint('i_grass', 'grass', SHAPE['mill']['grass'])                            # the hill's own light green
    paint('i_rock', 'rock', SHAPE['mill']['rock'])                               # the mountains' own grey
    for k, q in SHAPE.items():
        g, r = q['grass'], q['rock']
        paint('g_' + k, 'grass', g)
        paint('l_' + k, 'grass', (0.74 * g[0], 0.84 * g[1], 0.7 * g[2]))         # the turf hanging over the edge
        paint('r_' + k, 'rock', r)
        # faces that look down: the warm light from below turns a bluer stone to the same grey
        paint('u_' + k, 'rock', (0.8 * r[0], 0.98 * r[1], min(1.0, 1.16 * r[2])))
        paint('d_' + k, 'rock', (0.62 * r[0], 0.76 * r[1], 0.91 * r[2]))         # the underside's tip, in shade
    for key, tint in dict(
            i_wall=(1.0, 0.97, 0.9), i_dome=(0.1, 0.5, 0.5), i_gilt=(0.98, 0.68, 0.24), i_orange=(0.95, 0.42, 0.16),
            i_red=(0.86, 0.2, 0.12), i_cream=(1.0, 0.94, 0.8), i_pink=(1.0, 0.56, 0.68), i_pink2=(1.0, 0.74, 0.82),
            i_lav=(0.6, 0.45, 0.95), i_wheat=(1.0, 0.76, 0.28), i_night=(0.16, 0.2, 0.28)).items():
        paint(key, 'plaster', tint)
    C.M['water'] = C.plain('water', (1.0, 1.0, 1.0))
    C.tm('i_leaf2', 'grass', tint=(0.48, 0.74, 0.42), label='t_i_leaf2')
    C.tm('i_gold', 'grass', tint=(1.0, 0.86, 0.36), label='t_i_gold')
    C.tm('i_tower', 'sandstone', tint=(1.0, 0.94, 0.84), label='t_i_tower')
    C.tm('i_slab', 'sandstone', tint=(0.86, 0.8, 0.7), label='t_i_slab')
    C.tm('i_roof', 'slate-roof', tint=(0.86, 0.9, 1.0), label='t_i_roof')
    C.tm('i_sail', 'plaster', tint=(1.0, 0.96, 0.88), label='t_i_sail')


class Islet:
    """One floating island: a soft domed lawn, turf hanging over a broken rim, layered rock narrowing to a tip."""

    def __init__(self, spec, segs):
        self.s, self.segs = spec, segs
        self.seed = 13.0 + 7.7 * sum(map(ord, spec['id']))

    def rim(self, th):
        c, s = math.cos(th), math.sin(th)
        q = SHAPE[self.s['id']]
        drawn = 1.0 / math.hypot(c / q['sx'], s / q['sz'])
        return self.s['r'] * drawn * (1.0 + 0.17 * n3(c * 1.3, s * 1.3, self.seed) + 0.08 * n3(c * 3.1, s * 3.1, self.seed + 5))

    def top(self, dx, dz):
        """The lawn's height over the islet's own y, at an offset from its centre."""
        r = self.s['r']
        f = min(1.0, math.hypot(dx, dz) / self.rim(math.atan2(dz, dx)))
        h = 0.09 * r * (1.0 - f * f) + 0.05 * r * n3(dx * 0.5, dz * 0.5, self.seed + 9) * (1.0 - f ** 4)
        if self.s['id'] != 'west':
            return h
        # the pond's bed and the channel from it to the southern rim
        d = math.hypot(dx - POND['x'], dz - POND['z']) - POND['r']
        if dz > POND['z']:
            d = min(d, abs(dx - POND['x']) - POND['half'])
        bank = POND['level'] + 0.13
        k = C.smoothstep(-0.32, 0.12, d)
        return (POND['level'] - 0.3) * (1.0 - k) + max(h, bank * (1.0 - C.smoothstep(0.1, 1.0, d))) * k

    def at(self, dx, dz, up=0.0):
        return (self.s['x'] + dx, -(self.s['z'] + dz), self.s['y'] + self.top(dx, dz) + up)

    def build(self):
        s, n = self.s, self.segs
        r, depth = s['r'], s['depth']
        P = lambda th, rad, y: (s['x'] + rad * math.cos(th), -(s['z'] + rad * math.sin(th)), s['y'] + y)
        ths = [2 * math.pi * k / n for k in range(n)]
        # the lawn, down over the rim as a hanging edge of turf
        verts, faces = [self.at(0, 0)], []
        rings = []
        for f in (0.2, 0.36, 0.5, 0.64, 0.76, 0.88, 1.0) if s['id'] == 'west' else (0.35, 0.65, 0.86, 1.0):
            rings.append(len(verts))
            for th in ths:
                q = f * self.rim(th)
                verts.append(self.at(q * math.cos(th), q * math.sin(th)))
        for out, y0, jag in ((1.035, -0.07, 0.0), (1.0, -0.17, 1.0)):
            rings.append(len(verts))
            for k, th in enumerate(ths):
                y = y0 * r - jag * r * (0.05 + 0.09 * (k % 2) + 0.07 * abs(n3(math.cos(th) * 4, math.sin(th) * 4, self.seed + 2)))
                verts.append(P(th, out * self.rim(th), y))
        for k in range(n):
            faces.append((0, rings[0] + (k + 1) % n, rings[0] + k))
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                j = (k + 1) % n
                faces.append((a + k, a + j, b + j, b + k))
        o = self.skin('lawn', verts, faces, 'g_' + s['id'])
        o.data.materials.append(C.M['l_' + s['id']][0])
        for p in o.data.polygons[-n:]:
            p.material_index = 1
        # the rock: ledges over steps inward, broken by noise, to a tip that stands off-centre
        lean = (0.16 * r * math.cos(self.seed), 0.16 * r * math.sin(self.seed))
        prof = SHAPE[s['id']]['prof']
        verts, faces = [], []
        for i, (f, d) in enumerate(prof):
            for k, th in enumerate(ths):
                c, sn = math.cos(th), math.sin(th)
                w = 1.0 + (0.1 + 0.22 * d) * n3(c * 2.0, sn * 2.0, self.seed + 20 + 2.2 * d) + 0.07 * n3(c * 6.0, sn * 6.0, self.seed + 30 + 5 * d)
                rad = f * self.rim(th) * w
                y = -0.06 * r - d * depth * (1.0 + 0.12 * n3(c * 2.4, sn * 2.4, self.seed + 40))
                x3, y3, z3 = P(th, rad, y)
                verts.append((x3 + lean[0] * d, y3 - lean[1] * d, z3))
        tip = len(verts)
        verts.append((s['x'] + lean[0], -(s['z'] + lean[1]), s['y'] - 0.06 * r - depth * 1.08))
        for i in range(len(prof) - 1):
            for k in range(n):
                j = (k + 1) % n
                faces.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
        last = (len(prof) - 1) * n
        for k in range(n):
            faces.append((last + k, last + (k + 1) % n, tip))
        o = self.skin('rock', verts, faces, 'r_' + s['id'], smooth=False)
        o.data.materials.append(C.M['u_' + s['id']][0])
        o.data.materials.append(C.M['d_' + s['id']][0])
        for i, p in enumerate(o.data.polygons):
            p.material_index = 2 if i >= len(o.data.polygons) - 4 * n else 1 if p.normal.z < 0.05 else 0

    def skin(self, name, verts, faces, mkey, smooth=True):
        o = C.mesh('%s_%s' % (self.s['id'], name), verts, faces, mkey, G, smooth=smooth)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        up = sum(f.normal.z * f.calc_area() for f in bm.faces)
        if (name == 'lawn') != (up > 0):                 # open shells: the lawn looks up, the rock down and out
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        return o


def broadleaf(at, mkey, size, seed):
    """The island's broadleaf tree (terrain.py), placed."""
    x, y, z = at
    rr = random.Random(seed)
    R, ch, th = 1.15 * size, 2.1 * size, 1.15 * size
    C.cyl((x, y, z + (th + 0.4) / 2 - 0.1), 0.15 * size, th + 0.6, 'trunk', G, verts=7, r_top=0.1 * size)
    zc = z + th + ch * 0.5
    o = C.sphere((x, y, zc), R, mkey, G, segs=9, rings=6, scale=(1.0, 1.0, ch / (2 * R)))
    C.lumpy(o, 0.12 * R, 2.2 / R, seed)
    for k in range(3):
        a = 2 * math.pi * k / 3 + rr.uniform(-0.3, 0.3)
        d, s = R * rr.uniform(0.5, 0.7), R * rr.uniform(0.5, 0.65)
        o = C.sphere((x + d * math.cos(a), y + d * math.sin(a), zc + rr.uniform(-0.3, 0.2) * ch * 0.5), s, mkey, G, segs=7, rings=5)
        C.lumpy(o, 0.14 * s, 2.4 / s, seed * 7 + k)


def pine(at, size, seed):
    x, y, z = at
    C.cyl((x, y, z + 0.2 * size), 0.1 * size, 0.6 * size, 'trunk', G, verts=6, r_top=0.08 * size)
    for k in range(4):
        r = size * (0.62 - 0.13 * k)
        C.cyl((x, y, z + size * (0.55 + 0.42 * k)), r, 0.75 * size, 'pine', G, verts=8, r_top=0.02, rot=(0, 0, seed + k), smooth=False)


def bush(at, r, seed):
    o = C.sphere((at[0], at[1], at[2] + 0.35 * r), r, 'bush', G, segs=8, rings=5, scale=(1, 1, 0.75))
    C.lumpy(o, 0.14 * r, 2.2 / r, seed)


def boulder(at, r, seed, mkey='i_rock'):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(at[0], at[1], at[2] + 0.2 * r))
    o = C.reg(C._active(), mkey, G, smooth=False)
    o.scale = (1.2, 1.0, 0.75)
    C.lumpy(o, 0.2 * r, 1.4 / r, seed)


def stripes(o, n, keys):
    """Paints a round body in n upright stripes, the keys in turn."""
    for k in keys[1:]:
        o.data.materials.append(C.M[k][0])
    for p in o.data.polygons:
        a = math.atan2(p.center.y, p.center.x) / (2 * math.pi) * n
        p.material_index = int(math.floor(a + 1e-6)) % len(keys)
    return o


def vine(at, length, seed):
    """A strand of green hanging from the rim."""
    rr = random.Random(seed)
    x, y, z = at
    for k in range(3):
        l = length * rr.uniform(0.6, 1.0)
        px, py = x + rr.uniform(-0.16, 0.16), y + rr.uniform(-0.1, 0.1)
        C.cyl((px, py, z - l / 2), 0.03, l, 'bush', G, verts=5, r_top=0.11, smooth=False)


def lantern(at, h=0.95):
    x, y, z = at
    C.cyl((x, y, z + h / 2), 0.05, h, 'timber_dark', G, verts=6, smooth=False)
    C.box((x, y, z + h + 0.1), (0.2, 0.2, 0.24), 'i_wheat', G)
    C.cyl((x, y, z + h + 0.29), 0.2, 0.16, 'timber_dark', G, verts=4, r_top=0.02, rot=(0, 0, math.pi / 4), smooth=False)


def wheat(isl):
    """A small field by the mill, in rows, behind a low fence."""
    rr = random.Random(5)
    for i in range(4):
        for k in range(7):
            dx, dz = -3.05 + 0.3 * k + rr.uniform(-0.05, 0.05), 0.75 + 0.42 * i + rr.uniform(-0.05, 0.05)
            x, y, z = isl.at(dx, dz)
            h = rr.uniform(0.42, 0.56)
            C.cyl((x, y, z + h / 2 - 0.04), 0.06, h, 'i_wheat', G, verts=5, r_top=0.15, rot=(rr.uniform(-0.12, 0.12), rr.uniform(-0.12, 0.12), k), smooth=False)
    for a, b in (((-3.3, 2.45), (-2.2, 2.5)), ((-2.2, 2.5), (-1.05, 2.45)), ((-1.05, 2.45), (-0.98, 1.5))):
        p, q = Vector(isl.at(*a)), Vector(isl.at(*b))
        for e in (p, q):
            C.cyl((e.x, e.y, e.z + 0.2), 0.05, 0.56, 'timber', G, verts=5, smooth=False)
        d = q - p
        for up in (0.2, 0.38):
            m = (p + q) / 2
            C.box((m.x, m.y, m.z + up), (d.length, 0.045, 0.06), 'timber', G, rot=(0, -math.asin(d.z / d.length), math.atan2(d.y, d.x)))


def pond(isl):
    """The water on the western island: the pond, its channel south and the fall over the rim, down into the clouds."""
    s = isl.s
    px, pz, r, half, lv = (POND[k] for k in ('x', 'z', 'r', 'half', 'level'))
    verts, cols, uvs, faces = [], [], [], []

    def add(dx, dz, y, col, uv):
        verts.append((s['x'] + dx, -(s['z'] + dz), s['y'] + y))
        cols.append(col)
        uvs.append(uv)
        return len(verts) - 1
    deep, pale, white, fall = (0.1, 0.36, 0.48), (0.26, 0.56, 0.66), (0.95, 0.97, 0.97), (0.16, 0.46, 0.62)
    ACROSS = (-1.0, -0.66, -0.33, 0.0, 0.33, 0.66, 1.0)
    n = 24
    c0 = add(px, pz, lv, deep, (2.0, 0.0))
    for k in range(n):
        a = 2 * math.pi * k / n
        add(px + (r + 0.06) * math.cos(a), pz + (r + 0.06) * math.sin(a), lv, pale, (2.0, 0.0))
    for k in range(n):
        faces.append((c0, c0 + 1 + (k + 1) % n, c0 + 1 + k))
    rim = isl.rim(math.atan2(isl.rim(math.pi / 2), px))
    rows = [(pz + 0.8 * r, lv + 0.004, half, 0.0), (rim * 0.8, lv + 0.004, half, 0.1), (rim * 1.0, lv - 0.01, half, 0.35),
            (rim * 1.06, lv - 0.1, half, 0.8), (rim * 1.1, lv - 0.34, half, 0.9)]
    rows += [(rim * 1.1 + 0.05 * k, lv - 0.34 - 0.62 * k, half + 0.035 * k, 0.8 + 0.1 * math.sin(2.1 * k)) for k in range(1, 9)]
    v, base = 0.0, len(verts)
    for j, (dz, y, w, wh) in enumerate(rows):
        if j:
            step = math.hypot(dz - rows[j - 1][0], y - rows[j - 1][1])
            v += step * (5.0 if rows[j - 1][3] >= 0.35 else 1.0)             # five times as fast down the face, as terrain.py's falls
        for i, u in enumerate(ACROSS):
            # on the face: blue strands between white ones, which wander a little on the way down
            strand = 0.5 + 0.5 * math.sin(2.6 * i + 0.5 * math.sin(0.9 * j) + 0.6)
            k = wh if wh < 0.5 else min(1.0, 0.12 + 0.8 * strand * strand)
            side = 1.0 + (0.1 * math.sin(1.7 * j + 2.0 * u) if wh > 0.5 and abs(u) > 0.9 else 0.0)
            add(px + u * w * side, dz + (0.16 * (1 - u * u) + 0.05 * strand) * (wh > 0.5), y, tuple(a + (b - a) * k for a, b in zip(fall, white)) if wh > 0.5 else tuple(a + (b - a) * k for a, b in zip(pale, white)), ((u + 1) / 2, v))
        if j:
            m = len(ACROSS)
            a = base + m * (j - 1)
            faces += [(a + k, a + k + m, a + k + m + 1, a + k + 1) for k in range(m - 1)]
    o = C.mesh('west_water', verts, faces, 'water', G)
    if o.data.polygons[0].normal.z < 0:
        raise RuntimeError('the pond looks down')
    if o.data.polygons[-1].normal.y > 0:
        raise RuntimeError('the fall looks north')
    col = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for d, q in zip(col.data, cols):
        d.color = (*q, 1.0)
    uv = o.data.uv_layers.new(name='UVMap')
    for lp in o.data.loops:
        uv.data[lp.index].uv = (uvs[lp.vertex_index][0], 1.0 - uvs[lp.vertex_index][1])
    # dressed stones round the pond, and the two that hold the lip
    rr = random.Random(3)
    for k in range(17):
        a = 2 * math.pi * (k + 0.5) / 17
        if math.sin(a) > 0.86:
            continue
        x, y, z = isl.at(px + (r + 0.1) * math.cos(a), pz + (r + 0.1) * math.sin(a))
        C.box((x, y, s['y'] + lv + 0.04), (0.2, 0.4, 0.2), 'r_west', G, rot=(rr.uniform(-0.08, 0.08), rr.uniform(-0.1, 0.1), -a + rr.uniform(-0.1, 0.1)), bevel=0.05)
    for sg in (-1, 1):
        boulder((s['x'] + px + sg * (half + 0.2), -(s['z'] + rim * 0.97), s['y'] + lv - 0.06), 0.27, 40 + sg, 'r_west')
    # a plank bridge over the channel, a cat's width
    bz = pz + r + 0.42
    for k in range(6):
        C.box((s['x'] + px - 0.6 + 0.24 * k, -(s['z'] + bz), s['y'] + lv + 0.2 + 0.07 * math.sin(math.pi * (k + 0.5) / 6)), (0.21, 0.6, 0.06), 'timber', G)
    for sg in (-1, 1):
        for e in (-0.64, 0.64):
            C.cyl((s['x'] + px + e, -(s['z'] + bz + sg * 0.28), s['y'] + lv + 0.36), 0.04, 0.56, 'timber_dark', G, verts=5, smooth=False)
        C.box((s['x'] + px, -(s['z'] + bz + sg * 0.28), s['y'] + lv + 0.58), (1.36, 0.05, 0.05), 'timber_dark', G)
    for k in range(9):                                                              # reeds at the back
        a = math.pi * (1.12 + 0.09 * k)
        x, y, z = isl.at(px + (r - 0.12) * math.cos(a), pz + (r - 0.12) * math.sin(a))
        h = rr.uniform(0.5, 0.85)
        C.cyl((x, y, s['y'] + lv + h / 2 - 0.06), 0.045, h, 'i_leaf2', G, verts=4, r_top=0.01, rot=(rr.uniform(-0.15, 0.15), rr.uniform(-0.15, 0.15), 0), smooth=False)


def observatory(isl):
    """The cloud map's observatory: a round cream hall with a teal dome, gilt ribs and a spyglass that looks out."""
    x, y, z = isl.at(0.0, -0.1, -0.12)
    C.cyl((x, y, z + 0.16), 1.34, 0.36, 'r_high', G, verts=18, r_top=1.28, smooth=False)
    C.cyl((x, y, z + 1.1), 1.06, 1.6, 'i_wall', G, verts=18, r_top=1.02, smooth=True)
    C.cyl((x, y, z + 1.94), 1.14, 0.14, 'timber_dark', G, verts=18, smooth=False)
    dome = C.sphere((x, y, z + 2.0), 1.06, 'i_dome', G, segs=18, rings=10, scale=(1, 1, 0.98))
    C.cut_below(dome, 0.0)
    for k in range(6):
        a = math.pi * (k + 0.5) / 6
        for sg in (0, math.pi):
            b = a + sg
            for j in range(4):                                                      # a rib is four short bars over the dome
                t0, t1 = j * math.pi / 8, (j + 1) * math.pi / 8
                p = [Vector((x + 1.08 * math.cos(t) * math.cos(b), y + 1.08 * math.cos(t) * math.sin(b), z + 2.0 + 1.06 * math.sin(t))) for t in (t0, t1)]
                d = p[1] - p[0]
                m = (p[0] + p[1]) / 2
                C.box(m, (d.length * 1.04, 0.07, 0.05), 'i_gilt', G, rot=(0, -math.asin(d.z / d.length), math.atan2(d.y, d.x)))
    C.sphere((x, y, z + 3.12), 0.13, 'i_gilt', G, segs=8, rings=6)
    tilt = math.radians(38)                                                          # the spyglass, to the south-west
    d = Vector((-0.5, -0.86, 0)).normalized() * math.cos(tilt) + Vector((0, 0, math.sin(tilt)))
    at = Vector((x, y, z + 2.1))
    rot = d.to_track_quat('Z', 'Y').to_euler()
    C.cyl(at + d * 1.15, 0.2, 0.9, 'i_gilt', G, verts=10, rot=rot, smooth=False)
    C.cyl(at + d * 1.68, 0.26, 0.24, 'i_night', G, verts=10, rot=rot, smooth=False)
    C.box((x, y - 1.0, z + 0.34 + 0.65), (0.66, 0.2, 1.3), 'i_dome', G)
    for sg in (-1, 1):
        for a in (0.72, 1.3):
            C.box((x + sg * 1.03 * math.sin(a), y - 1.03 * math.cos(a), z + 1.3), (0.3, 0.1, 0.62), 'i_night', G, rot=(0, 0, sg * a))
    C.cyl((x, y - 1.42, z + 0.1), 0.5, 0.22, 'r_high', G, verts=10, smooth=False)


def cat_house(isl):
    """Where the flying cat lives: a small house whose gable has two ears, a landing deck over the rim, a windsock."""
    x, y, z = isl.at(0.75, -0.25, -0.1)
    w, d, h = 1.7, 1.5, 1.5
    C.box((x, y, z + 0.08), (w + 0.24, d + 0.24, 0.26), 'r_east', G)
    C.box((x, y, z + 0.2 + h / 2), (w, d, h), 'i_wall', G)
    for sx in (-1, 1):
        for sy in (-1, 1):
            C.box((x + sx * w / 2, y + sy * d / 2, z + 0.2 + h / 2), (0.14, 0.14, h), 'timber_dark', G)
    top, rise, ov = z + 0.2 + h, 0.85, 0.2
    gable = C.mesh('east_gable', [(x - w / 2, y - d / 2, top), (x + w / 2, y - d / 2, top), (x, y - d / 2, top + rise),
                          (x - w / 2, y + d / 2, top), (x + w / 2, y + d / 2, top), (x, y + d / 2, top + rise)],
           [(0, 1, 2), (4, 3, 5), (0, 3, 4, 1), (1, 4, 5, 2), (3, 0, 2, 5)], 'i_wall', G, smooth=False)
    bm = bmesh.new()
    bm.from_mesh(gable.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(gable.data)
    bm.free()
    run = w / 2 + ov
    sl = math.hypot(run, rise * run / (w / 2))
    ang = math.atan2(rise, w / 2)
    for sg in (-1, 1):                                                              # the roof's two sides
        C.box((x + sg * run / 2, y, top + rise - (rise * run / (w / 2)) / 2 + 0.05), (sl, d + 2 * ov, 0.12), 'i_orange', G, rot=(0, sg * ang, 0))
        # an ear: a three-sided cone on the front of the roof
        C.cyl((x + sg * 0.48, y - d / 2 - 0.02, top + rise - 0.02), 0.27, 0.62, 'i_orange', G, verts=4, r_top=0.01, rot=(0, sg * 0.28, math.pi / 4), smooth=False)
        C.cyl((x + sg * 0.47, y - d / 2 - 0.13, top + rise - 0.07), 0.16, 0.42, 'i_pink2', G, verts=4, r_top=0.01, rot=(0, sg * 0.28, math.pi / 4), smooth=False)
    C.box((x, y, top + rise + 0.07), (0.16, d + 2 * ov + 0.04, 0.12), 'timber_dark', G)
    C.box((x, y - d / 2 - 0.02, z + 0.2 + 0.65), (0.64, 0.12, 1.3), 'i_dome', G)      # the door
    C.cyl((x, y - d / 2 - 0.03, top + 0.3), 0.17, 0.1, 'i_night', G, verts=12, rot=(math.pi / 2, 0, 0), smooth=False)
    for sg in (-1, 1):
        C.box((x + sg * 0.58, y - d / 2 - 0.02, z + 1.15), (0.3, 0.1, 0.4), 'i_night', G)
    C.box((x + 0.5, y + 0.35, top + rise - 0.05), (0.28, 0.28, 0.9), 'r_east', G)
    # the deck, out over the western rim
    dx, dz = -2.35, 0.35
    px, py, pz = isl.at(-1.6, dz)
    cx, cy = isl.s['x'] + dx, -(isl.s['z'] + dz)
    for k in range(7):
        C.box((cx - 0.84 + 0.28 * k, cy, pz + 0.1), (0.25, 1.5, 0.09), 'timber', G)
    for sg in (-1, 1):
        C.box((cx, cy + sg * 0.6, pz + 0.01), (1.96, 0.12, 0.12), 'timber_dark', G)
        C.box((cx + 0.1, cy + sg * 0.6, pz - 0.5), (1.5, 0.1, 0.1), 'timber_dark', G, rot=(0, 0.75, 0))
        C.cyl((cx - 0.86, cy + sg * 0.68, pz + 0.36), 0.055, 0.6, 'timber_dark', G, verts=6, smooth=False)
    # the windsock on its mast
    mx, my = cx + 0.8, cy + 0.68
    C.cyl((mx, my, pz + 1.15), 0.045, 2.2, 'timber_dark', G, verts=6, smooth=False)
    for k in range(4):
        C.cyl((mx + 0.16 + 0.24 * k, my, pz + 2.14 - 0.035 * k), 0.17 - 0.025 * k, 0.25, 'i_cream' if k % 2 else 'i_orange', G, verts=8,
              r_top=0.145 - 0.025 * k, rot=(0, math.pi / 2 + 0.14, 0), smooth=False)


def balloon(isl):
    """A striped balloon at its mooring: the one that flies over the cloud map. Its basket holds one cat."""
    x, y, z = isl.at(0.1, 0.0)
    C.cyl((x, y, z + 0.02), 0.95, 0.16, 'timber', G, verts=12, smooth=False)
    b = z + 0.36
    C.cyl((x, y, b + 0.29), 0.33, 0.58, 'timber', G, verts=10, r_top=0.42, smooth=False)
    C.torus((x, y, b + 0.58), 0.42, 0.05, 'i_gilt', G, maj=12, mn=5)
    R, cz = 1.32, b + 3.0
    o = C.sphere((x, y, cz), R, 'i_red', G, segs=20, rings=12, scale=(1, 1, 1.06))
    for v in o.data.vertices:                                                       # drawn in to its mouth
        t = max(0.0, -v.co.z / R)
        k = 1.0 - 0.32 * t ** 2.2
        v.co.x, v.co.y, v.co.z = v.co.x * k, v.co.y * k, v.co.z * (1.0 + 0.2 * t)
    stripes(o, 10, ['i_red', 'i_cream'])
    C.cyl((x, y, cz - 1.27 * R), 0.3, 0.24, 'i_gilt', G, verts=10, r_top=0.4, smooth=False)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        p = Vector((x + 0.4 * math.cos(a), y + 0.4 * math.sin(a), b + 0.56))
        q = Vector((x + 0.62 * math.cos(a), y + 0.62 * math.sin(a), cz - 1.06 * R))
        d = q - p
        C.cyl((p + q) / 2, 0.022, d.length, 'timber_dark', G, verts=4, rot=d.to_track_quat('Z', 'Y').to_euler(), smooth=False)
        m = Vector(isl.at(0.1 + 1.25 * math.cos(a + 0.4), 1.25 * math.sin(a + 0.4)))  # the mooring lines and their pegs
        d = m - p
        C.cyl((p + m) / 2, 0.018, d.length, 'i_cream', G, verts=4, rot=d.to_track_quat('Z', 'Y').to_euler(), smooth=False)
        C.cyl((m.x, m.y, m.z + 0.06), 0.06, 0.26, 'timber_dark', G, verts=5, smooth=False)


def blossom(isl):
    """One old tree in bloom, its petals on the grass, a bench under it."""
    x, y, z = isl.at(0.1, -0.15)
    C.cyl((x, y, z + 0.55), 0.22, 1.4, 'trunk', G, verts=8, r_top=0.13, rot=(0.1, 0.12, 0))
    for k, (dx, dy, dz, r) in enumerate(((0.1, 0, 2.15, 0.88), (-0.82, -0.2, 1.75, 0.62), (0.9, 0.12, 1.75, 0.66), (0.1, -0.7, 1.65, 0.6), (-0.25, 0.65, 1.85, 0.62), (0.45, -0.3, 2.75, 0.5))):
        o = C.sphere((x + dx, y + dy, z + dz), r, 'i_pink' if k % 2 else 'i_pink2', G, segs=10, rings=7, scale=(1.08, 1.0, 0.78))
        C.lumpy(o, 0.15 * r, 2.4 / r, 60 + k)
    for a in (-0.6, 0.7):
        C.cyl((x + 0.3 * math.copysign(1, a), y - 0.05, z + 1.2), 0.1, 1.0, 'trunk', G, verts=6, r_top=0.05, rot=(0, a, 0))
    rr = random.Random(9)
    for k in range(26):
        a, f = rr.uniform(0, 2 * math.pi), math.sqrt(rr.uniform(0.02, 0.8))
        q = f * isl.rim(a)
        px, py, pz = isl.at(q * math.cos(a), q * math.sin(a))
        C.cyl((px, py, pz + 0.015), rr.uniform(0.06, 0.12), 0.03, 'i_pink', G, verts=5, rot=(0, 0, k), smooth=False)
    bx, by, bz = isl.at(-0.75, 0.75)
    C.box((bx, by, bz + 0.3), (0.8, 0.3, 0.07), 'timber', G)
    for sg in (-1, 1):
        C.box((bx + sg * 0.3, by, bz + 0.12), (0.08, 0.26, 0.34), 'timber_dark', G)


def lavender(isl):
    rr = random.Random(4)
    for i in range(3):
        for k in range(5):
            x, y, z = isl.at(-0.72 + 0.34 * k + rr.uniform(-0.04, 0.04), -0.5 + 0.42 * i)
            C.sphere((x, y, z + 0.08), 0.2, 'bush', G, segs=6, rings=4, scale=(1, 1, 0.8))
            for j in range(4):
                a = j * math.pi / 2 + k
                C.cyl((x + 0.1 * math.cos(a), y + 0.1 * math.sin(a), z + 0.34), 0.055, 0.34, 'i_lav', G, verts=5, r_top=0.02, rot=(0.2 * math.sin(-a), 0.2 * math.cos(a), 0), smooth=False)
    lantern(isl.at(0.95, 0.55), 0.8)


SAILS = {}


def windmill(isl):
    """A round stone mill with a slate cap; its four cloth sails are a node of their own (they turn)."""
    dx, dz = -0.2, -0.6
    x, y, z = isl.at(dx, dz, -0.15)
    C.cyl((x, y, z + 0.22), 1.24, 0.5, 'i_slab', G, verts=16, r_top=1.18, smooth=False)
    C.cyl((x, y, z + 1.75), 1.0, 3.0, 'i_tower', G, verts=16, r_top=0.7, smooth=True)
    C.cyl((x, y, z + 3.28), 0.86, 0.16, 'timber_dark', G, verts=16, smooth=False)
    C.cyl((x, y, z + 3.98), 0.95, 1.3, 'i_roof', G, verts=16, r_top=0.05, smooth=True)
    C.sphere((x, y, z + 4.68), 0.12, 'brass', G, segs=8, rings=6)
    C.box((x, y - 0.96, z + 0.47 + 0.65), (0.72, 0.2, 1.3), 'timber_dark', G)     # the door, to the player's side: a cat's height and a hand
    C.box((x, y - 0.98, z + 0.47 + 1.37), (0.92, 0.26, 0.14), 'i_slab', G)
    for sg in (-1, 1):
        C.box((x + sg * 0.62, y - 0.6, z + 2.2), (0.3, 0.16, 0.42), 'timber_dark', G, rot=(0, 0, sg * 0.75))
    C.cyl((x, y - 0.95, z + 3.0), 0.09, 0.7, 'timber_dark', G, verts=8, rot=(math.pi / 2, 0, 0), smooth=False)
    for k in range(4):                                                              # slabs from the door to the rim
        px, py, pz = isl.at(dx + 0.12 * math.sin(k * 2.0), dz + 1.55 + 0.72 * k, 0.02)
        C.cyl((px, py, pz), 0.3, 0.08, 'i_slab', G, verts=7, rot=(0, 0, k), smooth=False)
    SAILS.update(x=x, y=y - 1.34, z=z + 3.0)


def sails():
    cx, cy, cz = SAILS['x'], SAILS['y'], SAILS['z']
    C.cyl((cx, cy, cz), 0.16, 0.22, 'timber_dark', G, verts=8, rot=(math.pi / 2, 0, 0), smooth=False)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        P = lambda u, v: (cx + c * u - s * v, cy, cz + s * u + c * v)
        C.box(P(1.2, 0.0), (2.3, 0.09, 0.09), 'timber_dark', G, rot=(0, -a, 0))
        C.box(P(1.42, 0.3), (1.65, 0.035, 0.52), 'i_sail', G, rot=(0.12, -a, 0))
        for u in (0.62, 1.42, 2.22):
            C.box(P(u, 0.28), (0.05, 0.06, 0.6), 'timber_dark', G, rot=(0, -a, 0))


def steps():
    for i, (x, y, z, r) in enumerate(CH['steps']):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=(x, -z, y - 0.42 * r))
        o = C.reg(C._active(), 'i_rock', G, smooth=False)
        for v in o.data.vertices:                       # a flat top, a rough tapering underside
            h = v.co.z
            if h > 0.42:
                v.co.z = 0.42
            else:
                k = 1.0 + 0.25 * min(h, 0.0)
                w = 1.0 + 0.18 * n3(v.co.x * 2 + i, v.co.y * 2, h * 2)
                v.co.x, v.co.y, v.co.z = v.co.x * k * w, v.co.y * k * w, h * 0.95
        o.scale = (r * 1.12, r, r)
        o.rotation_euler = (0, 0, i * 1.3)
        o = C.sphere((x, -z, y - 0.03), r * 1.1, 'i_grass', G, segs=14, rings=6, scale=(1.06, 1.0, 0.2))
        for k, v in enumerate(o.data.vertices):         # a cushion of turf that laps over the stone's edge
            if v.co.z < -0.01:
                v.co.z *= 1.0 + 2.2 * abs(n3(v.co.x * 3 + i, v.co.y * 3, 4.0))


def build():
    nodes = {}

    def part(name, fn):
        start = len(C.PARTS)
        fn()
        nodes.setdefault(name, []).extend(C.PARTS[start:])

    isl = {q['id']: Islet(q, 34 if q['r'] > 2.8 else 26 if q['r'] > 2 else 18) for q in CH['islets']}
    for key, i in isl.items():
        part(RIDE[key], i.build)

    def mill():
        i = isl['mill']
        windmill(i)
        broadleaf(i.at(2.3, 0.5), 'leaf', 0.85, 811)
        broadleaf(i.at(-2.5, -0.3), 'i_leaf2', 0.8, 823)
        pine(i.at(1.8, -2.0), 1.15, 1)
        pine(i.at(-1.7, -2.3), 1.0, 2)
        for dx, dz, r, sd in ((1.6, 1.9, 0.42, 5), (3.0, -0.9, 0.36, 7)):
            bush(i.at(dx, dz), r, sd)
        boulder(i.at(2.9, 1.5), 0.36, 4)
        wheat(i)
        lantern(i.at(0.75, 2.7))
    part('ride_a', mill)

    def west():
        i = isl['west']
        pond(i)
        broadleaf(i.at(1.75, -0.75), 'i_leaf2', 0.95, 837)
        broadleaf(i.at(-2.2, -0.9), 'leaf', 0.7, 839)
        bush(i.at(1.9, 0.9), 0.36, 12)
        boulder(i.at(-2.3, 0.75), 0.34, 13, 'r_west')
        for a, l in ((0.75, 0.9), (2.3, 1.1), (2.75, 0.7)):
            q = 0.99 * i.rim(a)
            vine(i.at(q * math.cos(a), q * math.sin(a), -0.15), l, int(a * 100))
    part('ride_b', west)

    def east():
        i = isl['east']
        cat_house(i)
        bush(i.at(2.15, 0.65), 0.3, 21)
        bush(i.at(-0.55, -1.15), 0.34, 23)
        lantern(i.at(-0.55, 1.2), 0.9)
        lavender(isl['pebble'])
    part('ride_b', east)

    def high():
        i = isl['high']
        observatory(i)
        pine(i.at(-1.75, -0.45), 0.85, 4)
        pine(i.at(1.75, -0.7), 1.0, 5)
        balloon(isl['far'])
        w = isl['low']
        blossom(w)
        for a, l in ((0.5, 0.8), (1.9, 1.0), (2.6, 0.7)):
            q = 0.99 * w.rim(a)
            vine(w.at(q * math.cos(a), q * math.sin(a), -0.1), l, int(a * 100))
    part('ride_c', high)
    part('steps', steps)
    part('sails', sails)
    return nodes


def main():
    out_dir = C.arg('--out', None)
    if not out_dir:
        raise SystemExit('usage: blender -b --python islets.py -- --out DIR')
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
    nodes = build()
    C.bake([o for parts in nodes.values() for o in parts])
    out = []
    table = {'trunk': ('slot:grass', (0.55, 0.3, 0.22))}
    for name, parts in nodes.items():
        for o in parts:
            if o['mkey'] != 'water':                # the water has its own: across and along the flow
                C.box_uv(o)
            C.outward_check(o.name, o.data)
            if not C.remap_mesh(o.data, table, None):
                raise RuntimeError('%s lost all its faces in the remap' % o.name)
        o = C.join(parts, name)
        if name == 'sails':                         # the node's origin is the axle: the game turns it in place
            c = Vector((SAILS['x'], SAILS['y'], SAILS['z']))
            o.data.transform(__import__('mathutils').Matrix.Translation(-c))
            o.location = c
        out.append(o)
    path = os.path.join(out_dir, 'islets.glb')
    C.set_sides(set())
    C.export_selected(path, out)
    stats = C.check_file(path, set())
    print('ISLETS', json.dumps(stats))
    if stats['tris'] > MAX_TRIS or stats['drawCalls'] > MAX_DRAWS:
        raise RuntimeError('islets.glb has %d triangles and %d draw calls, budget %d and %d' % (stats['tris'], stats['drawCalls'], MAX_TRIS, MAX_DRAWS))


main()
