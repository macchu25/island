"""The base of the mining island's cats: an upright, chubby, big-headed cat in the monsters' rounded toy look, as
one continuous skin over a skeleton. A cat's own recipe (art/blender/mining/cats/<name>.py) picks the colours and
adds the costume; the game bends the skeleton (apps/web/src/mining/catRig.ts). No animation is stored.

    import catlib as C
    cat = C.Cat(dict(body='#EFA04A', belly='#FFF0DA'))     # the soft shapes of the body, coloured by the palette
    # ... more SOFT shapes here (chemilib spheres that touch the body) are fused into the skin, with their colour
    cat.fuse()                                             # one skin
    cat.face()                                             # eyes, cheeks, nose, mouth, the ears' insides
    with cat.on('head'):                                   # every chemilib shape made in here moves with that bone
        L.sphere(...)
    with cat.on('*'):                                      # ... or bends with the skin under it (scarf, belt, cloak)
        L.torus(...)
    cat.finish('cat-<name>', out_dir, render_dir)          # checks, cat-<name>.glb, pictures

Blender axes: x to the cat's LEFT, -y is FORWARD (the face), z up; the feet stand on z = 0. Place costume parts
from the joints in J and the sizes below, or stick them to the skin (chemilib `stick`, `_hit` with on=[cat.skin]):
never from numbers copied out of a picture, so a part stays in place if the base changes.

The file <name>.glb holds one armature `cat` with one skinned mesh. The bones (BONES) are the contract with the
game; `cape` moves no skin of the base (a costume may hang parts on it, the game swings it behind the walk).
"""
import contextlib
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import chemilib as L  # noqa: E402

MAX_TRIS = 7500
MAX_BYTES = 450_000
MAX_MATERIALS = 8
SKIN_TRIS = 3000

PALETTE = dict(body='#EFA04A', belly='#FFF0DA', head='#EFA04A', muzzle='#FFF0DA', ears='#EFA04A', arms='#EFA04A',
               hands='#FFF0DA', legs='#EFA04A', feet='#FFF0DA', tail='#EFA04A', tail_tip='#FFF0DA', inner_ear='#F4A3B2',
               nose='#F4A3B2', eyes=L.DARK)

# Joints and sizes, in the model's own units (the game scales the cat). s = 1 is the cat's left, -1 its right.
HIPS, CHEST, NECK, CROWN = (0, 0, 0.25), (0, 0, 0.36), (0, 0, 0.52), (0, 0, 0.74)
HEAD = (0, -0.01, 0.66)             # the middle of the head; it is about 0.55 wide, 0.46 deep, 0.42 tall
HEAD_R = (0.275, 0.23, 0.21)
TORSO = (0, 0, 0.35)                # the middle of the trunk; about 0.44 wide, 0.40 deep, from z 0.14 to 0.56
TORSO_R = (0.22, 0.20, 0.21)
TAIL = [(0, 0.16, 0.24), (0, 0.29, 0.23), (0, 0.37, 0.31), (0, 0.41, 0.44)]


def side(p, s):
    return (p[0] * s, p[1], p[2])


SHOULDER, ELBOW, HAND = (0.19, 0, 0.46), (0.25, -0.005, 0.385), (0.285, -0.02, 0.31)
HIP, KNEE, ANKLE, TOE = (0.105, 0, 0.24), (0.105, -0.01, 0.145), (0.105, 0, 0.05), (0.105, -0.10, 0.035)
EAR, EAR_TIP = (0.14, 0, 0.81), (0.19, 0, 0.96)
CAPE = ((0, 0.13, 0.50), (0, 0.21, 0.22))

# The joints a costume may want, by name: J['handR'], J['shoulderL'], J['earL'], ...
J = dict(hips=HIPS, chest=CHEST, neck=NECK, crown=CROWN, head=HEAD, torso=TORSO, tailBase=TAIL[0], tailTip=TAIL[-1])
for _n, _s in (('L', 1), ('R', -1)):
    for _k, _p in (('shoulder', SHOULDER), ('elbow', ELBOW), ('hand', HAND), ('hip', HIP), ('knee', KNEE), ('ankle', ANKLE),
                   ('toe', TOE), ('ear', EAR), ('earTip', EAR_TIP)):
        J[_k + _n] = side(_p, _s)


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


