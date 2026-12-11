"""Mỏ đồng (`copper`): a dark rock bluff across the back of the site, banded with diagonal veins of verdigris green.
Two drifts are driven into it, each behind a timber portal set: the shallow one at ground level on the left, with a
rail track running out of it to an ore tub; the deep one on the right, higher up, reached by a plank ramp on trestles
along the face to a landing with a hand windlass. A lantern hangs on a chain inside each mouth. Green ore heaps
stand behind each yard; a ragged skirt of dark rubble and ore spill ties the works into the land.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: rock (bluff, skirt, ore, metal), timber (timber, sacks, rope), brass and glow:lantern in the static
node; each lamp mover brass + glow:lantern: 8 draw calls.
"""
import math
import random

from mathutils import Vector, noise

G = 'copper'
R_SAFE = 4.32                   # props stay inside this radius
R_MESH = 4.38                   # sheet and skirt vertices are pulled back inside this radius

# the bluff
X_END = 3.95                    # the bluff runs out to the ground at |x| = X_END
LEAN = 0.16                     # the face leans back this much per unit of height
DZ = 0.14                       # row spacing of the lower face (mouth edges sit on these rows)
KF_FIX = 16                     # rows 0..16 are fixed heights 0..2.24 where the face is tall enough
KF = 20                         # face rows 0..KF, crown rows after them
KC = 12

# the drifts: centre x, floor row, top row; opening half width HALF_W, recess depth DEPTH
HALF_W = 0.6
DEPTH = 1.05
MOUTHS = dict(shallow=dict(cx=-1.75, k0=0, k1=9, period=3.1),     # floor z 0, top z 1.26
              deep=dict(cx=1.75, k0=5, k1=14, period=3.7))         # floor z 0.70, top z 1.96
for _m in MOUTHS.values():
    _m['base'] = _m['k0'] * DZ
    _m['top'] = _m['k1'] * DZ

LAND_Z = MOUTHS['deep']['base']             # deck top of the landing in front of the deep drift
LAND = (1.02, 2.48, -0.16)                  # landing x0, x1, front y (its back runs into the rock)
RAMP_X0, RAMP_X1, RAMP_Y = -0.5, 1.06, 0.03  # ramp foot x, top x, centre line y
RAMP_W = 0.66

YARD_FRONT = -1.25              # props stay behind this line (the yards start at y -1.35)

