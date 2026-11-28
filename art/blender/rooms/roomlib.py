"""Shared helpers for room art: scene and light setup, cameras, a few soft shapes, and WebP output.

Every room picture is rendered once as a lossless PNG master into art/renders/rooms/<room>/ (git-ignored),
then encoded to WebP into apps/web/public/assets/rooms/<room>/. The encoder steps the quality down until the
file fits its byte budget, so a budget is met by re-encoding, never by re-rendering.

Light and material language follow art/blender/island.py and thumbs.py: Cycles, Standard view transform,
one soft sun from the front and above, a pale blue world for fill, plain Principled materials.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import chemilib as L
from chemilib import cyl, mat, rbox, sphere  # noqa: F401  (re-exported for room recipes)

OUT = os.path.join(L.ROOT, 'apps', 'web', 'public', 'assets', 'rooms')
MASTERS = os.path.join(L.OUT_RENDERS, 'rooms')

PAPER = '#FFF6E3'
INK = '#4A3728'


# ---------------------------------------------------------------- scene

def scene(w, h, samples=32, transparent=False, world=(0.85, 0.9, 1.0), world_strength=1.0):
    """Empty Cycles scene with the island's light: Standard view, pale blue world, no film grain."""
    L.reset()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    wd = bpy.data.worlds.new('w')
    wd.use_nodes = True
    bg = wd.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (*world, 1)
    bg.inputs['Strength'].default_value = world_strength
    sc.world = wd
    return sc


def sun(energy=3.0, pitch=45, yaw=35, angle=12):
    """Sun shining from the front (-Y) and above; yaw turns it to one side (same numbers as thumbs.py)."""
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy = energy
    d.angle = math.radians(angle)
    o = bpy.data.objects.new('sun', d)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (math.radians(pitch), 0, math.radians(yaw))
    return o