# name: (head, tail, parent, region). A bone without a region moves no skin of the base.
BONES = {
    'hips': (HIPS, CHEST, None, ell((0, 0, 0.28), (0.25, 0.23, 0.12))),
    'chest': (CHEST, NECK, 'hips', ell((0, 0, 0.44), (0.25, 0.23, 0.13))),
    'head': (NECK, CROWN, 'chest', ell((0, -0.02, 0.67), (0.31, 0.27, 0.23))),
    'cape': (CAPE[0], CAPE[1], 'chest', None),
}
for _i in range(3):
    BONES['tail%d' % (_i + 1)] = (TAIL[_i], TAIL[_i + 1], 'tail%d' % _i if _i else 'hips', seg(TAIL[_i], TAIL[_i + 1], 0.062))
for _n, _s in (('L', 1), ('R', -1)):
    BONES['ear' + _n] = (side(EAR, _s), side(EAR_TIP, _s), 'head', seg(side(EAR, _s), side(EAR_TIP, _s), 0.075))
    BONES['arm%s1' % _n] = (side(SHOULDER, _s), side(ELBOW, _s), 'chest', seg(side(SHOULDER, _s), side(ELBOW, _s), 0.065))
    BONES['arm%s2' % _n] = (side(ELBOW, _s), side(HAND, _s), 'arm%s1' % _n, seg(side(ELBOW, _s), side(HAND, _s), 0.07))
    BONES['leg%s1' % _n] = (side(HIP, _s), side(KNEE, _s), 'hips', seg(side(HIP, _s), side(KNEE, _s), 0.08))
    BONES['leg%s2' % _n] = (side(KNEE, _s), side(ANKLE, _s), 'leg%s1' % _n, seg(side(KNEE, _s), side((0.105, 0, 0.10), _s), 0.07))
    BONES['foot' + _n] = (side(ANKLE, _s), side(TOE, _s), 'leg%s2' % _n, seg(side((0.105, 0.02, 0.04), _s), side((0.105, -0.07, 0.04), _s), 0.085))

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


