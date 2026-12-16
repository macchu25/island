"""Mining island: one mine module per run, in site space (site centre at the origin, ground at z 0).

  blender -b --python art/blender/mining/build.py -- --mine iron --out apps/web/public/assets/mining
  then: pnpm mining:pack

Writes OUT/<mine>.glb (uncompressed) and OUT/sidecar.json (glow points, the measured yard height, the crate point and, for
a mine module, its motions, state parts, vapours and highest point); pack.mjs compresses the file and writes manifest.json.

Mỏ sắt (`iron`) is built by the code in this file. Every other mine is a module, mines/<id>.py, with a function
build(site, api): see mines/__init__.py for what a module is given and what it registers.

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
import re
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

MAX_TRIS, MAX_DRAWS = 20000, 10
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


def check_site(mine, site, vs, crates):
    """The site contract on the final vertices `vs` (Blender site space): inside the site radius, nothing above
    YARD_MAX in a yard's standing area, the crate point inside the site and outside the yards. Returns (far, yard_top)."""
    far = max(math.hypot(v.x, v.y) for v in vs)
    if far > site['r']:
        raise RuntimeError('%s reaches %.3f from its centre, site radius %.1f' % (mine, far, site['r']))
    yard_top = 0.0
    for key, (x0, x1, y0, y1) in yard_rects(site).items():
        top = max((v.z for v in vs if x0 <= v.x <= x1 and y0 <= v.y <= y1), default=0.0)
        if top > YARD_MAX + 1e-4:
            raise RuntimeError('%s: something reaches z %.3f inside yard %s' % (mine, top, key))
        yard_top = max(yard_top, top)
    if crates:
        cx, cz = crates
        if math.hypot(abs(cx) + CRATE_HALF[0], abs(cz) + CRATE_HALF[1]) > site['r']:
            raise RuntimeError('%s: the crate point %s is outside the site' % (mine, crates))
        for key, (x0, x1, y0, y1) in yard_rects(site).items():      # Blender y = -three.js z
            if cx + CRATE_HALF[0] > x0 and cx - CRATE_HALF[0] < x1 and -cz + CRATE_HALF[1] > y0 and -cz - CRATE_HALF[1] < y1:
                raise RuntimeError('%s: the crate point %s is inside yard %s' % (mine, crates, key))
    return far, yard_top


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


# ---------------------------------------------------------------- mine modules (mines/<id>.py)

MINE_DIR = os.path.join(HERE, 'mines')
MINE_ID = re.compile(r'^_?[a-z][a-z0-9-]*$')         # a leading _ marks a test mine: pack.mjs keeps it out of the game
NODE_NAME = re.compile(r'^[a-z][a-z0-9-]*$')        # GLTFLoader keeps these characters of a node name unchanged
WHEN = re.compile(r'^!?(lab|trip|trip:[a-z0-9_-]+)$')   # apps/web/src/mining/manifest.ts WHEN
MOTION_KINDS = ('slide', 'loop', 'spin', 'sway')
VAPOUR_KINDS = ('cold', 'hot')
GLOW_KINDS = ('lantern', 'fire')
MINE_MATERIAL = re.compile(r'^(slot:[a-z-]+|glow:(lantern|fire)|water)$')
SWAY_MAX = 0.6
PERIOD = (0.5, 120.0)


def module_path(mine):
    return os.path.join(MINE_DIR, mine + '.py')


def mine_modules():
    return sorted(f[:-3] for f in os.listdir(MINE_DIR) if f.endswith('.py') and f != '__init__.py')


def blender_pt(p):
    """three.js site point (x right, y up, z toward the camera) -> Blender (z up, y = -three.js z)."""
    x, y, z = p
    return Vector((x, -z, y))


def finite(*xs):
    return all(isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) for x in xs)


def point3(p, what):
    if not (isinstance(p, (tuple, list)) and len(p) == 3 and finite(*p)):
        raise RuntimeError('%s: %r is not a point (x, y, z)' % (what, p))
    return [round(float(c), 4) for c in p]


PAINTS = []             # (object name, tint_at): a module's paint() calls, applied after the tint remap


def paint_later(o, tint_at):
    """paint() as a mine module sees it: overwrite the tint of part `o` with tint_at(x, y) per vertex (Blender x, y),
    after the remap has written the material tints."""
    PAINTS.append((o.name, tint_at))


def ground_chunk(x, y, r, mkey, seed, z=0.0):
    """chunk() as a mine module sees it: a loose lump lying on the ground at height z (Blender axes)."""
    o = C.sphere((x, y, z + r * 0.22), r, mkey, 'mine', segs=7, rings=5, scale=(1.0, 0.85, 0.7))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    C.lumpy(o, 0.22 * r, 4.0 / r * 0.2, seed)
    return o


