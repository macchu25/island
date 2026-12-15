"""Bãi cát (`sand`): a low field of wind-shaped dunes on the beach. Three dunes of three sizes stand at the back and
the right front, each with a long pale windward slope combed by ripple ridges, a sharp crest and a short warm slip
face, all turned by one wind that blows to the right. On the left a rope scraper works the foot of the big dune: a
timber winch on a plank deck with a brass gear, a slack haul rope to a toothed drag bucket seated on the sand, a tail
rope to a block post, and the bucket's trail between two low berms. In the middle a tilted sand screen with its
fine heap in front and the stones behind. On the right a timber conveyor 3.2 long climbs from a full hopper to a
hooded head 1.4 up, on braced trestles with a king post and ties, and pours onto a tall cone of white sand; a lean-to
bagging shed and sacks stand behind it. A ragged skirt of pale sand with small drifts ties the works into the beach.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: timber (timber, timber_dark, belt), plaster (sand, cone, skirt, sacks, rope, canvas, metal), brass
and glow:lantern in the static node; the belt-load mover is plaster only: 5 draw calls.
"""
import math
import random

from mathutils import Vector, noise

G = 'sand'
R_SAFE = 4.32                           # props stay inside this radius (site r 4.5)
R_MESH = 4.38                           # sheet vertices are pulled back inside this radius
YARD = (-1.95, 1.95, -3.38, -1.58)      # the yard's standing area (Blender x0, x1, y0, y1): nothing above 0.1
CRATE = (-3.51, -2.01, -2.48, -1.58)    # the crate stack space at the left front: nothing above 0.1

WIND = math.pi + 0.3                    # the wind blows toward this heading (from +x): to the left, so the windward
                                        # slopes face the sun (right, back) and the slip faces lie in shade
WU = (math.cos(WIND), math.sin(WIND))   # downwind
WV = (-WU[1], WU[0])                    # across the wind

# dunes: crest centre x, y; windward length, half width, height, horn bend, seed
DUNES = [(-2.45, 2.3, 1.7, 1.35, 0.45, 0.22, 3),
         (1.05, 3.0, 1.3, 1.05, 0.34, 0.18, 7),
         (3.0, -1.75, 0.95, 0.75, 0.24, 0.14, 11)]

# the conveyor: belt top from LOW (z Z_LOW) up SPAN along the slope, rising RISE
LOW = (0.1, 1.55)
Z_LOW = 0.42
SPAN = 3.2
RISE = 1.0
YAW = math.atan2(-1.395, 2.70)          # toward the right front
PITCH = math.asin(RISE / SPAN)
LUMP_PITCH = 0.5                        # spacing of the sand lumps on the belt = the loop's travel
LUMP_S0 = 0.3                           # first lump, inside the hopper
LUMPS = 5                               # the last one runs from s 2.3 into the hood (s 2.62 on) at 2.8
HOPPER = (-0.15, 0.62)                  # belt s range under the hopper
HOOD = (2.5, 3.22)                      # belt s range under the head hood; the drum and the drop stay open
TRESTLES = (1.1, 2.05)

# the scraper
WINCH = (-2.55, -0.75)
BUCKET = (-2.15, 0.45)
TAIL = (-1.72, 1.73)                    # the tail block post at the foot of the big dune

SCREEN = (-0.55, 0.35)
SHED = (2.95, 1.85)

