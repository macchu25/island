"""Island C sample corner: conservatory (breeding lab) + forge yard (metal habitat) + path, grass,
rocky shore, pines, lanterns and props, all with image-texture slots.

  blender -b -P art/blender/island_c/build.py -- [--textures-dir DIR] [--quick] [--no-render]
                                                 [--no-export] [--standins]

  --textures-dir  folder with painted <name>.png textures (default art/gemini/textures); any name
                  missing there falls back to the stand-in in art/blender/island_c/standin/
  --standins      regenerate the procedural stand-in textures first (they are made when missing anyway)
  --quick         half-resolution, low-sample renders (for iteration)
  --site DIR      also copy corner.glb, compare.jpg and the render JPEGs into DIR (the viewer page folder)
  --ffmpeg PATH   ffmpeg binary for the painting crop and compare.jpg (default: the repo's ffmpeg-static)

Writes art/blender/island_c/out/: corner.glb, render_guide.png (canonical guide camera zoomed to the
corner), render_beauty.png (closer 3/4 shot), build-report.json.

Coordinates follow apps/web/src/island/layout.json: Blender x = game x, Blender y = -game z, z up.
Grass at z = 0, habitat floor top 0.03, path top 0.02.
"""
import json
import math
import os
import random
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

import textures as T  # noqa: E402

ROOT = T.ROOT
OUT = os.path.join(HERE, 'out')
LAYOUT = json.load(open(os.path.join(ROOT, 'apps', 'web', 'src', 'island', 'layout.json')))
GUIDE = json.load(open(os.path.join(ROOT, 'art', 'reference', 'island-guide.json')))

MAX_TRIS = 60000
MAX_GLB = 6_000_000
# 16:9 crop of the 1920x1080 painting / guide frame that holds the corner (pixels, top-left origin)
CROP = dict(x=220, y=200, w=928, h=522)
# ground piece: island outline clipped to this box (Blender x/y)
BOX = dict(x0=-27.0, x1=6.5, y0=-9.5, y1=18.5)
WATER_Z = -1.25
PATH_TOP = 0.02
FLOOR_TOP = 0.03
PATH_W = 1.7


def g(name, group='buildings'):
    v = LAYOUT[group][name]
    return dict(x=v['x'], y=-v['z'], r=v['r'])


ISL = LAYOUT['island']
ISL = dict(cx=ISL['cx'], cy=-ISL['cz'], rx=ISL['rx'], ry=ISL['rz'])
LAB = g('breeding')
FORGE = g('metal', 'habitats')
OTHER = {k: g(k) for k in LAYOUT['buildings'] if k != 'breeding'}
OTHER.update({k: g(k, 'habitats') for k in LAYOUT['habitats'] if k != 'metal'})

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    if name in ARGS:
        i = ARGS.index(name)
        if i + 1 < len(ARGS) and not ARGS[i + 1].startswith('--'):
            return ARGS[i + 1]
        return True
    return default


rnd = random.Random(7)
PARTS = []          # every mesh object built (for UVs, joining, counts)
GROUP = {}          # object name -> report group
LIGHTS = []


# ---------------------------------------------------------------- materials

M = {}


def plain(name, color, rough=0.5, metal=0.0, emit=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:                       # pure glow: black base so the nearby point light cannot wash it out
        b.inputs['Base Color'].default_value = (0, 0, 0, 1)
        b.inputs['Roughness'].default_value = 1.0
        b.inputs['Specular IOR Level'].default_value = 0.0
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
        m.use_transparency_overlap = False
    return (m, None)


def make_materials():
    M['grass'] = T.tex_mat('grass')
    M['cobble'] = T.tex_mat('cobblestone')
    M['slabs'] = T.tex_mat('stone-slabs', tint=(0.78, 0.78, 0.82), label='t_slabs')
    M['rock'] = T.tex_mat('rock')
    M['rim'] = T.tex_mat('rock', tint=(0.85, 0.82, 0.78), label='t_rock_rim')
    M['sand'] = T.tex_mat('sandstone')
    M['plinth'] = T.tex_mat('sandstone', tint=(0.5, 0.48, 0.47), label='t_plinth')
    M['brass'] = T.tex_mat('brass', tint=(0.95, 0.78, 0.55), label='t_brass')
    M['brick'] = T.tex_mat('brick')
    M['timber'] = T.tex_mat('timber')
    M['timber_dark'] = T.tex_mat('timber', tint=(0.45, 0.38, 0.34), label='t_timber_dark')
    M['iron'] = T.tex_mat('rock', tint=(0.16, 0.16, 0.17), label='t_iron')
    M['pine'] = T.tex_mat('grass', tint=(0.34, 0.58, 0.46), label='t_pine')
    M['leaf'] = T.tex_mat('grass', tint=(0.55, 0.85, 0.55), label='t_leaf')
    M['bush'] = T.tex_mat('grass', tint=(0.42, 0.62, 0.45), label='t_bush')
    M['trunk'] = T.tex_mat('timber', tint=(0.32, 0.27, 0.24), label='t_trunk')
    M['earth'] = T.tex_mat('rock', tint=(0.55, 0.42, 0.30), label='t_earth')
    M['glass'] = plain('glass', (0.62, 0.55, 0.38), rough=0.05, alpha=0.42)
    M['water'] = plain('water', (0.2, 0.28, 0.32), rough=0.28)
    M['lamp'] = plain('lamp_glow', (1.0, 0.33, 0.02), emit=0.5)
    M['fire'] = plain('fire_glow', (1.0, 0.16, 0.0), emit=0.6)
    M['potion'] = plain('potion_glow', (1.0, 0.55, 0.12), emit=1.2)


# ---------------------------------------------------------------- object helpers

def _active():
    return bpy.context.view_layer.objects.active


def reg(o, mkey, group, smooth=True):
    m, tile = M[mkey]
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = smooth
    o['tile'] = tile or 0.0
    o['mkey'] = mkey
    PARTS.append(o)
    GROUP[o.name] = group
    return o


def mesh(name, verts, faces, mkey, group, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return reg(o, mkey, group, smooth)


def place(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    o.location = loc
    o.rotation_euler = rot
    o.scale = scale
    return o


def box(loc, size, mkey, group, rot=(0, 0, 0), bevel=0.0, segs=1):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = _active()
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        md = o.modifiers.new('bv', 'BEVEL')
        md.width = min(bevel, min(size) * 0.45)
        md.segments = segs
        md.limit_method = 'NONE'
    return reg(o, mkey, group, smooth=bool(bevel and segs > 1))


def cyl(loc, r, depth, mkey, group, verts=16, r_top=None, rot=(0, 0, 0), caps=True, smooth=True):
    if r_top is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot,
                                            end_fill_type='NGON' if caps else 'NOTHING')
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r_top, depth=depth, location=loc,
                                        rotation=rot, end_fill_type='NGON' if caps else 'NOTHING')
    o = reg(_active(), mkey, group, smooth)
    if caps and smooth:
        for p in o.data.polygons:      # flat caps, smooth sides
            if abs(p.normal.z) > 0.9 and r_top is None:
                p.use_smooth = False
    return o


def sphere(loc, r, mkey, group, segs=16, rings=8, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=r, location=loc, rotation=rot)
    o = _active()
    o.scale = scale
    return reg(o, mkey, group)


def torus(loc, R, r, mkey, group, rot=(0, 0, 0), maj=24, mn=6, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=maj, minor_segments=mn,
                                     location=loc, rotation=rot)
    o = _active()
    o.scale = scale
    return reg(o, mkey, group)


def cut_below(o, z=0.0, axis=2):
    """Bisect an object's mesh in local coordinates, keeping the part where co[axis] >= z."""
    no = [0, 0, 0]
    no[axis] = 1
    co = [0, 0, 0]
    co[axis] = z
    bm = bmesh.new()
    bm.from_mesh(o.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_inner=True)
    bm.to_mesh(o.data)
    bm.free()
    return o


def sweep(pts, normals, w, t, mkey, group, name='sweep'):
    """Square-section bar along pts. normals: outward direction per point (bar thickness along it)."""
    verts, faces = [], []
    n = len(pts)
    for i in range(n):
        p = Vector(pts[i])
        tan = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        nn = Vector(normals[i]).normalized()
        side = tan.cross(nn).normalized()
        for a, b in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
            verts.append(p + side * (a * w / 2) + nn * (b * t))
    for i in range(n - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    faces.append((3, 2, 1, 0))
    faces.append(((n - 1) * 4, (n - 1) * 4 + 1, (n - 1) * 4 + 2, (n - 1) * 4 + 3))
    return mesh(name, verts, faces, mkey, group, smooth=False)


def lumpy(o, amount, scale, seed):
    """Displace vertices along their direction from the centre with 3D noise (rocks, pines)."""
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in o.data.vertices:
        d = v.co.normalized() if v.co.length > 1e-6 else Vector((0, 0, 1))
        k = noise.noise(v.co * scale + off)
        v.co += d * (k * amount)
    o.data.update()
    return o


# ---------------------------------------------------------------- terrain

def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def outline_r(th):
    """Same organic outline factor as art/blender/island.py so the corner matches the full island."""
    return (1.015 + 0.04 * math.sin(3 * th + 0.7) + 0.028 * math.sin(5 * th + 2.1)
            + 0.016 * math.sin(8 * th + 0.4))


def island_f(x, y):
    dx = (x - ISL['cx']) / ISL['rx']
    dy = (y - ISL['cy']) / ISL['ry']
    return math.hypot(dx, dy) / outline_r(math.atan2(dy, dx))


def outline_pt(th, f=1.0):
    k = outline_r(th) * f
    return ISL['cx'] + ISL['rx'] * k * math.cos(th), ISL['cy'] + ISL['ry'] * k * math.sin(th)


SEGS = []


def path_dist(x, y):
    best = 1e9
    for ax, ay, bx, by in SEGS:
        vx, vy = bx - ax, by - ay
        wx, wy = x - ax, y - ay
        L2 = vx * vx + vy * vy
        t = 0.0 if L2 == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / L2))
        best = min(best, math.hypot(wx - t * vx, wy - t * vy))
    return best


