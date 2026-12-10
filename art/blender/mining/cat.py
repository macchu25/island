"""The mining island's cat (a sample): an orange tabby in the monsters' rounded toy look, built from named parts so
the game can walk it (apps/web/src/mining/MiningCat.tsx).

  blender -b --python art/blender/mining/cat.py -- --out apps/web/public/assets/mining [--render DIR]

The file cat.glb holds one node tree:

  cat            the root, on the ground (y = 0), looking along +z in the game (Blender -Y)
    body         the trunk
    head         turns about the neck
    tail-1       swings about the rump
      tail-2     swings about the tail's middle
    leg-fl leg-fr leg-bl leg-br   each swings about its hip

Every moving part's origin is its joint, so a rotation of the node is the joint's motion. The recipe checks the
origins, the size and the triangle count and prints CAT_OK with them; it raises on a miss.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import chemilib as L  # noqa: E402

FUR, FUR_DARK, CREAM, PINK = '#E9983B', '#C8701F', '#FBE9CC', '#F2A0AE'
MAX_TRIS = 5000

# Joints (Blender axes: x right, -y forward, z up), all on the model at rest.
NECK = (0.0, -0.22, 0.40)
RUMP = (0.0, 0.27, 0.37)
TAIL_MID = (0.0, 0.40, 0.56)
HIP_Z = 0.22
HIPS = {'leg-fl': (0.10, -0.17, HIP_Z), 'leg-fr': (-0.10, -0.17, HIP_Z), 'leg-bl': (0.10, 0.19, HIP_Z), 'leg-br': (-0.10, 0.19, HIP_Z)}
JOINTS = {'body': (0.0, 0.0, 0.0), 'head': NECK, 'tail-1': RUMP, 'tail-2': TAIL_MID, **HIPS}


def arg(name, default=None):
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return argv[argv.index(name) + 1] if name in argv else default


def part(name, build):
    """Everything `build` makes becomes one object named `name`, its origin at the part's joint."""
    L._parts.clear()
    build()
    o = L._join()
    o.name = name
    o.data.name = name
    bpy.context.scene.cursor.location = JOINTS[name]
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return o


def body():
    fur, dark, cream = L.mat(FUR, rough=0.8), L.mat(FUR_DARK, rough=0.8), L.mat(CREAM, rough=0.85)
    cx, cz, r, sx, sy, sz = 0.0, 0.30, 0.2, 0.9, 1.45, 0.85
    L.sphere((cx, 0.02, cz), r, fur, scale=(sx, sy, sz))
    L.sphere((0, 0.0, 0.245), 0.16, cream, scale=(0.82, 1.35, 0.62), segs=14, rings=8)          # belly
    L.sphere((0, -0.2, 0.29), 0.125, cream, scale=(1.0, 0.7, 1.0), segs=14, rings=8)            # chest bib
    for y in (-0.07, 0.06, 0.18):                                                              # tabby bands over the back
        k = math.sqrt(max(0.05, 1 - ((y - 0.02) / (r * sy)) ** 2))
        o = L.torus((0, y, cz), 1.0, 0.11, dark, rot=(math.pi / 2, 0, 0), scale=(r * sx * k * 0.955, r * sz * k * 0.955, 0.2),
                    major_segs=16, minor_segs=4)
        bm = bmesh.new()                    # keep the upper part of the ring (the ring's own y is the model's up)
        bm.from_mesh(o.data)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0.25, 0), plane_no=(0, 1, 0), clear_inner=True)
        bm.to_mesh(o.data)
        bm.free()


def head():
    fur, dark, cream, pink = L.mat(FUR, rough=0.8), L.mat(FUR_DARK, rough=0.8), L.mat(CREAM, rough=0.85), L.mat(PINK, rough=0.7)
    skull = L.sphere((0, -0.35, 0.51), 0.19, fur, scale=(1.1, 0.95, 0.92), segs=20, rings=12)
    for s in (-1, 1):
        L.cyl((s * 0.115, -0.34, 0.685), 0.075, 0.15, fur, rot=(0.0, s * 0.3, 0), r_top=0.0, verts=8)
        L.cyl((s * 0.115, -0.365, 0.675), 0.046, 0.1, pink, rot=(0.12, s * 0.3, 0), r_top=0.0, verts=6)
        L.sphere((s * 0.07, -0.41, 0.665), 0.03, dark, scale=(0.5, 1.6, 0.6), segs=8, rings=5)   # forehead stripes
    L.sphere((0, -0.42, 0.675), 0.03, dark, scale=(0.5, 1.6, 0.6), segs=8, rings=5)
    L.sphere((0, -0.505, 0.455), 0.078, cream, scale=(1.35, 0.7, 0.85), segs=12, rings=7)
    L.face(0.535, dx=0.088, eye_r=0.042, eye='round', mouth='none', blush=True, on=[skull])
    L.sphere((0, -0.565, 0.478), 0.02, pink, scale=(1.2, 0.8, 0.8), segs=8, rings=5)           # nose


