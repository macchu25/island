"""Mèo Kĩ Sư, the engineer cat: orange and white, a yellow hard hat with goggles and a gear badge, a rust neck
scarf, a brown backpack with a bedroll, a belt, a wrench in the right hand.

  blender -b --python art/blender/mining/cats/engineer.py -- --out DIR [--render DIR]

NOTE: the game's cat-engineer.glb is no longer this recipe's: it is a supplied model on the same skeleton. Do not copy
this recipe's output over it.

Materials are the tight budget (8): the skin, the eyes' dark and white, the nose's pink, and four for the
costume (YELLOW, BROWN, RUST, STEEL). So the face has no blush, and every costume part reuses one of the four.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import catlib as C  # noqa: E402

L = C.L

ORANGE, CREAM = '#F29A3A', '#FFF5E8'
TAIL_R = 0.052                      # the thickness of the base's tail (catlib's tail capsules)

cat = C.Cat(dict(body=ORANGE, head=ORANGE, ears=ORANGE, arms=ORANGE, legs=ORANGE, tail=ORANGE,
                 belly=CREAM, muzzle=CREAM, hands=CREAM, feet=CREAM, tail_tip=CREAM))

hx, hy, hz = C.HEAD
rx, ry, rz = C.HEAD_R
tx, ty, tz = C.TORSO
trx, try_, trz = C.TORSO_R

# ---------------------------------------------------------------- fur markings (soft: fused into the skin)
cream = cat.mat('belly', 0.85)
for s in (-1, 1):                   # white cheeks: a hair bigger than the base's orange ones, so they win
    L.sphere((s * 0.65 * rx, hy - 0.37 * ry, hz - 0.36 * rz), 0.117, cream, scale=(1.05, 0.9, 0.85))
L.sphere((hx, hy - 0.63 * ry, hz - 0.02), 0.10, cream)                 # the white blaze between the eyes
for s in (-1, 1):                   # taller ears, leaning out, so their tips stand clear of the hard hat
    ear = L.cyl((s * 1.3 * C.EAR[0], 0, C.EAR[2] + 0.09), 0.10, 0.27, cat.mat('ears'), rot=(0, s * 0.42, 0), r_top=0.012, verts=10)
    ear.scale = (1, 0.8, 1)         # a little flat, so it is an ear and not a horn where it leaves the hat's side
    ear['soft'] = True

cat.fuse()
cat.face(eye_r=0.058, z=hz - 0.01, blush=False)
back = ty + try_                    # the skin of the back
for i in (1, 2):                    # two white rings on the tail (its tip is white already)
    here = Vector(C.TAIL[i])
    u = ((here - Vector(C.TAIL[i - 1])).normalized() + (Vector(C.TAIL[i + 1]) - here).normalized()).normalized()
    cat.decal([(here + u * 0.03, u), (here - u * 0.03, -u), ((0, back + 0.02, 0), (0, -1, 0))], CREAM)

YELLOW = L.mat('#F6B62C', rough=0.5)
BROWN = L.mat('#6E4428', rough=0.75)
RUST = L.mat('#B5512B', rough=0.85)
STEEL = L.mat('#B4C6D2', rough=0.35)


def blob(x, z, r, material, on, squash=0.5, sink=0.3, segs=12, rings=6):
    """chemilib's `stick` with a chosen mesh density: a flattened ball on the front surface of `on` at (x, z)."""
    loc, n = L._hit(x, z, on)
    if loc is None:
        raise RuntimeError('blob(%.2f, %.2f): nothing in front to stick to' % (x, z))
    o = L.sphere(tuple(loc - n * (r * squash * sink)), r, material, segs=segs, rings=rings)
    o.scale = (1, squash, 1)
    o.rotation_euler = n.to_track_quat('-Y', 'Z').to_euler()
    return o, loc, n


def gear(loc, normal, r, depth, material, hub, teeth=6):
    """A toothed disc lying on `normal`, with a hub of another colour."""
    rot = tuple(Vector((0, 0, 1)).rotation_difference(Vector(normal).normalized()).to_euler())
    o = L.cyl(tuple(loc), r, depth, material, rot=rot, verts=teeth * 4)
    step = 2 * math.pi / (teeth * 4)
    for v in o.data.vertices:
        if int(round(math.atan2(v.co.y, v.co.x) / step)) % 4 >= 2:      # every other pair of corners: a valley
            v.co.x *= 0.7
            v.co.y *= 0.7
    for p in o.data.polygons:
        p.use_smooth = False
    L.cyl(tuple(loc), r * 0.34, depth * 1.6, hub, rot=rot, verts=8)


def tilt(objs, pivot, angle):
    """Turns finished parts about the x axis through `pivot` (negative lifts what is in front)."""
    bpy.context.view_layer.update()
    m = Matrix.Translation(pivot) @ Matrix.Rotation(angle, 4, 'X') @ Matrix.Translation(-Vector(pivot))
    for o in objs:
        o.matrix_world = m @ o.matrix_world


