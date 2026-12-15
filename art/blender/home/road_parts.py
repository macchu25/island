"""Bridges and road furniture of the home island (island C), for art/blender/home/terrain.py.

The terrain recipe loads this file (it is not run on its own) and calls:

  deck_top(kind, bp)            the deck's walking surface along a bridge, a -> height (pure: no Blender), so the
                                ground can be dug under it before the bridge is built
  KINDS[kind]['gorge']          True when the kind also has a gorge version (arch, suspension)
  KINDS[kind]                   dict(clear=walkable width, reach=half width of the whole structure across the deck,
                                tris=triangle budget)
  build_bridge(kind, n, bp, env) -> dict(top, clear, reach, record)
  avenue_lamp(env, x, z, y, yaw), path_marker(env, x, z, y, yaw), gate_arch(env, x, z, y, yaw),
  pergola(env, x, z, y, yaw), fork_planter(env, x, z, y, yaw), signpost(env, x, z, y, yaw), bench(env, x, z, y, yaw)

Kinds of bridge: 'arch' (stone, two round arches on a pier with cutwaters), 'covered' (timber, slate gable roof,
lattice sides) and 'suspension' (stone gate towers, brass chains, a sagging plank deck).

Gorge versions (round 5): when bp['depth'] (the deck ends' height above the river's water) is GORGE or more, the
bridge crosses a gorge level from rim to rim (set e0 = e1 = the road's height on the rims):
  'arch'        one tall main arch over the water on stilted piers that stand on the gorge floor, solid spandrels
                down to the rock, abutment blocks where the gorge walls meet the rims, a nearly level deck
  'suspension'  gate towers on the rims (found from env.height, so the two may stand at different distances), the
                deck hanging free between them with a slight sag (GORGE_SAG), chains anchored behind the towers
  'covered'     has no gorge version: it raises when bp['depth'] >= GORGE.

`bp` is a crossing of plan_bridges(): x, z (centre), tx, tz (unit direction along the deck), half (half length),
e0, e1 (deck end heights at a = -half and a = +half, the ground there + 0.05), and optional depth (see above).

`env` is any object with these attributes (types.SimpleNamespace in the recipe):
  C          the island_c build module (box, cyl, mesh, sweep, inst; material keys in C.M)
  G          the report group of every part (the recipe's woodwork node: 'pier')
  height     (x, z) -> ground height, the ground dug under the bridges included
  river_at   (x, z) -> (distance to the river's centre line, water surface there, half width there)
  glows      a list: every lantern appends dict(kind='lantern', x, y, z) in three.js axes (y up)
  put        (kind, x, z, y, yaw, scale) -> a scatter copy, or None to skip them. Kinds used: flowers_w, flowers_y,
             flowers_p (covered bridge boxes, pergola, planter), bush_a, bush_b (pergola), broad_a (planter tree)

Axes: x, z are three.js ground axes; a vertex is written as Blender (x, -z, height). Along a bridge, `a` runs along
(tx, tz) from -half to +half and `b` runs across it, positive towards (-tz, tx).

Only material keys the woodwork node already draws (slots timber, rock, cobblestone, stone-slabs, slate-roof, brass,
and the lantern glow): no new draw call. No text anywhere.
"""
import math

import bmesh
from mathutils import Vector

KINDS = {
    'arch': dict(clear=2.48, reach=2.1, tris=3500, gorge=True),
    'covered': dict(clear=2.44, reach=1.75, tris=3200, gorge=False),
    'suspension': dict(clear=2.36, reach=1.75, tris=3500, gorge=True),
}
GORGE = 2.0             # bp['depth'] from this up: the gorge version
GORGE_HUMP = 0.18       # the gorge arch's deck: nearly level
GORGE_SAG = 0.3         # the gorge suspension deck's sag at its middle
FURNITURE_TRIS = (60, 450)
OVER_WATER = 0.08       # nothing but piers and footings lower than this above the water
END_GAP = 0.12          # a deck end meets the ground within this


# ---------------------------------------------------------------- deck profiles (pure)

def _chord(bp, a):
    s = (a + bp['half']) / (2 * bp['half'])
    return bp['e0'] + (bp['e1'] - bp['e0']) * s


def _smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


ARCH_RISE = 0.75        # the stone bridge's hump (at most 0.22 x its half length)
COVER_RISE = 0.3
SUSP_LIFT, SUSP_SAG = 0.32, 0.14


def tower_at(bp):
    """Where a suspension bridge's gate towers stand along it (a = +-this)."""
    return max(0.6, bp['half'] - 0.8)


def is_gorge(bp):
    return bp.get('depth', 0.0) >= GORGE


def deck_top(kind, bp):
    """The walking surface along the bridge: a -> height. Both ends are the plan's e0 and e1 exactly."""
    half = bp['half']
    if is_gorge(bp):
        if not KINDS.get(kind, {}).get('gorge'):
            raise ValueError('the %s bridge has no gorge version (depth %.2f)' % (kind, bp['depth']))
        k = GORGE_HUMP if kind == 'arch' else -GORGE_SAG
        return lambda a: _chord(bp, a) + k * (1 - (a / half) ** 2)
    if kind == 'arch':
        rise = min(ARCH_RISE, 0.22 * half)
        return lambda a: _chord(bp, a) + rise * (1 - (a / half) ** 2)
    if kind == 'covered':
        return lambda a: _chord(bp, a) + COVER_RISE * (1 - (a / half) ** 2)
    if kind == 'suspension':
        at = tower_at(bp)

        def top(a):
            u = abs(a)
            ramp = _smooth(half, at, u)                 # 0 at the end, 1 at the tower
            sag = SUSP_SAG * (1 - (min(u, at) / at) ** 2)
            return _chord(bp, a) + SUSP_LIFT * ramp - sag * ramp
        return top
    raise ValueError('no bridge kind %r' % kind)


# ---------------------------------------------------------------- geometry helpers

class Frame:
    """A bridge's (or a furniture piece's) own axes: a along (tx, tz), b across, h up (absolute height)."""

    def __init__(self, x, z, tx, tz):
        self.x, self.z, self.tx, self.tz = x, z, tx, tz
        self.yaw = math.atan2(-tz, tx)

    def xz(self, a, b):
        return self.x + self.tx * a - self.tz * b, self.z + self.tz * a + self.tx * b

    def P(self, a, b, h):
        x, z = self.xz(a, b)
        return Vector((x, -z, h))


def yaw_frame(x, z, yaw):
    """A furniture frame: `yaw` (radians) turns its a axis from +x towards +z (three.js ground)."""
    return Frame(x, z, math.cos(yaw), math.sin(yaw))


def _solid(env, name, verts, faces, mkey):
    """A closed mesh with outward normals (the woodwork's outward check)."""
    o = env.C.mesh(name, verts, faces, mkey, env.G, smooth=False)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()
    return o


