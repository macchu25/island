"""Island C sample corner: conservatory (breeding lab) + forge yard (metal habitat) + path, grass,
rocky shore, pines, lanterns and props, all with image-texture slots.

  blender -b -P art/blender/island_c/build.py -- [--textures-dir DIR] [--quick] [--no-render]
                                                 [--no-export] [--standins] [--modules DIR]

  --textures-dir  folder with painted <name>.png textures (default art/gemini/textures); any name
                  missing there falls back to the stand-in in art/blender/island_c/standin/
  --standins      regenerate the procedural stand-in textures first (they are made when missing anyway)
  --quick         half-resolution, low-sample renders (for iteration)
  --site DIR      also copy corner.glb, compare.jpg, before-after.jpg, the render JPEGs and viewer/index.html
                  into DIR (the viewer page folder; DIR/lib must hold three.js)
  --only guide|beauty   render just one of the two shots (iteration)
  --ffmpeg PATH   ffmpeg binary for the painting crop, compare.jpg and the WebP textures
                  (default: the repo's ffmpeg-static)
  --modules DIR   module export for the game instead of corner.glb (no render): DIR/base.glb (ground, shore,
                  paths, sea, loose props; world position), DIR/breeding.glb and DIR/metal.glb (one place each,
                  plot centre at the origin), DIR/scatter.glb (one EXT_mesh_gpu_instancing node per kind),
                  DIR/materials/*.webp (4 files per texture slot) and DIR/glows.json (read and deleted by
                  pack.mjs, which compresses the files and writes DIR/manifest.json)

Writes art/blender/island_c/out/: corner.glb, render_guide.png (canonical guide camera zoomed to the
corner), render_beauty.png (closer 3/4 shot), build-report.json.

Coordinates follow apps/web/src/island/layout.json: Blender x = game x, Blender y = -game z, z up.
Grass at z = 0, habitat floor top 0.025, path top 0.02.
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

MAX_TRIS = 90000      # rendered triangles (instanced copies counted every time)
MAX_GLB = 6_000_000
# 16:9 crop of the 1920x1080 painting / guide frame that holds the corner (pixels, top-left origin)
CROP = dict(x=220, y=200, w=928, h=522)
# ground piece: island outline clipped to this box (Blender x/y)
BOX = dict(x0=-27.0, x1=6.5, y0=-9.5, y1=18.5)
WATER_Z = -1.25
PATH_TOP = 0.02
FLOOR_TOP = 0.025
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
OCC = []            # (x, y, r) footprints of props: scatter keeps off them
ROCKS = []          # (x, y, r) rocks on the grass: scatter gathers around them
GLOWS = []          # glow points for the game's sprites: dict(kind, pos, group, anchor)
ANCHOR = [None]     # (x, y) foot of the lantern / crate / barrel / boulder being built (module selection)


# ---------------------------------------------------------------- materials

M = {}
SLOT_OF = {}        # material key -> (texture slot, tint) for textured keys


def tm(key, slot, tint=None, label=None):
    M[key] = T.tex_mat(slot, tint=tint, label=label)
    SLOT_OF[key] = (slot, tuple(tint) if tint else (1.0, 1.0, 1.0))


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
    tm('grass', 'grass')
    tm('cobble', 'cobblestone')
    tm('slabs', 'stone-slabs', tint=(0.78, 0.78, 0.82), label='t_slabs')
    tm('rock', 'rock')
    tm('rim', 'rock', tint=(0.85, 0.82, 0.78), label='t_rock_rim')
    tm('sand', 'sandstone')
    tm('plinth', 'sandstone', tint=(0.5, 0.48, 0.47), label='t_plinth')
    tm('brass', 'brass', tint=(0.95, 0.78, 0.55), label='t_brass')
    tm('brick', 'brick')
    tm('timber', 'timber')
    tm('timber_dark', 'timber', tint=(0.45, 0.38, 0.34), label='t_timber_dark')
    tm('iron', 'rock', tint=(0.16, 0.16, 0.17), label='t_iron')
    tm('pine', 'grass', tint=(0.27, 0.5, 0.38), label='t_pine')
    tm('leaf', 'grass', tint=(0.55, 0.85, 0.55), label='t_leaf')
    tm('bush', 'grass', tint=(0.42, 0.62, 0.45), label='t_bush')
    tm('trunk', 'timber', tint=(0.32, 0.27, 0.24), label='t_trunk')
    tm('earth', 'rock', tint=(0.55, 0.42, 0.30), label='t_earth')
    tm('rock_wet', 'rock', tint=(0.34, 0.36, 0.34), label='t_rock_wet')
    tm('shore', 'rock', tint=(0.95, 0.9, 0.84), label='t_rock_shore')
    tm('moss', 'grass', tint=(0.62, 0.9, 0.42), label='t_moss')
    tm('tuft', 'grass', tint=(0.95, 1.0, 0.62), label='t_tuft')
    tm('pebble', 'rock', tint=(1.0, 0.97, 0.92), label='t_pebble')
    tm('sack', 'plaster', tint=(0.82, 0.68, 0.48), label='t_sack')
    M['flower_w'] = plain('flower_white', (0.92, 0.9, 0.8), rough=0.7)
    M['flower_y'] = plain('flower_yellow', (0.95, 0.7, 0.16), rough=0.7)
    M['flower_p'] = plain('flower_pink', (0.85, 0.42, 0.55), rough=0.7)
    gm = plain('glass', (0.55, 0.46, 0.28), rough=0.05, alpha=0.32)
    b = gm[0].node_tree.nodes['Principled BSDF']
    b.inputs['Emission Color'].default_value = (1.0, 0.62, 0.3, 1)   # lit from inside at dusk
    b.inputs['Emission Strength'].default_value = 0.06
    M['glass'] = gm
    M['water'] = (T.water_mat(), None)
    M['smoke'] = plain('smoke', (0.78, 0.7, 0.68), rough=1.0, alpha=0.15)
    M['smoke_thin'] = plain('smoke_thin', (0.8, 0.74, 0.74), rough=1.0, alpha=0.08)
    M['lamp'] = plain('lamp_glow', (1.0, 0.3, 0.03), emit=1.1)
    M['fire'] = plain('fire_glow', (1.0, 0.18, 0.0), emit=0.75)
    M['potion'] = plain('potion_glow', (1.0, 0.55, 0.12), emit=4.0)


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
    if ANCHOR[0] is not None:
        o['anchor'] = ANCHOR[0]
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
    for i in range(n - 1):              # counter-clockwise seen from outside: normals point out
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            faces.append((a + 4, b + 4, b, a))
    faces.append((0, 1, 2, 3))
    faces.append(((n - 1) * 4 + 3, (n - 1) * 4 + 2, (n - 1) * 4 + 1, (n - 1) * 4))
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


# ---------------------------------------------------------------- instancing
# Small repeated things (tufts, flowers, pebbles, moss, bushes, pines) are built once as a shared mesh
# ("proto") and placed as linked copies under one Empty per kind. The glTF exporter turns each Empty into
# one EXT_mesh_gpu_instancing node: the mesh is stored once, three.js draws it as one InstancedMesh.

INST = {}           # kind -> dict(mesh, group, tris, n, root)
INST_OBJS = []


def bake(objs):
    """Apply modifiers and transforms of objs (mesh data becomes world/proto space)."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def proto(kind, group, build):
    """Run build() (which makes parts at the origin with the usual helpers), bake and UV them, join them
    into one shared mesh. Materials stay per face, so a pine keeps trunk and needles."""
    mark = len(PARTS)
    build()
    parts = PARTS[mark:]
    del PARTS[mark:]
    bake(parts)
    for o in parts:
        box_uv(o)
        GROUP.pop(o.name, None)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    o = _active()
    me = o.data
    me.name = 'proto_' + kind
    me.use_fake_user = True
    tris = tri_count([o])
    bpy.data.objects.remove(o)
    root = bpy.data.objects.new('inst_' + kind, None)
    bpy.context.collection.objects.link(root)
    INST[kind] = dict(mesh=me, group=group, tris=tris, n=0, root=root)
    return kind


def inst(kind, loc, rot=(0, 0, 0), scale=1.0, shadow=True):
    P = INST[kind]
    o = bpy.data.objects.new('i_' + kind, P['mesh'])
    bpy.context.collection.objects.link(o)
    o.parent = P['root']
    o.location = loc
    o.rotation_euler = rot
    o.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    o.visible_shadow = shadow
    P['n'] += 1
    INST_OBJS.append(o)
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
            sk_f.append((base + 1, base, base + 3, base + 2))       # normal out of the island on both sides
    mesh('ground_skirt', sk_v, sk_f, 'earth', 'ground', smooth=False)
    return o


def water_colour(f, th):
    """Linear RGB of the sea by island-relative radius f (1 = shoreline): pale foam band just off the
    rocks, shallow teal, then deep teal. Foam strength wanders along the shore."""
    foam = math.exp(-((f - 1.062) / 0.014) ** 2) * (0.55 + 0.45 * noise.noise(Vector((math.cos(th) * 9,
                                                                                    math.sin(th) * 9, 3.3))))
    stops = [(0.0, (0.12, 0.2, 0.2)), (1.03, (0.16, 0.26, 0.26)), (1.08, (0.12, 0.23, 0.25)),
             (1.16, (0.07, 0.17, 0.2)), (1.4, (0.05, 0.12, 0.15)), (3.0, (0.055, 0.12, 0.15)),
             (9.0, (0.055, 0.12, 0.15))]
    for (fa, ca), (fb, cb) in zip(stops, stops[1:]):
        if f <= fb:
            t = smoothstep(fa, fb, f)
            c = [ca[i] + (cb[i] - ca[i]) * t for i in range(3)]
            break
    foam = max(0.0, min(1.0, foam * 1.25))
    if f > 0 and not in_box(*outline_pt(th), -1.0):
        foam = 0.0                       # no foam where the corner has no rocks (beyond the cut sides)
    return [c[i] + ((0.62, 0.68, 0.64)[i] - c[i]) * foam for i in range(3)]


