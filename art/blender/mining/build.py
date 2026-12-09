"""Mining island: one mine module per run, in site space (site centre at the origin, ground at z 0).

  blender -b --python art/blender/mining/build.py -- --mine iron --out apps/web/public/assets/mining
  then: pnpm mining:pack

Writes OUT/<mine>.glb (uncompressed) and OUT/sidecar.json (glow points, the measured yard height, the crate point); pack.mjs
compresses the file and writes manifest.json.

The helper functions (materials on the 10 texture slots, primitive builders, UVs, tint remap, export, read-back)
are the home island's: art/blender/island_c/build.py is executed here without its last line, the call of
main(), so nothing of the home island is built and that file is not edited. Only its primitive builders are used:
its composite builders (lantern, boulder, crate, barrel) read the home ground, paths and plots.

Axes: Blender x = three.js x, Blender z = up, Blender y = -three.js z. The camera looks from three.js +z, so the
open side of a mine faces Blender -y.
"""
import json
import math
import random
import os
import sys
import types

import bpy
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_RECIPE = os.path.join(HERE, '..', 'island_c', 'build.py')


def load_home_recipe():
    src = open(HOME_RECIPE, encoding='utf-8').read().rstrip()
    if not src.endswith('\nmain()'):
        raise RuntimeError('island_c/build.py no longer ends with main(): the mining recipe cannot load it')
    mod = types.ModuleType('island_c_build')
    mod.__file__ = os.path.abspath(HOME_RECIPE)
    exec(compile(src[:-len('main()')], mod.__file__, 'exec'), mod.__dict__)
    return mod


C = load_home_recipe()
ROOT = C.ROOT
LAYOUT = json.load(open(os.path.join(ROOT, 'apps', 'web', 'src', 'mining', 'layout.json')))

MAX_TRIS, MAX_DRAWS = 20000, 6
YARD_MAX = 0.1          # nothing taller inside a yard's standing area (design 6.3)
STAND_GAP = 2.1         # apps/web/src/mining/layout.ts: two monsters of a yard stand this far apart
STAND_PAD = 0.9         # room around each standing point that must stay flat
FLOOR_TOP = 0.025       # apps/web/src/island/placement.ts FLOOR_Y: the height monsters stand on

GLOWS = []              # dict(kind, x, y, z) in three.js axes, site space
# Where the crates of a finished trip stand, per mine: (x, z) in three.js site axes, the centre of the stack.
# In front of the yards and behind the sign at the front rim; pack.mjs checks the exported file is flat there.
CRATES = dict(iron=(0.0, 4.2))
CRATE_HALF = (0.75, 0.45)   # pack.mjs CRATE_HALF: the stack is 1.3 wide and 0.7 deep


def yard_rects(site):
    """Standing rectangles of a site in Blender site space: (x0, x1, y0, y1) per yard key."""
    out = {}
    for key, yd in site['yards'].items():
        half = STAND_GAP / 2 + STAND_PAD
        out[key] = (yd['x'] - half, yd['x'] + half, -yd['z'] - STAND_PAD, -yd['z'] + STAND_PAD)
    return out


def glow(kind, x, y, z):
    GLOWS.append(dict(kind=kind, **dict(zip('xyz', C.three(x, y, z)))))


# ---------------------------------------------------------------- Mỏ sắt (iron): terraced cut, red and black seams

IRON = dict(floor_r=1.75, front=1.15, trench=0.58, trench_end=2.95, step_d=0.92, step_h=0.8, steps=3,
            rim=4.82, grid=0.1, riser=0.34)


def iron_depth(x, y):
    """How far (x, y) is inside the hill: <= 0 is the flat pit floor, the yards and the track trench."""
    rho = math.hypot(x, y)
    wob = 0.16 * noise.noise(Vector((x * 0.9, y * 0.9, 3.7)))
    trench = max(abs(x) - IRON['trench'], y - IRON['trench_end'])       # straight walls: the cart runs here
    return min(min(rho - IRON['floor_r'], y + IRON['front']) + wob, trench)