def side_prism(env, F, prof, b0, b1, mkey, name='part'):
    """A 2D outline `prof` [(a, h), ...] (a simple polygon, either winding) extruded across from b0 to b1."""
    n = len(prof)
    verts = [F.P(a, b0, h) for a, h in prof] + [F.P(a, b1, h) for a, h in prof]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return _solid(env, name, verts, faces, mkey)


def plan_prism(env, F, plan, h0, h1, mkey, name='part'):
    """A plan outline [(a, b), ...] extruded up from h0 to h1."""
    n = len(plan)
    verts = [F.P(a, b, h0) for a, b in plan] + [F.P(a, b, h1) for a, b in plan]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return _solid(env, name, verts, faces, mkey)


def hexa(env, pts, mkey, name='part'):
    """A six-sided block from 8 corners: bottom quad then top quad, same order."""
    faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    return _solid(env, name, pts, faces, mkey)


def beam(env, F, a0, a1, b, h0, h1, w, t, mkey, name='beam'):
    """A beam along the bridge from (a0, b, h0) to (a1, b, h1) (its centre line), w across, t tall."""
    p = []
    for hh in (-t / 2, t / 2):
        p += [F.P(a0, b - w / 2, h0 + hh), F.P(a1, b - w / 2, h1 + hh), F.P(a1, b + w / 2, h1 + hh), F.P(a0, b + w / 2, h0 + hh)]
    return hexa(env, p, mkey, name)


def rail(env, F, a0, a1, b0, b1, h0, h1, t, mkey, name='rail'):
    """A bar across or along between two (a, b) points at heights h0 and h1, t square."""
    da, db = a1 - a0, b1 - b0
    ln = math.hypot(da, db) or 1.0
    na, nb = -db / ln * t / 2, da / ln * t / 2
    p = []
    for hh in (-t / 2, t / 2):
        p += [F.P(a0 - na, b0 - nb, h0 + hh), F.P(a1 - na, b1 - nb, h1 + hh), F.P(a1 + na, b1 + nb, h1 + hh), F.P(a0 + na, b0 + nb, h0 + hh)]
    return hexa(env, p, mkey, name)


def post(env, F, a, b, h0, h1, w, mkey, name='post', d=None):
    x, z = F.xz(a, b)
    return env.C.box((x, -z, (h0 + h1) / 2), (w, d or w, h1 - h0), mkey, env.G, rot=(0, 0, F.yaw))


def pyramid(env, F, a, b, h0, w, tall, mkey):
    x, z = F.xz(a, b)
    return env.C.cyl((x, -z, h0 + tall / 2), w * 0.7071, tall, mkey, env.G, verts=4, r_top=0.0, rot=(0, 0, F.yaw + math.pi / 4))


def lantern(env, x, z, y, hang=0.0, size=1.0):
    """A warm lantern with its centre at (x, y, z): iron cap, glowing body, iron base; `hang` > 0 adds a rod up."""
    C, G, s = env.C, env.G, size
    C.box((x, -z, y), (0.2 * s, 0.2 * s, 0.28 * s), 'lamp', G)
    C.box((x, -z, y - 0.16 * s), (0.27 * s, 0.27 * s, 0.04 * s), 'iron', G)
    C.cyl((x, -z, y + 0.22 * s), 0.21 * s, 0.16 * s, 'iron', G, verts=4, r_top=0.03, rot=(0, 0, math.pi / 4))
    if hang:
        C.box((x, -z, y + 0.3 * s + hang / 2), (0.03, 0.03, hang), 'iron', G)
    env.glows.append(dict(kind='lantern', x=round(x, 4), y=round(y, 4), z=round(z, 4)))


def _record(F, bp, top, clear, under, ends_ground, **counts):
    half = bp['half']
    rec = dict(planks=0, posts=0, piles=0, footings=0)
    rec.update(counts)
    rec['rise'] = round(top(0) - (top(-half) + top(half)) / 2, 3)
    rec['endGap'] = round(max(top(-half) - ends_ground[0], top(half) - ends_ground[1]), 3)
    rec['overWater'] = round(under, 3)
    rec['clearWidth'] = round(clear, 3)
    rec['at'] = [round(bp['x'], 2), round(top(0), 3), round(bp['z'], 2), round(half, 2)]
    return rec


def _water_span(env, F, half):
    """(a_lo, a_hi): the stretch along the deck's centre line that is over the river's water (with 0.15 to spare)."""
    wet = []
    k = -half
    while k <= half:
        d, _, rh = env.river_at(*F.xz(k, 0.0))
        if d < rh + 0.15:
            wet.append(k)
        k += 0.05
    if not wet:
        raise RuntimeError('the bridge at (%.1f, %.1f) crosses no water' % (F.x, F.z))
    return min(wet), max(wet)


def _check(kind, n, rec):
    if rec['endGap'] > END_GAP or rec['endGap'] < -0.02:
        raise RuntimeError('%s bridge %d: a deck end is %.2f off the ground (wanted 0 to %.2f)' % (kind, n, rec['endGap'], END_GAP))
    if rec['overWater'] < OVER_WATER:
        raise RuntimeError('%s bridge %d: a span is %.2f above the water, wanted %.2f' % (kind, n, rec['overWater'], OVER_WATER))


# ---------------------------------------------------------------- the stone arch bridge

ARCH_W, PARA_T, PARA_H, ARCH_CO = 3.0, 0.26, 0.58, 0.07
PIER_A, CUT = 0.3, 0.62


def _arc(a0, a1, hs, rise, n):
    """Points of a circular arc from (a0, hs) to (a1, hs) with sagitta `rise` (n segments)."""
    c = (a0 + a1) / 2
    hw = (a1 - a0) / 2
    r = (hw * hw + rise * rise) / (2 * rise)
    hc = hs + rise - r
    t0 = math.atan2(hs - hc, a0 - c)
    t1 = math.atan2(hs - hc, a1 - c)
    return [(c + r * math.cos(t0 + (t1 - t0) * i / n), hc + r * math.sin(t0 + (t1 - t0) * i / n)) for i in range(n + 1)]


