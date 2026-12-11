"""The mining island's cat (a sample): a fat orange tabby in the monsters' rounded toy look. One continuous skin
over a skeleton, so the game can bend it (apps/web/src/mining/MiningCat.tsx walks it; no animation is stored here).

  blender -b --python art/blender/mining/cat.py -- --out apps/web/public/assets/mining [--render DIR]

The file cat.glb holds one armature `cat` on the ground (y = 0), looking along +z in the game (Blender -Y), with one
skinned mesh. The bones:

  body                      the whole trunk: bob, roll, pitch
    pelvis                  the back half; carries the back legs and the tail
      tail1 tail2 tail3 tail4
      legBL1 legBL2 pawBL   thigh, shin, paw (the paw's joint is the ankle)
      legBR1 legBR2 pawBR
    chest                   the front half; carries the front legs and the head
      head
        earL earR
      legFL1 legFL2 pawFL
      legFR1 legFR2 pawFR
    belly                   the hanging belly: swings and bounces behind the walk

Skin weights are computed here from each bone's region (BONES below), not by Blender's automatic weights, so they
are the same on every run. The recipe checks the weights, the size and the triangle count and prints CAT_OK; it
raises on a miss.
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

FUR, FUR_DARK, CREAM, PINK = '#EFA04A', '#BE681D', '#FFF0DA', '#F4A3B2'
MAX_TRIS = 6000
SKIN_TRIS = 3400

# Blender axes: x to the cat's left, -y forward, z up. Sizes are the model's own (the game scales the cat).
FRONT_Y, BACK_Y = -0.20, 0.22
FRONT_X, BACK_X = 0.16, 0.18
HIP_Z, KNEE_Z, ANKLE_Z = 0.33, 0.16, 0.04
TAIL = [(0, 0.38, 0.31), (0, 0.50, 0.36), (0, 0.575, 0.48), (0, 0.585, 0.62), (0, 0.54, 0.75)]
EAR_FROM, EAR_TO = (0.14, -0.39, 0.66), (0.178, -0.39, 0.83)


def ell(c, r):
    """A bone's region as an ellipsoid: 1 on its surface, less inside."""
    return lambda p: math.sqrt(sum(((p[i] - c[i]) / r[i]) ** 2 for i in range(3)))


def seg(a, b, r):
    """A bone's region as a rounded stick of radius r: 1 on its surface."""
    a, b = Vector(a), Vector(b)
    d = b - a

    def f(p):
        t = max(0.0, min(1.0, (Vector(p) - a).dot(d) / d.length_squared))
        return (Vector(p) - (a + d * t)).length / r
    return f


def mirror(p, s):
    return (p[0] * s, p[1], p[2])


# name: (head, tail, parent, region). A bone without a region moves no skin of its own.
BONES = {
    'body': ((0, 0.03, 0.31), (0, 0.03, 0.43), None, None),
    'pelvis': ((0, 0.03, 0.31), (0, 0.30, 0.31), 'body', ell((0, 0.17, 0.32), (0.33, 0.29, 0.28))),
    'chest': ((0, 0.03, 0.31), (0, -0.20, 0.33), 'body', ell((0, -0.12, 0.32), (0.31, 0.27, 0.27))),
    'belly': ((0, 0.04, 0.26), (0, 0.04, 0.10), 'body', ell((0, 0.05, 0.14), (0.23, 0.28, 0.085))),
    'head': ((0, -0.25, 0.42), (0, -0.42, 0.52), 'chest', ell((0, -0.41, 0.49), (0.27, 0.22, 0.21))),
}
for i in range(4):
    BONES['tail%d' % (i + 1)] = (TAIL[i], TAIL[i + 1], 'tail%d' % i if i else 'pelvis', seg(TAIL[i], TAIL[i + 1], 0.07))
