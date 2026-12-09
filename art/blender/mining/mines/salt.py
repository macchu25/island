"""Hồ muối (`salt`): a flat salt works on the shore. Two blocks of square evaporation pans (3 x 2) with low clay rims
and plank walkways, one block behind each yard; the left block always holds brine, the right one dries to a white
crust with raked ridges while the long trip is on. Behind them a timber wind pump lifts brine into a channel with a
sluice gate that feeds both blocks; cone salt piles, a barrow, a rake, sacks, crates and baskets stand around.

Blender axes (x right, y away from the camera, z up) for every helper call; api points are three.js site axes.
Material slots: timber (timber, timber_dark), sandstone (clay rims), plaster (salt, crust, sacks, canvas, metal),
glow:lantern and water in the static node; the rotor adds timber + plaster, each state part one material: 9 draw calls.
"""
import math
import random

from mathutils import Vector, noise

G = 'salt'                              # report group of every part
R_SAFE = 4.32                           # nothing is placed past this radius (site r 4.5, noise and lumps on top)

# pans: 3 x 2 per block, square, outer size PAN, walkway WALK between them
PAN, WALK = 0.8, 0.28
PITCH = PAN + WALK
BLOCK_X, BLOCK_Y = 2.08, -0.05          # block centres at (-BLOCK_X, BLOCK_Y) and (+BLOCK_X, BLOCK_Y)
BLOCK_HW = 1.5 * PAN + WALK             # half width 1.48
BLOCK_HD = PAN + WALK / 2               # half depth 0.94
RIM_H = 0.12
BRINE_Z = 0.085                         # brine surface, below the rim tops
CRUST_Z = 0.07                          # dry crust surface in the right block

PUMP = (0.0, 3.05)                      # wind pump tower centre
HUB_Z = 1.98                            # rotor hub height; spars reach 0.62 -> top 2.6
CROSS_Y = 1.25                          # the feed channel along the back of both blocks
CROSS_X = 3.3
CH_HALF = 0.11                          # channel inside half width
CH_WALL = 0.04
CH_END = 4.3                            # the main channel starts at the back edge

PILES = [  # x, y, R, H: cone salt piles, three sizes
    (-2.45, 2.45, 0.8, 1.02), (2.4, 2.55, 0.74, 0.94),
    (-1.2, 3.55, 0.5, 0.62), (1.25, 3.75, 0.34, 0.38), (-3.55, 1.75, 0.33, 0.36),
    (0.0, -0.35, 0.42, 0.46), (0.12, 0.55, 0.26, 0.3),
]

WOOD = [(1.0, 0.95, 0.88), (0.92, 0.86, 0.78), (0.84, 0.77, 0.68), (1.0, 0.9, 0.76), (0.78, 0.72, 0.64)]
DARK = [(0.45, 0.38, 0.34), (0.4, 0.34, 0.3), (0.52, 0.43, 0.36), (0.36, 0.31, 0.28)]
WHITE, PINK, GREY = (0.98, 0.97, 0.95), (0.93, 0.62, 0.62), (0.74, 0.72, 0.7)
CLAY, CLAY_DARK, CLAY_SALT = (0.8, 0.56, 0.42), (0.64, 0.43, 0.32), (0.93, 0.86, 0.8)
BRINE = [(0.02, 0.15, 0.2), (0.03, 0.2, 0.22), (0.06, 0.25, 0.24), (0.14, 0.24, 0.24), (0.3, 0.16, 0.22), (0.42, 0.13, 0.2)]
MUD, MUD_DARK = (0.5, 0.42, 0.35), (0.36, 0.3, 0.26)     # damp grey-brown ground of the works

rr = random.Random(4517)
OCC = []                                # (x, y, r, what): footprints of piles and props


def claim(x, y, r, what):
    """A footprint on the ground: inside the safe radius, clear of every earlier footprint."""
    if math.hypot(x, y) + r > R_SAFE + 0.15:
        raise RuntimeError('salt: %s at (%.2f, %.2f) r %.2f is outside the site' % (what, x, y, r))
    for ox, oy, o_r, ow in OCC:
        if math.hypot(x - ox, y - oy) < r + o_r - 1e-6:
            raise RuntimeError('salt: %s at (%.2f, %.2f) overlaps %s' % (what, x, y, ow))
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


def beam(p0, p1, w, mkey, d=None, dark=None):
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    e = Vector((0, 0, 1)).rotation_difference(v.normalized()).to_euler()
    o = C.box(tuple((p0 + p1) / 2), (w, d or w, v.length), mkey, G, rot=tuple(e))
    if mkey in ('timber', 'timber_dark'):
        wood(o, dark=(mkey == 'timber_dark') if dark is None else dark)
    return o


def plank(x, y, z, sx, sy, sz, yaw=0.0, dark=False):
    return wood(C.box((x, y, z), (sx, sy, sz), 'timber_dark' if dark else 'timber', G, rot=(0, 0, yaw)), dark)


def metal(o):
    return shade(o, rr.choice([(0.2, 0.2, 0.22), (0.26, 0.24, 0.23), (0.17, 0.17, 0.18)]))