WOOD = [(1.0, 0.93, 0.84), (0.93, 0.85, 0.75), (0.86, 0.77, 0.67), (1.0, 0.89, 0.74), (0.8, 0.72, 0.63)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
ROCK = (0.13, 0.135, 0.155)
ROCK_DARK = (0.075, 0.078, 0.09)
ROCK_LIGHT = (0.27, 0.27, 0.29)
HOLE = (0.012, 0.013, 0.016)
VERD = (0.1, 0.45, 0.3)
VERD_LIGHT = (0.2, 0.68, 0.48)
VERD_DARK = (0.04, 0.2, 0.14)
GROUND = (0.2, 0.18, 0.16)      # the land around the site, where the skirt thins out
METAL = [(0.2, 0.2, 0.22), (0.26, 0.24, 0.23), (0.17, 0.17, 0.18)]
BURLAP = [(0.8, 0.66, 0.46), (0.72, 0.58, 0.4), (0.85, 0.72, 0.52)]
ROPE = (0.62, 0.5, 0.33)

rr = random.Random(2917)
OCC = []


def claim(x, y, r, what):
    """A footprint on the ground: inside the safe radius, behind the yards, clear of every earlier footprint."""
    if math.hypot(x, y) + r > R_SAFE:
        raise RuntimeError('copper: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    if y - r < YARD_FRONT:
        raise RuntimeError('copper: %s at (%.2f, %.2f) r %.2f reaches into the yards' % (what, x, y, r))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('copper: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
    OCC.append((x, y, r, what))


def n2(x, y, s, seed):
    return noise.noise(Vector((x * s, y * s, seed * 1.37)))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def scale(c, k):
    return tuple(min(1.0, v * k) for v in c)


def sstep(a, b, x):
    return C.smoothstep(a, b, x)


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
    """A mesh with one colour per vertex; faces are wound so their normal points out of the solid."""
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


# ---------------------------------------------------------------- the bluff

def foot_y(x):
    """Where the face meets the ground: a shallow bowl around the works."""
    return 0.42 + 0.06 * x * x + 0.05 * n2(x, 0.0, 1.3, 3)


def back_y(x):
    return min(4.12, math.sqrt(max(0.0, R_MESH ** 2 - x * x)) - 0.04) + 0.12 * n2(x, 4.0, 1.1, 8)


def crown_top(x):
    """The highest point of each column: an uneven top, highest left of centre, falling to the ends."""
    h = 3.36 + 0.3 * n2(x, 1.0, 1.3, 5) + 0.12 * math.sin(2.9 * x + 0.6) - 0.03 * x
    h = min(h, 3.6)
    h *= 1.0 + 0.3 * n2(x, 2.0, 2.2, 6) * sstep(2.0, 3.3, abs(x))         # knolls on the falling shoulders
    return h * (1.0 - sstep(1.9, X_END, abs(x))) ** 0.75


def mouth_dist(x, z):
    """Distance from (x, z) on the face to the nearest drift opening (0 inside)."""
    best = 9.0
    for m in MOUTHS.values():
        dx = max(abs(x - m['cx']) - HALF_W, 0.0)
        dz = max(m['base'] - z, z - m['top'], 0.0)
        best = min(best, math.hypot(dx, dz))
    return best


def mouth_of(x, k):
    for name, m in MOUTHS.items():
        if abs(x - m['cx']) <= HALF_W + 1e-6 and m['k0'] <= k <= m['k1']:
            return name
    return None


def mouth_front(m):
    """The y of the face plane at a drift opening (the lumps die out around the openings)."""
    return foot_y(m['cx']) + LEAN * m['base']


def face_z(k, zf):
    scaled = zf * k / KF
    if zf <= 2.3:
        return scaled
    fixed = k * DZ if k <= KF_FIX else KF_FIX * DZ + (zf - KF_FIX * DZ) * (k - KF_FIX) / (KF - KF_FIX)
    a = sstep(2.3, 2.6, zf)
    return scaled + (fixed - scaled) * a


def vein(x, y, z, near):
    """0..1: how much verdigris green at a point of the rock. Diagonal bands, thicker around the openings."""
    s = x * 0.8 + z * 0.75 + y * 0.2 + 0.15 * noise.noise(Vector((x * 0.5, y * 0.5, z * 0.5 + 4.0)))
    b = abs(math.sin(s * math.pi / 1.4))
    halo = math.exp(-(near / 0.6) ** 2)
    thr = 0.92 - 0.26 * halo
    g = sstep(thr, thr + 0.03, b)
    g *= 0.7 + 0.3 * sstep(-0.3, 0.1, noise.noise(Vector((x * 1.9, y * 1.9, z * 1.9 + 7.0))))     # broken bands
    stain = halo * sstep(0.1, 0.4, noise.noise(Vector((x * 2.6, y * 2.6, z * 2.6 + 11.0))))
    return max(g, 0.7 * stain)


def rock_colour(x, y, z, near, top):
    v = 0.5 + 0.5 * noise.noise(Vector((x * 1.6, y * 1.6, z * 1.6 + 2.0)))
    c = mix(ROCK_DARK, ROCK, 0.35 + 0.65 * v)
    c = mix(c, ROCK_LIGHT, 0.45 * top * (0.5 + 0.5 * noise.noise(Vector((x * 3.1, y * 3.1, 3.3)))))
    c = mix(c, ROCK_DARK, 0.5 * (1.0 - sstep(0.0, 0.5, z)))                   # grime at the foot
    g = vein(x, y, z, near)
    if g > 0:
        green = mix(VERD_DARK, VERD_LIGHT, 0.5 + 0.5 * noise.noise(Vector((x * 3.0, y * 3.0, z * 3.0 + 1.0))))
        c = mix(c, green, g)
    return scale(c, 0.25 + 0.75 * sstep(0.0, 0.35, near))                    # the rim of an opening goes dark


def bluff_columns():
    n = 67
    xs = [-X_END + 2 * X_END * i / (n - 1) for i in range(n)]
    for m in MOUTHS.values():                   # put a column on each edge of each opening
        for e in (m['cx'] - HALF_W, m['cx'] + HALF_W):
            j = min(range(n), key=lambda i: abs(xs[i] - e))
            xs[j] = e
    return xs


def bluff():
    xs = bluff_columns()
    R = KF + 1 + KC
    verts, cols, faces = [], [], []
    for i, x in enumerate(xs):
        ztop = crown_top(x)
        zf = 0.83 * ztop
        fy = foot_y(x)
        yb = back_y(x)
        y_ft = None
        for k in range(KF + 1):
            z = face_z(k, zf)
            m = mouth_of(x, k)
            near = mouth_dist(x, z)
            w = sstep(0.12, 0.7, near)
            lump = (0.28 * noise.noise(Vector((x * 0.55, z * 0.55, 1.0))) + 0.12 * noise.noise(Vector((x * 1.7, z * 1.7, 2.0)))
                    + 0.05 * noise.noise(Vector((x * 4.1, z * 4.1, 3.0)))
                    + 0.05 * math.sin(z * 6.5 + 1.5 * noise.noise(Vector((x * 0.4, 0.0, 5.0))))) * sstep(-0.1, 0.4, z)
            flare = 0.2 * (1.0 - sstep(0.0, 0.55, z))
            y = fy + LEAN * max(z, 0.0) + (lump - flare) * w + 0.002 * k
            zz = z if k else -0.05
            if m:
                mm = MOUTHS[m]
                y = mouth_front(mm) + DEPTH + 0.0013 * k
                c = HOLE
            else:
                c = rock_colour(x, y, zz, near, 0.0)
            px, py = pull_in(x, y)
            verts.append((px, py, zz))
            cols.append(c)
            y_ft = y
        for j in range(1, KC + 1):
            t = (j / KC) ** 1.3
            y = y_ft + (yb - y_ft) * t
            z = (zf + (ztop - zf) * sstep(0.0, 0.3, t)) * (1.0 - sstep(0.32, 1.0, t)) ** 0.9
            bump = math.sin(math.pi * t) ** 0.7 * sstep(0.0, 0.6, ztop)
            z += (0.34 * n2(x, y, 1.1, 21) + 0.12 * n2(x, y, 2.8, 23)) * bump
            z = -0.05 if j == KC else min(max(z, -0.02), 3.78)
            px, py = pull_in(x, y)
            verts.append((px, py, z))
            cols.append(rock_colour(px, py, z, 9.0, sstep(0.5, 2.5, z)))
    for i in range(len(xs) - 1):
        for k in range(R - 1):
            a, b = i * R + k, (i + 1) * R + k
            faces.append((a, b, b + 1, a + 1))
    return colmesh('bluff', verts, faces, 'cu_rock', cols)


def mouth_floor(m):
    """The floor of a drift: a dark strip at its floor height from the face into the recess."""
    y0 = mouth_front(m) - (0.12 if m['base'] == 0 else 0.02)
    y1 = mouth_front(m) + DEPTH + 0.02
    x0, x1 = m['cx'] - HALF_W - 0.14, m['cx'] + HALF_W + 0.14
    verts, cols, faces = [], [], []
    for j in range(4):
        y = y0 + (y1 - y0) * j / 3
        for i, x in enumerate((x0, m['cx'], x1)):
            verts.append((x, y, m['base'] + 0.014))
            cols.append(mix((0.06, 0.06, 0.07), HOLE, j / 2.0))
    for j in range(3):
        for i in range(2):
            a = j * 3 + i
            faces.append((a, a + 1, a + 4, a + 3))
    return colmesh('drift floor', verts, faces, 'cu_rock', cols)


# ---------------------------------------------------------------- the drift portals

def depth_dark(y0):
    """A paint for timber that sits inside a recess: darker the deeper it is."""
    base = rr.choice(DARK)
    return lambda x, y, b=base, y0=y0: scale(b, 1.0 - 0.85 * sstep(y0, y0 + 0.8, y))


def portal(m):
    cx, z0, z1 = m['cx'], m['base'], m['top']
    yf = mouth_front(m)
    py = yf - 0.1
    for s in (-1, 1):                                       # posts, battered a little inward
        beam((cx + s * (HALF_W + 0.07), py, z0 - 0.04), (cx + s * (HALF_W + 0.03), py, z1 + 0.12), 0.22)
        beam((cx + s * (HALF_W - 0.02), py + 0.02, z1 - 0.32), (cx + s * (HALF_W - 0.34), py + 0.02, z1 + 0.02),
             0.1, 'timber_dark')                            # knee braces
    plank(cx, py - 0.02, z1 + 0.22, 2 * HALF_W + 0.62, 0.28, 0.24, yaw=0.015 * (1 if cx > 0 else -1))
    for k, dz in enumerate((0.41, 0.54)):                   # a headboard of lagging on the cap, against the face
        z = z1 + dz
        plank(cx + rr.uniform(-0.04, 0.04), min(py - 0.02, yf + LEAN * (z - z0) - 0.06), z, 2 * HALF_W + 0.3 - 0.14 * k,
              0.1, 0.13, dark=k == 1)
    # an inner set half way in, painted darker: it shows the drift goes on into the rock
    yi = yf + 0.5
    for s in (-1, 1):
        o = C.box((cx + s * (HALF_W - 0.1), yi, (z0 + z1) / 2), (0.14, 0.14, z1 - z0), 'timber_dark', G)
        paint(o, depth_dark(yf))
    o = C.box((cx, yi, z1 - 0.06), (2 * HALF_W, 0.14, 0.14), 'timber_dark', G)
    paint(o, depth_dark(yf))
    return yf


def hanging_lamp(api, name, m, yf):
    """A lantern on a chain from a hook under the cap, just inside the mouth: the mover `lamp-<name>`."""
    cx, z1 = m['cx'], m['top']
    hy = yf + 0.14
    hook_z = z1 + 0.06
    lamp_z = z1 - 0.46
    parts = [beam((cx, hy, lamp_z + 0.14), (cx, hy, hook_z), 0.03, 'brass'),
             C.box((cx, hy, lamp_z + 0.15), (0.2, 0.2, 0.05), 'brass', G),
             C.box((cx, hy, lamp_z), (0.16, 0.16, 0.24), 'lamp', G),
             C.box((cx, hy, lamp_z - 0.135), (0.18, 0.18, 0.03), 'brass', G)]
    api.mover('lamp-' + name, parts, 'sway', (cx - 0.25, hook_z, -hy), (cx + 0.25, hook_z, -hy), m['period'], angle=0.22)
    api.glow('lantern', cx, round(lamp_z, 3), round(-hy, 3), when='trip:' + name)


def wall_lamp(api, x, y, z, side, when):
    """A small lamp on an iron bracket against a drift wall (static, mostly dark housing)."""
    metal(C.box((x - side * 0.06, y, z + 0.05), (0.12, 0.03, 0.03), 'iron', G))
    C.box((x, y, z - 0.03), (0.08, 0.08, 0.11), 'lamp', G)
    metal(C.box((x, y, z + 0.04), (0.11, 0.11, 0.025), 'iron', G))
    api.glow('lantern', round(x, 3), round(z - 0.03, 3), round(-y, 3), when=when)


# ---------------------------------------------------------------- rails, tub, ramp, landing, windlass

def rails(m, yf):
    cx = m['cx']
    y_in, y_out = yf + 0.85, -0.98
    for s in (-0.2, 0.2):
        o = C.box((cx + s, (y_in + y_out) / 2, 0.075), (0.04, y_in - y_out, 0.045), 'iron', G)
        paint(o, lambda x, y, yf=yf: scale((0.24, 0.22, 0.21), 1.0 - 0.85 * sstep(yf, yf + 0.7, y)))
    n = 8
    for k in range(n):
        y = y_out + 0.1 + k * (y_in - y_out - 0.2) / (n - 1)
        o = C.box((cx + rr.uniform(-0.02, 0.02), y, 0.03), (0.66, 0.11, 0.05), 'timber_dark', G,
                  rot=(0, 0, rr.uniform(-0.07, 0.07)))
        paint(o, depth_dark(yf) if y > yf - 0.1 else (lambda x, y, c=rr.choice(DARK): c))


def tub(x, y, yaw):
    """An ore tub on the rails: plank body, iron bands and corners, four wheels, heaped green ore."""
    c, s = math.cos(yaw), math.sin(yaw)

    def p(u, v, z):
        return (x + u * c - v * s, y + u * s + v * c, z)
    plank(*p(0, 0, 0.38), 0.56, 0.74, 0.34, yaw=yaw)
    for v in (-0.26, 0.0, 0.26):
        metal(C.box(p(0, v, 0.4), (0.6, 0.045, 0.3), 'iron', G, rot=(0, 0, yaw)))
    for u in (-0.29, 0.29):
        metal(C.box(p(u, 0, 0.55), (0.03, 0.78, 0.04), 'iron', G, rot=(0, 0, yaw)))
    for u in (-0.2, 0.2):
        for v in (-0.22, 0.22):
            metal(C.cyl(p(u * 1.12, v, 0.15), 0.1, 0.05, 'iron', G, verts=10, rot=(0, math.pi / 2, yaw)))
    o = C.sphere(p(0, 0, 0.54), 0.3, 'copper_ore', G, segs=9, rings=5, scale=(0.95, 1.25, 0.45), rot=(0, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.06, 5.0, 41)
    paint(o, lambda a, b: mix(VERD_DARK, VERD_LIGHT, 0.45 + 0.5 * n2(a, b, 5, 3)))


def ramp():
    """A plank ramp along the face from the ground up to the landing, on stringers, trestles and a hand rail."""
    x0, x1, yc = RAMP_X0, RAMP_X1, RAMP_Y
    L = x1 - x0
    pitch = math.atan2(LAND_Z, L)

    def zt(x):
        return LAND_Z * (x - x0) / L
    for v in (-RAMP_W / 2 + 0.05, RAMP_W / 2 - 0.05):        # stringers
        beam((x0 - 0.05, yc + v, -0.03), (x1 + 0.04, yc + v, zt(x1) - 0.07), 0.08, 'timber_dark', d=0.12)
    n = 13
    for k in range(n):                                      # planks across, with gaps
        x = x0 + 0.08 + k * (L - 0.14) / (n - 1)
        plank(x + rr.uniform(-0.01, 0.01), yc + rr.uniform(-0.02, 0.02), zt(x) + 0.01, 0.11, RAMP_W + rr.uniform(-0.03, 0.04),
              0.03, yaw=rr.uniform(-0.04, 0.04), pitch=-pitch, dark=rr.random() < 0.2)
        if k % 2 == 1:                                      # cleats
            plank(x + 0.03, yc, zt(x) + 0.04, 0.035, RAMP_W - 0.16, 0.03, pitch=-pitch, dark=True)
    for xt in (0.12, 0.62):                                 # trestles: splayed legs, a cap, a brace
        z = zt(xt) - 0.06
        for v in (-1, 1):
            beam((xt, yc + v * (RAMP_W / 2 + 0.06), -0.03), (xt, yc + v * (RAMP_W / 2 - 0.06), z), 0.07)
        plank(xt, yc, z, 0.09, RAMP_W + 0.12, 0.08, dark=True)
        beam((xt, yc - RAMP_W / 2, 0.04), (xt, yc + RAMP_W / 2 - 0.04, z - 0.04), 0.045, 'timber_dark')
    yr = yc - RAMP_W / 2 - 0.02                             # hand rail on the open side
    for xp in (x0 + 0.35, 0.62, x1 - 0.04):
        beam((xp, yr, zt(xp) - 0.02), (xp, yr, zt(xp) + 0.62), 0.05)
    beam((x0 + 0.35, yr, zt(x0 + 0.35) + 0.6), (x1 - 0.04, yr, zt(x1 - 0.04) + 0.6), 0.04, 'timber_dark')


def landing():
    x0, x1, yfr = LAND
    yb = 0.66
    for xp in (x0 + 0.06, (x0 + x1) / 2, x1 - 0.06):          # posts at the front, joists back into the rock
        beam((xp, yfr + 0.05, -0.04), (xp, yfr + 0.05, LAND_Z - 0.05), 0.11)
        beam((xp, yfr + 0.02, LAND_Z - 0.09), (xp, yb, LAND_Z - 0.09), 0.08, 'timber_dark', d=0.09)
    beam((x0, yfr + 0.05, LAND_Z - 0.09), (x1, yfr + 0.05, LAND_Z - 0.09), 0.09, 'timber_dark')
    for xa, xb in ((x0 + 0.06, (x0 + x1) / 2), ((x0 + x1) / 2, x1 - 0.06)):   # cross braces under the front
        beam((xa, yfr + 0.03, 0.05), (xb, yfr + 0.03, LAND_Z - 0.14), 0.045, 'timber_dark')
    n = 12
    for k in range(n):
        x = x0 + 0.06 + k * (x1 - x0 - 0.12) / (n - 1)
        plank(x, (yfr + yb) / 2 + rr.uniform(-0.02, 0.02), LAND_Z - 0.02, 0.115, yb - yfr + rr.uniform(-0.04, 0.03), 0.035,
              yaw=rr.uniform(-0.03, 0.03), dark=rr.random() < 0.2)
    for xp in (1.85, x1 - 0.06):                            # rail on the front right, beside the drift
        beam((xp, yfr + 0.03, LAND_Z), (xp, yfr + 0.03, LAND_Z + 0.6), 0.05)
    beam((1.85, yfr + 0.03, LAND_Z + 0.58), (x1 - 0.06, yfr + 0.03, LAND_Z + 0.58), 0.04, 'timber_dark')


def windlass(x, y):
    """A hand windlass on the landing: two A-frames, a timber drum with brass flanges, a crank, rope wound on."""
    z = LAND_Z
    hz = z + 0.42
    for v in (-0.24, 0.24):
        for u in (-0.14, 0.14):
            beam((x + u, y + v, z), (x, y + v, hz + 0.04), 0.05)
        plank(x, y + v, z + 0.02, 0.38, 0.06, 0.04, dark=True)
    o = C.cyl((x, y, hz), 0.08, 0.42, 'timber', G, verts=10, rot=(math.pi / 2, 0, 0))
    wood(o)
    o = C.cyl((x, y, hz), 0.095, 0.28, 'timber', G, verts=10, rot=(math.pi / 2, 0, 0))
    shade(o, ROPE)
    for v in (-0.17, 0.17):
        C.cyl((x, y + v, hz), 0.13, 0.025, 'brass', G, verts=12, rot=(math.pi / 2, 0, 0))
    metal(C.box((x, y - 0.3, hz - 0.08), (0.03, 0.03, 0.2), 'iron', G))
    beam((x, y - 0.3, hz - 0.18), (x, y - 0.4, hz - 0.18), 0.03, 'timber_dark')
    return (x - 0.09, y, hz)


def sled(x, y, yaw):
    """An ore sled: two runners turned up at the front, a plank deck, low side boards, green ore on it."""
    c, s = math.cos(yaw), math.sin(yaw)

    def p(u, v, z=0.0):
        return (x + u * c - v * s, y + u * s + v * c, z)
    for v in (-0.2, 0.2):
        beam(p(-0.42, v, 0.04), p(0.34, v, 0.04), 0.06, 'timber_dark', d=0.07)
        beam(p(0.32, v, 0.04), p(0.47, v, 0.16), 0.06, 'timber_dark')
    for k in range(6):
        u = -0.38 + k * 0.14
        plank(*p(u, 0, 0.1), 0.12, 0.52, 0.03, yaw=yaw + rr.uniform(-0.05, 0.05))
    for v in (-0.25, 0.25):
        plank(*p(-0.03, v, 0.17), 0.82, 0.03, 0.11, yaw=yaw, dark=True)
    beam(p(0.47, -0.2, 0.16), p(0.47, 0.2, 0.16), 0.05, 'timber_dark')
    for k, (u, v, r) in enumerate(((-0.2, 0.05, 0.13), (0.05, -0.08, 0.14), (0.22, 0.08, 0.11), (-0.02, 0.12, 0.1))):
        ground_ore(*p(u, v)[:2], r, 60 + k, z=0.1)
    return p(0.47, 0, 0.16)


def ground_ore(x, y, r, seed, z=-0.02):
    o = chunk(x, y, r, 'copper_ore', seed, z=z)
    paint(o, lambda a, b, s=seed: mix(VERD_DARK, VERD_LIGHT, 0.4 + 0.55 * n2(a, b, 6, s)))
    return o


def talus(x, y, r, seed):
    o = chunk(x, y, r, 'cu_rock', seed, z=-0.04)
    paint(o, lambda a, b, s=seed: mix(ROCK_DARK, ROCK_LIGHT, 0.3 + 0.4 * n2(a, b, 4, s)))
    return o


def boulder(x, y, r, seed):
    """A big lump of the bluff's rock where it falls to the ground at its ends, with a vein across it."""
    o = C.sphere((x, y, r * 0.2), r, 'cu_rock', G, segs=9, rings=6, scale=(1.0, 0.85, 0.75))
    bake_scale()
    C.lumpy(o, 0.2 * r, 1.6 / r, seed)
    C.cut_below(o, z=-r * 0.2 - 0.05)
    paint(o, lambda a, b, s=seed: rock_colour(a, b, 0.6 + 0.3 * n2(a, b, 2, s), 9.0, 0.4))
    return o


def ore_heap(x, y, r, seed, h=0.62):
    o = heap(x, y, r, 'copper_ore', seed, h=h)
    paint(o, lambda a, b, s=seed: mix(mix(VERD_DARK, VERD_LIGHT, 0.45 + 0.5 * n2(a, b, 4.5, s)), ROCK,
                                      0.35 * sstep(0.1, 0.5, n2(a, b, 2.2, s + 5))))
    return o


# ---------------------------------------------------------------- small props

def rope_line(pts, w=0.025):
    for a, b in zip(pts, pts[1:]):
        o = beam(a, b, w, 'timber')
        shade(o, ROPE)


def crate(x, y, yaw, s=0.38):
    c, si = math.cos(yaw), math.sin(yaw)
    plank(x, y, s / 2 - 0.02, s, s, s, yaw=yaw)
    for u in (-s / 2 + 0.03, s / 2 - 0.03):
        plank(x + u * c, y + u * si, s / 2 - 0.02, 0.05, s + 0.02, s + 0.01, yaw=yaw, dark=True)
    plank(x, y, s - 0.015, s - 0.1, s - 0.12, 0.012, yaw=yaw, dark=True)


def sack(x, y, yaw, seed, lean=0.0):
    o = C.sphere((x, y, 0.08), 0.2, 'cu_sack', G, segs=8, rings=6, scale=(1.0, 0.7, 0.6), rot=(lean, 0, yaw))
    bake_scale()
    C.lumpy(o, 0.03, 5.0, seed)
    C.cut_below(o, z=-0.07)
    paint(o, lambda a, b, s=seed: mix(BURLAP[0], BURLAP[1], 0.5 + 0.5 * n2(a, b, 5, s)))
    t = C.cyl((x + 0.17 * math.cos(yaw), y + 0.17 * math.sin(yaw), 0.12), 0.035, 0.08, 'cu_sack', G, verts=6,
              rot=(0, math.pi / 2, yaw))
    shade(t, BURLAP[2])


def bucket(x, y, seed, z=0.0):
    o = C.cyl((x, y, z + 0.12), 0.12, 0.26, 'timber_dark', G, verts=10, r_top=0.145)
    wood(o, dark=True)
    for zz, r in ((0.05, 0.128), (0.21, 0.143)):
        metal(C.cyl((x, y, z + zz), r, 0.025, 'iron', G, verts=10))
    o = C.sphere((x, y, z + 0.22), 0.13, 'copper_ore', G, segs=7, rings=4, scale=(1, 1, 0.5))
    bake_scale()
    C.lumpy(o, 0.025, 8, seed)
    paint(o, lambda a, b: VERD)
    beam((x - 0.14, y, z + 0.25), (x, y + 0.02, z + 0.36), 0.012, 'iron')
    beam((x, y + 0.02, z + 0.36), (x + 0.14, y, z + 0.25), 0.012, 'iron')


def barrel(x, y, seed):
    o = C.cyl((x, y, 0.27), 0.19, 0.54, 'timber', G, verts=10)
    wood(o)
    o = C.cyl((x, y, 0.27), 0.205, 0.3, 'timber', G, verts=10, caps=False)
    wood(o)
    for z in (0.08, 0.46):
        metal(C.cyl((x, y, z), 0.2, 0.035, 'iron', G, verts=10))


def prop_stack(x, y, yaw):
    """Pit props: round timbers stacked on two bearers, ends cut square."""
    c, s = math.cos(yaw), math.sin(yaw)
    for u in (-0.32, 0.32):
        plank(x + u * c, y + u * s, 0.03, 0.08, 0.5, 0.06, yaw=yaw, dark=True)
    for layer, vs in enumerate(((-0.17, -0.055, 0.06, 0.175), (-0.11, 0.005, 0.12), (-0.05, 0.06))):
        for v in vs:
            z = 0.12 + layer * 0.1
            o = C.cyl((x - v * s + rr.uniform(-0.04, 0.04) * c, y + v * c + rr.uniform(-0.04, 0.04) * s, z), 0.055,
                      0.95 + rr.uniform(-0.08, 0.06), 'timber', G, verts=7, rot=(0, math.pi / 2, yaw))
            wood(o)


def plank_stack(x, y, yaw):
    c, s = math.cos(yaw), math.sin(yaw)
    for u in (-0.32, 0.32):
        plank(x + u * c, y + u * s, 0.02, 0.08, 0.42, 0.06, yaw=yaw, dark=True)
    for layer, vs in enumerate(((-0.13, 0.0, 0.13), (-0.07, 0.07))):
        for v in vs:
            plank(x - v * s + rr.uniform(-0.04, 0.04) * c, y + v * c, 0.07 + layer * 0.04, 0.95, 0.12, 0.035,
                  yaw=yaw + rr.uniform(-0.05, 0.05))


def pick(x, y, tx, ty, tz, yaw_head):
    """A pick: handle from the ground at (x, y) leaning to (tx, ty, tz), an iron head across the top."""
    beam((x, y, 0.02), (tx, ty, tz), 0.04)
    metal(C.box((tx, ty, tz + 0.02), (0.5, 0.05, 0.06), 'iron', G, rot=(0, 0.12, yaw_head)))


def shovel(x, y, yaw, base_z=0.0):
    c, s = math.cos(yaw), math.sin(yaw)
    metal(C.box((x, y, base_z + 0.1), (0.2, 0.03, 0.26), 'iron', G, rot=(0.25, 0, yaw)))
    top = (x - 0.34 * s, y + 0.34 * c, base_z + 0.98)
    beam((x - 0.02 * s, y + 0.02 * c, base_z + 0.18), top, 0.035)
    plank(top[0], top[1], top[2], 0.16, 0.035, 0.035, yaw=yaw, dark=True)


def coil(x, y, z=0.0):
    for k, dz in enumerate((0.03, 0.08)):
        o = C.torus((x + 0.01 * k, y, z + dz), 0.13 - 0.01 * k, 0.03, 'cu_sack', G, maj=12, mn=4)
        shade(o, ROPE if k else scale(ROPE, 0.85))


def ladder(x0, y0, x1, y1, z1):
    """A ladder from the ground at (x0, y0) up to (x1, y1, z1): two rails and rungs."""
    d = Vector((x1 - x0, y1 - y0, z1))
    side = Vector((-(y1 - y0), x1 - x0, 0)).normalized()
    for s in (-0.17, 0.17):
        a = Vector((x0, y0, -0.02)) + side * s
        beam(tuple(a), tuple(a + d * 1.06), 0.055)
    for k in range(1, 9):
        t = k / 9.5
        c = Vector((x0, y0, 0)) + d * t
        beam(tuple(c - side * 0.17), tuple(c + side * 0.17), 0.035, 'timber_dark')


def lantern(px, py, ax, ay, h=1.9):
    """A lantern on a timber post: a braced arm toward (ax, ay), the lamp hanging under it."""
    beam((px, py, -0.04), (px, py, h), 0.14, 'timber_dark')
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lx, ly = px + ax * 0.42, py + ay * 0.42
    beam((lx, ly, h - 0.1), (lx, ly, h - 0.16), 0.02, 'iron')
    C.box((lx, ly, h - 0.3), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    metal(C.box((lx, ly, h - 0.155), (0.26, 0.26, 0.05), 'iron', G, rot=(0, 0, yaw)))
    metal(C.box((lx, ly, h - 0.445), (0.22, 0.22, 0.04), 'iron', G, rot=(0, 0, yaw)))
    for k, (dx, dy) in enumerate(((0.12, 0.05), (-0.1, 0.1), (0.02, -0.13))):
        talus(px + dx, py + dy, 0.07, 90 + k)
    return lx, ly, h - 0.3


# ---------------------------------------------------------------- the skirt of rubble

def skirt(rects, green_spots, keep_out):
    """A ragged, low skirt of dark rubble and green ore spill: around the foot of the bluff, over the works in front
    of it and around the heaps, thinning to the colour of the land at its noisy edge, where it sinks into the ground.
    The yards stay bare."""

    def mask(x, y):
        fy = foot_y(x)
        d = max(fy - y, abs(x) - X_END + 0.2, y - back_y(x))
        m = 0.7 - d
        if -2.9 < x < 2.9:                                  # the works in front of the face, a wandering front edge
            m = max(m, 0.15 - 1.5 * max(-0.62 + 0.32 * n2(x, 0.0, 1.1, 31) - y, 0.0))
        for gx, gy, gr in green_spots:
            m = max(m, gr + 0.12 - math.hypot(x - gx, y - gy))
        m += 0.22 * n2(x, y, 1.3, 7) + 0.09 * n2(x, y, 3.9, 9)
        for x0, x1, y0, y1 in rects:
            inside = min(x - x0, x1 - x, y - y0, y1 - y)
            if inside > -0.22:
                m = min(m, -0.04 - inside - 0.22)
        for x0, x1, y0 in keep_out:
            inside = min(x - x0, x1 - x, y - y0)
            if inside > -0.05:
                m = min(m, -0.04 - inside)
        return min(m, 4.25 - math.hypot(x, y))

    def under_bluff(x, y):
        return abs(x) < X_END - 0.5 and foot_y(x) + 0.35 < y < back_y(x) - 0.3

    def greenness(x, y):
        g = 0.0
        for gx, gy, gr in green_spots:
            g = max(g, 1.0 - sstep(gr * 0.6, gr + 0.6, math.hypot(x - gx, y - gy)))
        return g

    g = 0.19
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
            jx, jy = 0.05 * n2(x, y, 2.3, 11), 0.05 * n2(x, y, 2.3, 13)
            px, py = pull_in(x + jx, y + jy, 4.4)
            if m > 0:
                z = 0.012 + 0.035 * sstep(0.0, 0.4, m) + 0.014 * n2(x, y, 6.0, 3)
                t = sstep(0.0, 0.35, m)
                v = 0.5 + 0.5 * n2(x, y, 3.3, 25)
                c = mix(GROUND, mix(ROCK_DARK, ROCK_LIGHT, 0.25 + 0.5 * v), t)
                spill = greenness(x, y) * sstep(-0.25, 0.25, n2(x, y, 2.4, 27))
                c = mix(c, mix(VERD_DARK, VERD, v), 0.85 * spill * t)
            else:
                z, c = -0.03, GROUND
            idx[(i, j)] = len(verts)
            verts.append((px, py, z))
            cols.append(c)
        return idx[(i, j)]
    for i in range(-n, n):
        for j in range(int(-1.45 / g) - 1, n):
            if max(m_at(a, b) for a, b in ((i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1))) <= 0:
                continue
            if all(under_bluff(a * g, b * g) for a, b in ((i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1))):
                continue
            faces.append((vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)))
    return colmesh('skirt', verts, faces, 'cu_rock', cols, smooth=True)


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('cu_rock', 'rock', ROCK)
    api.tint('copper_ore', 'rock', VERD)
    api.tint('cu_sack', 'timber', BURLAP[0])

    half = 2.1 / 2 + 0.9
    rects = [(yd['x'] - half, yd['x'] + half, -yd['z'] - 0.9, -yd['z'] + 0.9) for yd in site['yards'].values()]

    # where the green ore lies: heaps behind each yard, spill by the tub and the sled
    HEAPS = [(-3.2, -0.55, 0.46, 0.66), (3.28, -0.5, 0.44, 0.6), (-2.3, -0.92, 0.24, 0.5), (2.42, -0.92, 0.22, 0.5)]
    green = [(x, y, r) for x, y, r, h in HEAPS] + [(-1.75, -0.4, 0.4), (-0.25, -0.75, 0.3)]

    bluff()
    sh = MOUTHS['shallow']
    skirt(rects, green, [(sh['cx'] - HALF_W - 0.2, sh['cx'] + HALF_W + 0.2, mouth_front(sh) - 0.16)])
    mouth_floor(MOUTHS['shallow'])
    mouth_floor(MOUTHS['deep'])

    for name, m in MOUTHS.items():
        yf = portal(m)
        hanging_lamp(api, name, m, yf)
        m['yf'] = yf
    dp = MOUTHS['deep']
    wall_lamp(api, dp['cx'] + HALF_W - 0.08, dp['yf'] + 0.32, dp['base'] + 0.78, 1, 'trip:deep')
    wall_lamp(api, dp['cx'] - HALF_W + 0.08, dp['yf'] + 0.78, dp['base'] + 0.72, -1, 'trip:deep')

    rails(sh, sh['yf'])
    claim(sh['cx'], -0.4, 0.42, 'tub')
    tub(sh['cx'], -0.4, 0.0)

    ramp()
    landing()
    drum = windlass(1.26, 0.1)
    claim(-0.25, -0.75, 0.47, 'sled')
    nose = sled(-0.25, -0.75, 0.15)
    rope_line([nose, (RAMP_X0 + 0.02, RAMP_Y - 0.05, 0.05), (RAMP_X1 - 0.1, RAMP_Y - 0.05, LAND_Z + 0.03),
               (drum[0], drum[1] - 0.05, drum[2] - 0.08)])

    for k, (x, y, r, h) in enumerate(HEAPS):
        claim(x, y, r + 0.08, 'heap %d' % k)
        ore_heap(x, y, r, 140 + k, h=h)
        if r > 0.3:                                         # lumps of ore on the big heaps and at their feet
            for j, (a, d, rz) in enumerate(((0.4, 0.3, 0.55), (2.5, 0.42, 0.4), (4.3, 0.2, 0.62), (1.4, 1.05, 0.0),
                                            (3.6, 1.1, 0.0))):
                ground_ore(x + d * r * math.cos(a + k), y + d * r * math.sin(a + k), 0.08 + 0.02 * (j % 2), 160 + 7 * k + j,
                           z=rz * r * h - 0.02)
    for k, (x, y, r) in enumerate(((-3.6, 1.3, 0.4), (-3.2, 2.15, 0.45), (3.65, 1.35, 0.38), (3.2, 2.15, 0.42))):
        boulder(x, y, r, 500 + k)
    shovel(-3.1, -0.68, 0.5, base_z=0.12)
    pick(3.2, -0.72, 3.3, -0.45, 0.78, 0.6)

    # loose ore and fallen rock
    for k, (x, y, r) in enumerate(((-2.45, -0.3, 0.09), (-1.15, -0.95, 0.08), (-3.55, -0.85, 0.08), (0.42, -1.05, 0.07),
                                   (2.95, -1.02, 0.08), (3.55, -0.05, 0.09), (-2.7, -1.0, 0.07), (1.95, -1.08, 0.07))):
        ground_ore(x, y, r, 300 + k)
    for k, x in enumerate((-3.55, -2.75, 3.35, 3.7)):
        fy = foot_y(x)
        talus(x + 0.1 * n2(x, 0, 2, 1), fy - 0.1, 0.16 + 0.05 * (k % 3), 400 + k)
    for k, (x, y) in enumerate(((-3.85, 0.9), (3.8, 0.95))):
        talus(x, y, 0.12, 420 + k)

    # left side: pit props, picks against the face, buckets
    claim(-2.95, 0.55, 0.45, 'pit props')
    prop_stack(-2.95, 0.55, -0.35)
    pick(-0.86, 0.36, -0.9, 0.62, 1.0, 0.3)
    pick(-0.7, 0.4, -0.62, 0.63, 0.95, -0.4)
    claim(-2.45, -0.02, 0.16, 'bucket a')
    bucket(-2.45, -0.02, 71)
    claim(-1.0, -0.72, 0.16, 'bucket b')
    bucket(-1.0, -0.72, 72)

    # centre and right: planks, crates, sacks, a barrel, a ladder, rope
    claim(0.68, -0.82, 0.38, 'planks')
    plank_stack(0.68, -0.82, 0.18)
    claim(1.35, -0.52, 0.29, 'crate a')
    crate(1.35, -0.52, 0.35)
    claim(1.62, -0.98, 0.24, 'crate b')
    crate(1.62, -0.98, -0.25, s=0.32)
    claim(1.95, -0.55, 0.24, 'sack a')
    sack(1.95, -0.55, 1.3, 61)
    claim(2.5, -0.38, 0.24, 'sack b')
    sack(2.5, -0.38, 0.55, 62, lean=0.4)
    claim(3.3, 0.6, 0.22, 'barrel')
    barrel(3.3, 0.6, 81)
    ladder(2.78, 0.18, 2.72, 0.95, 2.35)
    coil(2.25, 0.05, z=LAND_Z)

    # post lanterns at the back corners of the yards (always lit)
    for k, (px, py, ax) in enumerate(((-3.7, -1.05, 1.0), (3.7, -1.05, -1.0))):
        claim(px, py, 0.12, 'lantern %d' % k)
        lx, ly, lz = lantern(px, py, ax, 0.0)
        api.glow('lantern', round(lx, 3), round(lz, 3), round(-ly, 3))

    api.crates(0.0, 3.88)