def plot_gap(x, y):
    plots = [LAB, FORGE] + list(OTHER.values())
    return min(math.hypot(x - p['x'], y - p['y']) - p['r'] for p in plots)


def ground_h(x, y):
    """Grass height: 0 on plots and paths, gentle swells elsewhere, a lip near the shore."""
    m = min(smoothstep(0.6, 2.4, plot_gap(x, y)), smoothstep(0.9, 2.2, path_dist(x, y)))
    f = island_f(x, y)
    h = 0.22 * noise.noise(Vector((x * 0.18, y * 0.18, 0.4))) + 0.12
    h += 0.6 * math.exp(-((x + 16.5) ** 2 + (y - 5.0) ** 2) / 9.0)       # pine knoll left of the forge
    h *= m
    h *= smoothstep(1.02, 0.9, f)
    return max(h, 0.0)


def chaikin(pts, n=3):
    for _ in range(n):
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        out.append(pts[-1])
        pts = out
    return pts


def resample(pts, step=0.35):
    out = [pts[0]]
    acc = 0.0
    for a, b in zip(pts, pts[1:]):
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        acc += d
        while acc >= step:
            acc -= step
            t = 1 - acc / d if d else 1
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    if math.hypot(out[-1][0] - pts[-1][0], out[-1][1] - pts[-1][1]) > step * 0.3:
        out.append(pts[-1])
    return out


def c(p):
    return (p['x'], p['y'])


ROUTES = [
    [c(LAB), (-6.0, 1.0), c(FORGE)],                                 # lab <-> forge (the hero path)
    [c(LAB), (0.0, 5.6), (-2.0, 7.4), c(OTHER['crystal'])],          # lab -> fork -> crystal garden
    [c(LAB), (0.0, 5.6), (0.0, 12.0)],                               # lab -> fork -> gas hill
    [c(LAB), (-3.9, -3.4), c(OTHER['extractor'])],                   # lab -> extractor
    [c(LAB), (0.0, -8.5)],                                           # lab -> market
    [c(LAB), (6.0, 1.0), (9.0, 1.6)],                                # lab -> quarry
    [c(FORGE), c(OTHER['dock'])],                                    # forge -> dock
    [(0.0, 5.6), (2.0, 7.4), c(OTHER['spring'])],                    # fork -> spring
]


def plan_paths():
    runs = []
    for r in ROUTES:
        pts = resample(chaikin(r))
        for a, b in zip(pts, pts[1:]):
            SEGS.append((a[0], a[1], b[0], b[1]))
        runs.append(pts)
    return runs


def inside_plot(x, y, pad=0.0):
    for p in [LAB, FORGE] + list(OTHER.values()):
        if math.hypot(x - p['x'], y - p['y']) < p['r'] + pad:
            return p
    return None


def in_box(x, y, pad=0.0):
    return BOX['x0'] + pad <= x <= BOX['x1'] - pad and BOX['y0'] + pad <= y <= BOX['y1'] - pad