def grid(x0, x1, y0, y1, nx, ny, zf, colf, mkey, name, smooth=True):
    """A flat grid facing up: height zf(x, y), colour colf(x, y)."""
    verts, cols = [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny
            verts.append((x, y, zf(x, y)))
            cols.append(colf(x, y))
    faces = [((j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i), (0, 0, 1))
             for j in range(ny) for i in range(nx)]
    return colmesh(name, verts, faces, mkey, cols, smooth)


# ---------------------------------------------------------------- pans

def pan_centres(sign):
    bx = sign * BLOCK_X
    return [(bx + (i - 1) * PITCH, BLOCK_Y + (j - 0.5) * PITCH, i, j) for j in range(2) for i in range(3)]


def rim(cx, cy, seed):
    """A low clay bank around one pan: a square ring, sloped both sides, lumpy top, sunk into the ground."""
    N = 24
    prof = [(0.43, -0.03), (0.39, RIM_H), (0.325, RIM_H), (0.275, -0.01)]
    verts, cols = [], []
    for i in range(N):
        th = 2 * math.pi * i / N
        c, s = math.cos(th), math.sin(th)
        m = max(abs(c), abs(s))
        qx, qy = c / m, s / m
        px, py = cx + qx * 0.4, cy + qy * 0.4
        wob = 0.014 * n2(px, py, 3.1, seed)
        bump = 0.022 * n2(px, py, 5.3, seed + 4)
        salt = n2(px, py, 2.2, seed + 9)
        for k, (h, z) in enumerate(prof):
            hh = h + (wob if k in (1, 2) else wob * 0.4)
            zz = z + (bump if z > 0.1 else 0.0)
            verts.append((cx + qx * hh, cy + qy * hh, zz))
            if k in (1, 2):
                cols.append(mix(CLAY, CLAY_SALT, 0.35 + 0.6 * salt))
            else:
                cols.append(mix(CLAY_DARK, CLAY, 0.5 + 0.5 * salt))
    faces = []
    for i in range(N):
        j = (i + 1) % N
        th = 2 * math.pi * (i + 0.5) / N
        out = (math.cos(th), math.sin(th), 0.25)
        inn = (-math.cos(th), -math.sin(th), 0.25)
        for k, want in ((0, out), (1, (0, 0, 1)), (2, inn)):
            faces.append(((i * 4 + k, j * 4 + k, j * 4 + k + 1, i * 4 + k + 1), want))
    return colmesh('rim', verts, faces, 'salt_clay', cols, smooth=False)


def brine(cx, cy, tone, seed):
    h = 0.31
    base = BRINE[tone]
    return grid(cx - h, cx + h, cy - h, cy + h, 2, 2, lambda x, y: BRINE_Z,
                lambda x, y: scale(base, 1.0 + 0.12 * n2(x, y, 4.0, seed)), 'water', 'brine')


def crust(cx, cy, seed):
    """The dry pan: a white crust and three raked ridges of salt across it."""
    h = 0.315
    parts = [grid(cx - h, cx + h, cy - h, cy + h, 4, 4, lambda x, y: CRUST_Z + 0.008 * n2(x, y, 7.0, seed),
                  lambda x, y: mix(WHITE, mix(PINK, GREY, 0.5), 0.35 + 0.35 * n2(x, y, 3.5, seed)), 'salt_white', 'crust')]
    for k, dy in enumerate((-0.19, 0.0, 0.19)):
        o = C.sphere((cx + 0.02 * n2(cx, dy, 3, seed), cy + dy, CRUST_Z), 0.25, 'salt_white', G, segs=8, rings=4,
                     scale=(1.0, 0.2, 0.24), rot=(0, 0, 0.06 * n2(cx, cy + dy, 2, seed)))
        bpy_apply_scale(o)
        C.lumpy(o, 0.012, 9.0, seed * 7 + k)
        C.cut_below(o, z=0.0)
        paint(o, lambda x, y, s=seed + k: mix(WHITE, GREY, 0.3 + 0.3 * n2(x, y, 6.0, s)))
        parts.append(o)
    return parts


def bpy_apply_scale(o):
    """Bake the scale of the primitive just added (it is the only selected object, as in heap())."""
    import bpy
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def walkways(sign):
    """Plank walkways between the pans of one block, on two stringers each, and a front walk along the yard."""
    bx = sign * BLOCK_X
    y0, y1 = BLOCK_Y - BLOCK_HD, BLOCK_Y + BLOCK_HD
    for wx in (bx - PITCH / 2, bx + PITCH / 2):            # between the columns, front to back
        for sx in (-0.08, 0.08):
            C.box((wx + sx, (y0 + y1) / 2, 0.02), (0.035, y1 - y0, 0.04), 'timber_dark', G)
        n = int((y1 - y0) / 0.125)
        for k in range(n):
            y = y0 + 0.07 + k * (y1 - y0 - 0.14) / (n - 1)
            if abs(y - BLOCK_Y) < 0.13 or rr.random() < 0.07:
                continue
            plank(wx + 0.01 * rr.uniform(-1, 1), y, 0.055 + rr.uniform(-0.006, 0.006), 0.23, 0.1, 0.025,
                  yaw=rr.uniform(-0.07, 0.07))
    x0, x1 = bx - BLOCK_HW, bx + BLOCK_HW                    # between the two rows, left to right
    for sy in (-0.08, 0.08):
        C.box(((x0 + x1) / 2, BLOCK_Y + sy, 0.02), (x1 - x0, 0.035, 0.04), 'timber_dark', G)
    n = int((x1 - x0) / 0.125)
    for k in range(n):
        x = x0 + 0.07 + k * (x1 - x0 - 0.14) / (n - 1)
        if rr.random() < 0.06:
            continue
        plank(x, BLOCK_Y + 0.01 * rr.uniform(-1, 1), 0.06 + rr.uniform(-0.005, 0.005), 0.1, 0.23, 0.025,
              yaw=rr.uniform(-0.07, 0.07))
    fy = y0 - 0.13                                           # the front walk, the yard side of the block
    for sy in (-0.08, 0.08):
        C.box(((x0 + x1) / 2, fy + sy, 0.02), (x1 - x0 + 0.1, 0.035, 0.04), 'timber_dark', G)
    n = int((x1 - x0) / 0.12)
    for k in range(n + 1):
        x = x0 + k * (x1 - x0) / n
        plank(x, fy + 0.01 * rr.uniform(-1, 1), 0.055 + rr.uniform(-0.006, 0.006), 0.1, 0.24, 0.025,
              yaw=rr.uniform(-0.08, 0.08), dark=rr.random() < 0.2)
    for x in (x0 - 0.02, x1 + 0.02):                         # stakes at the corners of the front walk
        beam((x, fy - 0.13, -0.03), (x, fy - 0.13, 0.17), 0.05, 'timber_dark')


# ---------------------------------------------------------------- channel, sluice, pump

def channel_run(ax, ay, bx, by, walls=('l', 'r'), seed=0):
    """Timber channel walls from (ax, ay) to (bx, by): boards in short lengths, a stake at every joint."""
    d = Vector((bx - ax, by - ay, 0))
    L = d.length
    t = d.normalized()
    side = Vector((-t.y, t.x, 0))
    yaw = math.atan2(t.y, t.x)
    n = max(1, int(round(L / 0.55)))
    for w in walls:
        s = (CH_HALF + CH_WALL / 2) * (1 if w == 'l' else -1)
        for k in range(n):
            a = Vector((ax, ay, 0)) + t * (L * k / n) + side * s
            m = a + t * (L / n / 2)
            plank(m.x, m.y, 0.05 + 0.01 * rr.uniform(-1, 1), L / n + 0.01, CH_WALL, 0.16, yaw=yaw + rr.uniform(-0.02, 0.02),
                  dark=rr.random() < 0.3)
            st = a + side * (0.045 if s > 0 else -0.045)
            if k:
                beam((st.x, st.y, -0.03), (st.x, st.y, 0.17 + 0.03 * rr.random()), 0.05, 'timber_dark')


def channels():
    # the feed along the back of both blocks: front wall whole, back wall open where the main channel comes in
    channel_run(-CROSS_X, CROSS_Y, CROSS_X, CROSS_Y, walls=('r',))
    channel_run(-CROSS_X, CROSS_Y, -CH_HALF - CH_WALL, CROSS_Y, walls=('l',))
    channel_run(CH_HALF + CH_WALL, CROSS_Y, CROSS_X, CROSS_Y, walls=('l',))
    for x in (-CROSS_X - 0.02, CROSS_X + 0.02):
        plank(x, CROSS_Y, 0.05, CH_WALL, 2 * CH_HALF + 2 * CH_WALL, 0.16, dark=True)
    # the main channel, from the back edge to the feed
    channel_run(0.0, CROSS_Y + CH_HALF + CH_WALL, 0.0, CH_END, walls=('l', 'r'))
    tone = lambda x, y: scale(BRINE[1], 1.0 + 0.15 * n2(x, y, 2.5, 5))
    grid(-CROSS_X, CROSS_X, CROSS_Y - CH_HALF - 0.01, CROSS_Y + CH_HALF + 0.01, 12, 1, lambda x, y: 0.075, tone,
         'water', 'feed')
    grid(-CH_HALF - 0.01, CH_HALF + 0.01, CROSS_Y + CH_HALF + 0.01, CH_END, 1, 6, lambda x, y: 0.075, tone, 'water', 'race')
    # where the feed spills into each pan: a notch board across the rim, at the back row
    for sign in (-1, 1):
        for x, y, i, j in pan_centres(sign):
            if j == 1:
                plank(x + 0.02 * rr.uniform(-1, 1), y + 0.4, 0.11, 0.16, 0.2, 0.025, yaw=rr.uniform(-0.1, 0.1), dark=True)
    # the mouth at the back edge: clay lumps holding the boards
    for k, (x, y) in enumerate(((-0.32, 4.18), (0.3, 4.22), (-0.24, 3.95), (0.27, 3.9))):
        o = chunk(x, y, 0.12 + 0.03 * (k % 2), 'salt_clay', 60 + k, z=-0.03)
        paint(o, lambda x, y, s=k: mix(CLAY_DARK, CLAY, 0.5 + 0.5 * n2(x, y, 3, s)))


def sluice(y):
    """A sluice gate across the main channel: two grooved posts, a head beam, a gate board raised on a screw."""
    for sx in (-0.21, 0.21):
        beam((sx, y, -0.04), (sx, y, 0.82), 0.09, 'timber')
        beam((sx * 0.8, y - 0.05, 0.0), (sx * 0.8, y - 0.05, 0.6), 0.025, 'timber_dark')
        beam((sx, y + 0.35, -0.03), (sx, y + 0.05, 0.5), 0.05, 'timber_dark')   # back brace
    plank(0.0, y, 0.85, 0.62, 0.12, 0.09)
    plank(0.0, y, 0.24, 0.34, 0.045, 0.3, dark=True)
    for z in (0.14, 0.34):
        metal(C.box((0.0, y - 0.03, z), (0.36, 0.012, 0.03), 'salt_metal', G))
    metal(C.cyl((0.0, y, 0.67), 0.016, 0.5, 'salt_metal', G, verts=6))
    metal(C.torus((0.0, y, 0.98), 0.1, 0.014, 'salt_metal', G, maj=12, mn=4))
    for a in (0.0, math.pi / 2):
        metal(C.box((0.0, y, 0.98), (0.2, 0.014, 0.014), 'salt_metal', G, rot=(0, 0, a)))


def pump():
    """The wind pump at the back centre: a splayed four-leg timber tower over the channel, braced, with a deck, a
    head with a tail vane, and the pipe down into the channel. Returns the rotor's parts."""
    px, py = PUMP
    top_z, base_h, top_h = 1.86, 0.44, 0.14

    def half(z):
        return base_h + (top_h - base_h) * z / top_z
    for sx in (-1, 1):
        for sy in (-1, 1):
            beam((px + sx * base_h, py + sy * base_h, -0.04), (px + sx * top_h, py + sy * top_h, top_z), 0.115, 'timber_dark')
            o = chunk(px + sx * (base_h + 0.04), py + sy * (base_h + 0.04), 0.1, 'salt_clay', 70 + sx + 3 * sy, z=-0.03)
            paint(o, lambda x, y: CLAY_DARK)
    for z in (0.6, 1.3):                                     # girts on all four faces
        h = half(z)
        for sy in (-1, 1):
            plank(px, py + sy * h, z, 2 * h + 0.1, 0.06, 0.07)
        for sx in (-1, 1):
            plank(px + sx * h, py, z, 0.06, 2 * h + 0.1, 0.07)
    for sx in (-1, 1):                                       # X braces on the two side faces
        for z0, z1 in ((0.0, 0.6), (0.6, 1.3)):
            h0, h1 = half(z0), half(z1)
            beam((px + sx * h0, py - h0, z0 + 0.03), (px + sx * h1, py + h1, z1), 0.045, 'timber_dark')
            beam((px + sx * h0, py + h0, z0 + 0.03), (px + sx * h1, py - h1, z1), 0.045, 'timber_dark')
    for k in range(4):                                       # the deck
        plank(px - 0.18 + k * 0.12, py, top_z + 0.03, 0.11, 0.46, 0.035, yaw=rr.uniform(-0.03, 0.03))
    plank(px, py + 0.02, HUB_Z, 0.16, 0.42, 0.15, dark=True)  # the head
    metal(C.box((px, py + 0.02, HUB_Z + 0.09), (0.19, 0.45, 0.03), 'salt_metal', G))
    beam((px, py + 0.2, HUB_Z), (px, py + 0.8, HUB_Z + 0.05), 0.05, 'timber')
    o = C.box((px, py + 0.74, HUB_Z + 0.12), (0.025, 0.38, 0.3), 'canvas', G)
    paint(o, lambda x, y: (0.9, 0.86, 0.76))
    metal(C.cyl((px, py - 0.27, HUB_Z), 0.03, 0.14, 'salt_metal', G, verts=8, rot=(math.pi / 2, 0, 0)))
    # the pipe down to the channel and its spout; a rod beside it
    metal(C.cyl((px + 0.05, py, 1.1), 0.045, 1.7, 'salt_metal', G, verts=8))
    metal(C.box((px + 0.05, py - 0.1, 0.26), (0.07, 0.2, 0.06), 'salt_metal', G))
    beam((px - 0.05, py, 0.3), (px - 0.05, py, top_z), 0.025, 'timber_dark')
    # the rotor: hub, four spars and four canvas sails with ribs, in the plane facing the camera
    hy = py - 0.37
    parts = [C.cyl((px, hy, HUB_Z), 0.075, 0.09, 'timber_dark', G, verts=10, rot=(math.pi / 2, 0, 0))]
    wood(parts[0], dark=True)
    for k in range(4):
        a = k * math.pi / 2 + 0.35
        d = Vector((math.cos(a), 0.0, math.sin(a)))
        p = Vector((-math.sin(a), 0.0, math.cos(a)))
        hub = Vector((px, hy, HUB_Z))
        rot = (0, math.pi / 2 - a, 0)
        c = hub + d * 0.32
        parts.append(wood(C.box(tuple(c), (0.045, 0.045, 0.6), 'timber', G, rot=rot), dark=True))
        c = hub + d * 0.37 + p * 0.135 + Vector((0, 0.02, 0))
        sail = C.box(tuple(c), (0.25, 0.014, 0.44), 'canvas', G, rot=rot)
        paint(sail, lambda x, y, s=k: mix((0.93, 0.89, 0.8), (0.8, 0.74, 0.62), 0.5 + 0.5 * n2(x, y, 6, s)))
        parts.append(sail)
        for t in (0.18, 0.33, 0.48):
            c = hub + d * t + p * 0.135 + Vector((0, 0.01, 0))
            parts.append(wood(C.box(tuple(c), (0.26, 0.016, 0.016), 'timber', G, rot=rot), dark=True))
    return parts


# ---------------------------------------------------------------- piles and props

def pile(x, y, R, H, seed):
    """A cone of salt: white, pale pink low down, a slumped and uneven skin, its foot sunk into the ground."""
    S, K = 16, 7
    lean = Vector((0.06 * n2(x, y, 1, seed), 0.06 * n2(y, x, 1, seed), 0))
    verts, cols = [], []
    for k in range(K):
        t = k / K
        r = R * (1.06 if k == 0 else (1 - t) ** 1.08)
        z = -0.04 if k == 0 else H * t
        for i in range(S):
            a = 2 * math.pi * (i + 0.5 * (k % 2)) / S
            c, s = math.cos(a), math.sin(a)
            j = 1 + 0.11 * n2(c * 1.3 + x, s * 1.3 + y, 1.6, seed + k * 0.2) + 0.06 * n2(c * 3 + k, s * 3, 2.7, seed)
            px, py = x + c * r * j + lean.x * t, y + s * r * j + lean.y * t
            verts.append((px, py, z + 0.025 * n2(px, py, 5, seed) * (1 - t)))
            pinkness = 1 - C.smoothstep(0.12, 0.55, t + 0.15 * n2(px, py, 4.0, seed + 3))
            flank = 0.35 * C.smoothstep(-0.2, 0.8, c * 0.6 + s * 0.8)     # the back-right flank a little grey
            streak = 0.35 * C.smoothstep(0.1, 0.5, n2(c * 2.5, s * 2.5 + t * 3, 1.0, seed + 5))
            cols.append(mix(mix(WHITE, GREY, flank + streak), PINK, pinkness))
    verts.append((x + lean.x, y + lean.y, H * 0.985))
    cols.append(WHITE)
    faces = []
    for k in range(K - 1):
        for i in range(S):
            a = 2 * math.pi * (i + 0.5) / S
            faces.append(((k * S + i, k * S + (i + 1) % S, (k + 1) * S + (i + 1) % S, (k + 1) * S + i),
                          (math.cos(a), math.sin(a), 0.6)))
    top = len(verts) - 1
    for i in range(S):
        faces.append((((K - 1) * S + i, (K - 1) * S + (i + 1) % S, top), (0, 0, 1)))
    return colmesh('pile', verts, faces, 'salt_white', cols)


def pile_z(x, y, px, py, R, H):
    return max(0.0, H * (1 - math.hypot(x - px, y - py) / R))


def salt_lump(x, y, r, seed, z=-0.01):
    o = chunk(x, y, r, 'salt_white', seed, z=z)
    paint(o, lambda x, y, s=seed: mix(WHITE, PINK, 0.25 + 0.3 * n2(x, y, 5, s)))
    return o


def spill(x, y, r, seed, h=0.45):
    o = heap(x, y, r, 'salt_white', seed, h=h)
    paint(o, lambda x, y, s=seed: mix(mix(WHITE, GREY, 0.3), PINK, 0.35 + 0.35 * n2(x, y, 4, s)))
    return o


class Frame:
    """Local axes of a prop: (u, v) on the ground turned by yaw about (x, y)."""
    def __init__(self, x, y, yaw):
        self.x, self.y, self.yaw = x, y, yaw
        self.c, self.s = math.cos(yaw), math.sin(yaw)

    def p(self, u, v, z=0.0):
        return (self.x + u * self.c - v * self.s, self.y + u * self.s + v * self.c, z)


def barrow(x, y, yaw):
    f = Frame(x, y, yaw)
    plank(*f.p(0.0, 0.0, 0.3), 0.52, 0.42, 0.03, yaw=yaw)
    for v in (-0.21, 0.21):
        plank(*f.p(0.0, v, 0.38), 0.56, 0.03, 0.16, yaw=yaw)
    plank(*f.p(-0.27, 0.0, 0.38), 0.03, 0.44, 0.16, yaw=yaw)
    plank(*f.p(0.29, 0.0, 0.39), 0.03, 0.44, 0.17, yaw=yaw)
    for v in (-0.18, 0.18):                                   # handles, legs, fork
        beam(f.p(-0.15, v, 0.29), f.p(-0.72, v * 1.15, 0.44), 0.04, 'timber_dark')
        beam(f.p(-0.2, v, 0.29), f.p(-0.24, v, -0.02), 0.035, 'timber_dark')
        beam(f.p(0.2, v, 0.29), f.p(0.42, v * 0.4, 0.14), 0.035, 'timber_dark')
    w = C.cyl(f.p(0.42, 0.0, 0.14), 0.14, 0.05, 'timber_dark', G, verts=12, rot=(math.pi / 2, 0, yaw))
    wood(w, dark=True)
    metal(C.cyl(f.p(0.42, 0.0, 0.14), 0.145, 0.035, 'salt_metal', G, verts=12, rot=(math.pi / 2, 0, yaw)))
    o = C.sphere(f.p(0.01, 0.0, 0.34), 0.22, 'salt_white', G, segs=10, rings=6, scale=(1.2, 0.9, 0.45))
    bpy_apply_scale(o)
    C.lumpy(o, 0.03, 6.0, 81)
    C.cut_below(o, z=0.0)
    paint(o, lambda x, y: mix(WHITE, PINK, 0.3 + 0.3 * n2(x, y, 6, 2)))


def rake(hx, hy, tx, ty, tz):
    """A wooden rake: head on the ground at (hx, hy), handle up to (tx, ty, tz)."""
    beam((hx, hy, 0.07), (tx, ty, tz), 0.03, 'timber')
    yaw = math.atan2(ty - hy, tx - hx) + math.pi / 2
    plank(hx, hy, 0.07, 0.44, 0.045, 0.04, yaw=yaw, dark=True)
    c, s = math.cos(yaw), math.sin(yaw)
    for k in range(8):
        u = -0.19 + k * 0.38 / 7
        plank(hx + u * c, hy + u * s, 0.03, 0.016, 0.016, 0.07, yaw=yaw, dark=True)


def crate(x, y, yaw, s=0.38):
    f = Frame(x, y, yaw)
    plank(x, y, s / 2 - 0.02, s, s, s, yaw=yaw)
    for u in (-s / 2 + 0.03, s / 2 - 0.03):
        plank(*f.p(u, 0.0, s / 2 - 0.02), 0.05, s + 0.02, s + 0.01, yaw=yaw, dark=True)
    plank(*f.p(0.0, 0.0, s - 0.015), s - 0.1, s - 0.12, 0.012, yaw=yaw, dark=True)


def sack(x, y, yaw, seed, lean=0.0):
    o = C.sphere((x, y, 0.08), 0.2, 'sack', G, segs=10, rings=7, scale=(1.0, 0.7, 0.6), rot=(lean, 0, yaw))
    bpy_apply_scale(o)
    C.lumpy(o, 0.03, 5.0, seed)
    C.cut_below(o, z=-0.07)
    paint(o, lambda x, y, s=seed: mix((0.82, 0.68, 0.48), (0.7, 0.56, 0.38), 0.5 + 0.5 * n2(x, y, 5, s)))
    t = C.cyl((x + 0.17 * math.cos(yaw), y + 0.17 * math.sin(yaw), 0.12), 0.035, 0.08, 'sack', G, verts=6,
              rot=(0, math.pi / 2, yaw))
    shade(t, (0.6, 0.47, 0.32))


def bucket(x, y, seed, fill='salt'):
    o = C.cyl((x, y, 0.12), 0.12, 0.26, 'timber_dark', G, verts=12, r_top=0.145)
    wood(o, dark=True)
    for z, r in ((0.05, 0.128), (0.21, 0.143)):
        metal(C.cyl((x, y, z), r, 0.025, 'salt_metal', G, verts=12))
    if fill == 'salt':
        o = C.sphere((x, y, 0.22), 0.13, 'salt_white', G, segs=8, rings=5, scale=(1, 1, 0.5))
        bpy_apply_scale(o)
        C.lumpy(o, 0.02, 8, seed)
        shade(o, WHITE)
    else:
        grid(x - 0.1, x + 0.1, y - 0.1, y + 0.1, 1, 1, lambda a, b: 0.21, lambda a, b: BRINE[2], 'water', 'pail')
    beam((x - 0.14, y, 0.25), (x, y + 0.02, 0.36), 0.012, 'salt_metal')
    beam((x, y + 0.02, 0.36), (x + 0.14, y, 0.25), 0.012, 'salt_metal')


def basket(x, y, seed):
    o = C.cyl((x, y, 0.1), 0.17, 0.2, 'timber', G, verts=12, r_top=0.2)
    paint(o, lambda a, b: (0.86, 0.7, 0.45))
    for z in (0.04, 0.17):
        shade(C.cyl((x, y, z), 0.18 + z * 0.15, 0.022, 'timber_dark', G, verts=12), DARK[2])
    o = C.sphere((x, y, 0.19), 0.17, 'salt_white', G, segs=8, rings=5, scale=(1, 1, 0.55))
    bpy_apply_scale(o)
    C.lumpy(o, 0.025, 7, seed)
    paint(o, lambda a, b, s=seed: mix(WHITE, PINK, 0.2 + 0.3 * n2(a, b, 6, s)))


def plank_stack(x, y, yaw):
    f = Frame(x, y, yaw)
    for u in (-0.32, 0.32):
        plank(*f.p(u, 0.0, 0.02), 0.08, 0.42, 0.06, yaw=yaw, dark=True)
    for layer, vs in enumerate(((-0.13, 0.0, 0.13), (-0.07, 0.07))):
        for v in vs:
            plank(*f.p(rr.uniform(-0.04, 0.04), v, 0.07 + layer * 0.04), 0.95, 0.12, 0.035,
                  yaw=yaw + rr.uniform(-0.05, 0.05))


def coil(x, y, seed):
    for k, z in enumerate((0.03, 0.08)):
        o = C.torus((x + 0.01 * k, y, z), 0.13 - 0.01 * k, 0.03, 'sack', G, maj=14, mn=5)
        shade(o, (0.74, 0.6, 0.4) if k else (0.66, 0.53, 0.36))


def shovel(x, y, yaw):
    """A shovel stuck in a spill of salt, its handle leaning back."""
    c, s = math.cos(yaw), math.sin(yaw)
    metal(C.box((x, y, 0.1), (0.2, 0.03, 0.26), 'salt_metal', G, rot=(0.25, 0, yaw)))
    top = (x - 0.34 * s, y + 0.34 * c, 0.98)
    beam((x - 0.02 * s, y + 0.02 * c, 0.18), top, 0.035, 'timber')
    plank(top[0], top[1], top[2], 0.16, 0.035, 0.035, yaw=yaw, dark=True)


def lantern(px, py, ax, ay, h=1.9):
    """A lantern on a timber post: a braced arm toward (ax, ay), the lamp hanging under it."""
    beam((px, py, -0.04), (px, py, h), 0.13, 'timber_dark')
    yaw = math.atan2(ay, ax)
    plank(px + ax * 0.22, py + ay * 0.22, h - 0.06, 0.56, 0.09, 0.09, yaw=yaw, dark=True)
    beam((px + ax * 0.05, py + ay * 0.05, h - 0.45), (px + ax * 0.3, py + ay * 0.3, h - 0.1), 0.05, 'timber_dark')
    lx, ly = px + ax * 0.42, py + ay * 0.42
    C.box((lx, ly, h - 0.3), (0.2, 0.2, 0.26), 'lamp', G, rot=(0, 0, yaw))
    metal(C.box((lx, ly, h - 0.14), (0.26, 0.26, 0.05), 'salt_metal', G, rot=(0, 0, yaw)))
    metal(C.box((lx, ly, h - 0.45), (0.22, 0.22, 0.04), 'salt_metal', G, rot=(0, 0, yaw)))
    for k, (dx, dy) in enumerate(((0.12, 0.05), (-0.1, 0.1), (0.02, -0.13))):
        o = chunk(px + dx, py + dy, 0.07, 'salt_clay', 90 + k, z=-0.02)
        paint(o, lambda x, y: CLAY_DARK)
    return lx, ly, h - 0.3


# ---------------------------------------------------------------- the skirt of crust

def skirt(site, rects):
    """A ragged, low crust of salt around the works: a height grid over the site where the works are near, a thin
    white skin that thins to sandy grey at its noisy edge and sinks into the ground there; the yards stay bare."""
    blocks = [(s * BLOCK_X, BLOCK_Y) for s in (-1, 1)]

    def seg(x, y, ax, ay, bx, by):
        dx, dy = bx - ax, by - ay
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
        return math.hypot(x - ax - t * dx, y - ay - t * dy)

    def mask(x, y):
        m = -1.0
        for bx, by in blocks:
            d = math.hypot(max(abs(x - bx) - BLOCK_HW, 0.0), max(abs(y - by) - BLOCK_HD - 0.2, 0.0))
            m = max(m, 0.42 - d)
        for px, py, R, H in PILES:
            m = max(m, R + 0.4 - math.hypot(x - px, y - py))
        m = max(m, 0.32 - seg(x, y, -CROSS_X, CROSS_Y, CROSS_X, CROSS_Y))
        m = max(m, 0.32 - seg(x, y, 0.0, CROSS_Y, 0.0, CH_END))
        m = max(m, 0.8 - math.hypot(x - PUMP[0], y - PUMP[1]))
        m += 0.2 * n2(x, y, 1.2, 7) + 0.08 * n2(x, y, 3.7, 9)
        for x0, x1, y0, y1 in rects:
            inside = min(x - x0, x1 - x, y - y0, y1 - y)
            if inside > -0.05:
                m = min(m, -0.04 - inside)
        return min(m, 4.28 - math.hypot(x, y))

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
            rho = math.hypot(x + jx, y + jy)
            if rho > 4.44:                                   # an edge vertex past the site rim comes back in
                jx, jy = (x + jx) * 4.44 / rho - x, (y + jy) * 4.44 / rho - y
            if m > 0:
                z = 0.01 + 0.03 * C.smoothstep(0.0, 0.35, m) + 0.01 * n2(x, y, 6.0, 3)
                t = C.smoothstep(0.0, 0.3, m)
                bloom = C.smoothstep(0.22, 0.5, n2(x, y, 1.7, 21) + 0.4 * n2(x, y, 5.1, 23))
                c = mix(mix((0.74, 0.66, 0.56), MUD, t), mix(WHITE, PINK, 0.3 * n2(x, y, 3.3, 25)), bloom)
                c = mix(c, MUD_DARK, 0.7 * C.smoothstep(0.0, 0.45, n2(x, y, 2.6, 27)) * (1 - bloom))
            else:
                z, c = -0.03, (0.8, 0.73, 0.62)
            idx[(i, j)] = len(verts)
            verts.append((x + jx, y + jy, z))
            cols.append(c)
        return idx[(i, j)]
    for i in range(-n, n):
        for j in range(-n, n):
            if max(m_at(a, b) for a, b in ((i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1))) <= 0:
                continue
            faces.append(((vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)), (0, 0, 1)))
    return colmesh('crust', verts, faces, 'salt_crust', cols)