def iron_step(x, y):
    """(level, into): the terrace (0 = flat ground) and how far past that terrace's foot the point is."""
    d = iron_depth(x, y)
    if d <= 0:
        return 0, 0.0
    level = min(IRON['steps'], int(d / IRON['step_d']) + 1)
    return level, d - (level - 1) * IRON['step_d']


def iron_height(x, y):
    level, into = iron_step(x, y)
    if level == 0:
        return 0.0
    # a short ramp at the foot of each riser instead of a vertical wall one cell wide
    h = (level - 1) * IRON['step_h'] + IRON['step_h'] * C.smoothstep(0.0, IRON['riser'], into)
    h += 0.05 * noise.noise(Vector((x * 1.7, y * 1.7, 9.1)))            # uneven treads
    rho = math.hypot(x, y)
    h *= 1.0 - C.smoothstep(IRON['rim'] - 0.75, IRON['rim'], rho)       # the outer slope comes down to the ground
    return max(h, 0.0)


def build_iron_hill():
    g = IRON['grid']
    n = int(math.ceil(IRON['rim'] / g))
    idx, verts, faces = {}, [], []

    def vid(i, j):
        if (i, j) not in idx:
            x, y = i * g, j * g
            idx[(i, j)] = len(verts)
            verts.append((x, y, iron_height(x, y)))
        return idx[(i, j)]
    for i in range(-n, n):
        for j in range(-n, n):
            cx, cy = (i + 0.5) * g, (j + 0.5) * g
            if math.hypot(cx, cy) > IRON['rim']:
                continue
            hs = [iron_height(a * g, b * g) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            if max(hs) <= 0.0:
                continue                                                # flat ground: the scene's own
            faces.append((vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)))
    return C.mesh('iron-hill', verts, faces, 'ore_red', 'iron', smooth=True)


ORE = dict(red=((0.8, 0.31, 0.18), (0.5, 0.15, 0.09)), black=((0.21, 0.22, 0.28), (0.07, 0.07, 0.1)))


def iron_tint(x, y):
    """Tint of the hill at (x, y): the red seam left of the centre line, the black one right of it. Risers and the
    outer slope are the dark ore, treads the lighter rock, so the three steps read from far away. Written per
    vertex (not per face), so the edge of a band is a smooth line and not the saw-tooth of the grid."""
    level, into = iron_step(x, y)
    dark = 1.0 - C.smoothstep(IRON['riser'] - 0.1, IRON['riser'] + 0.06, into) if level else 0.0
    dark = max(dark, C.smoothstep(IRON['rim'] - 0.9, IRON['rim'] - 0.6, math.hypot(x, y)))
    streak = C.smoothstep(0.3, 0.5, noise.noise(Vector((x * 0.35, y * 0.35, level * 7.3))))
    dark *= 1.0 - 0.8 * streak                                         # lighter streaks break up the risers
    k = C.smoothstep(-0.05, 0.05, x)                                    # 0 = red seam, 1 = black seam
    light = [a + (b_ - a) * k for a, b_ in zip(ORE['red'][0], ORE['black'][0])]
    deep = [a + (b_ - a) * k for a, b_ in zip(ORE['red'][1], ORE['black'][1])]
    return tuple(a + (b_ - a) * dark for a, b_ in zip(light, deep))


def paint(o, tint_at):
    """Overwrite the tint the remap wrote into `o` with tint_at(x, y) per vertex."""
    ca = o.data.color_attributes['Col']
    for lp in o.data.loops:
        v = o.data.vertices[lp.vertex_index].co
        ca.data[lp.index].color = (*tint_at(v.x, v.y), 1.0)


def heap(x, y, r, mkey, seed, h=0.62):
    o = C.sphere((x, y, 0.0), r, mkey, 'iron', segs=12, rings=8, scale=(1.0, 1.0, h))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    C.lumpy(o, 0.09, 2.6, seed)
    C.cut_below(o, z=0.0)
    return o