RIPPLE_TILE = 6.0


def build_water():
    """Sea: polar grid around the island whose rings follow the island outline (so the foam band hugs
    the shore), out to about 4.5 island radii. Colour per vertex, ripples from a normal map."""
    rings = [0.9, 0.99, 1.02, 1.04, 1.055, 1.07, 1.09, 1.12, 1.17, 1.26, 1.42, 1.75, 2.4, 3.4, 4.6]
    n = 160
    verts, cols, faces = [(ISL['cx'], ISL['cy'], WATER_Z)], [water_colour(0.0, 0.0)], []
    for f in rings:
        for k in range(n):
            th = 2 * math.pi * k / n
            x, y = outline_pt(th, f)
            verts.append((x, y, WATER_Z))
            cols.append(water_colour(f, th))
    for k in range(n):
        faces.append((0, 1 + k, 1 + (k + 1) % n))
    for r in range(len(rings) - 1):
        for k in range(n):
            a, b = 1 + r * n + k, 1 + r * n + (k + 1) % n
            faces.append((a, a + n, b + n, b))
    me = bpy.data.meshes.new('water')
    me.from_pydata(verts, [], faces)
    me.validate()
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(cols):
        ca.data[i].color = (*c, 1.0)
    uv = me.uv_layers.new(name='UVMap').data
    for p in me.polygons:
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co.x / RIPPLE_TILE, co.y / RIPPLE_TILE)
    o = bpy.data.objects.new('water', me)
    bpy.context.collection.objects.link(o)
    reg(o, 'water', 'water', smooth=False)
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
                wl = path_half(q, 1.3 + ri)
                wr = path_half(q, 7.1 + ri)
                z = PATH_TOP + 0.0015 * ri
                # three verts across (centre slightly crowned)
                verts.append((q[0] + nx_ * wl, q[1] + ny_ * wl, z - 0.008))
                verts.append((q[0], q[1], z + 0.012))
                verts.append((q[0] - nx_ * wr, q[1] - ny_ * wr, z - 0.008))
                # loose cobbles spill past both edges, thinning out into the grass
                for side, w in ((1, wl), (-1, wr)):
                    for j in range(3):
                        off = w + rnd.uniform(-0.15, 0.25 + 0.3 * j)
                        if rnd.random() > (0.55, 0.35, 0.18)[j]:
                            continue
                        along = rnd.uniform(-0.17, 0.17)
                        x = q[0] + side * nx_ * off + tx / d * along
                        y = q[1] + side * ny_ * off + ty / d * along
                        if inside_plot(x, y, 0.05) or not in_box(x, y, 0.3) or island_f(x, y) > 0.95:
                            continue
                        s_ = rnd.uniform(0.75, 1.25) * (1.0 - 0.15 * j)
                        inst(rnd.choice(('cobble_a', 'cobble_b')), (x, y, max(ground_h(x, y), PATH_TOP) - 0.01),
                             rot=(0, 0, rnd.uniform(0, 6.3)), scale=(s_, s_ * rnd.uniform(0.8, 1.1), s_))
            for i in range(n - 1):
                a = i * 3
                faces.append((a + 1, a + 4, a + 3, a))
                faces.append((a + 2, a + 5, a + 4, a + 1))
            mesh('path', verts, faces, 'cobble', 'path')


def path_half(q, seed):
    """Half width of the cobble ribbon: two noise octaves so the edge bites in and bulges out."""
    k = (0.86 + 0.2 * noise.noise(Vector((q[0] * 0.8, q[1] * 0.8, seed)))
         + 0.12 * noise.noise(Vector((q[0] * 2.7, q[1] * 2.7, seed + 9.0))))
    return PATH_W / 2 * k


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
        for j in range(2):                       # loose cobbles past the outer edge
            if rnd.random() > (0.7, 0.35)[j]:
                continue
            rr_ = r_in + w + rnd.uniform(-0.1, 0.3 + 0.35 * j)
            aa = a + rnd.uniform(-0.03, 0.03)
            x, y = cx + rr_ * math.cos(aa), cy + rr_ * math.sin(aa)
            if not in_box(x, y, 0.3) or path_dist(x, y) < 0.7 or island_f(x, y) > 0.95:
                continue
            s_ = rnd.uniform(0.75, 1.2)
            inst(rnd.choice(('cobble_a', 'cobble_b')), (x, y, max(ground_h(x, y), PATH_TOP) - 0.01),
                 rot=(0, 0, rnd.uniform(0, 6.3)), scale=(s_, s_ * rnd.uniform(0.8, 1.1), s_))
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
    light('lab_inner', (x0, y0, zb + 2.2), 320, (1.0, 0.62, 0.32), 0.8, glow=('lab', (x0, y0, zb + 0.62), G))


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
    # dark sooty opening inside the arch, with the fire bed glowing low in it
    o = cyl((0, 0, 0), 0.42, 0.06, 'iron', G, verts=16, rot=(math.pi / 2, 0, 0))
    cut_below(o, -0.2, axis=1)
    place(o, (mouth.x + dvec.x * 0.03, mouth.y + dvec.y * 0.03, 0.5), rot=(math.pi / 2, 0, face + math.pi / 2))
    o = sphere((mouth.x - dvec.x * 0.12, mouth.y - dvec.y * 0.12, 0.5), 0.46, 'fire', G, segs=12, rings=8,
               scale=(0.55, 0.55, 0.8))
    # chimney pipe with a collar and rain cap
    cx_, cy_ = fx - dvec.x * 0.2, fy - dvec.y * 0.2
    cyl((cx_, cy_, 0.18 + FH + 0.25), 0.2, 1.0, 'iron', G, verts=12)
    torus((cx_, cy_, 0.18 + FH - 0.05), 0.24, 0.06, 'iron', G, maj=12, mn=4)
    cyl((cx_, cy_, 0.18 + FH + 0.85), 0.34, 0.22, 'iron', G, verts=12, r_top=0.08)
    light('furnace', (mouth.x + dvec.x * 1.8, mouth.y + dvec.y * 1.8, 1.5), 380, (1.0, 0.36, 0.08), 0.8,
          glow=('fire', (mouth.x - dvec.x * 0.12, mouth.y - dvec.y * 0.12, 0.5), G))     # at the fire bed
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
    OCC.append((px, py, 0.6))
    # chimney smoke: a few soft puffs rising and drifting with the evening breeze (+x, +y)
    zc = 0.18 + FH + 1.05
    srr = random.Random(900)
    for k, (dz, dx, dy, rad) in enumerate(((0.15, 0.0, 0.0, 0.24), (0.6, 0.12, 0.08, 0.32), (1.15, 0.35, 0.2, 0.42),
                                           (1.75, 0.7, 0.38, 0.52), (2.4, 1.15, 0.6, 0.62))):
        for j in range(3):                       # each puff: three overlapping translucent blobs
            jr = rad * srr.uniform(0.55, 0.9)
            jx, jy, jz = (srr.uniform(-0.5, 0.5) * rad for _ in range(3))
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=jr,
                                                  location=(cx_ + dx + jx, cy_ + dy + jy, zc + dz + jz * 0.6))
            o = reg(_active(), 'smoke' if k < 2 else 'smoke_thin', 'forge')
            lumpy(o, 0.25 * jr, 2.0 / jr, 900 + k * 3 + j)
            o.scale = (1.0, 1.0, 0.8)
            o.visible_shadow = False
    # tool rack with hanging tools (front-left of the rim, clear of the dock path gap)
    a = math.radians(262)
    tx_, ty_ = x0 + (r + 1.35) * math.cos(a), y0 + (r + 1.35) * math.sin(a)
    yaw = a + math.pi / 2
    tv = Vector((math.cos(yaw), math.sin(yaw), 0))
    for side in (-1, 1):
        box((tx_ + tv.x * 0.6 * side, ty_ + tv.y * 0.6 * side, 0.6), (0.1, 0.1, 1.2), 'timber_dark', G)
    box((tx_, ty_, 1.12), (1.45, 0.08, 0.1), 'timber_dark', G, rot=(0, 0, yaw))
    box((tx_, ty_, 0.35), (1.45, 0.06, 0.08), 'timber_dark', G, rot=(0, 0, yaw))
    for k, (u, L) in enumerate(((-0.38, 0.75), (-0.12, 0.62), (0.14, 0.8), (0.4, 0.55))):
        hx, hy = tx_ + tv.x * u, ty_ + tv.y * u
        box((hx, hy, 1.1 - L / 2), (0.04, 0.04, L), 'timber', G)                 # handle
        box((hx, hy, 1.1 - L - 0.05), (0.16 if k % 2 else 0.09, 0.05, 0.12), 'iron', G, rot=(0, 0, yaw))
    OCC.append((tx_, ty_, 0.9))
    # wheelbarrow with ore, left of the rim
    a = math.radians(206)
    wx, wy = x0 + (r + 2.1) * math.cos(a), y0 + (r + 2.1) * math.sin(a)
    yaw = a + 0.9
    wv = Vector((math.cos(yaw), math.sin(yaw), 0))
    box((wx, wy, 0.42), (0.9, 0.6, 0.28), 'timber', G, rot=(0.0, 0.12, yaw), bevel=0.03)
    o = sphere((wx, wy, 0.56), 0.3, 'iron', G, segs=8, rings=4, scale=(1.3, 0.9, 0.35))
    lumpy(o, 0.06, 6, 7)
    torus((wx + wv.x * 0.55, wy + wv.y * 0.55, 0.2), 0.18, 0.04, 'iron', G, rot=(math.pi / 2, 0, yaw), maj=12, mn=4)
    for side in (-1, 1):
        sv = Vector((-wv.y, wv.x, 0)) * 0.24 * side
        box((wx - wv.x * 0.55 + sv.x, wy - wv.y * 0.55 + sv.y, 0.4), (0.7, 0.05, 0.05), 'timber_dark', G,
            rot=(0, -0.25, yaw))
        box((wx - wv.x * 0.25 + sv.x, wy - wv.y * 0.25 + sv.y, 0.15), (0.05, 0.05, 0.3), 'timber_dark', G)
    OCC.append((wx, wy, 0.8))
    # sacks of charcoal by the furnace and a log pile behind the barrels
    for k, (ang, d, z) in enumerate(((166, 1.45, 0.0), (172, 1.75, 0.0), (169, 1.6, 0.32))):
        a = math.radians(ang)
        sx_, sy_ = x0 + (r + d) * math.cos(a), y0 + (r + d) * math.sin(a)
        o = sphere((sx_, sy_, z + 0.24), 0.3, 'sack', G, segs=10, rings=6, scale=(1.0, 0.8, 0.85),
                   rot=(0, 0, a + k))
        lumpy(o, 0.05, 4, 950 + k)
        OCC.append((sx_, sy_, 0.4))
    a = math.radians(98)
    lx, ly = x0 + (r + 1.7) * math.cos(a), y0 + (r + 1.7) * math.sin(a)
    for k, (u, z) in enumerate(((-0.22, 0.13), (0.0, 0.13), (0.22, 0.13), (-0.11, 0.34), (0.11, 0.34), (0.0, 0.54))):
        cyl((lx + u * math.cos(a), ly + u * math.sin(a), z), 0.12, 1.1, 'trunk', G, verts=8,
            rot=(math.pi / 2, 0, a))
    OCC.append((lx, ly, 0.8))