def build_ground():
    """Regular grid clipped to the island outline: vertices outside the outline snap onto it and drop
    under the water, so the edge becomes a short bank that the shore boulders cover."""
    step = 0.55
    nx = int((BOX['x1'] - BOX['x0']) / step) + 1
    ny = int((BOX['y1'] - BOX['y0']) / step) + 1
    sx = (BOX['x1'] - BOX['x0']) / (nx - 1)
    sy = (BOX['y1'] - BOX['y0']) / (ny - 1)
    verts, outside = [], []
    for j in range(ny):
        for i in range(nx):
            x = BOX['x0'] + i * sx
            y = BOX['y0'] + j * sy
            f = island_f(x, y)
            if f > 1.0:
                th = math.atan2((y - ISL['cy']) / ISL['ry'], (x - ISL['cx']) / ISL['rx'])
                ox, oy = outline_pt(th, 1.04)
                verts.append((ox, oy, WATER_Z - 0.4))
                outside.append(True)
            else:
                z = ground_h(x, y)
                if f > 0.955:
                    z = z * smoothstep(1.0, 0.955, f) + (WATER_Z - 0.1) * smoothstep(0.955, 1.0, f)
                verts.append((x, y, z))
                outside.append(False)
    faces = []
    for j in range(ny - 1):
        for i in range(nx - 1):
            a = j * nx + i
            q = (a, a + 1, a + nx + 1, a + nx)
            if all(outside[k] for k in q):
                continue
            faces.append(q)
    o = mesh('ground', verts, faces, 'grass', 'ground')
    # cut-edge skirts on the box sides that lie inside the island (diorama slice)
    sk_v, sk_f = [], []
    for side in ('x1', 'y0'):
        idx = [j * nx + (nx - 1) for j in range(ny)] if side == 'x1' else [i for i in range(nx)]
        for a, b in zip(idx, idx[1:]):
            if outside[a] and outside[b]:
                continue
            va, vb = Vector(verts[a]), Vector(verts[b])
            base = len(sk_v)
            sk_v += [va, vb, Vector((vb.x, vb.y, WATER_Z - 0.6)), Vector((va.x, va.y, WATER_Z - 0.6))]
            sk_f.append((base, base + 1, base + 2, base + 3) if side == 'y0' else (base + 1, base, base + 3, base + 2))
    mesh('ground_skirt', sk_v, sk_f, 'earth', 'ground', smooth=False)
    return o


def build_water():
    verts, faces = [], []
    n = 72
    verts.append((-11.0, 4.0, WATER_Z))
    for k in range(n):
        a = 2 * math.pi * k / n
        verts.append((-11.0 + 30 * math.cos(a), 4.0 + 26 * math.sin(a), WATER_Z))
    for k in range(n):
        faces.append((0, 1 + k, 1 + (k + 1) % n))
    o = mesh('water', verts, faces, 'water', 'water', smooth=False)
    o.visible_shadow = False
    return o


def build_paths(runs):
    """Cobblestone ribbons with an uneven edge, cut where they enter a plot; loose edge stones."""
    for ri, pts in enumerate(runs):
        piece = []
        pieces = []
        for q in pts:
            p = inside_plot(q[0], q[1], -0.15)
            inside = p is not None and (p is FORGE or p in OTHER.values() or p is LAB)
            if p is LAB:
                inside = math.hypot(q[0] - LAB['x'], q[1] - LAB['y']) < LAB['r'] + 0.2
            if inside or not in_box(q[0], q[1], 0.4):
                if len(piece) > 1:
                    pieces.append(piece)
                piece = []
            else:
                piece.append(q)
        if len(piece) > 1:
            pieces.append(piece)
        for pc in pieces:
            verts, faces = [], []
            n = len(pc)
            for i, q in enumerate(pc):
                a = pc[max(i - 1, 0)]
                b = pc[min(i + 1, n - 1)]
                tx, ty = b[0] - a[0], b[1] - a[1]
                d = math.hypot(tx, ty) or 1
                nx_, ny_ = -ty / d, tx / d
                wl = PATH_W / 2 * (1 + 0.16 * noise.noise(Vector((q[0] * 0.9, q[1] * 0.9, 1.3 + ri))))
                wr = PATH_W / 2 * (1 + 0.16 * noise.noise(Vector((q[0] * 0.9, q[1] * 0.9, 7.1 + ri))))
                z = PATH_TOP + 0.0015 * ri
                # three verts across (centre slightly crowned)
                verts.append((q[0] + nx_ * wl, q[1] + ny_ * wl, z - 0.008))
                verts.append((q[0], q[1], z + 0.012))
                verts.append((q[0] - nx_ * wr, q[1] - ny_ * wr, z - 0.008))
            for i in range(n - 1):
                a = i * 3
                faces.append((a + 1, a + 4, a + 3, a))
                faces.append((a + 2, a + 5, a + 4, a + 1))
            mesh('path', verts, faces, 'cobble', 'path')
            # loose stones along the edges break the straight ribbon outline
            for i in range(0, n, 2):
                if rnd.random() < 0.45:
                    continue
                q = pc[i]
                a = pc[max(i - 1, 0)]
                b = pc[min(i + 1, n - 1)]
                tx, ty = b[0] - a[0], b[1] - a[1]
                d = math.hypot(tx, ty) or 1
                side = rnd.choice((-1, 1))
                off = PATH_W / 2 + rnd.uniform(-0.05, 0.25)
                x = q[0] + side * (-ty / d) * off
                y = q[1] + side * (tx / d) * off
                if inside_plot(x, y, 0.1) or not in_box(x, y, 0.3):
                    continue
                s = rnd.uniform(0.13, 0.22)
                o = sphere((x, y, 0.0), s, 'cobble', 'path', segs=7, rings=4,
                           scale=(rnd.uniform(1.0, 1.4), 1.0, 0.35), rot=(0, 0, rnd.uniform(0, 3.14)))
                lumpy(o, 0.03, 4.0, i + ri * 31)


def apron(cx, cy, r_in, width, amp, seed, z):
    """Cobblestone ring around a plot whose outer edge wanders (some places almost no stones)."""
    n = 96
    verts, faces = [], []
    for k in range(n):
        a = 2 * math.pi * k / n
        w = width + amp * noise.noise(Vector((math.cos(a) * 1.6, math.sin(a) * 1.6, seed)))
        w = max(w, 0.12)
        ca, sa = math.cos(a), math.sin(a)
        verts.append((cx + r_in * ca, cy + r_in * sa, z))
        verts.append((cx + (r_in + w) * ca, cy + (r_in + w) * sa, z - 0.006))
    for k in range(n):
        a, b = 2 * k, 2 * ((k + 1) % n)
        faces.append((a, a + 1, b + 1, b))
    mesh('apron', verts, faces, 'cobble', 'path', smooth=False)


# ---------------------------------------------------------------- conservatory (breeding lab)