def _arch_deck(env, F, top, half, deck_a):
    """The stone bridges' top: cobbled deck, string course, parapets with coping, newel posts at the four ends and
    two lanterns on the parapets at the middle. Returns (clear width, newel posts)."""
    # the walking surface: cobbles between the parapets
    cob = [(a, top(a)) for a in deck_a] + [(a, top(a) - ARCH_CO - 0.03) for a in reversed(deck_a)]
    clear = ARCH_W - 2 * PARA_T
    side_prism(env, F, cob, -clear / 2 - 0.01, clear / 2 + 0.01, 'cobble', 'arch_deck')
    # string course, parapets and their coping
    for sgn in (-1, 1):
        b_in, b_out = sgn * (ARCH_W / 2 - PARA_T), sgn * ARCH_W / 2
        inner = [a for a in deck_a if abs(a) <= half - 0.18]
        par = [(a, top(a) + PARA_H) for a in inner] + [(a, top(a) - 0.12) for a in reversed(inner)]
        side_prism(env, F, par, b_in, b_out, 'rim', 'arch_parapet')
        cope = [(a, top(a) + PARA_H + 0.07) for a in inner] + [(a, top(a) + PARA_H - 0.01) for a in reversed(inner)]
        side_prism(env, F, cope, b_in - sgn * 0.04, b_out + sgn * 0.05, 'slabs', 'arch_coping')
        band = [(a, top(a) - ARCH_CO + 0.0) for a in deck_a] + [(a, top(a) - ARCH_CO - 0.12) for a in reversed(deck_a)]
        side_prism(env, F, band, b_out - sgn * 0.02, b_out + sgn * 0.07, 'slabs', 'arch_course')
    # newel posts at the four ends, two lanterns on the parapets at the middle
    posts = 0
    for a in (-half + 0.18, half - 0.18):
        for sgn in (-1, 1):
            b = sgn * (ARCH_W / 2 - PARA_T / 2)
            post(env, F, a, b, top(a) - 0.2, top(a) + PARA_H + 0.28, 0.4, 'rim')
            post(env, F, a, b, top(a) + PARA_H + 0.28, top(a) + PARA_H + 0.36, 0.48, 'slabs')
            posts += 1
    for sgn in (-1, 1):
        b = sgn * (ARCH_W / 2 - PARA_T / 2)
        h = top(0) + PARA_H + 0.07
        post(env, F, 0.0, b, h, h + 0.12, 0.34, 'slabs')
        post(env, F, 0.0, b, h + 0.12, h + 0.62, 0.07, 'iron')
        x, z = F.xz(0.0, b)
        lantern(env, x, z, h + 0.82)
    return clear, posts


def _arch(env, n, bp):
    F = Frame(bp['x'], bp['z'], bp['tx'], bp['tz'])
    half, top = bp['half'], deck_top('arch', bp)
    w_lo, w_hi = _water_span(env, F, half)
    level = max(env.river_at(*F.xz(k, 0.0))[1] for k in (w_lo, 0.0, w_hi))
    hs = level + 0.12                                        # the arches spring from the pier and abutments here
    ab_l = max(-half + 0.75, min(w_lo - 0.1, -PIER_A - 1.0))  # abutment faces, on the banks
    ab_r = min(half - 0.75, max(w_hi + 0.1, PIER_A + 1.0))
    steps = max(12, int(2 * half / 0.25))
    deck_a = [-half + 2 * half * i / steps for i in range(steps + 1)]
    foot = lambda a0, a1: min(env.height(*F.xz(a0 + (a1 - a0) * i / 6, 0.0)) for i in range(7)) - 0.3
    foot_l, foot_r = foot(-half, ab_l), foot(ab_r, half)
    arches = []
    for a0, a1 in ((ab_l, -PIER_A), (PIER_A, ab_r)):
        mid = (a0 + a1) / 2
        rise = min(0.5 * (a1 - a0) - 0.02, top(mid) - ARCH_CO - 0.34 - hs)
        if rise < 0.3:
            raise RuntimeError('arch bridge %d: no room for an arch (%.2f)' % (n, rise))
        arches.append(_arc(a0, a1, hs, rise, 10))
    # the body: deck to arches, abutments down into the banks (one outline, extruded across the bridge)
    prof = [(a, top(a) - ARCH_CO) for a in reversed(deck_a)]
    prof += [(-half, foot_l), (ab_l, foot_l)] + arches[0] + arches[1] + [(ab_r, foot_r), (half, foot_r)]
    side_prism(env, F, prof, -ARCH_W / 2, ARCH_W / 2, 'rim', 'arch_body')
    # dressed voussoir rings standing proud of both faces
    for pts in arches:
        ring = pts + list(reversed(_arc(pts[0][0] - 0.2, pts[-1][0] + 0.2, hs, (pts[5][1] - hs) + 0.22, 10)))
        side_prism(env, F, ring, -ARCH_W / 2 - 0.04, ARCH_W / 2 + 0.04, 'shore', 'arch_ring')
    clear, posts = _arch_deck(env, F, top, half, deck_a)
    # the pier with pointed cutwaters both ways, and their caps
    bed = min(env.height(*F.xz(0.0, b)) for b in (-1.2, 0.0, 1.2)) - 0.25
    pier = [(-PIER_A, -ARCH_W / 2), (0.0, -ARCH_W / 2 - CUT), (PIER_A, -ARCH_W / 2), (PIER_A, ARCH_W / 2), (0.0, ARCH_W / 2 + CUT), (-PIER_A, ARCH_W / 2)]
    plan_prism(env, F, pier, bed, hs + 0.1, 'rim', 'arch_pier')
    for sgn in (-1, 1):                                     # a sloped stone cap on each cutwater
        a0, b0 = 0.0, sgn * (ARCH_W / 2 + CUT + 0.04)
        pts = [F.P(-PIER_A - 0.04, sgn * ARCH_W / 2, hs + 0.1), F.P(a0, b0, hs + 0.1), F.P(PIER_A + 0.04, sgn * ARCH_W / 2, hs + 0.1),
               F.P(0.0, sgn * ARCH_W / 2, hs + 0.1)]
        tip = F.P(0.0, sgn * ARCH_W / 2, hs + 0.42)
        verts = pts + [tip]
        faces = [(0, 1, 2, 3), (0, 4, 1), (1, 4, 2), (2, 4, 3), (3, 4, 0)]
        _solid(env, 'arch_cap', verts, faces, 'slabs')
    # lowest span over the water: the arches' undersides away from the pier and abutments
    under = 9.0
    for pts in arches:
        for a, h in pts:
            if w_lo <= a <= w_hi and abs(a) > PIER_A + 1e-6 and ab_l + 1e-6 < a < ab_r - 1e-6:
                under = min(under, h - env.river_at(*F.xz(a, 0.0))[1])
    ends = (env.height(*F.xz(-half, 0.0)), env.height(*F.xz(half, 0.0)))
    rec = _record(F, bp, top, clear, under, ends, posts=posts, piles=1, footings=2)
    _check('arch', n, rec)
    return top, clear, rec


# ---------------------------------------------------------------- the covered timber bridge

COV_W, COV_POST, EAVE, RIDGE, OVERHANG = 2.6, 0.16, 2.2, 0.75, 0.25
PLANK = 0.06


def _planks(env, F, top, half, pitch, gap, width, name):
    """Planks across, spread evenly from end to end of the deck (the outer edge of the end planks is the deck's end).
    Each plank's top follows top(a) at both of its edges, so the walking surface is the planks' top within a few mm."""
    count = max(2, round(2 * half / pitch))
    pitch = 2 * half / count
    for i in range(count):
        a0, a1 = -half + i * pitch + gap / 2, -half + (i + 1) * pitch - gap / 2
        if i == 0:
            a0 = -half
        if i == count - 1:
            a1 = half
        beam(env, F, a0, a1, 0.0, top(a0) - PLANK / 2, top(a1) - PLANK / 2, width, PLANK, 'timber', name)
    return count


