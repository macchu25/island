"""Tháp tách khí (`air`): paired distillation columns with a helical condenser, on a paved stone pad.

A tall brass column stands on a two-course stone plinth with a chamfered top and brass anchor bolts. It is built in
sections with bolted flanges, riveted bands, a round porthole and a bolted inspection hatch with brass rims, a plain
nameplate, three guy lugs under the domed cap, two with guy wires to stone anchors, and a finial. A round pipe winds five
turns round it from a drain stub over a drip tray at its foot to a flanged nozzle under the cap. At two thirds height
a timber-decked platform on brass brackets carries a rail with a top bar and a mid bar, open where the ladder (with
stand-off brackets) arrives. A white insulated column with cladding seams, strap bands with buckles and a relief valve
on its cap stands beside it; a round insulated pipe with an elbow and a support post runs from the brass column to a
flanged nozzle on the white cap. The valve wheel turns on a valve body in a bypass loop at the white column's foot.
State part `frost` (lab): frost sleeves hugging the coil, tapered icicles of mixed lengths under the platform, frost on
the drain stub, the drip tray rim and the plinth tops.
Props: a rack of three gas bottles with a chain and valve caps, an empty rack with a bottle lying by it, a hand truck
with a bottle, a hose reel, a gauge panel on a post piped to the white column, a tool chest, a crate of spare
fittings, a step stool, an oil can, a bucket, a rope coil, a workbench with a spanner and a spare valve wheel, a warning
post, insulated pipe lengths on sleepers, and two lanterns on posts. The ground: a paved pad with a ragged front edge,
a low kerb round the back, and a gravel rim with stones that sinks into the grass.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: plaster (white, iron, cloth, gravel), brass, timber, STONE_KEY's slot and glow:lantern in the static
node; `frost` is plaster only; `wheel` is brass only: 7 draw calls.
"""
import math
import random

from mathutils import Vector, noise

G = 'air'
R_SAFE = 3.88                           # footprints stay inside this radius (site r 4)
R_MESH = 3.95                           # ground vertices are pulled back inside this radius
YARD = (-1.95, 1.95, -3.1, -1.3)        # the yard's standing area (Blender x0, x1, y0, y1): nothing above 0.1
CRATE = (-3.51, -2.01, -1.61, -0.71)    # the crate stack space (api.crates(-2.76, 1.16)): nothing above 0.1
CRATE_AT = (-2.76, 1.16)                # three.js x, z

B = (-0.67, 1.04)                       # the brass column's axis
BR = 0.61
B_BASE = 0.44                           # top of its plinth
B_TOP = 5.93                            # top of its shell, where the cap starts
W = (1.11, 1.62)                        # the white column's axis
WR = 0.42
W_BASE = 0.40
W_TOP = 3.90

# the coil: five turns round the brass column, starting on the left (-x) at z COIL_Z0
COIL_R, COIL_T = 0.735, 0.078
COIL_N = 16                             # stations per turn
COIL_DZ = 1.032 / COIL_N
COIL_Z0 = 0.55
COIL_A0 = math.pi
COIL_END = 5 * COIL_N

DECK_Z = 3.95                           # top of the platform deck
DECK_R0, DECK_R1 = 0.86, 1.16           # the deck is a ring outside the coil
RAIL_R = 1.12
LADDER_Y = B[1] - DECK_R1 - 0.07
HUB = (1.10, 0.58, 1.16)                # the valve wheel's hub (the mover's axis passes through it, along y)
RISER_Y = 0.86

PAD_C = (0.15, 1.2)
PAD_R = (2.45, 1.9)
KERB_A = (math.radians(-28), math.radians(208))   # the kerb runs round the back between these angles

