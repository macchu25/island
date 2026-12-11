"""Giếng khí tự nhiên (`well`): a natural gas well under three tethered lifting balloons.

A squat steel-blue wellhead stands on a two-step stone curb: a cast casing collar, a stack of bolted flanges with
brass bolts, a master valve with a handwheel to the front, a wing valve with its own handwheel on the outlet, a tree
cap and a pressure gauge with a brass rim on top. A timber tripod with a pulley block stands over it. From the wing
valve a round pipe with flanged joints runs on a stone block and a timber saddle, through a shut-off valve, to an
elbow that rises into the header of the filling stand: a timber cross arm on two A-frames and a middle post, three
filling nozzles with brass valves and tie rings where the balloons are tied, and a hose down to a coil on the ground.
The three balloons each have a load band, a short net, a neck ring and a knot, on a thick string.
State part `tanks` (lab): five gas bottles with valve caps, two straps and a manifold with a gauge and a valve at the
left, standing in a timber and steel rack that stays when the bottles are gone.
Props: a hand cart with two bottles and straps, a service bench with a spare valve and a spanner, a tool board
with wrenches, a rope coil, a hose coil, a crate of balloon cloth, deflated balloons folded on a bench, two piles of
ballast sandbags, a bucket, a lamp oil can, a stool, a pressure test stand, a warning sign without text, a stack of
pipe lengths, a windsock on a pole, two lanterns on posts. On the ground: a dark stained ring round the curb, pale
gravel patches, trench cover plates from the rack to the curb, and a few stones.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: plaster (steel, iron, cloth, rope, ground, sacks), timber, brass and glow:lantern in the static
node, plus STONE_KEY's slot for the curb and the stones; each balloon is plaster only; `tanks` is plaster only.
"""
import math
import random

from mathutils import Vector, noise

G = 'well'
R_SAFE = 3.88                           # footprints stay inside this radius (site r 4)
YARD = (-1.95, 1.95, -3.1, -1.3)        # the yard's standing area (Blender x0, x1, y0, y1): nothing above 0.1
CRATE = (-2.40, -0.90, 2.07, 2.97)      # the crate stack space (api.crates(-1.65, -2.52)): nothing above 0.1
CRATE_AT = (-1.65, -2.52)               # three.js x, z

W = (-0.5, 0.8)                         # the wellhead's axis
CURB = ((1.2, 0.13), (0.92, 0.26))      # (outer radius, top) of the lower and the upper step
PIPE_Y, PIPE_Z, PIPE_R = 0.8, 0.65, 0.065
STAND_X = 1.75
HEADER_Z = 1.05
TIE_Z = 1.33                            # the balloons' pivots: the tie rings on top of the nozzles
APEX_Z = 2.75                           # the tripod's apex
TRIPOD = (math.radians(90), math.radians(210), math.radians(330))   # its legs: two flank the front, one behind

# balloon: (centre x, y, z, period, colour); the strings tie at (STAND_X, y, TIE_Z)
BALLOONS = ((0.90, 0.30, 2.85, 4.3, (0.62, 0.26, 0.17)),
            (1.97, 1.01, 3.67, 5.1, (0.20, 0.47, 0.52)),
            (0.95, 2.05, 3.28, 3.7, (0.74, 0.55, 0.20)))
BAG = (0.57, 0.92, 0.91, 1.23)          # radius and x, y, z scale of each bag