def pad(x0, x1, y0, y1, r_max, mkey):
    """A flat yard pad: the standing rectangle cut to the site disc, top at the height monsters stand on."""
    ring, step = [], 0.2
    nx, ny = int((x1 - x0) / step), int((y1 - y0) / step)
    ring += [(x0 + i * (x1 - x0) / nx, y0) for i in range(nx)]
    ring += [(x1, y0 + j * (y1 - y0) / ny) for j in range(ny)]
    ring += [(x1 - i * (x1 - x0) / nx, y1) for i in range(nx)]
    ring += [(x0, y1 - j * (y1 - y0) / ny) for j in range(ny)]          # counter-clockwise seen from above
    ring = [(x, y) if math.hypot(x, y) <= r_max else (x * r_max / math.hypot(x, y), y * r_max / math.hypot(x, y))
            for x, y in ring]
    n = len(ring)
    verts = [(x, y, FLOOR_TOP) for x, y in ring] + [(x, y, -0.04) for x, y in ring]
    faces = [tuple(range(n))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    return C.mesh('pad', verts, faces, mkey, 'iron', smooth=False)


def build_iron(site):
    rects = yard_rects(site)
    build_iron_hill()
    # The ground under and around the mine is the island's terrain (terrain.py): it carries the ore dust colours.
    # the two yards: packed earth pads, the left one stained red, the right one black
    for key, (x0, x1, y0, y1) in rects.items():
        mk = 'pad_red' if (x0 + x1) / 2 < 0 else 'pad_black'
        pad(x0, x1, y0, y1, site['r'] - 0.15, mk)
    # ore heaps on the pit floor, one per seam, and smaller ones up on the first terrace
    heap(-1.12, 0.35, 0.46, 'ore_red_dark', 11)
    heap(1.12, 0.35, 0.46, 'ore_black_dark', 12)
    heap(-0.95, -0.55, 0.3, 'ore_red', 13)
    heap(1.0, -0.6, 0.3, 'ore_black', 14)
    # track: two rails and sleepers from the trench out to the pit floor, a buffer at each end
    ya, yb = 2.62, -1.3
    for sx in (-0.26, 0.26):
        C.box((sx, (ya + yb) / 2, 0.11), (0.07, ya - yb, 0.08), 'iron', 'iron')
    k = int((ya - yb) / 0.42)
    for i in range(k + 1):
        yy = yb + 0.08 + i * (ya - yb - 0.16) / k
        C.box((0.0, yy, 0.04), (0.86, 0.15, 0.07), 'timber_dark', 'iron', rot=(0, 0, 0.05 * math.sin(i * 2.3)))
    for yy in (ya + 0.06, yb - 0.06):
        C.box((0.0, yy, 0.22), (0.8, 0.14, 0.44), 'timber', 'iron', bevel=0.02)
    # a timber frame over the trench mouth: the mine's own outline from far away
    for sx in (-0.86, 0.86):
        C.box((sx, 1.82, 1.5), (0.17, 0.17, 3.0), 'timber', 'iron', bevel=0.02)
        C.box((sx * 0.62, 1.82, 2.66), (0.12, 0.12, 0.9), 'timber_dark', 'iron', rot=(0, math.copysign(0.75, sx), 0))
    C.box((0.0, 1.82, 3.02), (2.1, 0.2, 0.2), 'timber', 'iron', bevel=0.02)
    # a lantern post at each yard's outer back corner
    for key, (x0, x1, y0, y1) in rects.items():
        left = (x0 + x1) / 2 < 0
        px, py = (x0 + 0.12 if left else x1 - 0.12), y1 + 0.16
        C.box((px, py, 0.95), (0.13, 0.13, 1.9), 'timber_dark', 'iron', bevel=0.015)
        ax = px + (0.22 if left else -0.22)
        C.box((ax, py, 1.84), (0.56, 0.09, 0.09), 'timber_dark', 'iron')
        lx = px + (0.42 if left else -0.42)
        C.box((lx, py, 1.6), (0.2, 0.2, 0.26), 'lamp', 'iron')
        C.box((lx, py, 1.76), (0.26, 0.26, 0.05), 'iron', 'iron')
        glow('lantern', lx, py, 1.6)
    build_iron_detail(site)


def chunk(x, y, r, mkey, seed):
    """A loose lump of ore lying on the hill or the pit floor."""
    o = C.sphere((x, y, iron_height(x, y) + r * 0.22), r, mkey, 'iron', segs=7, rings=5, scale=(1.0, 0.85, 0.7))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    C.lumpy(o, 0.22 * r, 4.0 / r * 0.2, seed)


def ladder(x0, y0, x1, y1, z1):
    """A ladder from the ground at (x0, y0) up to height z1 at (x1, y1): two rails and rungs."""
    d = math.hypot(x1 - x0, y1 - y0)
    yaw, pitch, ln = math.atan2(y1 - y0, x1 - x0), -math.atan2(z1, d), math.hypot(d, z1)
    px, py = -math.sin(yaw), math.cos(yaw)
    for side in (-0.17, 0.17):
        C.box(((x0 + x1) / 2 + px * side, (y0 + y1) / 2 + py * side, z1 / 2 + 0.03), (ln + 0.3, 0.05, 0.06), 'timber', 'iron', rot=(0, pitch, yaw))
    for i in range(1, 6):
        t = i / 6
        C.box((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z1 * t + 0.04), (0.04, 0.4, 0.04), 'timber_dark', 'iron', rot=(0, 0, yaw))


def tool(x, y, yaw, kind):
    """A pick or a shovel leaning on the rack at (x, y)."""
    C.box((x, y - 0.1, 0.44), (0.04, 0.04, 0.95), 'timber', 'iron', rot=(0.2, 0, 0))
    if kind == 'pick':
        C.box((x, y - 0.02, 0.84), (0.5, 0.05, 0.06), 'iron', 'iron', rot=(0, 0.12, yaw))
    else:
        C.box((x, y - 0.2, 0.09), (0.2, 0.05, 0.26), 'iron', 'iron', rot=(0.2, 0, 0))


def build_iron_detail(site):
    """The small things of a working mine: loose ore, shoring in the trench, a winding wheel, ladders, tools, timber."""
    rr = random.Random(907)
    placed = 0
    while placed < 22:                                              # loose ore on the terraces, in its seam's colour
        a, rho = rr.uniform(0.0, 2 * math.pi), rr.uniform(1.95, 4.2)
        x, y = rho * math.cos(a), rho * math.sin(a)
        if y < -0.9 or abs(x) < 1.0 or iron_height(x, y) < 0.3:
            continue
        key = ('ore_red' if x < 0 else 'ore_black') + rr.choice(('', '_dark'))
        chunk(x, y, rr.uniform(0.1, 0.2), key, 300 + placed)
        placed += 1
    for x, y, r, key in ((-0.72, 0.95, 0.13, 'ore_red'), (-1.4, -0.2, 0.11, 'ore_red_dark'), (0.75, 0.9, 0.12, 'ore_black'),
                         (1.42, -0.15, 0.1, 'ore_black_dark'), (-0.62, -0.95, 0.09, 'ore_red'), (0.66, -1.0, 0.09, 'ore_black')):
        chunk(x, y, r, key, int(1000 * r) + int(10 * x))
    for yy in (2.38, 2.84):                                         # shoring sets in the trench: the cart runs under them
        for sx in (-0.53, 0.53):
            C.box((sx, yy, 0.74), (0.11, 0.12, 1.48), 'timber_dark', 'iron')
        C.box((0.0, yy, 1.52), (1.24, 0.14, 0.13), 'timber', 'iron')
    # the winding wheel on the head frame, on two cheeks
    C.cyl((0.0, 1.82, 3.44), 0.34, 0.07, 'iron', 'iron', verts=14, rot=(0, math.pi / 2, 0))
    C.cyl((0.0, 1.82, 3.44), 0.05, 0.5, 'iron', 'iron', verts=6, rot=(0, math.pi / 2, 0))
    for sx in (-0.2, 0.2):
        C.box((sx, 1.82, 3.3), (0.07, 0.16, 0.5), 'timber_dark', 'iron')
    # a ladder up the first step of each seam
    for sgn in (-1, 1):
        a = math.radians(90 + sgn * 62)
        ladder(1.5 * math.cos(a), 1.5 * math.sin(a), 2.2 * math.cos(a), 2.2 * math.sin(a), IRON['step_h'] + 0.12)
    # a tool rack behind each yard, with a pick and a shovel
    for sgn in (-1, 1):
        x = sgn * 2.5
        for dx in (-0.55, 0.55):
            C.box((x + dx, -1.25, 0.42), (0.08, 0.08, 0.84), 'timber_dark', 'iron')
        C.box((x, -1.25, 0.78), (1.24, 0.06, 0.07), 'timber', 'iron')
        tool(x - 0.28, -1.25, 0.0, 'pick')
        tool(x + 0.26, -1.25, 0.0, 'shovel')
    # in front of the yards, low: pit props stacked on the left, a cask and ore baskets on the right
    for dy, dz in ((0.0, 0.0), (0.2, 0.0), (0.4, 0.0), (0.1, 0.17), (0.3, 0.17)):
        C.cyl((-2.1, -4.0 + dy, 0.09 + dz), 0.085, 1.3, 'timber', 'iron', verts=7, rot=(0, math.pi / 2, 0))
    o = C.cyl((2.2, -4.0, 0.36), 0.27, 0.72, 'timber', 'iron', verts=12)
    for v in o.data.vertices:
        k = 1 + 0.14 * (1 - (v.co.z / 0.36) ** 2)
        v.co.x *= k
        v.co.y *= k
    o.data.update()
    for up in (0.14, 0.58):
        C.cyl((2.2, -4.0, up), 0.3, 0.05, 'iron', 'iron', verts=12)
    for x, y, key, seed in ((1.55, -4.1, 'ore_black_dark', 41), (2.8, -3.75, 'ore_red_dark', 42)):
        C.cyl((x, y, 0.13), 0.24, 0.26, 'timber_dark', 'iron', verts=10, r_top=0.29)
        o = C.sphere((x, y, 0.25), 0.24, key, 'iron', segs=8, rings=5, scale=(1.0, 1.0, 0.55))
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        C.lumpy(o, 0.05, 4.0, seed)


CART_A, CART_B = (0.0, 2.0), (0.0, -0.9)       # Blender (x, y): the two ends of the cart's run


def build_cart():
    x, y = CART_A
    C.box((x, y, 0.47), (0.74, 1.0, 0.42), 'iron', 'cart', bevel=0.03)
    C.box((x, y, 0.69), (0.82, 1.08, 0.07), 'timber', 'cart')
    for sx in (-0.26, 0.26):
        for sy in (-0.3, 0.3):
            C.cyl((x + sx, y + sy, 0.27), 0.13, 0.08, 'iron', 'cart', verts=12, rot=(0, math.pi / 2, 0))
    o = C.sphere((x - 0.14, y + 0.1, 0.72), 0.3, 'ore_red_dark', 'cart', segs=10, rings=6, scale=(1.0, 1.2, 0.6))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    C.lumpy(o, 0.07, 3.0, 21)
    o = C.sphere((x + 0.16, y - 0.16, 0.72), 0.27, 'ore_black_dark', 'cart', segs=10, rings=6, scale=(1.0, 1.1, 0.6))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    C.lumpy(o, 0.07, 3.0, 22)


def empty(name, x, y, z=0.0):
    e = bpy.data.objects.new(name, None)
    e.location = (x, y, z)
    bpy.context.collection.objects.link(e)
    return e


MINES = {'iron': (build_iron, build_cart)}
PAINT = {'iron-hill': iron_tint}      # object name -> tint function applied after the remap


def add_materials():
    C.make_materials()
    C.tm('ore_red', 'rock', tint=(0.8, 0.31, 0.18), label='t_ore_red')
    C.tm('ore_red_dark', 'rock', tint=(0.5, 0.15, 0.09), label='t_ore_red_dark')
    C.tm('ore_black', 'rock', tint=(0.21, 0.22, 0.28), label='t_ore_black')
    C.tm('ore_black_dark', 'rock', tint=(0.07, 0.07, 0.1), label='t_ore_black_dark')
    C.tm('pad_red', 'rock', tint=(0.66, 0.44, 0.33), label='t_pad_red')
    C.tm('pad_black', 'rock', tint=(0.3, 0.3, 0.34), label='t_pad_black')


def main():
    mine = C.arg('--mine', None)
    out_dir = C.arg('--out', None)
    if mine not in MINES or not isinstance(out_dir, str):
        raise RuntimeError('usage: build.py -- --mine <%s> --out DIR' % '|'.join(MINES))
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    site = LAYOUT['sites'][mine]
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C.T.make_standins(force=False)
    add_materials()
    build_static, build_moving = MINES[mine]
    build_static(site)
    n_static = len(C.PARTS)
    build_moving()
    C.apply_transforms()
    for o in C.PARTS:
        C.box_uv(o)
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k
    for o in C.PARTS:
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
        if o.name in PAINT:
            paint(o, PAINT[o.name])
    static = C.join(C.PARTS[:n_static], mine)
    cart = C.join(C.PARTS[n_static:], 'cart')
    # contract checks on the final meshes (site space)
    vs = [v.co for o in (static, cart) for v in o.data.vertices]
    far = max(math.hypot(v.x, v.y) for v in vs)
    if far > site['r']:
        raise RuntimeError('%s reaches %.3f from its centre, site radius %.1f' % (mine, far, site['r']))
    yard_top = 0.0
    for key, (x0, x1, y0, y1) in yard_rects(site).items():
        top = max((v.z for v in vs if x0 <= v.x <= x1 and y0 <= v.y <= y1), default=0.0)
        if top > YARD_MAX + 1e-4:
            raise RuntimeError('%s: something reaches z %.3f inside yard %s' % (mine, top, key))
        yard_top = max(yard_top, top)
    crates = CRATES.get(mine)
    if crates:
        cx, cz = crates
        if math.hypot(abs(cx) + CRATE_HALF[0], abs(cz) + CRATE_HALF[1]) > site['r']:
            raise RuntimeError('%s: the crate point %s is outside the site' % (mine, crates))
        for key, (x0, x1, y0, y1) in yard_rects(site).items():      # Blender y = -three.js z
            if cx + CRATE_HALF[0] > x0 and cx - CRATE_HALF[0] < x1 and -cz + CRATE_HALF[1] > y0 and -cz - CRATE_HALF[1] < y1:
                raise RuntimeError('%s: the crate point %s is inside yard %s' % (mine, crates, key))
    ends = [empty('cart-a', *CART_A), empty('cart-b', *CART_B)]
    path = os.path.join(out_dir, mine + '.glb')
    C.set_sides(set())
    C.export_selected(path, [static, cart] + ends)
    stats = C.check_file(path, set())
    if stats['tris'] > MAX_TRIS:
        raise RuntimeError('%s.glb has %d triangles, budget %d' % (mine, stats['tris'], MAX_TRIS))
    if stats['drawCalls'] > MAX_DRAWS:
        raise RuntimeError('%s.glb has %d draw calls %s, budget %d' % (mine, stats['drawCalls'], stats['materials'], MAX_DRAWS))
    side_path = os.path.join(out_dir, 'sidecar.json')
    sidecar = json.load(open(side_path)) if os.path.exists(side_path) else {}
    sidecar[mine] = dict(glows=GLOWS, yardTop=round(yard_top, 4))
    if crates:
        sidecar[mine]['crates'] = dict(x=crates[0], z=crates[1])
    json.dump(sidecar, open(side_path, 'w'), indent=1)
    print('MINE_OK %s %s far=%.2f yardTop=%.3f' % (mine, json.dumps(stats), far, yard_top))


main()