def crate(loc, s, yaw, G):
    x, y, z = loc
    prev, ANCHOR[0] = ANCHOR[0], (x, y)
    OCC.append((x, y, s * 0.8))
    box((x, y, z + s / 2), (s, s, s), 'timber', G, rot=(0, 0, yaw), bevel=0.04)
    for d in (-1, 1):   # dark corner battens on the faces
        box((x, y, z + s / 2), (s + 0.02, s * 0.12, s + 0.02), 'timber_dark', G, rot=(0, 0, yaw + d * 0.0))
    box((x, y, z + s / 2), (s * 0.12, s + 0.02, s + 0.02), 'timber_dark', G, rot=(0, 0, yaw))
    ANCHOR[0] = prev


def barrel(xy, G, h=0.8, r=0.3):
    x, y = xy
    prev, ANCHOR[0] = ANCHOR[0], (x, y)
    OCC.append((x, y, r + 0.15))
    o = cyl((x, y, h / 2), r, h, 'timber', G, verts=14)
    for v in o.data.vertices:
        t = v.co.z / (h / 2)
        k = 1 + 0.14 * (1 - t * t)
        v.co.x *= k
        v.co.y *= k
    o.data.update()
    for z in (0.15, h - 0.15):
        torus((x, y, z), r * 1.1, 0.025, 'iron', G, maj=14, mn=3)
    ANCHOR[0] = prev


# ---------------------------------------------------------------- shared meshes (instanced kinds)

def pine_geom(seed, tiers, width, height):
    """Layered pine at the origin: drooping star-shaped tiers, each a little off-centre, uneven tips."""
    G = 'pines'
    rr = random.Random(seed)
    trunk_h = 0.75
    cyl((0, 0, trunk_h / 2), 0.17, trunk_h + 0.1, 'trunk', G, verts=7, r_top=0.11)
    H = 5.2 * height
    for t in range(tiers):
        u = t / (tiers - 1)
        rb = (1.12 - 0.86 * u) * width * rr.uniform(0.9, 1.1)
        zb = trunk_h * 0.55 + u * (H - trunk_h - 0.8)
        th = (0.95 - 0.35 * u) * rr.uniform(0.9, 1.1)
        k = rr.choice((8, 9, 9, 10))
        verts = [(0, 0, th)]
        mid = []
        for i in range(2 * k):
            a = math.pi * i / k + rr.uniform(-0.1, 0.1)
            tip = i % 2 == 0
            rad = rb * (rr.uniform(0.85, 1.15) if tip else rr.uniform(0.62, 0.74))
            zz = (-0.3 if tip else 0.02) + rr.uniform(-0.07, 0.07)
            mid.append((0.52 * rad * math.cos(a), 0.52 * rad * math.sin(a), th * 0.52))
            verts.append((rad * math.cos(a), rad * math.sin(a), zz))
        verts += mid
        verts.append((0, 0, 0.1))
        faces = []
        n = 2 * k
        o_outer, o_mid, o_bot = 1, 1 + n, 1 + 2 * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((0, o_mid + i, o_mid + j))
            faces.append((o_mid + i, o_outer + i, o_outer + j, o_mid + j))
            faces.append((o_bot, o_outer + j, o_outer + i))
        o = mesh('pine', verts, faces, 'pine', G)
        off = 0.06 * width * (1 - u)
        place(o, (rr.uniform(-off, off), rr.uniform(-off, off), zb),
              rot=(rr.uniform(-0.07, 0.07), rr.uniform(-0.07, 0.07), rr.uniform(0, 6.3)))
    cyl((0, 0, H - 0.42), 0.2, 0.75, 'pine', G, verts=6, r_top=0.0)


def bush_geom(seed, lobes):
    rr = random.Random(seed)
    for k in range(lobes):
        a = rr.uniform(0, 6.3)
        d = 0.0 if k == 0 else rr.uniform(0.35, 0.6)
        s = 0.55 if k == 0 else rr.uniform(0.32, 0.45)
        o = sphere((d * math.cos(a), d * math.sin(a), s * 0.45), s, 'bush', 'props', segs=8, rings=5,
                   scale=(1.1, 1.0, 0.8))
        lumpy(o, 0.22 * s, 2.4 / s, seed * 7 + k)


def tuft_geom(seed, blades, h):
    """Grass tuft: single triangles (rendered double-sided) leaning out from a tight base."""
    rr = random.Random(seed)
    verts, faces = [], []
    for i in range(blades):
        a = 2 * math.pi * i / blades + rr.uniform(-0.4, 0.4)
        lean = rr.uniform(0.35, 0.8)
        hh = h * rr.uniform(0.6, 1.1)
        w = rr.uniform(0.035, 0.06)
        ca, sa = math.cos(a), math.sin(a)
        px, py = -sa, ca
        b = len(verts)
        verts += [(px * w + ca * 0.03, py * w + sa * 0.03, 0.0), (-px * w + ca * 0.03, -py * w + sa * 0.03, 0.0),
                  (ca * lean * hh, sa * lean * hh, hh)]
        faces.append((b, b + 1, b + 2))
    mesh('tuft', verts, faces, 'tuft', 'scatter', smooth=False)


def flower_geom(seed, mkey):
    rr = random.Random(seed)
    tuft_geom(seed + 100, 4, 0.16)
    for i in range(3):
        a = rr.uniform(0, 6.3)
        d = rr.uniform(0.03, 0.12)
        cx, cy, cz = d * math.cos(a), d * math.sin(a), rr.uniform(0.1, 0.17)
        r = rr.uniform(0.035, 0.05)
        verts = [(cx, cy, cz + 0.008)]
        for k in range(5):
            b = 2 * math.pi * k / 5
            verts.append((cx + r * math.cos(b), cy + r * math.sin(b), cz))
        mesh('flower', verts, [(0, 1 + k, 1 + (k + 1) % 5) for k in range(5)], mkey, 'scatter', smooth=False)


def make_protos():
    for name, seed, tiers, wd, ht in (('pine_a', 301, 11, 1.2, 0.95), ('pine_b', 302, 12, 1.1, 1.05),
                                      ('pine_c', 303, 10, 1.3, 0.88)):
        proto(name, 'pines', lambda seed=seed, tiers=tiers, wd=wd, ht=ht: pine_geom(seed, tiers, wd, ht))
    for name, seed, lobes in (('bush_a', 41, 3), ('bush_b', 42, 2), ('bush_c', 43, 4)):
        proto(name, 'bushes', lambda seed=seed, lobes=lobes: bush_geom(seed, lobes))
    for name, seed, blades, h in (('tuft_a', 51, 8, 0.2), ('tuft_b', 52, 7, 0.16), ('tuft_c', 53, 9, 0.24)):
        proto(name, 'tufts', lambda seed=seed, blades=blades, h=h: tuft_geom(seed, blades, h))
    for name, seed, mk in (('flowers_w', 61, 'flower_w'), ('flowers_y', 62, 'flower_y'),
                           ('flowers_p', 63, 'flower_p')):
        proto(name, 'flowers', lambda seed=seed, mk=mk: flower_geom(seed, mk))

    def pebble(seed):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1.0)
        o = reg(_active(), 'pebble', 'scatter')
        lumpy(o, 0.25, 1.3, seed)
        o.scale = (1.2, 1.0, 0.55)
        o.location = (0, 0, 0.2)
    for name, seed in (('pebble_a', 71), ('pebble_b', 72)):
        proto(name, 'pebbles', lambda seed=seed: pebble(seed))

    def cobble(seed, verts):
        o = cyl((0, 0, 0.02), 0.16, 0.07, 'pebble', 'scatter', verts=verts, smooth=False)
        lumpy(o, 0.02, 9.0, seed)
    proto('cobble_a', 'cobbles', lambda: cobble(81, 6))
    proto('cobble_b', 'cobbles', lambda: cobble(82, 7))

    def moss(seed):
        o = sphere((0, 0, 0), 1.0, 'moss', 'scatter', segs=7, rings=4, scale=(1.0, 0.8, 0.28))
        lumpy(o, 0.3, 1.6, seed)
    proto('moss_a', 'moss', lambda: moss(91))
    proto('moss_b', 'moss', lambda: moss(92))