# ---------------------------------------------------------------- the mine

def build(site, api):
    api.tint('salt_white', 'plaster', WHITE)
    api.tint('salt_crust', 'plaster', (0.93, 0.9, 0.86))
    api.tint('salt_clay', 'sandstone', CLAY)
    api.tint('salt_metal', 'plaster', (0.2, 0.2, 0.22))
    api.tint('canvas', 'plaster', (0.9, 0.86, 0.76))

    half = 2.1 / 2 + 0.9
    rects = [(yd['x'] - half, yd['x'] + half, -yd['z'] - 0.9, -yd['z'] + 0.9) for yd in site['yards'].values()]

    skirt(site, rects)

    # two blocks of pans; the left one is always wet, the right one is wet or dry by the long trip
    wet, dry = [], []
    for sign in (-1, 1):
        for x, y, i, j in pan_centres(sign):
            rim(x, y, 11 + 7 * i + 3 * j + (40 if sign > 0 else 0))
            tone = min(5, i + 3 * j) if sign < 0 else min(5, (2 - i) + 2 * j + 1)
            b = brine(x, y, tone, 5 + i + j)
            if sign > 0:
                wet.append(b)
                dry += crust(x, y, 30 + 3 * i + j)
        walkways(sign)
    api.state('long-wet', wet, '!trip:long')
    api.state('long-dry', dry, 'trip:long')

    channels()
    sluice(1.72)
    rotor = pump()
    hy = PUMP[1] - 0.37
    api.mover('rotor', rotor, 'spin', (PUMP[0], HUB_Z, -(hy - 0.05)), (PUMP[0], HUB_Z, -(hy + 0.1)), 7)
    claim(PUMP[0], PUMP[1], 0.6, 'pump')

    for k, (x, y, R, H) in enumerate(PILES):
        claim(x, y, R + 0.05, 'pile %d' % k)
        pile(x, y, R, H, 100 + k)

    # spill at the feet of the piles, loose lumps
    for k, (x, y, r) in enumerate(((-1.68, 2.85, 0.24), (-2.95, 2.95, 0.2), (1.72, 2.95, 0.22), (3.0, 2.0, 0.18),
                                   (-0.3, -0.78, 0.16), (-0.55, 3.98, 0.17))):
        spill(x, y, r, 200 + k, h=0.42)
    lumps = 0
    while lumps < 16:
        px, py, R, H = rr.choice(PILES[:5])
        a = rr.uniform(0, 2 * math.pi)
        d = R + rr.uniform(0.05, 0.45)
        x, y = px + d * math.cos(a), py + d * math.sin(a)
        if math.hypot(x, y) > 4.2 or abs(y - CROSS_Y) < 0.22 or abs(x) < 0.25 or math.hypot(x - PUMP[0], y - PUMP[1]) < 0.62:
            continue
        salt_lump(x, y, rr.uniform(0.05, 0.1), 300 + lumps)
        lumps += 1

    # the barrow and the rake by the big piles
    claim(1.2, 1.88, 0.42, 'barrow')
    barrow(1.2, 1.88, 2.6)
    claim(-1.58, 1.64, 0.25, 'rake')
    tz = pile_z(-2.22, 2.08, *PILES[0]) + 0.04
    rake(-1.58, 1.64, -2.22, 2.08, tz)
    claim(-0.55, 3.95, 0.2, 'shovel')
    shovel(-0.55, 3.95, -0.9)
    # left side: crates and a basket; right side: sacks and a coil of rope
    claim(-3.95, 0.33, 0.28, 'crate a')
    crate(-3.95, 0.33, 0.3)
    claim(-3.97, -0.25, 0.28, 'crate b')
    crate(-3.97, -0.25, -0.2, s=0.34)
    claim(-3.9, 0.95, 0.22, 'basket a')
    basket(-3.9, 0.95, 51)
    claim(3.95, 0.4, 0.24, 'sack a')
    sack(3.95, 0.4, 1.4, 61)
    claim(3.92, -0.12, 0.24, 'sack b')
    sack(3.92, -0.12, 1.75, 62)
    claim(3.84, 1.07, 0.21, 'sack c')
    sack(3.84, 1.07, 0.5, 63, lean=0.5)
    claim(3.95, -0.66, 0.16, 'coil')
    coil(3.95, -0.66, 64)
    # by the piles and between the blocks: buckets, a basket, a stack of planks
    claim(-0.3, 0.8, 0.15, 'bucket a')
    bucket(-0.3, 0.8, 71)
    claim(0.75, 2.75, 0.15, 'bucket b')
    bucket(0.75, 2.75, 72, fill='brine')
    claim(-0.75, 2.05, 0.5, 'planks')
    plank_stack(-0.75, 2.05, 1.35)
    claim(2.1, 3.55, 0.2, 'basket b')
    basket(2.1, 3.55, 52)

    # lanterns: one at the outer back corner of each yard, one at the sluice
    spots = [(-3.95, -1.19, 1.0, 0.0), (3.95, -1.19, -1.0, 0.0), (0.42, 1.95, 0.0, -1.0)]
    for k, (px, py, ax, ay) in enumerate(spots):
        claim(px, py, 0.1, 'lantern %d' % k)
        lx, ly, lz = lantern(px, py, ax, ay, h=1.9 if k < 2 else 1.6)
        api.glow('lantern', round(lx, 3), round(lz, 3), round(-ly, 3))

    api.crates(0.0, 3.9)
