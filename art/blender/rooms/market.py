"""Market room (Cho): backdrop, phone band, four stall keepers and small UI props.

Backdrop: a market street seen front-on through an orthographic camera tilted down 12 degrees (stripes stay
straight, the ground shows as a band of cobbles). A row of five striped awnings runs along the top edge with
lanterns and bunting under it; two side stalls frame the left and right edges; pale far houses and a soft sky
fill the middle, which stays calm and light because UI cards sit on it.

Picture coordinates: 1 unit = 100 px at 1600 x 900. v = height in the picture (0 = bottom, 9 = top).
"""
import importlib
import bmesh
import math
import os

import bpy
from mathutils import Matrix, Vector

import chemilib as L
from chemilib import cyl, mat, rbox, shade, sphere, torus
from rooms import roomlib as R
from rooms.roomlib import half_disc, post, prism, string

ROOM = 'market'
OUT = os.path.join(R.OUT, ROOM)
MASTERS = os.path.join(R.MASTERS, ROOM)

W, H = 1600, 900
BAND_H = 320
BACKDROP_MAX = 250_000
BAND_MAX = 60_000

PITCH = 12.0
S, C = math.sin(math.radians(PITCH)), math.cos(math.radians(PITCH))
TZ = (4.5 - 6.5 * S) / C          # camera target height: puts the ground point y = -6.5 at the picture bottom

# stall key -> (awning colour, keeper monster)
AWNING = {'food': '#FF8DBA', 'factory': '#FFB48A', 'city': '#62D6B8', 'tech': '#B7A0FF'}   # stall -> stripe colour
CREAM = '#FFF4E2'


def z_at(v, y):
    """World height that shows at picture height v for an object standing at depth y."""
    return (v - 4.5 - y * S) / C + TZ


def V(y, z):
    return y * S + (z - TZ) * C + 4.5


# ---------------------------------------------------------------- materials

M = {}


def palette():
    M.clear()
    M.update(
        cream=mat(CREAM, rough=0.6),
        wood=mat('#E8B07E', rough=0.7),
        wood2=mat('#D99A66', rough=0.75),
        peach=mat('#FFC9A0', rough=0.6),
        mint=mat('#7EDCC4', rough=0.45),
        lilac=mat('#C9B8FF', rough=0.5),
        gold=mat('#FFC93C', rough=0.3, metal=0.35),
        rope=mat('#C9A27A', rough=0.8),
        leaf=mat('#8FD67A', rough=0.8),
        red=mat('#FF7A7A', rough=0.4), orange=mat('#FFB347', rough=0.45), green=mat('#9BE37A', rough=0.45),
        purple=mat('#B79CFF', rough=0.4), yellow=mat('#FFE07A', rough=0.45),
    )


# ---------------------------------------------------------------- pieces

def awning(x0, x1, y, z, colour, depth=2.6, rise=1.5, stripe=0.4, valance=0.3, frame=True):
    """Striped canopy from x0 to x1 whose front edge is at (y, z), sloping up `rise` over `depth` towards
    the back, with a straight valance hanging `valance` below the front edge and one round scallop per stripe."""
    col = mat(colour, rough=0.6)
    cream = M['cream']
    n = max(1, round((x1 - x0) / stripe))
    w = (x1 - x0) / n
    tilt = math.atan2(rise, depth)
    length = math.hypot(rise, depth)
    for i in range(n):
        x = x0 + w * (i + 0.5)
        m = col if i % 2 == 0 else cream
        rbox((x, y + depth / 2, z + rise / 2), (w + 0.002, length, 0.06), m, bevel=0.02, rot=(tilt, 0, 0), segs=1)
        if valance:
            rbox((x, y - 0.03, z - valance / 2), (w + 0.002, 0.05, valance), m, bevel=0.01, segs=1)
        half_disc(x, y - 0.03, z - valance + 0.005, w / 2, 0.05, m, verts=12)
    if frame:
        rbox(((x0 + x1) / 2, y - 0.06, z + 0.02), (x1 - x0 + 0.04, 0.08, 0.08), cream, bevel=0.035, segs=2)