# ---------------------------------------------------------------- props

def pine(x, y, s, seed):
    rr = random.Random(seed)
    inst(rr.choice(('pine_a', 'pine_b', 'pine_c')), (x, y, ground_h(x, y) - 0.05),
         rot=(rr.uniform(-0.06, 0.06), rr.uniform(-0.06, 0.06), rr.uniform(0, 6.3)),
         scale=(s * rr.uniform(0.92, 1.08), s * rr.uniform(0.92, 1.08), s * rr.uniform(0.9, 1.15)))
    OCC.append((x, y, 0.9 * s))


def lantern(x, y, seed, h=2.3, face=None):
    G = 'lanterns'
    z0 = ground_h(x, y)
    prev, ANCHOR[0] = ANCHOR[0], (x, y)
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
    light('lantern_%d' % seed, (lx, ly, zc - 0.25), LANTERN_W, (1.0, 0.56, 0.24), 0.12,
          glow=('lantern', (lx, ly, zc), G))                 # glow point at the lamp box, not the light below it
    OCC.append((x, y, 0.35))
    ANCHOR[0] = prev


LANTERN_W = 250


def boulder(x, y, s, seed, mkey='rock', G='boulders', z=None, sub=2, flat=0.7):
    z = ground_h(x, y) if z is None else z
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=s, location=(0, 0, 0))
    prev, ANCHOR[0] = ANCHOR[0], (x, y)
    o = reg(_active(), mkey, G)
    ANCHOR[0] = prev
    lumpy(o, 0.22 * s, 1.4 / s, seed)
    lumpy(o, 0.07 * s, 4.0 / s, seed + 50)
    rr = random.Random(seed)
    place(o, (x, y, z + s * 0.12), rot=(0, 0, rr.uniform(0, 6.3)), scale=(rr.uniform(1.0, 1.35), 1.0, flat))
    if G != 'shore':
        ROCKS.append((x, y, s * 1.2))
    return o


# ---------------------------------------------------------------- shore: layered rock wall

def shore_block(c, yaw, L, D, H, z_top, seed, tilt=0.0):
    """Angular stone block: a cube with a tapered, jittered top and chamfered edges (flat shaded)."""
    rr = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= L
        v.co.y *= D
        v.co.z *= H
        if v.co.z > 0:
            v.co.x *= rr.uniform(0.74, 0.95)
            v.co.y *= rr.uniform(0.7, 0.92)
            v.co.z += rr.uniform(-0.14, 0.1) * H
        v.co.x += rr.uniform(-0.07, 0.07) * L
        v.co.y += rr.uniform(-0.07, 0.07) * D
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.11 * min(L, D, H), segments=1, profile=0.5, affect='EDGES',
                    clamp_overlap=True)
    me = bpy.data.meshes.new('shore_block')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('shore_block', me)
    bpy.context.collection.objects.link(o)
    reg(o, 'shore', 'shore', smooth=False)
    o.location = (c[0], c[1], z_top - H / 2)
    o.rotation_euler = (rr.uniform(-0.06, 0.06), tilt + rr.uniform(-0.05, 0.05), yaw)
    return o


def shore_run(step_th=0.002):
    """Outline samples inside the corner box: list of (x, y, tangent angle, outward normal)."""
    pts = []
    th = 0.0
    while th < 2 * math.pi:
        x, y = outline_pt(th)
        if in_box(x, y, -1.0):
            x2, y2 = outline_pt(th + 0.001)
            ta = math.atan2(y2 - y, x2 - x)
            pts.append((x, y, ta, (math.sin(ta), -math.cos(ta))))
        th += step_th
    # arc length
    out, acc = [], 0.0
    for i, p in enumerate(pts):
        if i:
            acc += math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])
        out.append((acc,) + p)
    return out


def at_arc(run, s):
    for a, b in zip(run, run[1:]):
        if b[0] >= s:
            t = (s - a[0]) / max(b[0] - a[0], 1e-6)
            return (a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3], a[4])
    return run[-1][1:]


SHORE_TOPS = []     # (x, y, z) top centres of the upper tier (moss goes here)


def build_shore():
    """Layered rock wall stepping down to the water: three tiers of angular blocks (upper tier stands
    proud of the grass, lower tiers in the water), a few big boulders, sparse low stones offshore.
    The wet band is cut in after the transforms are applied (wet_band)."""
    run = shore_run()
    total = run[-1][0]
    rr = random.Random(500)
    seed = 1000
    # tier: offset from outline (m, + outward), top z range, height, depth, length range, spacing factor
    tiers = [(-0.8, (0.1, 0.5), 1.15, (0.8, 1.1), (0.9, 1.5), 0.8),
             (0.05, (-0.35, -0.1), 1.1, (0.8, 1.0), (0.8, 1.3), 0.82),
             (0.85, (-0.9, -0.68), 1.0, (0.7, 0.95), (0.7, 1.2), 0.85),
             (1.55, (-1.15, -0.98), 0.6, (0.5, 0.7), (0.5, 0.9), 3.6)]
    for ti, (d, zr, H, Dr, Lr, gap) in enumerate(tiers):
        s = rr.uniform(0, 0.6)
        while s < total:
            L = rr.uniform(*Lr)
            x, y, ta, nrm = at_arc(run, s)
            dd = d + rr.uniform(-0.15, 0.15)
            c = (x + nrm[0] * dd, y + nrm[1] * dd)
            seed += 1
            if in_box(c[0], c[1], -0.4):
                zt = rr.uniform(*zr)
                o = shore_block(c, ta, L, rr.uniform(*Dr), H * rr.uniform(0.85, 1.1), zt, seed,
                                tilt=0.0)
                if ti == 0:
                    SHORE_TOPS.append((c[0], c[1], zt))
            s += L * gap * rr.uniform(0.9, 1.1)
    # big boulders breaking the rhythm
    s = 3.0
    while s < total - 1:
        x, y, ta, nrm = at_arc(run, s)
        sz = rr.uniform(0.85, 1.25)
        dd = rr.uniform(-0.1, 0.5)
        seed += 1
        if in_box(x, y, -0.4):
            boulder(x + nrm[0] * dd, y + nrm[1] * dd, sz, seed, mkey='shore', G='shore', z=-0.55,
                    sub=2, flat=rr.uniform(0.85, 1.0))
        s += rr.uniform(5.0, 8.0)


def wet_band(objs, z=WATER_Z + 0.24):
    """Cut shore meshes at z and give everything below the darker wet-rock material (after transforms)."""
    wet = M['rock_wet'][0]
    for o in objs:
        me = o.data
        if me.polygons and min(v.co.z for v in me.vertices) > z:
            continue
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z),
                               plane_no=(0, 0, 1))
        bm.to_mesh(me)
        bm.free()
        if wet.name not in [m.name for m in me.materials if m]:
            me.materials.append(wet)
        wi = [m.name for m in me.materials].index(wet.name)
        for p in me.polygons:
            if p.center.z < z:
                p.material_index = wi


# ---------------------------------------------------------------- scatter

def scatter_weight(x, y):
    """0.2 on open lawn, up to 1 near path edges, plot rims, rocks and the shore."""
    pd = path_dist(x, y)
    w = math.exp(-((pd - 1.05) / 0.45) ** 2)
    w = max(w, math.exp(-((plot_gap(x, y) - 1.2) / 0.7) ** 2))
    w = max(w, smoothstep(0.86, 0.935, island_f(x, y)))
    for rx, ry, rr_ in ROCKS:
        dd = math.hypot(x - rx, y - ry) - rr_
        if dd < 1.2:
            w = max(w, math.exp(-(dd / 0.5) ** 2))
    return 0.2 + 0.8 * w


def free_spot(x, y, path_clear, plot_pad=0.4):
    if island_f(x, y) > 0.95 or not in_box(x, y, 0.3):
        return False
    if path_dist(x, y) < path_clear or inside_plot(x, y, plot_pad):
        return False
    # conservatory plinth and stairs (radius 3.3 plus the stair run toward -y)
    if math.hypot(x - LAB['x'], y - LAB['y']) < 3.45:
        return False
    if abs(x - LAB['x']) < 1.25 and LAB['y'] - 4.4 < y < LAB['y']:
        return False
    return all(math.hypot(x - ox, y - oy) > orr for ox, oy, orr in OCC)


def scatter(kinds, n, seed, path_clear, smin, smax, sink=0.02, plot_pad=0.4, tilt=0.12, shadow=True):
    rr = random.Random(seed)
    placed = tries = 0
    while placed < n and tries < n * 60:
        tries += 1
        x = rr.uniform(BOX['x0'], BOX['x1'])
        y = rr.uniform(BOX['y0'], BOX['y1'])
        if rr.random() > scatter_weight(x, y) or not free_spot(x, y, path_clear, plot_pad):
            continue
        s = rr.uniform(smin, smax)
        inst(rr.choice(kinds), (x, y, ground_h(x, y) - sink),
             rot=(rr.uniform(-tilt, tilt), rr.uniform(-tilt, tilt), rr.uniform(0, 6.3)), scale=s, shadow=shadow)
        placed += 1
    return placed