def _covered(env, n, bp):
    F = Frame(bp['x'], bp['z'], bp['tx'], bp['tz'])
    half, top = bp['half'], deck_top('covered', bp)
    C = env.C
    near = 1 if bp['tx'] >= 0 else -1                    # the side facing the game camera (+z): +b when tx > 0
    L = half - 0.25
    bays = 4
    stations = [-L + 2 * L * k / bays for k in range(bays + 1)]
    side = COV_W / 2
    eave = lambda a: _chord(bp, a) + COVER_RISE + EAVE       # a straight eave line along the chord
    # planks across, on three stringers and two edge beams
    planks = _planks(env, F, top, half, 0.29, 0.025, COV_W + 0.1, 'cov_plank')
    edges = (-half, *stations[1:-1], half)
    for b, (w, t) in ((-side, (0.16, 0.28)), (side, (0.16, 0.28)), (0.0, (0.12, 0.16))):
        for a0, a1 in zip(edges, edges[1:]):
            beam(env, F, a0, a1, b, top(a0) - PLANK - t / 2, top(a1) - PLANK - t / 2, w, t, 'timber_dark', 'cov_stringer')
    # posts, top plates, tie beams
    posts = 0
    for a in stations:
        for sgn in (-1, 1):
            post(env, F, a, sgn * side, top(a) - PLANK, eave(a), COV_POST, 'timber_dark')
            posts += 1
        rail(env, F, a, a, -side - 0.15, side + 0.15, eave(a) - 0.06, eave(a) - 0.06, 0.12, 'timber_dark', 'cov_tie')
    for sgn in (-1, 1):
        beam(env, F, -L - 0.1, L + 0.1, sgn * side, eave(-L) + 0.04, eave(L) + 0.04, 0.16, 0.14, 'timber_dark', 'cov_plate')
    # lattice sides: a low one on the camera's side (the deck shows over it), a taller one on the far side
    for sgn in (-1, 1):
        tall = 0.55 if sgn == near else 0.95
        b = sgn * side
        for a0, a1 in zip(stations, stations[1:]):
            p0, p1 = a0 + COV_POST / 2, a1 - COV_POST / 2
            beam(env, F, p0, p1, b, top(p0) + tall, top(p1) + tall, 0.09, 0.08, 'timber', 'cov_rail')
            for q0, q1 in ((p0, p1), (p1, p0)):
                rail(env, F, q0, q1, b, b, top(q0) + 0.04, top(q1) + tall - 0.04, 0.05, 'timber', 'cov_lattice')
    # flower boxes on the outside of the rails, filled with flowers from the scatter
    boxes = 0
    for sgn in (-1, 1):
        tall = 0.55 if sgn == near else 0.95
        for a0, a1 in zip(stations, stations[1:]):
            am = (a0 + a1) / 2
            b = sgn * (side + 0.17)
            h = top(am) + tall - 0.06
            post(env, F, am, b, h - 0.2, h, 0.85, 'timber_dark', d=0.24)
            boxes += 1
            if env.put:
                for k, (da, kind) in enumerate(((-0.26, 'flowers_p'), (0.0, 'flowers_y'), (0.26, 'flowers_w'))):
                    x, z = F.xz(am + da, b)
                    env.put(kind, x, z, h, (k * 2.1 + sgn) % 6.28, 0.55)
    # the slate gable roof: two slabs, a ridge cap, boarded gables
    a0, a1 = -half - OVERHANG + 0.1, half + OVERHANG - 0.1
    for sgn in (-1, 1):
        bo = sgn * (side + OVERHANG)
        pts = []
        for hh in (0.0, 0.1):
            pts += [F.P(a0, 0.0, eave(a0) + RIDGE + 0.2 + hh), F.P(a1, 0.0, eave(a1) + RIDGE + 0.2 + hh),
                    F.P(a1, bo, eave(a1) + 0.12 + hh), F.P(a0, bo, eave(a0) + 0.12 + hh)]
        hexa(env, pts, 'slate', 'cov_roof')
    beam(env, F, a0, a1, 0.0, eave(a0) + RIDGE + 0.33, eave(a1) + RIDGE + 0.33, 0.2, 0.1, 'timber_dark', 'cov_ridge')
    for a in (-L, L):
        h = eave(a)
        verts = [F.P(a - 0.03, -side - 0.05, h), F.P(a - 0.03, side + 0.05, h), F.P(a - 0.03, 0.0, h + RIDGE + 0.1),
                 F.P(a + 0.03, -side - 0.05, h), F.P(a + 0.03, side + 0.05, h), F.P(a + 0.03, 0.0, h + RIDGE + 0.1)]
        _solid(env, 'cov_gable', verts, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], 'timber')
    # two warm lanterns hanging from the inner tie beams, on the camera's side: they show under the eave
    for a in (stations[1], stations[-2]):
        x, z = F.xz(a, near * (side - 0.45))
        lantern(env, x, z, eave(a) - 0.8, hang=0.45)
    # stone footings on both banks
    for sgn in (-1, 1):
        a = sgn * (half - 0.55)
        low = min(env.height(*F.xz(a + d, 0.0)) for d in (-0.4, 0.0, 0.4)) - 0.4
        high = top(a) - PLANK - 0.01                        # a stone sill right under the planks
        if high - low < 0.25:
            raise RuntimeError('covered bridge %d: no room for a footing (%.2f)' % (n, high - low))
        post(env, F, a, 0.0, low, high, 0.8, 'rock', d=COV_W + 0.4)
    under = 9.0
    w_lo, w_hi = _water_span(env, F, half)
    k = w_lo
    while k <= w_hi:
        under = min(under, top(k) - PLANK - 0.28 - env.river_at(*F.xz(k, 0.0))[1])
        k += 0.1
    ends = (env.height(*F.xz(-half, 0.0)), env.height(*F.xz(half, 0.0)))
    clear = 2 * (side - COV_POST / 2)
    rec = _record(F, bp, top, clear, under, ends, planks=planks, posts=posts, footings=2, boxes=boxes)
    _check('covered', n, rec)
    return top, clear, rec


# ---------------------------------------------------------------- the suspension bridge

SUS_DECK, SUS_TOWER_B, SUS_TOWER_W, SUS_TALL = 2.4, 1.5, 0.42, 2.5