class MineApi:
    """What a mine module registers. Every point given here is in three.js site axes (x right, y up, z toward the
    camera); the geometry helpers (C.box, heap, ...) take Blender axes. See mines/__init__.py."""

    def __init__(self, mine):
        self.mine = mine
        self.statics = []
        self.movers = {}        # name -> dict(parts, motion)
        self.states = {}        # name -> dict(parts, when)
        self.glows = []
        self.vapours = []
        self.crate_point = None
        self.claimed = {}       # part name -> what claimed it

    def _parts(self, parts, what):
        parts = list(parts)
        if not parts:
            raise RuntimeError('%s: %s has no parts' % (self.mine, what))
        built = set(o.as_pointer() for o in C.PARTS)
        for o in parts:
            if o.as_pointer() not in built:
                raise RuntimeError('%s: %s: %r was not built with the C helpers' % (self.mine, what, o))
            if o.name in self.claimed:
                raise RuntimeError('%s: part %s is given to %s and to %s' % (self.mine, o.name, self.claimed[o.name], what))
            self.claimed[o.name] = what
        return parts

    def _node(self, name):
        if not isinstance(name, str) or not NODE_NAME.match(name) or name == self.mine:
            raise RuntimeError('%s: node name %r: lower case letters, digits and -, not the mine id' % (self.mine, name))
        return name

    def _when(self, when, what):
        if when is not None and not (isinstance(when, str) and WHEN.match(when)):
            raise RuntimeError('%s: %s: when %r is not lab, trip or trip:<option>, with an optional !' % (self.mine, what, when))
        return when

    def static(self, parts):
        """Parts that never move or hide. A part given to nothing else is static too."""
        self.statics += self._parts(parts, 'static')

    def mover(self, name, parts, kind, a, b, period, phase=0, angle=None, shadow=False):
        """One moving node `name` built from `parts` at a (slide, loop) or around the axis a -> b (spin, sway)."""
        self._node(name)
        if name in self.movers or name in self.states:
            raise RuntimeError('%s: node %s is registered twice' % (self.mine, name))
        if kind not in MOTION_KINDS:
            raise RuntimeError('%s: mover %s: kind %r, not one of %s' % (self.mine, name, kind, MOTION_KINDS))
        a, b = point3(a, name), point3(b, name)
        if math.dist(a, b) <= 0.01:
            raise RuntimeError('%s: mover %s: a and b are %.4f apart (more than 0.01 needed)' % (self.mine, name, math.dist(a, b)))
        if not (finite(period) and PERIOD[0] <= period <= PERIOD[1]):
            raise RuntimeError('%s: mover %s: period %r s outside %s' % (self.mine, name, period, PERIOD))
        if not finite(phase) or not 0 <= phase <= 1:
            raise RuntimeError('%s: mover %s: phase %r' % (self.mine, name, phase))
        motion = dict(node=name, kind=kind, a=a, b=b, period=period)
        if phase:
            motion['phase'] = phase
        if kind == 'sway':
            if not (finite(angle) and 0 < abs(angle) <= SWAY_MAX):
                raise RuntimeError('%s: mover %s: a sway needs an angle, 0 < |angle| <= %.1f radians' % (self.mine, name, SWAY_MAX))
            motion['angle'] = angle
        elif angle is not None:
            raise RuntimeError('%s: mover %s: only a sway takes an angle' % (self.mine, name))
        if shadow:
            if kind != 'slide':
                raise RuntimeError('%s: mover %s: only a slide draws a shadow' % (self.mine, name))
            motion['shadow'] = True
        self.movers[name] = dict(parts=self._parts(parts, name), motion=motion)

    def state(self, name, parts, when):
        """A node `name` shown only while `when` matches the site's flags. Several calls with one name add parts."""
        self._node(name)
        self._when(when, name)
        if when is None or name in self.movers:
            raise RuntimeError('%s: state %s needs a when and a name no mover has' % (self.mine, name))
        st = self.states.setdefault(name, dict(parts=[], when=when))
        if st['when'] != when:
            raise RuntimeError('%s: state %s: when %r and %r' % (self.mine, name, st['when'], when))
        st['parts'] += self._parts(parts, name)

    def glow(self, kind, x, y, z, when=None):
        if kind not in GLOW_KINDS or not finite(x, y, z):
            raise RuntimeError('%s: glow %r at %r' % (self.mine, kind, (x, y, z)))
        g = dict(kind=kind, x=round(x, 4), y=round(y, 4), z=round(z, 4))
        if self._when(when, 'glow'):
            g['when'] = when
        self.glows.append(g)

    def vapour(self, kind, x, y, z, r, h, when=None):
        if kind not in VAPOUR_KINDS or not finite(x, y, z, r, h) or not 0 < r <= 6 or not 0 < h <= 12:
            raise RuntimeError('%s: vapour %r at %r, r %r, h %r' % (self.mine, kind, (x, y, z), r, h))
        v = dict(kind=kind, x=round(x, 4), y=round(y, 4), z=round(z, 4), r=r, h=h)
        if self._when(when, 'vapour'):
            v['when'] = when
        self.vapours.append(v)

    def crates(self, x, z):
        if not finite(x, z):
            raise RuntimeError('%s: crate point %r' % (self.mine, (x, z)))
        self.crate_point = (x, z)

    def tint(self, key, slot, rgb):
        """A material key `key`: texture slot `slot` (one of the 10) tinted by linear rgb."""
        if key in C.M:
            raise RuntimeError('%s: material key %s exists already' % (self.mine, key))
        if slot not in C.T.SPEC:
            raise RuntimeError('%s: slot %r is not one of %s' % (self.mine, slot, sorted(C.T.SPEC)))
        C.tm(key, slot, tint=tuple(rgb), label='t_' + key)