def build_conservatory():
    x0, y0 = LAB['x'], LAB['y']
    G = 'conservatory'
    # stepped round plinth (3 tiers) + front staircase toward the camera (-y)
    tiers = [(3.3, 0.0, 0.2), (3.0, 0.2, 0.2), (2.7, 0.4, 0.22)]
    for r, z, h in tiers:
        o = cyl((x0, y0, z + h / 2), r, h, 'plinth', G, verts=48)
        bv = o.modifiers.new('bv', 'BEVEL')
        bv.width = 0.03
        bv.segments = 1
        bv.limit_method = 'ANGLE'
    top = 0.62
    for k in range(3):
        d = 3.3 + 0.32 * (2 - k)
        box((x0, y0 - d + 0.3, 0.1 + 0.2 * k), (1.7, 0.6, 0.2), 'plinth', G)
    for side in (-1, 1):                     # low cheek walls of the stairs
        box((x0 + side * 0.95, y0 - 3.55, 0.3), (0.22, 1.1, 0.6), 'plinth', G, bevel=0.03)
        sphere((x0 + side * 0.95, y0 - 3.95, 0.68), 0.12, 'brass', G, segs=10, rings=6)
    # base course of the glass drum
    R = 2.4
    o = cyl((x0, y0, top + 0.2), R + 0.08, 0.4, 'sand', G, verts=40)
    zb = top + 0.4                              # glass starts here
    zt = zb + 1.75                              # drum top
    # glass drum (open cylinder) and glass dome
    gl = cyl((x0, y0, (zb + zt) / 2), R, zt - zb, 'glass', G, verts=32, caps=False)
    gl.visible_shadow = False
    H = 2.55
    dome = sphere((x0, y0, zt), R, 'glass', G, segs=32, rings=12, scale=(1, 1, H / R))
    cut_below(dome, 0.0)
    dome.visible_shadow = False
    # brass frame: mullions, rails, cornice
    nm = 24
    for k in range(nm):
        a = 2 * math.pi * (k + 0.5) / nm
        mx, my = x0 + (R + 0.02) * math.cos(a), y0 + (R + 0.02) * math.sin(a)
        if abs(a - 1.5 * math.pi) < 0.2:
            continue                                   # the door replaces the front mullion
        box((mx, my, (zb + zt) / 2), (0.06, 0.06, zt - zb), 'brass', G, rot=(0, 0, a))
    for z, rr, mn in ((zb + 0.02, 0.05, 4), (zb + 0.6, 0.025, 4), (zb + 1.2, 0.03, 4), (zt, 0.08, 6)):
        torus((x0, y0, z), R + 0.03, rr, 'brass', G, maj=48, mn=mn)
    torus((x0, y0, zt + 0.12), R - 0.05, 0.05, 'brass', G, maj=48, mn=4)
    # dome ribs (meridians) and two latitude rings
    for k in range(nm):
        a = 2 * math.pi * k / nm
        pts, nrm = [], []
        for i in range(13):
            th = math.radians(90 * i / 13)
            px = R * math.cos(th)
            pz = H * math.sin(th)
            pts.append((x0 + px * math.cos(a), y0 + px * math.sin(a), zt + pz))
            # ellipse normal
            nx_, nz_ = math.cos(th) / R, math.sin(th) / H
            nrm.append((nx_ * math.cos(a), nx_ * math.sin(a), nz_))
        sweep(pts, nrm, 0.06 if k % 2 else 0.08, 0.05, 'brass', G, 'rib')
    for th_deg in (22, 44, 64):
        th = math.radians(th_deg)
        torus((x0, y0, zt + H * math.sin(th)), R * math.cos(th) + 0.01, 0.035, 'brass', G, maj=40, mn=4)
    # roof lantern + finial
    ztop = zt + H
    cyl((x0, y0, ztop - 0.05), 0.42, 0.14, 'brass', G, verts=20)
    cyl((x0, y0, ztop + 0.18), 0.3, 0.32, 'glass', G, verts=12, caps=False).visible_shadow = False
    for k in range(6):
        a = 2 * math.pi * k / 6
        box((x0 + 0.3 * math.cos(a), y0 + 0.3 * math.sin(a), ztop + 0.18), (0.04, 0.04, 0.32), 'brass', G)
    sphere((x0, y0, ztop + 0.36), 0.34, 'brass', G, segs=16, rings=6, scale=(1, 1, 0.55))
    sphere((x0, y0, ztop + 0.55), 0.11, 'brass', G, segs=10, rings=6)
    cyl((x0, y0, ztop + 0.85), 0.045, 0.6, 'brass', G, verts=8, r_top=0.0)
    # front door: arched timber frame with glazed leaves, facing the stairs (-y)
    dy = y0 - R - 0.02
    for side in (-1, 1):
        box((x0 + side * 0.55, dy, zb + 0.6), (0.12, 0.16, 1.2), 'timber_dark', G)
    o = torus((0, 0, 0), 0.55, 0.07, 'timber_dark', G, maj=16, mn=4)
    cut_below(o, 0.0, axis=1)                   # half ring; local +y becomes up after the x rotation
    place(o, (x0, dy, zb + 1.2), rot=(math.pi / 2, 0, 0))
    box((x0, dy - 0.02, zb + 0.6), (1.0, 0.05, 1.2), 'glass', G).visible_shadow = False
    box((x0, dy - 0.03, zb + 0.6), (0.05, 0.06, 1.2), 'timber_dark', G)
    box((x0, dy - 0.03, zb + 0.75), (1.0, 0.06, 0.05), 'timber_dark', G)
    # interior: sandstone floor, brass alembic with a glowing flask, potted plants
    cyl((x0, y0, top + 0.41), R - 0.05, 0.02, 'sand', G, verts=32)
    cyl((x0, y0, zb + 0.25), 0.55, 0.5, 'brass', G, verts=20, r_top=0.4)
    sphere((x0, y0, zb + 0.62), 0.26, 'potion', G, segs=12, rings=6)
    torus((x0, y0, zb + 0.5), 0.5, 0.06, 'brass', G, maj=20, mn=4)
    for k in range(7):
        a = 2 * math.pi * k / 7 + 0.3
        px, py = x0 + 1.55 * math.cos(a), y0 + 1.55 * math.sin(a)
        if py < y0 - 1.2 and abs(px - x0) < 0.8:
            continue                                   # keep the doorway clear
        cyl((px, py, zb + 0.15), 0.22, 0.3, 'brick', G, verts=10, r_top=0.26)
        o = sphere((px, py, zb + 0.75), 0.5, 'leaf', G, segs=10, rings=6, scale=(1, 1, 1.3))
        lumpy(o, 0.12, 3.0, k)
    # warm light inside
    light('lab_inner', (x0, y0, zb + 1.6), 260, (1.0, 0.72, 0.42), 0.6)


# ---------------------------------------------------------------- forge yard (metal habitat)