WOOD = [(1.0, 0.95, 0.88), (0.92, 0.86, 0.78), (0.84, 0.77, 0.68), (1.0, 0.9, 0.76), (0.78, 0.72, 0.64)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
# vertex colours are linear: 0.2 linear is about 0.48 on screen
METAL = [(0.1, 0.1, 0.11), (0.13, 0.12, 0.12), (0.08, 0.08, 0.09)]
BELT = [(0.06, 0.05, 0.045), (0.08, 0.065, 0.055), (0.05, 0.045, 0.04)]
BURLAP = [(0.82, 0.68, 0.48), (0.74, 0.6, 0.42), (0.86, 0.73, 0.53)]
ROPE = (0.16, 0.11, 0.06)

WHITE = (1.0, 1.0, 1.0)                 # the cone, the brightest thing here
BRIGHT = (1.0, 0.94, 0.8)               # crest lines and ripple crests
CREAM = (0.97, 0.86, 0.64)              # high windward slope
SAND = (0.8, 0.58, 0.33)                # low windward slope
WARM = (0.6, 0.34, 0.16)                # slip face
WARM_DARK = (0.42, 0.22, 0.1)           # foot of the slip face
GROUND = (0.96, 0.74, 0.48)             # the beach colour, where the skirt thins out
PALE = (1.0, 0.96, 0.87)                # the skirt: paler than the beach
TRAIL = (0.5, 0.33, 0.18)               # dragged, damp sand

rr = random.Random(5113)
OCC = []


def rect_gap(x, y, rect):
    x0, x1, y0, y1 = rect
    return math.hypot(max(x0 - x, 0.0, x - x1), max(y0 - y, 0.0, y - y1))


def claim(x, y, r, what):
    """A footprint on the ground: inside the safe radius, clear of the yard, the crate space and earlier footprints."""
    if math.hypot(x, y) + r > R_SAFE:
        raise RuntimeError('sand: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    for rect, name in ((YARD, 'the yard'), (CRATE, 'the crate space')):
        if rect_gap(x, y, rect) < r + 0.08:
            raise RuntimeError('sand: %s at (%.2f, %.2f) r %.2f reaches into %s' % (what, x, y, r, name))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('sand: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    OCC.append((x, y, r, what))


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


def beam(p0, p1, w, mkey, d=None, dark=None):
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    e = Vector((0, 0, 1)).rotation_difference(v.normalized()).to_euler()
    o = C.box(tuple((p0 + p1) / 2), (w, d or w, v.length), mkey, G, rot=tuple(e))
    if mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark') if dark is None else dark)
    elif mkey == 'sand_metal':
        metal(o)
    elif mkey == 'rope':
        shade(o, ROPE)
    return o


def plank(x, y, z, sx, sy, sz, yaw=0.0, dark=False, tilt=(0.0, 0.0)):
    return wood(C.box((x, y, z), (sx, sy, sz), 'timber_dark' if dark else 'timber', G, rot=(tilt[0], tilt[1], yaw)), dark)


def rope(pts, w=0.045):
    """A rope along the points: a square bar, rope coloured."""
    nrm = [(0, 0, 1)] * len(pts)
    return shade(C.sweep(pts, nrm, w, w * 0.8, 'rope', G, 'rope'), ROPE)


def sag(p0, p1, dip, n=10, floor=0.022):
    """Points of a slack rope from p0 to p1 hanging dip below the chord, lying on the sand where it reaches it."""
    out = []
    for k in range(n + 1):
        t = k / n
        x = p0[0] + (p1[0] - p0[0]) * t
        y = p0[1] + (p1[1] - p0[1]) * t
        z = p0[2] + (p1[2] - p0[2]) * t - dip * 4 * t * (1 - t)
        out.append((x, y, max(floor, z)))
    return out


class Frame:
    """Local axes of a prop: (u, v) on the ground turned by yaw about (x, y)."""
    def __init__(self, x, y, yaw):
        self.x, self.y, self.yaw = x, y, yaw
        self.c, self.s = math.cos(yaw), math.sin(yaw)

    def p(self, u, v, z=0.0):
        return (self.x + u * self.c - v * self.s, self.y + u * self.s + v * self.c, z)


# ---------------------------------------------------------------- dunes

def dune(cx, cy, Lw, W, H, horn, seed):
    """One dune: a long windward slope up to a sharp crest that bends downwind at the horns, and a short steep slip
    face. Two meshes that meet at the crest, so the light breaks there; ripple ridges across the windward slope."""
    NW, NS, NV = 16, 4, 14
    eu, ev = WU, WV

    def col_data(s):
        f = max(0.0, 1 - s * s)
        hv = H * f ** 1.5 * (1 + 0.08 * n2(s, 0.3, 2.0, seed))      # the crest falls away gently toward both ends
        c = horn * s * s + 0.12 * math.sin(2.4 * s + seed) + 0.05 * n2(s, 1.1, 1.7, seed + 1)   # a sinuous crest
        u0 = -Lw * (0.3 + 0.7 * math.sqrt(f))
        u1 = c + 0.08 + hv * 1.6                                    # the slip face, about 32 degrees
        return hv, c, u0, u1

    def at(u, v, z, jit=True):
        x = cx + u * eu[0] + v * ev[0]
        y = cy + u * eu[1] + v * ev[1]
        if jit:
            x += 0.03 * n2(x, y, 2.3, seed + 5)
            y += 0.03 * n2(x, y, 2.3, seed + 6)
        x, y = inside(x, y)
        return x, y, z

    def sink(z):
        return z - 0.045 * (1 - C.smoothstep(0.0, 0.1, z))

    def wind_z(hv, t):
        return hv * (0.55 * t * t * (3 - 2 * t) + 0.45 * t)

    wv, wc, lv, lc = [], [], [], []
    for j in range(NV + 1):
        s = -1 + 2 * j / NV
        v = s * W
        hv, c, u0, u1 = col_data(s)
        for i in range(NW + 1):
            t = i / NW
            u = u0 + (c - u0) * t
            z = wind_z(hv, t)
            x, y, _ = at(u, v, 0, jit=i < NW)
            z = sink(z + 0.018 * n2(x, y, 3.0, seed) * C.smoothstep(0.0, 0.15, z))
            wv.append((x, y, z))
            lit = mix(SAND, CREAM, t ** 0.8 + 0.12 * n2(x, y, 1.8, seed + 2))
            if i == NW:
                lit = BRIGHT                                    # the crest line catches the light
            wc.append(mix(mix(GROUND, PALE, 0.5), lit, C.smoothstep(-0.03, 0.12, z)))
        for i in range(NS + 1):
            t = i / NS
            u = c + 0.006 + (u1 - c) * t
            z = hv * (1 - t) - (0.006 if i == 0 else 0.0)
            x, y, _ = at(u, v, 0, jit=i > 0)
            if i == 0:
                x, y = wv[-1][0] + 0.004 * eu[0], wv[-1][1] + 0.004 * eu[1]
            z = sink(z)
            lv.append((x, y, z))
            streak = 0.9 + 0.14 * math.sin(7.3 * s + seed) + 0.06 * n2(x, y, 4.0, seed + 4)   # grain-flow streaks
            face = scale(mix(WARM, WARM_DARK, t + 0.15 * n2(x, y, 2.5, seed + 3)), streak)
            if i == 0:
                face = mix(WARM, BRIGHT, 0.3)
            lc.append(mix(mix(GROUND, WARM, 0.3), face, C.smoothstep(-0.03, 0.1, z)))

    def quads(nr):
        return [((j * nr + i, j * nr + i + 1, (j + 1) * nr + i + 1, (j + 1) * nr + i), (0, 0, 1))
                for j in range(NV) for i in range(nr - 1)]
    colmesh('dune windward', wv, quads(NW + 1), 'sand_pale', wc)
    colmesh('dune slip face', lv, quads(NS + 1), 'sand_pale', lc)

    # a few short ripple ridges, staggered, on the lower windward slope: a bright upwind face, a warm downwind face
    verts, cols, faces = [], [], []
    for k, (tk, sc) in enumerate(((0.2, -0.35), (0.31, 0.3), (0.43, -0.05), (0.56, 0.42))):
        tk += 0.025 * n2(k, 0.5, 3.1, seed)
        sc += 0.1 * n2(k, 2.5, 1.9, seed)
        half = 0.36
        m = 6
        base = len(verts)
        for q in range(m + 1):
            s = sc - half + 2 * half * q / m
            hv, c, u0, u1 = col_data(s)
            t = tk + 0.045 * math.sin(2.6 * s + seed + 1.7 * k)
            L = c - u0
            amp = math.sin(math.pi * q / m) ** 0.6
            for du, dz, col, w in ((-0.05, 0.006, BRIGHT, 0.0), (0.0, 0.008 + 0.012 * amp, BRIGHT, 0.6),
                                   (0.03, 0.006, WARM, 0.3)):
                tt = t + du / L
                x, y, _ = at(u0 + L * tt, s * W, 0, jit=False)
                z = wind_z(hv, tt) + dz
                verts.append((x, y, z))
                ground = mix(SAND, CREAM, tt ** 0.7)
                cols.append(mix(ground, col, w * amp))
        for q in range(m):
            a, b = base + 3 * q, base + 3 * (q + 1)
            faces.append(((a, b, b + 1, a + 1), (0, 0, 1)))
            faces.append(((a + 1, b + 1, b + 2, a + 2), (0, 0, 1)))
    colmesh('ripples', verts, faces, 'sand_pale', cols, smooth=False)


def flat_ripples(x, y, length, seed, n=3, gap=0.22):
    """A few wind ripples on the open sand, across the wind."""
    verts, cols, faces = [], [], []
    for k in range(n):
        m = 7
        base = len(verts)
        for q in range(m + 1):
            v = -length / 2 + length * q / m
            amp = math.sin(math.pi * q / m) ** 0.7
            wob = 0.05 * math.sin(2.3 * v + seed + k)
            for du, dz, col in ((-0.06, 0.0, CREAM), (0.0, 0.012 + 0.026 * amp, BRIGHT), (0.04, 0.0, mix(GROUND, WARM, 0.4))):
                u = (k - (n - 1) / 2) * gap + wob + du
                px = x + u * WU[0] + v * WV[0]
                py = y + u * WU[1] + v * WV[1]
                verts.append((px, py, 0.012 + dz))
                cols.append(col)
        for q in range(m):
            a, b = base + 3 * q, base + 3 * (q + 1)
            faces.append(((a, b, b + 1, a + 1), (0, 0, 1)))
            faces.append(((a + 1, b + 1, b + 2, a + 2), (0, 0, 1)))
    return colmesh('flat ripples', verts, faces, 'sand_pale', cols, smooth=False)


def drift(x, y, length, h, seed):
    """A small wind drift: a low mound with its tail downwind."""
    cx, cy = x + 0.35 * length * WU[0], y + 0.35 * length * WU[1]
    o = C.sphere((cx, cy, 0.0), length / 2, 'sand_pale', G, segs=10, rings=5, scale=(1.0, 0.42, h / (length / 2)),
                 rot=(0, 0, WIND))
    bake_scale()
    C.lumpy(o, 0.02, 4.0, seed)
    C.cut_below(o, z=0.0)
    paint(o, lambda a, b, s=seed: mix(CREAM, SAND, 0.4 + 0.4 * n2(a, b, 4, s)))
    return o


# ---------------------------------------------------------------- the white cone

def cone(x, y, R, H, seed):
    """A tall cone of white sand under the conveyor's head: straight sides and a low lumpy spill foot."""
    S = 16
    rings = [(1.3, -0.03, None), (1.15, 0.05, None), (1.04, 0.1, None)]
    zb = 0.13
    for t in (0.0, 0.2, 0.4, 0.58, 0.74, 0.87, 0.95):
        rings.append((1.0 - t, zb + (H - zb) * t, t))
    verts, cols = [], []
    for k, (rf, z, t) in enumerate(rings):
        for i in range(S):
            a = 2 * math.pi * (i + 0.5 * (k % 2)) / S
            c, s = math.cos(a), math.sin(a)
            if t is None:
                j = 1 + 0.16 * n2(c * 1.4 + x, s * 1.4 + y, 1.5, seed + k * 0.3) + 0.08 * n2(c * 3, s * 3, 2.3, seed)
            else:
                j = 1 + 0.05 * n2(c * 1.6 + x, s * 1.6 + y, 1.4, seed + 7) * (1 - t)
            px, py = inside(x + c * R * rf * j, y + s * R * rf * j)
            pz = z + (0.02 * n2(px, py, 5, seed) if t is None or t < 0.8 else 0.0)
            verts.append((px, py, pz))
            h = 0.0 if t is None else t
            flank = 0.6 * C.smoothstep(-0.3, 0.9, -(c * 0.75 + s * 0.65))        # the left front flank in shade
            runnel = 0.35 * C.smoothstep(0.15, 0.55, n2(c * 3.0, s * 3.0, 1.0, seed + 5)) * (1 - h)
            body = mix(WHITE, (0.55, 0.54, 0.52), flank + runnel)
            foot = mix(mix(WHITE, CREAM, 0.5), SAND, 0.15 + 0.6 * (rf - 1.0) / 0.3)
            cols.append(mix(foot, body, C.smoothstep(0.0, 0.22, h + (0.12 if t is not None else 0.0))))
    verts.append((x, y, H))
    cols.append(WHITE)
    faces = []
    K = len(rings)
    for k in range(K - 1):
        for i in range(S):
            a = 2 * math.pi * (i + 0.5) / S
            faces.append(((k * S + i, k * S + (i + 1) % S, (k + 1) * S + (i + 1) % S, (k + 1) * S + i),
                          (math.cos(a), math.sin(a), 0.6)))
    top = len(verts) - 1
    for i in range(S):
        faces.append((((K - 1) * S + i, (K - 1) * S + (i + 1) % S, top), (0, 0, 1)))
    return colmesh('white cone', verts, faces, 'sand_white', cols, smooth=False)


def spill(x, y, r, seed, h=0.45, col=None):
    o = heap(x, y, r, 'sand_pale', seed, h=h)
    paint(o, lambda a, b, s=seed, c=col or CREAM: mix(c, SAND, 0.2 + 0.35 * n2(a, b, 4, s)))
    return o


def lump(x, y, r, seed, col, z=-0.01):
    o = chunk(x, y, r, 'sand_pale', seed, z=z)
    paint(o, lambda a, b, s=seed: scale(col, 0.92 + 0.1 * n2(a, b, 6, s)))
    return o


# ---------------------------------------------------------------- the conveyor

CP, SP = math.cos(PITCH), math.sin(PITCH)
CY, SY = math.cos(YAW), math.sin(YAW)
CONE_AT = (LOW[0] + (SPAN + 0.45) * CP * CY, LOW[1] + (SPAN + 0.45) * CP * SY)   # where the sand lands, past the drum


def bp(s, v=0.0, h=0.0):
    """A point of the conveyor: s along the belt top from its low end, v across (left +), h straight up."""
    return (LOW[0] + s * CP * CY - v * SY, LOW[1] + s * CP * SY + v * CY, Z_LOW + s * SP + h)


def bslab(s, v, h, along, across, thick, mkey='timber', dark=None):
    """A board lying along the belt slope."""
    o = C.box(bp(s, v, h), (along, across, thick), mkey, G, rot=(0, -PITCH, YAW))
    if mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark') if dark is None else dark)
    elif mkey == 'sand_metal':
        metal(o)
    return o


def hslab(p, size, mkey='timber', tilt=(0.0, 0.0), dark=None):
    """A level board turned to the conveyor's heading."""
    o = C.box(p, size, mkey, G, rot=(tilt[0], tilt[1], YAW))
    if mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark') if dark is None else dark)
    elif mkey == 'sand_metal':
        metal(o)
    return o


def trestle(s, extra=0.0):
    """Two splayed legs from the sand up to the stringers, a cross tie, an X brace, a sill and pegs."""
    top = bp(s, 0, -0.17)[2]
    feet = []
    for sv in (-1, 1):
        a = bp(s, sv * 0.5, 0)
        b = bp(s, sv * 0.34, 0)
        beam((a[0], a[1], -0.04), (b[0], b[1], top + extra), 0.1, 'timber')
        feet.append(a)
        for du in (-0.12, 0.12):
            p = bp(s + du, sv * 0.55, 0)
            beam((p[0], p[1], -0.05), (p[0], p[1], 0.1), 0.04, 'timber_dark')       # pegs at the foot
    m = bp(s, 0, 0)
    hslab((m[0], m[1], top * 0.5), (0.07, 0.95, 0.08), 'timber_dark')               # cross tie
    hslab((m[0], m[1], 0.05), (0.14, 1.12, 0.07), 'timber_dark')                    # sill
    h0, h1 = 0.1, top * 0.5 - 0.05
    for sv in (-1, 1):
        p0 = bp(s, sv * 0.44, 0)
        p1 = bp(s, -sv * 0.4, 0)
        beam((p0[0], p0[1], h0), (p1[0], p1[1], h1), 0.045, 'timber_dark')
    return feet


def conveyor():
    """The belt frame from the hopper to the hooded head, and the moving row of sand lumps. Returns the lumps."""
    # stringers, belt in spliced lengths, the return belt, side boards with battens
    for sv in (-1, 1):
        bslab(SPAN / 2 - 0.02, sv * 0.33, -0.12, SPAN + 0.34, 0.075, 0.12, 'timber_dark')
    n = 4
    for k in range(n):
        L = (SPAN + 0.1) / n
        s = -0.05 + L * (k + 0.5)
        o = C.box(bp(s, 0, -0.028), (L - 0.01, 0.5, 0.05), 'belt', G, rot=(0, -PITCH, YAW))
        shade(o, BELT[k % len(BELT)])
        if k:
            bslab(-0.05 + L * k, 0, -0.002, 0.04, 0.52, 0.012, 'sand_metal')            # splice plates
    o = C.box(bp(SPAN / 2, 0, -0.22), (SPAN - 0.2, 0.46, 0.03), 'belt', G, rot=(0, -PITCH, YAW))
    shade(o, BELT[1])
    for sv in (-1, 1):
        bslab((HOPPER[1] + HOOD[0]) / 2, sv * 0.29, 0.02, HOOD[0] - HOPPER[1] + 0.06, 0.035, 0.15)
        s = HOPPER[1] + 0.25
        while s < HOOD[0] - 0.1:
            bslab(s, sv * 0.315, 0.02, 0.05, 0.03, 0.19, 'timber_dark')
            s += 0.42
    # idler rollers under the belt, their axle ends out past the stringers
    s = 0.35
    while s < SPAN - 0.1:
        p = bp(s, 0, -0.085)
        metal(C.cyl(p, 0.04, 0.8, 'sand_metal', G, verts=8, rot=(math.pi / 2, 0, YAW)))
        s += 0.4
    # trestles; the head one carries a king post with ties to both ends of the cantilever
    trestle(TRESTLES[0])
    trestle(TRESTLES[1], extra=0.0)
    for sv in (-1, 1):
        k0 = bp(TRESTLES[1], sv * 0.4, -0.2)
        k1 = bp(TRESTLES[1], sv * 0.4, 0.62)
        beam(k0, k1, 0.08, 'timber')
        beam(k1, bp(SPAN - 0.02, sv * 0.4, 0.3), 0.022, 'sand_metal')
        beam(k1, bp(TRESTLES[0] + 0.1, sv * 0.4, -0.05), 0.022, 'sand_metal')
        bslab(TRESTLES[1], sv * 0.4, 0.25, 0.1, 0.04, 0.03, 'sand_metal')
    hslab(bp(TRESTLES[1], 0, 0.64), (0.06, 0.88, 0.07), 'timber_dark')

    # the hopper over the low end: legs, a boxed foot, flared boards, full of sand
    hx, hy, _ = bp((HOPPER[0] + HOPPER[1]) / 2)
    zb = bp(HOPPER[0])[2] - 0.08
    zt = 0.98
    hl, hw = (HOPPER[1] - HOPPER[0]) * CP, 0.68
    for su in (-1, 1):
        for sv in (-1, 1):
            p = Frame(hx, hy, YAW).p(su * (hl / 2 + 0.02), sv * (hw / 2 + 0.02))
            beam((p[0], p[1], -0.04), (p[0], p[1], zt + 0.05), 0.09, 'timber_dark')
    f = Frame(hx, hy, YAW)
    for sv in (-1, 1):                                          # side walls
        hslab(f.p(0, sv * hw / 2, (zb + 0.8) / 2), (hl, 0.045, 0.8 - zb))
    hslab(f.p(-hl / 2, 0, (zb + 0.8) / 2), (0.045, hw, 0.8 - zb))     # back wall
    gate = bp(HOPPER[1])[2] + 0.13
    hslab(f.p(hl / 2, 0, (gate + 0.8) / 2), (0.045, hw, 0.8 - gate), dark=True)   # the gate over the outlet
    hslab(f.p(hl / 2 + 0.03, 0, gate + 0.02), (0.03, hw - 0.12, 0.04), 'sand_metal')
    for sv in (-1, 1):                                          # flared top boards
        hslab(f.p(0, sv * (hw / 2 + 0.07), 0.89), (hl + 0.2, 0.04, 0.24), tilt=(-sv * 0.45, 0))
    for su in (-1, 1):
        hslab(f.p(su * (hl / 2 + 0.07), 0, 0.89), (0.04, hw + 0.2, 0.24), tilt=(0, su * 0.45))
    for z in (0.32, 0.62):
        for sv in (-1, 1):
            hslab(f.p(0, sv * (hw / 2 + 0.03), z), (hl + 0.1, 0.02, 0.04), 'sand_metal')
    o = C.sphere((hx, hy, 0.88), 0.42, 'sand_pale', G, segs=12, rings=6, scale=(1.0, 0.95, 0.42), rot=(0, 0, YAW))
    bake_scale()
    C.lumpy(o, 0.035, 5.0, 41)
    C.cut_below(o, z=-0.05)
    paint(o, lambda a, b: mix(CREAM, SAND, 0.3 + 0.4 * n2(a, b, 5, 3)))
    # the hood over the head: side walls, a roof with battens, a curtain at its mouth, the drum, the chute
    hm = (HOOD[0] + HOOD[1]) / 2
    hlen = HOOD[1] - HOOD[0]
    for sv in (-1, 1):
        bslab(hm, sv * 0.31, 0.15, hlen, 0.04, 0.38)
    bslab(hm, 0, 0.36, hlen + 0.06, 0.72, 0.04, dark=False)
    for ds in (-0.28, 0.0, 0.28):
        bslab(hm + ds, 0, 0.39, 0.05, 0.76, 0.03, 'timber_dark')
    bslab(HOOD[0] + 0.02, 0, 0.25, 0.04, 0.6, 0.2, dark=True)
    o = C.cyl(bp(SPAN, 0, -0.1), 0.11, 0.56, 'timber_dark', G, verts=12, rot=(math.pi / 2, 0, YAW))
    wood(o, dark=True)
    for sv in (-1, 1):
        o = C.cyl(bp(SPAN, sv * 0.36, -0.1), 0.06, 0.08, 'brass', G, verts=8, rot=(math.pi / 2, 0, YAW))
    # sand thrown off the drum onto the cone's apex
    cx, cy = CONE_AT
    o = beam(bp(SPAN + 0.1, 0, -0.02), (cx, cy, 1.26), 0.08, 'sand_white')
    shade(o, (0.98, 0.96, 0.9))
    # the moving sand: a row of lumps, LUMP_PITCH apart, built at the loop's start
    lumps = []
    for k in range(LUMPS):
        s = LUMP_S0 + k * LUMP_PITCH
        o = C.sphere(bp(s, 0.03 * rr.uniform(-1, 1), 0.035), 0.13, 'sand_white', G, segs=8, rings=4,
                     scale=(1.35, 1.1, 0.5), rot=(0, -PITCH, YAW + rr.uniform(-0.3, 0.3)))
        bake_scale()
        C.lumpy(o, 0.018, 9.0, 60 + k)
        paint(o, lambda a, b, kk=k: mix(WHITE, CREAM, 0.3 + 0.3 * n2(a, b, 7, kk)))
        lumps.append(o)
    return lumps


# ---------------------------------------------------------------- the scraper

def winch(x, y, yaw):
    """The scraper's winch: a plank deck on sills, two A-frame stands, a rope drum with brass flanges, a brass gear
    and pinion with a crank, a brake lever, pegs at the corners. v points to the bucket."""
    f = Frame(x, y, yaw)
    for v in (-0.34, 0.34):
        plank(*f.p(0, v, 0.04), 1.32, 0.12, 0.1, yaw=yaw, dark=True)
    k = 0
    u = -0.6
    while u <= 0.61:
        plank(*f.p(u + 0.01 * rr.uniform(-1, 1), 0.0, 0.115), 0.11, 0.86, 0.035, yaw=yaw + rr.uniform(-0.04, 0.04),
              dark=rr.random() < 0.15)
        u += 0.12
        k += 1
    for su in (-1, 1):
        for sv in (-1, 1):
            p = f.p(su * 0.7, sv * 0.4)
            beam((p[0], p[1], -0.05), (p[0], p[1], 0.2), 0.05, 'timber_dark')
    zc = 0.78
    for su in (-0.44, 0.44):
        for sv in (-1, 1):
            beam(f.p(su, sv * 0.36, 0.13), f.p(su, sv * 0.05, zc + 0.05), 0.09, 'timber')
        plank(*f.p(su, 0, 0.44), 0.07, 0.62, 0.07, yaw=yaw, dark=True)              # cross tie
        plank(*f.p(su, 0, zc + 0.08), 0.12, 0.22, 0.1, yaw=yaw, dark=True)          # bearing block
        beam(f.p(su, -0.3, 0.14), f.p(su, 0.2, 0.44), 0.04, 'timber_dark')          # brace
    plank(*f.p(0, -0.36, 0.44), 0.95, 0.06, 0.07, yaw=yaw)                          # back rail
    rot = (0, math.pi / 2, yaw)
    o = C.cyl(f.p(0, 0, zc), 0.15, 0.76, 'timber_dark', G, verts=12, rot=rot)
    wood(o, dark=True)
    for u in (-0.36, 0.36):
        C.cyl(f.p(u, 0, zc), 0.24, 0.035, 'brass', G, verts=14, rot=rot)
    for k, u in enumerate((-0.27, -0.16, -0.05, 0.06)):
        shade(C.torus(f.p(u, 0, zc), 0.165, 0.03, 'rope', G, rot=rot, maj=12, mn=4), ROPE)
    # gear wheel outside the right stand, pinion and crank below it
    gu = -0.53
    C.cyl(f.p(gu, 0, zc), 0.3, 0.04, 'brass', G, verts=20, rot=rot)
    for k in range(10):
        a = 2 * math.pi * k / 10
        C.box(f.p(gu, 0.32 * math.cos(a), zc + 0.32 * math.sin(a)), (0.04, 0.06, 0.05), 'brass', G,
              rot=(a, 0, yaw))
    C.cyl(f.p(gu - 0.04, 0, zc), 0.07, 0.06, 'brass', G, verts=10, rot=rot)
    C.cyl(f.p(gu, -0.3, 0.42), 0.08, 0.05, 'brass', G, verts=10, rot=rot)
    beam(f.p(0.44, -0.3, 0.42), f.p(gu - 0.1, -0.3, 0.42), 0.03, 'sand_metal')
    beam(f.p(gu - 0.1, -0.3, 0.42), f.p(gu - 0.1, -0.5, 0.52), 0.045, 'timber_dark')
    beam(f.p(gu - 0.1, -0.5, 0.52), f.p(gu - 0.24, -0.5, 0.52), 0.04, 'timber')
    beam(f.p(0.6, 0.0, 0.13), f.p(0.62, -0.2, 0.95), 0.05, 'timber')                  # brake lever
    metal(C.box(f.p(0.62, -0.2, 0.97), (0.06, 0.06, 0.06), 'sand_metal', G, rot=(0, 0, yaw)))
    return f.p(0, 0.16, zc - 0.06)


def bucket(x, y, yaw):
    """The toothed drag bucket seated on the sand, mouth and teeth toward the winch (local +v). Returns the bridle
    ring and the tail eye."""
    f = Frame(x, y, yaw)
    plank(*f.p(0, 0, 0.0), 0.64, 0.56, 0.04, yaw=yaw, dark=True)                     # floor, sunk a little
    for su in (-1, 1):
        o = plank(*f.p(su * 0.31, -0.02, 0.15), 0.04, 0.54, 0.3, yaw=yaw)
        for v in (-0.2, 0.05):
            metal(C.box(f.p(su * 0.335, v, 0.15), (0.012, 0.04, 0.32), 'sand_metal', G, rot=(0, 0, yaw)))
    plank(*f.p(0, -0.28, 0.18), 0.64, 0.04, 0.36, yaw=yaw, dark=True)                 # back
    for z in (0.08, 0.3):
        metal(C.box(f.p(0, -0.305, z), (0.68, 0.012, 0.035), 'sand_metal', G, rot=(0, 0, yaw)))
    metal(C.box(f.p(0, 0.29, 0.03), (0.66, 0.05, 0.035), 'sand_metal', G, rot=(0, 0, yaw)))   # cutting lip
    for k in range(6):
        u = -0.26 + k * 0.104
        metal(C.box(f.p(u, 0.36, 0.015), (0.045, 0.13, 0.03), 'sand_metal', G, rot=(0.25, 0, yaw)))
    ring = f.p(0, 0.72, 0.08)
    for su in (-1, 1):
        beam(f.p(su * 0.31, 0.22, 0.24), ring, 0.022, 'sand_metal')
    metal(C.torus(ring, 0.05, 0.014, 'sand_metal', G, rot=(math.pi / 2, 0, yaw), maj=8, mn=4))
    o = C.sphere(f.p(0, -0.04, 0.17), 0.26, 'sand_pale', G, segs=10, rings=5, scale=(1.1, 0.95, 0.45))
    bake_scale()
    C.lumpy(o, 0.025, 6.0, 77)
    C.cut_below(o, z=-0.02)
    paint(o, lambda a, b: mix(CREAM, SAND, 0.3 + 0.4 * n2(a, b, 6, 2)))
    o = C.sphere(f.p(0, 0.5, 0.0), 0.26, 'sand_pale', G, segs=10, rings=5, scale=(1.35, 0.5, 0.35))
    bake_scale()
    C.lumpy(o, 0.02, 5.0, 78)
    C.cut_below(o, z=0.0)
    paint(o, lambda a, b: mix(SAND, TRAIL, 0.2 + 0.4 * n2(a, b, 6, 4)))
    return ring, f.p(0, -0.31, 0.22)


def trail(x0, y0, x1, y1, seed):
    """The bucket's drag trail: two low berms of pushed sand on either side of the track."""
    L = math.hypot(x1 - x0, y1 - y0)
    t = ((x1 - x0) / L, (y1 - y0) / L)
    side = (-t[1], t[0])
    for sv in (-1, 1):
        for k in range(3):
            a = (k + 0.5) / 3
            px = x0 + t[0] * L * a + side[0] * sv * (0.4 + 0.03 * n2(a, sv, 3, seed))
            py = y0 + t[1] * L * a + side[1] * sv * (0.4 + 0.03 * n2(a, sv, 3, seed))
            o = C.sphere((px, py, 0.0), L / 6 + 0.06, 'sand_pale', G, segs=8, rings=4,
                         scale=(1.0, 0.28, 0.16), rot=(0, 0, math.atan2(t[1], t[0])))
            bake_scale()
            C.lumpy(o, 0.012, 5.0, seed + 3 * k + sv)
            C.cut_below(o, z=0.0)
            paint(o, lambda a, b, s=seed + k: mix(CREAM, SAND, 0.3 + 0.4 * n2(a, b, 5, s)))


def trail_strip(x0, y0, x1, y1):
    """The track the bucket leaves: a strip of dark, scraped sand with the grooves of its teeth."""
    L = math.hypot(x1 - x0, y1 - y0)
    t = ((x1 - x0) / L, (y1 - y0) / L)
    side = (-t[1], t[0])
    vs = (-0.34, -0.22, -0.13, -0.05, 0.05, 0.13, 0.22, 0.34)
    n = 8
    verts, cols = [], []
    for i in range(n + 1):
        a = i / n
        fade = C.smoothstep(0.0, 0.2, a) * C.smoothstep(1.0, 0.75, a)
        for k, v in enumerate(vs):
            w = v * (1 + 0.1 * n2(a * 3, k, 2.0, 5))
            px = x0 + t[0] * L * a + side[0] * w
            py = y0 + t[1] * L * a + side[1] * w
            edge = k in (0, len(vs) - 1)
            verts.append((px, py, 0.006 if edge else 0.016))
            groove = k in (2, 5)
            c = TRAIL if not groove else scale(TRAIL, 0.78)
            cols.append(mix(GROUND, c, 0.0 if edge else 0.5 + 0.5 * fade))
    m = len(vs)
    faces = [((i * m + k, i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k), (0, 0, 1))
             for i in range(n) for k in range(m - 1)]
    return colmesh('drag trail', verts, faces, 'sand_pale', cols)


def block_post(x, y, toward):
    """The tail block: a post raked away from the load, planted in the dune's horn, a sheave block near the top."""
    ax, ay = toward
    beam((x - 0.1 * ax, y - 0.1 * ay, -0.05), (x + 0.04 * ax, y + 0.04 * ay, 1.0), 0.11, 'timber')
    plank(x + 0.04 * ax, y + 0.04 * ay, 1.0, 0.16, 0.16, 0.04, yaw=math.atan2(ay, ax), dark=True)
    o = C.cyl((x - 0.05 * ax, y - 0.05 * ay, 0.84), 0.09, 0.05, 'timber_dark', G, verts=10,
              rot=(math.pi / 2, 0, math.atan2(ay, ax)))
    wood(o, dark=True)
    metal(C.box((x - 0.03 * ax, y - 0.03 * ay, 0.84), (0.05, 0.12, 0.22), 'sand_metal', G,
                rot=(0, 0, math.atan2(ay, ax))))
    return (x - 0.08 * ax, y - 0.08 * ay, 0.8)


# ---------------------------------------------------------------- screen, shed, props

def screen(f):
    """A sand screen leaning back on two props: a timber frame with a metal mesh."""
    lean = 1.05                     # from the ground
    L = 1.35

    def sp(u, t, off=0.0):
        """A point on the screen face: u across, t from the foot (0) to the top (1)."""
        return f.p(u, -0.15 + t * L * math.cos(lean) + off * math.sin(lean), t * L * math.sin(lean) - off * math.cos(lean))
    for u in (-0.55, 0.55):
        beam(sp(u, -0.02), sp(u, 1.0), 0.08, 'timber')
    for t in (0.04, 0.97):
        beam(sp(-0.6, t), sp(0.6, t), 0.07, 'timber', dark=True)
    for k in range(7):
        u = -0.45 + k * 0.15
        beam(sp(u, 0.04), sp(u, 0.97), 0.014, 'sand_metal')
    for k in range(8):
        t = 0.1 + k * 0.11
        beam(sp(-0.53, t), sp(0.53, t), 0.012, 'sand_metal')
    for u in (-0.5, 0.5):                                   # props behind
        top = sp(u, 0.85)
        foot = f.p(u * 1.05, 0.75, -0.03)
        beam(foot, top, 0.07, 'timber_dark')
        beam(f.p(u, -0.12, 0.06), f.p(u, 0.72, 0.06), 0.05, 'timber_dark')
    beam(sp(-0.5, 0.45, 0.06), f.p(0.5, 0.7, 0.2), 0.04, 'timber_dark')


def shed(x, y, yaw):
    """The bagging shed: a lean-to on four posts with plates, braces and a striped canvas roof."""
    f = Frame(x, y, yaw)
    hu, hv = 0.55, 0.36
    zf, zb = 1.55, 1.2
    for su in (-1, 1):
        for sv, z in ((-1, zf), (1, zb)):
            beam(f.p(su * hu, sv * hv, -0.04), f.p(su * hu, sv * hv, z), 0.09, 'timber')
        beam(f.p(su * hu, -hv, zf - 0.03), f.p(su * hu, hv, zb - 0.03), 0.07, 'timber_dark')   # rafters
        beam(f.p(su * hu, -hv, zf - 0.35), f.p(su * hu, -hv + 0.25, zf - 0.03), 0.04, 'timber_dark')
        beam(f.p(su * hu, -hv + 0.02, 0.35), f.p(su * hu, hv - 0.02, 0.35), 0.05, 'timber_dark')
    for sv, z in ((-1, zf), (1, zb)):
        plank(*f.p(0, sv * hv, z - 0.04), 2 * hu + 0.2, 0.08, 0.08, yaw=yaw, dark=True)
    beam(f.p(-hu, hv, zb - 0.35), f.p(-hu + 0.3, hv, zb - 0.04), 0.04, 'timber_dark')
    slope = math.atan2(zf - zb, 2 * hv)
    for k in range(6):
        u = -hu - 0.08 + (k + 0.5) * (2 * hu + 0.16) / 6
        o = C.box(f.p(u, 0.0, (zf + zb) / 2 + 0.02), ((2 * hu + 0.16) / 6 + 0.005, 2 * hv + 0.3, 0.025), 'canvas', G,
                  rot=(-slope, 0, yaw))
        paint(o, lambda a, b, kk=k: (0.93, 0.89, 0.79) if kk % 2 else (0.6, 0.3, 0.15))
    o = C.box(f.p(0, -hv - 0.15, zf - 0.12), (2 * hu + 0.16, 0.02, 0.2), 'canvas', G, rot=(0, 0, yaw))
    paint(o, lambda a, b: (0.9, 0.84, 0.72))
    # sacks stacked under it, a low bench
    plank(*f.p(0.05, 0.12, 0.2), 0.95, 0.4, 0.04, yaw=yaw)
    for su in (-0.4, 0.45):
        plank(*f.p(su, 0.12, 0.09), 0.05, 0.36, 0.18, yaw=yaw, dark=True)
    for k, (u, v, z) in enumerate(((-0.25, 0.12, 0.33), (0.18, 0.1, 0.33), (-0.03, 0.12, 0.5))):
        sack(*f.p(u, v)[:2], yaw + 1.57 + 0.2 * k, 200 + k, z=z - 0.08)


def sack(x, y, yaw, seed, lean=0.0, z=0.0):
    o = C.sphere((x, y, z + 0.08), 0.2, 'sack', G, segs=10, rings=6, scale=(1.0, 0.7, 0.62), rot=(lean, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.03, 5.0, seed)
    if z <= 0.0:
        C.cut_below(o, z=-0.07)
    c = rr.choice(BURLAP)
    paint(o, lambda a, b, s=seed, c=c: mix(c, scale(c, 0.85), 0.5 + 0.5 * n2(a, b, 5, s)))
    t = C.cyl((x + 0.17 * math.cos(yaw), y + 0.17 * math.sin(yaw), z + 0.12), 0.035, 0.08, 'sack', G, verts=6,
              rot=(0, math.pi / 2, yaw))
    shade(t, scale(c, 0.75))


def crate(x, y, yaw, s=0.38):
    f = Frame(x, y, yaw)
    plank(x, y, s / 2 - 0.02, s, s, s, yaw=yaw)
    for u in (-s / 2 + 0.03, s / 2 - 0.03):
        plank(*f.p(u, 0.0, s / 2 - 0.02), 0.05, s + 0.02, s + 0.01, yaw=yaw, dark=True)
    plank(*f.p(0.0, 0.0, s - 0.015), s - 0.1, s - 0.12, 0.012, yaw=yaw, dark=True)


def pail(x, y, seed):
    o = C.cyl((x, y, 0.12), 0.12, 0.26, 'timber_dark', G, verts=12, r_top=0.145)
    wood(o, dark=True)
    for z, r in ((0.05, 0.128), (0.21, 0.143)):
        metal(C.cyl((x, y, z), r, 0.025, 'sand_metal', G, verts=12))
    o = C.sphere((x, y, 0.22), 0.13, 'sand_pale', G, segs=8, rings=5, scale=(1, 1, 0.5))
    bake_scale()
    C.lumpy(o, 0.02, 8, seed)
    shade(o, CREAM)
    beam((x - 0.14, y, 0.25), (x, y + 0.02, 0.36), 0.012, 'sand_metal')
    beam((x, y + 0.02, 0.36), (x + 0.14, y, 0.25), 0.012, 'sand_metal')


def barrel(x, y):
    o = C.cyl((x, y, 0.27), 0.2, 0.54, 'timber', G, verts=12)
    wood(o)
    for z in (0.08, 0.27, 0.46):
        metal(C.cyl((x, y, z), 0.207, 0.035, 'sand_metal', G, verts=12))
    for k in range(3):
        plank(x - 0.12 + k * 0.12, y, 0.55, 0.11, 0.36, 0.025, yaw=0.3, dark=k == 1)


def coil(x, y, seed):
    for k, z in enumerate((0.03, 0.08, 0.125)):
        o = C.torus((x + 0.012 * k, y - 0.01 * k, z), 0.14 - 0.012 * k, 0.03, 'rope', G, maj=14, mn=5)
        shade(o, ROPE if k % 2 else scale(ROPE, 0.88))


def boardwalk(x0, y0, x1, y1):
    """Boards laid across the sand from the yard to the screen, on two runners."""
    L = math.hypot(x1 - x0, y1 - y0)
    yaw = math.atan2(y1 - y0, x1 - x0)
    f = Frame(x0, y0, yaw)
    for v in (-0.17, 0.17):
        plank(*f.p(L / 2, v, 0.015), L, 0.06, 0.03, yaw=yaw, dark=True)
    n = int(L / 0.15)
    for k in range(n + 1):
        if rr.random() < 0.1:
            continue
        plank(*f.p(0.05 + k * (L - 0.1) / n + 0.015 * rr.uniform(-1, 1), 0.01 * rr.uniform(-1, 1), 0.04),
              0.12, 0.46, 0.025, yaw=yaw + rr.uniform(-0.06, 0.06), dark=rr.random() < 0.2)


def shovel(x, y, yaw, z0=0.1):
    """A shovel stuck in the sand, its handle leaning back."""
    c, s = math.cos(yaw), math.sin(yaw)
    metal(C.box((x, y, z0), (0.2, 0.03, 0.26), 'sand_metal', G, rot=(0.25, 0, yaw)))
    top = (x - 0.34 * s, y + 0.34 * c, z0 + 0.88)
    beam((x - 0.02 * s, y + 0.02 * c, z0 + 0.08), top, 0.035, 'timber')
    plank(top[0], top[1], top[2], 0.16, 0.035, 0.035, yaw=yaw, dark=True)


def hand_sieve(x, y, z, tilt, yaw):
    o = C.cyl((x, y, z), 0.21, 0.07, 'timber', G, verts=14, rot=(tilt, 0, yaw), caps=False)
    wood(o)
    metal(C.cyl((x, y, z - 0.01), 0.2, 0.008, 'sand_metal', G, verts=14, rot=(tilt, 0, yaw)))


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
    metal(C.cyl(f.p(0.42, 0.0, 0.14), 0.145, 0.035, 'sand_metal', G, verts=12, rot=(math.pi / 2, 0, yaw)))
    o = C.sphere(f.p(0.01, 0.0, 0.34), 0.22, 'sand_pale', G, segs=10, rings=6, scale=(1.2, 0.9, 0.45))
    bake_scale()
    C.lumpy(o, 0.03, 6.0, 81)
    C.cut_below(o, z=0.0)
    paint(o, lambda a, b: mix(WHITE, CREAM, 0.3 + 0.4 * n2(a, b, 6, 2)))


def lantern(px, py, ax, ay, h=1.9):
    """A lantern on a timber post: a braced arm toward (ax, ay), the lamp hanging under it."""
    beam((px, py, -0.04), (px, py, h), 0.13, 'timber_dark')
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lx, ly = px + ax * 0.42, py + ay * 0.42
    C.box((lx, ly, h - 0.3), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    C.box((lx, ly, h - 0.14), (0.26, 0.26, 0.05), 'brass', G, rot=(0, 0, yaw))
    metal(C.box((lx, ly, h - 0.45), (0.22, 0.22, 0.04), 'sand_metal', G, rot=(0, 0, yaw)))
    for k, (dx, dy) in enumerate(((0.12, 0.05), (-0.1, 0.1), (0.02, -0.13))):
        lump(px + dx, py + dy, 0.07, 95 + k, SAND)
    return lx, ly, h - 0.3


# ---------------------------------------------------------------- the skirt

def seg_dist(x, y, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - ax - t * dx, y - ay - t * dy)


def skirt(cone_at):
    """A ragged, low skirt of pale sand over the site: thickest under the works, its noisy edge thinning to the beach
    colour and sinking into the ground; the yard stays bare. Darker sand along the drag trail and the trodden path."""
    def mask(x, y):
        m = 3.7 - math.hypot(x, y * 1.06) + 0.38 * n2(x, y, 0.85, 7) + 0.13 * n2(x, y, 2.6, 9)
        return min(m, 4.3 - math.hypot(x, y))

    g = 0.26
    n = int(4.5 / g) + 1
    idx, verts, cols, faces = {}, [], [], []
    M = {}

    def m_at(i, j):
        if (i, j) not in M:
            M[(i, j)] = mask(i * g, j * g)
        return M[(i, j)]

    def vid(i, j):
        if (i, j) not in idx:
            x, y = i * g, j * g
            m = m_at(i, j)
            jx, jy = 0.06 * n2(x, y, 2.3, 11), 0.06 * n2(x, y, 2.3, 13)
            px, py = inside(x + jx, y + jy, 4.42)
            if m > 0:
                # under the lantern pools (a glow plane 0.03 above the ground): stay below it everywhere
                z = 0.006 + 0.014 * C.smoothstep(0.0, 0.5, m) + 0.004 * n2(px, py, 6.0, 3)
                t = C.smoothstep(0.0, 0.45, m)
                c = mix(GROUND, PALE, t * (0.75 + 0.25 * n2(px, py, 1.3, 21)))
                c = mix(c, (0.85, 0.62, 0.38), 0.45 * C.smoothstep(0.15, 0.45, n2(px, py, 2.1, 23)))   # warm patches
                tr = 1 - C.smoothstep(0.15, 0.42, seg_dist(px, py, BUCKET[0], BUCKET[1], TAIL[0], TAIL[1]))
                walk = 1 - C.smoothstep(0.2, 0.45, seg_dist(px, py, 0.0, -1.5, -0.4, 0.2))
                c = mix(c, TRAIL, 0.75 * tr + 0.35 * walk)
                cd = math.hypot(px - cone_at[0], py - cone_at[1])
                c = mix(c, mix(SAND, TRAIL, 0.4), 0.7 * (1 - C.smoothstep(1.2, 1.9, cd)))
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
    return colmesh('skirt', verts, faces, 'sand_pale', cols)


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('sand_pale', 'plaster', CREAM)
    api.tint('sand_white', 'plaster', WHITE)
    api.tint('sand_metal', 'plaster', METAL[0])
    api.tint('rope', 'plaster', ROPE)
    api.tint('canvas', 'plaster', (0.9, 0.86, 0.76))
    api.tint('belt', 'timber', BELT[0])

    cone_at = CONE_AT
    skirt(cone_at)
    for d in DUNES:
        dune(*d)

    # the conveyor and its moving sand
    claim(*bp((HOPPER[0] + HOPPER[1]) / 2)[:2], 0.45, 'hopper')
    for k, s in enumerate(TRESTLES):
        claim(*bp(s)[:2], 0.32, 'trestle %d' % k)
    claim(cone_at[0], cone_at[1], 0.75, 'cone')
    lumps = conveyor()
    a = bp(LUMP_S0, 0, 0.035)
    b = bp(LUMP_S0 + LUMP_PITCH, 0, 0.035)
    api.mover('belt-load', lumps, 'loop', (round(a[0], 4), round(a[2], 4), round(-a[1], 4)),
              (round(b[0], 4), round(b[2], 4), round(-b[1], 4)), 2.4)
    cone(cone_at[0], cone_at[1], 0.64, 1.3, 17)

    # the scraper: winch, bucket on the sand, slack haul rope, tail rope to the block post, the trail
    hx, hy = BUCKET[0] - WINCH[0], BUCKET[1] - WINCH[1]
    hl = math.hypot(hx, hy)
    hd = (hx / hl, hy / hl)
    wyaw = math.atan2(-hd[0], hd[1])
    claim(WINCH[0], WINCH[1], 0.72, 'winch')
    drum = winch(WINCH[0], WINCH[1], wyaw)
    claim(BUCKET[0], BUCKET[1], 0.42, 'bucket')
    ring, eye = bucket(BUCKET[0], BUCKET[1], wyaw + math.pi)
    rope(sag(drum, ring, 0.75))
    claim(TAIL[0], TAIL[1], 0.14, 'tail post')
    block = block_post(TAIL[0], TAIL[1], hd)
    rope(sag(eye, block, 0.3))
    trail(BUCKET[0] + 0.3 * hd[0], BUCKET[1] + 0.3 * hd[1], TAIL[0] - 0.2 * hd[0], TAIL[1] - 0.2 * hd[1], 120)
    trail_strip(BUCKET[0] + 0.2 * hd[0], BUCKET[1] + 0.2 * hd[1], TAIL[0] - 0.1 * hd[0], TAIL[1] - 0.1 * hd[1])

    # the screen with fine sand in front and stones behind
    sf = Frame(SCREEN[0], SCREEN[1], 0.12)
    claim(*sf.p(0, 0.05)[:2], 0.62, 'screen and its heap')
    screen(sf)
    fx, fy, _ = sf.p(0.05, -0.5)
    spill(fx, fy, 0.42, 131, h=0.55, col=CREAM)
    shovel(fx + 0.22, fy - 0.05, 0.5, z0=0.16)
    hand_sieve(fx - 0.38, fy - 0.08, 0.1, 0.35, -0.4)
    sx, sy, _ = sf.p(-0.05, 0.98)
    claim(sx, sy, 0.26, 'stones')
    for k in range(9):
        a = k * 2.4
        d = 0.06 + 0.035 * k
        lump(sx + d * math.cos(a), sy + d * math.sin(a) * 0.8, 0.06 + 0.02 * (k % 3), 140 + k,
             mix((0.3, 0.28, 0.26), (0.62, 0.52, 0.4), (k % 4) / 3), z=-0.02 + 0.03 * (k < 3))

    # the bagging shed and its sacks
    claim(SHED[0], SHED[1], 0.62, 'shed')
    shed(SHED[0], SHED[1], 0.35)
    for k, (x, y, yaw, lean) in enumerate(((2.02, 1.55, 0.4, 0.0), (2.3, 1.15, 2.2, 0.35))):
        claim(x, y, 0.22, 'sack %d' % k)
        sack(x, y, yaw, 210 + k, lean=lean)
    hand_sieve(1.98, 1.25, 0.2, 1.1, 0.9)

    # props around the works
    claim(0.9, -0.75, 0.5, 'barrow')
    barrow(0.9, -0.75, 0.9)
    claim(1.75, -0.6, 0.24, 'cone spill')
    spill(1.75, -0.6, 0.26, 151, h=0.5, col=WHITE)
    claim(3.6, -0.95, 0.16, 'cone shovel')
    shovel(3.6, -0.95, 2.3, z0=0.12)
    claim(-1.3, -0.95, 0.15, 'pail a')
    pail(-1.3, -0.95, 161)
    claim(0.38, 0.55, 0.15, 'pail b')
    pail(0.38, 0.55, 162)
    claim(-3.45, 0.42, 0.28, 'crate a')
    crate(-3.45, 0.42, 0.35)
    claim(-3.3, 1.05, 0.24, 'crate b')
    crate(-3.3, 1.05, -0.25, s=0.32)
    claim(-3.55, -0.32, 0.22, 'barrel')
    barrel(-3.55, -0.32)
    claim(-1.75, -1.2, 0.17, 'coil a')
    coil(-1.75, -1.2, 171)
    claim(-2.85, 0.75, 0.17, 'coil b')
    coil(-2.85, 0.75, 172)
    boardwalk(0.05, -1.42, -0.22, -0.62)
    claim(-0.55, 1.85, 0.2, 'hopper spill')
    spill(-0.55, 1.85, 0.22, 181, h=0.45)
    shovel(-2.0, -1.28, -0.4, z0=0.1)

    # small drifts in the lee of things, ripples on the open sand
    for k, (x, y, L, h) in enumerate(((-3.45, 0.42, 0.7, 0.1), (-3.55, -0.32, 0.6, 0.09), (2.75, 2.05, 0.8, 0.1),
                                       (-0.55, 0.35, 0.6, 0.08), (-1.72, 1.73, 0.5, 0.08))):
        drift(x + 0.3 * WU[0], y + 0.3 * WU[1], L, h, 190 + k)
    flat_ripples(0.55, 0.05, 0.6, 3)
    flat_ripples(-0.75, -1.1, 0.6, 5, n=2)
    flat_ripples(-0.2, 3.55, 0.6, 9, n=2)
    flat_ripples(2.05, -1.25, 0.6, 13, n=2)

    # lanterns on posts at both ends of the works
    for k, (px, py, ax, ay) in enumerate(((-3.45, -0.95, 1.0, 0.0), (0.45, -1.3, -0.8, 0.6))):
        claim(px, py, 0.12, 'lantern %d' % k)
        lx, ly, lz = lantern(px, py, ax, ay)
        api.glow('lantern', round(lx, 3), round(lz, 3), round(-ly, 3))

    api.crates(-2.76, 2.03)