for side, s in (('L', 1), ('R', -1)):
    BONES['ear' + side] = (mirror(EAR_FROM, s), mirror(EAR_TO, s), 'head', seg(mirror(EAR_FROM, s), mirror(EAR_TO, s), 0.075))
    for end, x, y, parent in (('F', FRONT_X, FRONT_Y, 'chest'), ('B', BACK_X, BACK_Y, 'pelvis')):
        n = end + side
        hip, knee, ankle = (x * s, y, HIP_Z), (x * s, y, KNEE_Z), (x * s, y, ANKLE_Z)
        toe = (x * s, y - 0.08, ANKLE_Z)
        BONES['leg%s1' % n] = (hip, knee, parent, seg(hip, knee, 0.07))
        BONES['leg%s2' % n] = (knee, ankle, 'leg%s1' % n, seg(knee, (x * s, y, 0.09), 0.075))
        BONES['paw' + n] = (ankle, toe, 'leg%s2' % n, seg((x * s, y + 0.01, 0.035), (x * s, y - 0.06, 0.035), 0.075))

SHARP = 8           # how fast a bone's pull falls off outside its region
KEEP = 0.03         # a pull under this share of the total is dropped


def weights(p):
    """The bones that move a point of the skin, and how much each: at most 4, summing to 1."""
    pull = {n: 1.0 / (b[3](p) ** SHARP + 0.05) for n, b in BONES.items() if b[3]}
    total = sum(pull.values())
    top = sorted(((w, n) for n, w in pull.items() if w >= KEEP * total), reverse=True)[:4]
    total = sum(w for w, _ in top)
    return {n: w / total for w, n in top}


def arg(name, default=None):
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return argv[argv.index(name) + 1] if name in argv else default


def shapes():
    """The soft shapes the skin is fused from. Each keeps its colour in the skin."""
    fur, cream = L.mat(FUR, rough=0.8), L.mat(CREAM, rough=0.85)
    L.sphere((0, 0.04, 0.33), 0.30, fur, scale=(1.08, 1.18, 0.86))                       # trunk
    L.sphere((0, 0.17, 0.31), 0.28, fur, scale=(1.14, 0.95, 0.90))                       # rump
    L.sphere((0, -0.16, 0.31), 0.24, fur, scale=(1.12, 1.0, 1.0))                       # chest
    L.sphere((0, 0.05, 0.205), 0.26, cream, scale=(1.0, 1.12, 0.5))                     # hanging belly
    L.sphere((0, -0.31, 0.29), 0.13, cream, scale=(1.1, 0.75, 1.0))                      # bib
    skull = L.sphere((0, -0.40, 0.50), 0.215, fur, scale=(1.12, 0.95, 0.90), segs=20, rings=12)
    front = [skull]
    for s in (-1, 1):
        front.append(L.sphere((s * 0.155, -0.47, 0.42), 0.095, fur, scale=(1.05, 0.9, 0.85)))   # cheeks
        ear = L.cyl((s * 0.155, -0.39, 0.735), 0.095, 0.21, fur, rot=(0.0, s * 0.3, 0), r_top=0.012, verts=10)
        ear['soft'] = True
        L.sphere((s * 0.235, 0.20, 0.24), 0.15, fur, scale=(0.7, 1.1, 1.0))               # haunches
        for x, y in ((FRONT_X, FRONT_Y), (BACK_X, BACK_Y)):
            L.capsule((s * x, y, 0.20), (s * x, y, 0.075), 0.072, fur, verts=10)
            L.sphere((s * x, y - 0.035, 0.047), 0.078, cream, scale=(1.0, 1.3, 0.6))     # paws
    front.append(L.sphere((0, -0.575, 0.43), 0.07, cream, scale=(1.5, 0.6, 0.85)))       # muzzle
    for a, b in zip(TAIL, TAIL[1:]):
        L.capsule(a, b, 0.06, fur, verts=10)
    L.sphere(TAIL[-1], 0.07, cream)                                                       # tail tip
    return front


def fuse():
    """All the soft shapes become one skin (chemilib's voxel fuse); returns it."""
    L.MAX_TRIS, L.FUSE_MAX_TRIS = MAX_TRIS, SKIN_TRIS
    if L._fuse_soft() != 1:
        raise RuntimeError('the cat did not fuse into one skin: some shape does not touch the rest')
    skin = [o for o in L._parts if 'Col' in o.data.color_attributes]
    if len(skin) != 1:
        raise RuntimeError('%d skins, expected one' % len(skin))
    return skin[0]