# vertex colours are linear: 0.2 linear is about 0.48 on screen
WHITE = (0.84, 0.9, 0.92)
WHITE_SEAM = (0.6, 0.66, 0.69)
ICE = (0.8, 0.93, 1.0)
IRON = (0.05, 0.05, 0.06)
STEEL = (0.17, 0.19, 0.21)
STEEL_DARK = (0.09, 0.1, 0.11)
GLASS = (0.03, 0.06, 0.09)
STONE = [(1.0, 0.82, 0.62), (0.94, 0.77, 0.58), (1.0, 0.86, 0.68), (0.88, 0.72, 0.56)]   # warm: the texture is blue-grey
STONE_LIGHT = (1.0, 0.9, 0.74)
WOOD = [(1.0, 0.93, 0.84), (0.93, 0.85, 0.75), (0.86, 0.77, 0.67), (1.0, 0.89, 0.74), (0.8, 0.72, 0.63)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
ROPE = (0.66, 0.5, 0.3)
HOSE = (0.06, 0.06, 0.06)
CLOTH = (0.78, 0.72, 0.6)
DIAL = (0.86, 0.84, 0.76)
YELLOW = (0.85, 0.62, 0.08)
RED = (0.42, 0.08, 0.05)
GREEN = (0.1, 0.22, 0.14)
BLUE = (0.12, 0.25, 0.5)
BRASS_PAINT = (0.75, 0.52, 0.16)        # brass bits on plaster parts
GRAVEL = (0.62, 0.58, 0.5)
GRAVEL_DARK = (0.4, 0.38, 0.34)
GRASS = (0.16, 0.22, 0.09)

STONE_KEY = 'air_stone'                 # pad, kerb, stones, bases: the stone-slabs slot (its texture draws the slabs)
STONE_SLOT = 'stone-slabs'
PLINTH_KEY = 'air_plinth'               # plinth blocks: plaster, lighter than the dark slab texture; joints are geometry
PLINTH = [(0.46, 0.42, 0.36), (0.41, 0.38, 0.33), (0.5, 0.45, 0.38), (0.38, 0.35, 0.31)]
PLINTH_CAP = (0.52, 0.48, 0.41)
rr = random.Random(6230)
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
        raise RuntimeError('air: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    for rect, name in ((YARD, 'the yard'), (CRATE, 'the crate space')):
        if rect_gap(x, y, rect) < r + 0.08:
            raise RuntimeError('air: %s at (%.2f, %.2f) r %.2f reaches into %s' % (what, x, y, r, name))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('air: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    for rect, ow in RECTS:
        if rect_gap(x, y, rect) < r - 1e-6:
            raise RuntimeError('air: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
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


def tube(p0, p1, r, mkey, col=None, verts=10, r1=None, smooth=True, caps=True):
    """A round bar (pipe, post, bottle) from p0 to p1; r1 tapers it toward p1."""
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    o = C.cyl(tuple((p0 + p1) / 2), r, v.length, mkey, G, verts=verts, r_top=r1, rot=rot_to(v), smooth=smooth,
              caps=caps)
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
    """A valve handwheel: a rim, crossed spokes and a hub, in the plane across `axis`. Returns its parts."""
    a, u, w = perp(axis)
    c = Vector(c)
    parts = [C.torus(tuple(c), R, R * 0.14, mkey, G, rot=rot_to(a), maj=maj, mn=3)]
    if col:
        shade(parts[0], col)
    for k in range(spokes):
        t = math.pi * k / spokes
        d = u * math.cos(t) + w * math.sin(t)
        parts.append(beam(c - d * R, c + d * R, R * 0.14, mkey, col=col))
    parts.append(tube(c - a * R * 0.18, c + a * R * 0.18, R * 0.22, mkey, col=col, verts=6))
    return parts


def dial(c, facing, R, mkey_rim='brass', rim_col=None):
    """A pressure gauge: a cream face with a dark needle in a brass rim, facing `facing`."""
    f = Vector(facing).normalized()
    c = Vector(c)
    tube(c - f * 0.03, c + f * 0.01, R, 'air_cloth', col=DIAL, verts=10)
    o = C.torus(tuple(c + f * 0.012), R, R * 0.16, mkey_rim, G, rot=rot_to(f), maj=12, mn=3)
    if rim_col:
        shade(o, rim_col)
    _, u, w = perp(f)
    needle = (u * 0.5 + w * 0.85).normalized()
    beam(c + f * 0.016, c + f * 0.016 + needle * R * 0.75, R * 0.12, 'air_iron', col=IRON, d=0.01)


def flange(c, axis, R, th, mkey='brass', col=None, verts=12):
    a = Vector(axis).normalized()
    return tube(Vector(c) - a * th / 2, Vector(c) + a * th / 2, R, mkey, col=col, verts=verts, smooth=False)


def ring_band(cx, cy, z, r, h, mkey, col=None, verts=24):
    """A band round a column: an open cylinder (no caps), h high, centred at z."""
    o = C.cyl((cx, cy, z), r, h, mkey, G, verts=verts, caps=False)
    if col is not None:
        shade(o, col)
    return o


def on_column(cx, cy, r, a, z):
    """The point on a column's surface at angle a and height z, and the outward direction there."""
    d = Vector((math.cos(a), math.sin(a), 0.0))
    return Vector((cx, cy, z)) + d * r, d


def dome(cx, cy, z, r, mkey, col=None, segs=24, rings=8, k=0.62):
    """A domed cap: the upper half of a squashed sphere."""
    o = C.sphere((0, 0, 0), r, mkey, G, segs=segs, rings=rings, scale=(1, 1, k))
    bake_scale()
    C.cut_below(o, z=-0.01)
    o.location = (cx, cy, z)
    if col is not None:
        shade(o, col)
    return o


# ---------------------------------------------------------------- plinths

def ring_block(cx, cy, r0, r1, a0, a1, z0, z1, col, n=1, mkey=None):
    """A block of a round course: the ring sector between radii r0, r1 and angles a0, a1 (no bottom face)."""
    verts, faces = [], []
    for k in range(n + 1):
        a = a0 + (a1 - a0) * k / n
        ca, sa = math.cos(a), math.sin(a)
        for r in (r0, r1):
            for z in (z0, z1):
                verts.append((cx + r * ca, cy + r * sa, z))

    def v(k, ri, zi):
        return 4 * k + 2 * ri + zi
    for k in range(n):
        am = a0 + (a1 - a0) * (k + 0.5) / n
        out = (math.cos(am), math.sin(am), 0.0)
        faces.append(((v(k, 1, 0), v(k + 1, 1, 0), v(k + 1, 1, 1), v(k, 1, 1)), out))
        faces.append(((v(k, 0, 1), v(k + 1, 0, 1), v(k + 1, 1, 1), v(k, 1, 1)), (0, 0, 1)))
    for k, a in ((0, a0 - math.pi / 2), (n, a1 + math.pi / 2)):
        faces.append(((v(k, 0, 0), v(k, 1, 0), v(k, 1, 1), v(k, 0, 1)), (math.cos(a), math.sin(a), 0.0)))
    return colmesh('course block', verts, faces, mkey or STONE_KEY, [col] * len(verts), smooth=False)


def plinth(cx, cy, courses, chamfer, bolts_r, n_bolts):
    """Stone courses of blocks (each a ring of blocks with joints), a chamfered cap ring and brass anchor bolts
    on the ledge of the lower course."""
    for k, (r0, r1, z0, z1, n) in enumerate(courses):
        step = 2 * math.pi / n
        off = 0.5 * (k % 2)
        for i in range(n):
            a0 = (i + off) * step + 0.014
            a1 = (i + 1 + off) * step - 0.014
            j = 0.012 * rr.uniform(-1, 1)
            col = scale(rr.choice(PLINTH), 0.9 + 0.14 * rr.random())
            ring_block(cx, cy, r0, r1 + j, a0, a1, z0, z1 + 0.4 * j, col, n=2 if r1 > 0.8 else 1, mkey=PLINTH_KEY)
    r_lo, r_hi, z0, z1 = chamfer
    o = C.cyl((cx, cy, (z0 + z1) / 2), r_lo, z1 - z0, PLINTH_KEY, G, verts=24, r_top=r_hi)
    shade(o, PLINTH_CAP)
    zb = courses[0][3]
    for i in range(n_bolts):
        a = 2 * math.pi * (i + 0.25) / n_bolts
        x, y = cx + bolts_r * math.cos(a), cy + bolts_r * math.sin(a)
        C.box((x, y, zb + 0.03), (0.06, 0.06, 0.06), 'brass', G, rot=(0, 0, a))


# ---------------------------------------------------------------- the brass column and its coil

def coil_z(s):
    return COIL_Z0 + s * COIL_DZ


def coil(first, last, radius, mkey, sides=8, cols=None):
    """Sweep a round pipe along the helix. The radial vector is perpendicular to the tangent, so the rings meet
    without twisting at the turn boundaries."""
    x, y = B
    vertices, faces = [], []
    pitch = COIL_DZ * COIL_N / math.tau
    for station in range(first, last + 1):
        angle = COIL_A0 + station * math.tau / COIL_N
        radial = Vector((math.cos(angle), math.sin(angle), 0))
        tangent = Vector((-COIL_R * math.sin(angle), COIL_R * math.cos(angle), pitch)).normalized()
        normal = tangent.cross(radial)
        center = Vector((x, y, coil_z(station))) + COIL_R * radial
        for k in range(sides):
            phi = k * math.tau / sides
            vertices.append(tuple(center + radius * (math.cos(phi) * radial + math.sin(phi) * normal)))
            if station > first:
                a = (station - first) * sides + k
                b = (station - first) * sides + (k + 1) % sides
                faces.append((a - sides, b - sides, b, a))
    o = C.mesh('wound pipe', vertices, faces, mkey, G, smooth=True)
    if cols:
        c0 = cols
        paint(o, lambda px, py, c=c0: mix(c[0], c[1], 0.5 + 0.7 * n2(px, py, 9.0, 17)))
    return o


def brass_column():
    x, y = B
    # the shell, in one open tube (the plinth and the cap close it)
    tube((x, y, B_BASE), (x, y, B_TOP), BR, 'brass', verts=24, caps=False)
    # base flange with bolts on the plinth
    flange((x, y, B_BASE + 0.03), (0, 0, 1), 0.7, 0.06, verts=24)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        C.box((x + 0.665 * math.cos(a), y + 0.665 * math.sin(a), B_BASE + 0.075), (0.04, 0.04, 0.035), 'brass', G,
              rot=(0, 0, a))
    # flanged section joints, bolt heads round each
    for z in (1.85, 3.35, 4.85):
        flange((x, y, z), (0, 0, 1), 0.665, 0.07, verts=24)
        for i in range(6):
            a = math.radians(195 + 30 * i)
            C.box((x + 0.648 * math.cos(a), y + 0.648 * math.sin(a), z), (0.04, 0.035, 0.1), 'brass', G,
                  rot=(0, 0, a))
    # riveted bands: dark brass straps with a row of rivet heads
    for z in (0.8, 2.75, 4.25, 5.35):
        ring_band(x, y, z, BR + 0.012, 0.075, 'air_bronze')
        for i in range(5):
            a = math.radians(200 + 35 * i + 12 * (z > 3))
            p, d = on_column(x, y, BR + 0.022, a, z)
            C.box(tuple(p), (0.03, 0.03, 0.03), 'brass', G, rot=(0, 0, a))
    # the porthole: dark glass in a bolted brass rim (front right)
    a = math.radians(300)
    p, d = on_column(x, y, BR, a, 2.42)
    tube(p - d * 0.01, p + d * 0.025, 0.115, 'air_iron', col=GLASS, verts=12)
    C.torus(tuple(p + d * 0.025), 0.12, 0.028, 'brass', G, rot=rot_to(d), maj=12, mn=4)
    _, u, w = perp(d)
    for k in range(6):
        t = 2 * math.pi * k / 6
        q = p + d * 0.03 + (u * math.cos(t) + w * math.sin(t)) * 0.165
        C.box(tuple(q), (0.028, 0.028, 0.028), 'brass', G, rot=rot_to(d))
    # the inspection hatch: an iron plate in a brass frame, two hinges and a handle (front left)
    a = math.radians(236)
    p, d = on_column(x, y, BR, a, 1.22)
    yaw = a + math.pi / 2
    C.box(tuple(p + d * 0.012), (0.3, 0.03, 0.38), 'brass', G, rot=(0, 0, yaw))
    o = C.box(tuple(p + d * 0.03), (0.24, 0.02, 0.32), 'air_iron', G, rot=(0, 0, yaw))
    shade(o, STEEL)
    t = Vector((math.cos(yaw), math.sin(yaw), 0))
    for dz in (-0.1, 0.1):
        C.box(tuple(p + d * 0.04 - t * 0.12 + Vector((0, 0, dz))), (0.07, 0.025, 0.045), 'brass', G, rot=(0, 0, yaw))
    beam(p + d * 0.05 + t * 0.08 + Vector((0, 0, -0.06)), p + d * 0.05 + t * 0.08 + Vector((0, 0, 0.06)), 0.025,
         'brass')
    for k in range(4):
        q = p + d * 0.03 + t * (0.12 if k % 2 else -0.12) + Vector((0, 0, 0.16 if k < 2 else -0.16))
        C.box(tuple(q), (0.025, 0.025, 0.025), 'brass', G)
    # the nameplate without text: a cream plate on a dark border, four rivets
    a = math.radians(322)
    p, d = on_column(x, y, BR, a, 1.47)
    yaw = a + math.pi / 2
    t = Vector((math.cos(yaw), math.sin(yaw), 0))
    o = C.box(tuple(p + d * 0.01), (0.36, 0.02, 0.2), 'air_iron', G, rot=(0, 0, yaw))
    shade(o, STEEL_DARK)
    o = C.box(tuple(p + d * 0.022), (0.31, 0.012, 0.15), 'air_cloth', G, rot=(0, 0, yaw))
    shade(o, (0.82, 0.74, 0.5))
    for su in (-1, 1):
        for sz in (-1, 1):
            C.box(tuple(p + d * 0.03 + t * 0.13 * su + Vector((0, 0, 0.055 * sz))), (0.022, 0.022, 0.022), 'brass', G)
    # the cap: a brass band, the dome, and a finial (neck, ball, spike)
    ring_band(x, y, B_TOP - 0.02, BR + 0.015, 0.09, 'air_bronze')
    dome(x, y, B_TOP, BR, 'brass')
    top = B_TOP + BR * 0.62
    tube((x, y, top - 0.04), (x, y, top + 0.08), 0.1, 'brass', verts=10, r1=0.07)
    C.torus((x, y, top + 0.08), 0.075, 0.02, 'brass', G, maj=10, mn=3)
    C.sphere((x, y, top + 0.17), 0.075, 'brass', G, segs=10, rings=6)
    tube((x, y, top + 0.23), (x, y, top + 0.4), 0.03, 'brass', verts=6, r1=0.004)
    return top + 0.4


def guys():
    """Three guy lugs under the cap, a wire from each to a stone anchor with a turnbuckle."""
    x, y = B
    zl = 5.8
    for k, (deg, D) in enumerate(((40, 2.85), (175, 2.82), (315, None))):
        a = math.radians(deg)
        p, d = on_column(x, y, BR, a, zl)
        C.box(tuple(p + d * 0.04), (0.09, 0.05, 0.14), 'brass', G, rot=(0, 0, a))
        eye = p + d * 0.09
        C.torus(tuple(eye), 0.04, 0.012, 'brass', G, rot=(math.pi / 2, 0, a + math.pi / 2), maj=8, mn=3)
        if D is None:
            continue            # the front lug has no wire: it would cross the white column and the wheel
        ax, ay = x + D * math.cos(a), y + D * math.sin(a)
        claim(ax, ay, 0.16, 'guy anchor %d' % k)
        o = C.box((ax, ay, 0.04), (0.26, 0.2, 0.08), STONE_KEY, G, rot=(0, 0, a + 0.1))
        shade(o, STONE[3])
        foot = Vector((ax, ay, 0.12))
        C.torus(tuple(foot), 0.035, 0.012, 'air_iron', G, rot=(math.pi / 2, 0, a + math.pi / 2), maj=8, mn=3)
        shade(C.PARTS[-1], IRON)
        v = (eye - foot).normalized()
        tb0 = foot + v * 0.05
        tb1 = foot + v * 0.3
        tube(tb0, tb1, 0.022, 'brass', verts=6)
        beam(tb1, eye, 0.016, 'air_iron', col=STEEL)
        # check the wire clears the platform rail
        for zz in (DECK_Z, DECK_Z + 0.5):
            t = (eye.z - zz) / (eye.z - foot.z)
            q = eye + (foot - eye) * t
            if math.hypot(q.x - x, q.y - y) < RAIL_R + 0.06:
                raise RuntimeError('air: guy wire %d meets the platform rail at z %.2f' % (k, zz))


def coil_ends(frost):
    """The coil's foot: a stub out to the left, an elbow down to a drain valve over the drip tray; its head: a
    nozzle into the column under the cap. Frost on the foot stub goes to `frost`."""
    x, y = B
    p0 = Vector((x - COIL_R, y, coil_z(0)))
    q = Vector((-2.02, y, coil_z(0)))
    tube(p0, q, COIL_T, 'brass', verts=8)
    C.sphere(tuple(q), COIL_T * 1.15, 'brass', G, segs=8, rings=5)
    tube(q, q - Vector((0, 0, 0.2)), COIL_T, 'brass', verts=8)
    flange(q - Vector((0, 0, 0.2)), (0, 0, 1), 0.11, 0.03, verts=10)
    C.box(tuple(q - Vector((0, 0, 0.27))), (0.13, 0.13, 0.11), 'brass', G)
    handwheel(q + Vector((0.12, 0, -0.27)), (1, 0, 0), 0.07, maj=8)
    tube(q - Vector((0, 0, 0.32)), q - Vector((0, 0, 0.4)), 0.025, 'brass', verts=6)
    frost.append(tube(p0 + Vector((-0.12, 0, 0)), q + Vector((0.08, 0, 0)), COIL_T + 0.018, 'ice', col=ICE, verts=8))
    # the head nozzle under the cap
    s1 = coil_z(COIL_END)
    p1 = Vector((x - COIL_R, y, s1))
    tube(p1, Vector((x - BR + 0.02, y, s1)), COIL_T, 'brass', verts=8)
    flange((x - BR - 0.04, y, s1), (1, 0, 0), 0.12, 0.035, verts=10)
    C.sphere(tuple(p1), COIL_T, 'brass', G, segs=8, rings=5)


# ---------------------------------------------------------------- the platform and the ladder

def platform(frost):
    x, y = B
    gap = math.radians(270)
    # deck boards: a ring of timber sectors with joints
    n = 26
    for i in range(n):
        a0 = 2 * math.pi * i / n + 0.012
        a1 = 2 * math.pi * (i + 1) / n - 0.012
        ring_block(x, y, DECK_R0, DECK_R1 - 0.02 * (i % 3 == 1), a0, a1, DECK_Z - 0.05, DECK_Z,
                   rr.choice(WOOD), n=1, mkey='timber')
    # the toe band round the edge
    ring_band(x, y, DECK_Z - 0.01, DECK_R1 + 0.008, 0.09, 'brass', verts=32)
    # under the deck: radial joists from the column, brackets, a chord ring
    pts = []
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        p, d = on_column(x, y, BR, a, DECK_Z - 0.08)
        beam(p, p + d * (DECK_R1 - BR - 0.02), 0.06, 'brass')
        q, _ = on_column(x, y, BR, a, 3.4)
        beam(q, p + d * (0.98 - BR), 0.05, 'brass')
        pts.append(p + d * (1.0 - BR) + Vector((0, 0, -0.02)))
    # the rail: posts every 22.5 degrees except at the ladder, a top bar and a mid bar between posts
    posts = []
    for k in range(1, 16):
        a = gap + 2 * math.pi * k / 16
        p, _ = on_column(x, y, RAIL_R, a, DECK_Z)
        beam(p, p + Vector((0, 0, 0.55)), 0.045, 'brass')
        posts.append(p)
    for z in (0.53, 0.27):
        for a_, b_ in zip(posts, posts[1:]):
            beam(a_ + Vector((0, 0, z)), b_ + Vector((0, 0, z)), 0.04 if z > 0.5 else 0.03, 'brass')
    # icicles under the deck edge: tapered, of mixed lengths (frost)
    r = random.Random(77)
    for k in range(22):
        a = gap + math.radians(16) + (2 * math.pi - math.radians(32)) * (k + r.uniform(0.1, 0.9)) / 22
        L = r.choice((0.14, 0.2, 0.26, 0.34, 0.44)) * r.uniform(0.85, 1.15)
        p, _ = on_column(x, y, DECK_R1 - 0.03, a, DECK_Z - 0.05)
        frost.append(tube(p - Vector((0, 0, L)), p, 0.004, 'ice', col=ICE, verts=5, r1=0.03 + 0.02 * (L > 0.3),
                          caps=False))
    # frost along the deck edge
    frost.append(ring_band(x, y, DECK_Z - 0.06, DECK_R1 + 0.014, 0.035, 'ice', col=ICE, verts=32))


def ladder():
    """A ladder from the ground to the platform's gap, its stiles rising above the deck as hand holds, held off the
    column by three brackets."""
    x, y = B[0], LADDER_Y
    top = DECK_Z + 0.85
    for dx in (-0.2, 0.2):
        beam((x + dx, y, 0.0), (x + dx, y, top), 0.055, 'brass')
        C.box((x + dx, y, 0.02), (0.1, 0.1, 0.04), 'brass', G)
        # hand hold: the stile bends in to the deck
        beam((x + dx, y, top), (x + dx, y + 0.22, top - 0.25), 0.045, 'brass')
    for j in range(15):
        z = 0.26 + j * 0.27
        beam((x - 0.2, y, z), (x + 0.2, y, z), 0.035, 'brass')
    # stand-off brackets between the coil's turns (the coil crosses the front at 0.81 + 1.032 k)
    for z in (1.32, 2.36, 3.39):
        for dx in (-0.2, 0.2):
            yc = B[1] - math.sqrt(BR * BR - dx * dx)
            beam((x + dx, y, z), (x + dx, yc + 0.01, z), 0.04, 'brass')
        beam((x - 0.2, yc - 0.02, z), (x + 0.2, yc - 0.02, z), 0.04, 'brass')


# ---------------------------------------------------------------- the white column, the transfer pipe, the valve

def white_column():
    x, y = W
    tube((x, y, W_BASE), (x, y, W_TOP), WR, 'enamel', col=WHITE, verts=24, caps=False)
    # cladding: horizontal seams and vertical seams
    for z in (0.95, 1.55, 2.6, 3.2):
        ring_band(x, y, z, WR + 0.006, 0.02, 'enamel', col=WHITE_SEAM)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        p, d = on_column(x, y, WR + 0.004, a, 0)
        C.box(tuple(p + Vector((0, 0, (W_BASE + W_TOP) / 2))), (0.018, 0.012, W_TOP - W_BASE - 0.1), 'enamel', G,
              rot=(0, 0, a + math.pi / 2))
        shade(C.PARTS[-1], WHITE_SEAM)
    # strap bands with buckles
    for z in (1.25, 2.3, 3.5):
        ring_band(x, y, z, WR + 0.014, 0.055, 'brass')
        a = math.radians(285)
        p, d = on_column(x, y, WR + 0.03, a, z)
        C.box(tuple(p), (0.09, 0.035, 0.08), 'brass', G, rot=(0, 0, a + math.pi / 2))
        C.box(tuple(p + d * 0.02), (0.03, 0.03, 0.1), 'brass', G, rot=(0, 0, a + math.pi / 2))
    # base ring and the cap
    flange((x, y, W_BASE + 0.03), (0, 0, 1), WR + 0.06, 0.06, verts=24)
    ring_band(x, y, W_TOP - 0.02, WR + 0.012, 0.07, 'brass')
    dome(x, y, W_TOP, WR, 'enamel', col=WHITE, segs=20, rings=6, k=0.64)
    # the relief valve on the cap, to the front left
    rx, ry = x - 0.17, y - 0.14
    rz = W_TOP + 0.64 * math.sqrt(max(0.0, WR * WR - 0.17 ** 2 - 0.14 ** 2)) - 0.03
    tube((rx, ry, rz), (rx, ry, rz + 0.12), 0.045, 'brass', verts=8)
    flange((rx, ry, rz + 0.12), (0, 0, 1), 0.07, 0.025, verts=8)
    tube((rx, ry, rz + 0.13), (rx, ry, rz + 0.26), 0.05, 'brass', verts=8, r1=0.035)
    tube((rx, ry, rz + 0.26), (rx, ry, rz + 0.33), 0.012, 'brass', verts=5)
    C.box((rx, ry, rz + 0.33), (0.1, 0.02, 0.02), 'brass', G)
    tube((rx, ry, rz + 0.08), (rx - 0.12, ry - 0.06, rz + 0.08), 0.025, 'brass', verts=6)
    # the gauge facing the operator, on a short tap
    p = Vector((x - 0.02, y - WR, 2.02))
    tube(p + Vector((0, 0.02, 0)), p + Vector((0, -0.05, 0)), 0.02, 'brass', verts=6)
    dial(p + Vector((0, -0.09, 0)), (0, -1, 0), 0.17)


def transfer_pipe():
    """A round insulated pipe from the brass column under its cap to a flanged nozzle on the white cap: a straight
    run, an elbow over the white column, a drop, brass straps, and a support post on the platform."""
    bx, by = B
    wx, wy = W
    d = Vector((wx - bx, wy - by, 0)).normalized()
    z = 5.45
    p0 = Vector((bx, by, z)) + d * BR
    p1 = Vector((wx, wy, z))
    nz = W_TOP + 0.64 * WR
    p2 = Vector((wx, wy, nz + 0.2))
    flange(p0 + d * 0.02, d, 0.16, 0.05)
    flange(p0 + d * 0.07, d, 0.15, 0.04)
    for i in range(8):
        a = 2 * math.pi * i / 8
        _, u, w = perp(d)
        q = p0 + d * 0.045 + (u * math.cos(a) + w * math.sin(a)) * 0.135
        C.box(tuple(q), (0.025, 0.025, 0.025), 'brass', G)
    tube(p0 + d * 0.09, p1 - d * 0.09, 0.09, 'enamel', col=WHITE, verts=12, caps=False)
    C.sphere(tuple(p1), 0.1, 'enamel', G, segs=12, rings=6)
    shade(C.PARTS[-1], WHITE)
    tube(p1 - Vector((0, 0, 0.09)), p2, 0.09, 'enamel', col=WHITE, verts=12, caps=False)
    run = (p1 - p0).length
    for k in range(1, 4):
        c = p0 + d * (run * k / 4)
        flange(c, d, 0.097, 0.035, verts=12)
    flange(p1 - Vector((0, 0, 0.3)), (0, 0, 1), 0.097, 0.035, verts=12)
    # the flanged joint on the white cap: a nozzle, a bolted flange pair
    tube((wx, wy, nz - 0.08), (wx, wy, nz + 0.12), 0.11, 'enamel', col=WHITE, verts=12)
    for zz in (nz + 0.14, nz + 0.19):
        flange((wx, wy, zz), (0, 0, 1), 0.15, 0.04, verts=12)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        C.box((wx + 0.13 * math.cos(a), wy + 0.13 * math.sin(a), nz + 0.165), (0.025, 0.025, 0.1), 'brass', G)
    # the support post standing on the platform deck, with a saddle and a clamp
    s = Vector((bx, by, 0)) + d * 1.0
    beam((s.x, s.y, DECK_Z), (s.x, s.y, z - 0.12), 0.06, 'brass')
    C.box((s.x, s.y, DECK_Z + 0.02), (0.14, 0.14, 0.04), 'brass', G)
    C.box((s.x, s.y, z - 0.105), (0.2, 0.08, 0.03), 'brass', G, rot=(0, 0, math.atan2(d.y, d.x) + math.pi / 2))
    C.torus((s.x, s.y, z), 0.1, 0.018, 'brass', G, rot=(math.pi / 2, 0, math.atan2(d.y, d.x) + math.pi / 2),
            maj=10, mn=3)


def valve():
    """A bypass loop at the white column's foot: a nozzle out at 0.7, an elbow up through a bolted valve body to an
    elbow back into the column at 1.62. The wheel (mover) sits on the bonnet's stem, facing the camera."""
    hx, hy, hz = HUB
    wy = W[1] - WR
    lo, hi = 0.7, 1.62
    for z in (lo, hi):
        tube((hx, wy + 0.04, z), (hx, RISER_Y, z), 0.06, 'brass', verts=10)
        flange((hx, wy - 0.01, z), (0, 1, 0), 0.1, 0.035, verts=10)
        C.sphere((hx, RISER_Y, z), 0.07, 'brass', G, segs=10, rings=5)
    tube((hx, RISER_Y, lo), (hx, RISER_Y, hi), 0.06, 'brass', verts=10)
    # the valve body: an iron barrel with flanges above and below, a bonnet and a yoke toward the wheel
    tube((hx, RISER_Y, hz - 0.15), (hx, RISER_Y, hz + 0.15), 0.115, 'air_iron', col=STEEL, verts=12)
    for z in (hz - 0.17, hz + 0.17):
        flange((hx, RISER_Y, z), (0, 0, 1), 0.14, 0.04, mkey='air_iron', col=STEEL_DARK, verts=12)
        for i in range(6):
            a = 2 * math.pi * (i + 0.5) / 6
            C.box((hx + 0.12 * math.cos(a), RISER_Y + 0.12 * math.sin(a), z), (0.03, 0.03, 0.06), 'brass', G)
    tube((hx, RISER_Y - 0.1, hz), (hx, RISER_Y - 0.19, hz), 0.08, 'air_iron', col=STEEL, verts=10)
    flange((hx, RISER_Y - 0.19, hz), (0, 1, 0), 0.1, 0.03, mkey='air_iron', col=STEEL_DARK, verts=10)
    for dx in (-0.06, 0.06):
        beam((hx + dx, RISER_Y - 0.2, hz), (hx + dx * 0.3, hy + 0.07, hz), 0.025, 'air_iron', col=STEEL_DARK)
    C.box((hx, hy + 0.07, hz), (0.07, 0.04, 0.07), 'brass', G)
    tube((hx, hy + 0.06, hz), (hx, hy - 0.09, hz), 0.016, 'brass', verts=6)
    # a support under the lower elbow
    beam((hx, RISER_Y, lo - 0.07), (hx, RISER_Y, 0.02), 0.05, 'air_iron', col=STEEL_DARK)
    C.box((hx, RISER_Y, 0.015), (0.16, 0.16, 0.03), 'air_iron', G)
    shade(C.PARTS[-1], STEEL_DARK)


def wheel_parts():
    hx, hy, hz = HUB
    c = Vector(HUB)
    parts = [C.torus(HUB, 0.34, 0.045, 'brass', G, rot=(math.pi / 2, 0, 0), maj=20, mn=4)]
    for k in range(3):
        t = math.pi * k / 3
        d = Vector((math.cos(t), 0, math.sin(t)))
        parts.append(beam(c - d * 0.32, c + d * 0.32, 0.04, 'brass'))
    parts.append(tube(c + Vector((0, 0.05, 0)), c - Vector((0, 0.05, 0)), 0.07, 'brass', verts=8))
    # knob for the hand
    k = c + Vector((0.24, -0.02, 0.24))
    parts.append(tube(k, k - Vector((0, 0.1, 0)), 0.022, 'brass', verts=6))
    return parts


# ---------------------------------------------------------------- frost on the coil and the foot

def frost_coil(frost):
    # sleeves of eight stations with a gap of two: the brass shows between them
    for k in range(0, COIL_END, 8):
        frost.append(coil(k + 1, k + 7, COIL_T + 0.016, 'ice', sides=6, cols=(ICE, (0.95, 0.98, 1.0))))
    # frost on the plinth tops
    for (cx, cy), r in ((B, 0.79), (W, 0.55)):
        o = C.torus((cx, cy, 0.4 if cx < 0 else 0.36), r, 0.035, 'ice', G, maj=16, mn=3, scale=(1, 1, 0.5))
        shade(o, ICE)
        frost.append(o)


# ---------------------------------------------------------------- lanterns

def lantern(px, py, ax, ay, h=1.9):
    """A lantern on an upright timber post: a stone base, a cap, a braced arm toward (ax, ay), the lamp hanging."""
    beam((px, py, -0.04), (px, py, h), 0.13, 'timber_dark')
    plank(px, py, h + 0.03, 0.17, 0.17, 0.05)
    C.box((px, py, 0.06), (0.22, 0.22, 0.12), STONE_KEY, G)
    shade(C.PARTS[-1], STONE[3])
    n = math.hypot(ax, ay)
    ax, ay = ax / n, ay / n
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lx, ly = px + ax * 0.42, py + ay * 0.42
    beam((lx, ly, h - 0.1), (lx, ly, h - 0.15), 0.015, 'air_iron', col=IRON)
    C.box((lx, ly, h - 0.3), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    C.box((lx, ly, h - 0.14), (0.26, 0.26, 0.05), 'brass', G, rot=(0, 0, yaw))
    C.box((lx, ly, h - 0.45), (0.22, 0.22, 0.04), 'air_iron', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], IRON)
    return lx, ly, h - 0.3


# ---------------------------------------------------------------- props

def gas_bottle(x, y, z0, body, band, tilt_to=None, h=1.0, r=0.13, n=8, cap=True):
    """A gas bottle: body, coloured shoulder band, dome, neck, brass valve, and a domed valve cap."""
    base = Vector((x, y, z0))
    top = Vector(tilt_to) if tilt_to else base + Vector((0, 0, h))
    a = (top - base).normalized()
    tube(base, base + a * (h - 0.13), r, 'enamel', col=body, verts=n)
    tube(base + a * (h - 0.24), base + a * (h - 0.13), r * 1.02, 'enamel', col=band, verts=n)
    o = C.sphere(tuple(base + a * (h - 0.13)), r, 'enamel', G, segs=n, rings=4, scale=(1, 1, 0.7), rot=rot_to(a))
    shade(o, band)
    tube(base + a * (h - 0.06), base + a * (h + 0.0), 0.04, 'air_iron', col=STEEL_DARK, verts=6)
    tube(base + a * (h + 0.0), base + a * (h + 0.06), 0.035, 'brass', verts=6)
    if cap:
        tube(base + a * (h - 0.04), base + a * (h + 0.1), 0.07, 'air_iron', col=STEEL, verts=8, r1=0.05)


def bottle_rack(x, y, yaw, bottles=None):
    """A timber rack for three bottles: skids, a deck, posts, a back rail, a front chain with a hook. Bottles:
    (body, band) per slot, or None for an empty rack."""
    f = Frame(x, y, yaw)
    L = 0.98
    for v in (-0.17, 0.17):
        plank(*f.p(0, v, 0.03), L + 0.16, 0.09, 0.06, yaw=yaw, dark=True)
    plank(*f.p(0, 0, 0.075), L + 0.04, 0.42, 0.03, yaw=yaw)
    for u in (-L / 2, L / 2):
        for v in (-0.18, 0.18):
            beam(f.p(u, v, 0.06), f.p(u, v, 1.05), 0.06, 'timber_dark' if v > 0 else 'timber')
        beam(f.p(u, -0.18, 1.05), f.p(u, 0.18, 1.05), 0.05, 'timber_dark')
    for z in (0.35, 0.85):
        beam(f.p(-L / 2, 0.18, z), f.p(L / 2, 0.18, z), 0.05, 'timber')
    beam(f.p(-L / 2, -0.18, 0.25), f.p(L / 2, -0.18, 0.25), 0.05, 'timber')
    # the chain: links across the front, a hook at each end
    zc = 0.72
    n = 8
    for k in range(n):
        u0 = -L / 2 + L * k / n
        u1 = -L / 2 + L * (k + 1) / n
        sag = 0.04 * math.sin(math.pi * (k + 0.5) / n)
        o = C.box(f.p((u0 + u1) / 2, -0.21, zc - sag), (L / n * 0.95, 0.012, 0.028), 'air_iron', G,
                  rot=((k % 2) * 1.2, 0, yaw))
        shade(o, STEEL)
    for u in (-L / 2, L / 2):
        C.torus(f.p(u, -0.21, zc), 0.03, 0.01, 'brass', G, rot=(0, math.pi / 2, yaw), maj=6, mn=3)
    if bottles:
        for j, (body, band) in enumerate(bottles):
            u = (j - 1) * 0.3
            gas_bottle(*f.p(u, 0.0, 0.09)[:2], 0.09, body, band)


def hand_truck(x, y, yaw):
    """A two-wheeled hand truck for one bottle: a tilted frame, a toe plate, wheels, a strap."""
    f = Frame(x, y, yaw)
    tilt = 0.3
    up = Vector(f.d(-math.sin(tilt), 0, math.cos(tilt)))
    H = 1.15
    for v in (-0.15, 0.15):
        b = Vector(f.p(0.0, v, 0.1))
        beam(b, b + up * H, 0.035, 'air_iron', col=RED)
    for t_ in (0.4, 0.8):
        b = Vector(f.p(0.0, 0, 0.1)) + up * (H * t_)
        beam(b + Vector(f.d(0, -0.15)), b + Vector(f.d(0, 0.15)), 0.03, 'air_iron', col=RED)
    top = Vector(f.p(0.0, 0, 0.1)) + up * H
    tube(top + Vector(f.d(0, -0.22)), top + Vector(f.d(0, 0.22)), 0.02, 'air_iron', col=IRON, verts=6)
    C.box(f.p(0.12, 0, 0.06), (0.26, 0.36, 0.025), 'air_iron', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], STEEL_DARK)
    ax = Vector(f.p(-0.08, 0, 0.16))
    tube(ax + Vector(f.d(0, -0.26)), ax + Vector(f.d(0, 0.26)), 0.02, 'air_iron', col=IRON, verts=6)
    for v in (-0.26, 0.26):
        c = ax + Vector(f.d(0, v))
        o = C.torus(tuple(c), 0.125, 0.035, 'air_iron', G, rot=rot_to(f.d(0, 1)), maj=12, mn=3)
        shade(o, IRON)
        tube(c - Vector(f.d(0, 0.03)), c + Vector(f.d(0, 0.03)), 0.05, 'air_iron', col=STEEL_DARK, verts=6)
    b = Vector(f.p(0.1, 0, 0.075))
    gas_bottle(b.x, b.y, b.z, WHITE, BLUE, tilt_to=tuple(b + up * 0.95), h=0.95, r=0.11, n=8)
    c = Vector(f.p(0.1, 0, 0.075)) + up * 0.55
    beam(c + Vector(f.d(0.12, -0.18)), c + Vector(f.d(0.12, 0.18)), 0.04, 'air_cloth', col=(0.3, 0.2, 0.1), d=0.015)


def hose_reel(x, y, yaw):
    """A hose reel: a drum on two A-frame cheeks with a crank, the hose wound on it and a loose end to a nozzle."""
    f = Frame(x, y, yaw)
    zc = 0.42
    for u in (-0.24, 0.24):
        for v in (-0.2, 0.2):
            beam(f.p(u, v, 0.0), f.p(u, 0, zc + 0.05), 0.05, 'timber')
        beam(f.p(u, -0.13, 0.15), f.p(u, 0.13, 0.15), 0.04, 'timber_dark')
    axis = Vector(f.d(1, 0))
    c = Vector(f.p(0, 0, zc))
    tube(c - axis * 0.3, c + axis * 0.3, 0.025, 'air_iron', col=IRON, verts=6)
    for u in (-0.19, 0.19):
        tube(c + axis * (u - 0.015), c + axis * (u + 0.015), 0.27, 'air_iron', col=RED, verts=12)
    for k in range(4):
        tube(c + axis * (-0.16 + 0.32 * k / 3 - 0.04), c + axis * (-0.16 + 0.32 * k / 3 + 0.04),
             0.2 + 0.01 * (k % 2), 'air_iron', col=scale(HOSE, 1.0 + 0.6 * (k % 2)), verts=12)
    # the crank
    k0 = c + axis * 0.3
    beam(k0, k0 + Vector((0, 0, 0.16)), 0.03, 'air_iron', col=IRON)
    tube(k0 + Vector((0, 0, 0.16)), k0 + Vector((0, 0, 0.16)) + axis * 0.1, 0.02, 'timber_dark', verts=6)
    # the loose end: down to the ground and out to a brass nozzle
    pts = [c + Vector(f.d(0, -0.2, -0.05)), Vector(f.p(0.05, -0.38, 0.05)), Vector(f.p(0.25, -0.52, 0.03))]
    for a_, b_ in zip(pts, pts[1:]):
        tube(a_, b_, 0.03, 'air_iron', col=HOSE, verts=6)
    tube(pts[-1], pts[-1] + Vector(f.d(0.14, -0.05)), 0.03, 'brass', verts=6, r1=0.018)


def gauge_panel(x, y, yaw, to):
    """A gauge panel on two posts: a plank board, three gauges and a valve, small pipes to the column."""
    f = Frame(x, y, yaw)
    for u in (-0.28, 0.28):
        beam(f.p(u, 0.04, 0.0), f.p(u, 0.04, 1.35), 0.07, 'timber_dark')
    for k in range(3):
        plank(*f.p(0, 0.07, 0.8 + 0.17 * k), 0.68, 0.035, 0.16, yaw=yaw, dark=(k == 1))
    plank(*f.p(0, 0.05, 1.37), 0.74, 0.12, 0.04, yaw=yaw, dark=True)
    face = f.d(0, -1)
    for u, z, R in ((-0.17, 1.1, 0.1), (0.15, 1.12, 0.12), (-0.05, 0.86, 0.08)):
        dial(f.p(u, 0.02, z), face, R)
    handwheel(f.p(0.2, 0.0, 0.86), face, 0.07, maj=8)
    # two small pipes from the back of the board, along the ground, up to taps on the column
    tx, ty = to
    for k, dz in enumerate((0.0, 0.08)):
        a = Vector(f.p(-0.1 + 0.2 * k, 0.1, 0.9 + dz))
        b = Vector(f.p(-0.1 + 0.2 * k, 0.12, 0.06))
        tube(a, b, 0.018, 'brass', verts=5)
        e = Vector((tx + 0.06 * k, ty, 0.06))
        tube(b, e, 0.018, 'brass', verts=5)
        tube(e, e + Vector((0, 0, 0.55 + dz)), 0.018, 'brass', verts=5)


def tool_chest(x, y, yaw):
    """A timber tool chest with iron corners, brass handles and a hasp; the lid a little open with a prop."""
    f = Frame(x, y, yaw)
    L, D, H = 0.7, 0.4, 0.36
    for k in range(3):
        plank(*f.p(0, 0, 0.06 + 0.11 * k), L, D, 0.105, yaw=yaw, dark=(k == 1))
    for u in (-L / 2, L / 2):
        for v in (-D / 2, D / 2):
            C.box(f.p(u, v, H / 2), (0.05, 0.05, H), 'air_iron', G, rot=(0, 0, yaw))
            shade(C.PARTS[-1], IRON)
    lid = C.box(f.p(0, 0.02, H + 0.04), (L + 0.03, D + 0.03, 0.05), 'timber', G, rot=(-0.12, 0, yaw))
    wood(lid)
    for u in (-L / 2 - 0.02, L / 2 + 0.02):
        C.torus(f.p(u, 0, H * 0.65), 0.05, 0.012, 'brass', G, rot=(math.pi / 2, 0, yaw + math.pi / 2), maj=8, mn=3)
    C.box(f.p(0, -D / 2 - 0.02, H - 0.02), (0.06, 0.02, 0.1), 'brass', G, rot=(0, 0, yaw))


def fittings_crate(x, y, yaw):
    """An open plank crate of spare fittings: elbows, a tee, flanges and bolts."""
    f = Frame(x, y, yaw)
    L, D = 0.6, 0.44
    plank(*f.p(0, 0, 0.03), L, D, 0.04, yaw=yaw, dark=True)
    for k in range(2):
        z = 0.1 + 0.14 * k
        for v in (-D / 2, D / 2):
            plank(*f.p(0, v, z), L, 0.035, 0.12, yaw=yaw, dark=(k == 1))
        for u in (-L / 2, L / 2):
            plank(*f.p(u, 0, z), 0.035, D, 0.12, yaw=yaw, dark=(k == 0))
    for u in (-L / 2 + 0.02, L / 2 - 0.02):
        for v in (-D / 2 + 0.02, D / 2 - 0.02):
            beam(f.p(u, v, 0.02), f.p(u, v, 0.32), 0.045, 'timber_dark')
    # fittings heaped inside, poking above the rim
    for k, (u, v, z, kind) in enumerate(((-0.13, -0.06, 0.28, 'elbow'), (0.1, 0.07, 0.3, 'tee'),
                                          (0.12, -0.1, 0.3, 'flange'), (-0.08, 0.1, 0.32, 'flange'))):
        c = Vector(f.p(u, v, z))
        if kind == 'elbow':
            tube(c, c + Vector(f.d(0.14, 0, 0)), 0.045, 'brass', verts=8)
            C.sphere(tuple(c), 0.05, 'brass', G, segs=8, rings=4)
            tube(c, c + Vector((0, 0, 0.12)), 0.045, 'brass', verts=8)
        elif kind == 'tee':
            tube(c - Vector(f.d(0, 0.1)), c + Vector(f.d(0, 0.1)), 0.04, 'brass', verts=8)
            tube(c, c + Vector((0, 0, 0.1)), 0.04, 'brass', verts=8)
        else:
            flange(c, (0.3 * k, 0.2, 1), 0.08, 0.025, verts=10)
    plank(*f.p(0.02, -D / 2 - 0.02, 0.33), 0.5, 0.06, 0.04, yaw=yaw + 0.25, tilt=(0.3, 0, 0))


def drip_tray(x, y, frost):
    """A shallow iron tray under the drain valve, a dark wet floor, and a frost rim (frost)."""
    L, D = 0.5, 0.42
    o = C.box((x, y, 0.012), (L, D, 0.02), 'air_iron', G)
    shade(o, STEEL_DARK)
    for sx, sy, w, d in ((0, D / 2, L, 0.03), (0, -D / 2, L, 0.03), (L / 2, 0, 0.03, D), (-L / 2, 0, 0.03, D)):
        C.box((x + sx, y + sy, 0.04), (w, d, 0.06), 'air_iron', G)
        shade(C.PARTS[-1], STEEL)
    o = C.box((x, y, 0.028), (L - 0.06, D - 0.06, 0.01), 'air_iron', G)
    shade(o, (0.03, 0.05, 0.06))
    for sx, sy, w, d in ((0, D / 2, L + 0.02, 0.05), (0, -D / 2, L + 0.02, 0.05), (L / 2, 0, 0.05, D),
                         (-L / 2, 0, 0.05, D)):
        frost.append(shade(C.box((x + sx, y + sy, 0.078), (w, d, 0.025), 'ice', G), ICE))
    o = C.box((x + 0.04, y - 0.03, 0.04), (0.26, 0.2, 0.02), 'ice', G, rot=(0, 0, 0.3))
    frost.append(shade(o, ICE))


def workbench(x, y, yaw):
    """A plank workbench on braced legs with a shelf; on it a spanner, a spare valve wheel and a vice."""
    f = Frame(x, y, yaw)
    L, D, H = 1.0, 0.44, 0.72
    for u in (-L / 2 + 0.07, L / 2 - 0.07):
        for v in (-D / 2 + 0.05, D / 2 - 0.05):
            beam(f.p(u, v, 0.0), f.p(u, v, H - 0.03), 0.065, 'timber')
        beam(f.p(u, -D / 2 + 0.05, 0.2), f.p(u, D / 2 - 0.05, 0.2), 0.05, 'timber_dark')
    plank(*f.p(0, 0, 0.2), L - 0.1, D - 0.06, 0.03, yaw=yaw, dark=True)
    for k, v in enumerate((-D / 3, 0, D / 3)):
        plank(*f.p(0, v, H - 0.02), L + 0.06, D / 3 - 0.01, 0.045, yaw=yaw, dark=(k == 1))
    top = H + 0.005
    # spanner lying flat
    a, b = Vector(f.p(-0.35, -0.08, top + 0.01)), Vector(f.p(0.02, -0.12, top + 0.01))
    beam(a, b, 0.045, 'air_iron', col=STEEL, d=0.016)
    v = (b - a).normalized()
    side = Vector((-v.y, v.x, 0))
    for s in (-1, 1):
        beam(b, b + v * 0.06 + side * 0.03 * s, 0.025, 'air_iron', col=STEEL, d=0.016)
    # the spare valve wheel lying flat, and a coiled spare gasket
    handwheel(f.p(0.25, 0.05, top + 0.03), (0, 0, 1), 0.17, spokes=3, maj=14)
    C.torus(f.p(-0.12, 0.1, top + 0.012), 0.07, 0.012, 'air_iron', G, maj=10, mn=3)
    shade(C.PARTS[-1], IRON)
    # a bench vice at the end
    C.box(f.p(-L / 2 + 0.06, 0.0, top + 0.05), (0.1, 0.16, 0.1), 'air_iron', G, rot=(0, 0, yaw))
    shade(C.PARTS[-1], STEEL_DARK)
    beam(f.p(-L / 2 + 0.06, -0.12, top + 0.06), f.p(-L / 2 + 0.06, 0.12, top + 0.06), 0.02, 'air_iron', col=IRON)


def step_stool(x, y, yaw):
    f = Frame(x, y, yaw)
    for u in (-0.17, 0.17):
        beam(f.p(u, -0.14, 0.0), f.p(u, -0.08, 0.42), 0.05, 'timber')
        beam(f.p(u, 0.16, 0.0), f.p(u, 0.12, 0.42), 0.05, 'timber')
    plank(*f.p(0, 0.02, 0.43), 0.42, 0.3, 0.04, yaw=yaw)
    plank(*f.p(0, -0.18, 0.21), 0.4, 0.13, 0.035, yaw=yaw, dark=True)


def oil_can(x, y, yaw):
    f = Frame(x, y, yaw)
    tube((x, y, 0.0), (x, y, 0.2), 0.08, 'air_iron', col=RED, verts=10)
    tube((x, y, 0.2), (x, y, 0.25), 0.08, 'air_iron', col=RED, verts=10, r1=0.03)
    tube(f.p(0.05, 0, 0.12), f.p(0.2, 0, 0.3), 0.012, 'brass', verts=5, r1=0.007)
    beam(f.p(-0.07, 0, 0.27), f.p(0.0, 0, 0.33), 0.015, 'air_iron', col=IRON)
    beam(f.p(0.0, 0, 0.33), f.p(0.05, 0, 0.26), 0.015, 'air_iron', col=IRON)


def bucket(x, y):
    tube((x, y, 0.0), (x, y, 0.26), 0.11, 'air_iron', col=STEEL, verts=12, r1=0.135)
    C.torus((x, y, 0.255), 0.135, 0.012, 'air_iron', G, maj=12, mn=3)
    shade(C.PARTS[-1], STEEL_DARK)
    beam((x - 0.13, y, 0.25), (x, y + 0.03, 0.4), 0.012, 'air_iron', col=IRON)
    beam((x, y + 0.03, 0.4), (x + 0.13, y, 0.25), 0.012, 'air_iron', col=IRON)


def rope_coil(x, y):
    for k in range(3):
        o = C.torus((x + 0.012 * k, y - 0.01 * k, 0.035 + 0.05 * k), 0.16 - 0.014 * k, 0.036, 'air_cloth', G,
                    maj=12, mn=4)
        shade(o, ROPE if k % 2 else scale(ROPE, 0.8))
    beam((x + 0.12, y + 0.05, 0.12), (x + 0.3, y + 0.15, 0.02), 0.028, 'air_cloth', col=ROPE)


def warning_post(x, y, yaw):
    """A warning post without text: a striped post, a yellow diamond with a dark border and a snowflake mark."""
    for k in range(5):
        beam((x, y, 0.22 * k), (x, y, 0.22 * (k + 1)), 0.07, 'air_cloth', col=YELLOW if k % 2 == 0 else IRON)
    f = Frame(x, y, yaw)
    c = Vector(f.p(0, -0.05, 1.0))
    o = C.box(tuple(c), (0.36, 0.02, 0.36), 'air_iron', G, rot=(0, math.pi / 4, yaw))
    shade(o, IRON)
    o = C.box(tuple(c + Vector(f.d(0, -0.012))), (0.29, 0.012, 0.29), 'air_cloth', G, rot=(0, math.pi / 4, yaw))
    shade(o, YELLOW)
    for k in range(3):
        o = C.box(tuple(c + Vector(f.d(0, -0.02))), (0.2, 0.01, 0.025), 'air_iron', G,
                  rot=(0, math.pi * k / 3, yaw))
        shade(o, IRON)


def pipe_lengths(x, y, yaw):
    """Spare insulated pipe lengths on two sleepers, three below and one above, with chocks."""
    f = Frame(x, y, yaw)
    L = 1.0
    for u in (-0.3, 0.3):
        plank(*f.p(u, 0, 0.04), 0.12, 0.6, 0.08, yaw=yaw, dark=True)
        for v in (-0.25, 0.25):
            plank(*f.p(u, v, 0.11), 0.1, 0.05, 0.06, yaw=yaw)
    r = 0.075
    for k, n in enumerate((3, 1)):
        for i in range(n):
            v = (i - (n - 1) / 2) * 0.16
            z = 0.08 + r + k * 0.14
            a, b = Vector(f.p(-L / 2, v, z)), Vector(f.p(L / 2, v, z))
            tube(a, b, r, 'enamel', col=WHITE if (i + k) % 2 else scale(WHITE, 0.92), verts=8)
            flange(a, f.d(1, 0), r * 1.3, 0.03, verts=8)
            flange(b, f.d(1, 0), r * 1.3, 0.03, verts=8)


def lying_bottle(x, y, yaw):
    f = Frame(x, y, yaw)
    b = Vector(f.p(-0.45, 0, 0.12))
    gas_bottle(b.x, b.y, b.z, WHITE, GREEN, tilt_to=f.p(0.5, 0, 0.12), h=0.95, r=0.12, n=8, cap=False)
    for u in (-0.3, 0.25):
        plank(*f.p(u, 0, 0.02), 0.06, 0.3, 0.04, yaw=yaw, dark=True)


def stone(x, y, r, seed, col):
    o = C.sphere((x, y, r * 0.2), r, STONE_KEY, G, segs=5, rings=3, scale=(1.0, 0.8, 0.55),
                 rot=(0, 0, rr.uniform(0, 3)))
    bake_scale()
    C.lumpy(o, 0.2 * r, 3.0, seed)
    paint(o, lambda a, b, s=seed, c=col: scale(c, 0.88 + 0.16 * n2(a, b, 7, s)))
    return o


# ---------------------------------------------------------------- the ground (all under 0.03)

def pad_r(a):
    """The pad's base radius (from PAD_C) toward angle a: an ellipse."""
    rx, ry = PAD_R
    return 1.0 / math.sqrt((math.cos(a) / rx) ** 2 + (math.sin(a) / ry) ** 2)


def kerb_w(a):
    """1 where the kerb runs, 0 on the open front, smooth between."""
    a = (a - KERB_A[0]) % (2 * math.pi)
    span = KERB_A[1] - KERB_A[0]
    return C.smoothstep(0.0, 0.25, a) * (1 - C.smoothstep(span - 0.25, span, a))


def inside(x, y, rmax):
    d = math.hypot(x, y)
    if d > rmax:
        return x * rmax / d, y * rmax / d
    return x, y


def pad():
    """The paved pad: rings of vertices from the centre out; ragged on the open front, a smooth edge under the
    kerb. Stone tint with stains under the columns, worn pale in front of the ladder."""
    cx, cy = PAD_C
    n = 36
    fr = (0.0, 0.3, 0.55, 0.75, 0.9, 1.0)
    verts, cols, faces = [], [], []
    for k, t in enumerate(fr):
        for i in range(n if k else 1):
            a = 2 * math.pi * i / n
            w = kerb_w(a)
            r = pad_r(a) * t
            if k == len(fr) - 1:
                r = pad_r(a) * (1.0 + (1 - w) * (0.05 + 0.08 * n2(math.cos(a) * 3, math.sin(a) * 3, 1.0, 31))) + 0.04 * w
            px, py = inside(cx + r * math.cos(a), cy + r * math.sin(a), R_MESH)
            z = 0.02 if k < len(fr) - 1 else 0.012
            c = mix(STONE[0], STONE[3], 0.5 + 0.8 * n2(px, py, 1.3, 33))
            for (sx, sy), sr in ((B, 1.25), (W, 0.95)):
                st = 1 - C.smoothstep(sr * 0.7, sr, math.hypot(px - sx, py - sy))
                c = mix(c, scale(c, 0.62), 0.6 * st)
            wear = 1 - C.smoothstep(0.2, 0.7, abs(px - B[0]) + 0.6 * max(0.0, py - LADDER_Y))
            c = mix(c, STONE_LIGHT, 0.5 * wear)
            verts.append((px, py, z))
            cols.append(c)
    for i in range(n):
        j = (i + 1) % n
        faces.append(((0, 1 + i, 1 + j), (0, 0, 1)))
    for k in range(1, len(fr) - 1):
        b0, b1 = 1 + (k - 1) * n, 1 + k * n
        for i in range(n):
            j = (i + 1) % n
            faces.append(((b0 + i, b0 + j, b1 + j, b1 + i), (0, 0, 1)))
    return colmesh('pad', verts, faces, STONE_KEY, cols)


def gravel_rim():
    """A gravel band round the pad, its ragged outer edge sinking under the grass."""
    cx, cy = PAD_C
    n = 36
    verts, cols, faces = [], [], []
    for k, (dr, z, t) in enumerate(((-0.06, 0.008, 0.0), (0.24, 0.01, 0.1), (0.46, -0.002, 0.55),
                                    (0.62, -0.03, 1.0))):
        for i in range(n):
            a = 2 * math.pi * i / n
            w = kerb_w(a)
            base = pad_r(a) * (1.0 + (1 - w) * (0.05 + 0.08 * n2(math.cos(a) * 3, math.sin(a) * 3, 1.0, 31)))
            r = base + dr * (1.0 + 0.5 * n2(math.cos(a) * 4, math.sin(a) * 4, 1.0, 40 + k) if k >= 2 else 1.0)
            px, py = inside(cx + r * math.cos(a), cy + r * math.sin(a), R_MESH)
            c = mix(GRAVEL, GRAVEL_DARK, 0.5 + 0.7 * n2(px, py, 4.0, 47))
            cols.append(mix(c, GRASS, t))
            verts.append((px, py, z))
    for k in range(3):
        for i in range(n):
            j = (i + 1) % n
            faces.append(((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i), (0, 0, 1)))
    return colmesh('gravel', verts, faces, 'air_gravel', cols)


def kerb():
    """Low kerb blocks along the pad's back edge, a few missing or knocked askew."""
    cx, cy = PAD_C
    a = KERB_A[0] + 0.05
    k = 0
    while a < KERB_A[1] - 0.05:
        r = pad_r(a) + 0.02
        step = 0.36 / r
        am = a + step / 2
        x, y = cx + r * math.cos(am), cy + r * math.sin(am)
        k += 1
        if rr.random() > 0.1 and free(x, y, 0.12):
            yaw = am + math.pi / 2 + rr.uniform(-0.08, 0.08)
            o = C.box((x, y, 0.035), (0.33, 0.13, 0.08 + 0.02 * rr.random()), STONE_KEY, G,
                      rot=(rr.uniform(-0.04, 0.04), 0, yaw))
            shade(o, mix(rr.choice(STONE), STONE_LIGHT, 0.6))
        a += step


def gravel_stones(count, seed):
    r = random.Random(seed)
    cx, cy = PAD_C
    placed = tries = 0
    while placed < count and tries < count * 40:
        tries += 1
        a = r.uniform(0, 2 * math.pi)
        d = pad_r(a) + r.uniform(0.12, 0.45)
        x, y = cx + d * math.cos(a), cy + d * math.sin(a)
        s = r.uniform(0.04, 0.08)
        if not free(x, y, s + 0.05):
            continue
        stone(x, y, s, 600 + placed, r.choice((STONE[1], STONE[3], (0.6, 0.57, 0.52), STONE_LIGHT)))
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
                raise RuntimeError('air: part %d (%s, after "%s") reaches %.3f' % (i, o.name, label,
                                                                                   math.hypot(p.x, p.y)))
            for rect, what in ((YARD, 'yard'), (CRATE, 'crate space')):
                x0, x1, y0, y1 = rect
                if x0 <= p.x <= x1 and y0 <= p.y <= y1 and p.z > 0.1:
                    raise RuntimeError('air: part %d (%s, after "%s") is %.3f high in the %s'
                                       % (i, o.name, label, p.z, what))
    print('AIR_TALLY', sum(tally.values()), sorted(tally.items(), key=lambda kv: -kv[1]))


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('enamel', 'plaster', WHITE)
    api.tint('ice', 'plaster', ICE)
    api.tint('air_iron', 'plaster', IRON)
    api.tint('air_cloth', 'plaster', CLOTH)
    api.tint('air_gravel', 'plaster', GRAVEL)
    api.tint('air_bronze', 'brass', (0.62, 0.42, 0.26))
    api.tint(STONE_KEY, STONE_SLOT, STONE[0])
    api.tint(PLINTH_KEY, 'plaster', PLINTH[0])
    frost = []

    # footprints of the works
    claim(B[0], B[1], 1.0, 'brass plinth')
    claim(W[0], W[1], 0.76, 'white plinth')
    claim_rect((HUB[0] - 0.36, HUB[0] + 0.36, 0.5, 0.95), 'valve')
    claim_rect((B[0] - 0.3, B[0] + 0.3, LADDER_Y - 0.08, LADDER_Y + 0.25), 'ladder')

    section('plinths')
    plinth(B[0], B[1], ((0.6, 0.97, 0.0, 0.2, 14), (0.6, 0.86, 0.2, 0.38, 12)), (0.86, 0.7, 0.38, B_BASE), 0.92, 10)
    plinth(W[0], W[1], ((0.4, 0.74, 0.0, 0.18, 11), (0.4, 0.64, 0.18, 0.34, 9)), (0.64, 0.5, 0.34, W_BASE), 0.69, 8)
    section('brass column')
    brass_column()
    section('coil')
    coil(0, COIL_END, COIL_T, 'brass', sides=7)
    coil_ends(frost)
    section('guys')
    guys()
    section('platform')
    platform(frost)
    section('ladder')
    ladder()
    section('white column')
    white_column()
    section('transfer pipe')
    transfer_pipe()
    section('valve')
    valve()
    section('wheel')
    api.mover('wheel', wheel_parts(), 'spin', (1.1, 1.16, -.58), (1.1, 1.16, .42), 12)
    section('frost')
    frost_coil(frost)

    # lanterns: front left of the brass column, front right by the white column
    glows = []
    for k, (px, py, ax, ay) in enumerate(((-2.0, -0.2, 0.55, -0.85), (2.3, 0.85, -0.25, -0.97))):
        claim(px, py, 0.16, 'lantern %d' % k)
        glows.append(lantern(px, py, ax, ay))

    # props
    claim(-2.02, 1.04, 0.3, 'drip tray')
    drip_tray(-2.02, 1.04, frost)
    claim_rect((0.9, 2.1, -0.75, -0.15), 'bottle rack')
    bottle_rack(1.5, -0.45, 0.0, ((WHITE, BLUE), (WHITE, GREEN), (scale(WHITE, 0.9), (0.2, 0.2, 0.22))))
    claim(2.95, 0.15, 0.58, 'empty rack')
    bottle_rack(2.95, 0.15, 1.3)
    claim(3.25, 1.2, 0.32, 'lying bottle')
    lying_bottle(3.2, 1.25, 2.0)
    claim(2.75, -1.2, 0.36, 'hand truck')
    hand_truck(2.75, -1.2, 2.4)
    claim(2.85, 1.95, 0.4, 'hose reel')
    hose_reel(2.85, 1.95, 0.5)
    claim(2.15, 2.75, 0.36, 'gauge panel')
    gauge_panel(2.15, 2.75, -0.55, (1.45, 1.93))
    claim(0.35, 3.25, 0.55, 'pipe lengths')
    pipe_lengths(0.35, 3.25, 0.08)
    claim(-1.75, 2.85, 0.4, 'fittings crate')
    fittings_crate(-1.75, 2.85, 0.35)
    claim(-2.65, 2.1, 0.42, 'tool chest')
    tool_chest(-2.65, 2.1, -0.6)
    claim(-2.35, 1.55, 0.15, 'bucket')
    bucket(-2.35, 1.55)
    claim(-3.05, 0.35, 0.58, 'workbench')
    workbench(-3.05, 0.35, 1.45)
    claim(-2.45, -0.1, 0.12, 'oil can')
    oil_can(-2.45, -0.1, 0.8)
    claim(-1.4, -0.65, 0.22, 'rope coil')
    rope_coil(-1.4, -0.65)
    claim(0.3, -0.45, 0.28, 'step stool')
    step_stool(0.3, -0.45, -0.25)
    claim(0.55, -1.0, 0.14, 'warning post')
    warning_post(0.55, -1.0, -0.1)

    # the ground
    section('ground')
    pad()
    gravel_rim()
    kerb()
    gravel_stones(16, 900)

    api.state('frost', frost, 'lab')
    for cx, h, cz, when in ((-1.21, .45, -1.04, None), (0.21, 3.78, -1.04, None), (1.13, 3.9, -1.62, 'lab'),
                            (-0.67, 5.65, -1.04, 'lab')):
        api.vapour('cold', cx, h, cz, .5, 1.6, when=when)
    check_parts()
    for lx_, ly_, lz_ in glows:
        api.glow('lantern', round(lx_, 3), round(lz_, 3), round(-ly_, 3))
    api.crates(*CRATE_AT)