# ---------------------------------------------------------------- hard hat, goggles, gear badge (head)
hat = Vector((hx, hy + 0.01, hz + 0.52 * rz))          # the middle of the brim; the eyes' tops stay under it
dome_r = (0.86 * rx, 1.04 * ry, 1.02 * rz)
first = len(L._parts)
with cat.on('head'):
    dome = L.sphere(tuple(hat), 1.0, YELLOW, scale=dome_r, segs=16, rings=8)
    for v in dome.data.vertices:                        # the half under the brim: flat, so it stays inside the head
        if v.co.z < 0:
            v.co.z *= 0.2
    L.sphere(tuple(hat), 1.0, YELLOW, scale=(1.24 * rx, 1.36 * ry, 0.034), segs=18, rings=6)       # the brim
    band_z = 0.036
    k = math.sqrt(1 - (band_z / dome_r[2]) ** 2)
    L.torus(tuple(hat + Vector((0, 0, band_z))), dome_r[0] * k, 0.02, BROWN, scale=(1, dome_r[1] / dome_r[0], 1.25),
            major_segs=18, minor_segs=4)                # the hat band, which is also the goggles' strap
    for s in (-1, 1):
        rim, _, _ = blob(s * 0.094, hat.z + 0.088, 0.067, BROWN, [dome])
        blob(s * 0.094, hat.z + 0.088, 0.047, STEEL, [rim])
    loc, n = L._hit(0, hat.z + 0.15, [dome])
    n = (n + Vector((0, -0.2, 0))).normalized()         # stood up a little, to face the front
    gear(loc + n * 0.003, n, 0.055, 0.016, BROWN, YELLOW)
tilt(L._parts[first:], hat, -0.15)
for name, s in (('L', 1), ('R', -1)):                   # the pink of the ear tips that show beside the hat
    with cat.on('ear' + name):
        blob(s * 1.42 * C.EAR[0], C.EAR[2] + 0.125, 0.03, cat.mat('inner_ear', 0.7), [cat.skin], squash=0.3, sink=0.25, segs=10)[0].scale = (0.72, 0.3, 1.25)

# ---------------------------------------------------------------- scarf (bends with the skin under it: the shoulders pass through its ring)
neck = Vector(C.NECK)
with cat.on('*'):
    L.torus((0, -0.005, neck.z - 0.05), 0.75 * trx, 0.06, RUST, scale=(1.0, 0.92, 0.85), major_segs=16, minor_segs=6)
    top, _ = L._hit(0, neck.z - 0.075, [cat.skin])      # the bandana's corner, lying down the chest
    low, _ = L._hit(0, neck.z - 0.18, [cat.skin])
    down = (low - top).normalized()
    L.drop(tuple(top + down * 0.01), 0.08, RUST, tip=1.5, scale=(1.3, 0.4, 1.0),
           rot=tuple(Vector((0, 0, 1)).rotation_difference(down).to_euler()), segs=10, rings=6)

# ---------------------------------------------------------------- backpack and bedroll (chest)
tail_front = C.TAIL[2][1] - TAIL_R - 0.02               # the pack stops short of the tail that rises behind it
pack_y0, pack_y1 = back - 0.04, tail_front
pack_z0, pack_z1 = C.TAIL[2][2] + 0.015, neck.z
pack_mid = (0, (pack_y0 + pack_y1) / 2, (pack_z0 + pack_z1) / 2)
roll = (0, pack_y1 - 0.023, pack_z1 + 0.045)            # behind the head, clear of it
with cat.on('chest'):
    L.rbox(pack_mid, (1.55 * trx, pack_y1 - pack_y0, pack_z1 - pack_z0), BROWN, bevel=0.045, segs=3)
    gear((0, pack_y1 + 0.004, pack_mid[2]), (0, 1, 0), 0.062, 0.024, YELLOW, BROWN)
    L.cyl(roll, 0.058, 0.42, RUST, rot=(0, math.pi / 2, 0), verts=12)
    L.cyl(roll, 0.026, 0.44, BROWN, rot=(0, math.pi / 2, 0), verts=8)      # the roll's heart, seen at both ends

# ---------------------------------------------------------------- belt (hips)
belt_z = C.J['hipL'][2] - 0.004
k = math.sqrt(1 - ((belt_z - tz) / trz) ** 2)
front, _ = L._hit(0, belt_z, [cat.skin])
rear = ty + try_ * k
with cat.on('hips'):
    major = trx * k - 0.012
    L.torus((0, (front.y + rear) / 2, belt_z), major, 0.03, BROWN, scale=(1, ((rear - front.y) / 2 - 0.008) / major, 1.15),
            major_segs=16, minor_segs=5)

# ---------------------------------------------------------------- wrench (right forearm)
elbow, hand = Vector(C.J['elbowR']), Vector(C.J['handR'])
along = ((hand - elbow).normalized() + Vector((0, -0.35, 0))).normalized()     # on from the forearm, a little forward
flat = along.cross(Vector((1, 0, 0))).normalized()                             # the wrench's flat face: forward and up
turn = Matrix((along.cross(flat), along, flat)).transposed().to_euler()        # local y along the wrench, z its face
with cat.on('armR2'):
    L.cyl(tuple(hand + along * 0.06), 0.022, 0.16, STEEL, rot=tuple(Vector((0, 0, 1)).rotation_difference(along).to_euler()), verts=8)
    jaw = L.torus(tuple(hand + along * 0.185), 0.046, 0.021, STEEL, rot=tuple(turn), major_segs=12, minor_segs=5)
    bm = bmesh.new()
    bm.from_mesh(jaw.data)
    cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0.021, 0), plane_no=(0, 1, 0),
                                 clear_outer=True)                             # the open end
    bmesh.ops.edgeloop_fill(bm, edges=[e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)])
    bm.to_mesh(jaw.data)
    bm.free()
    for p in jaw.data.polygons:
        p.use_smooth = True

cat.finish('cat-engineer', C.arg('--out', '.'), C.arg('--render'))
