"""The home island's water wheel: one wheel of radius 1 (the paddles' outer edge) around the origin, axle along the
glTF z axis, so the game draws every wheel of the manifest from this one file, scaled by its r.

    blender -b --factory-startup --python art/blender/home/water_wheel.py -- \
        --out apps/web/public/assets/island-c [--render DIR]

Look: the island's dark timber, iron hoops on the rims, iron axle, brass hub caps. Two rims, eight spokes a side,
16 paddles between the rims, an axle that reaches AXLE_OUT beyond each side. Budget: MAX_TRIS triangles, three
materials out of the existing slots (slot:timber, slot:rock, slot:brass), no images.

Blender axes: the wheel stands in the x-z plane with its axle along y; the glTF export (y up) turns Blender -y into
glTF +z, so the axle is the file's z axis and a turn about +z is a turn in the file's x-y plane.
"""
import math
import os
import types

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_RECIPE = os.path.join(HERE, '..', 'island_c', 'build.py')


def load_home_recipe():
    src = open(HOME_RECIPE, encoding='utf-8').read().rstrip()
    if not src.endswith('\nmain()'):
        raise RuntimeError('island_c/build.py no longer ends with main(): the wheel recipe cannot load it')
    mod = types.ModuleType('island_c_build')
    mod.__file__ = os.path.abspath(HOME_RECIPE)
    exec(compile(src[:-len('main()')], mod.__file__, 'exec'), mod.__dict__)
    return mod


C = load_home_recipe()

MAX_TRIS = 900
MAX_DRAWS = 3
G = 'wheel'

WIDTH = 0.45                       # paddle width along the axle (0.45 x r, the contract)
RIM_Y = 0.2                        # each rim's centre along the axle
RIM_T = 0.07                       # a rim's thickness along the axle
RIM_IN, RIM_OUT = 0.74, 0.84       # a rim's inner and outer radius; its outer face is the iron hoop
PADDLE_IN, PADDLE_T = 0.6, 0.05    # paddles run from PADDLE_IN to radius 1
PADDLES, SPOKES, SEGS = 16, 8, 16
HUB_R, HUB_L = 0.15, 0.5
AXLE_R, AXLE_OUT = 0.065, 0.35


def ring(name, y, t, r0, r1, n=SEGS, phase=0.0):
    """A closed rim of n segments in the x-z plane at axle position y: timber, its outer face iron (the hoop)."""
    verts, faces = [], []
    for i in range(n):
        a = phase + 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        for r in (r0, r1):
            for yy in (y - t / 2, y + t / 2):
                verts.append((r * c, yy, r * s))     # index 4i + 2*(r is outer) + (yy is +)
    outer = []
    for i in range(n):
        j = (i + 1) % n
        A = lambda k, ro, yp: 4 * k + 2 * ro + yp
        faces.append((A(i, 0, 0), A(j, 0, 0), A(j, 0, 1), A(i, 0, 1)))           # inner face
        faces.append((A(i, 1, 1), A(j, 1, 1), A(j, 1, 0), A(i, 1, 0)))           # outer face (iron)
        outer.append(len(faces) - 1)
        faces.append((A(i, 0, 1), A(j, 0, 1), A(j, 1, 1), A(i, 1, 1)))           # + side
        faces.append((A(i, 1, 0), A(j, 1, 0), A(j, 0, 0), A(i, 0, 0)))           # - side
    o = C.mesh(name, verts, faces, 'timber_dark', G, smooth=False)
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(C.M['iron'][0])
    for k in outer:
        me.polygons[k].material_index = 1
    me.update()
    return o


def radial_box(name, a, r0, r1, y, w_y, t, mkey):
    """A board from radius r0 to r1 at angle a (in the x-z plane), w_y along the axle, t thick across."""
    rm = (r0 + r1) / 2
    return C.box((rm * math.cos(a), y, rm * math.sin(a)), (r1 - r0, w_y, t), mkey, G, rot=(0, -a, 0))