def lantern(x, y, top, r, colour):
    """Round paper lantern hanging on a string from height `top`."""
    body = mat(colour, rough=0.6, emit=0.25)
    cz = top - 0.35 - r * 0.85
    string([(x, y, top), (x, y, cz + r * 0.8)], 0.012, M['rope'])
    sphere((x, y, cz), r, body, scale=(1, 1, 0.85), segs=24, rings=14)
    for k in (-1, 0, 1):                                   # soft ribs
        torus((x, y, cz + k * r * 0.42), r * math.sqrt(1 - (k * 0.48) ** 2), 0.012, mat(shade(colour, 0.85), rough=0.6),
              scale=(1, 1, 1), major_segs=24, minor_segs=4)
    for s in (1, -1):                                      # gold caps
        R.flat_caps(cyl((x, y, cz + s * r * 0.84), r * 0.36, 0.07, M['gold'], verts=16))
    cyl((x, y, cz - r * 0.84 - 0.16), 0.045, 0.24, mat('#FF8FA3', rough=0.7), r_top=0.07, verts=10)   # tassel


def bunting(a, b, drop, y, colours, step=0.5):
    pts = R.sag(a, b, drop, n=40)
    string(pts, 0.014, M['rope'])
    length = abs(b[0] - a[0])
    n = int(length / step)
    for i in range(n):
        t = (i + 0.5) / n
        x = a[0] + (b[0] - a[0]) * t
        z = a[2] + (b[2] - a[2]) * t - drop * 4 * t * (1 - t)
        # slope of the rope here, so each pennant hangs square to it
        dz = (b[2] - a[2]) / (b[0] - a[0]) - drop * 4 * (1 - 2 * t) / (b[0] - a[0])
        ang = math.atan(dz)
        hw, hh = 0.17, 0.36
        pts2 = [(-hw, 0), (hw, 0), (0.03, -hh), (-0.03, -hh)]
        rot = [(px * math.cos(ang) - pz * math.sin(ang), px * math.sin(ang) + pz * math.cos(ang)) for px, pz in pts2]
        prism([(x + px, z + pz) for px, pz in rot], y, 0.03, mat(colours[i % len(colours)], rough=0.6), bevel=0.02)


def goods_crate(x, y, z, w, d, h, picks, wood=None):
    wood = wood or M['wood']
    rbox((x, y, z + h / 2), (w, d, h), wood, bevel=0.05, segs=2)
    rbox((x, y - d / 2 - 0.005, z + h * 0.62), (w + 0.02, 0.03, h * 0.16), M['cream'], bevel=0.01, segs=1)
    r = 0.13
    k = 0
    cols = max(1, int(w / (2.2 * r)))
    for row, (dy, dz) in enumerate(((-d * 0.2, 0.0), (d * 0.15, 0.06))):
        for j in range(cols - row):
            gx = x - (cols - row - 1) * r * 1.1 + j * r * 2.2
            sphere((gx, y + dy, z + h + r * 0.55 + dz), r, M[picks[k % len(picks)]], segs=12, rings=8)
            k += 1


def basket(x, y, z, r, h, fruit):
    R.flat_caps(cyl((x, y, z + h / 2), r * 0.85, h, M['wood'], r_top=r, verts=20))
    torus((x, y, z + h), r, 0.045, M['wood2'], major_segs=24, minor_segs=5)
    for dx, dy, dz in ((-0.4, -0.2, 0), (0.0, -0.3, 0.02), (0.4, -0.2, 0), (-0.2, 0.15, 0.1), (0.2, 0.15, 0.1), (0, 0, 0.2)):
        sphere((x + dx * r, y + dy * r, z + h + 0.08 + dz * r), r * 0.32, M[fruit], segs=12, rings=8)