def tail_1():
    L.capsule(RUMP, TAIL_MID, 0.04, L.mat(FUR, rough=0.8), verts=8)


def tail_2():
    tip = (0.0, 0.37, 0.75)
    L.capsule(TAIL_MID, tip, 0.037, L.mat(FUR, rough=0.8), verts=8)
    L.sphere(tip, 0.043, L.mat(CREAM, rough=0.85), segs=8, rings=5)


def leg(name):
    x, y, z = HIPS[name]

    def build():
        L.capsule((x, y, z), (x, y, 0.06), 0.052, L.mat(FUR, rough=0.8), verts=8)
        L.sphere((x, y - 0.025, 0.036), 0.056, L.mat(CREAM, rough=0.85), scale=(1.0, 1.3, 0.64), segs=10, rings=6)   # sock
    return build


def render(objs, out_dir):
    """A 3/4 view of the whole cat, to judge the look before it is in the game."""
    sc = L._setup_render(640, 24)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.80, 0.88, 1.0, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    sc.world = world
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    L._active().data.materials.append(L.mat('#EAF6DA', rough=0.9))
    bpy.ops.object.light_add(type='SUN', location=(3, -4, 6), rotation=(math.radians(45), 0, math.radians(35)))
    L._active().data.energy = 3.2
    os.makedirs(out_dir, exist_ok=True)
    for tag, at in (('front', (1.25, -1.9, 0.95)), ('side', (2.3, 0.1, 0.6))):
        bpy.ops.object.camera_add(location=at)
        cam = L._active()
        cam.data.lens = 60
        L._look_at(cam, (0, -0.05, 0.36))
        sc.camera = cam
        sc.render.filepath = os.path.join(out_dir, 'cat_%s.png' % tag)
        bpy.ops.render.render(write_still=True)


def main():
    L.reset()
    out_dir = os.path.abspath(arg('--out', os.path.join(L.ROOT, 'apps', 'web', 'public', 'assets', 'mining')))
    objs = {n: part(n, b) for n, b in (('body', body), ('head', head), ('tail-1', tail_1), ('tail-2', tail_2),
                                        *((n, leg(n)) for n in HIPS))}
    bpy.ops.object.empty_add(location=(0, 0, 0))
    root = L._active()
    root.name = 'cat'
    for n, o in objs.items():
        parent = objs['tail-1'] if n == 'tail-2' else root
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()

    # Checks: joints, size, feet on the ground, triangles.
    bpy.context.view_layer.update()
    for n, o in objs.items():
        if (o.matrix_world.translation - Vector(JOINTS[n])).length > 1e-4:
            raise RuntimeError('%s: origin %s is not its joint %s' % (n, tuple(o.matrix_world.translation), JOINTS[n]))
    pts = [o.matrix_world @ v.co for o in objs.values() for v in o.data.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    if abs(lo.z) > 0.02:
        raise RuntimeError('the feet are at %.3f, not on the ground' % lo.z)
    tris = sum(len(p.vertices) - 2 for o in objs.values() for p in o.data.polygons)
    if tris > MAX_TRIS:
        raise RuntimeError('%d triangles, budget is %d' % (tris, MAX_TRIS))

    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'cat.glb')
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for o in objs.values():
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_animations=False, export_extras=False, export_draco_mesh_compression_enable=False)
    info = dict(file='cat.glb', tris=tris, bytes=os.path.getsize(path), height=round(hi.z, 3), length=round(hi.y - lo.y, 3),
                width=round(hi.x - lo.x, 3), hipHeight=HIP_Z, nodes=['cat', *objs])
    print('CAT_OK %s' % json.dumps(info))
    if arg('--render'):
        render(objs, os.path.abspath(arg('--render')))


main()