class Cat:
    def __init__(self, palette=None):
        L.reset()
        self.palette = {**PALETTE, **(palette or {})}
        self.skin = None
        self.bound = {}             # object name -> bone, or '*' for "by its place, like the skin"
        self.marks = 0
        self._shapes()

    def mat(self, key, rough=0.8):
        return L.mat(self.palette[key], rough=rough)

    def _shapes(self):
        """The soft shapes the skin is fused from. Each keeps its colour in the skin."""
        m = self.mat
        L.sphere(TORSO, 0.21, m('body'), scale=(1.05, 0.95, 1.0))
        L.sphere((0, -0.075, 0.32), 0.17, m('belly', 0.85), scale=(1.0, 0.8, 1.0))
        self.skull = L.sphere(HEAD, 0.23, m('head'), scale=(1.2, 1.0, 0.92), segs=20, rings=12)
        L.sphere((0, -0.205, 0.60), 0.075, m('muzzle', 0.85), scale=(1.5, 0.6, 0.85))
        for s in (-1, 1):
            L.sphere((s * 0.175, -0.09, 0.59), 0.11, m('head'), scale=(1.05, 0.9, 0.85))              # cheeks
            ear = L.cyl((s * 0.155, 0, 0.875), 0.10, 0.21, m('ears'), rot=(0.0, s * 0.3, 0), r_top=0.012, verts=10)
            ear['soft'] = True
            L.capsule(side(SHOULDER, s), side(ELBOW, s), 0.058, m('arms'), verts=10)
            L.capsule(side(ELBOW, s), side(HAND, s), 0.056, m('arms'), verts=10)
            L.sphere(side(HAND, s), 0.066, m('hands', 0.85))
            L.capsule(side((0.105, 0, 0.21), s), side((0.105, 0, 0.08), s), 0.078, m('legs'), verts=10)
            L.sphere(side((0.105, -0.03, 0.052), s), 0.086, m('feet', 0.85), scale=(1.0, 1.3, 0.62))
        for a, b in zip(TAIL, TAIL[1:]):
            L.capsule(a, b, 0.052, m('tail'), verts=10)
        L.sphere(TAIL[-1], 0.062, m('tail_tip', 0.85))

    def fuse(self):
        """All the soft shapes that touch become one skin (chemilib's voxel fuse)."""
        L.MAX_TRIS, L.FUSE_MAX_TRIS = MAX_TRIS, SKIN_TRIS
        if L._fuse_soft() != 1:
            raise RuntimeError('the cat did not fuse into one skin: some soft shape does not touch the rest')
        skins = [o for o in L._parts if 'Col' in o.data.color_attributes]
        loose = [o.name for o in L._parts if o not in skins]
        if len(skins) != 1 or loose:
            raise RuntimeError('%d skins, shapes left outside: %s (too thin to fuse? make them hard parts under cat.on)' % (len(skins), loose))
        self.skin = skins[0]
        return self.skin

    @contextlib.contextmanager
    def on(self, bone):
        """Every chemilib shape made inside moves rigidly with `bone`, or with '*' bends with the skin under it."""
        if bone != '*' and bone not in BONES:
            raise RuntimeError('no bone %r; the bones are %s' % (bone, sorted(BONES)))
        before = {id(o) for o in L._parts}
        yield
        for o in L._parts:
            if id(o) not in before:
                o['soft'] = False
                self.bound[o.name] = bone

    def face(self, eye='round', eye_r=0.06, dx=0.12, z=0.665, blush=True, mouth=True):
        """Eyes, cheeks, nose, mouth on the head, the ears' insides on the ears. Call after fuse() (and after a
        mask or anything else that must lie under the eyes)."""
        skin = [self.skin]
        with self.on('head'):
            L.face(z, dx=dx, eye_r=eye_r, eye=eye, mouth='none', blush=blush, on=skin, eye_color=self.palette['eyes'])
            L.stick(0, z - 0.052, 0.024, self.mat('nose', 0.7), squash=0.6, scale=(1.25, 0.8), on=skin)
            for s in (-1, 1) if mouth else ():
                loc, n = L._hit(s * 0.021, z - 0.083, skin)
                bpy.ops.mesh.primitive_torus_add(major_radius=0.021, minor_radius=0.0055, major_segments=10, minor_segments=4,
                                                 location=tuple(loc - n * 0.003), rotation=(math.pi / 2, 0, 0))
                t = L._active()
                bm = bmesh.new()
                bm.from_mesh(t.data)
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_outer=True)
                bm.to_mesh(t.data)
                bm.free()
                L._register(t, L.DARK)
        for n, s in (('L', 1), ('R', -1)):
            with self.on('ear' + n):
                L.stick(s * 0.168, 0.885, 0.05, self.mat('inner_ear', 0.7), squash=0.3, scale=(0.72, 1.25), on=skin)

    def decal(self, planes, color, name=None):
        """A marking: the piece of the skin inside the planes (each a point and an outward normal), in `color`,
        lifted a hair off the skin so it bends with it. Clean edges, whatever the skin's own triangles are."""
        self.marks += 1
        name = name or 'mark-%d' % self.marks
        bm = bmesh.new()
        bm.from_mesh(self.skin.data)
        for co, no in planes:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=Vector(no).normalized(), clear_outer=True)
        if not bm.faces:
            bm.free()
            raise RuntimeError('marking %s cut nothing out of the skin' % name)
        bm.normal_update()
        col = bm.verts.layers.float_color['Col']
        paint = (*L.rgb(color), 1.0)
        for v in bm.verts:
            v.co += v.normal * 0.0035
            v[col] = paint
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(o)
        o.matrix_world = self.skin.matrix_world.copy()
        me.materials.append(self.skin.data.materials[0])
        for p in me.polygons:
            p.use_smooth = True
        L._parts.append(o)
        self.bound[o.name] = '*'
        return o

    # ------------------------------------------------------------------ finish

    def _bind(self, o, bone):
        for n in BONES:
            o.vertex_groups.new(name=n)
        mw = o.matrix_world
        for v in o.data.vertices:
            for n, w in ({bone: 1.0} if bone != '*' else weights(tuple(mw @ v.co))).items():
                o.vertex_groups[n].add([v.index], w, 'REPLACE')

    def _rig(self):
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

    def finish(self, name, out_dir, render_dir=None):
        """Binds everything to the skeleton, checks it, writes <name>.glb, prints CAT_OK, and with render_dir
        writes pictures there: the cat at rest from three sides, and in a walking and a reaching pose."""
        if self.skin is None:
            raise RuntimeError('call fuse() before finish()')
        unbound = [o.name for o in L._parts if o is not self.skin and o.name not in self.bound]
        if unbound:
            raise RuntimeError('parts made outside cat.on(...): %s' % unbound)
        bpy.ops.object.select_all(action='DESELECT')
        for o in L._parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.skin
        bpy.ops.object.convert(target='MESH')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for o in L._parts:
            self._bind(o, '*' if o is self.skin else self.bound[o.name])
        bpy.ops.object.select_all(action='DESELECT')
        for o in L._parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.skin
        bpy.ops.object.join()
        mesh = L._active()
        mesh.name = mesh.data.name = 'cat-skin'

        names = [g.name for g in mesh.vertex_groups]
        for v in mesh.data.vertices:
            gs = [(names[g.group], g.weight) for g in v.groups if g.weight > 0]
            if not gs or len(gs) > 4 or abs(sum(w for _, w in gs) - 1) > 1e-3:
                raise RuntimeError('vertex %d at %s is bound to %s' % (v.index, tuple(v.co), gs))
        pts = [v.co for v in mesh.data.vertices]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        if abs(lo.z) > 0.02:
            raise RuntimeError('the lowest point is at %.3f: the feet must stand on z = 0 and nothing may hang under them' % lo.z)
        tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
        if tris > MAX_TRIS:
            raise RuntimeError('%d triangles, budget is %d' % (tris, MAX_TRIS))
        if len(mesh.data.materials) > MAX_MATERIALS:
            raise RuntimeError('%d materials, at most %d (each is a draw call)' % (len(mesh.data.materials), MAX_MATERIALS))

        arm = self._rig()
        mesh.parent = arm
        mod = mesh.modifiers.new('rig', 'ARMATURE')
        mod.object = arm

        out_dir = os.path.abspath(out_dir)
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, name + '.glb')
        bpy.ops.object.select_all(action='DESELECT')
        arm.select_set(True)
        mesh.select_set(True)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                                  export_animations=False, export_extras=False, export_skins=True,
                                  export_draco_mesh_compression_enable=False)
        size = os.path.getsize(path)
        if size > MAX_BYTES:
            raise RuntimeError('%d bytes, budget is %d' % (size, MAX_BYTES))
        info = dict(file=name + '.glb', tris=tris, bytes=size, height=round(hi.z, 3), width=round(hi.x - lo.x, 3),
                    depth=round(hi.y - lo.y, 3), bones=list(BONES), materials=len(mesh.data.materials))
        print('CAT_OK %s' % json.dumps(info))
        if render_dir:
            self._render(arm, os.path.abspath(render_dir), name)
        return info

    def _pose(self, arm, turns):
        """Turns bones about the cat's own axes (x: positive swings a hanging limb BACK, y, z), each about its joint."""
        for pb in arm.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()
        order = [n for n in BONES if n in turns]            # BONES lists every parent before its children
        for n in order:
            pb = arm.pose.bones[n]
            rx, ry, rz = turns[n]
            at = Matrix.Translation(pb.matrix.translation)
            turn = Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
            pb.matrix = at @ turn @ at.inverted() @ pb.matrix
            bpy.context.view_layer.update()

    def _render(self, arm, out_dir, name):
        sc = L._setup_render(640, 24)
        world = bpy.data.worlds.new('w')
        world.use_nodes = True
        world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.80, 0.88, 1.0, 1)
        world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
        sc.world = world
        bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
        L._active().data.materials.append(L.mat('#9DB889', rough=0.95))
        bpy.ops.object.light_add(type='SUN', location=(3, -4, 6), rotation=(math.radians(45), 0, math.radians(35)))
        L._active().data.energy = 2.4
        os.makedirs(out_dir, exist_ok=True)
        cams = {'front': (0.9, -2.1, 0.85), 'side': (2.3, -0.05, 0.6), 'back': (-1.0, 1.9, 1.0)}
        walk = {'legL1': (-0.55, 0, 0), 'legL2': (0.25, 0, 0), 'legR1': (0.5, 0, 0), 'legR2': (0.5, 0, 0),
                'armL1': (0.6, 0, 0), 'armR1': (-0.6, 0, 0), 'armR2': (-0.4, 0, 0), 'chest': (0.08, 0.12, 0), 'head': (0, -0.1, 0),
                'cape': (0.35, 0, 0), 'tail1': (0, 0, 0.3)}
        reach = {'armR1': (-1.5, 0, 0), 'armR2': (-0.5, 0, 0), 'armL1': (-0.7, 0, 0), 'chest': (0.25, 0, 0), 'head': (0.15, 0, 0),
                 'legL1': (-0.3, 0, 0), 'legL2': (0.5, 0, 0), 'legR1': (-0.3, 0, 0), 'legR2': (0.5, 0, 0), 'cape': (-0.2, 0, 0)}
        for pose, turns, views in (('rest', {}, ('front', 'side', 'back')), ('walk', walk, ('front', 'side', 'back')), ('reach', reach, ('front', 'side'))):
            self._pose(arm, turns)
            for tag in views:
                bpy.ops.object.camera_add(location=cams[tag])
                cam = L._active()
                cam.data.lens = 60
                L._look_at(cam, (0, 0.0, 0.47))
                sc.camera = cam
                sc.render.filepath = os.path.join(out_dir, '%s_%s_%s.png' % (name, pose, tag))
                bpy.ops.render.render(write_still=True)
        self._pose(arm, {})