def side_stall(side, colour):
    """A stall at the left (side = -1) or right (+1) edge: posts, its own awning, a counter with goods,
    a back panel with a shelf. It frames the picture and keeps the middle free."""
    xo = side * 6.75
    y = -1.6
    col = mat(colour, rough=0.55)
    inner = xo - side * 1.35
    outer = xo + side * 1.9
    for x in (inner, outer):
        post((x, y - 0.2, 0), 0.08, z_at(7.4, y), M['mint'])
    # back panel + shelf of jars
    rbox((xo, y + 1.0, 1.6), (2.9, 0.1, 3.2), M['lilac'] if side < 0 else M['peach'], bevel=0.04, segs=2)
    rbox((xo, y + 0.85, 2.3), (2.6, 0.3, 0.07), M['cream'], bevel=0.02, segs=1)
    for j in range(5):
        jx = xo - 1.0 + j * 0.5
        jc = ('#FFB3C7', '#A8E6CF', '#FFE07A', '#C9B8FF', '#FFC9A0')[j]
        R.flat_caps(cyl((jx, y + 0.85, 2.53), 0.15, 0.38, mat(jc, rough=0.35), verts=14))
        R.flat_caps(cyl((jx, y + 0.85, 2.76), 0.12, 0.08, M['wood2'], verts=14))
    # counter
    cy = y - 0.1
    rbox((xo, cy, 0.55), (2.9, 0.9, 1.1), col, bevel=0.07, segs=2)
    rbox((xo, cy - 0.46, 0.55), (2.9, 0.02, 0.18), M['cream'], bevel=0.01, segs=1)
    rbox((xo, cy, 1.14), (3.05, 1.0, 0.09), M['cream'], bevel=0.03, segs=2)
    if side < 0:
        goods_crate(xo - 0.6, cy - 0.05, 1.18, 1.0, 0.6, 0.34, ('red', 'green', 'red'))
        goods_crate(xo + 0.65, cy - 0.05, 1.18, 0.9, 0.6, 0.34, ('orange', 'yellow'))
    else:
        goods_crate(xo + 0.6, cy - 0.05, 1.18, 1.0, 0.6, 0.34, ('purple', 'red'))
        goods_crate(xo - 0.65, cy - 0.05, 1.18, 0.9, 0.6, 0.34, ('yellow', 'green', 'orange'))


def far_houses():
    """Pale row of little houses at the end of the street: low contrast, so the middle stays calm."""
    y = 7.0
    houses = ((-4.7, 1.3, 1.0, '#FFEAF1', '#FFD3E2'), (-3.15, 1.1, 0.8, '#FFF3E2', '#FFE0C4'),
              (-1.55, 1.3, 1.15, '#EAF8F1', '#CDEEDF'), (1.45, 1.2, 0.9, '#F2EDFF', '#E0D7FF'),
              (3.05, 1.3, 1.1, '#FFF3E2', '#FFDCC8'), (4.6, 1.1, 0.85, '#FFEAF1', '#FFD3E2'))
    for x, w, h, wall, roof in houses:
        rbox((x, y, h / 2), (w, 1.0, h), mat(wall, rough=0.85), bevel=0.06, segs=2)
        rh = w * 0.5
        prism([(x - w / 2 - 0.1, h - 0.04), (x + w / 2 + 0.1, h - 0.04), (x + 0.06, h + rh), (x - 0.06, h + rh)],
              y - 0.02, 1.08, mat(roof, rough=0.85), bevel=0.06)
        sphere((x, y - 0.5, h * 0.55), 0.17, mat(shade(wall, 0.95), rough=0.85), scale=(1, 0.2, 1), segs=16, rings=8)
    for x, r in ((-5.7, 0.5), (-3.95, 0.4), (-2.35, 0.38), (2.25, 0.42), (3.85, 0.4), (5.5, 0.5)):
        sphere((x, y + 0.6, r * 1.05), r, mat('#D9F2CE', rough=0.9), scale=(1, 1, 1.05), segs=16, rings=10)
    post((0.0, y, 0), 0.06, 0.7, mat('#E9D3BC', rough=0.9))            # one little round tree in the gap
    sphere((0.0, y, 0.95), 0.36, mat('#D9F2CE', rough=0.9), segs=16, rings=10)


def cobbles():
    """Rounded cobbles on the front of the street, two warm tones and a few pastel ones."""
    rng = __import__('random').Random(7)
    tones = [mat('#F4E4C6', rough=0.9), mat('#EFDDBB', rough=0.9), mat('#F8ECD6', rough=0.9)]
    accent = [mat('#FADBE5', rough=0.9), mat('#E2F2DE', rough=0.9)]
    y = -6.6
    row = 0
    while y < 0.8:
        r = 0.46 - row * 0.018
        x = -8.6 + (row % 2) * r
        while x < 8.6:
            m = accent[rng.randrange(2)] if rng.random() < 0.08 else tones[rng.randrange(3)]
            sphere((x + rng.uniform(-0.04, 0.04), y, 0.0), r * 0.92, m,
                   scale=(1.0 + rng.uniform(-0.06, 0.08), 0.85, 0.2), segs=16, rings=8)
            x += 2 * r
        y += 1.7 * r
        row += 1


