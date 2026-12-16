"""The master thief cat ("Mèo Siêu Trộm"): charcoal fur with a white muzzle, chest, hands and feet; a navy hood
with ear covers and a gold rim, a black eye mask with sly half-closed eyes, a short navy cloak with a gold hem
and a gold clasp, and a tan loot sack on the left of the back.

  blender -b --python art/blender/mining/cats/thief.py -- --out DIR [--render DIR]

What is bound to what (the game bends the bones):
  skin        white lower face (soft shapes, fused)
  '*'         the mask (a marking of the skin)
  head        eyelids, pupils, the hood and its gold rim
  earL/earR   the hood's ear covers and their pink insides
  cape        the cloak and its gold hem
  chest       the collar, the gold clasp, the sack
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import catlib as C  # noqa: E402

L = C.L

FUR, WHITE, NAVY, GOLD, TAN, CREAM = '#2A2632', '#F5F0E8', '#2A3166', '#F0B93A', '#D7B27A', '#FFF4D8'
MASK = '#0C0A10'                                        # darker than the fur, so the band shows on the face

HEAD, HEAD_R = Vector(C.HEAD), Vector(C.HEAD_R)
EYE_Z, EYE_DX, EYE_R = HEAD.z + 0.005, 0.12, 0.085

# The hood: an ellipsoid round the head, cut open by a plane in front of the face (leaning forward at the top)
# and cut flat where it rests on the shoulders.
HOOD_C = HEAD + Vector((0, 0.04, 0.01))
HOOD_R = HEAD_R + Vector((0.08, 0.03, 0.035))          # wider than the cheeks, which are wider than the skull
HOOD_FLOOR = C.NECK[2] - 0.03
TILT = math.radians(15)
FACE_AT = HEAD + Vector((0, -0.09, 0))
FACE_UP = Vector((0, -math.sin(TILT), math.cos(TILT)))      # up along the opening
FACE_OUT = Vector((0, -math.cos(TILT), -math.sin(TILT)))    # out of the opening
RIM = 0.024

# ------------------------------------------------------------------ mesh helpers


def solid(name, verts, faces, material, flat=()):
    """A closed mesh from points and faces, as a chemilib part. `flat` lists the faces that keep a hard edge."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    L._register(o, material)
    for i in flat:
        me.polygons[i].use_smooth = False
    return o


def tube(name, points, normal, r, material, sides=6, closed=False):
    """A round cord of radius r through points that all lie in one plane (`normal` is that plane's normal)."""
    pts = [Vector(p) for p in points]
    nrm = Vector(normal).normalized()
    n = len(pts)
    verts, faces = [], []
    for i, p in enumerate(pts):
        nxt, prv = (pts[(i + 1) % n], pts[i - 1]) if closed else (pts[min(i + 1, n - 1)], pts[max(i - 1, 0)])
        u = (nxt - prv).normalized().cross(nrm).normalized()
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(p + (u * math.cos(a) + nrm * math.sin(a)) * r)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, j * sides + k2, j * sides + k))
    flat = ()
    if not closed:
        faces += [tuple(range(sides)), tuple(range((n - 1) * sides, n * sides))]
        flat = (len(faces) - 2, len(faces) - 1)
    return solid(name, verts, faces, material, flat)