def face(skin):
    """Eyes, cheeks, nose, mouth and the ears' insides, stuck on the finished skin. Returns the hard parts by bone."""
    before = set(L._parts)
    L.face(0.535, dx=0.105, eye_r=0.05, eye='round', mouth='none', blush=True, on=[skin])
    pink = L.mat(PINK, rough=0.7)
    nose, _, _ = L.stick(0, 0.468, 0.024, pink, squash=0.6, scale=(1.25, 0.8), on=[skin])
    for s in (-1, 1):                                                                     # the mouth: two small arcs
        loc, n = L._hit(s * 0.021, 0.437, [skin])
        bpy.ops.mesh.primitive_torus_add(major_radius=0.021, minor_radius=0.0055, major_segments=10, minor_segments=4,
                                         location=tuple(loc - n * 0.003), rotation=(math.pi / 2, 0, 0))
        t = L._active()
        bm = bmesh.new()
        bm.from_mesh(t.data)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_outer=True)
        bm.to_mesh(t.data)
        bm.free()
        L._register(t, L.DARK)
    head = [o for o in L._parts if o not in before]
    ears = {}
    for side, s in (('L', 1), ('R', -1)):
        o, _, _ = L.stick(s * 0.168, 0.745, 0.05, pink, squash=0.3, scale=(0.72, 1.25), on=[skin])
        ears['ear' + side] = [o]
    return {'head': head, **ears}


def decal(skin, planes, name):
    """A dark marking: the piece of the skin inside the planes (each given as point, outward normal), lifted a
    hair off the skin so it bends with it. Clean edges, whatever the skin's own triangles are."""
    bm = bmesh.new()
    bm.from_mesh(skin.data)
    for co, no in planes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=Vector(no).normalized(), clear_outer=True)
    if not bm.faces:
        bm.free()
        raise RuntimeError('marking %s cut nothing out of the skin' % name)
    bm.normal_update()
    col = bm.verts.layers.float_color['Col']
    dark = (*L.rgb(FUR_DARK), 1.0)
    for v in bm.verts:
        v.co += v.normal * 0.0035
        v[col] = dark
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.matrix_world = skin.matrix_world.copy()
    me.materials.append(skin.data.materials[0])
    for p in me.polygons:
        p.use_smooth = True
    L._parts.append(o)
    return o


def markings(skin):
    out = []
    z0, k = 0.40, 0.16                    # a back stripe is a wedge: widest on the spine, closing at z0 on the flanks
    for i, y in enumerate((-0.10, 0.03, 0.16, 0.29)):
        out.append(decal(skin, [((0, y, z0), (0, 1, -k)), ((0, y, z0), (0, -1, -k)), ((0, 0, 0.70), (0, 0, 1))], 'stripe-%d' % i))
    for i, x in enumerate((-0.062, 0.0, 0.062)):                                          # forehead
        w = 0.015 if x else 0.018
        out.append(decal(skin, [((x + w, 0, 0), (1, 0, 0)), ((x - w, 0, 0), (-1, 0, 0)), ((0, 0, 0.625), (0, 0, -1)),
                                ((0, -0.33, 0), (0, 1, 0)), ((0, -0.52, 0), (0, -1, 0))], 'brow-%d' % i))
    for i, z in enumerate((0.49, 0.585, 0.67)):                                           # tail rings
        out.append(decal(skin, [((0, 0, z), (0, 0, -1)), ((0, 0, z + 0.042), (0, 0, 1)), ((0, 0.47, 0), (0, -1, 0))], 'ring-%d' % i))
    return out


def bind(o, only=None):
    """Vertex groups for an object: each vertex by its place, or the whole object to one bone."""
    for n in BONES:
        o.vertex_groups.new(name=n)
    mw = o.matrix_world
    for v in o.data.vertices:
        for n, w in ({only: 1.0} if only else weights(tuple(mw @ v.co))).items():
            o.vertex_groups[n].add([v.index], w, 'REPLACE')