def sky_and_ground():
    sky = R.gradient_mat('sky', [(0.0, '#F3FBFF'), (0.45, '#E6F5FD'), (1.0, '#B9E2F7')], screen=True)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 60, 0), rotation=(math.radians(90 - PITCH), 0, 0))
    p = bpy.context.view_layer.objects.active
    p.scale = (80, 80, 1)
    p.data.materials.append(sky)
    # ground: smooth pale plaza
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.5, -0.02))
    g = bpy.context.view_layer.objects.active
    g.scale = (40, 17, 1)
    g.data.materials.append(mat('#F7EBCF', rough=0.9))
    # grout under the cobbles
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -3.0, -0.01))
    g2 = bpy.context.view_layer.objects.active
    g2.scale = (40, 7.6, 1)
    g2.data.materials.append(mat('#E6D0A8', rough=0.9))
    for x, y, v, s in ((-5.6, 30, 6.1, 1.3), (5.4, 30, 6.5, 1.0), (-0.8, 30, 6.9, 0.8)):
        z = z_at(v, y)
        for dx, dz, r in ((0, 0, 0.55), (-0.55, -0.1, 0.4), (0.6, -0.12, 0.38), (0.15, 0.3, 0.38)):
            sphere((x + dx * s, y, z + dz * s), r * s, mat('#FFFFFF', rough=0.9), scale=(1.2, 1, 0.8), segs=16, rings=10)


def build_scene():
    palette()
    sky_and_ground()
    far_houses()
    cobbles()
    side_stall(-1, '#FFC9A0')
    side_stall(1, '#A8E6CF')
    # foreground props on the cobbles, bottom corners
    basket(-7.0, -5.6, 0.0, 0.55, 0.45, 'orange')
    goods_crate(7.0, -5.6, 0.0, 1.1, 0.7, 0.5, ('red', 'yellow', 'green'))
    # top row of awnings (left to right), alternating heights so neighbours overlap cleanly
    ya = -4.2
    cols = ['#FFB48A', '#FF8DBA', '#62D6B8', '#FF8DBA', '#B7A0FF']
    xs = [-8.9, -5.3, -1.75, 1.75, 5.3, 8.9]
    for i, colr in enumerate(cols):
        lift = 0.14 if i % 2 else 0.0
        awning(xs[i] - 0.05, xs[i + 1] + 0.05, ya - (0.12 if i % 2 else 0), z_at(7.95 + lift, ya), colr)
    # lanterns at the awning joins, bunting under the awnings
    for x, colr in zip(xs[1:-1], ('#FFD66B', '#FF9EB5', '#FF9EB5', '#FFD66B')):
        lantern(x, ya - 0.3, z_at(7.8, ya - 0.3), 0.3, colr)
    yb = -3.6
    flags = ['#FFFFFF', '#FFB3C7', '#FFE07A', '#A8E6CF', '#C9B8FF']
    bunting((-8.8, yb, z_at(7.55, yb)), (-1.75, yb, z_at(7.55, yb)), 0.45, yb, flags)
    bunting((1.75, yb, z_at(7.55, yb)), (8.8, yb, z_at(7.55, yb)), 0.45, yb, flags[2:] + flags[:2])
    bunting((-1.75, yb, z_at(7.55, yb)), (1.75, yb, z_at(7.55, yb)), 0.3, yb, flags[1:] + flags[:1])


def backdrop(scale=1.0, samples=48):
    sc = R.scene(int(W * scale), int(H * scale), samples=samples, world=(0.86, 0.92, 1.0), world_strength=1.0)
    R.sun(energy=2.2, pitch=50, yaw=-25)
    build_scene()
    R.ortho_cam((0, 0, TZ), 16.0, pitch=PITCH)
    master = R.render_png(os.path.join(MASTERS, 'backdrop.png' if scale == 1 else 'backdrop_draft.png'))
    return master


# ---------------------------------------------------------------- keepers (monster + one prop)

def _by_colour(hexes):
    keys = {h.lstrip('#').upper() for h in hexes}
    return [o for o in L._parts if o.data.materials and o.data.materials[0].name.split('_')[1].upper() in keys]