def _suspension(env, n, bp):
    F = Frame(bp['x'], bp['z'], bp['tx'], bp['tz'])
    half, top = bp['half'], deck_top('suspension', bp)
    at = tower_at(bp)
    for sgn in (-1, 1):
        d, _, rh = env.river_at(*F.xz(sgn * at, 0.0))
        if d < rh + 0.1:
            raise RuntimeError('suspension bridge %d: a gate tower stands in the water' % n)
    # planks on two edge stringers
    planks = _planks(env, F, top, half, 0.26, 0.035, SUS_DECK, 'sus_plank')
    segs = [-half + 2 * half * i / 12 for i in range(13)]
    for b in (-SUS_DECK / 2 + 0.12, SUS_DECK / 2 - 0.12):
        for a0, a1 in zip(segs, segs[1:]):
            beam(env, F, a0, a1, b, top(a0) - PLANK - 0.08, top(a1) - PLANK - 0.08, 0.14, 0.16, 'timber_dark', 'sus_stringer')
    # the gate towers: two stone pillars and a lintel at each bank, brass caps
    saddle = {}
    for sgn in (-1, 1):
        a = sgn * at
        g = min(env.height(*F.xz(a, b)) for b in (-SUS_TOWER_B, SUS_TOWER_B)) - 0.3
        h1 = top(a) + SUS_TALL
        for sb in (-1, 1):
            b = sb * SUS_TOWER_B
            post(env, F, a, b, g, top(a) + 0.4, SUS_TOWER_W + 0.12, 'rim')        # a wider foot course
            post(env, F, a, b, top(a) + 0.4, h1, SUS_TOWER_W, 'rim')
            post(env, F, a, b, h1, h1 + 0.08, SUS_TOWER_W + 0.1, 'slabs')
            pyramid(env, F, a, b, h1 + 0.08, SUS_TOWER_W + 0.02, 0.38, 'brass')
            saddle[(sgn, sb)] = h1 - 0.3
        post(env, F, a, 0.0, h1 - 0.62, h1 - 0.22, 0.34, 'rim', d=2 * SUS_TOWER_B - SUS_TOWER_W)
        post(env, F, a, 0.0, h1 - 0.22, h1 - 0.14, 0.42, 'slabs', d=2 * SUS_TOWER_B - SUS_TOWER_W + 0.1)
        x, z = F.xz(a, 0.0)
        lantern(env, x, z, h1 - 1.05, hang=0.12)
    # brass chains: a curve between the towers, back stays down to anchor blocks, hangers to the deck
    hangers = 0
    for sb in (-1, 1):
        b = sb * SUS_TOWER_B
        h0, h1 = saddle[(-1, sb)], saddle[(1, sb)]
        low = top(0) + 0.3
        pts, nrm = [], []
        for i in range(17):
            a = -at + 2 * at * i / 16
            s = a / at
            h = (h0 + h1) / 2 + (h1 - h0) * s / 2 - ((h0 + h1) / 2 - low) * (1 - s * s)
            pts.append(F.P(a, b, h))
            nrm.append((0, 0, 1))
        env.C.sweep(pts, nrm, 0.11, 0.11, 'brass', env.G, name='sus_chain')
        for i in range(1, 16):                               # a hanger to the end of a needle beam under the deck
            a = -at + 2 * at * i / 16
            post(env, F, a, b, top(a) - PLANK - 0.14, pts[i].z, 0.035, 'iron')
            if sb < 0:
                rail(env, F, a, a, -b - 0.06, b + 0.06, top(a) - PLANK - 0.1, top(a) - PLANK - 0.1, 0.1, 'timber_dark', 'sus_needle')
            hangers += 1
        for sgn in (-1, 1):
            a_end = sgn * (half - 0.12)
            g = env.height(*F.xz(a_end, b))
            post(env, F, a_end, b, g - 0.3, g + 0.32, 0.5, 'rim')
            hs = saddle[(sgn, sb)]
            back = [F.P(sgn * at + sgn * (a_end - sgn * at) * i / 6, b, hs + (g + 0.3 - hs) * (i / 6) ** 1.15) for i in range(7)]
            env.C.sweep(back, [(0, 0, 1)] * 7, 0.09, 0.09, 'brass', env.G, name='sus_stay')
    under = 9.0
    w_lo, w_hi = _water_span(env, F, half)
    k = w_lo
    while k <= w_hi:
        under = min(under, top(k) - PLANK - 0.16 - env.river_at(*F.xz(k, 0.0))[1])
        k += 0.1
    ends = (env.height(*F.xz(-half, 0.0)), env.height(*F.xz(half, 0.0)))
    clear = SUS_DECK - 0.04
    rec = _record(F, bp, top, clear, under, ends, planks=planks, posts=4, footings=8, hangers=hangers)
    _check('suspension', n, rec)
    return top, clear, rec


# ---------------------------------------------------------------- gorge versions (round 5)

def _ground_under(env, F, a, bs):
    return min(env.height(*F.xz(a, b)) for b in bs)


def _rim(env, F, top, half, sgn, bs, drop):
    """|a| where, going out from the middle towards sgn, the ground first stands within `drop` of the deck at every
    b in bs: the gorge's rim on that side."""
    a = 0.0
    while a < half:
        if _ground_under(env, F, sgn * a, bs) >= top(sgn * a) - drop:
            return a
        a += 0.05
    return half


def _ground_line(g, a0, a1, cap):
    """The ground 0.3 down along a0 .. a1 (every 0.25 or closer), never above cap(a)."""
    k = max(2, int(math.ceil(abs(a1 - a0) / 0.25)))
    return [(a, min(g(a) - 0.3, cap(a))) for a in (a0 + (a1 - a0) * i / k for i in range(k + 1))]


GORGE_RING, GORGE_SPANDREL = 0.26, 0.42


