"""Sông đãi vàng (`gold`): a stepped line of water across the back of the site. A timber flume on a line of four tall
braced trestles comes in from the river side at the right front, from a small inlet box with a gate, and pours down
a short chute into the first of three sluice boxes. The boxes step down to the left, each on two braced bents, with
plank side boards and battens, riffle bars capped with iron, a spreader lip at each end and a slanted spill into the
next box; the timber under each spill is stained dark and wet. The last box pours into a small settling pool behind
a raised, dark wet rim with ochre and grey river stones, a gravel bar and a plank weir at its outflow.
In front: a weighing table with a brass balance, brass pans (one stack, one with gravel and flecks of gold, one
leaning on a box leg), a rocker box on curved rockers with a hopper screen and a handle, a water yoke with two pails,
a sieve frame, a wheelbarrow of gravel, sacks, a rope coil, a pick; faceted ochre gravel heaps behind the boxes and at
the front corners, a plank stack, and two lanterns on posts. A ragged skirt of ochre earth,
damp and dark near the water and strewn with pebbles, ties the works into the land.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: timber (timber, rope), plaster (earth, gravel, sacks, gold flecks), rock (stones, metal), brass,
water and glow:lantern in the static node; the ripples mover is plaster only: 7 draw calls. The sandstone slot is not
used: its texture shows a block pattern on open ground.
"""
import math
import random

from mathutils import Euler, Vector, noise

G = 'gold'
R_SAFE = 3.88                           # props stay inside this radius (site r 4)
R_MESH = 3.92                           # sheet vertices are pulled back inside this radius
YARD = (-1.95, 1.95, -3.1, -1.3)        # the yard's standing area (Blender x0, x1, y0, y1): nothing above 0.1
CRATE = (-3.52, -2.02, -1.69, -0.79)    # the crate stack space: nothing above 0.1

# the cascade: three level boxes along x, water flowing to -x
Y0 = 0.95                               # centre line of the boxes
BOX_CX = (1.3, -0.16, -1.62)            # box centres, 1.46 apart
BOX_ZW = (1.5, 1.05, 0.6)               # water level of each box
BOX_X0, BOX_X1 = -0.62, 0.76            # box ends from its centre: the outlet (left) and the head (right)
INNER = 0.7                             # inner width between the side boards
LIP = (0.41, 0.6)                       # |x - cx| range of the spreader lips that hide the ripple strips
LAND = 0.66                             # x - cx where the spill from above lands
RIFFLES = (-0.3, -0.15, 0.0, 0.15, 0.3)
STRIP_HALF = 0.0175                     # half width of a ripple strip
RIPPLE_STEP = 0.5                       # the loop travel (-x) and the strip spacing

# the pool: centre, radii of the water
POOL = (-2.75, 0.95)
POOL_R = (0.62, 0.54)

# the flume: from its end F over the first box up to the head box at the right front
FLUME_Z_END = 1.98                      # water at F
FLUME_Z_HEAD = 2.12                     # water at the head box
LANDING = (BOX_CX[0] + LAND, Y0)
HEAD_C = (3.52, -0.49)                  # centre of the inlet box at the river end