def prop_apron():
    """NaCl: a pink bib apron with a cream frill and a pocket, tied round the cube's waist."""
    pink = mat('#FF8DBA', rough=0.6)
    cream = mat(CREAM, rough=0.6)
    y = -0.405
    prism([(-0.3, 0.07), (0.3, 0.07), (0.27, 0.32), (-0.27, 0.32)], y, 0.03, pink, bevel=0.012)
    for i in range(7):                                   # frill along the hem
        half_disc(-0.27 + i * 0.09, y - 0.005, 0.085, 0.048, 0.025, cream, verts=8)
    heart = [(0.0045 * 16 * math.sin(t) ** 3,
              0.0045 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)))
             for t in (2 * math.pi * k / 40 for k in range(40))]
    prism([(x, 0.2 + z) for x, z in heart], y - 0.02, 0.02, cream, bevel=0.006)    # heart pocket
    for sx in (-1, 1):                                   # waist tie round the sides, bow on the right
        rbox((sx * 0.425, 0.0, 0.2), (0.02, 0.8, 0.05), pink, bevel=0.01, segs=1)
    sphere((0.45, 0.12, 0.2), 0.05, pink, scale=(0.6, 1.4, 1))
    sphere((0.45, 0.2, 0.27), 0.05, pink, scale=(0.6, 1.0, 1.5))
    sphere((0.45, 0.2, 0.13), 0.05, pink, scale=(0.6, 1.0, 1.5))


def prop_hard_hat():
    """Fe: a yellow hard hat with a front peak and a ridge; the horseshoe magnet moves up onto the hat."""
    hat = mat('#FFD54A', rough=0.45)
    rim = mat('#F5B82E', rough=0.5)
    zb = 1.0
    dome = sphere((0, 0, zb), 0.42, hat, scale=(1.08, 0.98, 0.72), segs=28, rings=14)
    cut_below(dome)
    sphere((0, -0.1, zb + 0.01), 0.5, rim, scale=(1.05, 1.05, 0.06), segs=28, rings=8)   # brim, wider at the front
    for o in _by_colour(['#E2504A', '#F2F2F2']):                                       # magnet onto the hat
        o.matrix_world = Matrix.Translation((0.12, 0.0, 0.24)) @ o.matrix_world
    for o in _by_colour(['#C4622D']):                       # rust patch moves from under the hat to the body
        o.matrix_world = (Matrix.Translation((0.13, -0.215, 0.33)) @ Matrix.Scale(0.55, 4)
                          @ Matrix.Translation((-0.27, 0.2, -0.98)) @ o.matrix_world)