def rig():
    data = bpy.data.armatures.new('cat')
    arm = bpy.data.objects.new('cat', data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (head, tail, parent, _) in BONES.items():
        b = data.edit_bones.new(n)
        b.head, b.tail = head, tail
        if parent:
            b.parent = data.edit_bones[parent]
            b.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def check(mesh):
    """Weights: every vertex bound, at most 4 bones, summing to 1; the legs do not pull the belly."""
    names = [g.name for g in mesh.vertex_groups]
    worst_belly = 0.0
    for v in mesh.data.vertices:
        gs = [(names[g.group], g.weight) for g in v.groups if g.weight > 0]
        if not gs or len(gs) > 4 or abs(sum(w for _, w in gs) - 1) > 1e-3:
            raise RuntimeError('vertex %d at %s is bound to %s' % (v.index, tuple(v.co), gs))
        if abs(v.co.x) < 0.06 and v.co.z < 0.2 and FRONT_Y + 0.08 < v.co.y < BACK_Y - 0.08:      # the belly between the leg pairs
            worst_belly = max(worst_belly, sum(w for n, w in gs if n.startswith(('leg', 'paw'))))
    if worst_belly > 0.05:
        raise RuntimeError('the legs pull the belly: a belly vertex is %.2f on leg bones' % worst_belly)
    return worst_belly


def render(out_dir):
    """Three views of the whole cat, to judge the look before it is in the game."""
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
    for tag, at in (('front', (1.35, -2.1, 1.0)), ('side', (2.6, 0.05, 0.62)), ('back', (-1.5, 2.0, 1.25))):
        bpy.ops.object.camera_add(location=at)
        cam = L._active()
        cam.data.lens = 60
        L._look_at(cam, (0, 0.0, 0.38))
        sc.camera = cam
        sc.render.filepath = os.path.join(out_dir, 'cat_%s.png' % tag)
        bpy.ops.render.render(write_still=True)


def main():
    L.reset()
    out_dir = os.path.abspath(arg('--out', os.path.join(L.ROOT, 'apps', 'web', 'public', 'assets', 'mining')))
    shapes()
    skin = fuse()
    loose = [o for o in L._parts if o is not skin]            # too small to fuse: none expected
    if loose:
        raise RuntimeError('shapes left outside the skin: %s' % [o.name for o in loose])
    hard = face(skin)
    marks = markings(skin)

    bpy.ops.object.select_all(action='DESELECT')
    for o in L._parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = skin
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in [skin, *marks]:
        bind(o)
    for bone, objs in hard.items():
        for o in objs:
            bind(o, only=bone)
    bpy.ops.object.select_all(action='DESELECT')
    for o in L._parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = skin
    bpy.ops.object.join()
    mesh = L._active()
    mesh.name = mesh.data.name = 'cat-skin'
    belly_pull = check(mesh)

    pts = [v.co for v in mesh.data.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    if abs(lo.z) > 0.02:
        raise RuntimeError('the feet are at %.3f, not on the ground' % lo.z)
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    if tris > MAX_TRIS:
        raise RuntimeError('%d triangles, budget is %d' % (tris, MAX_TRIS))

    arm = rig()
    mesh.parent = arm
    mod = mesh.modifiers.new('rig', 'ARMATURE')
    mod.object = arm

    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, 'cat.glb')
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_animations=False, export_extras=False, export_skins=True,
                              export_draco_mesh_compression_enable=False)
    info = dict(file='cat.glb', tris=tris, bytes=os.path.getsize(path), height=round(hi.z, 3), length=round(hi.y - lo.y, 3),
                width=round(hi.x - lo.x, 3), bones=list(BONES), materials=len(mesh.data.materials), bellyPull=round(belly_pull, 3))
    print('CAT_OK %s' % json.dumps(info))
    if arg('--render'):
        render(os.path.abspath(arg('--render')))


main()