def ring_moss(cx, cy, r, n, seed, skip=(), smin=0.18, smax=0.34, z=None):
    """Moss patches around the foot of a round wall or plinth."""
    rr = random.Random(seed)
    for k in range(n):
        a = rr.uniform(0, 2 * math.pi)
        if any(abs((a - g + math.pi) % (2 * math.pi) - math.pi) < 0.25 for g in skip):
            continue
        rad = r + rr.uniform(-0.05, 0.2)
        x, y = cx + rad * math.cos(a), cy + rad * math.sin(a)
        s = rr.uniform(smin, smax)
        inst(rr.choice(('moss_a', 'moss_b')), (x, y, (ground_h(x, y) if z is None else z) + 0.0),
             rot=(0, 0, a + rr.uniform(-0.4, 0.4)), scale=(s * 1.4, s, s))


def build_scatter():
    fx, fy, fr = FORGE['x'], FORGE['y'], FORGE['r']
    gaps = [math.atan2(LAB['y'] - fy, LAB['x'] - fx), math.atan2(OTHER['dock']['y'] - fy, OTHER['dock']['x'] - fx)]
    # moss and ivy at the foot of the forge rim, on a few rim blocks, around the plinth and on shore tops
    ring_moss(fx, fy, fr + 0.62, 46, 11, skip=gaps)
    ring_moss(fx, fy, fr + 0.3, 12, 12, skip=gaps, smin=0.12, smax=0.22, z=0.24)
    ring_moss(LAB['x'], LAB['y'], 3.32, 30, 13, skip=[-math.pi / 2], smin=0.16, smax=0.3)
    rr = random.Random(14)
    for (x, y, z) in SHORE_TOPS:
        if rr.random() < 0.45:
            s = rr.uniform(0.2, 0.38)
            inst(rr.choice(('moss_a', 'moss_b')), (x + rr.uniform(-0.2, 0.2), y + rr.uniform(-0.2, 0.2), z - 0.08),
                 rot=(0, 0, rr.uniform(0, 6.3)), scale=(s * 1.5, s * 1.1, s))
    for (x, y, r_) in list(ROCKS):
        if r_ > 0.35:
            for k in range(2):
                a = rr.uniform(0, 6.3)
                inst('moss_a', (x + r_ * 0.8 * math.cos(a), y + r_ * 0.8 * math.sin(a), ground_h(x, y)),
                     rot=(0, 0, a), scale=(0.3, 0.22, 0.2))
    # small things on the lawn, denser near paths, walls, rocks and the shore
    n_tuft = scatter(('tuft_a', 'tuft_b', 'tuft_c'), TUFTS, 21, PATH_W * 0.42, 0.7, 1.25, tilt=0.15)
    n_fl = scatter(('flowers_w', 'flowers_y', 'flowers_y', 'flowers_p'), 130, 22, 1.0, 0.8, 1.3)
    n_pb = scatter(('pebble_a', 'pebble_b'), 140, 23, 1.0, 0.07, 0.16, sink=0.03, tilt=0.3)
    print('SCATTER tufts %d flowers %d pebbles %d' % (n_tuft, n_fl, n_pb))


TUFTS = 1500


def build_props():
    # cobble aprons around the two plots (the painting surrounds both with loose cobbles)
    apron(FORGE['x'], FORGE['y'], FORGE['r'] + 0.5, 0.75, 0.6, 1.0, PATH_TOP + 0.013)
    apron(LAB['x'], LAB['y'], 3.25, 0.7, 0.55, 4.0, PATH_TOP + 0.014)
    # lanterns: along the hero path, at the forge gate and by the conservatory stairs
    for i, (x, y, f) in enumerate([(-5.4, 2.3, 200), (-6.4, -0.6, 160), (-3.6, -3.2, 120), (-16.3, -1.2, 20),
                                   (1.6, -4.6, 90), (-1.5, 5.2, 0)]):
        lantern(x, y, i, face=math.radians(f))
    # boulders on the grass
    for i, (x, y, s) in enumerate([(-4.2, 4.0, 0.45), (-3.6, 4.6, 0.3), (-8.0, -4.6, 0.55),
                                   (-7.4, -5.1, 0.32), (3.6, -3.6, 0.4), (-18.2, -5.6, 0.7),
                                   (-13.0, 9.6, 0.5), (-9.4, 12.6, 0.4), (2.6, 9.6, 0.45)]):
        boulder(x, y, s, 200 + i)
    # more crates and a barrel stack left of the forge (the painting's supply corner)
    for (x, y, z, yaw) in ((-17.0, 0.9, 0.0, 0.2), (-16.5, 0.2, 0.0, 0.5), (-16.8, 0.6, 0.55, 0.3)):
        crate((x, y, ground_h(x, y) + z), 0.55, yaw, 'props')
    # barrels and crates by the lab path
    barrel((-3.9, 3.0), 'props')
    crate((-3.2, 2.6, ground_h(-3.2, 2.6)), 0.5, 0.4, 'props')
    crate((-9.8, -4.2, ground_h(-9.8, -4.2)), 0.55, 0.9, 'props')
    crate((-9.3, -4.7, ground_h(-9.3, -4.7)), 0.45, 0.3, 'props')
    barrel((-10.6, -4.6), 'props')
    # pines: a fuller stand between the forge and the left shore, a back row toward the crystal garden
    for i, (x, y, s) in enumerate([(-17.4, -1.6, 0.95), (-18.6, 2.6, 1.15), (-16.9, 6.4, 1.05),
                                   (-15.2, 9.6, 1.2), (-19.0, 8.6, 0.85), (-13.6, -5.4, 0.8),
                                   (-18.9, -0.2, 0.75), (-17.6, 4.4, 0.9), (-13.4, 12.0, 1.1),
                                   (-16.8, 11.6, 0.95), (-11.0, 14.6, 1.05), (-15.2, -6.6, 0.7),
                                   (-19.6, 5.6, 0.8), (-14.8, 7.9, 0.78)]):
        pine(x, y, s, 300 + i)
    # bushes: along the shore, at pine feet, by the paths
    rr = random.Random(400)
    for i, (x, y, s) in enumerate([(-19.2, -3.6, 0.9), (-15.0, -6.6, 1.0), (-12.0, -7.2, 0.8),
                                   (-4.6, -5.6, 0.85), (-2.2, 4.4, 0.7), (-8.6, 7.6, 0.9),
                                   (-20.0, 5.2, 0.85), (-14.2, 12.4, 1.0), (2.8, 4.2, 0.75),
                                   (-18.0, 10.6, 0.9), (-20.2, 1.0, 0.8), (-6.6, 9.8, 0.8),
                                   (-1.8, -6.8, 0.75), (-11.4, 10.4, 0.7), (4.4, 7.2, 0.8),
                                   (-16.0, -4.2, 0.7), (-10.2, -6.6, 0.75)]):
        if island_f(x, y) > 0.93:
            continue
        inst(rr.choice(('bush_a', 'bush_b', 'bush_c')), (x, y, ground_h(x, y) - 0.05),
             rot=(0, 0, rr.uniform(0, 6.3)), scale=s * rr.uniform(0.85, 1.1))
        OCC.append((x, y, 0.6 * s))


# ---------------------------------------------------------------- lights, UVs, join

def light(name, loc, watts, color, radius, glow=None):
    """Point light (Blender render and corner.glb). glow = (kind, point, group): where the game puts its
    glow sprite for this light in the module export (lantern / fire / lab)."""
    if glow:
        GLOWS.append(dict(kind=glow[0], pos=tuple(glow[1]), group=glow[2], anchor=ANCHOR[0]))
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
    bake(PARTS)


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


# Golden hour. The same numbers drive the viewer page (viewer/index.html): keep them in step.
SUN_AZ, SUN_EL = 158.0, 17.0          # sun position compass (0 = +x, 90 = +y, Blender axes) and elevation
SKY = dict(horizon=(1.0, 0.56, 0.3), low=(0.86, 0.52, 0.46), mid=(0.52, 0.45, 0.6), top=(0.26, 0.3, 0.52))


def setup_world(sc):
    """Sunset gradient by view elevation: warm horizon, rose band, soft violet-blue overhead."""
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
    cr.elements[0].color = (*SKY['horizon'], 1)
    cr.elements[1].position = 0.55
    cr.elements[1].color = (*SKY['top'], 1)
    cr.elements.new(0.07).color = (*SKY['low'], 1)
    cr.elements.new(0.22).color = (*SKY['mid'], 1)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.75
    sc.world = w


def sun_dir(az_deg, el_deg):
    """Direction the light TRAVELS. az: compass of the sun position (0 = +x, 90 = +y)."""
    a, e = math.radians(az_deg), math.radians(el_deg)
    src = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    return -src


def add_sun(name, az, el, energy, color, angle, shadow=True):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = energy
    ld.color = color
    ld.angle = math.radians(angle)
    ld.use_shadow = shadow
    o = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = sun_dir(az, el).to_track_quat('-Z', 'Y').to_euler()
    LIGHTS.append(o)
    return o


def setup_lights(sc):
    # low warm key from the back-left: long soft shadows toward the camera-right, warm rims on edges
    add_sun('sun', SUN_AZ, SUN_EL, 6.0, (1.0, 0.64, 0.36), 4.0)
    # cool sky fill from the front-right, no shadows (keeps the shadow side blue-violet, not black)
    add_sun('fill', SUN_AZ + 160, 38, 0.55, (0.55, 0.62, 1.0), 20.0, shadow=False)
    # render-only open sea beyond the glb water (same deep colour and ripples)
    bpy.ops.mesh.primitive_plane_add(size=900, location=(0, 0, WATER_Z - 0.02))
    sea = _active()
    sea.data.materials.append(M['water'][0])
    me = sea.data
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i in range(len(me.vertices)):
        ca.data[i].color = (0.055, 0.12, 0.15, 1.0)
    for li, l in enumerate(me.uv_layers.active.data):
        co = me.vertices[me.loops[li].vertex_index].co
        l.uv = (co.x / RIPPLE_TILE, co.y / RIPPLE_TILE)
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
    sc.view_settings.exposure = EXPOSURE
    sc.render.film_transparent = False
    setup_glow(sc)