def cut_below(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()


def prop_cap():
    """O2: a periwinkle service cap with a white band, a front peak and a little yellow star badge."""
    cap = mat('#8C9BFF', rough=0.55)
    band = mat('#FFFFFF', rough=0.6)
    gold = mat('#FFC93C', rough=0.35, metal=0.3)
    zc = 0.9
    crown = sphere((0, 0.02, zc), 0.33, cap, scale=(1.12, 1.08, 0.7), segs=28, rings=14)
    cut_below(crown)
    cyl((0, 0.02, zc + 0.015), 0.365, 0.07, band, verts=28)
    peak = sphere((0, -0.3, zc - 0.005), 0.25, cap, scale=(1.0, 0.75, 0.12), segs=24, rings=10)
    peak.rotation_euler = (math.radians(-8), 0, 0)
    star = [(0.06 * math.cos(math.pi / 2 + k * math.pi / 5) * (1 if k % 2 == 0 else 0.45),
             0.06 * math.sin(math.pi / 2 + k * math.pi / 5) * (1 if k % 2 == 0 else 0.45)) for k in range(10)]
    prism([(x, zc + 0.12 + z) for x, z in star], -0.355, 0.03, gold, bevel=0.008)


def prop_magnifier():
    """Au: a jeweller's magnifying glass held up beside the face, lilac rim, wooden handle."""
    rimm = mat('#9B82F0', rough=0.4)
    glass = mat('#DDF6FF', rough=0.05, alpha=0.35)
    wood = mat('#C98D5E', rough=0.7)
    c = Vector((0.72, -0.34, 0.52))
    torus(tuple(c), 0.2, 0.04, rimm, rot=(math.pi / 2, 0, 0), major_segs=32, minor_segs=8)
    cyl(tuple(c), 0.19, 0.02, glass, rot=(math.pi / 2, 0, 0), verts=32)
    sphere(tuple(c + Vector((-0.08, -0.02, 0.08))), 0.035, mat('#FFFFFF', rough=0.2, emit=0.5), scale=(1, 0.3, 1))
    a = Vector((0.3, -0.12, 0.24))
    b = c + (a - c).normalized() * 0.23
    L.capsule(tuple(a), tuple(b), 0.045, wood)


KEEPERS = {          # stall -> (monster id, prop, fraction of height hidden at the bottom, camera yaw)
    'food': ('nacl', prop_apron, 0.0, 10),
    'factory': ('fe', prop_hard_hat, 0.1, 10),
    'city': ('o2', prop_cap, 0.0, 10),
    'tech': ('au', prop_magnifier, 0.1, -10),
}
KEEPER_PX = 384


def keeper(stall, draft=False):
    mid, prop, cut, yaw = KEEPERS[stall]
    R.scene(KEEPER_PX, KEEPER_PX, samples=12 if draft else 48, transparent=True)
    R.sun(energy=3.0, pitch=45, yaw=35)
    importlib.import_module('monsters.' + mid).build()
    prop()
    cam = R.ortho_cam((0, 0, 0.5), 2.0, pitch=8, yaw=yaw)
    R.frame(cam, margin=0.05, cut=cut)
    master = R.render_png(os.path.join(MASTERS, 'keeper-%s.png' % stall))
    if not draft:
        R.save_webp(master, os.path.join(OUT, 'keeper-%s.webp' % stall), max_bytes=40_000, quality=88)


# ---------------------------------------------------------------- UI props

def _prop_scene(w, h, draft):
    R.scene(w, h, samples=12 if draft else 64, transparent=True)
    R.sun(energy=3.0, pitch=45, yaw=35)
    palette()


def _shoot(name, w, h, pitch, yaw, margin, max_bytes, draft):
    cam = R.ortho_cam((0, 0, 0.5), 2.0, pitch=pitch, yaw=yaw)
    R.frame(cam, margin=margin, aspect=w / h)
    master = R.render_png(os.path.join(MASTERS, name + '.png'))
    if not draft:
        R.save_webp(master, os.path.join(OUT, name + '.webp'), max_bytes=max_bytes, quality=88)


def crate(draft=False):
    """Empty wicker crate for the sell shelf (the product picture sits on top of it in the UI)."""
    _prop_scene(384, 288, draft)
    w, d, h = 1.6, 1.0, 0.78
    light, dark = mat('#EDBB86', rough=0.75), mat('#D99A66', rough=0.75)
    rbox((0, 0, h / 2), (w - 0.04, d - 0.04, h - 0.02), dark, bevel=0.08, segs=2)
    for k in range(4):                                     # woven bands, alternating tone, all four sides
        z = 0.13 + k * 0.175
        m = light if k % 2 == 0 else mat('#E3AA74', rough=0.75)
        rbox((0, 0, z), (w + 0.02, d + 0.02, 0.15), m, bevel=0.06, segs=2)
    for j in range(6):                                     # upright stakes on the front
        x = -w / 2 + 0.17 + j * (w - 0.34) / 5
        rbox((x, -d / 2 - 0.02, h / 2), (0.07, 0.04, h - 0.12), dark, bevel=0.03, segs=1)
    rbox((0, 0, h - 0.01), (w - 0.2, d - 0.2, 0.03), mat('#B9804E', rough=0.85), bevel=0.01, segs=1)   # inside
    for (x, y, sx, sy) in ((0, -d / 2 + 0.05, w, 0.12), (0, d / 2 - 0.05, w, 0.12),
                           (-w / 2 + 0.05, 0, 0.12, d), (w / 2 - 0.05, 0, 0.12, d)):        # rounded rim
        rbox((x, y, h + 0.02), (sx + 0.02, sy, 0.12), mat('#F4CFA2', rough=0.7), bevel=0.05, segs=2)
    for sx in (-1, 1):                                     # rope handles
        torus((sx * (w / 2 + 0.03), 0, h - 0.17), 0.12, 0.03, M['rope'], rot=(math.pi / 2, 0, math.pi / 2),
              major_segs=16, minor_segs=6)
    _shoot('crate', 384, 288, 24, 14, 0.05, 30_000, draft)


def slip(draft=False):
    """Paper order slip pinned to the counter: cream paper with a pink header strip and a torn zigzag
    bottom edge, a pink push-pin at the top. Blank, so the UI writes the order on it."""
    _prop_scene(360, 450, draft)
    pw, ph = 2.4, 3.0
    outline = [(-pw / 2, ph), (pw / 2, ph)]
    n = 12
    for i in range(n + 1):                                 # zigzag bottom, right to left
        x = pw / 2 - pw * i / n
        outline.append((x, 0.0 if i % 2 == 0 else 0.1))
    paper = prism(outline, 0.0, 0.03, mat('#F0DEBE', rough=0.9), bevel=0.01)
    prism([(-pw / 2 + 0.02, ph - 0.02), (pw / 2 - 0.02, ph - 0.02), (pw / 2 - 0.02, ph - 0.38), (-pw / 2 + 0.02, ph - 0.38)],
          -0.018, 0.005, mat('#FFB8CF', rough=0.85))
    prism([(-pw / 2 + 0.2, 0.42), (pw / 2 - 0.2, 0.42), (pw / 2 - 0.2, 0.39), (-pw / 2 + 0.2, 0.39)],
          -0.018, 0.004, mat('#F1E2C6', rough=0.8))         # faint dashed-line stand-in near the tear
    pin = mat('#FF6FA0', rough=0.35)
    cyl((0, -0.06, ph - 0.2), 0.08, 0.1, mat('#E4E8EE', rough=0.3, metal=0.4), rot=(math.pi / 2, 0, 0), verts=12)
    cyl((0, -0.14, ph - 0.2), 0.11, 0.08, pin, rot=(math.pi / 2, 0, 0), verts=16)
    sphere((0, -0.24, ph - 0.2), 0.16, pin, scale=(1, 0.8, 1), segs=20, rings=12)
    sphere((-0.05, -0.36, ph - 0.15), 0.035, mat('#FFFFFF', rough=0.2, emit=0.4), scale=(1, 0.4, 1))
    for o in list(L._parts):
        o.matrix_world = Matrix.Rotation(math.radians(-3), 4, 'Y') @ o.matrix_world
    _shoot('slip', 360, 450, 0, 0, 0.04, 20_000, draft)


def coin(draft=False):
    """The Xu coin: gold, round, with a square hole, seen a little from the side."""
    _prop_scene(160, 160, draft)
    gold = mat('#FFC93C', rough=0.3, metal=0.35)
    deep = mat('#F0AE2A', rough=0.35, metal=0.35)
    body = R.flat_caps(cyl((0, 0, 0.5), 0.5, 0.12, gold, rot=(math.pi / 2, 0, 0), verts=40))
    bpy.ops.mesh.primitive_cube_add(size=0.26, location=(0, 0, 0.5))
    hole = bpy.context.view_layer.objects.active
    b = body.modifiers.new('hole', 'BOOLEAN')
    b.object = hole
    b.operation = 'DIFFERENCE'
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier='hole')
    bpy.data.objects.remove(hole)
    for sy in (-1, 1):
        torus((0, sy * 0.06, 0.5), 0.43, 0.025, deep, rot=(math.pi / 2, 0, 0), major_segs=40, minor_segs=6)
        for k in range(4):                                 # raised square frame round the hole
            a = k * math.pi / 2
            rbox((0.17 * math.cos(a), sy * 0.065, 0.5 + 0.17 * math.sin(a)),
                 (0.05 if k % 2 == 0 else 0.4, 0.03, 0.4 if k % 2 == 0 else 0.05), deep, bevel=0.012, segs=1)
    _shoot('coin', 160, 160, 8, 22, 0.05, 10_000, draft)


