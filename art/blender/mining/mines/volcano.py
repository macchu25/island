"""Miệng núi lửa (`volcano`): a cone of dark basalt behind the yard, 7.5 high, with a ragged crater lip and a glowing
floor 0.8 down. The flanks are cut by meandering gullies, broken by part ledges and bulges, ashy grey higher up and
warm brown near the crater. Sulphur rings the lip in a ragged yellow band and runs down two gullies. Two fumarole
cracks low on the front flanks glow at the bottom and steam. The foot breaks into scree and a ragged skirt of ash.
At the foot, left and right of the yard, the works of the sulphur collectors: a stone-lined sulphur pit, wicker
baskets, a timber sled with iron tongs, sulphur heaps, sacks, buckets, a crate, a barrel, a lantern post and a
warning post with two lanterns.

The cone, its crater wall, the cracks, the scree and the ash skirt are one sheet built from one surface function
(surf), so every glow and vapour point is taken from the same surface the mesh is.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: rock (basalt, stone, iron), sandstone (sulphur), timber (timber, wicker, sacks, rope), glow:fire and
glow:lantern, all in the static node: 5 draw calls.
"""
import math
import random

from mathutils import Vector, noise

G = 'volcano'

CX, CY = 0.0, 1.75              # centre of the cone (Blender), three.js (0, -1.75)
N = 112                         # columns around the cone
J = 24                          # bands on the outer slope, foot to lip
R_FLOOR = 0.44                  # the crater wall meets the floor here
Z_FLOOR = 6.66                  # lowest ring of the crater wall, under the fire floor
FIRE_Z = 6.70                   # centre of the fire floor disc (top 6.73): the lip is 0.75 to 0.95 above it
R_MESH = 5.82                   # every sheet vertex is pulled inside this radius (site r 6)
R_SAFE = 5.6                    # props stay inside this radius
FOOT_Y = -2.0                   # the cone's foot stays behind this line (the yard starts at y -2.4)
YARD = (-2.12, 2.12, -4.38, -2.26)          # the standing yard (x -1.95..1.95, y -4.2..-2.4) and a margin
CRATE = (-0.95, 0.95, -5.6, -4.3)           # the crate stack at three.js (0, 4.92) and a margin

# gullies: centre angle (column angle, radians), depth, half width (arc length), from s, to s, sulphur streak
GULLIES = [(-1.57, 0.30, 0.24, 0.06, 0.92, False), (-1.22, 0.27, 0.21, 0.14, 0.95, True),
           (-1.95, 0.27, 0.21, 0.12, 0.95, True), (-0.70, 0.32, 0.27, 0.04, 0.90, False),
           (-2.45, 0.32, 0.27, 0.05, 0.88, False), (-0.05, 0.28, 0.26, 0.08, 0.90, False),
           (3.10, 0.30, 0.27, 0.06, 0.90, False), (0.80, 0.26, 0.25, 0.10, 0.88, False),
           (1.62, 0.24, 0.25, 0.10, 0.85, False), (2.35, 0.28, 0.26, 0.08, 0.90, False)]
CRACKS_AT = [(-0.98, 0.29), (-2.17, 0.29)]  # fumaroles: column angle, slope fraction s (snapped to the grid below)