def load_mine_module(mine):
    """Runs mines/<mine>.py with the geometry helpers it is given (mines/__init__.py), and returns it."""
    path = module_path(mine)
    mod = types.ModuleType('mine_' + mine)
    mod.__file__ = path
    mod.__dict__.update(C=C, heap=heap, chunk=ground_chunk, ladder=ladder, tool=tool, paint=paint_later, empty=empty)
    exec(compile(open(path, encoding='utf-8').read(), path, 'exec'), mod.__dict__)
    if not callable(getattr(mod, 'build', None)):
        raise RuntimeError('%s has no build(site, api)' % path)
    return mod


def moved_positions(o, motion, site, crates):
    """Certify rotational sweeps and return poses for measuring the model's top."""
    a, b = blender_pt(motion['a']), blender_pt(motion['b'])
    vs = [v.co.copy() for v in o.data.vertices]
    rectangles = list(yard_rects(site).values())
    if crates:
        x, z = crates
        rectangles.append((x-CRATE_HALF[0], x+CRATE_HALF[0], -z-CRATE_HALF[1], -z+CRATE_HALF[1]))

    if motion['kind'] in ('slide', 'loop'):
        # A straight segment with both ends inside the site disk stays in it.
        # Clip the segment to each standing rectangle to measure its maximum height there.
        travel = b-a
        for v in vs:
            for x0,x1,y0,y1 in rectangles:
                first, last = 0.0, 1.0
                for start, delta, low, high in ((v.x,travel.x,x0,x1), (v.y,travel.y,y0,y1)):
                    if abs(delta) < 1e-12:
                        if not low <= start <= high:
                            last = -1.0
                            break
                    else:
                        enter, leave = sorted(((low-start)/delta, (high-start)/delta))
                        first, last = max(first,enter), min(last,leave)
                if first <= last and v.z + max(first*travel.z,last*travel.z) > YARD_MAX + 1e-4:
                    raise RuntimeError(f"{motion['node']}: travel crosses a yard or crate space")
        return vs + [v + travel for v in vs]

    axis = (b-a).normalized()
    limit = math.pi if motion['kind'] == 'spin' else abs(motion['angle'])

    def clear(p, bound):
        if math.hypot(p.x,p.y) + bound > site['r'] + 1e-6:
            return False
        if p.z + bound <= YARD_MAX + 1e-4:
            return True
        for x0,x1,y0,y1 in rectangles:
            dx = max(x0-p.x, 0, p.x-x1)
            dy = max(y0-p.y, 0, p.y-y1)
            if math.hypot(dx,dy) <= bound:
                return False
        return True

    result = []
    for v in vs:
        center = a + axis*axis.dot(v-a)
        radial = v-center
        tangent = axis.cross(radial)
        radius = radial.length
        def at(t):
            return center + math.cos(t)*radial + math.sin(t)*tangent
        # Every point on an arc lies within a chord distance of its midpoint.
        # Only subdivide arcs whose bounding ball intersects a forbidden volume.
        if not clear(center, radius):
            arcs = [(0.0, limit)]
            while arcs:
                mid, half = arcs.pop()
                bound = 2*radius*math.sin(half/2)
                point = at(mid)
                if clear(point, bound):
                    continue
                if not clear(point, 0) or bound < 1e-5:
                    raise RuntimeError(f"{motion['node']}: rotation reaches a site boundary, yard or crate space")
                half *= .5
                arcs.extend(((mid-half, half), (mid+half, half)))
        result.extend((v, at(-limit), at(limit)))
        peak = math.atan2(tangent.z, radial.z)
        if abs(peak) <= limit:
            result.append(at(peak))
    return result