def loft(name, rings, material):
    """A closed skin over rings of the same number of points, capped flat at both ends."""
    n = len(rings[0])
    verts = [Vector(p) for ring in rings for p in ring]
    faces = []
    for i in range(len(rings) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            faces.append((i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k))
    faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return solid(name, verts, faces, material, flat=(len(faces) - 2, len(faces) - 1))


def oval(cx, cy, z, rx, ry, n, start=0.0, end=2 * math.pi, closed=True):
    """n points of a level oval round (cx, cy) at height z; angle 0 is the cat's left, a quarter turn is its back."""
    steps = n if closed else n - 1
    return [Vector((cx + rx * math.cos(start + (end - start) * i / steps), cy + ry * math.sin(start + (end - start) * i / steps), z))
            for i in range(n)]


def blob(x, z, r, material, scale, on, lift=0.0, spin=0.0, segs=10, rings=6):
    """A flattened ball on the front surface at (x, z): scale is (across, thick, tall), lift raises it off the
    surface, spin turns it about the surface's normal."""
    loc, normal = L._hit(x, z, on)
    if loc is None:
        raise RuntimeError('blob(%.2f, %.2f): nothing in front to sit on' % (x, z))
    q = normal.to_track_quat('-Y', 'Z')
    if spin:
        q = q @ Quaternion((0, 1, 0), spin)
    return L.sphere(tuple(loc + normal * lift), r, material, scale=scale, rot=tuple(q.to_euler()), segs=segs, rings=rings)


def hood(material, inside):
    """The hood as one closed solid: the ellipsoid, cut flat at its floor and cut open at the face. The face cut
    is filled with a dark flat face the head pokes through, so the opening reads as the hood's dark inside."""
    o = L.sphere((0, 0, 0), 1.0, material, segs=20, rings=12)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for v in bm.verts:
        v.co = Vector((HOOD_C[i] + v.co[i] * HOOD_R[i] for i in range(3)))

    def cut(co, no):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
        return bmesh.ops.edgeloop_fill(bm, edges=[e for e in bm.edges if e.is_boundary], mat_nr=0, use_smooth=False)['faces']

    cut((0, 0, HOOD_FLOOR), (0, 0, -1))
    for f in cut(FACE_AT, FACE_OUT):
        f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.append(inside)
    return o


def rim_points(n=22):
    """The edge of the hood's opening (the ellipse where the face plane cuts the ellipsoid), from one shoulder
    over the top to the other; it stops a little under the hood's floor."""
    q = FACE_AT - HOOD_C
    qy, qz = q.y / HOOD_R.y, q.z / HOOD_R.z
    uy, uz = FACE_UP.y / HOOD_R.y, FACE_UP.z / HOOD_R.z
    a, b, c = uy * uy + uz * uz, 2 * (qy * uy + qz * uz), qy * qy + qz * qz - 1
    root = math.sqrt(b * b - 4 * a * c)
    mid, half = -b / (2 * a), root / (2 * a)
    wide = HOOD_R.x * math.sqrt(1 - ((qy + mid * uy) ** 2 + (qz + mid * uz) ** 2))
    low = (HOOD_FLOOR - 0.02 - FACE_AT.z) / FACE_UP.z
    t0 = math.asin(max(-1.0, min(1.0, (low - mid) / half)))
    out = []
    for i in range(n):
        t = t0 + (math.pi - 2 * t0) * i / (n - 1)
        out.append(FACE_AT + Vector((wide * math.cos(t), 0, 0)) + FACE_UP * (mid + half * math.sin(t)))
    return out


# ------------------------------------------------------------------ the cat

cat = C.Cat(dict(body=FUR, belly=FUR, head=FUR, muzzle=WHITE, ears=NAVY, arms=FUR, hands=WHITE, legs=FUR, feet=WHITE,
                 tail=FUR, tail_tip=FUR, eyes=CREAM))
navy, gold, tan, dark = L.mat(NAVY, rough=0.8), L.mat(GOLD, rough=0.45), L.mat(TAN, rough=0.85), L.mat(L.DARK)
pink = cat.mat('inner_ear', 0.7)

# White lower face: soft shapes a little outside the cheeks and the chin, fused into the skin.
for s in (-1, 1):
    L.sphere((s * 0.15, HEAD.y - 0.095, HEAD.z - 0.095), 0.115, cat.mat('muzzle', 0.85), scale=(1.08, 0.95, 0.8))
L.sphere((0, HEAD.y - 0.11, HEAD.z - 0.12), 0.09, cat.mat('muzzle', 0.85), scale=(1.3, 0.95, 0.75))
# White chest: a bib from under the collar to the waist (the belly itself is fur). It stands 0.03 proud of the
# belly: the fuse gives a point the colour of the nearest shape, and a bib that is nearly level comes out grey.
L.sphere((0, -C.TORSO_R[1] * 0.65, C.TORSO[2] + 0.01), 0.1, cat.mat('muzzle', 0.85), scale=(1.2, 1.1, 1.1))

cat.fuse()
skin = [cat.skin]

# The mask: a band of the skin across the eyes (front of the head only), under the eyes that face() adds.
cat.decal([((0, 0, EYE_Z + 0.085), (0, 0, 1)), ((0, 0, EYE_Z - 0.037), (0, 0, -1)), ((0, HEAD.y - 0.04, 0), (0, 1, 0))],
          MASK, 'mask')
cat.face(eye='happy', eye_r=EYE_R, dx=EYE_DX, z=EYE_Z, blush=False)

with cat.on('head'):
    for s in (-1, 1):
        blob(s * (EYE_DX - 0.012), EYE_Z - 0.004, 0.03, dark, (1, 0.5, 1), skin, lift=0.016, segs=8, rings=5)          # pupil
        blob(s * (EYE_DX + 0.012), EYE_Z + 0.05, 0.08, dark, (1.25, 0.6, 0.5), skin, lift=-0.012, spin=-s * 0.3)       # sly lid
    hood(navy, dark)
    tube('hood-rim', rim_points(), FACE_OUT, RIM, gold)

for n, s in (('L', 1), ('R', -1)):
    a, b = Vector(C.J['ear' + n]), Vector(C.J['earTip' + n])
    lo, hi = a - (b - a) * 0.3, b + (b - a) * 0.2
    mid = (lo + hi) / 2
    with cat.on('ear' + n):
        cover = L.cyl(tuple(mid), 0.125, (hi - lo).length, navy, rot=tuple((hi - lo).to_track_quat('Z', 'Y').to_euler()),
                      r_top=0.015, verts=12)
        blob(mid.x + s * 0.005, mid.z + 0.03, 0.045, pink, (0.75, 0.3, 1.3), [cover], segs=8, rings=5)

# The cloak: a short flared solid on the cape bone. Its front is buried in the back; the hem stays above the
# tail's root and, where it is wider than the trunk, behind the reach of an arm that swings back.
P = Vector(C.CAPE[0])
TW = C.TORSO_R[0]
HEM = (P.y + 0.01, P.z - 0.17, TW * 1.09, 0.10)             # the oval of the hem: centre y, z, half width, half depth
with cat.on('cape'):
    loft('cloak', [oval(0, P.y - 0.055, P.z + 0.045, TW * 0.55, 0.085, 14),
                   oval(0, P.y - 0.025, P.z - 0.03, TW * 0.98, 0.10, 14),
                   oval(0, P.y - 0.005, P.z - 0.10, TW * 1.05, 0.105, 14),
                   oval(0, HEM[0], HEM[1], HEM[2], HEM[3], 14)], navy)
    tube('cloak-hem', oval(0, HEM[0], HEM[1], HEM[2] + 0.004, HEM[3] + 0.004, 16), (0, 0, 1), 0.02, gold, closed=True)

with cat.on('chest'):
    # The collar lies on the shoulders, under the hood's floor; the clasp sits on its front.
    zc = C.J['shoulderL'][2] - 0.005
    front, _ = L._hit(0, zc, skin)
    major = C.J['shoulderL'][0]
    deep = -front.y / major
    L.torus((0, 0, zc), major, 0.045, navy, scale=(1, deep, 0.8), major_segs=18, minor_segs=6)
    L.sphere((0, front.y - 0.045 * deep * 0.9, zc - 0.02), 0.045, gold, scale=(1, 0.5, 1), segs=10, rings=6)

    # The sack: on the left of the back, against the cloak and under the hood, clear of the left arm's back swing
    # and of the tail.
    S = Vector((C.J['shoulderL'][0] + 0.065, P.y + 0.145, P.z - 0.03))
    SR = 0.15
    lean = Euler((-0.2, 0.3, 0))
    axis = lean.to_matrix() @ Vector((0, 0, 1))
    L.drop(tuple(S), SR, tan, tip=1.35, rot=tuple(lean), segs=14, rings=9)
    L.cyl(tuple(S + axis * SR * 1.44), 0.03, 0.08, tan, rot=tuple(lean), r_top=0.07, verts=10)          # the gathered mouth
    L.torus(tuple(S + axis * SR * 1.13), 0.046, 0.02, gold, rot=tuple(lean), major_segs=12, minor_segs=5)  # the tie

cat.finish('cat-thief', C.arg('--out', '.'), C.arg('--render'))