def build_forge():
    x0, y0, r = FORGE['x'], FORGE['y'], FORGE['r']
    G = 'forge'
    # open slab floor (radius from the guide)
    cyl((x0, y0, FLOOR_TOP / 2), r, FLOOR_TOP, 'slabs', G, verts=64, smooth=False)
    # low rim wall of irregular blocks, gaps where the paths come in
    gaps = [math.atan2(LAB['y'] - y0, LAB['x'] - x0),
            math.atan2(OTHER['dock']['y'] - y0, OTHER['dock']['x'] - x0)]
    rr = r + 0.3
    circ = 2 * math.pi * rr
    nb = int(circ / 0.7)
    for k in range(nb):
        a = 2 * math.pi * (k + rnd.uniform(-0.08, 0.08)) / nb
        if any(abs((a - gp + math.pi) % (2 * math.pi) - math.pi) < 0.17 for gp in gaps):
            continue
        L = circ / nb * rnd.uniform(0.93, 1.0)
        h = rnd.uniform(0.24, 0.32)
        w = rnd.uniform(0.56, 0.64)
        o = box((x0 + rr * math.cos(a), y0 + rr * math.sin(a), h / 2 - 0.02), (w, L, h), 'rim', G,
                rot=(0, 0, a + rnd.uniform(-0.03, 0.03)), bevel=0.06, segs=2)
    # furnace: brick beehive on the rim, back-left, mouth toward the yard
    fa = math.radians(148)
    fx, fy = x0 + (r + 0.95) * math.cos(fa), y0 + (r + 0.95) * math.sin(fa)
    face = math.atan2(y0 - fy, x0 - fx) - 0.35      # turn the mouth a little toward the camera
    FR, FH = 1.08, 2.3
    o = sphere((0, 0, 0), FR, 'brick', G, segs=24, rings=12)
    cut_below(o, 0.0)
    for v in o.data.vertices:                         # beehive profile: fuller shoulders, gentle point
        t = v.co.z / FR
        v.co.z = FH * (t ** 0.9) if t > 0 else 0.0
        k = (1.0 + 0.06 * math.sin(t * math.pi)) * (1 - 0.22 * t)
        v.co.x *= k
        v.co.y *= k
    o.data.update()
    place(o, (fx, fy, 0.18))
    cyl((fx, fy, 0.11), FR + 0.12, 0.22, 'rock', G, verts=24)               # stone footing
    dvec = Vector((math.cos(face), math.sin(face), 0))
    mouth = Vector((fx, fy, 0)) + dvec * (FR - 0.05)
    # arch frame (sandstone voussoir ring) and glowing interior
    o = torus((0, 0, 0), 0.48, 0.1, 'sand', G, maj=16, mn=5)
    cut_below(o, -0.05, axis=1)
    place(o, (mouth.x, mouth.y, 0.48), rot=(math.pi / 2, 0, face + math.pi / 2))
    for side in (-1, 1):
        sv = Vector((-dvec.y, dvec.x, 0)) * (0.48 * side)
        cyl((mouth.x + sv.x, mouth.y + sv.y, 0.33), 0.1, 0.32, 'sand', G, verts=8)
    o = sphere((mouth.x - dvec.x * 0.12, mouth.y - dvec.y * 0.12, 0.5), 0.46, 'fire', G, segs=12, rings=8,
               scale=(0.55, 0.55, 0.8))
    o.rotation_euler = (0, 0, face)
    # chimney pipe with a collar and rain cap
    cx_, cy_ = fx - dvec.x * 0.2, fy - dvec.y * 0.2
    cyl((cx_, cy_, 0.18 + FH + 0.25), 0.2, 1.0, 'iron', G, verts=12)
    torus((cx_, cy_, 0.18 + FH - 0.05), 0.24, 0.06, 'iron', G, maj=12, mn=4)
    cyl((cx_, cy_, 0.18 + FH + 0.85), 0.34, 0.22, 'iron', G, verts=12, r_top=0.08)
    light('furnace', (mouth.x + dvec.x * 0.9, mouth.y + dvec.y * 0.9, 0.6), 220, (1.0, 0.45, 0.12), 0.3)
    # coal bin + bellows next to the furnace
    bx, by = fx + 1.35 * math.cos(fa - 1.2), fy + 1.35 * math.sin(fa - 1.2)
    box((bx, by, 0.22), (0.7, 0.5, 0.44), 'timber_dark', G, rot=(0, 0, fa), bevel=0.03)
    o = sphere((bx, by, 0.44), 0.3, 'iron', G, segs=8, rings=4, scale=(1.0, 0.7, 0.25))
    lumpy(o, 0.06, 6, 3)
    # anvil on a stump, outside the rim (left)
    aa = math.radians(196)
    ax, ay = x0 + (r + 1.25) * math.cos(aa), y0 + (r + 1.25) * math.sin(aa)
    rot = aa + math.pi / 2
    cyl((ax, ay, 0.22), 0.3, 0.44, 'trunk', G, verts=12)
    box((ax, ay, 0.52), (0.42, 0.26, 0.16), 'iron', G, rot=(0, 0, rot), bevel=0.03)
    box((ax, ay, 0.66), (0.22, 0.18, 0.14), 'iron', G, rot=(0, 0, rot))
    box((ax, ay, 0.8), (0.7, 0.26, 0.16), 'iron', G, rot=(0, 0, rot), bevel=0.04, segs=2)
    hv = Vector((math.cos(rot), math.sin(rot), 0))
    cyl((ax + hv.x * 0.48, ay + hv.y * 0.48, 0.83), 0.11, 0.3, 'iron', G, verts=10, r_top=0.0,
        rot=(0, math.pi / 2, rot))
    # tool rack / crates / barrels around the outside of the rim
    stack = [(214, 1.1, 0.0), (224, 1.35, 0.0), (219, 1.2, 0.62)]
    for ang, d, z in stack:
        a = math.radians(ang)
        crate((x0 + (r + d) * math.cos(a), y0 + (r + d) * math.sin(a), z), 0.6, a, G)
    for ang, d in ((120, 1.25), (127, 1.75), (110, 1.85)):
        a = math.radians(ang)
        barrel((x0 + (r + d) * math.cos(a), y0 + (r + d) * math.sin(a)), G)
    # ingots on a pallet near the anvil
    a = math.radians(178)
    px, py = x0 + (r + 1.0) * math.cos(a), y0 + (r + 1.0) * math.sin(a)
    box((px, py, 0.06), (0.8, 0.6, 0.12), 'timber', G, rot=(0, 0, a))
    for k, (dx, dz) in enumerate(((-0.2, 0.2), (0.2, 0.2), (0.0, 0.34))):
        box((px + dx * math.cos(a + 1.57), py + dx * math.sin(a + 1.57), dz), (0.36, 0.18, 0.12), 'brass', G,
            rot=(0, 0, a), bevel=0.03)


def crate(loc, s, yaw, G):
    x, y, z = loc
    box((x, y, z + s / 2), (s, s, s), 'timber', G, rot=(0, 0, yaw), bevel=0.04)
    for d in (-1, 1):   # dark corner battens on the faces
        box((x, y, z + s / 2), (s + 0.02, s * 0.12, s + 0.02), 'timber_dark', G, rot=(0, 0, yaw + d * 0.0))
    box((x, y, z + s / 2), (s * 0.12, s + 0.02, s + 0.02), 'timber_dark', G, rot=(0, 0, yaw))