def joined(parts, name):
    j = C.join(parts, name)
    if j.name != name:
        raise RuntimeError('joined mesh %s came out named %s' % (name, j.name))
    return j


def build_module_file(mine, out_dir):
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    mod = load_mine_module(mine)
    site = LAYOUT['sites'].get(mine)
    if mine.startswith('_'):
        site = getattr(mod, 'SITE', None)           # a test mine is no site of the layout: it names its own
    if not site:
        raise RuntimeError('%s is not a site of layout.json' % mine)
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C.T.make_standins(force=False)
    add_materials()
    api = MineApi(mine)
    mod.build(site, api)
    if max(map(len, (api.movers, api.states, api.vapours, api.glows))) > 64:
        raise RuntimeError(f'{mine}: an effect list exceeds 64 entries')
    claimed = set(api.claimed)
    statics = api.statics + [o for o in C.PARTS if o.name not in claimed]
    C.apply_transforms()
    for o in C.PARTS:
        C.box_uv(o)
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k
    painted = dict(PAINTS)
    for o in C.PARTS:
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
        if o.name in painted:
            paint(o, painted[o.name])
    for i, o in enumerate(C.PARTS):                 # free the node names
        o.name = o.data.name = 'part-%d' % i
    nodes = [joined(statics, mine)] if statics else []
    reach = [v.co.copy() for o in nodes for v in o.data.vertices]
    for name, mv in api.movers.items():
        o = joined(mv['parts'], name)
        nodes.append(o)
        reach += moved_positions(o, mv['motion'], site, api.crate_point)
    for name, st in api.states.items():
        o = joined(st['parts'], name)
        nodes.append(o)
        reach += [v.co.copy() for v in o.data.vertices]
    # contract checks on the final meshes (site space), moving parts at every place they reach
    crates = api.crate_point
    if crates:
        cx, cz = crates
        if any(abs(v.x-cx) <= CRATE_HALF[0] and abs(v.y+cz) <= CRATE_HALF[1] and v.z > YARD_MAX for v in reach):
            raise RuntimeError(f"{mine}: geometry enters crate space")
    far, yard_top = check_site(mine, site, reach, crates)
    path = os.path.join(out_dir, mine + '.glb')
    C.set_sides(set())
    C.export_selected(path, nodes)
    stats = C.check_file(path, set())
    if stats['tris'] > MAX_TRIS:
        raise RuntimeError('%s.glb has %d triangles, budget %d' % (mine, stats['tris'], MAX_TRIS))
    if stats['drawCalls'] > MAX_DRAWS:
        raise RuntimeError('%s.glb has %d draw calls %s, budget %d' % (mine, stats['drawCalls'], stats['materials'], MAX_DRAWS))
    for m in stats['materials']:
        if not MINE_MATERIAL.match(m):
            raise RuntimeError('%s.glb: material %s is not allowed in a mine file' % (mine, m))
    top = max(v.z for v in reach)
    side_path = os.path.join(out_dir, 'sidecar.json')
    sidecar = json.load(open(side_path)) if os.path.exists(side_path) else {}
    entry = dict(glows=api.glows, yardTop=round(yard_top, 4), motions=[mv['motion'] for mv in api.movers.values()],
                 states=[dict(node=n, when=st['when']) for n, st in api.states.items()], vapours=api.vapours,
                 top=round(top, 3))
    if crates:
        entry['crates'] = dict(x=crates[0], z=crates[1])
    sidecar[mine] = entry
    json.dump(sidecar, open(side_path, 'w'), indent=1)
    print('MINE_OK %s %s far=%.2f yardTop=%.3f top=%.2f nodes=%s' % (mine, json.dumps(stats), far, yard_top, top,
                                                                    ','.join(o.name for o in nodes)))


def main():
    mine = C.arg('--mine', None)
    out_dir = C.arg('--out', None)
    known = isinstance(mine, str) and (mine in MINES or (MINE_ID.match(mine) and os.path.exists(module_path(mine))))
    if not known or not isinstance(out_dir, str):
        raise RuntimeError('usage: build.py -- --mine <%s> --out DIR' % '|'.join(list(MINES) + mine_modules()))
    if mine in MINES:
        build_iron_file(mine, out_dir)
    else:
        build_module_file(mine, out_dir)


def build_iron_file(mine, out_dir):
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
    crates = CRATES.get(mine)
    far, yard_top = check_site(mine, site, [v.co for o in (static, cart) for v in o.data.vertices], crates)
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