WOOD = [(1.0, 0.93, 0.84), (0.93, 0.85, 0.75), (0.86, 0.77, 0.67), (1.0, 0.89, 0.74), (0.8, 0.72, 0.63)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
WET = (0.07, 0.05, 0.04)                 # soaked timber under the spills
METAL = [(0.14, 0.14, 0.15), (0.17, 0.16, 0.16), (0.11, 0.11, 0.12)]
BURLAP = [(0.46, 0.33, 0.18), (0.4, 0.28, 0.15), (0.52, 0.38, 0.21)]
ROPE = (0.55, 0.42, 0.26)

# vertex colours are linear: 0.2 linear is about 0.48 on screen
OCHRE = (0.48, 0.19, 0.045)
OCHRE_DARK = (0.27, 0.1, 0.028)
OCHRE_PALE = (0.66, 0.36, 0.12)
GRAVEL = (0.5, 0.38, 0.22)
GREY = (0.24, 0.23, 0.21)
DAMP = (0.13, 0.065, 0.028)
MUD = (0.07, 0.04, 0.02)
GROUND = (0.86, 0.66, 0.42)             # the terrain sand around the site, where the skirt thins out
FLECK = (1.0, 0.78, 0.08)
PAN = (1.0, 0.8, 0.45)
PAN_BRIGHT = (1.0, 0.92, 0.65)

WATER = (0.05, 0.22, 0.3)
WATER_DEEP = (0.02, 0.1, 0.15)
WATER_EDGE = (0.16, 0.3, 0.3)
FOAM = (0.72, 0.84, 0.86)

rr = random.Random(7411)
OCC = []
RECTS = []
SECTIONS = []


def section(label):
    SECTIONS.append((len(C.PARTS), label))


def rect_gap(x, y, rect):
    x0, x1, y0, y1 = rect
    return math.hypot(max(x0 - x, 0.0, x - x1), max(y0 - y, 0.0, y - y1))


def claim(x, y, r, what):
    """A footprint on the ground: inside the safe radius, clear of the yard, the crate space and earlier footprints."""
    if math.hypot(x, y) + r > R_SAFE:
        raise RuntimeError('gold: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    for rect, name in ((YARD, 'the yard'), (CRATE, 'the crate space')):
        if rect_gap(x, y, rect) < r + 0.08:
            raise RuntimeError('gold: %s at (%.2f, %.2f) r %.2f reaches into %s' % (what, x, y, r, name))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('gold: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    for rect, ow in RECTS:
        if rect_gap(x, y, rect) < r - 1e-6:
            raise RuntimeError('gold: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    OCC.append((x, y, r, what))
    section(what)


def claim_rect(rect, what):
    """A rectangular footprint (x0, x1, y0, y1) for a long work; later round claims keep out of it."""
    RECTS.append((rect, what))
    section(what)


def free(x, y, r):
    """True when a small thing at (x, y) touches no footprint, the yard or the crate space."""
    if math.hypot(x, y) + r > R_SAFE:
        return False
    if rect_gap(x, y, YARD) < r + 0.1 or rect_gap(x, y, CRATE) < r + 0.1:
        return False
    return (all(math.hypot(x - ox, y - oy) >= r + o_r for ox, oy, o_r, _ in OCC)
            and all(rect_gap(x, y, rect) >= r for rect, _ in RECTS))


def n2(x, y, s, seed):
    return noise.noise(Vector((x * s, y * s, seed * 1.37)))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def scale(c, k):
    return tuple(min(1.0, v * k) for v in c)


def shade(o, rgb):
    paint(o, lambda x, y, c=rgb: c)
    return o


# where water falls: (x, y) of each spill; timber near them is soaked
SPILLS = []


def wetness(x, y):
    w = 0.0
    for sx, sy in SPILLS:
        d = math.hypot((x - sx) * 1.0, (y - sy) * 0.6)
        w = max(w, 1 - C.smoothstep(0.12, 0.5, d))
    return w


def wood(o, dark=False, wet=False):
    c = rr.choice(DARK if dark else WOOD)
    if wet:
        paint(o, lambda x, y, c=c: mix(c, WET, 0.85 * wetness(x, y)))
        return o
    return shade(o, c)


def metal(o):
    return shade(o, rr.choice(METAL))


def bake_scale():
    import bpy
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def newell(vs):
    n = Vector((0.0, 0.0, 0.0))
    for i in range(len(vs)):
        a, b = vs[i], vs[(i + 1) % len(vs)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


def colmesh(name, verts, faces, mkey, cols, smooth=True):
    """A mesh with one colour per vertex. faces: (indices, want) pairs, turned so the normal points along `want`."""
    verts = [tuple(round(c, 4) for c in v) for v in verts]
    out = []
    for f, want in faces:
        n = newell([Vector(verts[i]) for i in f])
        out.append(tuple(f) if n.dot(Vector(want)) >= 0 else tuple(reversed(f)))
    o = C.mesh(name, verts, out, mkey, G, smooth=smooth)
    table = {(v[0], v[1]): c for v, c in zip(verts, cols)}
    paint(o, lambda x, y, t=table, d=cols[0]: t.get((round(x, 4), round(y, 4)), d))
    return o


def inside(x, y, r=R_MESH):
    rho = math.hypot(x, y)
    return (x, y) if rho <= r else (x * r / rho, y * r / rho)


def beam(p0, p1, w, mkey='timber', d=None, dark=None, wet=False):
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    e = Vector((0, 0, 1)).rotation_difference(v.normalized()).to_euler()
    o = C.box(tuple((p0 + p1) / 2), (w, d or w, v.length), mkey, G, rot=tuple(e))
    if mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark') if dark is None else dark, wet=wet)
    elif mkey == 'gd_metal':
        metal(o)
    elif mkey == 'gd_rope':
        shade(o, ROPE)
    return o


def plank(x, y, z, sx, sy, sz, yaw=0.0, dark=False, tilt=(0.0, 0.0), wet=False):
    return wood(C.box((x, y, z), (sx, sy, sz), 'timber_dark' if dark else 'timber', G, rot=(tilt[0], tilt[1], yaw)),
                dark, wet)


class Frame:
    """Local axes of a prop: (u, v) on the ground turned by yaw about (x, y)."""
    def __init__(self, x, y, yaw):
        self.x, self.y, self.yaw = x, y, yaw
        self.c, self.s = math.cos(yaw), math.sin(yaw)

    def p(self, u, v, z=0.0):
        return (self.x + u * self.c - v * self.s, self.y + u * self.s + v * self.c, z)


def slab(face, thick, mkey, cols, name):
    """A thin closed sheet from a grid of top points face[i][j] (x, y, z): the top, a bottom `thick` lower, and
    the four edges. cols[i][j] colour the top; the bottom takes the same colours."""
    ni, nj = len(face), len(face[0])
    verts, vc = [], []
    for layer in (0.0, -thick):
        for i in range(ni):
            for j in range(nj):
                x, y, z = face[i][j]
                verts.append((x, y, z + layer))
                vc.append(cols[i][j])
    nb = ni * nj

    def vid(i, j, b=0):
        return b * nb + i * nj + j
    faces = []
    for i in range(ni - 1):
        for j in range(nj - 1):
            faces.append(((vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)), (0, 0, 1)))
            faces.append(((vid(i, j, 1), vid(i + 1, j, 1), vid(i + 1, j + 1, 1), vid(i, j + 1, 1)), (0, 0, -1)))
    cx = sum(v[0] for v in verts) / len(verts)
    cy = sum(v[1] for v in verts) / len(verts)

    def edge(a, b):
        pa, pb = Vector(verts[a]), Vector(verts[b])
        m = (pa + pb) / 2
        return ((a, b, b + nb, a + nb), (m.x - cx, m.y - cy, 0.0))
    for i in range(ni - 1):
        faces.append(edge(vid(i, 0), vid(i + 1, 0)))
        faces.append(edge(vid(i, nj - 1), vid(i + 1, nj - 1)))
    for j in range(nj - 1):
        faces.append(edge(vid(0, j), vid(0, j + 1)))
        faces.append(edge(vid(ni - 1, j), vid(ni - 1, j + 1)))
    return colmesh(name, verts, faces, mkey, vc, smooth=False)


# ---------------------------------------------------------------- small shapes

def facet_heap(x, y, r, h, seed, cols=(OCHRE, GRAVEL, OCHRE_DARK, GREY), n=10, stretch=(1.0, 1.0), yaw=0.0):
    """A faceted heap of gravel: flat shaded, uneven rings, colours mixed per vertex."""
    rings = [(1.06, -0.03), (1.0, 0.0), (0.74, 0.42), (0.42, 0.78)]
    hr = random.Random(seed * 7 + 1)
    verts, vc = [], []
    c, s = math.cos(yaw), math.sin(yaw)
    for k, (rf, zf) in enumerate(rings):
        for i in range(n):
            a = 2 * math.pi * (i + 0.37 * (k % 2) + 0.2 * n2(i, k, 1.3, seed)) / n
            j = 1 + 0.18 * n2(math.cos(a) * 1.7, math.sin(a) * 1.7 + k, 1.1, seed + 3)
            u, v = r * rf * j * math.cos(a) * stretch[0], r * rf * j * math.sin(a) * stretch[1]
            px, py = inside(x + u * c - v * s, y + u * s + v * c)
            pz = h * zf * (1 + 0.15 * n2(px, py, 3.0, seed + 5)) if zf > 0 else zf
            verts.append((px, py, pz))
            q = hr.random()
            pick_ = cols[0] if q < 0.42 else cols[2] if q < 0.64 else cols[1] if q < 0.86 else cols[3]
            vc.append(scale(pick_, 0.9 + 0.2 * hr.random()) if k > 0 else mix(cols[0], GROUND, 0.3))
    top = (x + 0.06 * r * n2(seed, 1, 1, 2), y + 0.06 * r * n2(seed, 2, 1, 2), h)
    verts.append(top)
    vc.append(cols[1])
    faces = []
    for k in range(len(rings) - 1):
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            faces.append(((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i),
                          (math.cos(a), math.sin(a), 0.5)))
    last = (len(rings) - 1) * n
    for i in range(n):
        faces.append(((last + i, last + (i + 1) % n, len(verts) - 1), (0, 0, 1)))
    return colmesh('gravel heap', verts, faces, 'gd_earth', vc, smooth=False)


def stone(x, y, r, seed, col, z=0.0, flat=0.55, segs=6, rings=4):
    o = C.sphere((x, y, z + r * flat * 0.35), r, 'gd_stone', G, segs=segs, rings=rings, scale=(1.0, 0.8, flat),
                 rot=(0, 0, rr.uniform(0, 3.1)))
    bake_scale()
    C.lumpy(o, 0.2 * r, 3.0 / max(r, 0.05) * 0.2, seed)
    paint(o, lambda a, b, s=seed, c=col: scale(c, 0.88 + 0.16 * n2(a, b, 7, s)))
    return o


def fleck(x, y, z, seed):
    o = C.box((x, y, z), (0.034, 0.026, 0.014), 'gd_fleck', G, rot=(0, 0, seed * 0.7))
    return shade(o, FLECK)


def lathe(cx, cy, cz, profile, n, mkey, cols, rot=(0, 0, 0), name='lathe'):
    """A closed solid of revolution about z: profile [(r, z)] from the axis at the bottom, out, over the rim, and
    back to the axis inside. Turned by rot (Euler) about its base centre, then moved to (cx, cy, cz)."""
    m = Euler(rot).to_matrix()
    verts, vc = [], []
    idx = []
    for k, (r, z) in enumerate(profile):
        if r == 0.0:
            idx.append([len(verts)] * n)
            verts.append(tuple(Vector((cx, cy, cz)) + m @ Vector((0, 0, z))))
            vc.append(cols[k])
            continue
        row = []
        for i in range(n):
            a = 2 * math.pi * i / n
            row.append(len(verts))
            verts.append(tuple(Vector((cx, cy, cz)) + m @ Vector((r * math.cos(a), r * math.sin(a), z))))
            vc.append(cols[k])
        idx.append(row)
    faces = []
    for k in range(len(profile) - 1):
        (r0, z0), (r1, z1) = profile[k], profile[k + 1]
        nr, nz = (z1 - z0), -(r1 - r0)                  # outward normal of the profile segment
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            want = m @ Vector((nr * math.cos(a), nr * math.sin(a), nz))
            q = [idx[k][i], idx[k][(i + 1) % n], idx[k + 1][(i + 1) % n], idx[k + 1][i]]
            q = [q[j] for j in range(4) if q[j] not in q[:j]]
            if len(q) >= 3:
                faces.append((q, tuple(want)))
    return colmesh(name, verts, faces, mkey, vc, smooth=False)


PAN_PROFILE = [(0.0, 0.0), (0.09, 0.0), (0.17, 0.05), (0.195, 0.068), (0.205, 0.078), (0.185, 0.08),
               (0.165, 0.062), (0.085, 0.016), (0.0, 0.016)]


def pan(x, y, z=0.0, rot=(0, 0, 0), fill=True, seed=0):
    """A brass gold pan: a shallow dish with a rolled rim; with fill, pale gravel and gold flecks inside."""
    cols = [PAN, PAN, PAN, PAN_BRIGHT, PAN_BRIGHT, PAN_BRIGHT, PAN, scale(PAN, 0.95), scale(PAN, 0.95)]
    lathe(x, y, z, PAN_PROFILE, 10, 'gd_brass', cols, rot=rot, name='pan')
    if fill:
        o = C.sphere((x, y, z + 0.016), 0.1, 'gd_earth', G, segs=8, rings=3, scale=(1.0, 0.85, 0.22))
        bake_scale()
        C.lumpy(o, 0.012, 9.0, seed)
        C.cut_below(o, z=0.0)
        paint(o, lambda a, b, s=seed: mix(GRAVEL, GREY, 0.2 + 0.3 * n2(a, b, 14, s)))
        for k in range(4):
            a = seed + k * 1.9
            d = 0.03 + 0.025 * k
            fleck(x + d * math.cos(a), y + d * math.sin(a), z + 0.036 + 0.004 * (k % 2), seed + k)


def sack(x, y, yaw, seed, lean=0.0, z=0.0, s=1.0):
    o = C.sphere((x, y, z + 0.08 * s), 0.2 * s, 'gd_sack', G, segs=10, rings=6, scale=(1.0, 0.7, 0.62),
                 rot=(lean, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.03 * s, 5.0, seed)
    if z <= 0.0:
        C.cut_below(o, z=-0.07)
    c = rr.choice(BURLAP)
    paint(o, lambda a, b, s_=seed, c=c: mix(c, scale(c, 0.85), 0.5 + 0.5 * n2(a, b, 5, s_)))
    t = C.cyl((x + 0.17 * s * math.cos(yaw), y + 0.17 * s * math.sin(yaw), z + 0.12 * s), 0.035 * s, 0.08 * s,
              'gd_sack', G, verts=6, rot=(0, math.pi / 2, yaw))
    shade(t, scale(c, 0.7))


def pail(x, y, seed, water=True, z=0.0):
    o = C.cyl((x, y, z + 0.13), 0.12, 0.26, 'timber_dark', G, verts=12, r_top=0.145)
    wood(o, dark=True)
    for zz, r in ((0.05, 0.128), (0.21, 0.143)):
        metal(C.cyl((x, y, z + zz), r, 0.025, 'gd_metal', G, verts=12))
    if water:
        shade(C.cyl((x, y, z + 0.225), 0.13, 0.02, 'water', G, verts=12), WATER)
    beam((x - 0.14, y, z + 0.25), (x, y + 0.02, z + 0.38), 0.012, 'gd_metal')
    beam((x, y + 0.02, z + 0.38), (x + 0.14, y, z + 0.25), 0.012, 'gd_metal')


def coil(x, y):
    for k, z in enumerate((0.03, 0.08, 0.125)):
        o = C.torus((x + 0.012 * k, y - 0.01 * k, z), 0.14 - 0.012 * k, 0.03, 'gd_rope', G, maj=14, mn=5)
        shade(o, ROPE if k % 2 else scale(ROPE, 0.85))
    beam((x + 0.12, y, 0.14), (x + 0.32, y - 0.12, 0.02), 0.028, 'gd_rope')


def shovel(x, y, yaw, z0=0.1):
    """A shovel stuck in the ground, its handle leaning back."""
    c, s = math.cos(yaw), math.sin(yaw)
    metal(C.box((x, y, z0), (0.2, 0.03, 0.26), 'gd_metal', G, rot=(0.25, 0, yaw)))
    top = (x - 0.34 * s, y + 0.34 * c, z0 + 0.88)
    beam((x - 0.02 * s, y + 0.02 * c, z0 + 0.08), top, 0.035, 'timber')
    plank(top[0], top[1], top[2], 0.16, 0.035, 0.035, yaw=yaw, dark=True)


def pick(x, y, yaw):
    """A pick lying on the ground: a handle and a curved iron head."""
    f = Frame(x, y, yaw)
    beam(f.p(-0.38, 0, 0.03), f.p(0.36, 0, 0.05), 0.04, 'timber')
    hx = 0.36
    beam(f.p(hx, -0.26, 0.02), f.p(hx, -0.02, 0.07), 0.035, 'gd_metal')
    beam(f.p(hx, 0.02, 0.07), f.p(hx, 0.26, 0.02), 0.035, 'gd_metal')
    metal(C.box(f.p(hx, 0, 0.065), (0.07, 0.07, 0.06), 'gd_metal', G, rot=(0, 0, yaw)))


# ---------------------------------------------------------------- the sluice boxes

def box_lips(cx):
    return [(cx + LIP[0], cx + LIP[1]), (cx - LIP[1], cx - LIP[0])]


def check_ripples(cx):
    """The strips of a box form a chain at RIPPLE_STEP between two hidden points: the first strip at rest
    (cx + RIPPLE_STEP) and the last strip at the end of the loop (cx - RIPPLE_STEP) must sit under a lip, with a margin."""
    margin = STRIP_HALF + 0.06
    for x in (cx + RIPPLE_STEP, cx - RIPPLE_STEP):
        if not any(a <= x - margin and x + margin <= b for a, b in box_lips(cx)):
            raise RuntimeError('gold: a ripple end at x %.3f is not under a lip' % x)


def sluice(cx, zw, ripples, last=False):
    """One sluice box at centre cx with water at zw, on two bents. Adds its two ripple strips to `ripples`."""
    x0, x1 = cx + BOX_X0, cx + BOX_X1
    L = x1 - x0
    xm = (x0 + x1) / 2
    hw = INNER / 2
    zf = zw - 0.06                      # floor top
    # floor and runners
    plank(xm, Y0, zf - 0.02, L, INNER + 0.1, 0.04, dark=True, wet=True)
    for v in (-0.26, 0.26):
        plank(xm, Y0 + v, zf - 0.065, L - 0.04, 0.07, 0.05, dark=True, wet=True)
    # side boards: two planks a side, battens outside, a cap rail
    for sv in (-1, 1):
        y = Y0 + sv * (hw + 0.025)
        plank(xm, y, zw - 0.05, L, 0.05, 0.1, wet=True)
        plank(xm, y, zw + 0.05, L, 0.05, 0.1, dark=rr.random() < 0.3, wet=True)
        plank(xm, y + sv * 0.01, zw + 0.115, L + 0.04, 0.08, 0.03, dark=True, wet=True)
        for bx in (x0 + 0.12, cx + 0.05, x1 - 0.1):
            plank(bx, y + sv * 0.035, zw - 0.0, 0.05, 0.02, 0.26, dark=True, wet=True)
    # head end board (the spill from above lands just inside it)
    plank(x1 - 0.025, Y0, zw - 0.0, 0.05, INNER + 0.1, 0.2, wet=True)
    # riffle bars with iron caps
    for dx in RIFFLES:
        plank(cx + dx, Y0, zf + 0.035, 0.045, INNER, 0.07, dark=True)
        metal(C.box((cx + dx - 0.006, Y0, zw + 0.019), (0.055, INNER, 0.012), 'gd_metal', G))
    # the water: a strip grid, foam just downstream of each riffle and where the spill lands
    nx = 18
    face, cols = [], []
    for i in range(nx + 1):
        x = x0 + 0.01 + (L - 0.05) * i / nx
        row, crow = [], []
        for v in (-hw + 0.005, 0.0, hw - 0.005):
            row.append((x, Y0 + v, zw))
            f = 0.0
            for dx in RIFFLES:
                d = (cx + dx) - x
                if 0.0 <= d < 0.1:
                    f = max(f, 0.7 * (1 - d / 0.1))
            f = max(f, 1 - C.smoothstep(0.03, 0.16, abs(x - (cx + LAND))))
            f = max(f, 0.5 * (1 - C.smoothstep(0.0, 0.12, x - x0)))
            f *= 0.8 + 0.2 * n2(x, v, 9.0, 3)
            crow.append(mix(WATER, FOAM, f))
        face.append(row)
        cols.append(crow)
    slab(face, 0.02, 'water', cols, 'box water')
    # spreader lips over both ends: they hide the ripple strips' ends
    for a, b in box_lips(cx):
        plank((a + b) / 2, Y0, zw + 0.0925, b - a, INNER, 0.095, dark=False)
    check_ripples(cx)
    for dx in (0.0, RIPPLE_STEP):
        ripples.append(C.box((cx + dx, Y0, zw + 0.036), (2 * STRIP_HALF, 0.6, 0.012), 'gd_foam', G))
    # two bents, longitudinal braces, wet stains under the spill
    zt = zf - 0.09
    bents = (cx - 0.42, cx + 0.56)
    for bx in bents:
        for sv in (-1, 1):
            beam((bx, Y0 + sv * 0.43, -0.04), (bx, Y0 + sv * 0.43, zt), 0.08 if zw > 1 else 0.07, wet=True)
        plank(bx, Y0, zt - 0.03, 0.08, 0.98, 0.07, dark=True, wet=True)            # cap beam
        plank(bx, Y0, 0.04, 0.12, 1.02, 0.07, dark=True)                           # sill
        if zt > 0.5:
            plank(bx, Y0, zt * 0.45, 0.06, 0.92, 0.06, dark=True, wet=True)        # tie
            beam((bx, Y0 - 0.4, 0.1), (bx, Y0 + 0.4, zt * 0.45 - 0.03), 0.045, 'timber_dark', wet=True)
    for sv in (-1, 1):
        y = Y0 + sv * 0.47
        beam((bents[0], y, 0.12), (bents[1], y, zt - 0.08), 0.045, 'timber_dark', wet=True)
    # the outlet: a short spout board under the water at the outlet, and the spill to the box (or pool) below
    plank(x0 - 0.04, Y0, zf - 0.02, 0.1, INNER * 0.75, 0.035, dark=True, wet=True)
    # wet streaks on the camera side: down the head end where the spill from above lands, down the outlet corner
    # and the outlet bent's front leg
    yf = Y0 - hw - 0.054
    for dx, ln in ((-0.05, 0.2), (-0.14, 0.15), (-0.23, 0.09), (-0.3, 0.05)):
        streak(x1 + dx, yf, zw + 0.12, ln)
    for dx, ln in ((0.04, 0.24), (0.18, 0.16), (0.25, 0.08)):
        streak(x0 + dx, yf, zw + 0.12, ln)
    streak(bents[0] + 0.01, Y0 - 0.43 - 0.044, zt, min(0.5, zt * 0.6), w=0.05)


def streak(x, y, ztop, length, w=0.035):
    """A dark wet stain running down a camera-facing timber face (y is the face), proud of it by a hair."""
    o = C.box((x, y - 0.004, ztop - length / 2), (w, 0.008, length), 'timber_dark', G)
    return shade(o, WET)


def spill(xa, za, xb, zb, y=Y0, w=0.4, name='spill'):
    """A slanted sheet of falling water from (xa, za) down to (xb, zb), its up face foaming."""
    n = 5
    face, cols = [], []
    for i in range(n + 1):
        t = i / n
        x = xa + (xb - xa) * t
        z = za + (zb - za) * t * t
        row, crow = [], []
        for k, v in enumerate((-w / 2, -w / 3, -w / 6, 0.0, w / 6, w / 3, w / 2)):
            row.append((x, y + v * (1 + 0.12 * t), z))
            streak = 0.3 if k % 2 else 0.0
            crow.append(mix(WATER_DEEP, FOAM, streak + 0.35 * t * t + 0.08 * n2(x, v, 11, 5)))
        face.append(row)
        cols.append(crow)
    SPILLS.append(((xa + xb) / 2, y))
    return slab(face, 0.03, 'water', cols, name)


# ---------------------------------------------------------------- the flume

def flume_frame():
    """Unit vector from the flume's end over the first box toward the head box, its left normal, the end point and
    the span to the head box."""
    lx, ly = LANDING
    hx, hy = HEAD_C
    dx, dy = hx - lx, hy - ly
    L = math.hypot(dx, dy)
    d = (dx / L, dy / L)
    nrm = (-d[1], d[0])
    F = (lx + d[0] * 0.3, ly + d[1] * 0.3)
    return d, nrm, F, L - 0.3 - 0.17


def flume():
    d, nrm, F, span = flume_frame()
    yaw = math.atan2(d[1], d[0])
    pitch = math.atan2(FLUME_Z_HEAD - FLUME_Z_END, span)

    def fp(s, v=0.0, h=0.0):
        return (F[0] + d[0] * s + nrm[0] * v, F[1] + d[1] * s + nrm[1] * v,
                FLUME_Z_END + (FLUME_Z_HEAD - FLUME_Z_END) * s / span + h)

    def fslab(s, v, h, along, across, thick, mkey='timber', dark=False, wet=False):
        o = C.box(fp(s, v, h), (along, across, thick), mkey, G, rot=(0, -pitch, yaw))
        if mkey in ('timber', 'timber_dark'):
            wood(o, dark=dark, wet=wet)
        elif mkey == 'gd_metal':
            metal(o)
        return o

    # trough: floor, two side boards, battens, a cap at the end
    W = 0.36
    fslab(span / 2, 0, -0.07, span + 0.04, W + 0.1, 0.04, dark=True)
    for sv in (-1, 1):
        fslab(span / 2, sv * (W / 2 + 0.025), 0.02, span + 0.04, 0.05, 0.22)
        fslab(span / 2, sv * (W / 2 + 0.03), 0.14, span + 0.08, 0.08, 0.03, dark=True)
        s = 0.15
        while s < span - 0.05:
            fslab(s, sv * (W / 2 + 0.06), 0.0, 0.05, 0.02, 0.28, dark=True)
            s += 0.38
    # water in the trough
    n = 8
    face, cols = [], []
    for i in range(n + 1):
        s = -0.02 + (span + 0.02) * i / n
        face.append([fp(s, v, 0.0) for v in (-W / 2 + 0.005, 0.0, W / 2 - 0.005)])
        cols.append([mix(WATER, FOAM, 0.15 + 0.2 * n2(s, v, 5, 2)) for v in (-1, 0, 1)])
    slab(face, 0.02, 'water', cols, 'flume water')
    # the chute from the end down into the first box
    lx, ly = LANDING
    ex, ey, ez = fp(-0.02)
    n = 5
    face, cols = [], []
    for i in range(n + 1):
        t = i / n
        x, y = ex + (lx - ex) * t, ey + (ly - ey) * t
        z = ez + (BOX_ZW[0] + 0.01 - ez) * t * t
        face.append([(x + nrm[0] * v, y + nrm[1] * v, z) for v in (-0.17, -0.09, 0.0, 0.09, 0.17)])
        cols.append([mix(WATER_DEEP, FOAM, (0.3 if k % 2 else 0.0) + 0.35 * t * t) for k in range(5)])
    slab(face, 0.03, 'water', cols, 'flume chute')
    SPILLS.append(((ex + lx) / 2, (ey + ly) / 2))
    # a short spout board under the start of the fall
    fslab(-0.06, 0, -0.07, 0.1, W, 0.035, dark=True, wet=True)

    # a trestle line: four bents 0.5 apart, each with splayed legs, a cap and a mid tie, a diagonal brace, a sill
    bents = (0.1, 0.6, 1.1, 1.6)
    for k, s in enumerate(bents):
        top = fp(s)[2] - 0.11
        for sv in (-1, 1):
            a = fp(s, sv * 0.55)
            b = fp(s, sv * 0.25)
            beam((a[0], a[1], -0.04), (b[0], b[1], top), 0.1, 'timber')
        c = fp(s)
        for zz, half in ((top - 0.02, 0.36), (top * 0.45, 0.45)):
            o = C.box((c[0], c[1], zz), (0.07, 2 * half + 0.1, 0.07), 'timber_dark', G, rot=(0, 0, yaw))
            wood(o, dark=True)
        o = C.box((c[0], c[1], 0.04), (0.13, 1.25, 0.07), 'timber_dark', G, rot=(0, 0, yaw))
        wood(o, dark=True)
        sv = 1 if k % 2 else -1
        p0, p1 = fp(s, sv * 0.5), fp(s, -sv * 0.3)
        beam((p0[0], p0[1], 0.1), (p1[0], p1[1], top - 0.06), 0.045, 'timber_dark')
    # longitudinal braces between neighbouring bents, alternating, on both sides
    for k in range(len(bents) - 1):
        for sv in (-1, 1):
            lo, hi = (bents[k], bents[k + 1]) if (k + (sv > 0)) % 2 else (bents[k + 1], bents[k])
            p0, p1 = fp(lo, sv * 0.42), fp(hi, sv * 0.33)
            beam((p0[0], p0[1], 0.3), (p1[0], p1[1], p1[2] - 0.55), 0.045, 'timber_dark')

    # the inlet box at the river end: plank walls on the last bent and two end posts, water, and the gate in the
    # far end wall, raised a little in its guides, with a lifting handle
    hs = span + 0.17
    hc = fp(hs)
    zw = FLUME_Z_HEAD + 0.01
    hf = Frame(hc[0], hc[1], yaw)
    HL, HW = 0.34, 0.56
    zb = zw - 0.26
    for sv in (-1, 1):
        p = hf.p(HL / 2 + 0.02, sv * (HW / 2 + 0.04))
        beam((p[0], p[1], -0.04), (p[0], p[1], zw + 0.32), 0.09, 'timber')
        q = hf.p(HL / 2 - 0.42, sv * (HW / 2 + 0.06))
        beam((q[0], q[1], -0.02), (p[0], p[1], 0.9), 0.05, 'timber_dark')             # raking shore
    p0, p1 = hf.p(HL / 2 + 0.02, -HW / 2 - 0.06, 0.95), hf.p(HL / 2 + 0.02, HW / 2 + 0.06, 0.95)
    beam(p0, p1, 0.06, 'timber_dark')
    plank(*hf.p(0, 0, zb - 0.02), HL + 0.1, HW + 0.1, 0.05, yaw=yaw, dark=True)
    for sv in (-1, 1):
        for k, zz in enumerate((zb + 0.07, zb + 0.18, zb + 0.29)):
            plank(*hf.p(0, sv * (HW / 2 + 0.02), zz), HL + 0.06, 0.04, 0.11, yaw=yaw, dark=k == 1)
        plank(*hf.p(0, sv * (HW / 2 + 0.06), zb + 0.18), 0.05, 0.02, 0.38, yaw=yaw, dark=True)
    o = C.box(hf.p(-0.02, 0, zw), (HL - 0.02, HW, 0.02), 'water', G, rot=(0, 0, yaw))
    paint(o, lambda a, b: mix(WATER, FOAM, 0.15))
    gx = HL / 2 + 0.01
    for sv in (-1, 1):
        plank(*hf.p(gx, sv * 0.2, zb + 0.3), 0.05, 0.05, 0.62, yaw=yaw, dark=True)
    plank(*hf.p(gx, 0, zb + 0.3), 0.035, 0.36, 0.34, yaw=yaw)
    beam(hf.p(gx, 0, zb + 0.47), hf.p(gx, 0, zb + 0.78), 0.03, 'gd_metal')
    beam(hf.p(gx, -0.1, zb + 0.78), hf.p(gx, 0.1, zb + 0.78), 0.035, 'timber_dark')
    plank(*hf.p(gx, 0, zb + 0.63), 0.06, 0.48, 0.05, yaw=yaw, dark=True)
    return fp, yaw


# ---------------------------------------------------------------- the pool

def pool():
    """The settling pool: water behind a raised dark wet rim, river stones on the rim, a gravel bar, an outflow
    with a plank weir."""
    px, py = POOL
    rx, ry = POOL_R
    S = 18

    def wob(a, k):
        return 1 + 0.07 * n2(math.cos(a) * 1.5, math.sin(a) * 1.5, 1.0, 31 + k)
    # water
    verts, vc = [(px, py, 0.04)], [WATER_DEEP]
    rings = (0.5, 0.82, 1.03)
    for k, f in enumerate(rings):
        for i in range(S):
            a = 2 * math.pi * i / S
            w = wob(a, 0)
            verts.append((px + rx * f * w * math.cos(a), py + ry * f * w * math.sin(a), 0.04))
            vc.append(mix(WATER_DEEP, WATER_EDGE, (f - 0.4) / 0.6 + 0.15 * n2(a, k, 2, 3)))
    faces = [((0, 1 + i, 1 + (i + 1) % S), (0, 0, 1)) for i in range(S)]
    for k in range(len(rings) - 1):
        for i in range(S):
            a0, b0 = 1 + k * S + i, 1 + k * S + (i + 1) % S
            faces.append(((a0, b0, b0 + S, a0 + S), (0, 0, 1)))
    colmesh('pool water', verts, faces, 'water', vc)
    # the rim: from under the water edge up over a low wet crest and down into the skirt
    prof = [(0.97, 0.025, MUD), (1.1, 0.085, DAMP), (1.26, 0.07, mix(DAMP, OCHRE_DARK, 0.5)), (1.48, 0.0, OCHRE)]
    verts, vc = [], []
    for k, (f, z, c) in enumerate(prof):
        for i in range(S * 2):
            a = 2 * math.pi * i / (S * 2)
            w = wob(a, 0) if k == 0 else wob(a, 0) * (1 + 0.06 * n2(math.cos(a) * 3, math.sin(a) * 3, 1, 40 + k))
            x, y = inside(px + rx * f * w * math.cos(a), py + ry * f * w * math.sin(a))
            verts.append((x, y, z + 0.008 * n2(x, y, 6, 2)))
            vc.append(mix(c, scale(c, 0.8), 0.5 + 0.5 * n2(x, y, 4, 9)))
    faces = []
    for k in range(len(prof) - 1):
        for i in range(S * 2):
            a0, b0 = k * S * 2 + i, k * S * 2 + (i + 1) % (S * 2)
            faces.append(((a0, b0, b0 + S * 2, a0 + S * 2), (0, 0, 1)))
    colmesh('pool rim', verts, faces, 'gd_earth', vc)
    # river stones on the rim, ochre and grey, large and small; leave the inflow and the outflow open
    for i in range(17):
        a = 2 * math.pi * (i + 0.3 * n2(i, 0, 1, 4)) / 17
        if abs(math.atan2(math.sin(a - 0.0), math.cos(a - 0.0))) < 0.3:     # the spill from the last box
            continue
        if abs(math.atan2(math.sin(a - 2.3), math.cos(a - 2.3))) < 0.32:     # the outflow
            continue
        f = 1.17 + 0.05 * n2(i, 1, 1, 5)
        x, y = inside(px + rx * f * math.cos(a), py + ry * f * math.sin(a), 3.75)
        r = 0.1 + 0.1 * (0.5 + 0.5 * n2(i, 2, 1.7, 6))
        col = (GREY, OCHRE_DARK, (0.4, 0.37, 0.33), mix(OCHRE, GREY, 0.5))[i % 4]
        stone(x, y, r, 300 + i, col, z=0.03)
    # a gravel bar running into the water at the front left
    facet_heap(px - 0.22, py - 0.3, 0.22, 0.075, 77, cols=(GRAVEL, OCHRE_PALE, GREY, GRAVEL), n=8,
               stretch=(1.6, 0.6), yaw=-0.5)
    for k in range(5):
        stone(px - 0.36 + 0.09 * k, py - 0.34 + 0.05 * math.sin(k * 2.1), 0.035, 330 + k, (GRAVEL, GREY)[k % 2],
              z=0.03)
    # the outflow toward the back left: a narrow run of water with a plank weir and stones on its banks
    a = 2.3
    sx, sy = px + rx * 1.0 * math.cos(a), py + ry * 1.0 * math.sin(a)
    ex, ey = -3.3, 1.86
    L = math.hypot(ex - sx, ey - sy)
    t = ((ex - sx) / L, (ey - sy) / L)
    side = (-t[1], t[0])
    n = 6
    face, cols = [], []
    for i in range(n + 1):
        f = i / n
        wdt = 0.11 * (1 - 0.4 * f)
        cxx = sx + t[0] * L * f + side[0] * 0.04 * math.sin(f * 4)
        cyy = sy + t[1] * L * f + side[1] * 0.04 * math.sin(f * 4)
        face.append([(cxx + side[0] * v, cyy + side[1] * v, 0.04 - 0.012 * f) for v in (-wdt, 0, wdt)])
        cols.append([mix(WATER_EDGE, MUD, 0.2 + 0.4 * f) for _ in range(3)])
    slab(face, 0.02, 'water', cols, 'outflow')
    yaw = math.atan2(t[1], t[0])
    wx, wy = sx + t[0] * 0.12, sy + t[1] * 0.12
    plank(wx, wy, 0.06, 0.05, 0.34, 0.07, yaw=yaw, dark=True, wet=True)
    for sv in (-1, 1):
        beam((wx + side[0] * sv * 0.17, wy + side[1] * sv * 0.17, -0.03),
             (wx + side[0] * sv * 0.17, wy + side[1] * sv * 0.17, 0.16), 0.05, 'timber_dark', wet=True)
    for k in range(6):
        f = 0.3 + 0.12 * k
        sv = 1 if k % 2 else -1
        stone(sx + t[0] * L * f + side[0] * sv * 0.17, sy + t[1] * L * f + side[1] * sv * 0.17,
              0.05 + 0.02 * (k % 3), 340 + k, (GREY, OCHRE_DARK, (0.4, 0.37, 0.33))[k % 3], z=0.0)
    SPILLS.append((wx, wy))
    return (sx, sy, ex, ey)


# ---------------------------------------------------------------- props

def rocker(x, y, yaw):
    """A rocker box: a cradle on two curved rockers, a hopper with a screen on top, a handle at the back."""
    f = Frame(x, y, yaw)
    for v in (-0.2, 0.2):                                       # rockers
        pts = [f.p(u, v, 0.025 + 0.11 * (u / 0.42) ** 2) for u in (-0.42, -0.28, -0.14, 0.0, 0.14, 0.28, 0.42)]
        o = C.sweep(pts, [(0, 0, 1)] * len(pts), 0.05, 0.08, 'timber_dark', G, 'rocker')
        wood(o, dark=True)
    plank(*f.p(0, 0, 0.12), 0.6, 0.46, 0.05, yaw=yaw, dark=True)                     # bed plank
    tilt = 0.08
    plank(*f.p(-0.02, 0, 0.2), 0.78, 0.4, 0.03, yaw=yaw, tilt=(0, tilt, 0))          # cradle floor, down to the front
    for sv in (-1, 1):
        plank(*f.p(-0.02, sv * 0.2, 0.3), 0.8, 0.03, 0.22, yaw=yaw)
        plank(*f.p(-0.02, sv * 0.22, 0.42), 0.84, 0.05, 0.03, yaw=yaw, dark=True)
    plank(*f.p(0.39, 0, 0.3), 0.03, 0.42, 0.24, yaw=yaw, dark=True)                  # back board
    for u in (-0.28, -0.12):                                                          # cleats inside
        plank(*f.p(u, 0, 0.22 + tilt * u), 0.03, 0.36, 0.035, yaw=yaw, dark=True)
    o = C.box(f.p(-0.2, 0, 0.225), (0.38, 0.36, 0.012), 'water', G, rot=(0, tilt, yaw))
    paint(o, lambda a, b: mix(WATER, MUD, 0.45))
    # hopper over the back half with a screen of iron bars, gravel on it
    hu = 0.15
    for sv in (-1, 1):
        plank(*f.p(hu, sv * 0.2, 0.52), 0.42, 0.03, 0.14, yaw=yaw)
    for su in (-1, 1):
        plank(*f.p(hu + su * 0.2, 0, 0.52), 0.03, 0.42, 0.14, yaw=yaw, dark=True)
    for k in range(6):
        metal(C.box(f.p(hu - 0.15 + 0.06 * k, 0, 0.455), (0.012, 0.4, 0.012), 'gd_metal', G, rot=(0, 0, yaw)))
    facet_heap(*f.p(hu + 0.02, 0)[:2], 0.15, 0.08, 91, n=8)
    for o in C.PARTS[-1:]:
        o.location.z += 0.47
    # handle: a post at the back with a grip
    beam(f.p(0.42, 0, 0.3), f.p(0.46, 0, 0.92), 0.05, 'timber')
    beam(f.p(0.46, -0.12, 0.92), f.p(0.46, 0.12, 0.92), 0.04, 'timber_dark')
    # a dipper resting on the hopper
    o = C.cyl(f.p(0.05, 0.3, 0.62), 0.07, 0.08, 'gd_metal', G, verts=10, r_top=0.08)
    metal(o)
    beam(f.p(0.05, 0.3, 0.64), f.p(0.45, 0.3, 0.7), 0.025, 'timber')
    # what runs out at the front: a damp spill of fine mud
    facet_heap(*f.p(-0.58, 0)[:2], 0.17, 0.035, 93, cols=(DAMP, MUD, OCHRE_DARK, DAMP), n=7, stretch=(1.0, 1.3),
               yaw=yaw)
    SPILLS.append(f.p(-0.5, 0)[:2])


def sieve(f):
    """A sieve frame leaning back on two props: a timber frame with an iron mesh, fine gravel in front."""
    lean = 1.1
    L = 1.0

    def sp(u, t):
        return f.p(u, -0.1 + t * L * math.cos(lean), t * L * math.sin(lean))
    for u in (-0.4, 0.4):
        beam(sp(u, -0.02), sp(u, 1.0), 0.07, 'timber')
    for t in (0.04, 0.96):
        beam(sp(-0.45, t), sp(0.45, t), 0.06, 'timber', dark=True)
    for k in range(6):
        u = -0.3 + k * 0.12
        beam(sp(u, 0.04), sp(u, 0.96), 0.012, 'gd_metal')
    for k in range(6):
        t = 0.12 + k * 0.14
        beam(sp(-0.38, t), sp(0.38, t), 0.011, 'gd_metal')
    for u in (-0.36, 0.36):
        top = sp(u, 0.85)
        foot = f.p(u * 1.05, 0.45, -0.03)
        beam(foot, top, 0.06, 'timber_dark')


def barrow(x, y, yaw):
    f = Frame(x, y, yaw)
    plank(*f.p(0.0, 0.0, 0.3), 0.52, 0.42, 0.03, yaw=yaw)
    for v in (-0.21, 0.21):
        plank(*f.p(0.0, v, 0.38), 0.56, 0.03, 0.16, yaw=yaw)
    plank(*f.p(-0.27, 0.0, 0.38), 0.03, 0.44, 0.16, yaw=yaw)
    plank(*f.p(0.29, 0.0, 0.39), 0.03, 0.44, 0.17, yaw=yaw)
    for v in (-0.18, 0.18):
        beam(f.p(-0.15, v, 0.29), f.p(-0.72, v * 1.15, 0.44), 0.04, 'timber_dark')
        beam(f.p(-0.2, v, 0.29), f.p(-0.24, v, -0.02), 0.035, 'timber_dark')
        beam(f.p(0.2, v, 0.29), f.p(0.42, v * 0.4, 0.14), 0.035, 'timber_dark')
    w = C.cyl(f.p(0.42, 0.0, 0.14), 0.14, 0.05, 'timber_dark', G, verts=12, rot=(math.pi / 2, 0, yaw))
    wood(w, dark=True)
    metal(C.cyl(f.p(0.42, 0.0, 0.14), 0.145, 0.035, 'gd_metal', G, verts=12, rot=(math.pi / 2, 0, yaw)))
    facet_heap(*f.p(0.01, 0.0)[:2], 0.25, 0.14, 81, n=8, stretch=(1.1, 0.8), yaw=yaw)
    C.PARTS[-1].location.z += 0.31


def table(x, y, yaw):
    """A weighing table: a plank top on braced legs, a brass balance, a pan and a pouch on it."""
    f = Frame(x, y, yaw)
    for k, v in enumerate((-0.16, 0.0, 0.16)):
        plank(*f.p(0, v, 0.68), 0.86, 0.15, 0.04, yaw=yaw, dark=k == 1)
    for su in (-1, 1):
        for sv in (-1, 1):
            beam(f.p(su * 0.36, sv * 0.17, -0.03), f.p(su * 0.36, sv * 0.17, 0.66), 0.06, 'timber_dark')
        plank(*f.p(su * 0.36, 0, 0.2), 0.04, 0.38, 0.05, yaw=yaw, dark=True)
    plank(*f.p(0, 0, 0.2), 0.72, 0.04, 0.05, yaw=yaw, dark=True)
    # the balance: base, post, beam, two hanging scale pans
    bx = 0.18
    C.box(f.p(bx, 0.02, 0.72), (0.16, 0.12, 0.03), 'gd_brass', G, rot=(0, 0, yaw))
    C.cyl(f.p(bx, 0.02, 0.88), 0.014, 0.32, 'gd_brass', G, verts=8)
    beam(f.p(bx - 0.2, 0.02, 1.03), f.p(bx + 0.2, 0.02, 1.05), 0.018, 'gd_brass')
    C.box(f.p(bx, 0.02, 1.06), (0.03, 0.03, 0.06), 'gd_brass', G, rot=(0, 0, yaw))
    for su, zz in ((-1, 0.8), (1, 0.82)):
        cxp = f.p(bx + su * 0.2, 0.02)
        for dv in (-0.05, 0.05):
            beam((cxp[0] - f.s * dv, cxp[1] + f.c * dv, zz + 0.01), (cxp[0], cxp[1], 1.03 + 0.01 * su), 0.006,
                 'gd_metal')
        C.cyl((cxp[0], cxp[1], zz), 0.07, 0.015, 'gd_brass', G, verts=10, r_top=0.08)
    fleck(*f.p(bx + 0.2, 0.03)[:2], 0.84, 5)
    fleck(*f.p(bx + 0.19, 0.0)[:2], 0.842, 6)
    # a pan with the day's flecks, a leather pouch, a small tin
    pan(*f.p(-0.2, 0.02)[:2], z=0.7, rot=(0, 0, 0.3), fill=True, seed=21)
    sack(*f.p(-0.02, -0.12)[:2], yaw + 0.4, 23, z=0.71, s=0.35)
    o = C.cyl(f.p(0.02, 0.12, 0.74), 0.045, 0.06, 'gd_metal', G, verts=8)
    metal(o)


def yoke(x, y, yaw):
    """A shoulder yoke lying across two pails of water, ropes hanging from its ends to the bails."""
    f = Frame(x, y, yaw)
    for u in (-0.4, 0.4):
        pail(*f.p(u, 0)[:2], 400 + int(u * 10))
    pts = [f.p(u, 0.02, 0.4 + 0.05 * math.cos(u / 0.55 * math.pi / 2)) for u in (-0.55, -0.3, 0.0, 0.3, 0.55)]
    o = C.sweep(pts, [(0, 0, 1)] * len(pts), 0.05, 0.04, 'timber', G, 'yoke')
    wood(o)
    for u in (-0.52, 0.52):
        beam(f.p(u, 0.02, 0.41), f.p(u * 0.78, 0.02, 0.38), 0.016, 'gd_rope')


def plank_stack(x, y, yaw):
    f = Frame(x, y, yaw)
    for v in (-0.3, 0.3):
        plank(*f.p(0, v, 0.04), 0.12, 0.12, 0.08, yaw=yaw, dark=True)
    for k, (dv, layer) in enumerate(((-0.24, 0), (-0.08, 0), (0.08, 0), (0.24, 0), (-0.16, 1), (0.02, 1), (0.18, 1))):
        plank(*f.p(0.03 * rr.uniform(-1, 1), dv, 0.1 + 0.045 * layer), 0.95 + 0.1 * rr.random(), 0.14, 0.04,
              yaw=yaw + 1.5708 + rr.uniform(-0.05, 0.05), dark=rr.random() < 0.3)


def lantern(px, py, ax, ay, h=1.9):
    """A lantern on a timber post: a braced arm toward (ax, ay), the lamp hanging under it."""
    beam((px, py, -0.04), (px, py, h), 0.13, 'timber_dark')
    plank(px, py, h + 0.03, 0.17, 0.17, 0.05, dark=False)
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lx, ly = px + ax * 0.42, py + ay * 0.42
    beam((lx, ly, h - 0.1), (lx, ly, h - 0.15), 0.015, 'gd_metal')
    C.box((lx, ly, h - 0.3), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    C.box((lx, ly, h - 0.14), (0.26, 0.26, 0.05), 'gd_brass', G, rot=(0, 0, yaw))
    metal(C.box((lx, ly, h - 0.45), (0.22, 0.22, 0.04), 'gd_metal', G, rot=(0, 0, yaw)))
    return lx, ly, h - 0.3


# ---------------------------------------------------------------- the skirt

def seg_dist(x, y, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - ax - t * dx, y - ay - t * dy)


def skirt(outflow, rocker_at):
    """A ragged, low skirt of ochre earth over the site: its noisy edge thins to the terrain colour and sinks into the
    ground. Damp and dark near the pool, the outflow, under the cascade and in front of the rocker."""
    def mask(x, y):
        m = 3.55 - math.hypot(x * 0.98, y) + 0.36 * n2(x, y, 0.9, 7) + 0.14 * n2(x, y, 2.7, 9)
        return min(m, 3.9 - math.hypot(x, y))

    g = 0.27
    n = int(4.1 / g) + 1
    idx, verts, cols, faces = {}, [], [], []
    M = {}

    def m_at(i, j):
        if (i, j) not in M:
            M[(i, j)] = mask(i * g, j * g)
        return M[(i, j)]
    sx, sy, ex, ey = outflow

    def vid(i, j):
        if (i, j) not in idx:
            x, y = i * g, j * g
            m = m_at(i, j)
            jx, jy = 0.06 * n2(x, y, 2.3, 11), 0.06 * n2(x, y, 2.3, 13)
            px, py = inside(x + jx, y + jy, 3.95)
            if m > 0:
                # the lantern glow pools are a plane 0.03 above the ground: stay under it everywhere
                z = 0.005 + 0.013 * C.smoothstep(0.0, 0.5, m) + 0.003 * n2(px, py, 6.0, 3)
                t = C.smoothstep(0.0, 0.5, m)
                c = mix(OCHRE, OCHRE_PALE, 0.2 + 0.3 * n2(px, py, 1.4, 21))
                c = mix(c, OCHRE_DARK, 0.5 * C.smoothstep(0.2, 0.55, n2(px, py, 2.2, 23)))
                pd = math.hypot((px - POOL[0]) / (POOL_R[0] * 1.5), (py - POOL[1]) / (POOL_R[1] * 1.5))
                damp = 1 - C.smoothstep(0.9, 1.6, pd)
                damp = max(damp, 1 - C.smoothstep(0.1, 0.4, seg_dist(px, py, sx, sy, ex, ey)))
                damp = max(damp, 0.55 * (1 - C.smoothstep(0.2, 0.6, seg_dist(px, py, -2.3, Y0, 2.0, Y0))))
                damp = max(damp, 1 - C.smoothstep(0.15, 0.5, math.hypot(px - rocker_at[0], py - rocker_at[1])))
                damp *= 0.75 + 0.25 * n2(px, py, 3.0, 29)
                c = mix(c, DAMP, damp)
                c = mix(GROUND, c, t)
            else:
                z, c = -0.03, GROUND
            idx[(i, j)] = len(verts)
            verts.append((px, py, z))
            cols.append(c)
        return idx[(i, j)]
    for i in range(-n, n):
        for j in range(-n, n):
            if max(m_at(a, b) for a, b in ((i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1))) <= 0:
                continue
            faces.append(((vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)), (0, 0, 1)))
    return colmesh('skirt', verts, faces, 'gd_earth', cols)


def pebbles(count, seed):
    r = random.Random(seed)
    placed = 0
    tries = 0
    while placed < count and tries < count * 30:
        tries += 1
        a, d = r.uniform(0, 2 * math.pi), 3.6 * math.sqrt(r.random())
        x, y = d * math.cos(a), d * math.sin(a)
        s = r.uniform(0.03, 0.065)
        if not free(x, y, s + 0.05):
            continue
        col = r.choice((GREY, OCHRE_DARK, (0.42, 0.39, 0.35), GRAVEL, mix(OCHRE, GREY, 0.5)))
        stone(x, y, s, 500 + placed, col, segs=5, rings=3)
        placed += 1


# ---------------------------------------------------------------- checks

def check_parts():
    """Name the part that breaks the site contract, before build.py refuses the whole file."""
    import bpy
    bpy.context.view_layer.update()
    marks = sorted(SECTIONS)
    for i, o in enumerate(C.PARTS):
        label = '?'
        for start, lab in marks:
            if start <= i:
                label = lab
        mw = o.matrix_world
        for v in o.data.vertices:
            p = mw @ v.co
            if math.hypot(p.x, p.y) > 3.985:
                raise RuntimeError('gold: part %d (%s, after "%s") reaches %.3f' % (i, o.name, label, math.hypot(p.x, p.y)))
            for rect, what in ((YARD, 'yard'), (CRATE, 'crate space')):
                x0, x1, y0, y1 = rect
                if x0 <= p.x <= x1 and y0 <= p.y <= y1 and p.z > 0.1:
                    raise RuntimeError('gold: part %d (%s, after "%s") is %.3f high in the %s'
                                       % (i, o.name, label, p.z, what))


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('gd_earth', 'plaster', OCHRE)
    api.tint('gd_sack', 'plaster', BURLAP[0])
    api.tint('gd_fleck', 'plaster', FLECK)
    api.tint('gd_stone', 'rock', GREY)
    api.tint('gd_metal', 'rock', METAL[0])
    api.tint('gd_rope', 'timber', ROPE)
    api.tint('gd_brass', 'brass', PAN)
    api.tint('gd_foam', 'plaster', (0.83, 0.94, 0.98))

    # footprints of the big works first
    for k, cx in enumerate(BOX_CX):
        claim_rect((cx + BOX_X0 - 0.04, cx + BOX_X1 + 0.04, Y0 - 0.5, Y0 + 0.5), 'box %d' % k)
    claim(POOL[0] - 0.05, POOL[1], 0.5, 'pool')
    d, nrm, F, span = flume_frame()
    for k, s_ in enumerate((0.1, 0.6, 1.1, 1.6)):
        for sv in (-1, 1):
            claim(F[0] + d[0] * s_ + nrm[0] * sv * 0.55, F[1] + d[1] * s_ + nrm[1] * sv * 0.55, 0.12,
                  'flume bent %d foot %d' % (k, sv))
    claim(HEAD_C[0], HEAD_C[1], 0.24, 'inlet box')

    # the spills first, so the timber around them is painted wet
    for k in range(len(BOX_CX)):
        x0 = BOX_CX[k] + BOX_X0
        if k + 1 < len(BOX_CX):
            SPILLS.append((x0 - 0.1, Y0))
        else:
            SPILLS.append((x0 - 0.15, Y0))
    ripples = []
    section('sluices')
    for k, (cx, zw) in enumerate(zip(BOX_CX, BOX_ZW)):
        sluice(cx, zw, ripples)
        x0 = cx + BOX_X0
        if k + 1 < len(BOX_CX):
            spill(x0 - 0.01, zw - 0.005, BOX_CX[k + 1] + LAND, BOX_ZW[k + 1] + 0.012)
        else:
            spill(x0 - 0.01, zw - 0.005, x0 - 0.32, 0.05, w=0.46)
    api.mover('ripples', ripples, 'loop', (0, 0, 0), (-.50, 0, 0), 1.6)
    section('flume')
    fp, fyaw = flume()
    section('pool')
    outflow = pool()

    # the rocker box at the right front, a pail beside it
    RK = (2.62, -1.25)
    claim(RK[0], RK[1], 0.44, 'rocker')
    rocker(RK[0], RK[1], 2.6)
    claim(2.2, -1.8, 0.16, 'rocker pail')
    pail(2.2, -1.8, 410)
    rk_out = Frame(RK[0], RK[1], 2.6).p(-0.58, 0)

    # the wheelbarrow of gravel; a heap behind the flume
    claim(2.7, -2.1, 0.4, 'barrow')
    barrow(2.7, -2.1, 0.835)
    claim(3.2, 1.45, 0.32, 'heap right')
    facet_heap(3.2, 1.45, 0.32, 0.38, 11, n=9)

    # the weighing table, pans, sacks, the yoke with pails, the sieve, the rope, the pick
    claim(-0.95, -0.62, 0.5, 'table')
    table(-0.95, -0.62, 0.12)
    claim(-0.1, -0.88, 0.24, 'pan stack')
    pan(-0.1, -0.88, 0.0, rot=(0, 0, 0.2), fill=False)
    pan(-0.1, -0.88, 0.028, rot=(0, 0, 0.5), fill=False)
    pan(-0.08, -0.87, 0.056, rot=(0, 0, 0.9), fill=True, seed=31)
    claim(0.58, -0.9, 0.2, 'sack a')
    sack(0.58, -0.9, 0.5, 210)
    claim(1.0, -0.95, 0.19, 'sack b')
    sack(1.0, -0.95, 2.1, 211, lean=0.25, s=0.9)
    claim(3.4, -1.0, 0.17, 'sack c')
    sack(3.4, -1.0, 1.2, 212, s=0.8)
    claim(1.4, -0.3, 0.55, 'yoke')
    yoke(1.4, -0.3, -0.2)
    claim(0.3, -0.05, 0.45, 'sieve')
    sieve(Frame(0.3, -0.05, 0.05))
    facet_heap(0.3, -0.42, 0.17, 0.09, 55, cols=(GRAVEL, OCHRE_PALE, GRAVEL, OCHRE), n=8)
    claim(-1.45, 0.05, 0.18, 'coil')
    coil(-1.45, 0.05)
    claim(-1.95, -0.35, 0.32, 'pick')
    pick(-1.95, -0.35, 0.3)
    # a pan with gravel at the pool's edge, one leaning on the middle box's front leg
    claim(-2.25, 0.2, 0.2, 'pool pan')
    pan(-2.25, 0.2, 0.0, rot=(0.15, -0.1, 0.4), fill=True, seed=41)
    section('leaning pan')
    pan(BOX_CX[1] - 0.42, Y0 - 0.51, 0.2, rot=(1.25, 0, 0.05), fill=False)

    # faceted gravel heaps: tailings behind the boxes, one at the front left
    claim(-0.5, 2.45, 0.72, 'heap back')
    facet_heap(-0.5, 2.45, 0.72, 0.82, 3, n=11)
    shovel(-0.18, 2.02, 0.35, z0=0.22)
    claim(1.28, 2.42, 0.56, 'heap back right')
    facet_heap(1.28, 2.42, 0.56, 0.62, 5, n=10)
    claim(-2.28, 2.5, 0.42, 'heap back left')
    facet_heap(-2.28, 2.5, 0.42, 0.46, 7, n=9)
    claim(-2.55, -2.22, 0.32, 'heap front left')
    facet_heap(-2.55, -2.22, 0.32, 0.3, 9, n=9)
    claim(2.35, 2.25, 0.45, 'plank stack')
    plank_stack(2.35, 2.25, 0.5)

    # lanterns on posts: one by the pool, one by the rocker
    glows = []
    for k, (px, py, ax, ay) in enumerate(((-3.2, -0.49, 1.0, 0.0), (2.05, -0.72, -0.6, -0.8))):
        claim(px, py, 0.14, 'lantern %d' % k)
        glows.append(lantern(px, py, ax, ay))

    section('skirt')
    skirt(outflow, rk_out)
    section('pebbles')
    pebbles(18, 77)
    check_parts()
    for lx_, ly_, lz_ in glows:
        api.glow('lantern', round(lx_, 3), round(lz_, 3), round(-ly_, 3))
    api.crates(-2.77, 1.24)