EXPOSURE = 0.6


def setup_glow(sc):
    """Soft bloom on the lantern, furnace and conservatory glows (compositor glare)."""
    sc.use_nodes = True
    nt = sc.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    rl = nt.nodes.new('CompositorNodeRLayers')
    comp = nt.nodes.new('CompositorNodeComposite')
    gl = nt.nodes.new('CompositorNodeGlare')
    for t in ('BLOOM', 'FOG_GLOW'):
        try:
            gl.glare_type = t
            break
        except TypeError:
            continue
    for key, val in (('Threshold', 0.8), ('Strength', 0.6), ('Size', 0.6)):
        if key in gl.inputs:
            try:
                gl.inputs[key].default_value = val
            except Exception:
                pass
    for attr, val in (('quality', 'MEDIUM'),):
        if hasattr(gl, attr):
            try:
                setattr(gl, attr, val)
            except Exception:
                pass
    nt.links.new(rl.outputs['Image'], gl.inputs['Image'])
    nt.links.new(gl.outputs['Image'], comp.inputs['Image'])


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
    for o in objs + INST_OBJS + [P['root'] for P in INST.values()]:
        o.select_set(True)
    for o in LIGHTS:
        if o.data.type == 'POINT':
            o.select_set(True)
    path = os.path.join(OUT, 'corner.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_animations=False, export_lights=True,
                              export_image_format='JPEG', export_image_quality=82, export_tangents=False,
                              export_cameras=False, export_extras=False, export_gpu_instances=True,
                              export_vertex_color='MATERIAL')
    return path, os.path.getsize(path)


FFMPEG_DEFAULT = os.path.join(os.path.dirname(ROOT), 'sound', 'node_modules', '.pnpm', 'ffmpeg-static@5.3.0',
                              'node_modules', 'ffmpeg-static', 'ffmpeg')


def ffmpeg_path():
    ff = arg('--ffmpeg', None) or os.environ.get('FFMPEG') or FFMPEG_DEFAULT
    return ff if os.path.exists(ff) else shutil.which('ffmpeg')


def make_compare():
    """painting_crop.png (same framing as render_guide), compare.jpg (painting left, render right),
    and JPEG copies of the renders."""
    ff = ffmpeg_path()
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
    before = os.path.join(OUT, 'before_beauty.jpg')     # the beauty shot before the upgrade pass (kept)
    if os.path.exists(before):
        run('-i', before, '-i', os.path.join(OUT, 'render_beauty.png'), '-filter_complex',
            '[0]scale=1280:720[a];[1]scale=1280:720[b];[a][b]hstack', '-q:v', '3',
            os.path.join(OUT, 'before-after.jpg'))
    site = arg('--site', None)
    if site:
        os.makedirs(site, exist_ok=True)
        for n in ('compare.jpg', 'before-after.jpg', 'render_guide.jpg', 'render_beauty.jpg', 'corner.glb'):
            if os.path.exists(os.path.join(OUT, n)):
                shutil.copy(os.path.join(OUT, n), os.path.join(site, n))
        shutil.copy(os.path.join(HERE, 'viewer', 'index.html'), os.path.join(site, 'index.html'))
    print('COMPARE', os.path.join(OUT, 'compare.jpg'))


# ---------------------------------------------------------------- module export (--modules DIR)
# The game's format (design 6.1): base + one file per place + instanced scatter, materials named by slot
# (no images), textures as separate WebP files. Every material key maps to one output material:
#   slot:<slot>   textured slot; baseColorFactor = mean colour of the slot texture (flat fallback)
#   flat:<name>   plain colour, glass, water, glow:<kind>
# The per-surface tint of a key (iron = dark rock, timber_dark, ...) moves into the COLOR_0 vertex colour,
# so all surfaces of one slot share one material and one draw call (glTF multiplies base colour by COLOR_0).

MOD_SEED = 20261127                       # instance shuffle inside each scatter kind
PLACES = {'breeding': LAB, 'metal': FORGE}
PLACE_GROUP = {'conservatory': 'breeding', 'forge': 'metal'}
LOOSE_GROUPS = ('lanterns', 'props', 'boulders')
PLACE_MAX_TRIS, PLACE_MAX_DRAWS, BASE_MAX_TRIS = 20000, 6, 30000
FLOOR_MAX = 0.1                           # nothing taller inside 0.8 x r of a habitat
HABITATS = {k: g(k, 'habitats') for k in LAYOUT['habitats']}
ALL_PLOTS = dict({k: g(k) for k in LAYOUT['buildings']}, **HABITATS)
FIXED_OUT = {'flower_w': 'flat:flower-white', 'flower_y': 'flat:flower-yellow', 'flower_p': 'flat:flower-pink',
             'glass': 'glass', 'water': 'water', 'smoke': 'flat:smoke', 'smoke_thin': 'flat:smoke-thin',
             'lamp': 'glow:lantern', 'fire': 'glow:fire', 'potion': 'glow:lab'}
# Per file: key -> None (left out) or (output material, tint). Brings each place down to 6 materials and each
# scatter kind down to 1 (one draw call per kind). Every entry is a detail reduction, listed in the report.
REMAP = {
    'breeding': {'brick': ('slot:sandstone', (0.9, 0.55, 0.42))},          # flower pots: terracotta sandstone
    'metal': {'sand': ('slot:rock', (1.0, 0.9, 0.72)),                     # arch stones and pillars
              'sack': ('slot:rock', (0.62, 0.5, 0.36)),                    # charcoal sacks
              'smoke': None, 'smoke_thin': None},                          # chimney smoke puffs
    'base': {},
    'scatter': {'trunk': ('slot:grass', (0.55, 0.3, 0.22))},               # pine trunks share the needles
}
# Thin geometry (single triangles, petals): its material exports double-sided in the file that holds it.
# Every other output material exports single-sided (backface culling on): the parts behind it are closed solids
# with outward normals (checked by outward_check) or open surfaces seen only from above (ground, paths, water,
# the open bottoms of domes and the cut ends hidden in their supports). Glass is single-sided too: it is a
# transparent shell, so its back faces would only add a second, darker layer.
THIN_KEYS = {'tuft', 'flower_w', 'flower_y', 'flower_p'}
FLOWER_REMAP = {'tuft': ('flat:flowers', None), 'flower_w': ('flat:flowers', None),
                'flower_y': ('flat:flowers', None), 'flower_p': ('flat:flowers', None)}
OUT_MATS = {}
MAT_KEY = {}


def default_out(k):
    if k in SLOT_OF:
        slot, tint = SLOT_OF[k]
        return 'slot:' + slot, tint
    return FIXED_OUT[k], (None if k == 'water' else (1.0, 1.0, 1.0))


def bsdf(m):
    return m.node_tree.nodes['Principled BSDF']


def out_material(name):
    """The shared output material `name` (created on first use; never holds an image)."""
    if name in OUT_MATS:
        return OUT_MATS[name]
    if name.startswith('slot:'):
        slot = name[5:]
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = bsdf(m)
        b.inputs['Base Color'].default_value = (*T.slot_average(slot), 1)
        b.inputs['Roughness'].default_value = T.SPEC[slot]['rough']
        b.inputs['Metallic'].default_value = T.SPEC[slot]['metal']
    elif name == 'water':
        m = bpy.data.materials.new(name)           # colour comes from COLOR_0 (shore gradient, foam band)
        m.use_nodes = True
        bsdf(m).inputs['Base Color'].default_value = (1, 1, 1, 1)
        bsdf(m).inputs['Roughness'].default_value = 0.12
    elif name == 'flat:flowers':
        m = M['flower_w'][0].copy()                # colours of blades and petals come from COLOR_0
        bsdf(m).inputs['Base Color'].default_value = (1, 1, 1, 1)
    else:
        src = [k for k, v in FIXED_OUT.items() if v == name][0]
        m = M[src][0].copy()                       # plain colour / glass / glow: no image nodes to strip
    m.name = name
    assert m.name == name, 'material name %s is taken' % name
    for n in m.node_tree.nodes:
        assert n.type != 'TEX_IMAGE', name
    OUT_MATS[name] = m
    return m


def tile_of(out_name):
    return T.SPEC[out_name[5:]]['tile'] if out_name.startswith('slot:') else 0.0