# the rock slot's texture is a warm brown: the basalt and ash tints lean blue so the product reads charcoal grey
BAS_D = (0.016, 0.02, 0.03)
BAS = (0.032, 0.042, 0.062)
BAS_L = (0.062, 0.078, 0.11)
ASH_D = (0.14, 0.16, 0.2)
ASH = (0.24, 0.27, 0.32)
WARM = (0.30, 0.11, 0.045)
EMBER = (0.55, 0.13, 0.03)
GLOW_WALL = (0.95, 0.34, 0.06)
CORE = (0.015, 0.012, 0.012)
SUL = (0.86, 0.63, 0.07)
SUL_L = (0.97, 0.83, 0.22)
SUL_D = (0.55, 0.38, 0.05)
GROUND = (0.2, 0.18, 0.16)      # the land around the site, where the skirt thins out
STONE = (0.30, 0.29, 0.28)
WOOD = [(1.0, 0.93, 0.84), (0.93, 0.85, 0.75), (0.86, 0.77, 0.67), (1.0, 0.89, 0.74), (0.8, 0.72, 0.63)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
WICKER = [(0.78, 0.6, 0.36), (0.66, 0.5, 0.29), (0.85, 0.68, 0.42)]
METAL = [(0.2, 0.2, 0.22), (0.26, 0.24, 0.23), (0.17, 0.17, 0.18)]
BURLAP = [(0.8, 0.66, 0.46), (0.72, 0.58, 0.4), (0.85, 0.72, 0.52)]
ROPE = (0.62, 0.5, 0.33)

rr = random.Random(7203)
OCC = []


# ---------------------------------------------------------------- small helpers

def sstep(a, b, x):
    return C.smoothstep(a, b, x)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def scale(c, k):
    return tuple(min(1.0, v * k) for v in c)


def nz(p, s, seed):
    """3D noise at point p (a Vector or a tuple) scaled by s, -1..1."""
    p = Vector(p)
    return noise.noise(p * s + Vector((seed * 1.37, seed * 2.11, seed * 0.73)))


def na(a, f, seed):
    """Noise around the cone, periodic in the angle a; f is about the number of bumps per turn / 3."""
    return noise.noise(Vector((math.cos(a) * f, math.sin(a) * f, seed * 1.9)))


def wrap(d):
    return (d + math.pi) % math.tau - math.pi


def shade(o, rgb):
    paint(o, lambda x, y, c=rgb: c)
    return o


def wood(o, dark=False):
    return shade(o, rr.choice(DARK if dark else WOOD))


def metal(o):
    return shade(o, rr.choice(METAL))


def bake_scale():
    import bpy
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def beam(p0, p1, w, mkey='timber', d=None, dark=None):
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    e = Vector((0, 0, 1)).rotation_difference(v.normalized()).to_euler()
    o = C.box(tuple((p0 + p1) / 2), (w, d or w, v.length), mkey, G, rot=tuple(e))
    if mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark') if dark is None else dark)
    elif mkey == 'iron':
        metal(o)
    return o


def plank(x, y, z, sx, sy, sz, yaw=0.0, dark=False, pitch=0.0, roll=0.0):
    return wood(C.box((x, y, z), (sx, sy, sz), 'timber_dark' if dark else 'timber', G, rot=(roll, pitch, yaw)), dark)


def colmesh(name, verts, faces, mkey, cols, smooth=False):
    """A mesh with one colour per vertex, looked up by its rounded (x, y) after the remap."""
    verts = [tuple(round(c, 4) for c in v) for v in verts]
    table = {}
    for i, c in enumerate(cols):
        x, y, z = verts[i]
        while (x, y) in table:                  # two vertices on one (x, y): move this one a hair
            y = round(y + 0.0003, 4)
        verts[i] = (x, y, z)
        table[(x, y)] = c
    o = C.mesh(name, verts, faces, mkey, G, smooth=smooth)
    paint(o, lambda x, y, t=table, d=cols[0]: t.get((round(x, 4), round(y, 4)), d))
    return o


def pull_in(x, y, r=R_MESH):
    rho = math.hypot(x, y)
    if rho > r:
        return x * r / rho, y * r / rho
    return x, y


def in_box(x, y, b, pad=0.0):
    return b[0] - pad <= x <= b[1] + pad and b[2] - pad <= y <= b[3] + pad


def box_gap(x, y, b):
    """Distance from (x, y) to the box b (0 inside)."""
    dx = max(b[0] - x, 0.0, x - b[1])
    dy = max(b[2] - y, 0.0, y - b[3])
    return math.hypot(dx, dy)


# ---------------------------------------------------------------- the cone surface

def base_r(ai):
    """Radius of the foot of the cone at column angle ai: irregular, pulled in toward the yard and the back rim."""
    r = 3.92 + 0.2 * math.sin(2 * ai + 0.6) + 0.14 * math.sin(3 * ai - 1.1) + 0.1 * math.sin(5 * ai + 2.0)
    r += 0.12 * na(ai, 1.6, 2)
    r -= 0.25 * max(0.0, -math.sin(ai)) ** 3
    s = math.sin(ai)
    if s < -1e-6:
        r = min(r, (CY - FOOT_Y) / -s)
    ux, uy = math.cos(ai), math.sin(ai)
    b = CX * ux + CY * uy
    c = CX * CX + CY * CY - 5.42 ** 2
    return min(r, -b + math.sqrt(b * b - c))


def lip_r(ai):
    return 0.76 + 0.05 * math.sin(3 * ai + 1.0) + 0.04 * na(ai, 2.0, 3)


def crest(ai):
    """Height of the crater lip: jagged teeth, lower on the camera side so the glowing floor shows."""
    teeth = 0.3 * (0.42 - abs(na(ai, 3.4, 4))) + 0.1 * (0.4 - abs(na(ai, 7.0, 5)))
    return 7.5 + 0.1 * math.sin(2 * ai + 0.3) - 0.3 * max(0.0, -math.sin(ai)) ** 2 + teeth


def warp(s, ai):
    """Columns wander sideways with height, so gullies and ribs meander instead of running straight."""
    return 0.15 * math.sin(2.3 * math.pi * s + 1.7 * ai) * sstep(0.0, 0.35, s) + 0.05 * na(ai + s, 1.0, 6)


def ledge_amp(ai):
    return 0.55 * sstep(-0.3, 0.3, na(ai, 1.3, 7))


def terraced(s, ai):
    """The slope fraction that sets the radius: a staircase on part of the cone, so the flank steps out on ledges
    (the radius runs out fast while the height barely moves) between steeper faces."""
    amp = ledge_amp(ai) * sstep(0.1, 0.22, s) * (1.0 - sstep(0.66, 0.9, s))
    K = 2.6
    q = s * K + 0.5 + 0.35 * na(ai, 1.1, 8)
    f = q - math.floor(q)
    return s + amp * (sstep(0.0, 0.3, f) - f) / K


def surf(s, ai):
    """A point of the outer slope at slope fraction s (0 foot, 1 lip) of column ai, with what the paint needs."""
    R0, Rl, Hc = base_r(ai), lip_r(ai), crest(ai)
    a = ai + warp(s, ai)
    sr = terraced(s, ai)
    e = 0.004
    led = sstep(1.4, 2.6, (terraced(s + e, ai) - terraced(s - e, ai)) / (2 * e))     # 1 on a ledge
    r_nom = Rl + (R0 - Rl) * (1.0 - s)
    r = Rl + (R0 - Rl) * (1.0 - sr)
    z = Hc * s ** 1.3
    g = sg = 0.0
    for ag, depth, w, s0, s1, sul in GULLIES:
        if not s0 < s < s1:
            continue
        t = (s - s0) / (s1 - s0)
        agm = ag + 0.09 * math.sin(4.3 * s + 3.0 * ag)
        kk = math.exp(-(wrap(ai - agm) * r_nom / w) ** 2) * math.sin(math.pi * t) ** 0.6
        r -= depth * kk
        g = max(g, kk)
        if sul:
            sg = max(sg, kk)
    cr = 0.0
    for ac, sc in CRACKS:
        kk = math.exp(-((wrap(ai - ac) * r_nom / 0.15) ** 2 + ((s - sc) / 0.06) ** 2))
        r -= 0.26 * kk
        cr = max(cr, kk)
    p = Vector((math.cos(a) * r_nom, math.sin(a) * r_nom, z))
    env = sstep(-0.02, 0.1, s) * (1.0 - 0.75 * sstep(0.86, 1.0, s))
    lump = (0.24 * nz(p, 0.45, 1) + 0.14 * nz(p, 1.2, 2) + 0.05 * nz(p, 3.0, 3)) * env
    lump += 0.13 * max(0.0, nz(p, 0.7, 7)) * env * (1.0 - g) * (1.0 - sstep(0.5, 0.7, s))   # bulges on the ribs
    scree = 1.0 - sstep(0.04, 0.17, s)
    lump += 0.1 * nz(p, 4.5, 4) * scree
    r += lump * (1.0 - 0.8 * cr)
    z += 0.07 * nz(p, 0.9, 5) * sstep(0.02, 0.12, s) * (1.0 - sstep(0.9, 1.0, s))
    z += 0.09 * (0.5 + 0.5 * nz(p, 4.0, 6)) * scree           # the foot breaks into rubble
    x, y = CX + r * math.cos(a), CY + r * math.sin(a)
    return dict(x=x, y=y, z=z, s=s, a=a, ai=ai, g=g, sg=sg, led=led, cr=cr, r=r)


def surf_pt(s, ai):
    d = surf(s, ai)
    return Vector((d['x'], d['y'], d['z']))


def surf_normal(s, ai):
    """Outward normal of the slope at (s, ai), by finite differences."""
    e = 0.004
    da = surf_pt(s, ai + e) - surf_pt(s, ai - e)
    ds = surf_pt(min(s + e, 1.0), ai) - surf_pt(max(s - e, 0.0), ai)
    n = da.cross(ds)
    return n.normalized()


def inner(f, ai):
    """A point of the crater wall: f 0 at the lip, 1 at the floor."""
    a = ai + warp(1.0, ai)
    Rl, Hc = lip_r(ai), crest(ai)
    rho = Rl - (Rl - R_FLOOR) * f ** 0.7 + 0.035 * na(ai, 3.0, 9) * (1.0 - f)
    z = Hc - (Hc - Z_FLOOR) * f ** 1.25
    return CX + rho * math.cos(a), CY + rho * math.sin(a), z


def slope_rings():
    """Slope fractions of the J + 1 rings, spaced evenly along the nominal profile."""
    R0, Rl, H = 3.9, 0.76, 7.5
    fine = [i / 2000 for i in range(2001)]
    pts = [(Rl + (R0 - Rl) * (1 - s), H * s ** 1.3) for s in fine]
    acc = [0.0]
    for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
        acc.append(acc[-1] + math.hypot(r1 - r0, z1 - z0))
    out, k = [], 0
    for j in range(J + 1):
        target = acc[-1] * j / J
        while k < len(acc) - 1 and acc[k] < target:
            k += 1
        out.append(fine[k])
    out[0], out[-1] = 0.0, 1.0
    return out


def snap_cracks():
    """Each crack centre on a grid vertex of the sheet (a column angle and a ring), so the sheet carries its full dent."""
    rings = slope_rings()
    out = []
    for ac, sc in CRACKS_AT:
        i = round((ac + math.pi) * N / math.tau)
        out.append((-math.pi + math.tau * i / N, min(rings, key=lambda r: abs(r - sc))))
    return out


CRACKS = snap_cracks()


def forbidden(x, y):
    return in_box(x, y, YARD) or in_box(x, y, CRATE) or math.hypot(x, y) > R_MESH - 0.05


def skirt_edge(ai, x0, y0):
    """How far the ash skirt runs out from the foot point (x0, y0) along the column: wide and ragged in the two
    wedges of the works beside the yard, narrow behind; it stops short of the yard, the crates and the site rim."""
    want = 0.75 + 0.35 * na(ai, 2.6, 11) + 0.22 * na(ai, 6.5, 12)
    works = math.exp(-((wrap(ai + 2.3) / 0.42) ** 2)) + math.exp(-((wrap(ai + 0.84) / 0.42) ** 2))
    want += 1.4 * works * (0.8 + 0.3 * na(ai, 4.0, 13))
    want = max(0.3, want)
    ux, uy = math.cos(ai), math.sin(ai)
    w = 0.0
    while w < want:
        if forbidden(x0 + ux * (w + 0.04), y0 + uy * (w + 0.04)):
            break
        w += 0.04
    return w


SPOTS = []                      # (x, y, r): sulphur stains on the skirt, around heaps, the pit and the sled


def sulphur_stain(x, y):
    g = 0.0
    for sx, sy, sr in SPOTS:
        g = max(g, 1.0 - sstep(sr * 0.5, sr + 0.45, math.hypot(x - sx, y - sy)))
    return g * sstep(-0.3, 0.2, nz((x, y, 0.0), 2.4, 27))


def sulphur_mask(d):
    """0..1: how much sulphur lies on the slope point d: a ragged ring under the lip, streaks down two gullies."""
    s = d['s']
    p = Vector((d['x'], d['y'], d['z']))
    thr = 0.905 + 0.05 * na(d['ai'], 3.0, 23) + 0.025 * na(d['ai'], 8.0, 24)
    ring = sstep(thr, thr + 0.02, s) * sstep(-0.55, -0.3, nz(p, 3.0, 25))
    streak = sstep(0.12, 0.4, d['sg']) * sstep(0.28, 0.4, s) * (1.0 - sstep(0.9, 0.96, s))
    streak *= sstep(-0.35, -0.05, nz(p, 2.6, 26))
    return max(ring, streak)


def slope_colour(d):
    x, y, z, s = d['x'], d['y'], d['z'], d['s']
    p = Vector((x, y, z))
    v = 0.5 + 0.5 * nz(p, 1.7, 21)
    v2 = 0.5 + 0.5 * nz(p, 0.8, 22)
    c = mix(BAS_D, BAS_L, 0.3 + 0.45 * v)
    h = z / 7.5
    ash = sstep(0.45, 0.85, h) * (0.35 + 0.45 * v2) + 0.6 * d['led'] * (0.5 + 0.5 * v)
    c = mix(c, mix(ASH_D, ASH, v), min(0.8, ash) * (1.0 - d['g']))
    c = mix(c, BAS_D, 0.8 * d['g'])                                   # gullies run dark
    c = mix(c, WARM, 0.6 * sstep(0.84, 0.99, s) * (0.6 + 0.4 * v))   # warm near the crater
    foot = 1.0 - sstep(0.03, 0.16, s)
    c = mix(c, mix(BAS_D, ASH_D, v2), 0.55 * foot)
    sul = mix(SUL_D, SUL_L, 0.35 + 0.65 * v)
    c = mix(c, sul, sulphur_mask(d))
    cr = d['cr']
    c = mix(c, sul, sstep(0.06, 0.25, cr))                          # a sulphur halo round each crack
    c = mix(c, CORE, sstep(0.4, 0.7, cr))
    return c


def inner_colour(f, x, y, z):
    p = Vector((x, y, z))
    v = 0.5 + 0.5 * nz(p, 3.0, 31)
    if f <= 0.3:
        c = mix(mix(SUL_D, SUL_L, v), WARM, sstep(0.05, 0.3, f) * sstep(-0.2, 0.2, nz(p, 4.0, 32)))
    elif f < 0.8:
        c = mix(mix(BAS_D, WARM, v), EMBER, sstep(0.4, 0.8, f))
    else:
        c = GLOW_WALL
    return c


def skirt_colour(x, y, t):
    """t 0 at the ragged edge, 1 at the foot of the cone."""
    p = Vector((x, y, 0.0))
    v = 0.5 + 0.5 * nz(p, 3.3, 41)
    ashy = 0.5 + 0.5 * nz(p, 1.1, 42)
    c = mix(mix(BAS_D, BAS_L, v), mix(ASH_D, ASH, v), 0.6 * ashy)
    c = mix(GROUND, c, sstep(0.0, 0.5, t))
    return mix(c, mix(SUL_D, SUL, v), 0.85 * sulphur_stain(x, y) * sstep(0.1, 0.4, t))


def cone():
    """The cone sheet: ash skirt rings, the outer slope, the lip and the crater wall, one column per angle."""
    S = slope_rings()
    skirt_f = (0.0, 0.5, 0.8)                   # fractions from the skirt edge toward the foot
    inner_f = (0.25, 0.5, 0.75, 1.0)
    rows = len(skirt_f) + len(S) + len(inner_f)
    verts, cols, faces, mask = [], [], [], []
    for i in range(N):
        ai = -math.pi + math.tau * i / N
        foot = surf(0.0, ai)
        a = foot['a']
        w = skirt_edge(a, foot['x'], foot['y'])
        ux, uy = math.cos(a), math.sin(a)
        for f in skirt_f:
            d = w * (1.0 - f)
            x, y = foot['x'] + ux * d, foot['y'] + uy * d
            p = Vector((x, y, 0.0))
            if f == 0.0:
                x += 0.08 * nz(p, 2.0, 43) * ux
                y += 0.08 * nz(p, 2.0, 43) * uy
                z = -0.05
            elif f < 0.6:
                z = 0.025 + 0.02 * nz(p, 3.0, 44)
            else:
                z = 0.045 + 0.045 * abs(nz(p, 3.5, 45))
            x, y = pull_in(x, y)
            verts.append((x, y, z))
            cols.append(skirt_colour(x, y, f))
            mask.append(0.0)
        for s in S:
            d = surf(s, ai)
            x, y = pull_in(d['x'], d['y'])
            verts.append((x, y, d['z']))
            cols.append(slope_colour(d))
            mask.append(sulphur_mask(d))
        lip = mask[-1]
        for f in inner_f:
            x, y, z = inner(f, ai)
            verts.append((x, y, z))
            cols.append(inner_colour(f, x, y, z))
            mask.append(lip * sstep(-0.4, 0.0, nz((x, y, z), 4.0, 33)) if f < 0.3 else 0.0)
    for i in range(N):
        j = (i + 1) % N
        for k in range(rows - 1):
            a, b = i * rows + k, j * rows + k
            faces.append((a, b, b + 1, a + 1))
    deposit(verts, faces, mask, rows)
    return colmesh('basalt cone', verts, faces, 'basalt', cols)


def deposit(verts, faces, mask, rows):
    """The sulphur lying on the cone: the faces of the sheet where the sulphur mask is high on all four corners,
    copied onto the sandstone slot and lifted 0.03 along the sheet's normal, so the deposit follows the rock exactly
    and its edge steps raggedly along the grid."""
    V = [Vector(v) for v in verts]

    def normal(i, k):
        t1 = V[((i + 1) % N) * rows + k] - V[((i - 1) % N) * rows + k]
        t2 = V[i * rows + min(k + 1, rows - 1)] - V[i * rows + max(k - 1, 0)]
        return t1.cross(t2).normalized()
    out, cols, quads, idx = [], [], [], {}

    def vid(n):
        if n not in idx:
            i, k = divmod(n, rows)
            p = V[n] + normal(i, k) * 0.03
            idx[n] = len(out)
            out.append(tuple(p))
            v = 0.5 + 0.5 * nz(p, 3.5, 34)
            cols.append(mix(SUL_D, SUL_L, 0.25 + 0.75 * v))
        return idx[n]
    for f in faces:
        if min(mask[n] for n in f) > 0.3:
            quads.append(tuple(vid(n) for n in f))
    if quads:
        colmesh('sulphur deposit', out, quads, 'sulphur', cols)


# ---------------------------------------------------------------- crater, cracks, crust, scree

def crater(api):
    o = C.cyl((CX, CY, FIRE_Z), 0.5, 0.06, 'fire', G, verts=20)
    for k in range(3):
        a = 0.4 + k * math.tau / 3
        api.glow('fire', round(CX + 0.2 * math.cos(a), 3), round(FIRE_Z + 0.14, 3), round(-(CY + 0.2 * math.sin(a)), 3))
    api.vapour('hot', CX, 7.25, -CY, 0.9, 2.6)


def cracks(api):
    """The bottom of each fumarole crack: an ember lump, its glow and its steam, with sulphur crust on the rim."""
    for k, (ac, sc) in enumerate(CRACKS):
        p = surf_pt(sc, ac)
        nrm = surf_normal(sc, ac)
        q = p + nrm * 0.02
        o = C.sphere(tuple(q), 0.13, 'fire', G, segs=8, rings=5, scale=(0.75, 0.75, 1.3),
                     rot=tuple(Vector((0, 0, 1)).rotation_difference(nrm).to_euler()))
        bake_scale()
        C.lumpy(o, 0.03, 9.0, 90 + k)
        g = p + nrm * 0.16
        api.glow('fire', round(g.x, 3), round(g.z, 3), round(-g.y, 3))
        api.vapour('hot', round(g.x, 3), round(g.z + 0.04, 3), round(-g.y, 3), 0.31, 1.23)
        for j, (ds, da) in enumerate(((0.07, 0.05), (-0.06, -0.06), (0.0, 0.08))):
            crust(sc + ds, ac + da, 0.09, 100 + 5 * k + j)


def crust(s, ai, r, seed):
    """A thin sulphur crust lying on the slope at (s, ai)."""
    p = surf_pt(s, ai)
    nrm = surf_normal(s, ai)
    o = C.sphere(tuple(p - nrm * 0.02), r, 'sulphur', G, segs=8, rings=4, scale=(1.0, 0.8, 0.32),
                 rot=tuple(Vector((0, 0, 1)).rotation_difference(nrm).to_euler()))
    bake_scale()
    C.lumpy(o, 0.25 * r, 3.0 / r, seed)
    paint(o, lambda x, y, sd=seed: mix(SUL_D, SUL_L, 0.4 + 0.5 * nz((x, y, 0.5), 5.0, sd)))
    return o


def talus(x, y, r, seed, ashy=False):
    o = chunk(x, y, r, 'basalt', seed, z=-0.03)
    lo = ASH_D if ashy else BAS_D
    paint(o, lambda a, b, s=seed: mix(lo, BAS_L, 0.25 + 0.45 * nz((a, b, 0.3), 4.0, s)))
    return o


def lump(x, y, r, seed, z=-0.02):
    o = chunk(x, y, r, 'sulphur', seed, z=z)
    paint(o, lambda a, b, s=seed: mix(SUL_D, SUL_L, 0.4 + 0.55 * nz((a, b, 0.7), 6.0, s)))
    return o


def sulphur_heap(x, y, r, seed, h=0.6):
    o = heap(x, y, r, 'sulphur', seed, h=h)
    paint(o, lambda a, b, s=seed: mix(mix(SUL_D, SUL_L, 0.45 + 0.5 * nz((a, b, 0.2), 4.5, s)), ASH_D,
                                      0.3 * sstep(0.2, 0.6, nz((a, b, 0.9), 2.2, s + 5))))
    return o


# ---------------------------------------------------------------- the works

def claim(x, y, r, what):
    """A footprint on the ground: inside the site, off the cone, clear of the yard, the crates and earlier props."""
    if math.hypot(x, y) + r > R_SAFE:
        raise RuntimeError('volcano: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    if box_gap(x, y, YARD) < r or box_gap(x, y, CRATE) < r:
        raise RuntimeError('volcano: %s at (%.2f, %.2f) r %.2f reaches into the yard or the crates' % (what, x, y, r))
    a = math.atan2(y - CY, x - CX)
    if math.hypot(x - CX, y - CY) - r < base_r(a) - 0.1:
        raise RuntimeError('volcano: %s at (%.2f, %.2f) r %.2f stands on the cone' % (what, x, y, r))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('volcano: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    OCC.append((x, y, r, what))


def sulphur_pit(x, y, r):
    """A shallow pit lined with a course of dressed stones, half a second course on the back, full of sulphur."""
    n = 12
    for k in range(n):
        a = k * math.tau / n + rr.uniform(-0.06, 0.06)
        o = C.box((x + r * math.cos(a), y + r * math.sin(a), 0.07), (0.17, 0.3 + rr.uniform(-0.03, 0.03), 0.17),
                  'vo_stone', G, rot=(rr.uniform(-0.08, 0.08), rr.uniform(-0.08, 0.08), a))
        shade(o, scale(STONE, rr.uniform(0.8, 1.2)))
    for k in range(5):
        a = 0.55 + k * math.tau / n + rr.uniform(-0.05, 0.05)
        o = C.box((x + (r + 0.02) * math.cos(a), y + (r + 0.02) * math.sin(a), 0.21), (0.15, 0.26, 0.12),
                  'vo_stone', G, rot=(0, rr.uniform(-0.06, 0.06), a + 0.26))
        shade(o, scale(STONE, rr.uniform(0.75, 1.1)))
    o = C.sphere((x, y, 0.0), r - 0.05, 'sulphur', G, segs=14, rings=6, scale=(1.0, 1.0, 0.22))
    bake_scale()
    C.lumpy(o, 0.03, 5.0, 51)
    C.cut_below(o, z=0.0)
    paint(o, lambda a, b: mix(SUL_D, SUL_L, 0.3 + 0.6 * nz((a, b, 0.4), 4.0, 52)))
    # a plank across one side to stand on, and a shovel left stuck in the sulphur
    plank(x + 0.1, y - 0.12, 0.27, 1.35, 0.2, 0.05, yaw=0.5)
    shovel_in(x - 0.18, y + 0.15, 0.4)


def shovel_in(x, y, yaw):
    """A shovel stuck blade-down in a heap, handle leaning back."""
    c, s = math.cos(yaw), math.sin(yaw)
    metal(C.box((x, y, 0.1), (0.2, 0.03, 0.24), 'iron', G, rot=(0.25, 0, yaw)))
    top = (x - 0.3 * s, y + 0.3 * c, 1.0)
    beam((x - 0.02 * s, y + 0.02 * c, 0.2), top, 0.035)
    plank(top[0], top[1], top[2], 0.16, 0.035, 0.035, yaw=yaw, dark=True)


def basket(x, y, yaw, seed, h=0.36, r=0.2, fill=True):
    """A wicker basket: flared staves, two darker hoops, a rope handle on each side, sulphur heaped in it."""
    o = C.cyl((x, y, h / 2), r * 0.82, h, 'vo_wicker', G, verts=12, r_top=r)
    base = rr.choice(WICKER)
    paint(o, lambda a, b, c=base: scale(c, 0.85 + 0.2 * math.sin(10 * math.atan2(b - y, a - x)) ** 2))
    for zz, rad in ((0.05, r * 0.85), (h - 0.02, r + 0.01)):
        t = C.torus((x, y, zz), rad, 0.025, 'vo_wicker', G, maj=12, mn=4)
        shade(t, scale(base, 0.6))
    c, s = math.cos(yaw), math.sin(yaw)
    for side in (-1, 1):
        px, py = x + side * (r + 0.02) * c, y + side * (r + 0.02) * s
        beam((px - 0.06 * s, py + 0.06 * c, h - 0.03), (px + side * 0.03 * c, py + side * 0.03 * s, h + 0.07), 0.025,
             'vo_wicker')
        beam((px + side * 0.03 * c, py + side * 0.03 * s, h + 0.07), (px + 0.06 * s, py - 0.06 * c, h - 0.03), 0.025,
             'vo_wicker')
    if fill:
        o = C.sphere((x, y, h - 0.03), r * 0.92, 'sulphur', G, segs=8, rings=5, scale=(1, 1, 0.45))
        bake_scale()
        C.lumpy(o, 0.03, 9.0, seed)
        C.cut_below(o, z=-0.06)
        paint(o, lambda a, b, sd=seed: mix(SUL_D, SUL_L, 0.4 + 0.5 * nz((a, b, 0.1), 7.0, sd)))


def tongs(x, y, yaw, z=0.0, pitch=0.0):
    """Long iron tongs lying flat: two arms crossing at a pivot pin, bent jaws, handle loops."""
    c, s = math.cos(yaw), math.sin(yaw)

    def p(u, v, w=0.0):
        return (x + u * c - v * s, y + u * s + v * c, z + w + u * math.sin(pitch))
    for side in (-1, 1):
        beam(p(-0.55, side * 0.07, 0.02), p(0.25, -side * 0.025, 0.02), 0.035, 'iron')
        beam(p(0.25, -side * 0.025, 0.02), p(0.4, side * 0.04, 0.03), 0.035, 'iron')
        beam(p(0.4, side * 0.04, 0.03), p(0.5, side * 0.005, 0.04), 0.04, 'iron')
        beam(p(-0.55, side * 0.07, 0.02), p(-0.62, side * 0.05, 0.02), 0.03, 'iron')
    metal(C.cyl(p(0.2, 0.0, 0.03), 0.03, 0.08, 'iron', G, verts=6))


def sled(x, y, yaw):
    """A timber sled: runners turned up at the front, a plank deck, side boards, a load of sulphur, the tongs on top."""
    c, s = math.cos(yaw), math.sin(yaw)

    def p(u, v, z=0.0):
        return (x + u * c - v * s, y + u * s + v * c, z)
    for v in (-0.22, 0.22):
        beam(p(-0.46, v, 0.04), p(0.36, v, 0.04), 0.06, 'timber_dark', d=0.07)
        beam(p(0.34, v, 0.04), p(0.5, v, 0.17), 0.06, 'timber_dark')
    for k in range(7):
        u = -0.42 + k * 0.13
        plank(*p(u, 0, 0.1), 0.115, 0.56, 0.03, yaw=yaw + rr.uniform(-0.05, 0.05), dark=rr.random() < 0.25)
    for v in (-0.27, 0.27):
        plank(*p(-0.04, v, 0.18), 0.86, 0.035, 0.12, yaw=yaw, dark=True)
    plank(*p(-0.47, 0, 0.18), 0.035, 0.58, 0.12, yaw=yaw, dark=True)
    beam(p(0.5, -0.22, 0.17), p(0.5, 0.22, 0.17), 0.05, 'timber_dark')
    for k, (u, v, r) in enumerate(((-0.24, 0.06, 0.14), (0.0, -0.08, 0.15), (0.2, 0.09, 0.12), (-0.05, 0.13, 0.1))):
        lump(*p(u, v)[:2], r, 60 + k, z=0.1)
    tongs(*p(0.0, -0.05)[:2], yaw + 0.12, z=0.27)
    return p(0.5, 0, 0.17)


def rope_line(pts, w=0.025):
    for a, b in zip(pts, pts[1:]):
        shade(beam(a, b, w, 'timber'), ROPE)


def crate(x, y, yaw, s=0.38):
    c, si = math.cos(yaw), math.sin(yaw)
    plank(x, y, s / 2 - 0.02, s, s, s, yaw=yaw)
    for u in (-s / 2 + 0.03, s / 2 - 0.03):
        plank(x + u * c, y + u * si, s / 2 - 0.02, 0.05, s + 0.02, s + 0.01, yaw=yaw, dark=True)
    plank(x, y, s - 0.015, s - 0.1, s - 0.12, 0.012, yaw=yaw, dark=True)


def sack(x, y, yaw, seed, lean=0.0):
    o = C.sphere((x, y, 0.08), 0.2, 'vo_sack', G, segs=8, rings=6, scale=(1.0, 0.7, 0.6), rot=(lean, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.03, 5.0, seed)
    C.cut_below(o, z=-0.07)
    paint(o, lambda a, b, s=seed: mix(BURLAP[0], BURLAP[1], 0.5 + 0.5 * nz((a, b, 0.0), 5.0, s)))
    t = C.cyl((x + 0.17 * math.cos(yaw), y + 0.17 * math.sin(yaw), 0.12), 0.035, 0.08, 'vo_sack', G, verts=6,
              rot=(0, math.pi / 2, yaw))
    shade(t, BURLAP[2])


def bucket(x, y, seed):
    o = C.cyl((x, y, 0.12), 0.12, 0.26, 'timber_dark', G, verts=10, r_top=0.145)
    wood(o, dark=True)
    for zz, r in ((0.05, 0.128), (0.21, 0.143)):
        metal(C.cyl((x, y, zz), r, 0.025, 'iron', G, verts=10))
    o = C.sphere((x, y, 0.22), 0.13, 'sulphur', G, segs=7, rings=4, scale=(1, 1, 0.5))
    bake_scale()
    C.lumpy(o, 0.025, 8, seed)
    paint(o, lambda a, b: SUL)
    beam((x - 0.14, y, 0.25), (x, y + 0.02, 0.36), 0.012, 'iron')
    beam((x, y + 0.02, 0.36), (x + 0.14, y, 0.25), 0.012, 'iron')


def barrel(x, y):
    o = C.cyl((x, y, 0.27), 0.19, 0.54, 'timber', G, verts=10)
    wood(o)
    o = C.cyl((x, y, 0.27), 0.205, 0.3, 'timber', G, verts=10, caps=False)
    wood(o)
    for z in (0.08, 0.46):
        metal(C.cyl((x, y, z), 0.2, 0.035, 'iron', G, verts=10))


def coil(x, y):
    for k, dz in enumerate((0.03, 0.08)):
        o = C.torus((x + 0.01 * k, y, dz), 0.13 - 0.01 * k, 0.03, 'vo_sack', G, maj=12, mn=4)
        shade(o, ROPE if k else scale(ROPE, 0.85))


def pick(x, y, tx, ty, tz, yaw_head):
    beam((x, y, 0.02), (tx, ty, tz), 0.04)
    metal(C.box((tx, ty, tz + 0.02), (0.5, 0.05, 0.06), 'iron', G, rot=(0, 0.12, yaw_head)))


def lamp(api, lx, ly, top, yaw):
    """A lantern hanging from a hook at height top: a short chain, the glass box, iron cap and base."""
    beam((lx, ly, top), (lx, ly, top - 0.08), 0.02, 'iron')
    C.box((lx, ly, top - 0.24), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    metal(C.box((lx, ly, top - 0.095), (0.26, 0.26, 0.05), 'iron', G, rot=(0, 0, yaw)))
    metal(C.box((lx, ly, top - 0.385), (0.22, 0.22, 0.04), 'iron', G, rot=(0, 0, yaw)))
    api.glow('lantern', round(lx, 3), round(top - 0.24, 3), round(-ly, 3))


def lantern_post(api, px, py, ax, ay, h=1.9):
    """A lantern on a timber post: a braced arm toward (ax, ay), the lamp hanging under it, stones at the foot."""
    beam((px, py, -0.04), (px, py, h), 0.14, 'timber_dark')
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lamp(api, px + ax * 0.42, py + ay * 0.42, h - 0.1, yaw)
    for k, (dx, dy) in enumerate(((0.12, 0.05), (-0.1, 0.1), (0.02, -0.13))):
        talus(px + dx, py + dy, 0.07, 190 + k)


def warning_post(api, px, py):
    """A tall warning post: a crossbar on knee braces with a lantern hanging at each end, a yellow board with black
    bars nailed to the post, a cairn of stones round its foot."""
    h = 2.25
    beam((px, py, -0.05), (px, py, h), 0.16, 'timber_dark')
    plank(px, py, h - 0.12, 1.15, 0.1, 0.1, dark=True)
    for side in (-1, 1):
        beam((px + side * 0.06, py, h - 0.55), (px + side * 0.36, py, h - 0.16), 0.05, 'timber_dark')
        lamp(api, px + side * 0.5, py, h - 0.17, 0.0)
    board = (px, py - 0.11, 1.32)
    o = C.box(board, (0.62, 0.04, 0.42), 'sulphur', G)
    shade(o, SUL_L)
    for dx in (-0.16, 0.08):
        o = C.box((px + dx, py - 0.135, 1.32), (0.09, 0.012, 0.5), 'timber_dark', G, rot=(0, 0.75, 0))
        shade(o, (0.03, 0.03, 0.03))
    for dz in (-0.23, 0.23):
        plank(px, py - 0.14, 1.32 + dz, 0.68, 0.03, 0.05, dark=True)
    for k, a in enumerate((0.3, 1.5, 2.6, 3.7, 4.9)):
        talus(px + 0.2 * math.cos(a), py + 0.2 * math.sin(a), 0.09 + 0.02 * (k % 2), 200 + k)


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('basalt', 'rock', BAS)
    api.tint('vo_stone', 'rock', STONE)
    api.tint('sulphur', 'sandstone', SUL)
    api.tint('vo_wicker', 'timber', WICKER[0])
    api.tint('vo_sack', 'timber', BURLAP[0])

    # where the props stand (claimed first, so a bad spot fails before the long cone build)
    PIT = (-3.35, -2.3, 0.56)
    HEAPS = [(-4.2, -0.5, 0.34, 0.62), (-3.05, -3.45, 0.24, 0.55), (4.4, -2.15, 0.3, 0.6), (3.05, -1.0, 0.22, 0.5)]
    claim(PIT[0], PIT[1], PIT[2] + 0.14, 'pit')
    for k, (x, y, r, h) in enumerate(HEAPS):
        claim(x, y, r + 0.06, 'heap %d' % k)
    SLED = (3.35, -2.6, 0.55)
    claim(SLED[0], SLED[1], 0.56, 'sled')
    for x, y, r in [PIT, SLED] + [(x, y, r) for x, y, r, h in HEAPS]:
        SPOTS.append((x, y, r))

    cone()
    crater(api)
    cracks(api)

    # sulphur crust patches on the rubble at the front foot
    for k, ai in enumerate((-2.6, -2.25, -1.85, -1.4, -0.95, -0.55)):
        crust(0.03 + 0.02 * (k % 2), ai + 0.08 * na(k, 1.0, 64), 0.13 + 0.03 * (k % 3), 230 + k)

    # the works, left of the yard: the sulphur pit, baskets, heaps, a pick, a bucket, sacks, the lantern post
    sulphur_pit(*PIT)
    for k, (x, y, r, h) in enumerate(HEAPS):
        sulphur_heap(x, y, r, 150 + k, h=h)
        for j, (a, d) in enumerate(((0.5, 1.25), (2.6, 1.35), (4.4, 1.2))):
            lump(x + d * r * math.cos(a + k), y + d * r * math.sin(a + k), 0.06 + 0.02 * (j % 2), 160 + 5 * k + j)
    for k, (x, y, yaw, fill) in enumerate(((-4.4, -1.6, 0.3, True), (-4.62, -2.25, 1.1, True),
                                          (-2.42, -3.6, -0.4, False))):
        claim(x, y, 0.24, 'basket %d' % k)
        basket(x, y, yaw, 170 + k, fill=fill)
    claim(-4.1, -2.95, 0.2, 'pick')
    pick(-4.1, -2.95, -4.02, -2.7, 0.82, 0.7)
    claim(-2.55, -2.65, 0.17, 'bucket a')
    bucket(-2.55, -2.65, 181)
    claim(-3.75, -3.5, 0.25, 'sack a')
    sack(-3.75, -3.5, 0.9, 182)
    claim(-3.2, -4.05, 0.22, 'sack b')
    sack(-3.2, -4.05, -0.5, 183, lean=0.35)
    claim(-2.45, -1.95, 0.16, 'lantern post')
    lantern_post(api, -2.45, -1.95, 1.0, 0.0)

    # the works, right of the yard: the warning post, the sled with tongs, a second pair of tongs, sacks, a barrel,
    # a crate, rope, a bucket
    claim(2.45, -1.85, 0.25, 'warning post')
    warning_post(api, 2.45, -1.85)
    nose = sled(SLED[0], SLED[1], 0.55)
    claim(2.75, -3.45, 0.42, 'tongs')
    tongs(2.75, -3.45, -0.5)
    claim(4.35, -1.15, 0.22, 'barrel')
    barrel(4.35, -1.15)
    claim(4.55, -0.25, 0.3, 'crate')
    crate(4.55, -0.25, 0.4)
    claim(4.15, -3.15, 0.24, 'sack c')
    sack(4.15, -3.15, 2.1, 184)
    claim(3.55, -3.6, 0.17, 'coil')
    coil(3.55, -3.6)
    rope_line([nose, (nose[0] + 0.3, nose[1] + 0.05, 0.03), (3.6, -3.45, 0.04)])
    claim(2.42, -2.72, 0.16, 'bucket b')
    bucket(2.42, -2.72, 185)

    # scree and fallen basalt along the foot, thicker toward the yard; ash-grey stones further out
    rs = random.Random(911)
    placed = 0
    for k in range(26):
        ai = -2.75 + 2.4 * rs.random()
        d = surf(rs.uniform(0.0, 0.05), ai)
        out = rs.uniform(-0.1, 0.75) ** 1.0
        x, y = d['x'] + out * math.cos(d['a']), d['y'] + out * math.sin(d['a'])
        r = rs.choice((0.06, 0.08, 0.1, 0.13, 0.17))
        if box_gap(x, y, YARD) < r + 0.05 or any(math.hypot(x - ox, y - oy) < r + o_r for ox, oy, o_r, _ in OCC):
            continue
        talus(x, y, r, 300 + k, ashy=k % 3 == 0)
        placed += 1
    for k, ai in enumerate((-0.2, 0.5, 1.3, 2.4, 2.9, -2.95)):
        d = surf(0.04, ai)
        talus(d['x'], d['y'], 0.22 + 0.05 * (k % 2), 340 + k)

    print('volcano: %d foot stones placed' % placed)
    api.crates(0.0, 4.92)
