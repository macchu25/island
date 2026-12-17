"""The floating islands over Cloud Hill (home island), from the layout's `cloudHill`.

    blender -b --factory-startup --python art/blender/home/islets.py -- --out apps/web/public/assets/island-c
    node art/blender/home/islets_pack.mjs apps/web/public/assets/island-c/islets.glb

Writes OUT/islets.glb in island space, uncompressed. One node per moving part, so the game can let them ride up and
down on their own (apps/web/src/cloud/HillScenery.tsx): `ride_a` (the mill's island), `ride_b`, `ride_c` (the small
ones), `steps` (the floating stones that lead up from the hill) and `sails` (origin at the mill's axle, turning about
its own z axis). Only the island's shared slot materials: the same grass and rock as the land below.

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
LAYOUT = json.load(open(os.path.join(C.ROOT, 'apps', 'web', 'src', 'island', 'layout.json'), encoding='utf-8'))
CH = LAYOUT['cloudHill']
MAX_TRIS, MAX_DRAWS = 11_000, 16
G = 'islets'
RIDE = dict(mill='ride_a', west='ride_b', east='ride_b', pebble='ride_b', high='ride_c', far='ride_c', low='ride_c')


def n3(x, y, z):
    return noise.noise(Vector((x, y, z)))


def tones():
    C.tm('i_grass', 'grass', tint=(0.84, 1.0, 0.66), label='t_i_grass')          # the hill's own light green
    C.tm('i_lip', 'grass', tint=(0.62, 0.84, 0.46), label='t_i_lip')             # the turf hanging over the edge
    C.tm('i_rock', 'rock', tint=(0.78, 0.79, 0.79), label='t_i_rock')             # the mountains' own grey
    C.tm('i_under', 'rock', tint=(0.62, 0.78, 0.92), label='t_i_under')          # faces that look down: the warm light from below turns it to the same grey
    C.tm('i_deep', 'rock', tint=(0.48, 0.6, 0.72), label='t_i_deep')             # the underside's tip, in shade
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
        return self.s['r'] * (1.0 + 0.17 * n3(c * 1.3, s * 1.3, self.seed) + 0.08 * n3(c * 3.1, s * 3.1, self.seed + 5))

    def top(self, dx, dz):
        """The lawn's height over the islet's own y, at an offset from its centre."""
        r = self.s['r']
        f = min(1.0, math.hypot(dx, dz) / self.rim(math.atan2(dz, dx)))
        return 0.09 * r * (1.0 - f * f) + 0.05 * r * n3(dx * 0.5, dz * 0.5, self.seed + 9) * (1.0 - f ** 4)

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
        for f in (0.35, 0.65, 0.86, 1.0):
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
        o = self.skin('lawn', verts, faces, 'i_grass')
        o.data.materials.append(C.M['i_lip'][0])
        for p in o.data.polygons[-n:]:
            p.material_index = 1
        # the rock: ledges over steps inward, broken by noise, to a tip that stands off-centre
        lean = (0.16 * r * math.cos(self.seed), 0.16 * r * math.sin(self.seed))
        prof = [(0.95, 0.0), (0.97, 0.1), (0.9, 0.19), (0.94, 0.24), (0.76, 0.4), (0.8, 0.45), (0.58, 0.62), (0.6, 0.67), (0.36, 0.83), (0.2, 0.94)]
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
        o = self.skin('rock', verts, faces, 'i_rock', smooth=False)
        o.data.materials.append(C.M['i_under'][0])
        o.data.materials.append(C.M['i_deep'][0])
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


def boulder(at, r, seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(at[0], at[1], at[2] + 0.2 * r))
    o = C.reg(C._active(), 'i_rock', G, smooth=False)
    o.scale = (1.2, 1.0, 0.75)
    C.lumpy(o, 0.2 * r, 1.4 / r, seed)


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
    C.box((x, y - 0.98, z + 1.0), (0.62, 0.16, 1.15), 'timber_dark', G)           # the door, to the player's side
    C.box((x, y - 1.02, z + 1.64), (0.8, 0.2, 0.14), 'i_slab', G)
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

    isl = {q['id']: Islet(q, 34 if q['r'] > 3.5 else 26 if q['r'] > 2 else 18) for q in CH['islets']}
    for key, i in isl.items():
        part(RIDE[key], i.build)

    def mill():
        i = isl['mill']
        windmill(i)
        broadleaf(i.at(2.3, 0.5), 'leaf', 0.85, 811)
        broadleaf(i.at(-2.5, -0.3), 'i_leaf2', 0.8, 823)
        pine(i.at(1.8, -2.0), 1.15, 1)
        pine(i.at(-1.7, -2.3), 1.0, 2)
        for dx, dz, r, sd in ((1.6, 1.9, 0.42, 5), (-2.1, 1.6, 0.5, 6), (3.0, -0.9, 0.36, 7), (-1.2, 2.5, 0.3, 8)):
            bush(i.at(dx, dz), r, sd)
        boulder(i.at(2.9, 1.5), 0.36, 4)
    part('ride_a', mill)

    def west():
        i = isl['west']
        broadleaf(i.at(0.35, -0.55), 'i_gold', 1.1, 837)
        bush(i.at(-1.5, 0.5), 0.45, 11)
        bush(i.at(1.5, 1.0), 0.34, 12)
        boulder(i.at(-0.9, 1.4), 0.4, 13)
        boulder(i.at(-1.7, -0.9), 0.28, 14)
    part('ride_b', west)

    def east():
        i = isl['east']
        broadleaf(i.at(-0.2, -0.3), 'leaf', 0.85, 851)
        boulder(i.at(1.0, 0.7), 0.32, 21)
        p = isl['pebble']
        bush(p.at(0.1, -0.1), 0.45, 22)
    part('ride_b', east)

    def high():
        i = isl['high']
        pine(i.at(0.1, -0.5), 1.25, 3)
        pine(i.at(-1.0, 0.2), 0.9, 4)
        pine(i.at(1.1, 0.3), 0.8, 5)
        f, w = isl['far'], isl['low']
        pine(f.at(0.1, 0.0), 0.95, 6)
        bush(w.at(-0.5, -0.4), 0.46, 31)
        boulder(w.at(0.6, 0.2), 0.34, 32)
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