def hourglass(draft=False):
    """Hourglass for an order's time left: wooden ends and posts, two glass bulbs, sand mostly at the top."""
    _prop_scene(150, 200, draft)
    wood = mat('#E8B07E', rough=0.7)
    glass = mat('#E6F7FF', rough=0.05, alpha=0.3)
    sand = mat('#FFC93C', rough=0.8)
    for z in (0.0, 1.5):
        rbox((0, 0, z + 0.06), (0.9, 0.9, 0.12), wood, bevel=0.05, segs=2)
    for k in range(3):
        a = math.pi / 2 + k * 2 * math.pi / 3
        post((0.36 * math.cos(a), 0.36 * math.sin(a), 0.12), 0.045, 1.38, mat('#FF8DBA', rough=0.55))
    for zc, sgn in ((1.08, 1), (0.54, -1)):                 # bulbs, pinched at the waist
        L.drop((0, 0, zc), 0.3, glass, tip=1.5, rot=(0, math.pi if sgn > 0 else 0, 0))
    L.drop((0, 0, 1.14), 0.22, sand, tip=1.2, rot=(0, math.pi, 0))           # sand left at the top
    sphere((0, 0, 0.3), 0.2, sand, scale=(1, 1, 0.55))                        # small heap at the bottom
    cyl((0, 0, 0.6), 0.015, 0.5, sand, verts=6)                               # falling thread
    _shoot('hourglass', 150, 200, 6, 18, 0.05, 12_000, draft)