def _arch_gorge(env, n, bp):
    F = Frame(bp['x'], bp['z'], bp['tx'], bp['tz'])
    half, top = bp['half'], deck_top('arch', bp)
    w_lo, w_hi = _water_span(env, F, half)
    level = max(env.river_at(*F.xz(k, 0.0))[1] for k in (w_lo, 0.0, w_hi))
    bs = (-ARCH_W / 2 - 0.3, 0.0, ARCH_W / 2 + 0.3)
    g = lambda a: _ground_under(env, F, a, bs)
    # one main arch over the water: a semicircle on stilted piers, segmental when the gorge is too shallow for one
    s0, s1 = max(-half + 1.4, w_lo - 0.4), min(half - 1.4, w_hi + 0.4)
    if s1 - s0 < 1.5:
        raise RuntimeError('arch bridge %d: the gorge is too narrow for its arch (%.2f)' % (n, s1 - s0))
    c, hw = (s0 + s1) / 2, (s1 - s0) / 2
    crown = top(c) - ARCH_CO - GORGE_SPANDREL
    hs = max(level + 0.45, crown - hw)
    rise = crown - hs
    if rise < 0.6:
        raise RuntimeError('arch bridge %d: no room for an arch (%.2f)' % (n, rise))
    arc = _arc(s0, s1, hs, rise, 16)
    steps = max(16, int(math.ceil(2 * half / 0.25)))
    deck_a = [-half + 2 * half * i / steps for i in range(steps + 1)]
    cap = lambda a: top(a) - ARCH_CO - 0.15
    # the body: deck to arch and down the gorge's sides to its floor, 0.3 into the ground (one outline, extruded)
    left, right = _ground_line(g, -half, s0, cap), _ground_line(g, s1, half, cap)
    left[-1] = (s0, min(left[-1][1], hs - 0.1))
    right[0] = (s1, min(right[0][1], hs - 0.1))
    prof = [(a, top(a) - ARCH_CO) for a in reversed(deck_a)] + left + arc + right
    side_prism(env, F, prof, -ARCH_W / 2, ARCH_W / 2, 'rim', 'arch_body')
    ring = arc + list(reversed(_arc(s0 - GORGE_RING, s1 + GORGE_RING, hs, rise + GORGE_RING, 16)))
    side_prism(env, F, ring, -ARCH_W / 2 - 0.04, ARCH_W / 2 + 0.04, 'shore', 'arch_ring')
    clear, posts = _arch_deck(env, F, top, half, deck_a)
    # the piers the arch springs from, standing on the gorge floor, with an impost slab and a pilaster up the spandrel
    footings = 0
    for sgn, s in ((-1, s0), (1, s1)):
        p0, p1 = sorted((s + sgn * 0.05, s - sgn * 0.9))
        low = min(g(p0), g((p0 + p1) / 2), g(p1)) - 0.3
        if low < hs - 0.1:
            plan_prism(env, F, [(p0, -ARCH_W / 2 - 0.22), (p1, -ARCH_W / 2 - 0.22), (p1, ARCH_W / 2 + 0.22), (p0, ARCH_W / 2 + 0.22)],
                       low, hs + 0.05, 'rim', 'arch_pier')
            footings += 1
        q0, q1 = sorted((s + sgn * 0.1, s - sgn * 0.95))
        plan_prism(env, F, [(q0, -ARCH_W / 2 - 0.28), (q1, -ARCH_W / 2 - 0.28), (q1, ARCH_W / 2 + 0.28), (q0, ARCH_W / 2 + 0.28)],
                   hs + 0.05, hs + 0.17, 'slabs', 'arch_impost')
        r0, r1 = sorted((s - sgn * 0.3, s - sgn * 0.85))
        h_top = min(top(r0), top(r1)) - ARCH_CO - 0.12
        plan_prism(env, F, [(r0, -ARCH_W / 2 - 0.1), (r1, -ARCH_W / 2 - 0.1), (r1, ARCH_W / 2 + 0.1), (r0, ARCH_W / 2 + 0.1)],
                   hs + 0.17, h_top, 'rim', 'arch_pilaster')
    # abutments: dressed blocks where the gorge's walls meet the rims, set into the rock
    for sgn in (-1, 1):
        r = _rim(env, F, top, half, sgn, bs, 0.45)
        b0, b1 = sorted((sgn * max(0.0, r - 0.8), sgn * min(half, r + 0.5)))
        if b1 - b0 < 0.4:
            continue
        low = min(g(b0), g((b0 + b1) / 2), g(b1)) - 0.3
        h1 = min(top(b0), top(b1)) - ARCH_CO - 0.14
        if h1 - low < 0.3:
            continue
        rect = lambda w: [(b0, -w), (b1, -w), (b1, w), (b0, w)]
        plan_prism(env, F, rect(ARCH_W / 2 + 0.4), low, h1, 'shore', 'arch_abutment')
        plan_prism(env, F, rect(ARCH_W / 2 + 0.46), h1, h1 + 0.08, 'slabs', 'arch_abutment_cap')
        footings += 1
    under = min(h - env.river_at(*F.xz(a, 0.0))[1] for a, h in arc if w_lo <= a <= w_hi)
    ends = (env.height(*F.xz(-half, 0.0)), env.height(*F.xz(half, 0.0)))
    rec = _record(F, bp, top, clear, under, ends, posts=posts, piles=0, footings=footings)
    rec['depth'] = round(bp['depth'], 2)
    rec['arch'] = [round(s0, 2), round(s1, 2), round(hs, 2), round(crown, 2)]
    _check('arch', n, rec)
    return top, clear, rec


SUS_GORGE_TALL = 3.0


def _suspension_gorge(env, n, bp):
    F = Frame(bp['x'], bp['z'], bp['tx'], bp['tz'])
    half, top = bp['half'], deck_top('suspension', bp)
    bs = (-SUS_TOWER_B, SUS_TOWER_B)
    # a gate tower on each rim (the two rims may lie at different distances from the middle)
    at = {sgn: sgn * min(half - 0.45, _rim(env, F, top, half, sgn, bs, 0.5) + 0.4) for sgn in (-1, 1)}
    for sgn in (-1, 1):
        d, _, rh = env.river_at(*F.xz(at[sgn], 0.0))
        if d < rh + 0.1:
            raise RuntimeError('suspension bridge %d: a gate tower stands in the water' % n)
    planks = _planks(env, F, top, half, 0.26, 0.035, SUS_DECK, 'sus_plank')
    segs = [-half + 2 * half * i / 16 for i in range(17)]
    for b in (-SUS_DECK / 2 + 0.12, SUS_DECK / 2 - 0.12):
        for a0, a1 in zip(segs, segs[1:]):
            beam(env, F, a0, a1, b, top(a0) - PLANK - 0.08, top(a1) - PLANK - 0.08, 0.14, 0.16, 'timber_dark', 'sus_stringer')
    saddle = {}
    for sgn in (-1, 1):
        a = at[sgn]
        g = _ground_under(env, F, a, bs) - 0.3
        h1 = top(a) + SUS_GORGE_TALL
        for sb in (-1, 1):
            b = sb * SUS_TOWER_B
            post(env, F, a, b, g, top(a) + 0.4, SUS_TOWER_W + 0.12, 'rim')
            post(env, F, a, b, top(a) + 0.4, h1, SUS_TOWER_W, 'rim')
            post(env, F, a, b, h1, h1 + 0.08, SUS_TOWER_W + 0.1, 'slabs')
            pyramid(env, F, a, b, h1 + 0.08, SUS_TOWER_W + 0.02, 0.38, 'brass')
            saddle[(sgn, sb)] = h1 - 0.3
        post(env, F, a, 0.0, h1 - 0.62, h1 - 0.22, 0.34, 'rim', d=2 * SUS_TOWER_B - SUS_TOWER_W)
        post(env, F, a, 0.0, h1 - 0.22, h1 - 0.14, 0.42, 'slabs', d=2 * SUS_TOWER_B - SUS_TOWER_W + 0.1)
        x, z = F.xz(a, 0.0)
        lantern(env, x, z, h1 - 1.05, hang=0.12)
    # brass chains from tower to tower (a parabola whose lowest point is 0.35 over the deck's middle), hangers down to
    # needle beams under the deck, back stays to anchor blocks on the road behind each tower
    hangers = 0
    a_l, a_r = at[-1], at[1]
    for sb in (-1, 1):
        b = sb * SUS_TOWER_B
        h0, h1 = saddle[(-1, sb)], saddle[(1, sb)]
        sag = (h0 + h1) / 2 - (top((a_l + a_r) / 2) + 0.35)
        pts = []
        for i in range(17):
            u = i / 16
            a = a_l + (a_r - a_l) * u
            pts.append(F.P(a, b, h0 + (h1 - h0) * u - sag * 4 * u * (1 - u)))
        env.C.sweep(pts, [(0, 0, 1)] * 17, 0.11, 0.11, 'brass', env.G, name='sus_chain')
        for i in range(1, 16):
            a = a_l + (a_r - a_l) * i / 16
            if pts[i].z - top(a) < 0.25:
                raise RuntimeError('suspension bridge %d: the chain comes down to the deck' % n)
            post(env, F, a, b, top(a) - PLANK - 0.14, pts[i].z, 0.035, 'iron')
            if sb < 0:
                rail(env, F, a, a, -b - 0.06, b + 0.06, top(a) - PLANK - 0.1, top(a) - PLANK - 0.1, 0.1, 'timber_dark', 'sus_needle')
            hangers += 1
        for sgn in (-1, 1):
            a_end = at[sgn] + sgn * 1.2
            g = env.height(*F.xz(a_end, b))
            post(env, F, a_end, b, g - 0.3, g + 0.32, 0.5, 'rim')
            hs = saddle[(sgn, sb)]
            back = [F.P(at[sgn] + (a_end - at[sgn]) * i / 6, b, hs + (g + 0.3 - hs) * (i / 6) ** 1.15) for i in range(7)]
            env.C.sweep(back, [(0, 0, 1)] * 7, 0.09, 0.09, 'brass', env.G, name='sus_stay')
    under = 9.0
    w_lo, w_hi = _water_span(env, F, half)
    k = w_lo
    while k <= w_hi:
        under = min(under, top(k) - PLANK - 0.16 - env.river_at(*F.xz(k, 0.0))[1])
        k += 0.1
    ends = (env.height(*F.xz(-half, 0.0)), env.height(*F.xz(half, 0.0)))
    rec = _record(F, bp, top, SUS_DECK - 0.04, under, ends, planks=planks, posts=4, footings=8, hangers=hangers)
    rec['depth'] = round(bp['depth'], 2)
    rec['towers'] = [round(a_l, 2), round(a_r, 2)]
    _check('suspension', n, rec)
    return top, SUS_DECK - 0.04, rec