def barrel(xy, G, h=0.8, r=0.3):
    x, y = xy
    o = cyl((x, y, h / 2), r, h, 'timber', G, verts=14)
    for v in o.data.vertices:
        t = v.co.z / (h / 2)
        k = 1 + 0.14 * (1 - t * t)
        v.co.x *= k
        v.co.y *= k
    o.data.update()
    for z in (0.15, h - 0.15):
        torus((x, y, z), r * 1.1, 0.025, 'iron', G, maj=14, mn=3)


# ---------------------------------------------------------------- props

def pine(x, y, s, seed):
    G = 'pines'
    z0 = ground_h(x, y)
    rr = random.Random(seed)
    trunk_h = 0.7 * s
    cyl((x, y, z0 + trunk_h / 2), 0.16 * s, trunk_h + 0.1, 'trunk', G, verts=8, r_top=0.11 * s)
    tiers = 8
    H = 4.9 * s
    for t in range(tiers):
        u = t / (tiers - 1)
        rb = (1.05 - 0.8 * u) * s                  # bottom radius of this tier
        zb = z0 + trunk_h * 0.7 + u * (H - trunk_h - 0.9 * s)
        th = (1.0 - 0.3 * u) * s                   # tier height
        k = 10
        verts = [(0, 0, th)]
        mid = []
        for i in range(2 * k):
            a = math.pi * i / k + rr.uniform(-0.08, 0.08)
            tip = i % 2 == 0
            rad = rb * (1.0 if tip else 0.74) * rr.uniform(0.9, 1.08)
            zz = (-0.2 * s if tip else 0.04 * s) + rr.uniform(-0.06, 0.06) * s
            mid.append((0.55 * rad * math.cos(a), 0.55 * rad * math.sin(a), th * 0.5))
            verts.append((rad * math.cos(a), rad * math.sin(a), zz))
        verts += mid
        verts.append((0, 0, 0.12 * s))              # underside centre
        faces = []
        n = 2 * k
        o_outer, o_mid, o_bot = 1, 1 + n, 1 + 2 * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((0, o_mid + i, o_mid + j))
            faces.append((o_mid + i, o_outer + i, o_outer + j, o_mid + j))
            faces.append((o_bot, o_outer + j, o_outer + i))
        o = mesh('pine', verts, faces, 'pine', G)
        place(o, (x, y, zb), rot=(rr.uniform(-0.05, 0.05), rr.uniform(-0.05, 0.05), rr.uniform(0, 6.3)))
    # tip
    cyl((x, y, z0 + H + 0.1 * s), 0.18 * s, 0.6 * s, 'pine', G, verts=6, r_top=0.0)


def lantern(x, y, seed, h=2.3, face=None):
    G = 'lanterns'
    z0 = ground_h(x, y)
    cyl((x, y, z0 + 0.08), 0.17, 0.16, 'rock', G, verts=8)
    # timber gallows post: the lantern hangs from an arm, as in the painting
    yaw = random.Random(seed).uniform(0, 6.3) if face is None else face
    ax, ay = math.cos(yaw), math.sin(yaw)
    box((x, y, z0 + h / 2), (0.16, 0.16, h), 'timber_dark', G, bevel=0.02)
    box((x + ax * 0.28, y + ay * 0.28, z0 + h - 0.12), (0.7, 0.1, 0.1), 'timber_dark', G, rot=(0, 0, yaw))
    box((x + ax * 0.12, y + ay * 0.12, z0 + h - 0.3), (0.32, 0.07, 0.07), 'timber_dark', G,
        rot=(0, -0.75, yaw))                                  # diagonal brace
    lx, ly = x + ax * 0.52, y + ay * 0.52
    cyl((lx, ly, z0 + h - 0.27), 0.015, 0.2, 'iron', G, verts=4)                 # chain
    zc = z0 + h - 0.6
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        box((lx + dx * 0.11, ly + dy * 0.11, zc), (0.03, 0.03, 0.34), 'iron', G)
    box((lx, ly, zc), (0.19, 0.19, 0.3), 'lamp', G)
    box((lx, ly, zc - 0.18), (0.27, 0.27, 0.04), 'iron', G)
    cyl((lx, ly, zc + 0.26), 0.22, 0.18, 'iron', G, verts=4, r_top=0.03, rot=(0, 0, math.pi / 4))
    light('lantern_%d' % seed, (lx, ly, zc - 0.25), 70, (1.0, 0.58, 0.26), 0.12)


def boulder(x, y, s, seed, mkey='rock', G='boulders', z=None, sub=2, flat=0.7):
    z = ground_h(x, y) if z is None else z
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=s, location=(0, 0, 0))
    o = reg(_active(), mkey, G)
    lumpy(o, 0.22 * s, 1.4 / s, seed)
    lumpy(o, 0.07 * s, 4.0 / s, seed + 50)
    rr = random.Random(seed)
    place(o, (x, y, z + s * 0.12), rot=(0, 0, rr.uniform(0, 6.3)), scale=(rr.uniform(1.0, 1.35), 1.0, flat))
    return o


def build_shore():
    """Rounded rocks along the island outline wherever it crosses the corner box."""
    G = 'shore'
    n = 360
    last = None
    seed = 100
    for k in range(n):
        th = 2 * math.pi * k / n
        x, y = outline_pt(th, 0.995)
        if not in_box(x, y, -0.3):
            last = None
            continue
        if last and math.hypot(x - last[0], y - last[1]) < rnd.uniform(0.6, 0.95):
            continue
        last = (x, y)
        seed += 1
        rr = random.Random(seed)
        s = rr.choice((0.35, 0.45, 0.55, 0.65, 0.8)) * rr.uniform(0.9, 1.1)
        boulder(x + rr.uniform(-0.15, 0.15), y + rr.uniform(-0.15, 0.15), s, seed, G=G,
                z=-0.55 + rr.uniform(-0.1, 0.15), flat=rr.uniform(0.85, 1.15))
        if rr.random() < 0.3:
            continue
        x2, y2 = outline_pt(th + rr.uniform(-0.012, 0.012), 1.045)
        boulder(x2, y2, s * rr.uniform(0.75, 1.0), seed + 500, G=G, z=WATER_Z + 0.05, sub=1,
                flat=rr.uniform(0.8, 1.0))


def bush(x, y, s, seed):
    o = sphere((x, y, ground_h(x, y) + s * 0.35), s, 'bush', 'props', segs=10, rings=6,
               scale=(1.15, 1.0, 0.75))
    lumpy(o, 0.25 * s, 2.2 / s, seed)
    return o