def remap_mesh(me, table, two_sided=None):
    """Give mesh `me` the output materials: drop left-out faces, write the tint of every face into the 'Col'
    corner colour, rescale UVs when a face moves to a slot with another tile size. Output materials that
    receive a face of a THIN_KEYS key are added to the set `two_sided`."""
    keys = [MAT_KEY[m.as_pointer()] for m in me.materials]
    outs = [table[k] if k in table else default_out(k) for k in keys]
    if two_sided is not None:
        two_sided.update(o[0] for k, o in zip(keys, outs) if o and k in THIN_KEYS)
    if any(o is None for o in outs):
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if outs[f.material_index] is None], context='FACES')
        bm.to_mesh(me)
        bm.free()
    if not me.polygons:
        return False
    old = me.color_attributes.get('Col')
    keep = None
    if old is not None:                             # water: keep its per-vertex sea colours
        keep = [tuple(d.color) for d in old.data] if old.domain == 'POINT' else None
        me.color_attributes.remove(old)
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    flower_col = {k: tuple(bsdf(M[k][0]).inputs['Base Color'].default_value)[:3]
                  for k in ('flower_w', 'flower_y', 'flower_p')}
    for p in me.polygons:
        k = keys[p.material_index]
        out, tint = outs[p.material_index]
        if out == 'flat:flowers':                   # blades: grass colour x tuft tint; petals: their colour
            tint = flower_col.get(k) or tuple(a * b for a, b in zip(T.slot_average('grass'), SLOT_OF[k][1]))
        src_t, dst_t = M[k][1] or 0.0, tile_of(out)
        f = src_t / dst_t if src_t and dst_t else 1.0
        for li in p.loop_indices:
            if tint is None:
                ca.data[li].color = keep[me.loops[li].vertex_index] if keep else (1, 1, 1, 1)
            else:
                ca.data[li].color = (*tint, 1.0)
            if f != 1.0:
                uv[li].uv = uv[li].uv * f
    me.color_attributes.active_color = ca
    names = []
    for o in outs:
        if o and o[0] not in names:
            names.append(o[0])
    mi = [names.index(outs[p.material_index][0]) for p in me.polygons]
    me.materials.clear()
    for n in names:
        me.materials.append(out_material(n))
    me.polygons.foreach_set('material_index', mi)
    me.update()
    return True