BUILDERS = dict(arch=_arch, covered=_covered, suspension=_suspension)
GORGE_BUILDERS = dict(arch=_arch_gorge, suspension=_suspension_gorge)


def build_bridge(kind, n, bp, env):
    """Builds bridge `n` of `kind` over the crossing `bp`. Returns dict(top=a -> walking surface height, clear=walkable
    width between its sides, reach=half width of the whole structure across, record=its numbers for the BRIDGES
    record: planks, posts, piles, footings, rise, endGap, overWater, clearWidth, at=[x, top(0), z, half], and
    counts of its own). With bp['depth'] >= GORGE it builds the kind's gorge version. Raises when a deck end is more than END_GAP off the ground or a span is closer than
    OVER_WATER to the water."""
    if kind not in BUILDERS:
        raise ValueError('no bridge kind %r (wanted %s)' % (kind, ', '.join(BUILDERS)))
    if is_gorge(bp) and kind not in GORGE_BUILDERS:
        raise ValueError('the %s bridge has no gorge version (depth %.2f)' % (kind, bp['depth']))
    top, clear, rec = (GORGE_BUILDERS if is_gorge(bp) else BUILDERS)[kind](env, n, bp)
    rec['kind'] = kind
    return dict(top=top, clear=clear, reach=KINDS[kind]['reach'], record=rec)


# ---------------------------------------------------------------- road furniture
# Each piece stands at ground point (x, z) with its foot at height y; yaw (radians) turns its a axis (the road's
# direction) from +x towards +z. Each returns its footprint radius (for the recipe's occupancy list).

def avenue_lamp(env, x, z, y, yaw):
    """A tall avenue lamp: a stone base with a cap, an iron post, a cross arm along the road with a lantern hanging
    from each end, a finial."""
    F = yaw_frame(x, z, yaw)
    post(env, F, 0.0, 0.0, y - 0.1, y + 0.42, 0.5, 'rim')
    post(env, F, 0.0, 0.0, y + 0.42, y + 0.5, 0.58, 'slabs')
    env.C.cyl((x, -z, y + 1.6), 0.07, 2.2, 'iron', env.G, verts=8, r_top=0.05)
    env.C.cyl((x, -z, y + 0.62), 0.12, 0.24, 'iron', env.G, verts=8, r_top=0.08)
    rail(env, F, -0.62, 0.62, 0.0, 0.0, y + 2.62, y + 2.62, 0.07, 'iron', 'lamp_arm')
    pyramid(env, F, 0.0, 0.0, y + 2.66, 0.16, 0.3, 'brass')
    for sgn in (-1, 1):
        lx, lz = F.xz(sgn * 0.56, 0.0)
        lantern(env, lx, lz, y + 2.2, hang=0.1, size=0.9)
    return 0.7


def path_marker(env, x, z, y, yaw):
    """A low dressed stone at a footpath's edge with a small warm light set in its face (towards +a)."""
    F = yaw_frame(x, z, yaw)
    post(env, F, 0.0, 0.0, y - 0.08, y + 0.06, 0.36, 'rim')
    post(env, F, 0.0, 0.0, y + 0.06, y + 0.5, 0.26, 'rim')
    pyramid(env, F, 0.0, 0.0, y + 0.5, 0.3, 0.14, 'slabs')
    post(env, F, 0.0, 0.0, y + 0.2, y + 0.25, 0.3, 'slabs')         # a dressed band round its middle
    lx, lz = F.xz(0.12, 0.0)
    env.C.box((lx, -lz, y + 0.36), (0.1, 0.1, 0.12), 'lamp', env.G, rot=(0, 0, F.yaw))
    hx, hz = F.xz(0.14, 0.0)
    env.C.box((hx, -hz, y + 0.44), (0.1, 0.16, 0.03), 'iron', env.G, rot=(0, 0, F.yaw))   # an iron hood over the light
    env.glows.append(dict(kind='lantern', x=round(lx, 4), y=round(y + 0.36, 4), z=round(lz, 4)))
    return 0.25


GATE_LANE = 1.7


def gate_arch(env, x, z, y, yaw):
    """A stone gate arch over a lane GATE_LANE wide running along a: two piers with caps, a round arch of dressed
    stones with a keystone, a lantern hanging under it."""
    F = yaw_frame(x, z, yaw + math.pi / 2)                  # its a axis runs across the lane
    half, pw, deep, spring = GATE_LANE / 2 + 0.05, 0.46, 0.5, 1.95
    for sgn in (-1, 1):
        a = sgn * (half + pw / 2)
        post(env, F, a, 0.0, y - 0.1, y + 0.22, pw + 0.12, 'rim', d=deep + 0.12)
        post(env, F, a, 0.0, y + 0.22, y + spring, pw, 'rim', d=deep)
        post(env, F, a, 0.0, y + spring, y + spring + 0.08, pw + 0.08, 'slabs', d=deep + 0.08)
    inner = _arc(-half, half, y + spring + 0.08, half * 0.92, 10)
    outer = _arc(-half - pw, half + pw, y + spring + 0.08, half * 0.92 + 0.38, 10)
    ring = inner + list(reversed(outer))
    side_prism(env, F, ring, -deep / 2, deep / 2, 'rim', 'gate_ring')
    top = y + spring + 0.08 + half * 0.92 + 0.38
    post(env, F, 0.0, 0.0, top - 0.32, top + 0.06, 0.3, 'slabs', d=deep + 0.06)
    lantern(env, x, z, top - 0.75, hang=0.18, size=0.85)
    return half + pw + 0.1