# vertex colours are linear: 0.2 linear is about 0.48 on screen
STEEL = (0.20, 0.33, 0.50)
STEEL_DARK = (0.12, 0.2, 0.31)
STEEL_LIGHT = (0.3, 0.45, 0.62)
IRON = (0.05, 0.05, 0.06)
STONE = [(0.53, 0.48, 0.4), (0.47, 0.43, 0.37), (0.58, 0.53, 0.44), (0.42, 0.39, 0.35)]
WOOD = [(1.0, 0.93, 0.84), (0.93, 0.85, 0.75), (0.86, 0.77, 0.67), (1.0, 0.89, 0.74), (0.8, 0.72, 0.63)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
ROPE = (0.5, 0.37, 0.22)
STRING = (0.18, 0.12, 0.08)
BURLAP = [(0.17, 0.1, 0.045), (0.14, 0.085, 0.04), (0.2, 0.12, 0.055)]
CLOTH = (0.78, 0.72, 0.6)
DIAL = (0.86, 0.84, 0.76)
BOTTLE = (0.32, 0.06, 0.05)             # gas bottles: maroon with a white shoulder band
BAND = (0.82, 0.8, 0.74)
HOSE = (0.07, 0.07, 0.07)
YELLOW = (0.85, 0.62, 0.08)
BRASS_PAINT = (0.75, 0.52, 0.16)        # brass parts on plaster (in the one-slot nodes)
STAIN = (0.13, 0.12, 0.11)
GRAVEL = (0.6, 0.57, 0.52)
FLOOR = (0.3, 0.29, 0.28)               # about the stone floor around the works

STONE_KEY = 'gw_stone'                  # its slot is set in build(): rock, or plaster to save a draw call
rr = random.Random(5150)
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
        raise RuntimeError('well: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    for rect, name in ((YARD, 'the yard'), (CRATE, 'the crate space')):
        if rect_gap(x, y, rect) < r + 0.08:
            raise RuntimeError('well: %s at (%.2f, %.2f) r %.2f reaches into %s' % (what, x, y, r, name))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('well: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    for rect, ow in RECTS:
        if rect_gap(x, y, rect) < r - 1e-6:
            raise RuntimeError('well: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    OCC.append((x, y, r, what))
    section(what)


def claim_rect(rect, what):
    RECTS.append((rect, what))
    section(what)


def free(x, y, r):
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


def wood(o, dark=False):
    return shade(o, rr.choice(DARK if dark else WOOD))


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


def rot_to(v):
    return tuple(Vector((0, 0, 1)).rotation_difference(Vector(v).normalized()).to_euler())


def beam(p0, p1, w, mkey='timber', col=None, d=None):
    """A square bar from p0 to p1. Timber is shaded with a wood colour unless col is given."""
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    o = C.box(tuple((p0 + p1) / 2), (w, d or w, v.length), mkey, G, rot=rot_to(v))
    if col is not None:
        shade(o, col)
    elif mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark'))
    return o


def tube(p0, p1, r, mkey, col=None, verts=10, r1=None, smooth=True):
    """A round bar (pipe, post, bottle) from p0 to p1; r1 tapers it toward p1."""
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    o = C.cyl(tuple((p0 + p1) / 2), r, v.length, mkey, G, verts=verts, r_top=r1, rot=rot_to(v), smooth=smooth)
    if col is not None:
        shade(o, col)
    return o


def plank(x, y, z, sx, sy, sz, yaw=0.0, dark=False, tilt=(0.0, 0.0)):
    return wood(C.box((x, y, z), (sx, sy, sz), 'timber_dark' if dark else 'timber', G, rot=(tilt[0], tilt[1], yaw)),
                dark)


class Frame:
    """Local axes of a prop: (u, v) on the ground turned by yaw about (x, y)."""
    def __init__(self, x, y, yaw):
        self.x, self.y, self.yaw = x, y, yaw
        self.c, self.s = math.cos(yaw), math.sin(yaw)

    def p(self, u, v, z=0.0):
        return (self.x + u * self.c - v * self.s, self.y + u * self.s + v * self.c, z)

    def d(self, u, v, z=0.0):
        return (u * self.c - v * self.s, u * self.s + v * self.c, z)


def perp(axis):
    a = Vector(axis).normalized()
    u = a.orthogonal().normalized()
    return a, u, a.cross(u).normalized()


def handwheel(c, axis, R, mkey='brass', col=None, spokes=2, maj=12):
    """A valve handwheel: a rim, crossed spokes and a hub, in the plane across `axis`."""
    a, u, w = perp(axis)
    c = Vector(c)
    o = C.torus(tuple(c), R, R * 0.14, mkey, G, rot=rot_to(a), maj=maj, mn=3)
    if col:
        shade(o, col)
    for k in range(spokes):
        t = math.pi * k / spokes
        d = u * math.cos(t) + w * math.sin(t)
        beam(c - d * R, c + d * R, R * 0.14, mkey, col=col)
    tube(c - a * R * 0.18, c + a * R * 0.18, R * 0.22, mkey, col=col, verts=6)


def dial(c, facing, R, mkey_rim='brass', rim_col=None):
    """A pressure gauge: a cream face with a dark needle in a brass rim, facing `facing`."""
    f = Vector(facing).normalized()
    c = Vector(c)
    tube(c - f * 0.03, c + f * 0.01, R, 'gw_cloth', col=DIAL, verts=10)
    o = C.torus(tuple(c + f * 0.012), R, R * 0.16, mkey_rim, G, rot=rot_to(f), maj=12, mn=3)
    if rim_col:
        shade(o, rim_col)
    _, u, w = perp(f)
    needle = (u * 0.5 + w * 0.85).normalized()
    beam(c + f * 0.016, c + f * 0.016 + needle * R * 0.75, R * 0.12, 'gw_iron', col=IRON, d=0.01)


def flange(c, axis, R, th, mkey='gw_steel', col=STEEL_DARK, verts=12):
    a = Vector(axis).normalized()
    return tube(Vector(c) - a * th / 2, Vector(c) + a * th / 2, R, mkey, col=col, verts=verts, smooth=False)


# ---------------------------------------------------------------- the curb and the wellhead

def ring_block(cx, cy, r0, r1, a0, a1, z0, z1, col, n=2, mkey=None):
    """A block of a round stone course: the ring sector between radii r0, r1 and angles a0, a1."""
    verts, faces = [], []
    for k in range(n + 1):
        a = a0 + (a1 - a0) * k / n
        ca, sa = math.cos(a), math.sin(a)
        for r in (r0, r1):
            for z in (z0, z1):
                verts.append((cx + r * ca, cy + r * sa, z))
    # vertex (k, ri, zi) at 4k + 2ri + zi
    def v(k, ri, zi):
        return 4 * k + 2 * ri + zi
    for k in range(n):
        am = a0 + (a1 - a0) * (k + 0.5) / n
        out = (math.cos(am), math.sin(am), 0.0)
        faces.append(((v(k, 1, 0), v(k + 1, 1, 0), v(k + 1, 1, 1), v(k, 1, 1)), out))
        faces.append(((v(k, 0, 0), v(k + 1, 0, 0), v(k + 1, 0, 1), v(k, 0, 1)), (-out[0], -out[1], 0.0)))
        faces.append(((v(k, 0, 1), v(k + 1, 0, 1), v(k + 1, 1, 1), v(k, 1, 1)), (0, 0, 1)))
    for k, a in ((0, a0 - math.pi / 2), (n, a1 + math.pi / 2)):
        faces.append(((v(k, 0, 0), v(k, 1, 0), v(k, 1, 1), v(k, 0, 1)), (math.cos(a), math.sin(a), 0.0)))
    return colmesh('curb block', verts, faces, mkey or STONE_KEY, [col] * len(verts), smooth=False)


def curb():
    """Two round courses of dressed stone blocks, the upper one set back, and a flat stone floor inside."""
    x, y = W
    (r_lo, z_lo), (r_hi, z_hi) = CURB
    for course, (r0, r1, z0, z1, n, off) in enumerate(((r_hi - 0.06, r_lo, -0.02, z_lo, 16, 0.0),
                                                      (0.5, r_hi, z_lo - 0.01, z_hi, 12, 0.5))):
        step = 2 * math.pi / n
        for i in range(n):
            a0 = (i + off) * step + 0.012
            a1 = (i + 1 + off) * step - 0.012
            jitter = 0.012 * rr.uniform(-1, 1)
            col = scale(rr.choice(STONE), 0.92 + 0.14 * rr.random())
            ring_block(x, y, r0, r1 + jitter, a0, a1, z0, z1 + jitter * 0.5, col, n=1)
    o = C.cyl((x, y, z_hi - 0.03), 0.52, 0.06, STONE_KEY, G, verts=16)
    shade(o, scale(STONE[3], 0.8))


def bolts(cx, cy, z, R, n, r=0.028, h=0.05):
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        C.box((cx + R * math.cos(a), cy + R * math.sin(a), z + h / 2), (2 * r, 2 * r, h), 'brass', G, rot=(0, 0, a))


def wellhead():
    """The wellhead: collar, flanges, spools, the master valve and its wheel, the wing valve, the cap and gauge."""
    x, y = W
    z0 = CURB[1][1]
    up = (0, 0, 1)
    # casing collar: a wide cast ring on its own flange
    flange((x, y, z0 + 0.035), up, 0.6, 0.07, col=STEEL_DARK, verts=12)
    bolts(x, y, z0 + 0.07, 0.53, 8)
    tube((x, y, z0 + 0.07), (x, y, z0 + 0.22), 0.47, 'gw_steel', col=STEEL, verts=12, r1=0.42)
    # flange stack: three bolted pairs with spools between
    zs = z0 + 0.22
    for k, (h, r_sp) in enumerate(((0.18, 0.34), (0.22, 0.3), (0.12, 0.27))):
        flange((x, y, zs + 0.04), up, 0.56 - 0.04 * k, 0.08, col=STEEL_LIGHT if k % 2 else STEEL, verts=12)
        bolts(x, y, zs + 0.08, 0.49 - 0.04 * k, 8 - 2 * (k > 0))
        tube((x, y, zs + 0.08), (x, y, zs + 0.08 + h), r_sp, 'gw_steel', col=STEEL, verts=12)
        if k == 1:
            # the master valve body: a block on the middle spool, its stem and wheel to the front
            vz = zs + 0.08 + h / 2
            C.box((x, y, vz), (0.62, 0.5, h * 0.8), 'gw_steel', G)
            shade(C.PARTS[-1], STEEL_DARK)
            tube((x, y - 0.25, vz), (x, y - 0.5, vz), 0.05, 'gw_steel', col=STEEL_LIGHT, verts=8)
            tube((x, y - 0.3, vz), (x, y - 0.36, vz), 0.1, 'gw_steel', col=STEEL_DARK, verts=8)
            handwheel((x, y - 0.52, vz), (0, 1, 0), 0.22)
        if k == 0:
            wing_z = zs + 0.08 + h / 2
        zs += 0.08 + h
    flange((x, y, zs + 0.035), up, 0.4, 0.07, col=STEEL_LIGHT, verts=12)
    bolts(x, y, zs + 0.07, 0.34, 6)
    # the tree cap and the gauge on a short riser
    tube((x, y, zs + 0.07), (x, y, zs + 0.2), 0.22, 'gw_steel', col=STEEL, verts=12)
    tube((x, y, zs + 0.2), (x, y, zs + 0.25), 0.16, 'gw_steel', col=STEEL_DARK, verts=6)
    tube((x, y, zs + 0.25), (x, y, zs + 0.38), 0.035, 'brass', verts=8)
    gz = zs + 0.42
    dial((x, y - 0.02, gz), (0, -1, 0), 0.16)
    tube((x, y + 0.02, gz - 0.16), (x, y + 0.02, gz - 0.1), 0.05, 'brass', verts=8)
    # the wing valve on the outlet side, its wheel to the front, and the outlet flange
    tube((x + 0.3, PIPE_Y, wing_z), (x + 0.5, PIPE_Y, wing_z), 0.085, 'gw_steel', col=STEEL, verts=10)
    flange((x + 0.5, PIPE_Y, wing_z), (1, 0, 0), 0.14, 0.04)
    C.box((x + 0.62, PIPE_Y, wing_z), (0.2, 0.22, 0.22), 'gw_steel', G)
    shade(C.PARTS[-1], STEEL_DARK)
    tube((x + 0.62, PIPE_Y, wing_z + 0.1), (x + 0.62, PIPE_Y, wing_z + 0.27), 0.03, 'gw_steel', col=STEEL_LIGHT,
         verts=6)
    handwheel((x + 0.62, PIPE_Y, wing_z + 0.28), (0, 0, 1), 0.15)
    flange((x + 0.74, PIPE_Y, wing_z), (1, 0, 0), 0.14, 0.04)
    return zs + 0.64


def tripod():
    """A timber tripod over the wellhead: three legs on the lower step, an iron head, a pulley and a hook."""
    x, y = W
    apex = Vector((x, y, APEX_Z))
    for k, a in enumerate(TRIPOD):
        foot = Vector((x + 1.06 * math.cos(a), y + 1.06 * math.sin(a), CURB[0][1]))
        beam(foot, apex + (foot - apex).normalized() * 0.05, 0.1, 'timber_dark' if k == 1 else 'timber')
        C.box(tuple(foot + Vector((0, 0, 0.03))), (0.18, 0.18, 0.06), 'gw_iron', G, rot=(0, 0, a))
        shade(C.PARTS[-1], IRON)
        # a ledger between two legs, 1.1 up
    feet = [Vector((x + 1.06 * math.cos(a), y + 1.06 * math.sin(a), CURB[0][1])) for a in TRIPOD[:2]]
    lo = [f + (apex - f) * 0.36 for f in feet]
    beam(lo[0], lo[1], 0.07, 'timber_dark')
    tube(apex + Vector((0, 0, -0.1)), apex + Vector((0, 0, 0.1)), 0.11, 'gw_iron', col=IRON, verts=8)
    C.torus(tuple(apex + Vector((0, 0, -0.02))), 0.12, 0.03, 'gw_rope', G, maj=8, mn=3)
    shade(C.PARTS[-1], ROPE)
    # the pulley block hanging under the head
    beam(apex + Vector((0, 0, -0.1)), apex + Vector((0, 0, -0.28)), 0.04, 'gw_iron', col=IRON)
    pz = APEX_Z - 0.38
    tube((x, y - 0.05, pz), (x, y + 0.05, pz), 0.13, 'brass', verts=12)
    for dy in (-0.065, 0.065):
        C.box((x, y + dy, pz + 0.02), (0.2, 0.02, 0.3), 'gw_iron', G)
        shade(C.PARTS[-1], IRON)
    # the rope from the pulley down to a hook block above the gauge
    beam((x + 0.12, y, pz), (x + 0.12, y, 2.08), 0.03, 'gw_rope', col=ROPE)
    beam((x - 0.12, y, pz), (x - 0.35, y + 0.4, CURB[0][1] + 0.6), 0.03, 'gw_rope', col=ROPE)
    C.box((x + 0.12, y, 2.03), (0.1, 0.08, 0.1), 'gw_iron', G)
    shade(C.PARTS[-1], IRON)
    C.torus((x + 0.12, y, 1.94), 0.06, 0.018, 'gw_iron', G, rot=(math.pi / 2, 0, 0), maj=8, mn=3)
    shade(C.PARTS[-1], IRON)


# ---------------------------------------------------------------- the pipe run and the filling stand

def pipe_run(x_from):
    """A round pipe at PIPE_Z from the wing valve to the stand, flanged every 0.45, on a stone block and a timber
    saddle, through a shut-off valve, to an elbow that rises into the header."""
    y, z = PIPE_Y, PIPE_Z
    x_end = STAND_X - 0.1
    tube((x_from, y, z), (x_end, y, z), PIPE_R, 'gw_steel', col=STEEL, verts=10)
    for fx in (x_from + 0.02, 0.55, 1.15, x_end - 0.02):
        flange((fx, y, z), (1, 0, 0), 0.11, 0.04)
    # the shut-off valve midway, its wheel on top
    vx = 0.84
    tube((vx - 0.13, y, z), (vx + 0.13, y, z), 0.11, 'gw_steel', col=STEEL_DARK, verts=10)
    for fx in (vx - 0.14, vx + 0.14):
        flange((fx, y, z), (1, 0, 0), 0.13, 0.03)
    tube((vx, y, z + 0.08), (vx, y, z + 0.26), 0.045, 'gw_steel', col=STEEL, verts=8)
    handwheel((vx, y, z + 0.28), (0, 0, 1), 0.15)
    # supports: a stone block with an iron strap, a timber saddle on a sleeper
    sx = 0.35
    o = C.box((sx, y, (z - PIPE_R) / 2), (0.24, 0.36, z - PIPE_R), STONE_KEY, G)
    shade(o, STONE[1])
    beam((sx, y - 0.09, z - PIPE_R - 0.01), (sx, y - 0.09, z + 0.07), 0.025, 'gw_iron', col=IRON)
    beam((sx, y + 0.09, z - PIPE_R - 0.01), (sx, y + 0.09, z + 0.07), 0.025, 'gw_iron', col=IRON)
    beam((sx, y - 0.09, z + 0.075), (sx, y + 0.09, z + 0.075), 0.025, 'gw_iron', col=IRON)
    tx = 1.3
    plank(tx, y, 0.04, 0.14, 0.6, 0.08, dark=True)
    for dy in (-0.12, 0.12):
        beam((tx, y + dy, 0.08), (tx, y + dy * 0.4, z - PIPE_R), 0.07, 'timber')
    plank(tx, y, z - PIPE_R - 0.025, 0.12, 0.26, 0.05)
    # the elbow and the riser into the header
    C.sphere((STAND_X, y, z), 0.095, 'gw_steel', G, segs=10, rings=6)
    shade(C.PARTS[-1], STEEL)
    tube((x_end, y, z), (STAND_X, y, z), PIPE_R, 'gw_steel', col=STEEL, verts=10)
    tube((STAND_X, y, z), (STAND_X, y, HEADER_Z), PIPE_R, 'gw_steel', col=STEEL, verts=10)
    flange((STAND_X, y, z + 0.14), (0, 0, 1), 0.11, 0.04)


def stand():
    """The filling stand: a header pipe on a timber cross arm, two A-frames and a middle post, three nozzles with
    brass valves and tie rings, and a hose from the header's end down to a coil on the ground."""
    x = STAND_X
    y0, y1 = -0.02, 2.32
    arm_z = HEADER_Z - PIPE_R - 0.045
    for yy in (y0, y1):
        for dx in (-0.26, 0.26):
            beam((x + dx, yy, 0.0), (x + dx * 0.15, yy, arm_z), 0.09, 'timber')
        beam((x - 0.2, yy, 0.38), (x + 0.2, yy, 0.38), 0.06, 'timber_dark')
        plank(x, yy, 0.03, 0.7, 0.14, 0.06, dark=True)
    beam((x, 1.55, 0.0), (x, 1.55, arm_z), 0.1, 'timber')
    plank(x, 1.55, 0.03, 0.4, 0.14, 0.06, dark=True)
    plank(x, (y0 + y1) / 2, arm_z, 0.12, y1 - y0 + 0.2, 0.09)
    # braces from the end frames to the arm
    for yy, s in ((y0, 1), (y1, -1)):
        beam((x, yy, 0.45), (x, yy + s * 0.45, arm_z - 0.02), 0.05, 'timber_dark')
    # the header pipe with end caps and iron straps
    tube((x, y0 - 0.05, HEADER_Z), (x, y1 + 0.05, HEADER_Z), PIPE_R, 'gw_steel', col=STEEL, verts=10)
    for yy in (y0 - 0.05, y1 + 0.05):
        flange((x, yy, HEADER_Z), (0, 1, 0), 0.09, 0.04)
    for yy in (0.62, 1.75):
        beam((x - 0.075, yy, arm_z), (x - 0.075, yy, HEADER_Z + 0.04), 0.02, 'gw_iron', col=IRON)
        beam((x + 0.075, yy, arm_z), (x + 0.075, yy, HEADER_Z + 0.04), 0.02, 'gw_iron', col=IRON)
        beam((x - 0.075, yy, HEADER_Z + 0.07), (x + 0.075, yy, HEADER_Z + 0.07), 0.02, 'gw_iron', col=IRON)
    # the nozzles: a short riser, a brass valve with a little wheel, a tie ring on top
    for cx, cy, cz, period, col in BALLOONS:
        tube((x, cy, HEADER_Z), (x, cy, TIE_Z - 0.06), 0.03, 'gw_steel', col=STEEL_LIGHT, verts=8)
        C.box((x, cy, HEADER_Z + 0.13), (0.09, 0.09, 0.08), 'brass', G)
        beam((x, cy - 0.04, HEADER_Z + 0.13), (x, cy - 0.11, HEADER_Z + 0.13), 0.02, 'brass')
        beam((x - 0.06, cy - 0.11, HEADER_Z + 0.13), (x + 0.06, cy - 0.11, HEADER_Z + 0.13), 0.025, 'brass')
        C.torus((x, cy, TIE_Z - 0.02), 0.045, 0.014, 'brass', G, rot=(0, math.pi / 2, 0), maj=8, mn=3)
    # the hose: from the header's end, sagging down to the coil
    pts = [(x, y1 + 0.07, HEADER_Z), (x + 0.12, y1 + 0.16, 0.75), (x + 0.3, y1 + 0.1, 0.25),
           (x + 0.45, y1 - 0.15, 0.04), (2.32, 1.7, 0.04)]
    tube((x, y1 + 0.07, HEADER_Z), (x, y1 + 0.07, HEADER_Z - 0.06), 0.05, 'brass', verts=8)
    for a, b in zip(pts, pts[1:]):
        tube(a, b, 0.028, 'gw_iron', col=HOSE, verts=6)


# ---------------------------------------------------------------- the balloons

def balloon(index, api):
    cx, cy, cz, period, col = BALLOONS[index]
    r, sx, sy, sz = BAG
    parts = []
    bag = C.sphere((cx, cy, cz), r, 'gw_cloth', G, segs=18, rings=10, scale=(sx, sy, sz))

    def stripe(x, y, c=col, px=cx, py=cy):
        k = 0.84 + 0.16 * math.cos(10 * math.atan2(y - py, x - px))
        return tuple(k * s for s in c)
    paint(bag, stripe)
    parts.append(bag)
    ax, ay, az = r * sx, r * sy, r * sz

    def surf(t, dz, grow=1.03):
        f = math.sqrt(max(0.0, 1 - (dz / az) ** 2)) * grow
        return Vector((cx + ax * f * math.cos(t), cy + ay * f * math.sin(t), cz + dz))
    # the load band, below the widest part
    dzb = -0.3 * az
    fb = math.sqrt(1 - 0.09)
    band = C.torus((cx, cy, cz + dzb), ax * fb * 1.0, 0.022, 'gw_cloth', G, maj=16, mn=3, scale=(1, sy / sx, 1))
    shade(band, scale(col, 0.45))
    parts.append(band)
    # the net: six cords from the band to the neck ring, lying on the bag
    neck = cz - az
    ring_z = neck - 0.1
    levels = (dzb, -0.66 * az, -0.9 * az)
    for k in range(4):
        t = 2 * math.pi * k / 4 + 0.4
        pts = [surf(t, dz) for dz in levels] + [Vector((cx + 0.06 * math.cos(t), cy + 0.06 * math.sin(t), ring_z))]
        for a, b in zip(pts, pts[1:]):
            parts.append(beam(a, b, 0.018, 'gw_rope', col=STRING))
    o = C.cyl((cx, cy, neck - 0.03), 0.07, 0.1, 'gw_cloth', G, verts=8, r_top=0.09)
    shade(o, scale(col, 0.7))
    parts.append(o)
    o = C.torus((cx, cy, ring_z), 0.065, 0.016, 'gw_cloth', G, maj=8, mn=3)
    shade(o, IRON)
    parts.append(o)
    o = C.sphere((cx, cy, ring_z - 0.05), 0.04, 'gw_cloth', G, segs=6, rings=4)
    shade(o, STRING)
    parts.append(o)
    # the string, from the knot down to the tie ring on the stand
    tie = Vector((STAND_X, cy, TIE_Z))
    parts.append(beam(Vector((cx, cy, ring_z - 0.06)), tie, 0.036, 'gw_rope', col=STRING))
    name = 'balloon-' + 'abc'[index]
    a = (STAND_X, TIE_Z, -cy)
    b = (STAND_X, TIE_Z, 1 - cy)
    api.mover(name, parts, 'sway', a, b, period, angle=0.10 + 0.02 * index)


# ---------------------------------------------------------------- the bottle rack and the `tanks` state

RACK_X = (-3.2, -1.62)
RACK_Y = -0.5
BOTTLE_X = [-3.0 + 0.3 * j for j in range(5)]


def rack_frame():
    """The empty rack: timber skids and deck, steel uprights and rails (static: it stays without the bottles)."""
    x0, x1 = RACK_X
    y = RACK_Y
    for dy in (-0.17, 0.17):
        plank((x0 + x1) / 2, y + dy, 0.03, x1 - x0 + 0.2, 0.1, 0.06, dark=True)
    for k in range(5):
        plank(x0 + 0.08 + (x1 - x0 - 0.16) * k / 4, y, 0.075, 0.3, 0.5, 0.03)
    for xx in (x0, x1):
        for dy in (-0.2, 0.2):
            beam((xx, y + dy, 0.06), (xx, y + dy, 1.12), 0.06, 'gw_iron', col=STEEL_DARK)
        beam((xx, y - 0.2, 1.12), (xx, y + 0.2, 1.12), 0.05, 'gw_iron', col=STEEL_DARK)
    for z in (0.3, 0.98):
        beam((x0, y + 0.2, z), (x1, y + 0.2, z), 0.05, 'gw_iron', col=STEEL_DARK)
    beam((x0, y - 0.2, 0.2), (x1, y - 0.2, 0.2), 0.05, 'gw_iron', col=STEEL_DARK)
    # a chain hook on each front upright
    for xx in (x0, x1):
        C.torus((xx, y - 0.24, 0.86), 0.03, 0.01, 'gw_iron', G, rot=(0, math.pi / 2, 0), maj=6, mn=3)
        shade(C.PARTS[-1], IRON)


def gas_bottle(x, y, z0, body, key, tilt_to=None, h=0.95, r=0.12, n=10):
    """A gas bottle on plaster: body, shoulder band, dome, neck, valve, cap. tilt_to tilts its axis to that top
    point. Returns its parts."""
    base = Vector((x, y, z0))
    top = Vector(tilt_to) if tilt_to else base + Vector((0, 0, h))
    a = (top - base).normalized()
    parts = [tube(base, base + a * (h - 0.12), r, key, col=body, verts=n),
             tube(base + a * (h - 0.2), base + a * (h - 0.12), r * 1.02, key, col=BAND, verts=n)]
    dome = C.sphere(tuple(base + a * (h - 0.12)), r, key, G, segs=n, rings=4, scale=(1, 1, 0.75), rot=rot_to(a))
    shade(dome, body)
    parts.append(dome)
    parts.append(tube(base + a * (h - 0.06), base + a * (h + 0.02), 0.04, key, col=STEEL_DARK, verts=6))
    parts.append(tube(base + a * (h + 0.02), base + a * (h + 0.12), 0.06, key, col=BRASS_PAINT, verts=8,
                      r1=0.045))
    return parts


def tanks_state(api):
    parts = []
    y = RACK_Y
    for j, bx in enumerate(BOTTLE_X):
        parts += gas_bottle(bx, y, 0.09, BOTTLE, 'gw_cloth')
        # pigtail from the valve up and back to the manifold
        parts.append(tube((bx, y, 1.14), (bx, y + 0.08, 1.24), 0.016, 'gw_cloth', col=BRASS_PAINT, verts=5))
    # straps across the bottles
    x0, x1 = RACK_X
    for z in (0.42, 0.78):
        parts.append(beam((x0, y - 0.135, z), (x1, y - 0.135, z), 0.05, 'gw_cloth', col=IRON, d=0.02))
        parts.append(beam((x0 + 0.02, y - 0.15, z), (x0 + 0.08, y - 0.15, z), 0.07, 'gw_cloth', col=BRASS_PAINT,
                          d=0.02))
    # the manifold: a header behind the valves, down at the left to a gauge and a valve, then into the ground
    mz = 1.26
    mx0 = -3.36
    parts.append(tube((mx0, y + 0.08, mz), (BOTTLE_X[-1] + 0.1, y + 0.08, mz), 0.035, 'gw_cloth', col=STEEL,
                      verts=8))
    parts.append(tube((mx0, y + 0.08, mz), (mx0, y + 0.08, 0.02), 0.035, 'gw_cloth', col=STEEL, verts=8))
    parts.append(C.sphere((mx0, y + 0.08, mz), 0.05, 'gw_cloth', G, segs=8, rings=4))
    shade(parts[-1], STEEL)
    for zz in (0.95, 0.5):
        parts.append(tube((mx0, y + 0.08, zz - 0.04), (mx0, y + 0.08, zz + 0.04), 0.06, 'gw_cloth', col=STEEL_DARK,
                          verts=8))
    mark = len(C.PARTS)
    dial((mx0, y - 0.02, 0.95), (0, -1, 0), 0.11, mkey_rim='gw_cloth', rim_col=BRASS_PAINT)
    handwheel((mx0, y - 0.04, 0.5), (0, 1, 0), 0.1, mkey='gw_cloth', col=BRASS_PAINT, maj=10)
    parts += C.PARTS[mark:]
    api.state('tanks', parts, 'lab')


# ---------------------------------------------------------------- props

def sack(x, y, yaw, seed, lean=0.0, z=0.0, s=1.0):
    o = C.sphere((x, y, z + 0.08 * s), 0.2 * s, 'gw_sack', G, segs=8, rings=5, scale=(1.0, 0.7, 0.62),
                 rot=(lean, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.03 * s, 5.0, seed)
    if z <= 0.0:
        C.cut_below(o, z=-0.07)
    c = rr.choice(BURLAP)
    paint(o, lambda a, b, s_=seed, c=c: mix(c, scale(c, 0.85), 0.5 + 0.5 * n2(a, b, 5, s_)))
    t = C.cyl((x + 0.17 * s * math.cos(yaw), y + 0.17 * s * math.sin(yaw), z + 0.12 * s), 0.035 * s, 0.08 * s,
              'gw_sack', G, verts=6, rot=(0, math.pi / 2, yaw))
    shade(t, scale(c, 0.7))


def sandbags(x, y, yaw, seed, rows=(3, 2, 1)):
    """Ballast sandbags in a stepped pile, with a rope loop on the top one."""
    f = Frame(x, y, yaw)
    for k, n in enumerate(rows):
        for i in range(n):
            u = (i - (n - 1) / 2) * 0.3
            sack(*f.p(u, 0.03 * (k % 2), 0)[:2], yaw + 1.5708 + rr.uniform(-0.15, 0.15), seed + 10 * k + i,
                 z=0.13 * k, s=0.85)
    o = C.torus(f.p(0, 0, 0.13 * (len(rows) - 1) + 0.2), 0.09, 0.015, 'gw_rope', G, rot=(1.2, 0, yaw), maj=10, mn=4)
    shade(o, ROPE)


def coil(x, y, col, r=0.15, k_n=3, w=0.032):
    for k in range(k_n):
        o = C.torus((x + 0.012 * k, y - 0.01 * k, 0.03 + 0.045 * k), r - 0.012 * k, w, 'gw_rope', G, maj=12, mn=3)
        shade(o, col if k % 2 else scale(col, 0.8))


def cart(x, y, yaw):
    """A two-wheeled hand cart for bottles: a tilted frame, a toe plate, wheels on an axle, two strapped bottles,
    a rear prop leg."""
    f = Frame(x, y, yaw)
    tilt = 0.32                         # lean back along -u
    up = Vector(f.d(-math.sin(tilt), 0, math.cos(tilt)))
    H = 1.2
    for v in (-0.19, 0.19):
        b = Vector(f.p(0.0, v, 0.1))
        beam(b, b + up * H, 0.04, 'gw_iron', col=STEEL_DARK)
    for t_ in (0.35, 0.8):
        b = Vector(f.p(0.0, 0, 0.1)) + up * (H * t_)
        beam(b + Vector(f.d(0, -0.19)), b + Vector(f.d(0, 0.19)), 0.035, 'gw_iron', col=STEEL_DARK)
    top = Vector(f.p(0.0, 0, 0.1)) + up * H
    tube(top + Vector(f.d(0, -0.28)), top + Vector(f.d(0, 0.28)), 0.022, 'gw_iron', col=IRON, verts=6)
    # toe plate
    C.box(f.p(0.12, 0, 0.06), (0.28, 0.44, 0.025), 'gw_iron', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], STEEL_DARK)
    # axle and wheels
    ax = Vector(f.p(-0.08, 0, 0.17))
    tube(ax + Vector(f.d(0, -0.3)), ax + Vector(f.d(0, 0.3)), 0.02, 'gw_iron', col=IRON, verts=6)
    for v in (-0.3, 0.3):
        c = ax + Vector(f.d(0, v))
        o = C.torus(tuple(c), 0.135, 0.035, 'gw_iron', G, rot=rot_to(f.d(0, 1)), maj=12, mn=3)
        shade(o, IRON)
        tube(c - Vector(f.d(0, 0.03)), c + Vector(f.d(0, 0.03)), 0.05, 'gw_iron', col=STEEL_DARK, verts=6)
        for d_ in (Vector((0, 0, 1)), Vector(f.d(1, 0))):
            beam(c - d_ * 0.12, c + d_ * 0.12, 0.02, 'gw_iron', col=STEEL_DARK)
    # the rear prop
    beam(top - up * 0.3, Vector(f.p(-0.62, 0, 0.0)), 0.035, 'gw_iron', col=STEEL_DARK)
    # two bottles leaning in the frame, strapped
    for v, body in ((-0.1, BOTTLE), (0.11, (0.12, 0.2, 0.15))):
        b = Vector(f.p(0.1, v, 0.075))
        gas_bottle(b.x, b.y, b.z, body, 'gw_cloth', tilt_to=tuple(b + up * 0.95), h=0.92, r=0.1, n=8)
    for t_ in (0.3, 0.68):
        c = Vector(f.p(0.1, 0, 0.075)) + up * t_
        beam(c + Vector(f.d(0.11, -0.24)), c + Vector(f.d(0.11, 0.24)), 0.04, 'gw_rope', col=(0.3, 0.2, 0.1),
             d=0.015)


def bench(x, y, yaw, length=1.0, depth=0.36, h=0.42):
    """A plank bench on two trestles. Returns the top height."""
    f = Frame(x, y, yaw)
    for u in (-length / 2 + 0.12, length / 2 - 0.12):
        for v in (-depth / 2 + 0.05, depth / 2 - 0.05):
            beam(f.p(u, v * 1.15, 0.0), f.p(u, v, h - 0.03), 0.06, 'timber')
        beam(f.p(u, -depth / 2 + 0.05, h * 0.4), f.p(u, depth / 2 - 0.05, h * 0.4), 0.05, 'timber_dark')
    for k, v in enumerate((-depth / 4, depth / 4)):
        plank(*f.p(0, v, h - 0.02), length, depth / 2 - 0.01, 0.045, yaw=yaw, dark=(k == 1))
    return h + 0.005


def spare_valve(x, y, z, yaw):
    f = Frame(x, y, yaw)
    tube(f.p(-0.14, 0, z + 0.08), f.p(0.14, 0, z + 0.08), 0.075, 'gw_steel', col=STEEL, verts=10)
    for u in (-0.14, 0.14):
        flange(f.p(u, 0, z + 0.08), f.d(1, 0), 0.105, 0.03)
    tube(f.p(0, 0, z + 0.12), f.p(0, 0, z + 0.27), 0.03, 'gw_steel', col=STEEL_LIGHT, verts=6)
    handwheel(f.p(0, 0, z + 0.28), (0, 0, 1), 0.1)


def spanner(x, y, z, yaw, L=0.42, mkey='gw_iron', col=STEEL_LIGHT, lying=True):
    """An open-ended spanner lying flat (or hanging on a board when lying is False: along z)."""
    f = Frame(x, y, yaw)
    if lying:
        beam(f.p(-L / 2, 0, z + 0.012), f.p(L / 2, 0, z + 0.012), 0.045, mkey, col=col, d=0.018)
        for dv in (-0.045, 0.045):
            beam(f.p(L / 2, dv * 0.5, z + 0.012), f.p(L / 2 + 0.07, dv, z + 0.012), 0.03, mkey, col=col, d=0.018)
    else:
        beam((x, y, z - L / 2), (x, y, z + L / 2), 0.045, mkey, col=col, d=0.018)
        for dx in (-0.045, 0.045):
            beam((x + dx * 0.5, y, z - L / 2), (x + dx, y, z - L / 2 - 0.07), 0.03, mkey, col=col, d=0.018)


def tool_board(x, y, yaw):
    """A plank board on two posts, facing the camera, with three spanners, a pipe wrench and a coil of wire."""
    f = Frame(x, y, yaw)
    for u in (-0.45, 0.45):
        beam(f.p(u, 0.03, 0.0), f.p(u, 0.03, 1.4), 0.08, 'timber_dark')
    for k in range(4):
        plank(*f.p(0, 0.06, 0.58 + 0.19 * k), 1.0, 0.04, 0.18, yaw=yaw, dark=(k % 2 == 1))
    plank(*f.p(0, 0.03, 1.42), 1.08, 0.12, 0.05, yaw=yaw, dark=True)
    for k, (u, L) in enumerate(((-0.32, 0.3), (-0.18, 0.38), (-0.03, 0.46))):
        px, py, _ = f.p(u, 0.0)
        spanner(px, py, 1.0, yaw, L=L, lying=False, col=STEEL_LIGHT if k != 1 else STEEL)
        C.box(f.p(u, 0.02, 1.0 + L / 2 + 0.02), (0.025, 0.04, 0.025), 'gw_iron', G)
        shade(C.PARTS[-1], IRON)
    # a pipe wrench: a handle and a hooked jaw
    beam(f.p(0.2, 0.0, 0.65), f.p(0.24, 0.0, 1.2), 0.05, 'gw_iron', col=(0.32, 0.06, 0.04), d=0.03)
    C.box(f.p(0.25, -0.01, 1.24), (0.13, 0.04, 0.07), 'gw_iron', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], STEEL_DARK)
    # a coil of wire on a peg
    o = C.torus(f.p(0.38, -0.01, 0.95), 0.08, 0.016, 'brass', G, rot=rot_to(f.d(0, 1)), maj=10, mn=3)


def crate_of_cloth(x, y, yaw):
    """An open plank crate with folded balloon cloth heaped inside."""
    f = Frame(x, y, yaw)
    L, D, H = 0.62, 0.46, 0.34
    plank(*f.p(0, 0, 0.03), L, D, 0.04, yaw=yaw, dark=True)
    for k in range(2):
        z = 0.1 + 0.15 * k
        for v in (-D / 2, D / 2):
            plank(*f.p(0, v, z), L, 0.035, 0.13, yaw=yaw, dark=(k == 1))
        for u in (-L / 2, L / 2):
            plank(*f.p(u, 0, z), 0.035, D, 0.13, yaw=yaw, dark=(k == 0))
    for u in (-L / 2 + 0.02, L / 2 - 0.02):
        for v in (-D / 2 + 0.02, D / 2 - 0.02):
            beam(f.p(u, v, 0.02), f.p(u, v, H), 0.05, 'timber_dark')
    for k, (col, u, z) in enumerate((((0.55, 0.22, 0.14), -0.1, 0.3), ((0.16, 0.38, 0.42), 0.1, 0.33),
                                     (CLOTH, 0.0, 0.37))):
        o = C.box(f.p(u, 0.02 * k, z), (0.42, 0.34, 0.09), 'gw_cloth', G, rot=(0.05 * k, -0.06, yaw + 0.1 * k))
        shade(o, col)
    # a fold hanging over the front edge
    o = C.box(f.p(0.08, -D / 2 - 0.02, 0.27), (0.26, 0.03, 0.16), 'gw_cloth', G, rot=(0.15, 0, yaw))
    shade(o, CLOTH)


def deflated(x, y, z, yaw, col, seed, s=1.0):
    """A deflated balloon folded flat: a low lumpy pad with the neck lying out."""
    o = C.sphere((x, y, z + 0.03), 0.3 * s, 'gw_cloth', G, segs=8, rings=4, scale=(1.0, 0.62, 0.13), rot=(0, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.03, 6.0, seed)
    paint(o, lambda a, b, s_=seed, c=col: mix(c, scale(c, 0.78), 0.5 + 0.6 * n2(a, b, 8, s_)))
    tube((x + 0.28 * s * math.cos(yaw), y + 0.28 * s * math.sin(yaw), z + 0.03),
         (x + 0.4 * s * math.cos(yaw), y + 0.4 * s * math.sin(yaw), z + 0.025), 0.03, 'gw_cloth',
         col=scale(col, 0.6), verts=6)


def bucket(x, y, col=STEEL_LIGHT):
    tube((x, y, 0.0), (x, y, 0.26), 0.11, 'gw_steel', col=col, verts=12, r1=0.135)
    C.torus((x, y, 0.255), 0.135, 0.012, 'gw_iron', G, maj=12, mn=3)
    shade(C.PARTS[-1], STEEL_DARK)
    beam((x - 0.13, y, 0.25), (x, y + 0.03, 0.4), 0.012, 'gw_iron', col=IRON)
    beam((x, y + 0.03, 0.4), (x + 0.13, y, 0.25), 0.012, 'gw_iron', col=IRON)


def oil_can(x, y, yaw):
    f = Frame(x, y, yaw)
    tube((x, y, 0.0), (x, y, 0.2), 0.08, 'gw_steel', col=(0.42, 0.08, 0.05), verts=10)
    tube((x, y, 0.2), (x, y, 0.25), 0.08, 'gw_steel', col=(0.42, 0.08, 0.05), verts=10, r1=0.03)
    tube(f.p(0.05, 0, 0.12), f.p(0.2, 0, 0.3), 0.012, 'brass', verts=5, r1=0.007)
    beam(f.p(-0.07, 0, 0.27), f.p(0.0, 0, 0.33), 0.015, 'gw_iron', col=IRON)
    beam(f.p(0.0, 0, 0.33), f.p(0.05, 0, 0.26), 0.015, 'gw_iron', col=IRON)


def stool(x, y):
    tube((x, y, 0.42), (x, y, 0.47), 0.17, 'timber', verts=10)
    wood(C.PARTS[-1])
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        beam((x + 0.17 * math.cos(a), y + 0.17 * math.sin(a), 0.0), (x + 0.09 * math.cos(a), y + 0.09 * math.sin(a),
                                                                    0.43), 0.04, 'timber_dark')


def test_stand(x, y, yaw):
    """A pressure test stand: a small steel table, a test bottle lying in cradles, a gauge on a post, a hand pump."""
    f = Frame(x, y, yaw)
    for u in (-0.32, 0.32):
        for v in (-0.17, 0.17):
            beam(f.p(u, v, 0.0), f.p(u, v, 0.5), 0.04, 'gw_iron', col=STEEL_DARK)
    C.box(f.p(0, 0, 0.51), (0.72, 0.42, 0.03), 'gw_steel', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], STEEL)
    beam(f.p(-0.32, -0.17, 0.18), f.p(0.32, -0.17, 0.18), 0.03, 'gw_iron', col=STEEL_DARK)
    for u in (-0.18, 0.18):
        C.box(f.p(u, 0, 0.56), (0.05, 0.22, 0.06), 'timber_dark', G, rot=(0, 0, yaw))
        wood(C.PARTS[-1], dark=True)
    gas_bottle(*f.p(-0.33, 0.0, 0.64), (0.12, 0.2, 0.15), 'gw_cloth', tilt_to=f.p(0.47, 0, 0.64), h=0.7, r=0.08, n=8)
    # gauge post
    tube(f.p(0.26, 0.12, 0.52), f.p(0.26, 0.12, 0.95), 0.025, 'gw_steel', col=STEEL_LIGHT, verts=6)
    dial(f.p(0.26, 0.1, 1.02), f.d(0, -1), 0.09)
    # hand pump lever
    beam(f.p(-0.26, 0.13, 0.52), f.p(-0.26, 0.13, 0.72), 0.06, 'gw_iron', col=STEEL_DARK)
    beam(f.p(-0.26, 0.13, 0.72), f.p(-0.02, 0.13, 0.86), 0.025, 'gw_iron', col=IRON)


def sign(x, y, yaw):
    """A warning sign without text: a yellow diamond with a dark border on a timber post."""
    beam((x, y, 0.0), (x, y, 1.05), 0.07, 'timber_dark')
    f = Frame(x, y, yaw)
    c = Vector(f.p(0, -0.05, 1.02))
    o = C.box(tuple(c), (0.36, 0.02, 0.36), 'gw_iron', G, rot=(0, math.pi / 4, yaw))
    shade(o, IRON)
    o = C.box(tuple(c + Vector(f.d(0, -0.012))), (0.29, 0.012, 0.29), 'gw_cloth', G, rot=(0, math.pi / 4, yaw))
    shade(o, YELLOW)
    # a dark flame mark in the middle (a shape, not text)
    o = C.sphere(tuple(c + Vector(f.d(0, -0.02)) + Vector((0, 0, -0.02))), 0.05, 'gw_iron', G, segs=6, rings=4,
                 scale=(0.8, 0.3, 1.4))
    shade(o, IRON)


def pipe_stack(x, y, yaw):
    """Pipe lengths with flanged ends, stacked three and two on two sleepers, with chocks."""
    f = Frame(x, y, yaw)
    L = 0.86
    for u in (-0.26, 0.26):
        plank(*f.p(u, 0, 0.04), 0.12, 0.5, 0.08, yaw=yaw, dark=True)
        for v in (-0.2, 0.2):
            plank(*f.p(u, v, 0.11), 0.1, 0.05, 0.06, yaw=yaw)
    r = 0.06
    for k, n in enumerate((3, 1)):
        for i in range(n):
            v = (i - (n - 1) / 2) * 0.13 + 0.065 * k
            z = 0.08 + r + k * 0.11
            a, b = Vector(f.p(-L / 2, v, z)), Vector(f.p(L / 2, v, z))
            tube(a, b, r, 'gw_steel', col=STEEL if (i + k) % 2 else STEEL_LIGHT, verts=8)
            flange(a, f.d(1, 0), r * 1.5, 0.03, verts=6)
            flange(b, f.d(1, 0), r * 1.5, 0.03, verts=6)


def windsock(x, y, along):
    """A windsock: a steel pole, a swivel arm, a hoop and a tapering striped cloth sock hanging at an angle."""
    top = 2.55
    tube((x, y, 0.0), (x, y, top), 0.045, 'gw_steel', col=STEEL_DARK, verts=8)
    tube((x, y, 0.0), (x, y, 0.12), 0.12, STONE_KEY, col=STONE[3], verts=8)
    tube((x, y, top), (x, y, top + 0.06), 0.06, 'brass', verts=8)
    d = Vector((along[0], along[1], 0.0)).normalized()
    mouth = Vector((x, y, top - 0.1)) + d * 0.12
    beam(Vector((x, y, top - 0.04)), mouth + Vector((0, 0, 0.1)), 0.03, 'gw_iron', col=IRON)
    droop = 0.38
    axis = (d * math.cos(droop) - Vector((0, 0, math.sin(droop)))).normalized()
    hoop = C.torus(tuple(mouth), 0.19, 0.02, 'gw_iron', G, rot=rot_to(axis), maj=12, mn=3)
    shade(hoop, IRON)
    L = 1.15
    for k in range(5):
        r0 = 0.185 - 0.025 * k
        r1 = 0.185 - 0.025 * (k + 1)
        a = mouth + axis * (L * k / 5)
        b = mouth + axis * (L * (k + 1) / 5) + Vector((0, 0, -0.012 * k))
        tube(a, b, r0, 'gw_cloth', col=(0.72, 0.18, 0.08) if k % 2 == 0 else (0.88, 0.85, 0.78), verts=8, r1=r1)


def lantern(px, py, ax, ay, h=1.9):
    """A lantern on an upright timber post: a cap, a braced arm toward (ax, ay), the lamp hanging under it."""
    beam((px, py, -0.04), (px, py, h), 0.13, 'timber_dark')
    plank(px, py, h + 0.03, 0.17, 0.17, 0.05)
    C.box((px, py, 0.06), (0.22, 0.22, 0.12), STONE_KEY, G)
    shade(C.PARTS[-1], STONE[3])
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lx, ly = px + ax * 0.42, py + ay * 0.42
    beam((lx, ly, h - 0.1), (lx, ly, h - 0.15), 0.015, 'gw_iron', col=IRON)
    C.box((lx, ly, h - 0.3), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    C.box((lx, ly, h - 0.14), (0.26, 0.26, 0.05), 'brass', G, rot=(0, 0, yaw))
    C.box((lx, ly, h - 0.45), (0.22, 0.22, 0.04), 'gw_iron', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], IRON)
    return lx, ly, h - 0.3


def stone(x, y, r, seed, col):
    o = C.sphere((x, y, r * 0.2), r, STONE_KEY, G, segs=6, rings=4, scale=(1.0, 0.8, 0.55), rot=(0, 0, rr.uniform(0, 3)))
    bake_scale()
    C.lumpy(o, 0.2 * r, 3.0, seed)
    paint(o, lambda a, b, s=seed, c=col: scale(c, 0.88 + 0.16 * n2(a, b, 7, s)))
    return o


# ---------------------------------------------------------------- ground detail (all under 0.03)

def stain_ring():
    """A dark stained ring round the curb: ragged outer edge, fading into the floor colour."""
    x, y = W
    n = 24
    radii = (CURB[0][0] - 0.05, CURB[0][0] + 0.18, CURB[0][0] + 0.42, CURB[0][0] + 0.62)
    verts, cols, faces = [], [], []
    for k, r in enumerate(radii):
        for i in range(n):
            a = 2 * math.pi * i / n
            rr_ = r + (0.16 * n2(math.cos(a) * 2, math.sin(a) * 2, 1.0, 41) if k >= 2 else 0.0)
            px, py = x + rr_ * math.cos(a), y + rr_ * math.sin(a)
            verts.append((px, py, 0.012 - 0.003 * k))
            t = (0.0, 0.25, 0.65, 1.0)[k]
            c = mix(STAIN, FLOOR, t + 0.2 * n2(px, py, 3.0, 43))
            cols.append(c)
    for k in range(len(radii) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append(((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i), (0, 0, 1)))
    return colmesh('stain', verts, faces, 'gw_ground', cols)


def gravel_patch(x, y, r, seed):
    n = 10
    verts, cols, faces = [(x, y, 0.016)], [GRAVEL], []
    for i in range(n):
        a = 2 * math.pi * i / n
        rr_ = r * (1 + 0.3 * n2(math.cos(a) * 1.5, math.sin(a) * 1.5, 1.0, seed))
        verts.append((x + rr_ * math.cos(a), y + rr_ * math.sin(a), 0.006))
        cols.append(mix(GRAVEL, FLOOR, 0.6))
    for i in range(n):
        faces.append(((0, 1 + i, 1 + (i + 1) % n), (0, 0, 1)))
    colmesh('gravel', verts, faces, 'gw_ground', cols)


def trench(p0, p1, n):
    """Shallow trench covers: steel plates and planks laid flush along a buried pipe."""
    p0, p1 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
    d = p1 - p0
    yaw = math.atan2(d.y, d.x)
    step = d.length / n
    for k in range(n):
        c = p0 + d * ((k + 0.5) / n)
        if k % 3 == 1:
            o = C.box((c.x, c.y, 0.012), (step - 0.03, 0.3, 0.02), 'timber_dark', G, rot=(0, 0, yaw))
            wood(o, dark=True)
        else:
            o = C.box((c.x, c.y, 0.012), (step - 0.03, 0.3, 0.02), 'gw_iron', G, rot=(0, 0, yaw))
            shade(o, scale(STEEL_DARK, 0.7 + 0.15 * (k % 2)))
    # a gravel edge along both sides
    for s in (-1, 1):
        a = p0 + Vector((-math.sin(yaw), math.cos(yaw), 0)) * 0.19 * s
        o = C.box(tuple((a + a + d) / 2 + Vector((0, 0, 0.006))), (d.length, 0.06, 0.012), 'gw_ground', G,
                  rot=(0, 0, yaw))
        shade(o, mix(GRAVEL, FLOOR, 0.3))


def pebbles(count, seed):
    r = random.Random(seed)
    placed = tries = 0
    while placed < count and tries < count * 40:
        tries += 1
        a, d = r.uniform(0, 2 * math.pi), 3.6 * math.sqrt(r.random())
        x, y = d * math.cos(a), d * math.sin(a)
        s = r.uniform(0.035, 0.07)
        if not free(x, y, s + 0.05):
            continue
        stone(x, y, s, 600 + placed, r.choice((STONE[1], STONE[3], (0.4, 0.38, 0.35), GRAVEL)))
        placed += 1


# ---------------------------------------------------------------- checks

def check_parts():
    """Name the part that breaks the site contract, and print a triangle tally per section."""
    import bpy
    bpy.context.view_layer.update()
    marks = sorted(SECTIONS)
    tally = {}
    for i, o in enumerate(C.PARTS):
        label = '?'
        for start, lab in marks:
            if start <= i:
                label = lab
        mw = o.matrix_world
        o.data.calc_loop_triangles()
        tally[label] = tally.get(label, 0) + len(o.data.loop_triangles)
        for v in o.data.vertices:
            p = mw @ v.co
            if math.hypot(p.x, p.y) > 3.985:
                raise RuntimeError('well: part %d (%s, after "%s") reaches %.3f' % (i, o.name, label,
                                                                                    math.hypot(p.x, p.y)))
            for rect, what in ((YARD, 'yard'), (CRATE, 'crate space')):
                x0, x1, y0, y1 = rect
                if x0 <= p.x <= x1 and y0 <= p.y <= y1 and p.z > 0.1:
                    raise RuntimeError('well: part %d (%s, after "%s") is %.3f high in the %s'
                                       % (i, o.name, label, p.z, what))
    print('WELL_TALLY', sorted(tally.items(), key=lambda kv: -kv[1]))


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('gw_steel', 'plaster', STEEL)
    api.tint('gw_iron', 'plaster', IRON)
    api.tint('gw_cloth', 'plaster', CLOTH)
    api.tint('gw_rope', 'plaster', ROPE)
    api.tint('gw_ground', 'plaster', STAIN)
    api.tint('gw_sack', 'plaster', BURLAP[0])
    api.tint(STONE_KEY, 'plaster', STONE[0])

    # footprints of the works
    claim(W[0], W[1], CURB[0][0] + 0.05, 'curb')
    claim_rect((0.0, STAND_X - 0.1, PIPE_Y - 0.3, PIPE_Y + 0.3), 'pipe run')
    claim_rect((STAND_X - 0.35, STAND_X + 0.35, -0.12, 2.42), 'stand')
    claim_rect((RACK_X[0] - 0.2, RACK_X[1] + 0.1, RACK_Y - 0.3, RACK_Y + 0.25), 'rack')

    section('curb')
    curb()
    section('wellhead')
    wellhead()
    section('tripod')
    tripod()
    section('pipe run')
    pipe_run(W[0] + 0.76)
    section('stand')
    stand()
    for k in range(3):
        section('balloon %d' % k)
        balloon(k, api)
    section('rack')
    rack_frame()
    section('tanks')
    tanks_state(api)

    # lanterns: one at the front left of the wellhead, one at the front of the stand
    glows = []
    for k, (px, py, ax, ay) in enumerate(((-1.35, -0.6, 0.8, -0.6), (2.25, -0.35, -0.8, -0.6))):
        claim(px, py, 0.14, 'lantern %d' % k)
        glows.append(lantern(px, py, ax, ay))

    # props
    claim(2.85, -1.0, 0.45, 'cart')
    cart(2.85, -1.0, 2.6)
    claim(0.5, -0.72, 0.5, 'service bench')
    top = bench(0.5, -0.72, 0.1)
    spare_valve(0.3, -0.74, top, 0.3)
    spanner(0.72, -0.7, top, -0.4)
    claim(-0.75, -0.85, 0.2, 'rope coil')
    coil(-0.75, -0.85, ROPE)
    beam((-0.62, -0.82, 0.12), (-0.45, -1.05, 0.02), 0.028, 'gw_rope', col=ROPE)
    claim(-0.22, -1.0, 0.15, 'bucket')
    bucket(-0.22, -1.0)
    claim(-1.05, -1.06, 0.1, 'oil can')
    oil_can(-1.05, -1.06, 0.6)
    claim(-2.7, -1.75, 0.45, 'sandbags front')
    sandbags(-2.7, -1.75, 0.5, 300, rows=(3, 2))
    claim(2.6, -1.95, 0.48, 'pipe stack')
    pipe_stack(2.6, -1.95, 0.6)
    claim(1.45, -1.0, 0.15, 'sign')
    sign(1.45, -1.0, -0.2)
    claim(-3.1, 0.9, 0.48, 'tool board')
    tool_board(-3.1, 0.9, -0.12)
    claim(-2.8, 1.75, 0.38, 'test stand')
    test_stand(-2.8, 1.75, 0.5)
    claim(-2.05, 1.2, 0.2, 'stool')
    stool(-2.05, 1.2)
    claim(0.45, 2.6, 0.4, 'cloth crate')
    crate_of_cloth(0.45, 2.6, 0.25)
    claim(1.3, 3.05, 0.5, 'cloth bench')
    top = bench(1.3, 3.05, -0.3, length=0.95, depth=0.42, h=0.4)
    f = Frame(1.3, 3.05, -0.3)
    deflated(*f.p(-0.22, 0.0)[:2], top, -0.1, (0.5, 0.24, 0.17), 71)
    deflated(*f.p(0.2, 0.02)[:2], top, 0.3, (0.18, 0.36, 0.4), 72, s=0.9)
    deflated(*f.p(0.0, 0.0)[:2], top + 0.04, 1.6, (0.6, 0.48, 0.24), 73, s=0.8)
    claim(2.4, 2.6, 0.3, 'sandbags back')
    sandbags(2.4, 2.6, 1.1, 320, rows=(2, 1))
    claim(2.38, 1.48, 0.24, 'hose coil')
    coil(2.38, 1.48, HOSE, r=0.17, k_n=3, w=0.03)
    tube((2.5, 1.3, 0.06), (2.62, 1.18, 0.05), 0.035, 'brass', verts=8)
    claim(3.25, -0.2, 0.15, 'windsock')
    windsock(3.25, -0.2, (-1.0, 0.3))

    # ground detail
    section('ground')
    stain_ring()
    for k, (gx, gy, gr) in enumerate(((1.05, -0.15, 0.28), (2.75, 0.35, 0.3), (-0.3, -0.55, 0.22),
                                      (-1.55, 2.2, 0.26), (1.1, 1.75, 0.24))):
        gravel_patch(gx, gy, gr, 80 + k)
    trench((-2.9, -0.12), (-1.62, 0.38), 5)

    check_parts()
    for lx_, ly_, lz_ in glows:
        api.glow('lantern', round(lx_, 3), round(lz_, 3), round(-ly_, 3))
    api.crates(*CRATE_AT)