def outward_check(name, me):
    """A closed mesh drawn single-sided must have outward normals (positive signed volume), or it renders
    inside out. Open meshes are not checked here (see THIN_KEYS)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    closed = all(len(e.link_faces) == 2 and e.is_contiguous for e in bm.edges)
    vol = bm.calc_volume(signed=True) if closed else 0.0
    bm.free()
    if closed and vol < 0:
        raise RuntimeError('%s is a closed mesh with inward normals (volume %.4f)' % (name, vol))


def set_sides(two_sided):
    """Backface culling on every output material except the two-sided ones of the file being exported."""
    for name, m in OUT_MATS.items():
        m.use_backface_culling = name not in two_sided


def centre_xy(o):
    vs = o.data.vertices
    return (sum(v.co.x for v in vs) / len(vs), sum(v.co.y for v in vs) / len(vs))


def target_of(o):
    grp = GROUP[o.name]
    if grp in PLACE_GROUP:
        return PLACE_GROUP[grp]
    if grp in LOOSE_GROUPS:
        a = tuple(o['anchor']) if 'anchor' in o else centre_xy(o)
        for key, p in PLACES.items():
            if math.hypot(a[0] - p['x'], a[1] - p['y']) < p['r']:
                return key
        if in_any_plot(a):
            return 'drop'       # stands on a neighbour's plot: that place's module owns the ground there
    return 'base'


def in_any_plot(a):
    return next((k for k, p in ALL_PLOTS.items() if math.hypot(a[0] - p['x'], a[1] - p['y']) < p['r']), None)


def glow_target(gl):
    if gl['group'] in PLACE_GROUP:
        return PLACE_GROUP[gl['group']]
    a = gl['anchor'] or gl['pos'][:2]
    for key, p in PLACES.items():
        if math.hypot(a[0] - p['x'], a[1] - p['y']) < p['r']:
            return key
    if in_any_plot(a):
        return 'drop'           # its lantern was left out with the same test (target_of)
    return 'base'


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    j = _active()
    j.name = name
    j.data.name = name
    return j


def three(x, y, z):
    """Blender point -> three.js axes (Y up)."""
    return [round(x, 4), round(z, 4), round(-y, 4)]


def export_selected(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_animations=False, export_lights=False,
                              export_image_format='NONE', export_tangents=False, export_cameras=False,
                              export_extras=False, export_gpu_instances=True, export_texcoords=True,
                              export_normals=True, export_vertex_color='NAME', export_vertex_color_name='Col',
                              export_all_vertex_colors=False, export_materials='EXPORT')


def read_glb(path):
    import struct
    data = open(path, 'rb').read()
    jl = struct.unpack('<I', data[12:16])[0]
    G_ = json.loads(data[20:20 + jl])
    bin_ = data[20 + jl + 8:] if len(data) > 20 + jl else b''
    return G_, bin_


def read_vec3(G_, bin_, ai, n):
    import struct
    acc = G_['accessors'][ai]
    bv = G_['bufferViews'][acc['bufferView']]
    assert acc['componentType'] == 5126 and acc['type'] == 'VEC3', acc
    off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride', 12)
    return [struct.unpack_from('<3f', bin_, off + i * stride) for i in range(min(n, acc['count']))]


def check_file(path, two_sided):
    """Read an exported file back: triangles, primitives (draw calls), no images, UVs on textured slots,
    doubleSided exactly on the materials in `two_sided`."""
    G_, _ = read_glb(path)
    acc = G_['accessors']
    mats = [m.get('name', '') for m in G_.get('materials', [])]
    got = sorted(m.get('name', '') for m in G_.get('materials', []) if m.get('doubleSided'))
    if got != sorted(n for n in two_sided if n in mats):
        raise RuntimeError('%s: doubleSided on %s, expected %s' % (path, got, sorted(two_sided)))
    tris = prims = 0
    for me in G_['meshes']:
        for pr in me['primitives']:
            prims += 1
            tris += (acc[pr['indices']]['count'] if 'indices' in pr else acc[pr['attributes']['POSITION']]['count']) // 3
            name = mats[pr['material']] if 'material' in pr else ''
            if name.startswith('slot:') and 'TEXCOORD_0' not in pr['attributes']:
                raise RuntimeError('%s: %s has no TEXCOORD_0' % (path, name))
            if 'COLOR_0' not in pr['attributes']:
                raise RuntimeError('%s: %s has no COLOR_0 (tint)' % (path, name))
    if G_.get('images'):
        raise RuntimeError('%s embeds %d images' % (path, len(G_['images'])))
    return dict(file=os.path.basename(path), tris=tris, drawCalls=prims, bytes=os.path.getsize(path),
                materials=sorted(set(mats)), doubleSided=got)


def floor_check(name, verts_xyz, plots):
    """Floor contract: no vertex taller than FLOOR_MAX inside 0.8 x r of a habitat (xy in the file's space)."""
    for hk, (cx, cy, r) in plots.items():
        top = max((z for x, y, z in verts_xyz if math.hypot(x - cx, y - cy) < 0.8 * r), default=0.0)
        if top > FLOOR_MAX + 1e-4:
            raise RuntimeError('%s: something reaches z %.3f inside 0.8 x r of habitat %s' % (name, top, hk))


def export_modules(out_dir):
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    for m in list(bpy.data.materials):              # free the output names (glass, water, ...)
        m.name = 'src_' + m.name
    for k, (m, _) in M.items():
        MAT_KEY[m.as_pointer()] = k
    report = {}
    # ---- unique geometry -> base / breeding / metal
    parts = {'base': [], 'breeding': [], 'metal': []}
    dropped = []
    for o in PARTS:
        t = target_of(o)
        if t == 'drop':
            dropped.append('%s %s at %s in plot %s' % (GROUP[o.name], o.name, tuple(round(v, 2) for v in o['anchor']),
                                                       in_any_plot(tuple(o['anchor']))))
            bpy.data.objects.remove(o)
            continue
        parts[t].append(o)
    report['dropped_on_other_plots'] = dropped
    files = {}
    two_sided = {k: set() for k in ('base', 'breeding', 'metal', 'scatter')}
    for key, objs in parts.items():
        for o in objs:
            outward_check(o.name, o.data)
        kept = [o for o in objs if remap_mesh(o.data, REMAP[key], two_sided[key])]
        for o in objs:
            if o not in kept:
                bpy.data.objects.remove(o)
        if key == 'base':                          # sea separate: its own quantisation volume (it is ~200 m wide)
            sea = [o for o in kept if GROUP[o.name] == 'water']
            land = [o for o in kept if GROUP[o.name] != 'water']
            files[key] = [join(land, 'base-land'), join(sea, 'sea')]
        else:
            j = join(kept, key)
            p = PLACES[key]
            j.data.transform(Matrix.Translation((-p['x'], -p['y'], 0.0)))
            j.data.update()
            vs = [v.co for v in j.data.vertices]
            report[key + '_extent'] = dict(max_radius=round(max(math.hypot(v.x, v.y) for v in vs), 3),
                                           plot_r=p['r'], min_z=round(min(v.z for v in vs), 4),
                                           max_z=round(max(v.z for v in vs), 3))
            files[key] = [j]
    # floor contract, checked on the final meshes (file space)
    m_ = [(v.co.x, v.co.y, v.co.z) for v in files['metal'][0].data.vertices]
    floor_check('metal', m_, {'metal': (0.0, 0.0, FORGE['r'])})
    b_ = [(v.co.x, v.co.y, v.co.z) for o in files['base'] for v in o.data.vertices]
    floor_check('base', b_, {k: (h['x'], h['y'], h['r']) for k, h in HABITATS.items()})
    # ---- scatter: one node per kind, mesh with one material, shuffled instance order
    kinds, scatter_objs = {}, []
    srng = random.Random(MOD_SEED)
    copies = {kind: [o for o in INST_OBJS if o.parent == P['root']] for kind, P in INST.items()}
    for kind in sorted(INST):
        P = INST[kind]
        table = FLOWER_REMAP if kind.startswith('flowers') else REMAP['scatter']
        outward_check(kind, P['mesh'])
        remap_mesh(P['mesh'], table, two_sided['scatter'])
        if len(P['mesh'].materials) != 1:
            raise RuntimeError('scatter kind %s has %d materials' % (kind, len(P['mesh'].materials)))
        kids = []
        for o in copies[kind]:
            hit = in_any_plot((o.location.x, o.location.y))
            if hit:             # design 6.7: scatter avoids every place radius
                dropped.append('scatter %s at (%.2f, %.2f) in plot %s' % (kind, o.location.x, o.location.y, hit))
                bpy.data.objects.remove(o)
            else:
                kids.append(o)
        if len(kids) < 2:       # the exporter only instances 2 or more copies: leave the kind out
            dropped.append('scatter kind %s left out: %d copies left off the plots' % (kind, len(kids)))
            for o in kids + [P['root']]:
                bpy.data.objects.remove(o)
            continue
        srng.shuffle(kids)
        name = kind.replace('_', '-')
        P['root'].name = name
        for i, o in enumerate(kids):
            o.name = '%s-i%05d' % (name, i)       # the exporter walks children in name order
        for hk, h in HABITATS.items():
            for o in kids:
                if math.hypot(o.location.x - h['x'], o.location.y - h['y']) < 0.8 * h['r']:
                    raise RuntimeError('scatter %s stands inside 0.8 x r of habitat %s' % (name, hk))
        kinds[name] = dict(count=len(kids), tris=P['tris'],
                           first=[three(*o.location) for o in kids[:4]])
        scatter_objs += [P['root']] + kids
    # ---- glow points, in each file's own space (three.js axes)
    glows = {'base': [], 'breeding': [], 'metal': []}
    for gl in GLOWS:
        key = glow_target(gl)
        if key == 'drop':
            dropped.append('glow %s at %s in plot %s' % (gl['kind'], tuple(round(v, 2) for v in gl['pos']),
                                                         in_any_plot(gl['anchor'] or gl['pos'][:2])))
            continue
        x, y, z = gl['pos']
        if key in PLACES:
            x, y = x - PLACES[key]['x'], y - PLACES[key]['y']
        glows[key].append(dict(kind=gl['kind'], **dict(zip('xyz', three(x, y, z)))))
    # ---- export and read back
    stats = {}
    for key, objs in files.items():
        path = os.path.join(out_dir, key + '.glb')
        set_sides(two_sided[key])
        export_selected(path, objs)
        stats[key] = check_file(path, two_sided[key])
    path = os.path.join(out_dir, 'scatter.glb')
    set_sides(two_sided['scatter'])
    export_selected(path, scatter_objs)
    stats['scatter'] = check_file(path, two_sided['scatter'])
    G_, bin_ = read_glb(path)
    seen = {}
    for nd in G_['nodes']:
        ext = nd.get('extensions', {}).get('EXT_mesh_gpu_instancing')
        if ext:
            seen[nd['name']] = ext
    if sorted(seen) != sorted(kinds):
        raise RuntimeError('scatter.glb instanced nodes %s, expected %s' % (sorted(seen), sorted(kinds)))
    for name, info in kinds.items():
        got = read_vec3(G_, bin_, seen[name]['attributes']['TRANSLATION'], 4)
        if any(abs(a - b) > 1e-3 for p, q in zip(got, info['first']) for a, b in zip(p, q)):
            raise RuntimeError('scatter %s: instance order changed in export: %s vs %s' % (name, got, info['first']))
        if G_['accessors'][seen[name]['attributes']['TRANSLATION']]['count'] != info['count']:
            raise RuntimeError('scatter %s: instance count changed in export' % name)
    # ---- budgets (triangles, draw calls; bytes after compression are checked by pack.mjs)
    for key in PLACES:
        if stats[key]['tris'] > PLACE_MAX_TRIS:
            raise RuntimeError('%s.glb has %d triangles, budget %d' % (key, stats[key]['tris'], PLACE_MAX_TRIS))
        if stats[key]['drawCalls'] > PLACE_MAX_DRAWS:
            raise RuntimeError('%s.glb has %d draw calls %s, budget %d' % (key, stats[key]['drawCalls'],
                                                                          stats[key]['materials'], PLACE_MAX_DRAWS))
    if stats['base']['tris'] > BASE_MAX_TRIS:
        raise RuntimeError('base.glb has %d triangles, budget %d' % (stats['base']['tris'], BASE_MAX_TRIS))
    # ---- textures
    tex = T.write_web_textures(out_dir, ffmpeg_path())
    sidecar = dict(glows=glows, scatter=kinds)
    json.dump(sidecar, open(os.path.join(out_dir, 'glows.json'), 'w'), indent=1)
    report.update(files=stats, scatter_kinds={k: dict(count=v['count'], tris=v['tris']) for k, v in kinds.items()},
                  glows=glows, texture_bytes=sum(tex.values()), textures=tex, texture_sources={k: os.path.relpath(v, ROOT) for k, v in T.USED.items()})
    json.dump(report, open(os.path.join(OUT, 'modules-report.json'), 'w'), indent=2)
    print('MODULES', json.dumps(stats))
    print('MODULES_EXTENT', {k: v for k, v in report.items() if k.endswith('_extent')})
    return report


# ---------------------------------------------------------------- main

def glb_stats(path):
    """Read the exported glb back: triangles stored in the file vs triangles drawn (instances counted)."""
    import struct
    data = open(path, 'rb').read()
    jl = struct.unpack('<I', data[12:16])[0]
    G_ = json.loads(data[20:20 + jl])
    acc = G_['accessors']

    def mesh_tris(mi):
        t = 0
        for pr in G_['meshes'][mi]['primitives']:
            t += (acc[pr['indices']]['count'] if 'indices' in pr else acc[pr['attributes']['POSITION']]['count']) // 3
        return t
    stored = sum(mesh_tris(i) for i in range(len(G_['meshes'])))
    drawn, inst_nodes, inst_copies = 0, 0, 0
    for nd in G_['nodes']:
        if 'mesh' not in nd:
            continue
        ext = nd.get('extensions', {}).get('EXT_mesh_gpu_instancing')
        k = acc[ext['attributes']['TRANSLATION']]['count'] if ext else 1
        if ext:
            inst_nodes += 1
            inst_copies += k
        drawn += mesh_tris(nd['mesh']) * k
    return dict(stored_tris=stored, drawn_tris=drawn, instanced_nodes=inst_nodes, instanced_copies=inst_copies,
                extensions=G_.get('extensionsUsed', []), images=len(G_.get('images', [])),
                materials=len(G_.get('materials', [])))


def main():
    os.makedirs(OUT, exist_ok=True)
    if arg('--modules', None) and not ffmpeg_path():      # fail before the build, not after it
        raise RuntimeError('--modules needs ffmpeg for the WebP textures (--ffmpeg PATH)')
    quick = bool(arg('--quick', False))
    T.set_texture_dir(arg('--textures-dir', None))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    T.make_standins(force=bool(arg('--standins', False)))
    sc = bpy.context.scene
    make_materials()
    make_protos()
    runs = plan_paths()
    build_ground()
    build_water()
    build_paths(runs)
    build_conservatory()
    build_forge()
    build_shore()
    build_props()
    build_scatter()
    apply_transforms()
    wet_band([o for o in PARTS if GROUP[o.name] == 'shore'])
    groups = {}
    for o in PARTS:
        groups[GROUP[o.name]] = groups.get(GROUP[o.name], 0) + tri_count([o])
    for o in PARTS:
        box_uv(o)
    modules = arg('--modules', None)
    if modules:
        print('GROUPS', groups)
        export_modules(modules)
        print('BUILD_OK (modules; no corner.glb, no render)')
        return
    joined = join_by_material()
    unique = tri_count(joined)
    inst_groups = {}
    for kind, P in INST.items():
        g_ = inst_groups.setdefault(P['group'], dict(kinds=0, copies=0, mesh_tris=0, drawn_tris=0))
        g_['kinds'] += 1
        g_['copies'] += P['n']
        g_['mesh_tris'] += P['tris']
        g_['drawn_tris'] += P['tris'] * P['n']
    inst_drawn = sum(g_['drawn_tris'] for g_ in inst_groups.values())
    inst_mesh = sum(g_['mesh_tris'] for g_ in inst_groups.values())
    total = unique + inst_drawn
    print('TRIS unique %d + instanced %d (shared meshes %d) = %d' % (unique, inst_drawn, inst_mesh, total))
    print('GROUPS', groups)
    print('INSTANCED', inst_groups)
    if total > MAX_TRIS:
        raise RuntimeError('corner draws %d triangles, budget %d' % (total, MAX_TRIS))
    report = dict(tris_drawn=total, tris_unique_meshes=unique, tris_instanced_drawn=inst_drawn,
                  tris_instanced_shared_meshes=inst_mesh, groups_unique=groups, groups_instanced=inst_groups,
                  textures=T.USED, texture_dir=T.TEX_DIR)
    if not arg('--no-export', False):
        path, size = export_glb(joined)
        print('GLB', path, size)
        report['glb_bytes'] = size
        report['glb'] = glb_stats(path)
        print('GLB_STATS', report['glb'])
        if size > MAX_GLB:
            raise RuntimeError('corner.glb is %d bytes, budget %d' % (size, MAX_GLB))
        if report['glb']['drawn_tris'] > MAX_TRIS:
            raise RuntimeError('corner.glb draws %d triangles' % report['glb']['drawn_tris'])
    setup_world(sc)
    setup_lights(sc)
    setup_render(sc, quick)
    gcam = guide_camera(sc)
    report['projection'] = check_projection(sc, gcam)
    bcam = beauty_camera()
    json.dump(report, open(os.path.join(OUT, 'build-report.json'), 'w'), indent=2)
    if not arg('--no-render', False):
        only = arg('--only', None)
        if only in (None, 'guide'):
            render(sc, gcam, 'render_guide')
        if only in (None, 'beauty'):
            render(sc, bcam, 'render_beauty')
        make_compare()
    print('BUILD_OK')


main()