def curtain(draft=False):
    """Drawn curtain for a stall that is waiting for its next order: two soft pleated panels meeting in the
    middle, tied back a little at the bottom corners, on a wooden rod with round ends."""
    _prop_scene(640, 400, draft)
    cloth = mat('#FFC4D8', rough=0.9)
    hem = mat('#FF9EC0', rough=0.85)
    for side in (-1, 1):
        nx, nz = 96, 12
        width, height = 3.0, 3.0
        bm = bmesh.new()
        grid = []
        for j in range(nz + 1):
            row = []
            t = j / nz                                   # 0 bottom .. 1 top
            for i in range(nx + 1):
                u = i / nx
                x = side * (0.02 + width * u)
                pinch = 0.12 * (1 - t) ** 2 * u          # outer bottom corner pulled in a little
                x -= side * pinch * width * 0.25
                y = -0.07 * math.cos(2 * math.pi * u * 7)
                row.append(bm.verts.new((x, y, height * t)))
            grid.append(row)
        for j in range(nz):
            for i in range(nx):
                f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
                f.smooth = True
        me = bpy.data.meshes.new('curtain')
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new('curtain', me)
        bpy.context.collection.objects.link(o)
        o.modifiers.new('thick', 'SOLIDIFY').thickness = 0.03
        L._register(o, cloth)
        rbox((side * 1.52, -0.08, 0.1), (3.0, 0.06, 0.16), hem, bevel=0.03, segs=2)   # hem band
    cyl((0, -0.1, 3.08), 0.06, 6.4, M['wood'], rot=(0, math.pi / 2, 0), verts=16)     # rod
    for sx in (-1, 1):
        sphere((sx * 3.25, -0.1, 3.08), 0.12, M['wood2'], segs=16, rings=10)
    for i in range(16):                                    # rings on the rod
        x = (-1 if i < 8 else 1) * (0.1 + 0.4 * (i % 8))
        torus((x, -0.1, 3.08), 0.085, 0.018, M['gold'], rot=(0, math.pi / 2, 0), major_segs=14, minor_segs=4)
    _shoot('curtain', 640, 400, 4, 0, 0.03, 40_000, draft)


def awning_strip(stall, draft=False):
    """Tileable awning strip in a stall's colour: 8 units wide = 800 px = 8 whole stripe pairs, so the left
    and right edges match and the strip can repeat sideways."""
    R.scene(800, 220, samples=12 if draft else 48, transparent=True)
    R.sun(energy=2.2, pitch=50, yaw=-25)
    palette()
    y, z = 0.0, 0.0
    awning(-6.0, 6.0, y, z, AWNING[stall], depth=1.5, rise=0.9, stripe=0.5, valance=0.28)
    cam = R.ortho_cam((0, y, z + 0.38), 8.0, pitch=PITCH)
    master = R.render_png(os.path.join(MASTERS, 'awning-%s.png' % stall))
    if not draft:
        R.save_webp(master, os.path.join(OUT, 'awning-%s.webp' % stall), max_bytes=25_000, quality=88)
    return cam


# ---------------------------------------------------------------- parts

def part_backdrop(draft=False):
    if draft:
        return backdrop(scale=0.5, samples=12)
    master = backdrop()
    mean, std, lo = R.calm_stats(master, x=(0.2, 0.8), y=(0.2, 0.8))
    print('ROOMS_CALM centre mean=%.3f std=%.3f min=%.3f' % (mean, std, lo))
    R.save_webp(master, os.path.join(OUT, 'backdrop.webp'), max_bytes=BACKDROP_MAX, quality=92, alpha=False)


def part_band(draft=False):
    master = os.path.join(MASTERS, 'backdrop.png')
    if not os.path.exists(master):
        part_backdrop()
    R.save_webp(master, os.path.join(OUT, 'band.webp'), max_bytes=BAND_MAX, quality=90, rows=(0, BAND_H), alpha=False)


def part_keepers(draft=False):
    for stall in KEEPERS:
        keeper(stall, draft)


def part_props(draft=False):
    crate(draft)
    slip(draft)
    coin(draft)
    hourglass(draft)
    curtain(draft)
    for stall in AWNING:
        awning_strip(stall, draft)


PARTS = {'backdrop': part_backdrop, 'band': part_band, 'keepers': part_keepers, 'props': part_props}