def pergola(env, x, z, y, yaw, bays=4):
    """A timber flower pergola of `bays` bays over a footpath running along a: posts on stone feet, two beams, cross
    rafters, climbing green and flowers along the top and at the post feet (scatter copies through env.put)."""
    F = yaw_frame(x, z, yaw)
    bay, half_w, tall = 1.0, 0.85, 2.15
    L = bays * bay / 2
    for k in range(bays + 1):
        a = -L + k * bay
        for sgn in (-1, 1):
            post(env, F, a, sgn * half_w, y - 0.05, y + 0.14, 0.22, 'rim')
            post(env, F, a, sgn * half_w, y + 0.14, y + tall, 0.12, 'timber')
    for sgn in (-1, 1):
        beam(env, F, -L - 0.25, L + 0.25, sgn * half_w, y + tall + 0.07, y + tall + 0.07, 0.1, 0.14, 'timber_dark', 'perg_beam')
    for k in range(2 * bays + 1):
        a = -L + k * bay / 2
        rail(env, F, a, a, -half_w - 0.3, half_w + 0.3, y + tall + 0.2, y + tall + 0.2, 0.07, 'timber', 'perg_rafter')
    if env.put:
        kinds = ('flowers_p', 'flowers_w', 'flowers_p', 'flowers_y')
        for k in range(2 * bays + 1):
            for sgn in (-1, 1):
                fx, fz = F.xz(-L + k * bay / 2, sgn * half_w)
                env.put('bush_b', fx, fz, y + tall - 0.05, k * 1.3 + sgn, 0.42)        # green over the beam
                if k < 2 * bays:
                    gx, gz = F.xz(-L + (k + 0.5) * bay / 2, sgn * half_w)
                    env.put(kinds[(k + (sgn > 0)) % 4], gx, gz, y + tall + 0.13, k * 1.7 + sgn, 1.0)
        for sgn in (-1, 1):                                   # climbers at the four corner posts
            for a in (-L, L):
                fx, fz = F.xz(a, sgn * (half_w + 0.18))
                env.put('bush_a', fx, fz, y, a + sgn, 0.55)
    return L + 0.4


def fork_planter(env, x, z, y, yaw):
    """A round stone planter for a road fork: a low wall with a wide coping to sit on, earth, a broadleaf tree (a
    scatter copy through env.put)."""
    C, G = env.C, env.G
    C.cyl((x, -z, y + 0.18), 1.05, 0.5, 'rim', G, verts=14, smooth=False)
    C.cyl((x, -z, y + 0.47), 1.16, 0.08, 'slabs', G, verts=14, smooth=False)
    C.cyl((x, -z, y + 0.5), 0.86, 0.04, 'earth', G, verts=12, smooth=False)
    F = yaw_frame(x, z, yaw)
    for k in range(4):                                       # four stone foot blocks round the base
        a = math.pi / 4 + k * math.pi / 2
        post(env, F, 1.0 * math.cos(a), 1.0 * math.sin(a), y - 0.05, y + 0.1, 0.32, 'rim')
    if env.put:
        env.put('broad_a', x, z, y + 0.48, yaw, 0.85)
        for k in range(3):
            a = yaw + k * 2.1
            env.put(('flowers_w', 'flowers_y', 'flowers_p')[k], x + 0.6 * math.cos(a), z + 0.6 * math.sin(a), y + 0.52, a, 0.5)
    return 1.25


def signpost(env, x, z, y, yaw):
    """A timber signpost with three pointed boards at three heights and three headings (no text), a stone foot."""
    F = yaw_frame(x, z, yaw)
    post(env, F, 0.0, 0.0, y - 0.05, y + 0.2, 0.3, 'rim')
    post(env, F, 0.0, 0.0, y + 0.2, y + 2.05, 0.12, 'timber_dark')
    pyramid(env, F, 0.0, 0.0, y + 2.05, 0.16, 0.16, 'brass')
    for h, turn, length in ((1.82, 0.0, 0.9), (1.55, 2.3, 0.8), (1.28, -2.0, 0.85)):
        G2 = yaw_frame(x, z, yaw + turn)
        a0, a1, w = 0.07, 0.07 + length, 0.2
        tip = a1 + 0.14
        # an arrow board seen from the side: the outline is in (a, h), extruded across b
        prof = [(a0, y + h - w / 2), (a1, y + h - w / 2), (tip, y + h), (a1, y + h + w / 2), (a0, y + h + w / 2)]
        side_prism(env, G2, prof, -0.025, 0.025, 'timber', 'sign_board')
    return 0.5


def bench(env, x, z, y, yaw):
    """A bench with a back, along a, facing -b: two stone feet, timber seat and back slats, iron arm rests."""
    F = yaw_frame(x, z, yaw)
    L = 1.5
    for sgn in (-1, 1):
        post(env, F, sgn * (L / 2 - 0.12), 0.0, y - 0.03, y + 0.38, 0.14, 'rim', d=0.46)
        rail(env, F, sgn * (L / 2 - 0.12), sgn * (L / 2 - 0.12), -0.22, 0.2, y + 0.64, y + 0.64, 0.05, 'iron', 'bench_arm')
        post(env, F, sgn * (L / 2 - 0.12), -0.2, y + 0.38, y + 0.64, 0.05, 'iron')
    for k, b in enumerate((-0.16, 0.0, 0.16)):
        beam(env, F, -L / 2, L / 2, b, y + 0.42, y + 0.42, 0.13, 0.05, 'timber', 'bench_seat')
    for k, h in enumerate((0.62, 0.8)):
        b = 0.22 + 0.06 * k
        beam(env, F, -L / 2 + 0.05, L / 2 - 0.05, b, y + h, y + h, 0.05, 0.12, 'timber', 'bench_back')
    for sgn in (-1, 1):
        rail(env, F, sgn * (L / 2 - 0.2), sgn * (L / 2 - 0.2), 0.2, 0.3, y + 0.42, y + 0.9, 0.05, 'timber_dark', 'bench_upright')
    return 0.9


FURNITURE = dict(avenue_lamp=avenue_lamp, path_marker=path_marker, gate_arch=gate_arch, pergola=pergola,
                 fork_planter=fork_planter, signpost=signpost, bench=bench)