def tufts(n):
    """Small low grass tufts scattered over open grass (break up the flat ground at close range)."""
    G = 'props'
    rr = random.Random(77)
    placed = 0
    while placed < n:
        x = rr.uniform(BOX['x0'] + 1, BOX['x1'] - 0.5)
        y = rr.uniform(BOX['y0'] + 0.5, BOX['y1'] - 1)
        if island_f(x, y) > 0.93 or inside_plot(x, y, 0.9) or path_dist(x, y) < 1.3:
            continue
        s = rr.uniform(0.12, 0.22)
        o = cyl((x, y, ground_h(x, y) + s * 0.5), s, s * 1.3, 'bush', G, verts=5, r_top=0.0,
                rot=(rr.uniform(-0.2, 0.2), rr.uniform(-0.2, 0.2), rr.uniform(0, 6.3)), caps=False)
        placed += 1


def build_props():
    # cobble aprons around the two plots (the painting surrounds both with loose cobbles)
    apron(FORGE['x'], FORGE['y'], FORGE['r'] + 0.5, 0.75, 0.6, 1.0, PATH_TOP + 0.013)
    apron(LAB['x'], LAB['y'], 3.25, 0.7, 0.55, 4.0, PATH_TOP + 0.014)
    for i, (x, y, s) in enumerate([(-19.2, -3.6, 0.5), (-15.0, -6.6, 0.55), (-12.0, -7.2, 0.4),
                                   (-4.6, -5.6, 0.45), (-2.2, 4.4, 0.35), (-8.6, 7.6, 0.5),
                                   (-20.0, 5.2, 0.45), (-14.2, 12.4, 0.55), (2.8, 4.2, 0.4)]):
        bush(x, y, s, 400 + i)
    # pines: the cluster between the forge and the left shore
    for i, (x, y, s) in enumerate([(-17.4, -1.6, 0.95), (-18.6, 2.6, 1.15), (-16.9, 6.4, 1.05),
                                   (-15.2, 9.6, 1.2), (-19.0, 8.6, 0.85), (-13.6, -5.4, 0.8)]):
        pine(x, y, s, 300 + i)
    # lanterns: along the hero path and at the forge gate
    for i, (x, y, f) in enumerate([(-5.4, 2.3, 200), (-6.4, -0.6, 160), (-3.6, -3.2, 120), (-16.3, -1.2, 20)]):
        lantern(x, y, i, face=math.radians(f))
    # boulders on the grass
    for i, (x, y, s) in enumerate([(-4.2, 4.0, 0.45), (-3.6, 4.6, 0.3), (-8.0, -4.6, 0.55),
                                   (-7.4, -5.1, 0.32), (3.6, -3.6, 0.4), (-18.2, -5.6, 0.7)]):
        boulder(x, y, s, 200 + i)
    # loose stones in the grass
    rr = random.Random(55)
    k = 0
    while k < 26:
        x, y = rr.uniform(-19, 4), rr.uniform(-8, 12)
        if island_f(x, y) > 0.92 or inside_plot(x, y, 0.8) or path_dist(x, y) < 1.0:
            continue
        boulder(x, y, rr.uniform(0.08, 0.18), 600 + k, sub=1, flat=0.6)
        k += 1
    # more crates and a barrel stack left of the forge (the painting's supply corner)
    for (x, y, z, yaw) in ((-17.0, 0.9, 0.0, 0.2), (-16.5, 0.2, 0.0, 0.5), (-16.8, 0.6, 0.55, 0.3)):
        crate((x, y, ground_h(x, y) + z), 0.55, yaw, 'props')
    # barrels and crates by the lab path
    barrel((-3.9, 3.0), 'props')
    crate((-3.2, 2.6, ground_h(-3.2, 2.6)), 0.5, 0.4, 'props')
    crate((-9.8, -4.2, ground_h(-9.8, -4.2)), 0.55, 0.9, 'props')
    barrel((-10.6, -4.6), 'props')


# ---------------------------------------------------------------- lights, UVs, join

def light(name, loc, watts, color, radius):
    ld = bpy.data.lights.new(name, 'POINT')
    ld.energy = watts
    ld.color = color
    ld.shadow_soft_size = radius
    o = bpy.data.objects.new(name, ld)
    o.location = loc
    bpy.context.collection.objects.link(o)
    LIGHTS.append(o)
    return o


def apply_transforms():
    bpy.ops.object.select_all(action='DESELECT')
    for o in PARTS:
        o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    bpy.ops.object.convert(target='MESH')          # applies modifiers (bevels)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def box_uv(o):
    """World-space box projection baked into real UVs: u, v = position / tile metres on the plane
    facing the dominant normal axis. One texel density per texture everywhere."""
    tile = o.get('tile', 0.0)
    if not tile:
        return
    me = o.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    off = Vector((rnd.random(), rnd.random()))
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 2:
                u, v = co.x, co.y
            elif ax == 0:
                u, v = co.y * (1 if n.x > 0 else -1), co.z
            else:
                u, v = co.x * (-1 if n.y > 0 else 1), co.z
            uv[li].uv = (u / tile + off.x, v / tile + off.y)


def tri_count(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def join_by_material():
    groups = {}
    for o in PARTS:
        groups.setdefault(o['mkey'] + ('|ns' if not o.visible_shadow else ''), []).append(o)
    joined = []
    for key, objs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        j = _active()
        j.name = 'corner_' + key.replace('|ns', '_noshadow')
        joined.append(j)
    return joined


# ---------------------------------------------------------------- render setup

def g2v(p):
    return Vector(p)


def setup_world(sc):
    w = bpy.data.worlds.new('sunset')
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[0].color = (1.0, 0.6, 0.36, 1)        # warm horizon glow
    cr.elements[1].position = 0.6
    cr.elements[1].color = (0.24, 0.32, 0.56, 1)      # blue-lavender sky
    mid = cr.elements.new(0.2)
    mid.color = (0.72, 0.52, 0.52, 1)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.9
    sc.world = w


def sun_dir(az_deg, el_deg):
    """Direction the light TRAVELS. az: compass of the sun position (0 = +x, 90 = +y)."""
    a, e = math.radians(az_deg), math.radians(el_deg)
    src = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    return -src


def setup_lights(sc):
    ld = bpy.data.lights.new('sun', 'SUN')
    ld.energy = 6.0
    ld.color = (1.0, 0.7, 0.42)
    ld.angle = math.radians(6)
    o = bpy.data.objects.new('sun', ld)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = sun_dir(158, 30).to_track_quat('-Z', 'Y').to_euler()
    LIGHTS.append(o)
    # render-only open sea to the horizon (the glb carries its own smaller water disc)
    bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 0, WATER_Z - 0.01))
    sea = _active()
    sea.data.materials.append(M['water'][0])
    sea.visible_shadow = False