def ortho_cam(target, width, pitch=0.0, yaw=0.0, dist=60.0):
    """Orthographic camera looking at `target` along +Y, tilted down by `pitch` degrees and turned by `yaw`
    degrees (positive = camera moves to the right of the subject). `width` = frame width in units."""
    p, yw = math.radians(pitch), math.radians(yaw)
    d = Vector((-math.sin(yw) * math.cos(p), math.cos(yw) * math.cos(p), -math.sin(p)))   # view direction
    cd = bpy.data.cameras.new('cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = width
    cd.clip_end = dist * 3
    cam = bpy.data.objects.new('cam', cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = Vector(target) - d * dist
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam
    return cam


def frame(cam, objs=None, margin=0.06, cut=0.0, aspect=1.0):
    """Fit an orthographic camera to the objects: the picture (width / height = aspect) holds them with
    `margin` (fraction of the frame) on every side. cut > 0 hides that fraction of the subject's height at
    the bottom (bust framing): the top keeps its margin and the bottom edge cuts through the subject."""
    bpy.context.view_layer.update()
    objs = objs or [o for o in bpy.context.scene.objects if o.type in ('MESH', 'CURVE') and not o.is_shadow_catcher]
    inv = cam.matrix_world.inverted()
    pts = [inv @ (o.matrix_world @ Vector(c)) for o in objs for c in o.bound_box]
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
    y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
    if cut:
        y0 += cut * (y1 - y0)
    w, h = x1 - x0, y1 - y0
    if cut:
        frame_h = max(h / (1 - margin), w / (1 - 2 * margin) / aspect)
    else:
        frame_h = max(h / (1 - 2 * margin), w / (1 - 2 * margin) / aspect)
    frame_w = frame_h * aspect
    cam.data.ortho_scale = max(frame_w, frame_h)
    cx = (x0 + x1) / 2
    # bust: keep the top margin fixed; when the subject is wide, the spare height shows more of the body
    cy = y1 + margin * frame_h - frame_h / 2 if cut else (y0 + y1) / 2
    big = max(frame_w, frame_h)
    cam.data.shift_x = cx / big
    cam.data.shift_y = cy / big
    return cam


def shadow_catcher(z=0.0, size=20.0, normal_y=False, y=0.0):
    """Invisible plane that only keeps the shadows falling on it (alpha shadow on a transparent film)."""
    if normal_y:
        bpy.ops.mesh.primitive_plane_add(size=size, location=(0, y, z), rotation=(math.pi / 2, 0, 0))
    else:
        bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    o = bpy.context.view_layer.objects.active
    o.is_shadow_catcher = True
    return o


def render_png(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('ROOMS_MASTER', path)
    return path


# ---------------------------------------------------------------- WebP output

def _pixels(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)     # row 0 = bottom of the picture
    bpy.data.images.remove(img)
    return px


def save_webp(master, dst, max_bytes=None, quality=90, min_quality=40, rows=None, alpha=True):
    """Encode a PNG master to WebP. rows = (top, bottom) pixel rows counted from the top to crop to.
    Steps the quality down by 5 until the file is at most max_bytes. Returns (bytes, quality, (w, h))."""
    px = _pixels(master)
    if rows is not None:
        h = px.shape[0]
        top, bottom = rows
        px = px[h - bottom:h - top]
    h, w = px.shape[:2]
    img = bpy.data.images.new('webp', w, h, alpha=alpha)
    img.pixels = px.ravel()
    sc = bpy.context.scene
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    st = sc.render.image_settings
    st.file_format = 'WEBP'
    st.color_mode = 'RGBA' if alpha else 'RGB'
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    q = quality
    while True:
        st.quality = q
        img.save_render(dst, scene=sc)
        size = os.path.getsize(dst)
        if max_bytes is None or size <= max_bytes:
            break
        if q - 5 < min_quality:
            raise RuntimeError('%s: %d bytes at quality %d, budget is %d' % (dst, size, q, max_bytes))
        q -= 5
    bpy.data.images.remove(img)
    st.file_format = 'PNG'
    st.color_mode = 'RGBA'
    print('ROOMS_WEBP %s %dx%d q=%d bytes=%d' % (os.path.relpath(dst, L.ROOT), w, h, q, size))
    return size, q, (w, h)


def calm_stats(master, x=(0.2, 0.8), y=(0.2, 0.8)):
    """Mean and standard deviation of brightness (0..1) inside the given fraction of the picture
    (y counted from the top). Used to check that the centre of a backdrop stays light and calm."""
    px = _pixels(master)
    h, w = px.shape[:2]
    reg = px[h - int(h * y[1]):h - int(h * y[0]), int(w * x[0]):int(w * x[1]), :3]
    lum = reg @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    return float(lum.mean()), float(lum.std()), float(lum.min())


# ---------------------------------------------------------------- shapes

def mesh_obj(name, verts, faces, material, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return L._register(o, material, smooth=smooth)


def prism(outline, y, depth, material, bevel=0.0):
    """Flat shape in the front (XZ) plane, given as a list of (x, z) points, extruded `depth` along Y."""
    n = len(outline)
    vs = [(x, y - depth / 2, z) for x, z in outline] + [(x, y + depth / 2, z) for x, z in outline]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    fs += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    o = mesh_obj('prism', vs, fs, material)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 2
        m.limit_method = 'ANGLE'
    return o


def half_disc(x, y, z, r, depth, material, verts=10):
    """Lower half of a disc facing -Y (an awning flap), flat edge on top at height z."""
    pts = [(x + r * math.cos(math.pi + math.pi * i / verts), z + r * math.sin(math.pi + math.pi * i / verts))
           for i in range(verts + 1)]
    return prism(pts, y, depth, material)


def flat_caps(o):
    for p in o.data.polygons:
        if len(p.vertices) > 4:
            p.use_smooth = False
    return o


def post(loc, r, h, material, verts=12):
    x, y, z = loc
    return flat_caps(cyl((x, y, z + h / 2), r, h, material, verts=verts))


def string(points, r, material):
    """A thin rope through the given points (a curve with a round bevel)."""
    cu = bpy.data.curves.new('rope', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 2
    sp = cu.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    o = bpy.data.objects.new('rope', cu)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(L._as_mat(material))
    return o


def sag(a, b, drop, n=24):
    """Points of a hanging rope from a to b that sags `drop` units in the middle."""
    out = []
    for i in range(n + 1):
        t = i / n
        p = Vector(a).lerp(Vector(b), t)
        p.z -= drop * 4 * t * (1 - t)
        out.append(tuple(p))
    return out


def gradient_mat(name, stops, axis='Z', lo=0.0, hi=1.0, screen=False):
    """Unlit emission material whose colour runs through `stops` [(t, hex), ...] along a world axis
    from `lo` to `hi` (screen=True: along the picture height, 0 = bottom, 1 = top).
    Emission strength 1 with the Standard view shows the colours exactly."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    if screen:
        geo = nt.nodes.new('ShaderNodeTexCoord')
        src, axis = geo.outputs['Window'], 'Y'
    else:
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        src = geo.outputs['Position']
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = lo
    mr.inputs['From Max'].default_value = hi
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'EASE'
    els = ramp.color_ramp.elements
    while len(els) < len(stops):
        els.new(0.5)
    for el, (t, hx) in zip(els, stops):
        el.position = t
        el.color = (*L.rgb(hx), 1)
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = 1.0
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(src, sep.inputs[0])
    nt.links.new(sep.outputs[axis], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return m


def bounds(objs=None):
    """World-space bounding box (lo, hi) of the given objects (default: every mesh in the scene)."""
    bpy.context.view_layer.update()
    objs = objs or [o for o in bpy.context.scene.objects if o.type in ('MESH', 'CURVE')]
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def move(objs, M):
    """Apply a matrix to objects built around the origin."""
    bpy.context.view_layer.update()
    for o in objs:
        o.matrix_world = M @ o.matrix_world


class grp:
    """Build parts around the origin, then move them as one: `with grp(x, y, z, rz=..., s=...):`."""

    def __init__(self, x=0.0, y=0.0, z=0.0, rx=0.0, ry=0.0, rz=0.0, s=1.0):
        self.M = (Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y')
                  @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Scale(s, 4))

    def __enter__(self):
        self.n = len(L._parts)
        self.extra = set(bpy.context.scene.objects)
        return self

    def __exit__(self, *exc):
        new = [o for o in bpy.context.scene.objects if o not in self.extra]
        move(new, self.M)
        return False