def build():
    parts_from = len(C.PARTS)
    for sgn in (-1, 1):
        ring('wheel_rim', sgn * RIM_Y, RIM_T, RIM_IN, RIM_OUT)
    # paddles between and a little past the rims, set between the spokes
    for i in range(PADDLES):
        a = 2 * math.pi * (i + 0.5) / PADDLES
        radial_box('wheel_paddle', a, PADDLE_IN, 1.0, 0.0, WIDTH, PADDLE_T, 'timber_dark')
    # spokes, hub to rim, on both sides
    for sgn in (-1, 1):
        for i in range(SPOKES):
            a = 2 * math.pi * i / SPOKES
            radial_box('wheel_spoke', a, HUB_R * 0.8, RIM_IN + 0.03, sgn * RIM_Y, 0.06, 0.07, 'timber_dark')
    # hub (timber), axle (iron), brass caps on the axle's ends, iron collars where the axle leaves the hub
    rot = (math.pi / 2, 0, 0)
    C.cyl((0, 0, 0), HUB_R, HUB_L, 'timber_dark', G, verts=8, rot=rot, smooth=False)
    total = WIDTH + 2 * AXLE_OUT
    C.cyl((0, 0, 0), AXLE_R, total, 'iron', G, verts=8, rot=rot, smooth=False)
    for sgn in (-1, 1):
        C.cyl((0, sgn * (HUB_L / 2 + 0.02), 0), HUB_R * 0.85, 0.04, 'iron', G, verts=8, rot=rot, smooth=False)
        cap_y = sgn * (total / 2 + 0.03)
        C.cyl((0, cap_y, 0), AXLE_R * 1.6, 0.1, 'brass', G, verts=8, r_top=AXLE_R * 0.6,
              rot=(-sgn * math.pi / 2, 0, 0), smooth=False)
    return C.PARTS[parts_from:]


def main():
    out_dir = C.arg('--out', None)
    if not out_dir:
        raise SystemExit('usage: blender -b --python water_wheel.py -- --out DIR [--render DIR]')
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    C.T.make_standins(force=False)
    C.make_materials()
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k
    parts = build()
    C.bake(parts)
    for o in parts:
        C.box_uv(o)
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
    wheel = C.join(parts, 'wheel')
    path = os.path.join(out_dir, 'wheel.glb')
    C.set_sides(set())
    C.export_selected(path, [wheel])
    stats = C.check_file(path, set())
    print('WHEEL', stats)
    if stats['tris'] > MAX_TRIS or stats['drawCalls'] > MAX_DRAWS:
        raise RuntimeError('wheel.glb has %d triangles and %d draw calls, budget %d and %d' % (stats['tris'], stats['drawCalls'], MAX_TRIS, MAX_DRAWS))
    render_dir = C.arg('--render', None)
    if render_dir:
        render(wheel, render_dir)


def render(wheel, out_dir):
    """Stills of the wheel alone (checks only): a three-quarter view and the game's angle."""
    sc = bpy.context.scene
    C.setup_world(sc)
    C.setup_lights(sc)
    C.setup_render(sc, quick=True)
    sc.render.resolution_x, sc.render.resolution_y = 1200, 900
    from mathutils import Vector
    for name, loc in (('three_quarter', (3.2, -3.4, 1.6)), ('game', (0.0, -2.9, 3.0)), ('side', (0.0, -4.5, 0.3))):
        cd = bpy.data.cameras.new(name)
        cd.lens = 50
        cam = bpy.data.objects.new(name, cd)
        bpy.context.collection.objects.link(cam)
        cam.location = loc
        cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam
        sc.render.filepath = os.path.join(out_dir, 'wheel_blender_%s.png' % name)
        bpy.ops.render.render(write_still=True)
        print('RENDERED', sc.render.filepath)


main()