def setup_render(sc, quick):
    names = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in names else 'BLENDER_EEVEE'
    ee = sc.eevee
    ee.taa_render_samples = 16 if quick else 96
    for k, v in (('use_raytracing', True), ('use_shadows', True), ('shadow_ray_count', 2),
                 ('shadow_step_count', 8), ('use_gtao', True), ('gtao_distance', 1.2),
                 ('fast_gi_distance', 2.0)):
        if hasattr(ee, k):
            setattr(ee, k, v)
    if hasattr(ee, 'ray_tracing_method'):
        ee.ray_tracing_method = 'SCREEN'
    sc.render.resolution_x = 1920
    sc.render.resolution_y = 1080
    sc.render.resolution_percentage = 50 if quick else 100
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Punchy'
    except TypeError:
        pass
    sc.view_settings.exposure = 0.55
    sc.render.film_transparent = False


def guide_camera(sc):
    """The canonical guide camera, zoomed and shifted so CROP fills the frame."""
    cg = GUIDE['camera']
    cd = bpy.data.cameras.new('guide_crop')
    cd.sensor_fit = 'HORIZONTAL'
    cd.sensor_width = cg['sensor_width_mm']
    k = 1920 / CROP['w']
    cd.lens = cg['lens_mm'] * k
    cd.shift_x = (CROP['x'] + CROP['w'] / 2 - 960) / CROP['w']
    cd.shift_y = -(CROP['y'] + CROP['h'] / 2 - 540) / CROP['w']
    cd.clip_start = 1.0
    cd.clip_end = 400
    cam = bpy.data.objects.new('guide_crop', cd)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(cg['position_blender'])
    tgt = Vector((cg['target_game'][0], -cg['target_game'][2], cg['target_game'][1]))
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    return cam


def beauty_camera():
    cd = bpy.data.cameras.new('beauty')
    cd.lens = 32
    cd.clip_start = 0.5
    cd.clip_end = 300
    cam = bpy.data.objects.new('beauty', cd)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector((-1.5, -15.0, 8.6))
    tgt = Vector((-7.0, 1.6, 0.6))
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    return cam


def check_projection(sc, cam):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    res = {}
    for it in GUIDE['items']:
        if it['id'] not in ('breeding', 'metal'):
            continue
        p = Vector((it['game_x'], -it['game_z'], 0.025))
        cv = world_to_camera_view(sc, cam, p)
        mine = (cv.x * 1920, (1 - cv.y) * 1080)
        expect = ((it['px'] - CROP['x']) * 1920 / CROP['w'], (it['py'] - CROP['y']) * 1920 / CROP['w'])
        res[it['id']] = dict(render=[round(v, 1) for v in mine], expected=[round(v, 1) for v in expect])
    print('PROJECTION', res)
    return res


def render(sc, cam, name):
    sc.camera = cam
    sc.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', sc.render.filepath)


def export_glb(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    for o in LIGHTS:
        if o.data.type == 'POINT':
            o.select_set(True)
    path = os.path.join(OUT, 'corner.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_animations=False, export_lights=True,
                              export_image_format='JPEG', export_image_quality=82, export_tangents=False,
                              export_cameras=False, export_extras=False)
    return path, os.path.getsize(path)


FFMPEG_DEFAULT = os.path.join(os.path.dirname(ROOT), 'sound', 'node_modules', '.pnpm', 'ffmpeg-static@5.3.0',
                              'node_modules', 'ffmpeg-static', 'ffmpeg')


def make_compare():
    """painting_crop.png (same framing as render_guide), compare.jpg (painting left, render right),
    and JPEG copies of the renders."""
    ff = arg('--ffmpeg', None) or os.environ.get('FFMPEG') or FFMPEG_DEFAULT
    if not os.path.exists(ff):
        ff = shutil.which('ffmpeg')
    if not ff:
        print('COMPARE skipped: no ffmpeg')
        return
    paint = os.path.join(ROOT, 'art', 'reference', 'island-c-a.png')
    if not os.path.exists(paint):
        print('COMPARE skipped: reference painting %s is missing' % paint)
        return
    crop = os.path.join(OUT, 'painting_crop.png')
    run = lambda *a: subprocess.run([ff, '-y', '-loglevel', 'error', *a], check=True)
    run('-i', paint, '-vf', 'crop=%d:%d:%d:%d,scale=1920:1080:flags=lanczos' % (CROP['w'], CROP['h'], CROP['x'],
                                                                              CROP['y']), crop)
    run('-i', crop, '-i', os.path.join(OUT, 'render_guide.png'), '-filter_complex',
        '[0]scale=1280:720[a];[1]scale=1280:720[b];[a][b]hstack', '-q:v', '3', os.path.join(OUT, 'compare.jpg'))
    for n in ('render_guide', 'render_beauty'):
        run('-i', os.path.join(OUT, n + '.png'), '-q:v', '3', os.path.join(OUT, n + '.jpg'))
    site = arg('--site', None)
    if site:
        os.makedirs(site, exist_ok=True)
        for n in ('compare.jpg', 'render_guide.jpg', 'render_beauty.jpg', 'corner.glb'):
            shutil.copy(os.path.join(OUT, n), os.path.join(site, n))
    print('COMPARE', os.path.join(OUT, 'compare.jpg'))


# ---------------------------------------------------------------- main

def main():
    os.makedirs(OUT, exist_ok=True)
    quick = bool(arg('--quick', False))
    T.set_texture_dir(arg('--textures-dir', None))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    T.make_standins(force=bool(arg('--standins', False)))
    sc = bpy.context.scene
    make_materials()
    runs = plan_paths()
    build_ground()
    build_water()
    build_paths(runs)
    build_conservatory()
    build_forge()
    build_shore()
    build_props()
    apply_transforms()
    groups = {}
    for o in PARTS:
        groups[GROUP[o.name]] = groups.get(GROUP[o.name], 0) + tri_count([o])
    for o in PARTS:
        box_uv(o)
    joined = join_by_material()
    total = tri_count(joined)
    print('TRIS', total, groups)
    if total > MAX_TRIS:
        raise RuntimeError('corner has %d triangles, budget %d' % (total, MAX_TRIS))
    report = dict(tris=total, groups=groups, textures=T.USED, texture_dir=T.TEX_DIR)
    if not arg('--no-export', False):
        path, size = export_glb(joined)
        print('GLB', path, size)
        report['glb_bytes'] = size
        if size > MAX_GLB:
            raise RuntimeError('corner.glb is %d bytes, budget %d' % (size, MAX_GLB))
    setup_world(sc)
    setup_lights(sc)
    setup_render(sc, quick)
    gcam = guide_camera(sc)
    report['projection'] = check_projection(sc, gcam)
    bcam = beauty_camera()
    json.dump(report, open(os.path.join(OUT, 'build-report.json'), 'w'), indent=2)
    if not arg('--no-render', False):
        render(sc, gcam, 'render_guide')
        render(sc, bcam, 'render_beauty')
        make_compare()
    print('BUILD_OK')


main()
