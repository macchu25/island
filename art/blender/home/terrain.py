"""Home island (island C): the ground of the whole island, in island space.

  blender -b --python art/blender/home/terrain.py -- --out apps/web/public/assets/island-c [--render DIR]
  then: pnpm home:pack

Writes OUT/terrain.glb and OUT/scatter.glb (uncompressed) and OUT/sidecar.json (`@terrain`, `@scatter`);
art/blender/home/pack.mjs compresses the files, checks them against the layout and writes manifest.json version 2.
With --render DIR it also renders stills (--shots whole,town,cove,waterfall,mill,lighthouse,top; --prefix NAME_).

A port of art/blender/mining/terrain.py (the mining island's ground), reading apps/web/src/island/layout.json, dressed
as a kept place, like the old island (not wild country):
  - one height field over the island outline: lawn to the shore, a ridge along the back rim that joins the two back
    mountains (the plot `gas` sits on its saddle), the layout's peaks with warm rock only on steep faces and summits
    and snow on the two highest; grass and pines up to about two thirds of their height;
  - a shore of dressed stone blocks in courses all round, a cliff where a peak meets the sea, one small sand cove
    beside the dock;
  - every plot flat at its own `y` inside its radius (and FLAT_PAD more), blending into the land over BLEND, and
    ringed by a cobbled apron; a small cobbled square south of the breeding plot with a well and benches;
  - the layout's river from a waterfall on the east mountain to the sea, its surface only ever going down, between
    grass banks with stepping stones, a timber watermill and two footbridges; the pond with a stone rim and lilies;
  - the layout's path graph as cobblestone ribbons with small kerb stones, stone steps where steep, lanterns and
    signposts beside them, hedges or low dry-stone walls along some;
  - fenced garden patches, flower beds and drifts in three colours, broadleaf groves and avenue trees;
  - a stone lighthouse on the front-left headland, dressed sea rocks offshore, a timber pier with a moored boat.
Ground kinds are not separate meshes: every vertex carries (rock, sand) weights in the second UV set and a tint in
the vertex colour, so apps/web/src/mining/terrainMaterial.ts draws the ground unchanged.

The builders below are copies of the mining recipe's (bridge, lantern, fence, signpost, crate, barrel, boat,
scatter export): those read the mining module's own globals (its layout, its height function), so they
cannot be imported. The helpers they call are the home island's (art/blender/island_c/build.py executed without its
last line, as the mining recipe does).

Axes: functions below work in three.js ground axes (x, z); a vertex is written as Blender (x, -z, height).
"""
import importlib.util
import json
import math
import os
import random
import types

import bmesh
import bpy
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
HOME_RECIPE = os.path.join(HERE, '..', 'island_c', 'build.py')


def load_home_recipe():
    src = open(HOME_RECIPE, encoding='utf-8').read().rstrip()
    if not src.endswith('\nmain()'):
        raise RuntimeError('island_c/build.py no longer ends with main(): the home terrain recipe cannot load it')
    mod = types.ModuleType('island_c_build')
    mod.__file__ = os.path.abspath(HOME_RECIPE)
    exec(compile(src[:-len('main()')], mod.__file__, 'exec'), mod.__dict__)
    return mod


C = load_home_recipe()


def load_road_parts():
    """home-scene's bridges and road furniture (art/blender/home/road_parts.py)."""
    spec = importlib.util.spec_from_file_location('road_parts', os.path.join(HERE, 'road_parts.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


RP = load_road_parts()

# HOME_LAYOUT: a draft layout (Round 5's levels) read instead of the game's, so the running preview never shows new plot
# heights over the old ground. HOME_BARE=1: the land, water, plots and plain roads only (no places, plants, furniture).
LAYOUT_PATH = os.environ.get('HOME_LAYOUT') or os.path.join(C.ROOT, 'apps', 'web', 'src', 'island', 'layout.json')
LAYOUT = json.load(open(LAYOUT_PATH, encoding='utf-8'))
LEVELS = LAYOUT.get('levels')
BARE = bool(os.environ.get('HOME_BARE'))
ISL = LAYOUT['island']
PLOTS = {}
for _grp in ('buildings', 'habitats'):
    for _k, _v in LAYOUT[_grp].items():
        PLOTS[_k] = dict(x=_v['x'], y=_v['y'], z=_v['z'], r=_v['r'], group=_grp)
PEAKS = [dict(p, seed=61.0 + 7.0 * i) for i, p in enumerate(LAYOUT['peaks'])]
POND = LAYOUT['pond']
TOWN = ('breeding', 'market', 'extractor', 'codex')
CLOUD = (LAYOUT.get('cloudHill') or {}).get('hill')     # Cloud Hill: the wide green hill behind and round the plot `gas`
# Plots where no monster stands (OFF_ISLAND in apps/web/src/island/placement.ts): open lawn, without a cobbled ring or
# worn grass, and flowers grow on them too.
MEADOW_PLOTS = ('gas',) if CLOUD else ()

MAX_TRIS, MAX_BYTES, MAX_DRAWS = 240_000, 3_200_000, 12
STEP = 0.5              # fine grid step of the ground (1.0 on open lawn: see build_terrain)
BLEND = 3.0             # a plot's flat ground reaches the land's own height this far outside its flat disc
FLAT_PAD = 0.8          # the flat disc reaches this far outside the plot's radius (a triangle across the rim stays flat)
SEA = -1.25             # apps/web/src/island/c/look.ts FLAT_SEA.y
SEABED = -1.9
FLAT_TOL = 0.02         # pack.mjs: the exported ground is this flat at every plot
EXTENT = 1.25           # the ground mesh and the height grid cover the ellipse radii times this
BIG_PEAK = 6.0          # a peak this high is a mountain (rock faces, pines); lower ones are grassy hills
RANGE_PEAK = 16.0       # Round 5: only a summit above this stands on the range (rock, snow); lower ones are green hills
SNOW_LINE = 22.0        # Round 5: snow only above this height, only on the range's summits


def smoothstep(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def mix3(a, b, t):
    return tuple(lerp(a[i], b[i], t) for i in range(3))


def n2(x, z, seed):
    """Smooth noise in about -1..1."""
    return noise.noise(Vector((x, z, seed)))


def ang_diff(a, b):
    return (a - b + math.pi) % (2 * math.pi) - math.pi


def ellipse_e(x, z):
    return math.hypot((x - ISL['cx']) / ISL['rx'], (z - ISL['cz']) / ISL['rz'])


def outline_r(th, heads=None):
    """The island outline as a factor of the ellipse radius by angle: bays and headlands, never a plain ellipse."""
    r = (1.0 + 0.045 * math.sin(3 * th + 0.7) + 0.03 * math.sin(5 * th + 2.1) + 0.02 * math.sin(7 * th + 0.4)
         + 0.012 * math.sin(11 * th + 1.3))
    for deg, amount, width in (HEADLANDS if heads is None else heads):
        d = ang_diff(th, math.radians(deg)) / math.radians(width)
        r += amount * math.exp(-d * d)
    return r


def plan_headlands():
    """Where a peak or the dock stands near the ellipse's rim, the outline reaches out round it: (angle in degrees
    from the island centre in ellipse space, amount as a factor of the radius, half width in degrees)."""
    out = []
    for p in PEAKS:
        x, z, r = p['x'], p['z'], p['r']
        e = ellipse_e(x, z)
        if e < 0.55:
            continue
        th = math.atan2((z - ISL['cz']) / ISL['rz'], (x - ISL['cx']) / ISL['rx'])
        reach = (e - 1.0) + 1.15 * r / ISL['rz']        # how far its foot would stand past the plain ellipse
        amount = max(0.03, min(0.13, reach + 0.04)) * smoothstep(0.55, 0.8, e)
        out.append((math.degrees(th), amount, max(8.0, math.degrees(1.1 * r / (ISL['rx'] * e)))))
    out.extend(BAYS)
    d = PLOTS['dock']                                   # the sand cove south of the dock lies in a shallow bay
    out.append((math.degrees(math.atan2((d['z'] - ISL['cz']) / ISL['rz'], (d['x'] - ISL['cx']) / ISL['rx'])) - 10.4, -0.05, 4.0))
    # the dock: the outline passes DOCK_SHORE beyond its rim, straight out from the island's centre (a headland or a
    # bay, whichever it takes), so that its pier stands over the sea
    d = PLOTS['dock']
    dx, dz = d['x'] - ISL['cx'], d['z'] - ISL['cz']
    dl = math.hypot(dx, dz)
    tx, tz = d['x'] + dx / dl * (d['r'] + DOCK_SHORE), d['z'] + dz / dl * (d['r'] + DOCK_SHORE)
    th = math.atan2((tz - ISL['cz']) / ISL['rz'], (tx - ISL['cx']) / ISL['rx'])
    base = outline_r(th, out)
    out.append((math.degrees(th), ellipse_e(tx, tz) - base, 7.0))
    return out


DOCK_SHORE = 0.9 if LAYOUT.get('levels') else 2.4     # Round 5: the shore 3.1 from the dock's centre, the pier starts at the water
# The coast's own bays and headland (angle in degrees in ellipse space, amount as a factor of the radius, half width
# in degrees): in the south two bays with a rounded headland between them (east of the knoll, west of the river's
# mouth), in the west one bay below the dock.
BAYS = [(84.0, -0.12, 5.0), (97.0, 0.055, 5.5), (111.0, -0.13, 5.5), (188.0, -0.12, 7.0)]
HEADLANDS = plan_headlands()


def island_f(x, z):
    """0 at the island centre, 1 on the outline."""
    dx = (x - ISL['cx']) / ISL['rx']
    dz = (z - ISL['cz']) / ISL['rz']
    return math.hypot(dx, dz) / outline_r(math.atan2(dz, dx))


def plot_gap(x, z):
    """Distance to the nearest plot rim (negative inside a plot)."""
    return min(math.hypot(x - p['x'], z - p['z']) - p['r'] for p in PLOTS.values())


# ---------------------------------------------------------------- the land
def plan_ridges():
    """Ridge lines, each a list of (x, z, crest height): the back ridge from the cave peak over the west mountain and
    the plot `gas` (on its saddle) to the east mountain; and a spur from the quarry peak to the workshop's terrace.
    The river runs between the east mountain and the quarry peak."""
    pk = {p['name']: p for p in PEAKS}
    gas, ws = PLOTS['gas'], PLOTS['workshop']
    chains = [[(pk['cave']['x'], pk['cave']['z'], 0.45 * pk['cave']['h']), (pk['west']['x'], pk['west']['z'], 0.42 * pk['west']['h']),
               (gas['x'], gas['z'], gas['y'] - 0.4), (pk['east']['x'], pk['east']['z'], 0.4 * pk['east']['h'])],
              [(pk['quarry']['x'], pk['quarry']['z'], 0.45 * pk['quarry']['h']), (ws['x'] + 4.0, ws['z'] - 1.0, ws['y'] - 0.3)]]
    out = []
    for chain in chains:
        line = [chain[0]]
        for (ax, az, ah), (bx, bz, bh) in zip(chain, chain[1:]):
            line.append(((ax + bx) / 2, (az + bz) / 2 + 2.5, min(ah, bh) * 0.9))
            line.append((bx, bz, bh))
        out.append(line)
    return out


RIDGES = plan_ridges()
RIDGE_W = 12.0


def ridge_h(x, z):
    best, hh = 1e9, 0.0
    for line in RIDGES:
        for (ax, az, ah), (bx, bz, bh) in zip(line, line[1:]):
            vx, vz = bx - ax, bz - az
            t = max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)))
            d = math.hypot(x - ax - t * vx, z - az - t * vz)
            if d < best:
                best, hh = d, lerp(ah, bh, t)
    w = RIDGE_W * (1.0 + 0.25 * n2(x * 0.08, z * 0.08, 13.0))
    k = 1.0 - smoothstep(0.0, w, best)
    if k <= 0:
        return 0.0
    h = hh * k * k * (3 - 2 * k)
    rid = 1.0 - abs(n2(x * 0.28, z * 0.28, 17.0))       # crags along the ridge's flanks
    return h + 1.1 * k * (1 - k) * 4 * (rid * rid - 0.4)


SUMMIT_R = 0.85 if LAYOUT.get('levels') else 0.64   # the summit part's foot as a part of the peak's r


def plan_massifs():
    """A mountain (h >= BIG_PEAK) is a summit and two lower shoulders on its inland side, so its top stands
    off-centre over its foot and grass and pines climb between the shoulders: (x, z, h, r, is the summit)."""
    for p in PEAKS:
        if p['h'] < BIG_PEAK:
            continue
        inland = math.atan2(ISL['cz'] - p['z'], ISL['cx'] - p['x'])
        rr = random.Random(int(p['seed'] * 10))
        p['parts'] = [(p['x'], p['z'], p['h'], SUMMIT_R * p['r'], True)]
        for sgn, hf in ((-1, 0.54), (1, 0.4)):
            a = inland + sgn * math.radians(rr.uniform(34.0, 48.0))
            d = 0.44 * p['r']
            p['parts'].append((p['x'] + d * math.cos(a), p['z'] + d * math.sin(a), hf * p['h'], 0.56 * p['r'], False))


plan_massifs()


def part_h(p, cx, cz, ph, pr, x, z, s):
    dx, dz = x - cx, z - cz
    d = math.hypot(dx, dz)
    if d > pr * 1.4:
        return 0.0
    th = math.atan2(dz, dx)
    mod = 1.0 + 0.2 * n2(math.cos(th) * 1.6, math.sin(th) * 1.6, s) + 0.08 * n2(math.cos(th) * 4.0, math.sin(th) * 4.0, s + 1)
    mod = lerp(1.0, mod, smoothstep(0.0, 0.35 * pr, d))
    t = d / (pr * mod)
    if t >= 1.0:
        return 0.0
    return ph * massif(t), t


def peak_h(p, x, z):
    """A mountain or hill of the layout: the summit at its `h`, the foot at its `r` (spurs and gullies by direction),
    ledges and crags on its flanks. A mountain's summit and shoulders join, and its upper faces are stepped."""
    s = p['seed']
    if p['h'] < BIG_PEAK:
        dx, dz = x - p['x'], z - p['z']
        d = math.hypot(dx, dz)
        if d > p['r'] * 1.4:
            return 0.0
        th = math.atan2(dz, dx)
        mod = 1.0 + 0.2 * n2(math.cos(th) * 1.6, math.sin(th) * 1.6, s) + 0.08 * n2(math.cos(th) * 4.0, math.sin(th) * 4.0, s + 1)
        mod = lerp(1.0, mod, smoothstep(0.0, 0.35 * p['r'], d))
        t = d / (p['r'] * mod)
        if t >= 1.0:
            return 0.0
        rid = 1.0 - abs(n2(x * 0.3, z * 0.3, s + 2))
        return p['h'] * (1.0 - smoothstep(0.0, 1.0, t)) + p['h'] * 0.06 * 4 * t * (1 - t) * smoothstep(0.12, 0.3, t) * (rid * rid - 0.45)
    h, tt = 0.0, 1.0
    for k, (cx, cz, ph, pr, top) in enumerate(p['parts']):
        r = part_h(p, cx, cz, ph, pr, x, z, s + 3.0 * k)
        if not r:
            continue
        v, t = r
        if top:
            tt = t
            step = 1.5 + 0.35 * n2(x * 0.05, z * 0.05, s + 9)          # stepped faces: ledges and risers
            q = v / step
            i = math.floor(q)
            stepped = (i + smoothstep(0.32, 0.68, q - i)) * step
            v = lerp(v, stepped, 0.75 * smoothstep(0.3, 0.5, v / p['h']) * smoothstep(0.06, 0.16, t))
        h = v if h == 0.0 else smax(h, v, 0.8)
    if h <= 0.0:
        return 0.0
    rid = 1.0 - abs(n2(x * 0.3, z * 0.3, s + 2))
    t = min(tt, math.hypot(x - p['x'], z - p['z']) / p['r'])
    return h + p['h'] * 0.1 * 4 * t * (1 - t) * smoothstep(0.12, 0.3, t) * (rid * rid - 0.45)


# A big peak's profile, summit to foot: (distance as a part of the foot radius, height as a part of h). A clear summit
# over a steep upper half (rock faces), then low shoulders (grass) run out to the foot.
# Between two points the curve is half straight, half smoothstep, so each point is a ledge.
MASSIF = [(0.0, 1.0), (0.08, 0.95), (0.25, 0.72), (0.5, 0.38), (0.7, 0.16), (0.85, 0.05), (1.0, 0.0)]
if LAYOUT.get('levels'):
    # Round 5: the summits stand on the range, so only their tops show: a broad dome over stepped faces, no needle
    MASSIF = [(0.0, 1.0), (0.1, 0.97), (0.3, 0.86), (0.5, 0.7), (0.7, 0.5), (0.85, 0.3), (1.0, 0.0)]


def massif(t):
    for (t0, h0), (t1, h1) in zip(MASSIF, MASSIF[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0)
            return h0 + (h1 - h0) * (0.5 * u + 0.5 * u * u * (3 - 2 * u))
    return 0.0


def smax(a, b, k=0.5):
    return 0.5 * (a + b + math.sqrt((a - b) * (a - b) + k))


def base_h(x, z):
    """The land between the plots: it passes near every plot's own height (inverse distance weights), with low
    rolling hills where no plot is near."""
    num = den = 0.0
    for p in PLOTS.values():
        w = 1.0 / ((x - p['x']) ** 2 + (z - p['z']) ** 2 + 16.0) ** 1.6
        num += w * (p['y'] - back_rise(p['z']))
        den += w
    h = back_rise(z) + num / den
    gap = plot_gap(x, z)
    h += smoothstep(1.5, 8.0, gap) * (0.45 + 0.75 * n2(x * 0.075, z * 0.075, 1.7))
    h += 0.16 * n2(x * 0.21, z * 0.21, 5.3)
    return h


def back_rise(z):
    """The land's trend: level in front, rising toward the back mountains (the plots' own heights stay anchored)."""
    return 3.0 * smoothstep(ISL['cz'] + 0.15 * ISL['rz'], ISL['cz'] - 0.8 * ISL['rz'], z)


# A high plot sits on a shoulder: the land behind it (away from the camera) comes up, outside its flat ground.
RISE = dict(gas=1.2, noble=1.5, workshop=1.5, crystal=1.1, spring=0.8, quarry=1.0, metal=0.5)
if LAYOUT.get('levels'):
    RISE = {}          # Round 5: the levels lift the land behind a high plot


def rise_bump(key, p, x, z):
    rise = RISE.get(key, 0.0)
    lx, lz = x - p['x'], z - p['z']
    rho = math.hypot(lx, lz)
    if not rise or rho < 1e-6:
        return 0.0
    r0 = p['r'] + FLAT_PAD
    back = smoothstep(-0.35, 0.25, -lz / rho)
    return rise * back * smoothstep(r0 + 0.2, r0 + 2.6, rho) * (1.0 - smoothstep(p['r'] + 3.5, p['r'] + 9.0, rho))


def plot_k(p, x, z, blend=BLEND):
    """1 on a plot's flat disc, 0 where the land is its own again."""
    r0 = p['r'] + FLAT_PAD
    return 1.0 - smoothstep(r0, r0 + blend, math.hypot(x - p['x'], z - p['z']))


# The shore is a wall of dressed stone blocks all round (build_shore), as on the old island: the lawn runs up to its
# top course, and the ground drops behind the blocks from WALL_IN to WALL_OUT (world units from the outline, + out).
# Where high land meets the sea the same drop is a cliff face. One small sand cove beside the dock is the only beach.
WALL_IN, WALL_OUT, WALL_BED = -2.3, -0.1, 1.6


def outline_param(x, z):
    return math.atan2((z - ISL['cz']) / ISL['rz'], (x - ISL['cx']) / ISL['rx'])


def outline_xz(th, out=0.0):
    """The outline's point at parameter th, moved `out` world units outward along the ray from the centre."""
    k = outline_r(th)
    x = ISL['cx'] + ISL['rx'] * k * math.cos(th)
    z = ISL['cz'] + ISL['rz'] * k * math.sin(th)
    if out:
        dx, dz = x - ISL['cx'], z - ISL['cz']
        dl = math.hypot(dx, dz)
        x, z = x + dx / dl * out, z + dz / dl * out
    return x, z


def shore_off(x, z):
    """Signed distance from the outline along the ray from the island's centre (negative inside)."""
    rho = math.hypot(x - ISL['cx'], z - ISL['cz'])
    f = island_f(x, z)
    return -1e9 if f < 1e-6 else rho - rho / f


def plan_cove():
    """The cove: about 12 wide on the outline just south of the dock (toward the camera); (centre, half, edge) as
    outline parameters."""
    d = PLOTS['dock']
    th = outline_param(d['x'], d['z'])
    ax, az = outline_xz(th - 0.01)
    bx, bz = outline_xz(th + 0.01)
    speed = math.hypot(bx - ax, bz - az) / 0.02             # world units per unit of the parameter
    sgn = 1.0 if bz > az else -1.0                          # the direction of +z along the outline
    return th + sgn * 10.0 / speed, 5.5 / speed, 2.0 / speed


def cove_k(x, z):
    """1 in the sand cove beside the dock, 0 along the stone shore."""
    return 1.0 - smoothstep(COVE_HALF, COVE_HALF + COVE_EDGE, abs(ang_diff(outline_param(x, z), COVE_TH)))


def mouth_points():
    """The river's course (from the layout) where it nears the shore, run on 4 past its end: its mouth's corridor."""
    run = C.resample(C.chaikin([tuple(p) for p in LAYOUT['river']], 3), 0.5)
    (ax, az), (bx, bz) = run[-2], run[-1]
    tl = math.hypot(bx - ax, bz - az)
    run += [(bx + (bx - ax) / tl * 0.5 * i, bz + (bz - az) / tl * 0.5 * i) for i in range(1, 9)]
    return [p for p in run if shore_off(*p) > -9.0]


MOUTH_PTS = mouth_points()
COVE_TH, COVE_HALF, COVE_EDGE = plan_cove()


def mouth_k(x, z):
    """1 in the river's mouth (a gap in the stone wall, the ground running down under the water), 0 off it."""
    d = min(math.hypot(x - px, z - pz) for px, pz in MOUTH_PTS)
    return 1.0 - smoothstep(2.6, 3.4, d)


def shore_h(x, z, h):
    """The land h brought down to the sea: behind the stone wall (or as a cliff), or as the cove's beach."""
    s = shore_off(x, z)
    if s < -7.0:
        return h
    if s < WALL_OUT:
        wall = lerp(h, SEA - 0.08, smoothstep(WALL_IN, WALL_OUT, s))
    else:
        wall = lerp(SEA - 0.08, SEABED, smoothstep(WALL_OUT, WALL_BED, s))
    k = cove_k(x, z)
    if k > 0:
        wall = lerp(wall, lerp(h, SEABED, smoothstep(-3.0, 0.6, s)), k)
    k = mouth_k(x, z)                               # the river's mouth: a longer, gentler run down to the sea
    if k > 0:
        wall = lerp(wall, lerp(h, SEABED, smoothstep(-7.0, 0.8, s)), k)
    return wall


# ---------------------------------------------------------------- Round 5: the land in levels
# layout `levels`: heights [0.8, 4, 8, 12, 16] and four edge lines from the west coast to the east coast ([x, z, width]
# points, x rising); north of edge i the land stands at heights[i + 1]. Width under 2: a wall or cliff; 3 to 6: a
# grassy bank. `ridge` is the one range ([x, z, crest]); `spurs` its arms down across the levels; `peaks` stand on it.
def chaikin3(pts, n=2):
    """Chaikin corner cutting that keeps every component (C.chaikin keeps x and z only)."""
    for _ in range(n):
        q = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            q.append(tuple(0.75 * u + 0.25 * v for u, v in zip(a, b)))
            q.append(tuple(0.25 * u + 0.75 * v for u, v in zip(a, b)))
        pts = q + [pts[-1]]
    return pts


class Polyline:
    """A polyline of (x, z, value[, ...]) points with a bucket grid of its segments: the nearest segment within
    `reach` of a point, or None."""

    def __init__(self, pts, reach, cell=4.0):
        self.pts, self.reach, self.cell = pts, reach, cell
        self.cum = [0.0]
        for a, b in zip(pts, pts[1:]):
            self.cum.append(self.cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        self.cells = {}
        for k, (a, b) in enumerate(zip(pts, pts[1:])):
            for i in range(int(math.floor((min(a[0], b[0]) - reach) / cell)), int(math.floor((max(a[0], b[0]) + reach) / cell)) + 1):
                for j in range(int(math.floor((min(a[1], b[1]) - reach) / cell)), int(math.floor((max(a[1], b[1]) + reach) / cell)) + 1):
                    self.cells.setdefault((i, j), []).append(k)

    def near(self, x, z):
        """(distance, segment k, t along it, cross sign: < 0 when the point lies to the north of a line run west to
        east) of the nearest segment, or None beyond reach."""
        best = None
        for k in self.cells.get((int(math.floor(x / self.cell)), int(math.floor(z / self.cell))), ()):
            a, b = self.pts[k], self.pts[k + 1]
            vx, vz = b[0] - a[0], b[1] - a[1]
            l2 = vx * vx + vz * vz or 1e-9
            t = max(0.0, min(1.0, ((x - a[0]) * vx + (z - a[1]) * vz) / l2))
            dx, dz = x - a[0] - t * vx, z - a[1] - t * vz
            q = dx * dx + dz * dz
            if best is None or q < best[0]:
                best = (q, k, t, vx * dz - vz * dx)
        if best is None or best[0] > self.reach * self.reach:
            return None
        return math.sqrt(best[0]), best[1], best[2], best[3]

    def seg_at(self, s):
        """(k, t) of arc length s."""
        for k in range(len(self.pts) - 1):
            if s <= self.cum[k + 1] or k == len(self.pts) - 2:
                L = self.cum[k + 1] - self.cum[k] or 1e-9
                return k, max(0.0, min(1.0, (s - self.cum[k]) / L))

    def point(self, k, t):
        a, b = self.pts[k], self.pts[k + 1]
        return lerp(a[0], b[0], t), lerp(a[1], b[1], t)

    def s_at(self, k, t):
        return lerp(self.cum[k], self.cum[k + 1], t)

    def value(self, k, t, i=2):
        return lerp(self.pts[k][i], self.pts[k + 1][i], t)

    def z_at(self, x):
        """For a line run west to east (x rising): its z at x (clamped at its ends)."""
        p = self.pts
        if x <= p[0][0]:
            return p[0][1]
        for a, b in zip(p, p[1:]):
            if x <= b[0]:
                return lerp(a[1], b[1], (x - a[0]) / ((b[0] - a[0]) or 1e-9))
        return p[-1][1]


LV_RISE, LV_RISE_RUN = 0.25, 10.0       # the land rises this much over this run toward the next edge up
LV_WAVE = 0.3                           # soft waves on the level land
LV_BANK = 6.5                           # a grassy bank's width (an edge's own width when it is wider): under 40 degrees
LV_BLEND = 1.5                          # one kind of edge turns into the next over this run along it
WALL_G = 0.6                            # under a wall or a split the ground steps up over this width, inside the wall
# The kinds of edge stretch: a wall (one face), a split (two faces of half height with a planted ledge between), a bank.
if LEVELS:
    LV_H = LEVELS['heights']
    LV_E = [Polyline(chaikin3([tuple(p) for p in e], 2), 7.0 + LV_RISE_RUN) for e in LEVELS['edges']]
    RANGE = Polyline(chaikin3([tuple(p) for p in LAYOUT['ridge']], 2), 15.0)
    SPURS = [Polyline(chaikin3([tuple(p) for p in sp], 2), 9.5) for sp in LAYOUT['spurs']]


def layout_roads():
    """The layout's roads as rough polylines (plot centres and way points, softened), before the recipe plans them."""
    out = []
    for entry in LAYOUT['paths']:
        pts = [(PLOTS[e]['x'], PLOTS[e]['z']) if isinstance(e, str) else tuple(e) for e in entry]
        out.append(C.resample(C.chaikin(pts, 3), 1.0))
    return out


def dist_to(pts, x, z):
    return min(math.hypot(x - px, z - pz) for px, pz in pts)


def plan_edges():
    """Each level edge cut into stretches of 16 to 28 along it, each a wall, a split or a bank (an edge drawn wider
    than 2 is a bank all along), so that no look runs on for more than about 25. Within 6 of a plot every stretch is a
    wall. Every stretch also bulges out or sets back by up to 1.6 (none near a plot)."""
    roads = layout_roads()
    out = []
    for i, e in enumerate(LV_E):
        rr = random.Random(700 + i)
        total = e.cum[-1]
        cuts, sacc = [0.0], 0.0
        while sacc < total:
            sacc += rr.uniform(16.0, 28.0)
            cuts.append(min(sacc, total))
        kinds, last = [], None
        for s0, s1 in zip(cuts, cuts[1:]):
            mid = (s0 + s1) / 2
            k, t = e.seg_at(mid)
            x, z = e.point(k, t)
            near_plot = min(plot_gap(*e.point(*e.seg_at(lerp(s0, s1, f)))) for f in (0.0, 0.25, 0.5, 0.75, 1.0)) < 4.5
            if e.value(k, t) >= 3.0:
                kind = 'bank'
            elif near_plot:
                kind = 'wall'
            else:
                pick = rr.random()
                kind = 'split' if pick < 0.4 else ('bank' if pick < 0.58 else 'wall')
                if kind == last and kind != 'bank':
                    kind = 'split' if kind == 'wall' else 'wall'
            kinds.append(dict(s0=s0, s1=s1, kind=kind, ledge=rr.uniform(1.5, 3.0), off=rr.uniform(-1.6, 1.6)))
            last = kind
        out.append(kinds)
    return out


def edge_shape(i, s, x, z):
    """(weights of wall, split, bank; ledge width; offset) of edge i at arc length s, blended between stretches."""
    st = EDGE_PLAN[i]
    wk = {'wall': 0.0, 'split': 0.0, 'bank': 0.0}
    ledge = off = 0.0
    tot = 0.0
    for q in st:
        if s < q['s0'] - LV_BLEND or s > q['s1'] + LV_BLEND:
            continue
        a = smoothstep(q['s0'] - LV_BLEND, q['s0'] + LV_BLEND, s) * (1.0 - smoothstep(q['s1'] - LV_BLEND, q['s1'] + LV_BLEND, s))
        if q is st[0] and s < q['s0'] + LV_BLEND:
            a = 1.0 - smoothstep(q['s1'] - LV_BLEND, q['s1'] + LV_BLEND, s)
        if q is st[-1] and s > q['s1'] - LV_BLEND:
            a = smoothstep(q['s0'] - LV_BLEND, q['s0'] + LV_BLEND, s)
        if a <= 0:
            continue
        wk[q['kind']] += a
        ledge += a * q['ledge']
        off += a * q['off']
        tot += a
    if tot <= 0:
        return 1.0, 0.0, 0.0, 2.0, 0.0
    off *= smoothstep(4.0, 9.0, plot_gap(x, z))
    return wk['wall'] / tot, wk['split'] / tot, wk['bank'] / tot, ledge / tot, off / tot


def edge_step(i, x, z):
    """0 below edge i, 1 above it, with the stretch's own profile; and the signed distance (+ up) to its line."""
    e = LV_E[i]
    q = e.near(x, z)
    if q is None:
        return (1.0 if z < e.z_at(x) else 0.0), None
    d, k, t, cross = q
    dist = d if cross < 0 else -d
    w = e.value(k, t)
    wall, split, bank, ledge, off = edge_shape(i, e.s_at(k, t), x, z)
    dd = dist - off
    v = 0.0
    if wall:                                        # a wall's step is narrow: it lies inside the wall's own thickness
        v += wall * smoothstep(-WALL_G / 2, WALL_G / 2, dd)
    if split:
        g = ledge / 2 + w / 2
        v += split * 0.5 * (smoothstep(-WALL_G / 2, WALL_G / 2, dd + g) + smoothstep(-WALL_G / 2, WALL_G / 2, dd - g))
    if bank:
        bw = max(w, LV_BANK)
        v += bank * smoothstep(-bw / 2, bw / 2, dd + 0.6 * n2(x * 0.35, z * 0.35, 5.0 + i))
    return v, dd


def plan_half_levels():
    """Four or five small half levels (1.2 to 2 high, 8 to 15 across) inside levels 4 and 8, clear of plots, roads,
    the river, the pond and the edges: each searched near a wanted place, as large as it can be there."""
    roads = layout_roads()
    river = C.resample(C.chaikin([tuple(p) for p in LAYOUT['river']], 3), 1.0)
    rr = random.Random(733)
    out = []
    for wx, wz in ((28.0, 4.0), (-26.0, 9.0), (38.0, -15.0), (-45.0, -8.0), (52.0, 10.0), (-12.0, 7.0)):
        if len(out) >= 5:
            break
        found = None
        for R in (6.5, 5.5, 4.5, 4.0, 3.5):
            for dx, dz in [(0, 0)] + [(r * math.cos(a * 0.785), r * math.sin(a * 0.785)) for r in (1.5, 3.0, 4.5, 6.0) for a in range(8)]:
                x, z = wx + dx, wz + dz
                lv = sum(edge_step(i, x, z)[0] * (LV_H[i + 1] - LV_H[i]) for i in range(len(LV_E))) + LV_H[0]
                if not any(abs(lv - L) < 0.05 for L in (4.0, 8.0)):
                    continue
                if plot_gap(x, z) < R + 3.0 or dist_to(river, x, z) < R + 2.2:
                    continue
                if min(dist_to(r_, x, z) for r_ in roads) < R + 2.0 or math.hypot(x - POND['x'], z - POND['z']) < POND['r'] + R + 2.5:
                    continue
                ring = [sum(edge_step(i, x + (R + 1.5) * math.cos(a), z + (R + 1.5) * math.sin(a))[0] * (LV_H[i + 1] - LV_H[i])
                            for i in range(len(LV_E))) + LV_H[0] for a in [k * 0.524 for k in range(12)]]
                if max(abs(r_ - lv) for r_ in ring) > 0.15:
                    continue
                found = dict(x=x, z=z, R=R, H=round(rr.uniform(1.2, 2.0), 2), seed=40.0 + len(out) * 3.0)
                break
            if found:
                break
        if found:
            out.append(found)
        else:
            print('HALF_LEVEL none near (%.0f, %.0f)' % (wx, wz))
    print('HALF_LEVELS %s' % json.dumps([[round(q['x'], 1), round(q['z'], 1), q['R'], q['H']] for q in out]))
    return out


def half_level_h(x, z):
    h = 0.0
    for q in HALF_LEVELS:
        dx, dz = x - q['x'], z - q['z']
        d = math.hypot(dx, dz)
        if d > q['R'] * 1.4 + 2.0:
            continue
        th = math.atan2(dz, dx)
        rad = q['R'] * (1.0 + 0.22 * n2(math.cos(th) * 1.5, math.sin(th) * 1.5, q['seed']) + 0.1 * n2(math.cos(th) * 4.0, math.sin(th) * 4.0, q['seed'] + 1.0))
        h += q['H'] * smoothstep(-0.8, 0.8, rad - d)             # a flat top, a short steep bank
    return h


def level_h(x, z):
    """The level land alone: heights[0] south of the first edge, one step up across each edge (by its stretch's
    profile), a slight rise toward the next edge up, and the half levels."""
    h = LV_H[0]
    for i, e in enumerate(LV_E):
        v, dd = edge_step(i, x, z)
        h += (LV_H[i + 1] - LV_H[i]) * v
        if dd is not None and dd < -3.0:
            h += LV_RISE * (1.0 - smoothstep(3.0, 3.0 + LV_RISE_RUN, -dd))
    if HALF_LEVELS:
        h += half_level_h(x, z)
    return h


EDGE_PLAN = []
HALF_LEVELS = []
if LEVELS:
    EDGE_PLAN[:] = plan_edges()
    HALF_LEVELS[:] = plan_half_levels()
    print('EDGES %s' % json.dumps([[q['kind'][0] for q in st] for st in EDGE_PLAN]))


def cloud_k(x, z):
    """1 on the crown of Cloud Hill, 0 at its foot and beyond: a wide soft bell with an uneven outline."""
    if not CLOUD:
        return 0.0
    dx, dz = (x - CLOUD['x']) / CLOUD['rx'], (z - CLOUD['z']) / CLOUD['rz']
    d = math.hypot(dx, dz)
    if d > 1.3:
        return 0.0
    th = math.atan2(dz, dx)
    t = d / (1.0 + 0.1 * n2(math.cos(th) * 1.5 + 3.0, math.sin(th) * 1.5 + 3.0, 47.0))
    return 1.0 - smoothstep(0.0, 1.0, t)


def land_levels(x, z):
    """Round 5's land: the levels with soft waves; the range along its crest line, its spurs down across the levels
    and its peaks (summits with shoulders, as before) joined to them with smooth feet."""
    h = level_h(x, z) + LV_WAVE * n2(x * 0.11, z * 0.11, 1.0)
    rid = 1.0 - abs(n2(x * 0.3, z * 0.3, 3.0))
    ck = cloud_k(x, z)
    if ck > 0.0:                            # no sharp rock ridges under the lawn of Cloud Hill
        rid = lerp(rid, 0.5, smoothstep(0.0, 0.25, ck))
    q = RANGE.near(x, z)
    if q is not None:
        d, k, t, _ = q
        kk = 1.0 - smoothstep(0.0, 11.0 + 2.0 * n2(x * 0.1, z * 0.1, 9.0), d)
        if kk > 0:
            c = RANGE.value(k, t)
            h = smax(h, c * kk + 8.0 * (1.0 - kk) + 1.2 * kk * (rid - 0.5), 0.6)
    for sp in SPURS:
        q = sp.near(x, z)
        if q is None:
            continue
        d, k, t, _ = q
        kk = 1.0 - smoothstep(0.0, 6.5 + 1.5 * n2(x * 0.2, z * 0.2, 11.0), d)
        if kk > 0:
            h = smax(h, sp.value(k, t) - (1.0 - kk) * 9.0 + 0.9 * kk * (rid - 0.5), 0.5)
    for j, p in enumerate(PEAKS):
        if p['h'] > 16.0:
            ph = peak_h(p, x, z)
        else:
            # a hill off the range: a rounded top, half its height at its foot (its foot a low bank onto the level)
            dx, dz = x - p['x'], z - p['z']
            dd = math.hypot(dx, dz)
            th = math.atan2(dz, dx)
            t = dd / (p['r'] * (1.0 + 0.22 * n2(math.cos(th) * 1.7 + 9.0, math.sin(th) * 1.7 + 9.0, 20.0 + j)))
            if t < 1.0:                     # a rounded hill that runs out smoothly into the level round it
                k = 1.0 - smoothstep(0.0, 1.0, t)
                h += max(0.0, p['h'] - h) * k * k * (3.0 - 2.0 * k)
            continue
        if ph > 0:
            h = smax(h, ph, 0.4)
    if CLOUD:                               # over the range's saddle: grass all the way up, under the slope of bare rock
        h += max(0.0, CLOUD['h'] + 0.5 * n2(x * 0.14, z * 0.14, 49.0) - h) * ck
    return max(h, 0.1)


def height_land(x, z):
    """Land, ridge and peaks, before the shore and the plots."""
    if LEVELS:
        return land_levels(x, z)
    h = base_h(x, z)
    h = smax(h, ridge_h(x, z))
    for p in PEAKS:
        ph = peak_h(p, x, z)
        if ph > 0:
            h = smax(h, ph)
    return max(h, 0.1)


def pond_ground():
    return sum(height_land(POND['x'] + 1.5 * math.cos(a), POND['z'] + 1.5 * math.sin(a)) for a in range(6)) / 6


POND_GROUND = None      # set below, after the plots' flat ground exists


def height_dry(x, z):
    """The ground before the river is cut into it."""
    h = height_land(x, z)
    f = island_f(x, z)
    h = shore_h(x, z, h)
    # level ground round the pond (before the plots: a plot's flat disc always wins)
    d = math.hypot(x - POND['x'], z - POND['z'])
    if d < POND['r'] + 4.0:
        h = lerp(h, POND_GROUND, 1.0 - smoothstep(POND['r'] + 0.8, POND['r'] + 4.0, d))
    if BENCH['cells']:
        h = bench_h(x, z, h)
    if TERR.get('on'):
        h = terrace_h(x, z, h)
    ks = {}
    sea_fade = 1.0 - smoothstep(-3.0, -0.4, shore_off(x, z))   # a plot's blend never lifts the shore's foot
    for key, p in PLOTS.items():
        k = plot_k(p, x, z, DOCK_BLEND if key == 'dock' else BLEND)
        if k < 1.0:
            k *= sea_fade
        ks[key] = k
        if k > 0:
            h = lerp(h, p['y'], k)
    for key in RISE:
        b = rise_bump(key, PLOTS[key], x, z)
        if b > 0:
            for other, k in ks.items():             # never on another plot's flat ground
                if other != key:
                    b *= 1.0 - k
            b *= 1.0 - smoothstep(0.85, 0.95, f)       # nor at the shore
            for pk in PEAKS:                        # nor up a peak: its own height rises there
                b *= smoothstep(0.35 * pk['r'], 0.95 * pk['r'], math.hypot(x - pk['x'], z - pk['z']))
            h += b
    if d < POND['r'] + 1.5:                     # the pond's shallow bowl
        bowl = POND_LEVEL - 0.42 + 0.47 * smoothstep(0.0, POND['r'], d) + max(0.0, d - POND['r']) * 0.5
        h = min(h, bowl)
    return h


DOCK_BLEND = 3.2
BENCH = dict(pts=[], cells={}, view=None)   # the hill road's level bench (filled once the roads exist)
ROAD_PROF = dict(pts=[], cells={})          # Round 5: (x, z, height, half width) along every road (plan_road_profile)
GRAVEL = []             # the gravel bars inside two bends (plan_gravel)
TERR = {}               # the terraced hillside between crystal and gas (plan_terrace)
PLACES = {}             # the planned places: clearing, pond park, hut, quarry yard, lookout, promenade


def _pond_level():
    global POND_GROUND, POND_LEVEL
    POND_GROUND = pond_ground()
    POND_LEVEL = POND_GROUND - 0.22


POND_LEVEL = 0.0
_pond_level()


# The river: the layout's course from its source on the east mountain to the sea.
RIVER_BED = 0.35
PLANK = 0.06            # a deck's planks: the ground under a bridge is dug this much more below its walking surface


def plan_river():
    """Samples (x, z, water surface, half width) every 0.5 along the course. The surface only ever goes down: where
    the land would rise in front of the water, the bed is cut through it."""
    run = C.resample(C.chaikin([tuple(p) for p in LAYOUT['river']], 3), 0.5)
    total = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(run, run[1:]))
    out, level, s = [], 1e9, 0.0
    for i, (x, z) in enumerate(run):
        if i:
            s += math.hypot(x - run[i - 1][0], z - run[i - 1][1])
        half = lerp(0.75, 1.75, smoothstep(0.0, 0.4, s / total)) * (1.0 + 0.2 * n2(s * 0.045, 3.3, 5.0) * smoothstep(0.05, 0.2, s / total))
        ax, az = run[max(i - 1, 0)]
        bx, bz = run[min(i + 1, len(run) - 1)]
        tl = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / tl, (bx - ax) / tl
        if LEVELS:
            # Round 5: level between the layout's falls, dropping to each fall's `to` at it; only near the sea do
            # the banks take it down to the sea's level
            level = min(level, fall_level(i, run))
            if shore_off(x, z) < -12.0:
                out.append((x, z, level, half))
                continue
        low = min(height_dry(x + nx * u, z + nz * u) for u in (0.0, -(half + 1.2), half + 1.2))   # banks above the water
        level = min(level, max(low - 0.3, SEA - 0.02))
        out.append((x, z, level, half))
    return out


FALL_AT = []            # Round 5: (sample index, level below it) of each fall of the layout, in order down the river


def cascade_info():
    """The river's falls for the pack: each curtain's lip, its direction, its run and half width, and the pool level
    under it; the pack leaves the water above that level in the corridor out of the river's levels."""
    out = []
    for k, to in FALL_AT if LEVELS else []:
        px, pz, top, phalf = RIVER[k - 2]
        qx, qz = RIVER[k][:2]
        L = math.hypot(qx - px, qz - pz)
        out.append(dict(x=round(px, 3), z=round(pz, 3), ux=round((qx - px) / L, 4), uz=round((qz - pz) / L, 4),
                        run=round(L * CURTAIN[-1][0] + 0.1, 3), half=round(phalf * 1.1 + 0.2, 3), level=round(RIVER[k - 1][2], 4)))
    return out


def fall_level(i, run):
    if not FALL_AT:
        FALL_AT.extend(sorted((min(range(len(run)), key=lambda n: (run[n][0] - f['x']) ** 2 + (run[n][1] - f['z']) ** 2), f['to'])
                              for f in LAYOUT['falls']))
    lv = LAYOUT['riverTop']
    for k, to in FALL_AT:
        if i >= k - 1:          # the drop lies between samples k - 2 (the lip) and k - 1; the pool starts at k
            lv = to
    return lv


RIVER = plan_river()
RIVER_CELL, RIVER_REACH = 4.0, 12.0


def index_points(pts, cell, reach):
    """A bucket grid: every point index in each cell within `reach` of it (nearest-point queries closer than reach)."""
    cells = {}
    k = int(math.ceil(reach / cell))
    for n, p in enumerate(pts):
        ci, cj = int(math.floor(p[0] / cell)), int(math.floor(p[1] / cell))
        for i in range(ci - k, ci + k + 1):
            for j in range(cj - k, cj + k + 1):
                cells.setdefault((i, j), []).append(n)
    return cells


RIVER_CELLS = index_points(RIVER, RIVER_CELL, RIVER_REACH)


def river_near(x, z):
    """Index of the river sample nearest (x, z), and its squared distance; (-1, inf) when none is within reach."""
    best, bi = 1e18, -1
    for i in RIVER_CELLS.get((int(math.floor(x / RIVER_CELL)), int(math.floor(z / RIVER_CELL))), ()):
        p = RIVER[i]
        d = (p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z)
        if d < best:
            best, bi = d, i
    return bi, best


def river_foot(x, z):
    """(x, z, water surface, half width) of the river's centre line beside (x, z), between two samples the way the
    water's own ribbon runs between its rows (each square to the stream), so a bank sinks exactly as the water beside
    it does; at a fall the nearest sample's own level. None far away."""
    bi, best = river_near(x, z)
    if bi < 0:
        return None

    def past(i):                                     # how far (x, z) lies downstream of sample i's row
        a, b = RIVER[max(i - 1, 0)], RIVER[min(i + 1, len(RIVER) - 1)]
        tl = math.hypot(b[0] - a[0], b[1] - a[1]) or 1e-9
        return ((x - RIVER[i][0]) * (b[0] - a[0]) + (z - RIVER[i][1]) * (b[1] - a[1])) / tl
    p = RIVER[bi]
    s0 = past(bi)
    n = bi + 1 if s0 > 0 else bi - 1
    if not 0 <= n < len(RIVER) or s0 == 0:
        return p[0], p[1], p[2], p[3]
    q, s1 = RIVER[n], past(n)
    if s0 * s1 > 0:
        return p[0], p[1], p[2], p[3]
    t = abs(s0) / (abs(s0) + abs(s1))
    return p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, (p[2] + (q[2] - p[2]) * t if abs(q[2] - p[2]) < 0.35 else p[2]), p[3] + (q[3] - p[3]) * t


def river_at(x, z):
    """(distance to the river's centre line, water surface there, half width there); far away: (1e9, 0, 1)."""
    f = river_foot(x, z)
    if f is None:
        return 1e9, 0.0, 1.0
    return math.hypot(x - f[0], z - f[1]), f[2], f[3]


def bank_of(half):
    return half + 0.8


def shape_pool():
    """The plunge pool at the river's source: its first four samples lie level (at the fourth's surface) and wide.
    The waterfall comes down the east mountain's face above it, toward the summit (ux, uz points up the face)."""
    lv = RIVER[3][2]
    for j, wide in zip(range(4), (1.45, 1.75, 1.75, 1.4)):
        x, z, _, h0 = RIVER[j]
        RIVER[j] = (x, z, lv, max(h0, wide))
    x0, z0 = RIVER[0][:2]
    pk = [p for p in PEAKS if p['name'] == 'east'][0]
    ux, uz = pk['x'] - x0, pk['z'] - z0
    ul = math.hypot(ux, uz)
    run = max(2.5, min(6.0, 0.62 * ul))
    ux, uz = ux / ul, uz / ul
    top = height_land(x0 + ux * (run + 0.8), z0 + uz * (run + 0.8))
    drop = max(3.0, min(7.5, top - lv - 1.0))
    return dict(k=0, x=(RIVER[1][0] + RIVER[2][0]) / 2, z=(RIVER[1][1] + RIVER[2][1]) / 2, r=1.75, level=lv, sx=x0, sz=z0,
                slevel=lv, ux=ux, uz=uz, run=run, drop=drop)


def plan_sills():
    """Two or three low rock steps in the middle course, away from the bridges' crossings and each other: from each
    one down the river lies SILL_DROP lower (the surface still never rises)."""
    cross = []
    for run in PATHS:
        for x, z in C.resample(run, 1.0):
            d = min((RIVER[i][0] - x) ** 2 + (RIVER[i][1] - z) ** 2 for i in range(len(RIVER)))
            if d < 1.0:
                cross.append(min(range(len(RIVER)), key=lambda i: (RIVER[i][0] - x) ** 2 + (RIVER[i][1] - z) ** 2))
    out = []
    n = len(RIVER)
    for f in (0.3, 0.52, 0.74):
        i = int(f * n)
        while i < n - 30 and (any(abs(i - c) < 14 for c in cross) or any(abs(i - o) < 30 for o in out)):
            i += 1
        if i < n - 30 and RIVER[i][2] - SILL_DROP > SEA + 0.6:
            out.append(i)
    for i in out:
        for j in range(i, n):
            x, z, lv, hf = RIVER[j]
            RIVER[j] = (x, z, max(SEA - 0.02, lv - SILL_DROP), hf)
    return out


SILL_DROP = 0.22
FALL_HALF = 0.7
FALL_STEPS = (0.12, 0.5, 0.88)          # where its three drops fall, as parts of its run; ledges between them
POOL = shape_pool()
SILLS = []
FALL_POOLS = []         # Round 5: (x, z, radius, level, sample index) of the pool at the foot of each fall


def shape_fall_pools():
    """Below each of the layout's falls the river widens into a round pool (1.5 times its width over 6 samples) whose
    bed lies deeper; the fall itself drops between the sample above and the first sample of the pool."""
    for k, to in FALL_AT:
        if k + 6 >= len(RIVER):
            continue
        for j in range(k, k + 6):
            x, z, lv, hf = RIVER[j]
            f = math.sin(math.pi * (j - k + 0.5) / 6.0)
            RIVER[j] = (x, z, lv, hf * (1.0 + 0.55 * f))
        cx, cz = RIVER[k + 2][0], RIVER[k + 2][1]
        FALL_POOLS.append((cx, cz, RIVER[k + 2][3] + 0.6, RIVER[k][2], k))


if LAYOUT.get('levels'):
    shape_fall_pools()
FALL_RUN = POOL['run']
FALL_NOTCH = 1.2                         # the notch at its top: level with the top ledge, cut back into the face


def fall_stair(a):
    """The waterfall's bed along its run (a from the pool's edge up the face): ledges and near-vertical drops."""
    t = a / FALL_RUN
    return POOL['level'] + POOL['drop'] * sum(smoothstep(f - 0.035, f + 0.035, t) for f in FALL_STEPS) / len(FALL_STEPS)


BANK_SLOPE = 2.4 if LAYOUT.get('levels') else 0.85     # Round 5: the river runs in gorges below its falls


STAIR_CELLS = {}        # (cx, cz) of 2 x 2 cells: (x, z, ramp height, half) of the stairs' points in them


def height(x, z):
    h = height_dry(x, z)
    if ROAD_PROF['cells']:
        h = road_h(x, z, h)
    d, level, half = river_at(x, z)
    bank = bank_of(half)
    if d < bank + 4.0 and h > level + 0.25 and plot_gap(x, z) > BLEND + FLAT_PAD + 0.5 and fall_k(x, z) < 0.05:
        # high land beside the river comes down to it: a grassy slope (about 40 degrees) on the old land, a gorge's
        # steep side in Round 5's levels
        h = min(h, level + 0.25 + max(0.0, d - bank) * BANK_SLOPE)
    if d < bank:
        if level - RIVER_BED < h:
            h = lerp(level - RIVER_BED, h, smoothstep(0.45 * half, bank, d))
        # Where the land beside the river is lower than the water (a river along a slope), a low levee holds it.
        if d > half - 0.25 and level > SEA + 0.05 and shore_off(x, z) < WALL_OUT - 0.2:
            h = max(h, level + 0.04 - 2.0 * max(0.0, d - half - 0.25))
    for px, pz, pr, plv, fk in FALL_POOLS:      # a fall's pool: a deeper bowl (below the lip only)
        dp = math.hypot(x - px, z - pz)
        if dp < pr and d < 0.85 * half and river_near(x, z)[0] >= fk:
            h = min(h, plv - 0.8 + 0.6 * (d / half) ** 2)
    if GRAVEL:                                  # a gravel bar's bed: just under the water inside a bend
        gk, glevel = gravel_k(x, z)
        if gk > 0 and h < glevel - 0.05:
            h = lerp(h, glevel - 0.05, gk)
    for bp in BRIDGE_PLAN:                      # under a bridge the bank is dug below the planks
        if plot_gap(x, z) < FLAT_PAD + 0.3:
            break
        a = (x - bp['x']) * bp['tx'] + (z - bp['z']) * bp['tz']
        b = abs(-(x - bp['x']) * bp['tz'] + (z - bp['z']) * bp['tx'])
        if abs(a) <= bp['half'] and b < bp['reach'] + 0.5:
            h = lerp(min(h, bp['top'](a) - PLANK - 0.03), h, smoothstep(bp['reach'] - 0.2, bp['reach'] + 0.5, b))
    fx, fz = x - POOL['sx'], z - POOL['sz']        # the fall's channel: its stepped bed, walls up to the face
    if STAIR_CELLS:
        h = stair_sink(x, z, h)
    if abs(fx) < FALL_RUN + 4.0 and abs(fz) < FALL_RUN + 4.0:
        a = fx * POOL['ux'] + fz * POOL['uz']
        b = abs(-fx * POOL['uz'] + fz * POOL['ux'])
        if 0.25 < a < FALL_RUN + FALL_NOTCH + 0.8 and b < FALL_HALF + 1.6:
            fe = 1.0 - smoothstep(FALL_RUN + FALL_NOTCH, FALL_RUN + FALL_NOTCH + 0.8, a)
            fe *= smoothstep(0.25, 0.4, a)
            bed = fall_stair(a) - 0.06
            wall = bed + max(0.0, b - FALL_HALF - 0.1) * 3.0
            h = lerp(h, min(h, wall), fe)
            inner = 1.0 - smoothstep(FALL_HALF + 0.1, FALL_HALF + 0.45, b)
            h = lerp(h, bed, fe * inner)
    return h


BRIDGE_PLAN = []        # filled once the crossings are known (below): empty while they are planned


def water_dist(x, z):
    """Distance to open water of the river or the pond (from the water's edge; negative in the water)."""
    d, _, half = river_at(x, z)
    return min(d - half, math.hypot(x - POND['x'], z - POND['z']) - POND['r'])


# ---------------------------------------------------------------- ground kinds
# Tints multiply the mixed textures; values are linear, at most 1. The old island's look: a rich green lawn, warm
# pink-beige stone, no bare earth or sand inland.
GRASS_T, GRASS_DEEP_T = (0.84, 1.0, 0.74), (0.7, 0.92, 0.62)
ROCK_T, ROCK_WET_T = (0.97, 0.9, 0.84), (0.55, 0.52, 0.5)
BEACH_T, SNOW_T, SOIL_T, BED_T = (1.0, 0.92, 0.76), (1.0, 1.0, 1.0), (0.42, 0.3, 0.22), (0.5, 0.52, 0.46)
WOOD_SHADE = 0.2        # the lawn under a wood is this much darker
MEADOW_T, MOIST_T, WORN_T = (0.98, 1.0, 0.58), (0.6, 0.88, 0.74), (0.94, 0.9, 0.64)
NEEDLE_T, DEEP_T, PALE_T, FIELD_T = (0.66, 0.52, 0.36), (0.58, 0.8, 0.5), (0.9, 0.95, 0.7), (0.78, 0.7, 0.46)


CLOUD_T = (0.84, 1.0, 0.66)     # Cloud Hill's light spring green


def area_tint(x, z, h, green, a, b):
    """The lawn's colour by area, each with a soft uneven edge: yellow-green meadows and hill tops, blue-green by
    the water, worn grass by the lanes and aprons, a brown needle floor under pines, deep green under broadleaf
    trees, paler grass on the mountains' shoulders, fields' earth; a mid-size patchwork so no wide area is one colour."""
    c = mix3(green, MEADOW_T, 0.55 * smoothstep(-0.15, 0.45, n2(x * 0.085, z * 0.085, 33.0)) + 0.3 * smoothstep(1.5, 4.5, h))
    t, pk = big_peak_t(x, z)
    if pk is not None:
        c = mix3(c, PALE_T, 0.6 * smoothstep(0.35, 0.55, t) * (1.0 - smoothstep(0.85, 1.05, t)))
    if TREE_GROUPS:
        kp, kb = group_k(x, z)
        c = mix3(c, DEEP_T, 0.7 * max(kp, kb))
        c = mix3(c, NEEDLE_T, 0.55 * kp * smoothstep(-0.3, 0.3, n2(x * 0.3, z * 0.3, 63.0) + 0.2))
    wd = water_dist(x, z)
    c = mix3(c, MOIST_T, 0.75 * (1.0 - smoothstep(0.3, 4.0, wd + 1.2 * b)))
    pd = path_dist(x, z)
    if pd < 3.5:
        c = mix3(c, WORN_T, 0.5 * (1.0 - smoothstep(0.85, 2.8, pd + 0.4 * a)))
    if CLOUD:
        c = mix3(c, CLOUD_T, 0.6 * smoothstep(0.02, 0.4, cloud_k(x, z)))
    gp = min(math.hypot(x - p['x'], z - p['z']) - p['r'] for k, p in PLOTS.items() if k not in MEADOW_PLOTS)
    if gp < 5.0:
        c = mix3(c, WORN_T, 0.4 * (1.0 - smoothstep(1.2, 3.5, gp + 0.4 * a)))
    if GARDENS and in_garden(x, z, 0.6):
        c = mix3(c, FIELD_T, 0.65)
    return mix3(c, (c[0] * 0.92, c[1] * 0.96, c[2] * 0.9), smoothstep(0.1, 0.6, n2(x * 0.17, z * 0.17, 71.0)))
SNOW_FROM = 0.85        # snow on the two highest summits above this part of their height
ROCK_FROM = 0.64        # bare rock on the big peaks above this part of their height (and on any steep face)


def town_k(x, z):
    """1 in the meadow round the town plots, 0 away from them."""
    return 1.0 - smoothstep(3.0, 9.0, min(math.hypot(x - PLOTS[k]['x'], z - PLOTS[k]['z']) - PLOTS[k]['r'] for k in TOWN))


def in_garden(x, z, pad=0.0):
    for g in GARDENS:
        a = (x - g['x']) * g['cu'] + (z - g['z']) * g['su']
        b = -(x - g['x']) * g['su'] + (z - g['z']) * g['cu']
        if abs(a) <= g['L'] / 2 + pad and abs(b) <= g['D'] / 2 + pad:
            return True
    return False


def fall_k(x, z):
    """1 on the rock the waterfall runs down (wet dark rock), 0 away from it."""
    fx, fz = x - POOL['sx'], z - POOL['sz']
    a = fx * POOL['ux'] + fz * POOL['uz']
    if a < -1.2 or a > FALL_RUN + FALL_NOTCH + 1.2:
        return 0.0
    b = abs(-fx * POOL['uz'] + fz * POOL['ux'])
    return (1.0 - smoothstep(FALL_HALF + 0.4, FALL_HALF + 1.5, b)) * smoothstep(-1.2, -0.2, a)


CLIFF_LONG = 12.0       # bare rock shows only on a cliff at least this long: a short patch on a green bank looks pasted on
CLIFF_CELLS = set()     # 1 x 1 cells on and round the long cliffs


def cliff_k(x, z, slope, b):
    """How much a steep face of the levels is bare rock: it climbs steeply and drops about 3."""
    k = smoothstep(1.1, 1.45, slope + 0.12 * b)
    if k > 0.0:
        e = 1.1
        k *= smoothstep(2.2, 3.0, math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)))
    return k


def plan_cliffs():
    """Joins the steep cells into cliffs and keeps the long ones."""
    steep = set()
    for i in range(int(ISL['cx'] - ISL['rx']) - 1, int(ISL['cx'] + ISL['rx']) + 2):
        for j in range(int(ISL['cz'] - ISL['rz']) - 1, int(ISL['cz'] + ISL['rz']) + 2):
            for ox, oz in ((0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)):
                x, z = i + ox, j + oz
                if island_f(x, z) < 1.0 and cliff_k(x, z, slope_at(x, z), 0.0) * (1.0 - built_k(x, z)) > 0.3:
                    steep.add((i, j))
                    break
    short = kept = 0
    while steep:
        todo, part = [steep.pop()], []
        while todo:
            i, j = todo.pop()
            part.append((i, j))
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    if (i + di, j + dj) in steep:
                        steep.remove((i + di, j + dj))
                        todo.append((i + di, j + dj))
        size = math.hypot(max(c[0] for c in part) - min(c[0] for c in part) + 1, max(c[1] for c in part) - min(c[1] for c in part) + 1)
        if size < CLIFF_LONG:
            short += 1
            continue
        kept += 1
        for i, j in part:
            CLIFF_CELLS.update((i + di, j + dj) for di in (-1, 0, 1) for dj in (-1, 0, 1))
    print('CLIFFS %d long ones stay bare rock, %d short ones are green banks' % (kept, short))


def ground(x, z, h, slope, built=0.0):
    """(rock weight, sand weight, tint) of a point; `built` (0..1): a wall or a stair stands here (built_k)."""
    a = n2(x * 0.11, z * 0.11, 9.0)
    b = n2(x * 0.23, z * 0.23, 3.0)
    if LEVELS:                                               # steep faces: a small step, a bank or a short face stays grass
        rock = cliff_k(x, z, slope, b) if (int(math.floor(x)), int(math.floor(z))) in CLIFF_CELLS else 0.0
    else:
        rock = smoothstep(0.95, 1.25, slope + 0.12 * b)
    wd = water_dist(x, z)
    if -0.3 < wd < 2.5 and fall_k(x, z) < 0.05:              # a river's banks keep grass lips (stones and reeds on them)
        rock = min(rock, smoothstep(1.7, 2.4, slope + 0.12 * b))
    rock *= 1.0 - built
    snow = 0.0
    for p in PEAKS:
        if p['h'] < (RANGE_PEAK if LEVELS else BIG_PEAK):
            continue
        d = math.hypot(x - p['x'], z - p['z'])
        if LEVELS:
            if d < p['r'] * 1.05:
                rel = (h - RANGE_PEAK) / (p['h'] - RANGE_PEAK)
                rock = max(rock, smoothstep(0.3, 0.42, rel + 0.05 * a))
                rag = 0.6 * n2(x * 0.32, z * 0.32, 77.0) + 0.3 * b
                snow = max(snow, smoothstep(SNOW_LINE - 0.2, SNOW_LINE + 0.2, h + rag) * (1.0 - smoothstep(1.5, 2.2, slope)))
            continue
        if d < p['r'] * 1.05:
            rock = max(rock, smoothstep(ROCK_FROM - 0.03, ROCK_FROM + 0.04, h / p['h'] + 0.05 * a))
            if p['h'] >= 11.0:
                rag = 0.06 * n2(x * 0.32, z * 0.32, 77.0) + 0.03 * b       # an uneven lower edge
                snow = max(snow, smoothstep(SNOW_FROM - 0.02, SNOW_FROM + 0.02, h / p['h'] + rag) * (1.0 - smoothstep(1.5, 2.2, slope)))
    rock = max(rock, fall_k(x, z))
    beach = cove_k(x, z) * (1.0 - smoothstep(0.6, 1.4, h)) * smoothstep(-3.6, -2.6, shore_off(x, z) + 0.6 * a)
    sand = max(beach, snow)
    under = 1.0 - smoothstep(-0.25, 0.05, water_dist(x, z))   # the bed of the river and the pond: wet stones
    if h < SEA - 0.05:
        under = max(under, 1.0 - cove_k(x, z))                # the sea floor off the stone wall
    rock = max(rock * (1.0 - snow), under * (1.0 - beach))
    soil = 0.0
    sand = max(sand * (1.0 - rock), soil)
    rock *= 1.0 - soil
    tot = rock + sand
    if tot > 1.0:
        rock, sand = rock / tot, sand / tot
    grass = 1.0 - rock - sand
    shade = (0.94 + 0.06 * b) * (1.0 - WOOD_SHADE * grass * (max(group_k(x, z)) if TREE_GROUPS else 0.0))
    green = mix3(GRASS_T, GRASS_DEEP_T, 0.5 * smoothstep(-0.2, 0.6, n2(x * 0.05, z * 0.05, 21.0)))
    green = area_tint(x, z, h, green, a, b)
    rock_t = mix3(ROCK_T, ROCK_WET_T, max(fall_k(x, z), under))
    sand_t = SNOW_T if snow > beach else BEACH_T
    if soil:
        sand_t = SOIL_T
    tint = tuple((grass * green[i] + rock * rock_t[i] + sand * sand_t[i]) * shade for i in range(3))
    if h < SEA + 0.45 and beach > 0:                           # the wet band of the cove
        tint = tuple(c * lerp(0.62, 1.0, smoothstep(SEA - 0.2, SEA + 0.45, h)) for c in tint)
    return rock, sand, tuple(min(1.0, max(0.0, c)) for c in tint)


# ---------------------------------------------------------------- road grades, aprons and squares
PATH_W = 1.7            # a lane: cobbles, an uneven pebble edge (the corner recipe's width)
AVENUE_W = 2.6          # the avenue: a band of slabs between cobbles, a raised kerb on each side
TRAIL_W = 0.9           # a footpath: single stepping stones in the grass
COBBLE_UP = 0.06        # a path's top above the ground (its edges a little lower)
APRON_UP = 0.03         # an apron's top above the ground (a path's ribbon ends a little above it)
APRON_W = 1.0
# Paved squares: a plot's apron widens toward `th` (radians, three.js ground) into a square with its own pattern.
SQUARES = {
    'breeding': dict(th=math.pi / 2, depth=3.3, width=0.85, pattern=None),     # the plaza where its three paths leave
    'dock': dict(th=None, depth=3.0, width=0.9, pattern='ring'),               # th: toward its roads (plan_squares)
    'market': dict(th=math.pi / 2, depth=3.0, width=1.0, pattern='fan'),
    'metal': dict(th=math.pi * 0.47, depth=3.0, width=1.05, pattern='grid'),
}
SQUARE_MAX = max(q['depth'] for q in SQUARES.values())


def square_dirs():
    """A square without a set direction faces its roads: the mean direction of their first way points."""
    for key, q in SQUARES.items():
        if q['th'] is not None:
            continue
        p = PLOTS[key]
        sx = sz = 0.0
        for entry in LAYOUT['paths']:
            for i in (0, -1):
                if entry[i] == key:
                    nb = entry[1] if i == 0 else entry[-2]
                    nb = (PLOTS[nb]['x'], PLOTS[nb]['z']) if isinstance(nb, str) else nb
                    d = math.hypot(nb[0] - p['x'], nb[1] - p['z'])
                    sx, sz = sx + (nb[0] - p['x']) / d, sz + (nb[1] - p['z']) / d
        q['th'] = math.atan2(sz, sx)


square_dirs()


def apron_w(key, th):
    w = APRON_W + 0.2 * n2(math.cos(th) * 1.6, math.sin(th) * 1.6, 31.0 + 2.3 * sorted(PLOTS).index(key))
    q = SQUARES.get(key)
    if q and q['th'] is not None:
        w += q['depth'] * math.exp(-(ang_diff(th, q['th']) / q['width']) ** 2)
    return w


def on_apron(x, z, pad=0.0):
    """True on a plot's cobbled apron (or the plot itself), pad further out."""
    for key, p in PLOTS.items():
        if key in MEADOW_PLOTS:
            continue
        rho = math.hypot(x - p['x'], z - p['z'])
        if rho < p['r'] + APRON_W + SQUARE_MAX + 0.5 + pad and rho < p['r'] + apron_w(key, math.atan2(z - p['z'], x - p['x'])) + pad:
            return True
    return False


# ---------------------------------------------------------------- paths (three.js ground axes)
def plot_edge(key, frm):
    """The point of a plot's rim that faces `frm`."""
    p = PLOTS[key]
    d = math.hypot(frm[0] - p['x'], frm[1] - p['z'])
    return (p['x'] + (frm[0] - p['x']) / d * p['r'], p['z'] + (frm[1] - p['z']) / d * p['r'])


def arc_lengths(pts):
    out = [0.0]
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        out.append(out[-1] + math.hypot(bx - ax, bz - az))
    return out


def normals(pts):
    out = []
    for i in range(len(pts)):
        ax, az = pts[max(i - 1, 0)]
        bx, bz = pts[min(i + 1, len(pts) - 1)]
        tl = math.hypot(bx - ax, bz - az) or 1.0
        out.append((-(bz - az) / tl, (bx - ax) / tl))
    return out


FORK_GAP = 4.0          # two roads nearer than this to each other before a plot join in a fork


def plan_paths():
    """The layout's path graph: each entry from plot rim to plot rim through its way points, as soft curves. Its grade
    (avenue or lane) comes from the layout's `avenue` list."""
    avenue = {frozenset(e) for e in LAYOUT.get('avenue', [])}
    runs, ends, halves = [], [], []
    for entry in LAYOUT['paths']:
        pts = [tuple(e) if isinstance(e, list) else e for e in entry]
        way = []
        for i, e in enumerate(pts):
            if isinstance(e, str):
                nb = pts[i + 1] if i + 1 < len(pts) else pts[i - 1]
                nb = (PLOTS[nb]['x'], PLOTS[nb]['z']) if isinstance(nb, str) else nb
                way.append(plot_edge(e, nb))
            else:
                way.append(e)
        runs.append(C.resample(C.chaikin(way, 4), 0.5))
        ends.append((pts[0], pts[-1]))
        halves.append((AVENUE_W if frozenset((pts[0], pts[-1])) in avenue else PATH_W) / 2)
    draws = [(0.0, arc_lengths(r)[-1]) for r in runs]
    forks = plan_forks(runs, ends, halves, draws)
    return runs, ends, halves, draws, forks


def plan_forks(runs, ends, halves, draws):
    """Where two roads run within FORK_GAP of each other out of a plot, they join before it: one trunk from the plot's
    apron to a fork, the two roads parting there round a small planter (a signpost out in the country). The wider road
    carries the trunk; the other's ribbon ends at the fork (its run keeps the trunk for the walk)."""
    forks = []
    done = set()
    for key, p in PLOTS.items():
        touch = [(r, ends[r][0] == key) for r in range(len(runs)) if key in ends[r]]
        pairs = []
        for i in range(len(touch)):
            for j in range(i + 1, len(touch)):
                (ra, sa), (rb, sb) = touch[i], touch[j]
                A = runs[ra] if sa else runs[ra][::-1]
                B = runs[rb] if sb else runs[rb][::-1]
                k = 0
                while k < min(len(A), len(B)) - 3 and math.hypot(A[k][0] - B[k][0], A[k][1] - B[k][1]) < FORK_GAP:
                    k += 1
                th = math.atan2(A[k][1] + B[k][1] - 2 * p['z'], A[k][0] + B[k][0] - 2 * p['x'])
                if 0.5 * k >= apron_w(key, th) + 2.5:
                    pairs.append((k, touch[i], touch[j]))
        for k, (ra, sa), (rb, sb) in sorted(pairs, reverse=True):
            if (ra, key) in done or (rb, key) in done:
                continue
            done.update({(ra, key), (rb, key)})
            if halves[rb] > halves[ra]:
                (ra, sa), (rb, sb) = (rb, sb), (ra, sa)
            A = runs[ra] if sa else runs[ra][::-1]
            B = runs[rb] if sb else runs[rb][::-1]
            th = math.atan2(A[k][1] + B[k][1] - 2 * p['z'], A[k][0] + B[k][0] - 2 * p['x'])
            kf = max(int(2 * (apron_w(key, th) + 1.6)), k - 7)
            fx, fz = (A[kf][0] + B[kf][0]) / 2, (A[kf][1] + B[kf][1]) / 2
            rx, rz = plot_edge(key, (fx, fz))
            trunk = [(rx + (fx - rx) * t / 8, rz + (fz - rz) * t / 8) for t in range(8)]
            out = []
            for R, X in ((ra, A), (rb, B)):
                tail = X[min(k + 2, len(X) - 2):]
                pts = C.resample(C.chaikin(trunk + [(fx, fz)] + tail, 3), 0.5)
                pts[0] = (rx, rz)
                out.append(pts if R == ra and sa or R == rb and sb else pts[::-1])
            runs[ra], runs[rb] = out
            sf = arc_lengths(C.resample(trunk + [(fx, fz)], 0.25))[-1]
            L = arc_lengths(runs[rb])[-1]
            draws[rb] = (sf, L) if sb else (0.0, L - sf)
            A = runs[ra] if sa else runs[ra][::-1]
            B = runs[rb] if sb else runs[rb][::-1]
            q = None
            for m in range(int(sf * 2), min(len(A), len(B))):
                if math.hypot(A[m][0] - B[m][0], A[m][1] - B[m][1]) > halves[ra] + halves[rb] + 2.9:
                    q = ((A[m][0] + B[m][0]) / 2, (A[m][1] + B[m][1]) / 2)
                    break
            forks.append(dict(plot=key, x=fx, z=fz, carrier=ra, joiner=rb, crotch=q))
    return forks


PATHS, PATH_ENDS, RUN_HALF, RUN_DRAW, FORKS = plan_paths()
SEGS = [(a[0], a[1], b[0], b[1]) for run in PATHS for a, b in zip(run, run[1:])]
SEG_RUN = [r for r, run in enumerate(PATHS) for _ in run[1:]]
SEG_DRAWN = [RUN_DRAW[r][0] - 0.3 <= (sa + sb) / 2 <= RUN_DRAW[r][1] + 0.3 for r, run in enumerate(PATHS)
             for sa, sb in zip(arc_lengths(run), arc_lengths(run)[1:])]


def run_pts(r, step):
    """Points of run r about every `step`, within the part that is drawn (a joining road's ribbon ends at its fork)."""
    pts = C.resample(PATHS[r], step)
    s0, s1 = RUN_DRAW[r]
    return [q for q, s in zip(pts, arc_lengths(pts)) if s0 - 1e-6 <= s <= s1 + 1e-6]


def is_avenue(r):
    return RUN_HALF[r] > PATH_W / 2 + 0.01


PATH_CELL, PATH_REACH = 4.0, 8.0
PATH_CELLS = index_points([((a + c) / 2, (b + d) / 2) for a, b, c, d in SEGS], PATH_CELL, PATH_REACH + 0.5)


def path_dist(x, z):
    """Distance to the nearest road, measured as if every road were a lane: from its edge, plus PATH_W / 2 (so the
    same clearances hold beside the wider avenue). PATH_REACH or more when far."""
    return path_near(x, z)[0]


def path_near(x, z):
    """(distance as path_dist, that segment's direction angle, its run); (PATH_REACH, 0, -1) when far."""
    best, ang, run = PATH_REACH, 0.0, -1
    for n in PATH_CELLS.get((int(math.floor(x / PATH_CELL)), int(math.floor(z / PATH_CELL))), ()):
        ax, az, bx, bz = SEGS[n]
        vx, vz = bx - ax, bz - az
        wx, wz = x - ax, z - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, (wx * vx + wz * vz) / l2))
        d = math.hypot(wx - t * vx, wz - t * vz) - (RUN_HALF[SEG_RUN[n]] - PATH_W / 2)
        if d < best:
            best, ang, run = d, math.atan2(vz, vx), SEG_RUN[n]
    return best, ang, run


def plan_trails():
    """The layout's footpaths as soft curves, each starting on a road or an apron (a first point inside a plot moves
    out to its apron's rim)."""
    out = []
    for t in LAYOUT.get('trails', []):
        pts = [tuple(q) for q in t['points']]
        for key, p in PLOTS.items():
            for i in (0, -1):
                x, z = pts[i]
                d = math.hypot(x - p['x'], z - p['z'])
                if d < p['r'] + 0.5:
                    nb = pts[1] if i == 0 else pts[-2]
                    th = math.atan2(nb[1] - p['z'], nb[0] - p['x'])
                    rad = p['r'] + apron_w(key, th) - 0.2
                    pts[i] = (p['x'] + rad * math.cos(th), p['z'] + rad * math.sin(th))
        loop = math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 0.1
        if loop:                                    # a closed ring: corner cutting all the way round
            sm = pts[:-1]
            for _ in range(3):
                sm = [q for i in range(len(sm)) for q in (
                    (0.75 * sm[i][0] + 0.25 * sm[(i + 1) % len(sm)][0], 0.75 * sm[i][1] + 0.25 * sm[(i + 1) % len(sm)][1]),
                    (0.25 * sm[i][0] + 0.75 * sm[(i + 1) % len(sm)][0], 0.25 * sm[i][1] + 0.75 * sm[(i + 1) % len(sm)][1]))]
            sm = sm + sm[:1]
        else:
            sm = C.chaikin(pts, 3)
        sm = C.resample(sm, 0.25)
        out.append(dict(name=t['name'], pts=sm, loop=loop))
        # it starts from a road: where its nearest stone is off the road's edge, a short spur joins them
        i = min(range(len(sm)), key=lambda n: path_dist(*sm[n])) if loop else 0
        if path_dist(*sm[i]) - PATH_W / 2 > 0.45 and not on_apron(sm[i][0], sm[i][1], 0.2):
            rx, rz = road_point(*sm[i])
            spur = C.resample([(rx, rz), sm[i]], 0.25)
            if loop:
                out.append(dict(name=t['name'] + '-spur', pts=spur, loop=False))
            else:
                out[-1]['pts'] = spur[:-1] + sm
    return out


def road_point(x, z):
    """The nearest point on a road's centre line."""
    best, q = 1e9, (x, z)
    for ax, az, bx, bz in SEGS:
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / l2))
        d = math.hypot(x - ax - t * vx, z - az - t * vz)
        if d < best:
            best, q = d, (ax + t * vx, az + t * vz)
    return q


TRAILS = plan_trails()
TRAIL_SEGS = [(a[0], a[1], b[0], b[1]) for t in TRAILS for a, b in zip(t['pts'], t['pts'][1:])]
TRAIL_CELLS = index_points([((a + c) / 2, (b + d) / 2) for a, b, c, d in TRAIL_SEGS], PATH_CELL, 4.5)


BENCH_CROSS = 0.08      # a hillside steeper than this across the road gets a bench and a retaining wall
BENCH_IN = 0.55         # the bench reaches this far beyond the road's edge (on the valley side the wall stands there)


def plan_bench():
    """The road up the gas hill climbs in hairpins: it runs on a level bench cut into the slope, held by a low
    retaining wall on the valley side; the climb along it is smoothed. At the bend with the widest view a small
    paved viewing place juts out."""
    if LEVELS:
        return
    for r, (s0, e0) in enumerate(PATH_ENDS):
        if 'gas' not in (s0, e0):
            continue
        pts = C.resample(PATHS[r], 0.5)
        hn = [height_dry(x, z) for x, z in pts]
        hs = [sum(hn[max(0, i - 5):i + 6]) / len(hn[max(0, i - 5):i + 6]) for i in range(len(hn))]
        nrm = normals(pts)
        for i, ((x, z), (nx, nz)) in enumerate(zip(pts, nrm)):
            hl = height_dry(x + nx * 2.0, z + nz * 2.0)
            hr = height_dry(x - nx * 2.0, z - nz * 2.0)
            BENCH['pts'].append((x, z, nx, nz, hs[i], 1 if hl < hr else -1, abs(hl - hr) / 4.0, r))
        hd = [math.atan2(b[1] - a[1], b[0] - a[0]) for a, b in zip(pts, pts[1:])]
        best = None
        for i in range(8, len(hd) - 8):
            turn = ang_diff(hd[i + 6], hd[i - 6])
            if abs(turn) > 2.0 and abs(turn) >= max(abs(ang_diff(hd[j + 6], hd[j - 6])) for j in range(i - 4, i + 5)):
                nx, nz = nrm[i]
                sd = -1 if turn > 0 else 1                   # the bend's outer side
                cx, cz = pts[i][0] + nx * sd * (RUN_HALF[r] + 1.45), pts[i][1] + nz * sd * (RUN_HALF[r] + 1.45)
                view = cz + 0.3 * abs(cx)                     # toward the camera and the open side
                if plot_gap(cx, cz) > 3.0 and (best is None or view > best[0]):
                    best = (view, cx, cz, hs[i], nx * sd, nz * sd)
        if best:
            BENCH['view'] = dict(x=best[1], z=best[2], h=best[3], ox=best[4], oz=best[5], r=1.35)
    BENCH['cells'] = index_points([(q[0], q[1]) for q in BENCH['pts']], 2.0, 3.5)


def bench_near(x, z):
    """The bench's nearest sample to (x, z) within 3.5, or None."""
    best, q = 3.5, None
    for n in BENCH['cells'].get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        p = BENCH['pts'][n]
        d = math.hypot(x - p[0], z - p[1])
        if d < best:
            best, q = d, p
    return q


def bench_h(x, z, h):
    v = BENCH['view']
    if v is not None:
        d = math.hypot(x - v['x'], z - v['z'])
        if d < v['r'] + 1.6:
            k = 1.0 - smoothstep(v['r'] + 0.15, v['r'] + 1.6, d)
            if h > v['h']:
                h = lerp(h, v['h'], k)                      # cut into the slope
            elif d < v['r'] + 0.25:
                h = v['h']                                  # held up by its parapet
    q = bench_near(x, z)
    if q is None:
        return h
    px, pz, nx, nz, hc, down, cross, r = q
    if cross < BENCH_CROSS:
        return h
    b = (x - px) * nx + (z - pz) * nz
    edge = RUN_HALF[r] + BENCH_IN
    ab = abs(b)
    if ab <= edge:
        return hc
    if b * down > 0:                                        # the valley side: the wall holds the bench; below it the slope
        return h if h < hc else lerp(hc, h, smoothstep(edge, edge + 1.5, ab))
    return lerp(hc, h, smoothstep(edge, edge + 1.6, ab))   # the hill side: a cut bank


def trail_dist(x, z):
    """Distance to the nearest footpath's centre line (4.0 or more when far)."""
    best = 4.0
    for n in TRAIL_CELLS.get((int(math.floor(x / PATH_CELL)), int(math.floor(z / PATH_CELL))), ()):
        ax, az, bx, bz = TRAIL_SEGS[n]
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / l2))
        best = min(best, math.hypot(x - ax - t * vx, z - az - t * vz))
    return best


plan_bench()

ROAD_RISE = 0.68                         # a road climbs at most this much per unit of run (a stair where it does)


def plan_road_profile():
    """Each road's height along its length: the land under it (the plots' flat ground at its ends), its climbs spread
    so that no stretch rises more than ROAD_RISE per unit (the mean of the highest and lowest such curve through the
    land). Level elsewhere; the ground under and beside it is cut or filled to it (road_h)."""
    for r, run in enumerate(PATHS):
        pts = C.resample(run, 0.5)
        ys = [height_dry(x, z) for x, z in pts]
        s = arc_lengths(pts)
        n = len(pts)
        up = [max(ys[j] - ROAD_RISE * abs(s[i] - s[j]) for j in range(n)) for i in range(n)]
        dn = [min(ys[j] + ROAD_RISE * abs(s[i] - s[j]) for j in range(n)) for i in range(n)]
        yy = [(u + v) / 2 for u, v in zip(up, dn)]
        halves = [RUN_HALF[r]] * n
        main = set(PATH_ENDS[r]) == set(MAIN_STAIR['ends'])
        if not main:
            ramp_small_climbs(s, yy)
        stairs = plan_flights(r, pts, s, yy, MAIN_STAIR['half'] if main else RUN_HALF[r], main)
        STAIR_DEFS.extend(stairs)
        for d in stairs:
            if main:
                MAIN_STAIR.update(run=r, s0=d['s0'], s1=d['s1'])
                halves = [d['half'] if d['s0'] - 1.0 <= q <= d['s1'] + 1.0 else h for q, h in zip(s, halves)]
        ROAD_PROF.setdefault('runs', []).append((pts, yy, halves))
        for (x, z), y, hf, q in zip(pts, yy, halves, s):
            if not any(d['s0'] <= q <= d['s1'] for d in stairs):
                ROAD_PROF['pts'].append((x, z, y, hf, False))
        for d in stairs:                             # a stair's own points: closer together, its exact slope
            k = int(math.ceil(d['L'] / 0.2))
            for i in range(k + 1):
                x, z, _, _ = stair_at(d, d['L'] * i / k)
                ROAD_PROF['pts'].append((x, z, stair_ramp(d, d['L'] * i / k), d['half'], True))
    ROAD_PROF['cells'] = index_points([(q[0], q[1]) for q in ROAD_PROF['pts']], 2.0, 3.0)


RAMP_SLOPE = 0.18       # a climb under 0.5 gets no steps: it is spread into a ramp no steeper than this


def ramp_small_climbs(s, yy):
    """Each steep stretch of a road (0.2 per unit or more) that climbs less than 0.5 in all is spread into an even ramp
    of at most RAMP_SLOPE, so it shows no notch (a stair needs at least 0.5 of climb)."""
    n = len(yy)
    i = 0
    while i < n - 1:
        if abs(yy[i + 1] - yy[i]) < 0.2 * (s[i + 1] - s[i]):
            i += 1
            continue
        j = i
        while j < n - 1 and abs(yy[j + 1] - yy[j]) >= 0.2 * (s[j + 1] - s[j]):
            j += 1
        climb = abs(yy[j] - yy[i])
        if 0.0 < climb < 0.5:
            a, b = i, j
            while (s[b] - s[a]) * RAMP_SLOPE < climb and (a > 0 or b < n - 1):
                a, b = max(0, a - 1), min(n - 1, b + 1)
            ya, yb = yy[a], yy[b]
            for m in range(a, b + 1):
                yy[m] = lerp(ya, yb, (s[m] - s[a]) / ((s[b] - s[a]) or 1.0))
            i = b
        else:
            i = j
    return yy


MAIN_STAIR = dict(ends=('breeding', 'market'), half=1.3, run=-1, s0=0.0, s1=0.0)
# A stair: every riser and every tread of it alike. Risers about RISER; treads GOINGS[0] to GOINGS[1] deep (the deepest
# that fits the climb); at most FLIGHT risers in one flight, then a level landing.
STAIR_DEFS = []
RISER, GOINGS, FLIGHT, LANDING, MAIN_LANDING = 0.2, (0.34, 0.46), 12, 1.2, 1.6


def steep_runs(s, yy):
    """(first, last) point of every climb of a road: stretches of 0.2 per unit or more, a level gap under 2.6 between
    two that climb the same way included."""
    n, out, i = len(yy), [], 0
    slope = [(yy[k + 1] - yy[k]) / ((s[k + 1] - s[k]) or 1e-9) for k in range(n - 1)]
    while i < n - 1:
        if abs(slope[i]) < 0.2:
            i += 1
            continue
        sg, j = slope[i] > 0, i
        while True:
            while j < n - 1 and abs(slope[j]) >= 0.2 and (slope[j] > 0) == sg:
                j += 1
            k = j
            while k < n - 1 and abs(slope[k]) < 0.2:
                k += 1
            if k < n - 1 and (slope[k] > 0) == sg and s[k] - s[j] < 2.6:
                j = k
                continue
            break
        out.append((i, j))
        i = max(j, i + 1)
    return out


def plan_flights(r, pts, s, yy, half, main):
    """The stairs of road r: each climb of 0.5 or more becomes flights of equal steps, centred on the land's own step
    and clear of the plots' aprons and the river's banks. The road's heights yy are set to them (and level before and
    after), so the ground under and beside the road follows the stair exactly."""
    def clear(i):
        x, z = pts[i]
        d, _, hw = river_at(x, z)
        return not on_apron(x, z, 0.12) and d > bank_of(hw) + 1.3
    out, taken = [], 0.0
    for i, j in steep_runs(s, yy):
        if abs(yy[j] - yy[i]) < 0.5:
            continue
        sg = 1.0 if yy[j] > yy[i] else -1.0
        while i > 0 and clear(i - 1) and (yy[i] - yy[i - 1]) * sg > 0.03 * (s[i] - s[i - 1]):
            i -= 1
        while j < len(yy) - 1 and clear(j + 1) and (yy[j + 1] - yy[j]) * sg > 0.03 * (s[j + 1] - s[j]):
            j += 1
        y0, y1 = yy[i], yy[j]
        m = min(range(i, j + 1), key=lambda k: abs(yy[k] - (y0 + y1) / 2))
        a = b = m
        while a > 0 and clear(a - 1) and s[a - 1] > taken:
            a -= 1
        while b < len(yy) - 1 and clear(b + 1):
            b += 1
        lo, hi = s[a], s[b]
        n = max(3, int(round(abs(y1 - y0) / RISER)))
        f = int(math.ceil(n / FLIGHT)) if not main else 2
        gap = MAIN_LANDING if main else LANDING
        going = max(GOINGS[0], min(GOINGS[1], (0.95 * (s[j] - s[i]) - (f - 1) * gap) / n))
        if n * going + (f - 1) * gap > hi - lo:          # little room: a shorter landing, then narrower treads
            gap = min(gap, 0.9)
            going = min(going, (hi - lo - (f - 1) * gap) / n)
            if going < 0.27 and abs(y1 - y0) < 1.2:      # a short climb on an apron's edge stays a ramp
                continue
            if going < 0.27:
                raise RuntimeError('the stair of %s at (%.1f, %.1f) has room for treads of %.2f only' % (PATH_ENDS[r], *pts[m], going))
        L = n * going + (f - 1) * gap
        s0 = max(lo, min(hi - L, s[m] - L / 2))
        foot, way = (s0, 1.0) if y1 > y0 else (s0 + L, -1.0)
        low, rise = min(y0, y1), abs(y1 - y0) / n
        flights, u, h = [], 0.0, low
        for k in range(f):
            c = n * (k + 1) // f - n * k // f
            flights.append((u, u + c * going, h, h + c * rise, c))
            u, h = u + c * going + gap, h + c * rise
        d = dict(run=r, pts=pts, s=s, half=half, s0=s0, s1=s0 + L, L=L, foot=foot, way=way, low=low, high=max(y0, y1),
                 rise=rise, going=going, flights=flights, main=main)
        for k in range(len(yy)):
            if s0 <= s[k] <= s0 + L:
                yy[k] = stair_ramp(d, (s[k] - foot) * way)
            elif i <= k <= j:
                yy[k] = y0 if s[k] < s0 else y1
        out.append(d)
        taken = s0 + L + 1.5
        print('STAIR %s-%s at (%.1f, %.1f): %d risers of %.3f, treads %.2f, %d flights, length %.1f' % (*PATH_ENDS[r], *pts[m], n, rise, going, f, L))
    return out


def stair_ramp(d, u):
    """The height of the stair's slope line (the feet of its risers) at u along it from its foot; level on landings."""
    if u <= 0:
        return d['low']
    for u0, u1, h0, h1, _ in d['flights']:
        if u < u0:
            return h0
        if u <= u1:
            return lerp(h0, h1, (u - u0) / (u1 - u0))
    return d['high']


def stair_at(d, u):
    """(x, z, normal x, normal z) of the stair's middle line at u from its foot (it may run on past both ends). The
    normal points to the left of someone climbing."""
    def on(q):
        s, pts = d['s'], d['pts']
        q = d['foot'] + q * d['way']
        k = 0
        while k < len(s) - 2 and s[k + 1] < q:
            k += 1
        t = (q - s[k]) / ((s[k + 1] - s[k]) or 1e-9)
        return lerp(pts[k][0], pts[k + 1][0], t), lerp(pts[k][1], pts[k + 1][1], t)
    x, z = on(u)
    (ax, az), (bx, bz) = on(u - 0.7), on(u + 0.7)
    tl = math.hypot(bx - ax, bz - az) or 1e-9
    return x, z, (bz - az) / tl, -(bx - ax) / tl


def road_h(x, z, h):
    best, q = 9.0, None
    for n in ROAD_PROF['cells'].get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        p = ROAD_PROF['pts'][n]
        dd = (x - p[0]) ** 2 + (z - p[1]) ** 2
        if dd < best:
            best, q = dd, p
    if q is None:
        return h
    d = math.sqrt(best)
    if q[4]:                                                 # a stair: the cut ends inside its side walls' thickness
        k = 1.0 - smoothstep(q[3] + 0.1, q[3] + 0.42, d)
        return h if k <= 0 else lerp(h, q[2], k * smoothstep(0.85, 1.1, plot_gap(x, z)))
    k = 1.0 - smoothstep(q[3] + 0.3, q[3] + 1.0, d)
    if k <= 0:
        return h
    k *= 1.0 - max(plot_k(p, x, z) for p in PLOTS.values())      # a plot's flat ground always wins
    return lerp(h, q[2], k)


if LEVELS:
    plan_road_profile()


# ---------------------------------------------------------------- plants and stones
# At most 9,500 instances in 24 kinds and 750,000 triangles drawn (pack.mjs); a tree has at most 320 triangles.
BUSHES, TUFTS, FOOT_BOULDERS, BANK_STONES = 60, 270, 12, 13   # the owner's order of 2026-12-15: few plants, in groups
AVENUE_TREES_MAX, MEADOW_TREES = 12, 8
CLUMP_GROUPS, STONY_PATCHES = 25, 30
FLOWER_PATCHES, LILIES, RIVER_REEDS = 12, 30, 110
PINE_TIERS = 4
KINDS_MAX = 24
STRIP_DEPTH, STRIP_TALL = 6.0, 1.2      # the strip south of a plot (the camera looks from +z): nothing taller there
HEDGE_SIDE, AVENUE_SIDE, AVENUE_GAP = 1.85, 2.5, 4.6
KNOLL = [p for p in PEAKS if p['name'] == 'knoll'][0]


def slope_at(x, z, e=0.3):
    return math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e)


PIER = dict(x0=0.0, x1=0.0, z=0.0, top=0.12, half=1.1, land=0.0, endGround=None)


def pier_gap(x, z):
    """Distance to the pier's deck rectangle (0 on it)."""
    if PIER['x0'] == PIER['x1']:
        return 1e9
    dx = max(PIER['x1'] - x, 0.0, x - PIER['x0'])
    dz = max(abs(z - PIER['z']) - PIER['half'], 0.0)
    return math.hypot(dx, dz)


def site_gap(x, z):
    """Distance to the nearest plot rim (negative inside a plot) or the pier."""
    return min(plot_gap(x, z), pier_gap(x, z))


def in_strip(x, z, pad=0.0):
    """True in the strip from a plot's front rim to STRIP_DEPTH south of it: anything taller than STRIP_TALL there
    would stand between the camera and the monsters. pad widens it (a tree's crown)."""
    return any(abs(x - p['x']) < p['r'] + pad and -pad < z - p['z'] < p['r'] + STRIP_DEPTH + pad for p in PLOTS.values())


OCC = []                # (x, z, radius): props of the woodwork node; plants keep off them


def occ_free(x, z, pad=0.0):
    return all(math.hypot(x - ox, z - oz) > r + pad for ox, oz, r in OCC)


def big_peak_t(x, z):
    """(distance as a part of the foot radius, peak) of the nearest big peak."""
    best = (9.0, None)
    for p in PEAKS:
        if p['h'] >= (RANGE_PEAK if LEVELS else BIG_PEAK):
            t = math.hypot(x - p['x'], z - p['z']) / p['r']
            if t < best[0]:
                best = (t, p)
    return best


def plan_lighthouse():
    """On the knoll, a little toward the sea (the knoll stands at the island's front left)."""
    dx, dz = KNOLL['x'] - ISL['cx'], KNOLL['z'] - ISL['cz']
    dl = math.hypot(dx, dz)
    return dict(x=KNOLL['x'] + dx / dl * 1.3, z=KNOLL['z'] + dz / dl * 1.3)


LIGHTHOUSE = plan_lighthouse()


def forest(x, z):
    """0 in open lawn, 1 in a wood: pines on the west side, on the knoll (round the lighthouse), up the mountains'
    shoulders and along the back ridge below the rock; none in the town meadow."""
    patch = smoothstep(0.05, 0.4, n2(x * 0.07, z * 0.07, 41.0))
    west = smoothstep(-15.0, -24.0, x) * smoothstep(-0.2, 0.25, n2(x * 0.11, z * 0.11, 44.0) + 0.3)
    knoll = (1.0 - smoothstep(KNOLL['r'] - 1.0, KNOLL['r'] + 2.5, math.hypot(x - KNOLL['x'], z - KNOLL['z'])))
    knoll *= smoothstep(2.8, 4.0, math.hypot(x - LIGHTHOUSE['x'], z - LIGHTHOUSE['z']))
    t, p = big_peak_t(x, z)
    shoulder = 0.0
    if p is not None:
        shoulder = smoothstep(0.3, 0.45, t) * (1.0 - smoothstep(0.95, 1.2, t)) * smoothstep(-0.25, 0.2, n2(x * 0.16, z * 0.16, 48.0) + 0.2)
    back = smoothstep(-0.1 * ISL['rz'], -0.45 * ISL['rz'], z - ISL['cz'])
    ridge = back * smoothstep(-0.2, 0.25, n2(x * 0.13, z * 0.13, 46.0))
    v = max(0.4 * patch, west, knoll, shoulder, 0.8 * ridge)
    return v * (1.0 - 0.97 * town_k(x, z))


def weights(x, z, h):
    rock, sand, _ = ground(x, z, h, slope_at(x, z))
    return 1.0 - rock - sand, rock, sand


def open_lawn(x, z, h, site, path, walk, occ=0.6):
    """Cheap tests first: away from the plots, the paths, the walking route, the props, the gardens and the water."""
    if site_gap(x, z) < site or path_dist(x, z) < path or not occ_free(x, z, occ) or in_garden(x, z, 0.6):
        return False
    return walk_dist(x, z) >= walk and water_dist(x, z) > 0.6 and trail_dist(x, z) > min(path, 1.2)


def wood_k(x, z):
    """1 inside the west pine wood, 0 in its clearing, on the clearing's stepping-stone path and outside the wood."""
    c = PLACES.get('clearing')
    if not c:
        return 0.0
    d = math.hypot(x - c['x'], z - c['z'])
    if d > 12.5 or d < c['r'] + 0.9 or seg_dist(x, z, c['line']) < 1.5:
        return 0.0
    return (1.0 - smoothstep(9.0, 12.5, d)) * smoothstep(-0.35, 0.1, n2(x * 0.2, z * 0.2, 71.0))


def want_tuft(x, z, h):
    """A kept lawn: few tufts in the open, more at its edges (the shore's top course, wall feet, the woods)."""
    if site_gap(x, z) < 0.5 or path_dist(x, z) < 1.2 or in_garden(x, z, 0.3) or walk_dist(x, z) < 1.05 or trail_dist(x, z) < 0.55:
        return 0.0
    grass, _, _ = weights(x, z, h)
    if grass < 0.6:
        return 0.0
    s = shore_off(x, z)
    edge = smoothstep(-4.2, -2.6, s) * (1.0 - smoothstep(-2.4, -2.0, s))
    return grass * max(0.1, 0.8 * edge, 0.55 * forest(x, z), 0.5 * (1.0 - smoothstep(0.3, 1.4, water_dist(x, z))))


def want_foot_boulder(x, z, h):
    """A few big boulders at the feet of the big peaks."""
    if in_strip(x, z, 0.5) or not open_lawn(x, z, h, 1.5, 2.0, 2.0, 1.0):
        return 0.0
    t, p = big_peak_t(x, z)
    return 0.0 if p is None else smoothstep(0.7, 0.8, t) * (1.0 - smoothstep(0.95, 1.1, t))


def make_kinds():
    """Extra shared meshes: broadleaf trees (round light green, oval mid green, autumn), a trimmed hedge, a dry-stone
    wall, a lily pad, two crop rows, a boulder."""
    C.tm('leaf2', 'grass', tint=(0.48, 0.74, 0.42), label='t_leaf2')
    C.tm('autumn', 'grass', tint=(1.0, 0.86, 0.36), label='t_autumn')          # soft gold
    C.tm('trunk_ss', 'sandstone', tint=(0.36, 0.27, 0.22), label='t_trunk_ss')
    C.tm('hedge', 'grass', tint=(0.36, 0.58, 0.36), label='t_hedge')
    C.tm('slate', 'slate-roof', label='t_slate')
    C.tm('soil', 'sandstone', tint=(0.5, 0.37, 0.27), label='t_soil')
    C.tm('crop_leaf', 'grass', tint=(0.42, 0.7, 0.36), label='t_crop_leaf')
    C.tm('crop_gold', 'grass', tint=(1.0, 0.84, 0.34), label='t_crop_gold')
    C.tm('lawn', 'grass', tint=(0.52, 0.78, 0.4), label='t_lawn')
    C.tm('straw', 'grass', tint=(1.0, 0.84, 0.46), label='t_straw')
    C.tm('wheat', 'sandstone', tint=(1.0, 0.74, 0.26), label='t_wheat')
    C.tm('crop_dark', 'grass', tint=(0.3, 0.5, 0.3), label='t_crop_dark')
    C.tm('slab', 'sandstone', tint=(1.0, 0.95, 0.86), label='t_slab')     # the avenue's slabs and kerbs, the squares' patterns
    C.tm('wall', 'rock', tint=(0.74, 0.72, 0.69), label='t_wall')       # retaining walls: greyer and darker than the slabs
    C.tm('rope', 'timber', tint=(0.66, 0.6, 0.5), label='t_rope')
    C.tm('crag', 'rock', tint=(0.74, 0.76, 0.76), label='t_crag')           # loose natural rock: the cliffs' own grey
    C.tm('riser', 'sandstone', tint=(0.72, 0.67, 0.6), label='t_riser')     # a step's front, in the shade of its tread
    C.tm('wall_moss', 'rock', tint=(0.52, 0.6, 0.44), label='t_wall_moss')   # their lowest course
    C.tm('coping', 'sandstone', tint=(0.5, 0.46, 0.41), label='t_coping')    # between the wall's stone and the steps' light one

    def broadleaf(seed, mkey, trunk_key, crown_r, crown_h, trunk_h, lobes):
        rr = random.Random(seed)
        C.cyl((0, 0, (trunk_h + 0.5) / 2), 0.15, trunk_h + 0.5, trunk_key, 'scatter', verts=7, r_top=0.1)
        zc = trunk_h + crown_h * 0.5
        o = C.sphere((0, 0, zc), crown_r, mkey, 'scatter', segs=9, rings=6, scale=(1.0, 1.0, crown_h / (2 * crown_r)))
        C.lumpy(o, 0.12 * crown_r, 2.2 / crown_r, seed)
        for k in range(lobes):
            a = 2 * math.pi * k / lobes + rr.uniform(-0.3, 0.3)
            d = crown_r * rr.uniform(0.5, 0.7)
            s = crown_r * rr.uniform(0.5, 0.65)
            o = C.sphere((d * math.cos(a), d * math.sin(a), zc + rr.uniform(-0.35, 0.25) * crown_h * 0.5), s, mkey, 'scatter', segs=7, rings=5)
            C.lumpy(o, 0.14 * s, 2.4 / s, seed * 7 + k)

    C.proto('broad_a', 'trees', lambda: broadleaf(801, 'leaf', 'trunk', 1.25, 2.2, 1.5, 3))
    C.proto('broad_b', 'trees', lambda: broadleaf(802, 'leaf2', 'trunk', 1.0, 2.9, 1.7, 3))
    C.proto('broad_c', 'trees', lambda: broadleaf(803, 'autumn', 'trunk', 1.15, 2.1, 1.45, 3))

    def hedge():
        o = C.box((0, 0, 0.3), (1.55, 0.6, 0.6), 'hedge', 'scatter', bevel=0.16, segs=3)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='bv')
        C.lumpy(o, 0.03, 5.0, 811)
        for v in o.data.vertices:              # the base stays flat on the ground
            v.co.z = max(v.co.z, -0.3)
    C.proto('hedge', 'hedges', hedge)

    def wall():
        rr = random.Random(821)
        x = -0.78
        while x < 0.7:                          # bottom course
            L = rr.uniform(0.36, 0.52)
            C.shore_block((x + L / 2, rr.uniform(-0.02, 0.02)), rr.uniform(-0.05, 0.05), L, 0.46, 0.26, 0.24, 830 + int(x * 100))
            x += L * 0.96
        x = -0.75 + 0.18
        while x < 0.62:                         # top course, offset
            L = rr.uniform(0.32, 0.46)
            C.shore_block((x + L / 2, rr.uniform(-0.03, 0.03)), rr.uniform(-0.08, 0.08), L, 0.38, 0.22, 0.44, 860 + int(x * 100))
            x += L * 0.95
    C.proto('wall', 'walls', wall)

    def lily():
        o = C.cyl((0, 0, 0.012), 0.3, 0.024, 'hedge', 'scatter', verts=10, smooth=False)
        for v in o.data.vertices:              # a notch toward +x
            a = math.atan2(v.co.y, v.co.x)
            if abs(a) < 0.35 and math.hypot(v.co.x, v.co.y) > 0.05:
                v.co.x *= 0.35
                v.co.y *= 0.35
    C.proto('lily', 'lilies', lily)

    def crop_a():
        for k in range(5):
            o = C.sphere((-0.52 + k * 0.26, 0, 0.1), 0.14, 'leaf', 'scatter', segs=7, rings=5, scale=(1.0, 1.0, 0.75))
            C.lumpy(o, 0.03, 9.0, 840 + k)

    def crop_b():
        for k in range(6):
            C.cyl((-0.5 + k * 0.2, 0, 0.22), 0.07, 0.44, 'sand', 'scatter', verts=5, r_top=0.015)

    def boulder(seed):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0)
        o = C.reg(C._active(), 'crag', 'scatter')
        C.lumpy(o, 0.24, 1.3, seed)
        C.lumpy(o, 0.08, 3.6, seed + 50)
        o.scale = (1.25, 1.0, 0.72)
        o.location = (0, 0, 0.2)
    C.proto('boulder_a', 'boulders', lambda: boulder(401))

    def clump_seed():
        """Tall straw-coloured grass with seed heads: blades as front and back triangles (no shared corners, so the
        clump draws from both sides on a single-sided material), 18 triangles."""
        rr = random.Random(431)
        verts, faces = [], []
        for i in range(9):
            a = 2 * math.pi * i / 9 + rr.uniform(-0.3, 0.3)
            ca, sa = math.cos(a), math.sin(a)
            seed = i % 3 == 0
            hh = rr.uniform(0.42, 0.6) if not seed else rr.uniform(0.62, 0.72)
            lean = rr.uniform(0.2, 0.45)
            w = 0.035 if not seed else 0.05
            tip = (ca * lean * hh, sa * lean * hh, hh)
            base = [(-sa * w + ca * 0.03, ca * w + sa * 0.03, 0.0), (sa * w + ca * 0.03, -ca * w + sa * 0.03, 0.0)]
            for side in (0, 1):
                b = len(verts)
                verts += base + [tip]
                faces.append((b, b + 1, b + 2) if side == 0 else (b + 1, b, b + 2))
        C.mesh('clump_seed', verts, faces, 'straw', 'scatter', smooth=False)
    C.proto('clump_seed', 'grass', clump_seed)


def setup_kinds():
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    C.T.make_standins(force=False)
    C.make_materials()
    full = C.pine_geom
    C.pine_geom = lambda seed, tiers, width, height: full(seed, min(tiers, PINE_TIERS), width, height)

    class EightPoints(random.Random):               # a pine's tier has 8 points (16 tips): at most 320 triangles
        def choice(self, seq):
            return 8 if tuple(seq) == (8, 9, 9, 10) else super().choice(seq)
    shim = types.ModuleType('random_eight')
    shim.__dict__.update(random.__dict__)
    shim.Random = EightPoints
    C.random = shim
    try:
        C.make_protos()
    finally:
        C.random = random
        C.pine_geom = full
    make_kinds()
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k


def put(kind, x, z, y, yaw=None, scale=1.0, rr=None, tilt=0.0, pitch=0.0):
    rr = rr or random
    if y < SEA + 0.22:                          # nothing stands at the sea's edge (pack's rule)
        print('PUT skipped %s at (%.1f, %.1f) y %.2f' % (kind, x, z, y))
        return
    if kind == 'boulder_a' and CLOUD and (cloud_k(x, z) > 0.04 or math.hypot(x - PLOTS['gas']['x'], z - PLOTS['gas']['z']) < 9.0):
        return                                  # Cloud Hill and its meadow are a clean lawn
    C.inst(kind, (x, -z, y), rot=(rr.uniform(-tilt, tilt), pitch + rr.uniform(-tilt, tilt), rr.uniform(0, 6.3) if yaw is None else yaw), scale=scale)


TREES = {}             # bucket grid (4 units) of trees placed: (x, z, crown radius, is a pine)


def tree_free(x, z, crown, pine):
    """Crowns of a grove may touch, trunks stay one crown radius apart; no pine inside a broadleaf crown."""
    ci, cj = int(math.floor(x / 4.0)), int(math.floor(z / 4.0))
    for i in range(ci - 1, ci + 2):
        for j in range(cj - 1, cj + 2):
            for tx, tz, tr, tp in TREES.get((i, j), ()):
                d = math.hypot(x - tx, z - tz)
                if pine and tp:
                    need = 0.9
                elif pine or tp:
                    need = (crown if tp else tr) + 0.45
                else:
                    need = max(crown, tr)
                if d < need:
                    return False
    return True


def add_tree(x, z, crown, pine):
    TREES.setdefault((int(math.floor(x / 4.0)), int(math.floor(z / 4.0))), []).append((x, z, crown, pine))


def scatter(kinds, n, seed, want, smin, smax, sink=0.03, tilt=0.1, crown=0.0, pine=False, group=1):
    """n copies where want() says, by chance; with group > 1 each accepted spot starts a clump of up to `group`
    (trees stand in groups, not one by one)."""
    rr = random.Random(seed)
    placed = tries = 0

    def one(x, z, sc):
        h = height(x, z)
        put(rr.choice(kinds), x, z, h - sink, scale=sc, rr=rr, tilt=tilt)
        if crown:
            add_tree(x, z, crown * sc, pine)

    while placed < n and tries < n * 150:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.12, 1.12) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.12, 1.12) * ISL['rz']
        if shore_off(x, z) > -2.4:
            continue
        h = height(x, z)
        if h < SEA + 0.45:
            continue
        if rr.random() > want(x, z, h):
            continue
        sc = rr.uniform(smin, smax)
        if crown and not tree_free(x, z, crown * sc, pine):
            continue
        one(x, z, sc)
        placed += 1
        more = rr.randint(max(1, group - 2), group) - 1 if group > 1 else 0
        for _ in range(more * 6):
            if more <= 0 or placed >= n:
                break
            a, d = rr.uniform(0, 2 * math.pi), rr.uniform(1.4, 3.4) * (crown or 1.0)
            gx, gz = x + d * math.cos(a), z + d * math.sin(a)
            if shore_off(gx, gz) > -2.4:
                continue
            gh = height(gx, gz)
            if gh < SEA + 0.45 or want(gx, gz, gh) < 0.05:
                continue
            gs = rr.uniform(smin, smax)
            if crown and not tree_free(gx, gz, crown * gs, pine):
                continue
            one(gx, gz, gs)
            placed += 1
            more -= 1
    return placed


def path_points(step):
    """(x, z, tangent x, tangent z, run index) along every path, off the plots' aprons and the bridges."""
    out = []
    for r, run in enumerate(PATHS):
        pts = C.resample(run, step)
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            tl = math.hypot(bx - ax, bz - az)
            if tl < 1e-6 or on_apron(ax, az, 0.2) or in_bridge(ax, az, 0.6):
                continue
            out.append((ax, az, (bx - ax) / tl, (bz - az) / tl, r))
    return out


def place_avenues(rr):
    """The avenue's paired trees (planned with its lamps): broadleaf, one in eight soft gold."""
    n = 0
    cov = [(bp['x'], bp['z']) for bp in BRIDGE_PLAN if bp.get('kind') == 'humpback']
    near = lambda x, z: (min(math.hypot(x - PLOTS[k]['x'], z - PLOTS[k]['z']) - PLOTS[k]['r'] for k in SQUARES) < 14.0
                         or any(math.hypot(x - a, z - b) < 12.0 for a, b in cov))
    for x, z in [q for q in AVENUE_TREES if near(*q)][:AVENUE_TREES_MAX]:
        n += 1
        kind = 'broad_c' if n % 8 == 0 else 'broad_a'
        sc = rr.uniform(0.9, 1.0)
        put(kind, x, z, height(x, z) - 0.05, scale=sc, rr=rr, tilt=0.02)
        add_tree(x, z, 1.25 * sc, False)
    return n


def bush_ok(x, z):
    h = height(x, z)
    return (not in_strip(x, z, 0.5) and open_lawn(x, z, h, 1.2, 1.6, 1.4, 0.5) and weights(x, z, h)[0] > 0.7
            and slope_at(x, z) < 0.7 and plot_gap(x, z) > 2.5)


def place_bush_groups(rr):
    """Low bushes only in small groups: at the edge of each wood, at a field's corner, beside each bridge."""
    anchors = []
    for g in TREE_GROUPS:
        a = math.atan2(ISL['cz'] - g['z'], ISL['cx'] - g['x']) + rr.uniform(-0.6, 0.6)   # the side toward the middle
        anchors.append((g['x'] + g['R'] * 1.05 * math.cos(a), g['z'] + g['R'] * 1.05 * math.sin(a)))
    for f in [g for g in GARDENS if g.get('farm')]:
        a_, b_ = f['L'] / 2 + 0.9, f['D'] / 2 + 0.9    # the field's corner
        anchors.append((f['x'] + a_ * f['cu'] - b_ * f['su'], f['z'] + a_ * f['su'] + b_ * f['cu']))
    for bp in BRIDGE_PLAN:
        anchors.append((bp['x'] + 3.5, bp['z'] + 1.5))
    n = 0
    for ax, az in anchors:
        want = rr.randint(4, 6)
        got = 0
        for _ in range(120):
            if got >= want or n >= BUSHES:
                break
            x, z = ax + rr.gauss(0, 1.1), az + rr.gauss(0, 0.8)
            if bush_ok(x, z):
                put(rr.choice(('bush_a', 'bush_b')), x, z, height(x, z) - 0.03, scale=rr.uniform(0.7, 1.1), rr=rr, tilt=0.1)
                OCC.append((x, z, 0.45))
                got += 1
                n += 1
    return n


def place_ledge_plants(rr):
    """The ledge between the two walls of a split: low shrubs every 2.5 to 4 with a few flowers between them."""
    nb = nf = 0
    for i, e in enumerate(LV_E):
        for q in EDGE_PLAN[i] if LEVELS else []:
            if q['kind'] != 'split':
                continue
            s = q['s0'] + LV_BLEND + rr.uniform(0.5, 1.5)
            while s < q['s1'] - LV_BLEND:
                k, t = e.seg_at(s)
                x, z = e.point(k, t)
                a, b = e.pts[k], e.pts[k + 1]
                vl = math.hypot(b[0] - a[0], b[1] - a[1]) or 1e-9
                nx, nz = (b[1] - a[1]) / vl, -(b[0] - a[0]) / vl
                wall, split, bank, ledge, off = edge_shape(i, s, x, z)
                if split > 0.9:
                    c = off + rr.uniform(-0.2, 0.2) * ledge
                    px, pz = x + nx * c, z + nz * c
                    if (path_dist(px, pz) > 1.4 and plot_gap(px, pz) > 1.5 and not in_strip(px, pz, 0.6)
                            and water_dist(px, pz) > 1.5 and road_gap(px, pz) > 1.0 and slope_at(px, pz) < 0.5):
                        if rr.random() < 0.6:
                            put(rr.choice(('bush_a', 'bush_b')), px, pz, height(px, pz) - 0.03, scale=rr.uniform(0.55, 0.8), rr=rr, tilt=0.08)
                            OCC.append((px, pz, 0.4))
                            nb += 1
                        for _ in range(rr.randint(2, 4)):
                            fx, fz = px + rr.uniform(-1.0, 1.0) * -nz, pz + rr.uniform(-1.0, 1.0) * nx
                            fx, fz = fx + nx * rr.uniform(-0.4, 0.4), fz + nz * rr.uniform(-0.4, 0.4)
                            put(rr.choice(('flowers_y', 'flowers_w', 'flowers_p')), fx, fz, height(fx, fz) - 0.02,
                                scale=rr.uniform(0.9, 1.2), rr=rr)
                            nf += 1
                s += rr.uniform(2.5, 4.0)
    return nb, nf


def place_clumps(rr):
    """At most 25 groups of tall grass, one kind leading in each (fresh green, or straw with seed heads), dense in
    the middle and thin at the edge: round the stony patches, at the woods' edges, by the water and the fields;
    pebbles at the stony patches' rims and a few tufts in their gaps."""
    def ok(x, z):
        return flower_ok(x, z) and not in_strip(x, z, 0.3) and weights(x, z, height(x, z))[0] > 0.6
    anchors = [(q['x'] + q['R'] * 1.1 * math.cos(q['seed']), q['z'] + q['R'] * 1.1 * math.sin(q['seed'])) for q in STONY[::2]]
    for g in TREE_GROUPS:
        a = rr.uniform(0, 2 * math.pi)
        anchors.append((g['x'] + g['R'] * 0.95 * math.cos(a), g['z'] + g['R'] * 0.95 * math.sin(a)))
    for i in range(20, MOUTH['i'] - 10, 25):
        x0, z0, level, half = RIVER[i]
        tx, tz = river_tangent(x0, z0)
        anchors.append((x0 + tz * (half + 1.6), z0 - tx * (half + 1.6)))
    n = groups = 0
    for k, (ax, az) in enumerate(anchors):
        if groups >= CLUMP_GROUPS:
            break
        lead = ('clump_seed', 'tuft_c')[k % 2]
        got = 0
        for _ in range(rr.randint(8, 14) * 3):
            if got >= 14:
                break
            x, z = ax + rr.gauss(0, 0.7), az + rr.gauss(0, 0.55)
            if ok(x, z):
                kind = lead if rr.random() < 0.75 else ('tuft_c' if lead == 'clump_seed' else 'clump_seed')
                sc = rr.uniform(0.85, 1.2) if kind == 'clump_seed' else rr.uniform(1.6, 2.2)
                put(kind, x, z, height(x, z) - 0.02, scale=sc, rr=rr, tilt=0.12)
                got += 1
        if got >= 5:
            groups += 1
        n += got
    pebbles = 0
    for q in STONY:                                     # an outcrop: two to four rocks of one mass, mostly underground
        a0 = rr.uniform(0, 2 * math.pi)
        for j in range(rr.randint(2, 4)):
            a, d = a0 + j * 2.1 + rr.uniform(-0.4, 0.4), q['R'] * (0.0 if j == 0 else rr.uniform(0.3, 0.6))
            x, z = q['x'] + d * math.cos(a), q['z'] + d * math.sin(a)
            if plot_gap(x, z) < 1.0 or path_dist(x, z) < 1.4 or water_dist(x, z) < 0.4:
                continue
            sc = min(1.0, q['R'] / 1.8) * (rr.uniform(0.6, 0.85) if j == 0 else rr.uniform(0.28, 0.5))
            put('boulder_a', x, z, height(x, z) - 0.42 * sc, scale=(sc, sc * rr.uniform(0.75, 1.0), sc * rr.uniform(0.75, 1.0)), rr=rr, tilt=0.3)
            pebbles += 1
        for j in range(rr.randint(5, 8)):
            a = rr.uniform(0, 2 * math.pi)
            d = q['R'] * rr.uniform(0.8, 1.1)
            x, z = q['x'] + d * math.cos(a), q['z'] + d * math.sin(a)
            if path_dist(x, z) < 1.0 or water_dist(x, z) < 0.3:
                continue
            sc = rr.uniform(0.1, 0.2)
            put('pebble_a', x, z, height(x, z) - 0.02, scale=(sc, sc * rr.uniform(0.7, 1.0), sc * 0.7), rr=rr, tilt=0.3)
            pebbles += 1
        for j in range(3):
            a, d = rr.uniform(0, 2 * math.pi), q['R'] * rr.uniform(0.2, 0.7)
            x, z = q['x'] + d * math.cos(a), q['z'] + d * math.sin(a)
            put('tuft_a', x, z, height(x, z) + 0.02, scale=rr.uniform(0.8, 1.1), rr=rr, tilt=0.1)
            n += 1
    print('CLUMPS %d groups, %d plants' % (groups, n))
    return n, pebbles


def path_half(x, z, seed):
    """Half width of a cobble path: two noise octaves so its edge bites in and bulges out (about 1.7 wide)."""
    return PATH_W / 2 * (0.9 + 0.12 * n2(x * 0.8, z * 0.8, seed) + 0.08 * n2(x * 2.7, z * 2.7, seed + 9.0))


def covered(x, z, r):
    """True on another road's drawn ribbon (a fork's trunk is drawn by its carrier only)."""
    for n in PATH_CELLS.get((int(math.floor(x / PATH_CELL)), int(math.floor(z / PATH_CELL))), ()):
        q = SEG_RUN[n]
        if q == r or not SEG_DRAWN[n]:
            continue
        ax, az, bx, bz = SEGS[n]
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / l2))
        if math.hypot(x - ax - t * vx, z - az - t * vz) < RUN_HALF[q] - 0.05:
            return True
    return False


def place_kerbs(rr):
    """The lanes' uneven edge: small stones along both sides, with worn grass between them; a ring of stones round
    the outer edge of every apron. (The avenue has a dressed kerb in the woodwork.)"""
    n = 0
    for r in range(len(PATHS)):
        if is_avenue(r):
            continue
        pts = run_pts(r, 0.8)
        for i, (ax, az) in enumerate(pts[:-1]):
            bx, bz = pts[i + 1]
            tl = math.hypot(bx - ax, bz - az)
            if tl < 1e-6:
                continue
            tx, tz = (bx - ax) / tl, (bz - az) / tl
            for side, seed in ((1, 1.3 + r), (-1, 7.1 + r)):
                if rr.random() < 0.18:
                    continue
                off = path_half(ax, az, seed) + rr.uniform(0.02, 0.14)
                x, z = ax - tz * side * off, az + tx * side * off
                if (on_apron(x, z, -0.05) or in_bridge(x, z, 0.4) or water_dist(x, z) < 0.35 or shore_off(x, z) > -2.3 or plot_gap(x, z) < 0.1
                        or covered(x, z, r)):
                    continue
                s = rr.uniform(0.09, 0.15)
                put('pebble_a', x, z, height(x, z) - 0.02, scale=(s, s * rr.uniform(0.7, 1.0), s * 0.75), rr=rr, tilt=0.3)
                n += 1
                if rr.random() < 0.3:                   # worn grass between the edge stones
                    g = off - rr.uniform(0.05, 0.2)
                    gx, gz = ax - tz * side * g + tx * 0.25, az + tx * side * g + tz * 0.25
                    put('tuft_a', gx, gz, height(gx, gz) + COBBLE_UP - 0.03, scale=rr.uniform(0.5, 0.75), rr=rr, tilt=0.1)
    for key, p in PLOTS.items():
        if key in MEADOW_PLOTS:
            continue
        steps = int(2 * math.pi * (p['r'] + 1.0) / 0.6)
        for k in range(steps):
            th = 2 * math.pi * (k + rr.uniform(-0.15, 0.15)) / steps
            rad = p['r'] + apron_w(key, th) + 0.06
            x, z = p['x'] + rad * math.cos(th), p['z'] + rad * math.sin(th)
            if path_dist(x, z) < 1.0 or shore_off(x, z) > -2.3 or water_dist(x, z) < 0.5 or pier_gap(x, z) < 0.3 or cove_k(x, z) > 0.1:
                continue
            s = rr.uniform(0.13, 0.17)
            put('pebble_a', x, z, height(x, z) - 0.02, scale=(s, s * rr.uniform(0.8, 1.0), s * 0.8), rr=rr, tilt=0.15)
            n += 1
    return n


def flower_ok(x, z):
    gap = min([pier_gap(x, z)] + [math.hypot(x - p['x'], z - p['z']) - p['r'] for k, p in PLOTS.items() if k not in MEADOW_PLOTS])
    if path_dist(x, z) < 1.25 or gap < 0.7 or water_dist(x, z) < 0.6 or in_garden(x, z, 0.3) or not occ_free(x, z, 0.35) or trail_dist(x, z) < 0.6:
        return False
    return shore_off(x, z) < -2.6 and walk_dist(x, z) >= 1.05 and not on_apron(x, z, 0.3)


CLOUD_DRIFTS = 42


def place_flowers(rr):
    """Drifts of one colour in the meadows, and flower beds in arcs round the town plots: three colours."""
    colours = ('flowers_y', 'flowers_w', 'flowers_p')
    n = patches = tries = 0
    while patches < FLOWER_PATCHES and tries < 9000:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.0, 1.0) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.0, 1.0) * ISL['rz']
        h = height(x, z)
        if shore_off(x, z) > -3.5 or h > 5.0 or forest(x, z) > 0.35 or rr.random() > 0.35 + 0.65 * town_k(x, z):
            continue
        if not flower_ok(x, z) or weights(x, z, h)[0] < 0.9:
            continue
        kind = colours[patches % 3]
        patches += 1
        rad = rr.uniform(1.6, 2.4)
        for k in range(rr.randint(35, 50)):
            fx, fz = x + rr.gauss(0, rad * 0.55), z + rr.gauss(0, rad * 0.4)
            if flower_ok(fx, fz):
                put(kind, fx, fz, height(fx, fz) - 0.02, scale=rr.uniform(0.9, 1.35), rr=rr, tilt=0.08)
                n += 1
    if CLOUD:                                           # Cloud Hill: small drifts, mostly white, all over its slope
        drifts = tries = 0
        while drifts < CLOUD_DRIFTS and tries < 4000:
            tries += 1
            x, z = CLOUD['x'] + rr.uniform(-0.95, 0.95) * CLOUD['rx'], CLOUD['z'] + rr.uniform(-0.2, 1.1) * CLOUD['rz']
            if not flower_ok(x, z) or weights(x, z, height(x, z))[0] < 0.9 or slope_at(x, z) > 0.9 or water_dist(x, z) < 4.0:
                continue
            kind = ('flowers_w', 'flowers_w', 'flowers_y', 'flowers_w', 'flowers_p')[drifts % 5]
            drifts += 1
            rad = rr.uniform(0.8, 1.7)
            for k in range(rr.randint(12, 22)):
                fx, fz = x + rr.gauss(0, rad * 0.6), z + rr.gauss(0, rad * 0.4)
                if flower_ok(fx, fz):
                    put(kind, fx, fz, height(fx, fz) - 0.02, scale=rr.uniform(1.0, 1.5), rr=rr, tilt=0.08)
                    n += 1
    beds = 0
    for key in TOWN:
        p = PLOTS[key]
        for arc in range(8):
            th0 = arc * math.pi / 4
            if n2(math.cos(th0) * 2.0, math.sin(th0) * 2.0, 91.0 + len(key)) < -0.15:
                continue
            kind = colours[(arc + len(key)) % 3]
            th = th0
            while th < th0 + math.pi / 4 - 0.05:
                rad = p['r'] + max(apron_w(key, th) + 0.45, WALK_RING + 1.1) + rr.uniform(-0.06, 0.06)
                x, z = p['x'] + rad * math.cos(th), p['z'] + rad * math.sin(th)
                if flower_ok(x, z):
                    put(kind, x, z, height(x, z) - 0.02, scale=rr.uniform(1.0, 1.3), rr=rr, tilt=0.06)
                    beds += 1
                th += 0.3 / rad
    return n, patches, beds


def place_crops(rr):
    n = 0
    for gi, g in enumerate(GARDENS):
        if g.get('farm') or g.get('orchard'):
            continue
        rows = int((g['D'] - 0.6) / 0.55) + 1
        for j in range(rows):
            b = -g['D'] / 2 + 0.3 + j * (g['D'] - 0.6) / max(rows - 1, 1)
            kind = ('crop_a', 'crop_b')[(gi + j // 2) % 2]
            a = -g['L'] / 2 + 0.95
            while a <= g['L'] / 2 - 0.9:
                x = g['x'] + a * g['cu'] - b * g['su']
                z = g['z'] + a * g['su'] + b * g['cu']
                put(kind, x, z, height(x, z) - 0.02, yaw=math.atan2(-g['su'], g['cu']), scale=rr.uniform(0.95, 1.05), rr=rr)
                n += 1
                a += 1.25
    return n


def place_water_plants(rr):
    """Lily pads on the pond, reeds in clumps at its edge and along the river banks."""
    lil = reeds = 0
    while lil < LILIES:
        a, d = rr.uniform(0, 2 * math.pi), POND['r'] * math.sqrt(rr.uniform(0.08, 0.6))
        put('lily', POND['x'] + d * math.cos(a), POND['z'] + d * math.sin(a), POND_LEVEL + 0.006, scale=rr.uniform(0.8, 1.35), rr=rr)
        lil += 1
    for c in range(6):
        a0 = c * math.pi / 3 + rr.uniform(-0.3, 0.3)
        for k in range(rr.randint(5, 8)):
            a, d = a0 + rr.uniform(-0.22, 0.22), POND['r'] - rr.uniform(0.15, 0.45)
            x, z = POND['x'] + d * math.cos(a), POND['z'] + d * math.sin(a)
            put('tuft_c', x, z, height(x, z) - 0.02, scale=rr.uniform(2.4, 3.4), rr=rr, tilt=0.12)
            reeds += 1
    tries = 0
    while reeds < RIVER_REEDS + 36 and tries < 6000:
        tries += 1
        i = rr.randrange(4, len(RIVER) - 4)
        x0, z0, level, half = RIVER[i]
        if level <= SEA + 0.3 or any(math.hypot(x0 - s[0], z0 - s[1]) < 2.0 for s in STEPPING) or in_bridge(x0, z0, 3.0) or not occ_free(x0, z0, 1.5):
            continue
        tx, tz = river_tangent(x0, z0)
        side = rr.choice((-1, 1))
        for k in range(rr.randint(3, 6)):
            off = half + rr.uniform(0.15, 0.8)
            along = rr.uniform(-0.6, 0.6)
            x, z = x0 + tx * along - tz * side * off, z0 + tz * along + tx * side * off
            if water_dist(x, z) < 0.05 or path_dist(x, z) < 1.6 or walk_dist(x, z) < 1.1 or site_gap(x, z) < 0.6:
                continue
            put('tuft_c', x, z, height(x, z) - 0.02, scale=rr.uniform(2.2, 3.2), rr=rr, tilt=0.12)
            reeds += 1
    return lil, reeds


def place_bank_stones(rr):
    """Small stones on the grass lips of both banks (natural, not dressed), off the bridges, sills and the mouth."""
    n = 0
    for i in range(6, MOUTH['i'] - 8, 3):
        x0, z0, level, half = RIVER[i]
        if in_bridge(x0, z0, 2.5) or any(abs(i - j) < 4 for j in SILLS) or rr.random() < 0.35 or n >= BANK_STONES:
            continue
        tx, tz = river_tangent(x0, z0)
        side = rr.choice((-1, 1))
        off = half + rr.uniform(0.1, 0.4)
        x, z = x0 - tz * side * off, z0 + tx * side * off
        if path_dist(x, z) < 1.4 or walk_dist(x, z) < 1.1 or site_gap(x, z) < 0.6 or not occ_free(x, z, 0.4):
            continue
        s = rr.uniform(0.2, 0.34)
        put('boulder_a', x, z, height(x, z) - 0.1, scale=(s, s * rr.uniform(0.8, 1.0), s * 0.8), rr=rr, tilt=0.25)
        n += 1
    return n


def place_cliff_feet(rr):
    """Where a rock face meets the grass: fallen rocks half sunk at its foot with grass between them, and tufts along
    its lip, so the face grows out of the land on both sides."""
    n = 0

    def ok(x, z):
        return (plot_gap(x, z) > 1.2 and path_dist(x, z) > 1.5 and walk_dist(x, z) > 1.2 and water_dist(x, z) > 0.4 and trail_dist(x, z) > 0.8
                and stair_gap(x, z) > 1.0 and occ_free(x, z, 0.3) and not in_garden(x, z, 0.5) and not in_bridge(x, z, 0.6))
    spots = []
    for x0 in range(int(ISL['cx'] - ISL['rx']), int(ISL['cx'] + ISL['rx'])):
        for z0 in range(int(ISL['cz'] - ISL['rz']), int(ISL['cz'] + ISL['rz'])):
            x, z = x0 + rr.random(), z0 + rr.random()
            if shore_off(x, z) > -3.5 or built_k(x, z) > 0 or slope_at(x, z) > 0.45:
                continue
            e, gx, gz = 1.1, 0.0, 0.0                    # uphill within 1.1, and how steep it gets there
            h = height(x, z)
            up = max(((height(x + e * math.cos(a), z + e * math.sin(a)) - h, a) for a in [k * math.pi / 4 for k in range(8)]))
            dn = min(((height(x + e * math.cos(a), z + e * math.sin(a)) - h, a) for a in [k * math.pi / 4 for k in range(8)]))
            if up[0] > 0.9 and ok(x, z):
                spots.append(('foot', x, z, h))
            elif dn[0] < -0.9 and ok(x, z):
                spots.append(('lip', x, z, h))
    rr.shuffle(spots)
    feet = 0
    for kind, x, z, h in spots:
        if kind == 'foot' and feet < CLIFF_FEET:
            feet += 1
            for j in range(rr.randint(1, 3)):
                sc = rr.uniform(0.45, 0.8) if j == 0 else rr.uniform(0.18, 0.36)
                a, d = rr.uniform(0, 2 * math.pi), 0.0 if j == 0 else rr.uniform(0.5, 0.95)
                px, pz = x + d * math.cos(a), z + d * math.sin(a)
                put('boulder_a', px, pz, height(px, pz) - 0.38 * sc, scale=(sc, sc * rr.uniform(0.75, 1.0), sc * rr.uniform(0.7, 1.0)), rr=rr, tilt=0.35)
                n += 1
        for j in range(2 if kind == 'foot' else 1):
            px, pz = x + rr.uniform(-0.6, 0.6), z + rr.uniform(-0.6, 0.6)
            if slope_at(px, pz) < 0.9 and rr.random() < 0.6:
                put('tuft_a' if rr.random() < 0.6 else 'tuft_c', px, pz, height(px, pz) - 0.02, scale=rr.uniform(0.9, 1.6), rr=rr, tilt=0.15)
                n += 1
    print('CLIFF_FEET %d rocks and tufts at %d feet of %d spots' % (n, feet, len(spots)))
    return n


CLIFF_FEET = 110


def place_bridge_ends(rr):
    """Half-sunk rocks and tufts at the four corners of every bridge, so its stone rises out of the bank."""
    n = 0
    for bp in BRIDGE_PLAN:
        side = {'arch': 1.75, 'suspension': 2.0}.get(bp['kind'], 1.75)
        for sgn in (-1, 1):
            for sb in (-1, 1):
                for j in range(7):
                    a, b = sgn * (bp['half'] + rr.uniform(-0.9, 1.3)), sb * (side + rr.uniform(0.25, 1.1))
                    x, z = bp['x'] + bp['tx'] * a - bp['tz'] * b, bp['z'] + bp['tz'] * a + bp['tx'] * b
                    if plot_gap(x, z) < 1.1 or road_gap(x, z) < 0.35 or water_dist(x, z) < 0.15 or stair_gap(x, z) < 0.9 or slope_at(x, z) > 1.6:
                        continue
                    if j < 3:
                        sc = rr.uniform(0.3, 0.55) if j == 0 else rr.uniform(0.16, 0.3)
                        put('boulder_a', x, z, height(x, z) - 0.35 * sc, scale=(sc, sc * rr.uniform(0.75, 1.0), sc * rr.uniform(0.75, 1.0)), rr=rr, tilt=0.3)
                    else:
                        put(('tuft_a', 'tuft_c', 'tuft_a', 'flowers_w')[j - 3], x, z, height(x, z) - 0.02, scale=rr.uniform(1.0, 1.5), rr=rr)
                    n += 1
    return n


def place_meadow_slabs(rr):
    """Where the road ends at the meadow of Cloud Hill, flat stones in the grass lead on, round the monsters' plot, to
    the first of the floating steps (layout `cloudHill`)."""
    steps = (LAYOUT.get('cloudHill') or {}).get('steps')
    if not steps:
        return 0
    p = PLOTS['gas']
    ax, az = min((e for run in PATHS for e in (run[0], run[-1])), key=lambda e: math.hypot(e[0] - p['x'], e[1] - p['z']))
    bx, bz = steps[0][0], steps[0][2]
    mx, mz = p['x'] + p['r'] + 1.6, (az + bz) / 2 + 0.6
    n = 0
    for k in range(1, 6):
        t = k / 5.4
        x = (1 - t) ** 2 * ax + 2 * t * (1 - t) * mx + t * t * bx + rr.uniform(-0.12, 0.12)
        z = (1 - t) ** 2 * az + 2 * t * (1 - t) * mz + t * t * bz + rr.uniform(-0.08, 0.08)
        if math.hypot(x - p['x'], z - p['z']) < p['r'] + 0.45:
            continue
        s = rr.uniform(2.2, 2.7)
        put('cobble_b', x, z, height(x, z) - 0.03, scale=(s, s * rr.uniform(0.75, 0.95), 1.8), rr=rr)
        n += 1
    print('MEADOW_SLABS', n, 'from (%.1f, %.1f)' % (ax, az))
    return n


def place_stones(rr):
    """Stepping stones across the river (standing on its bed), moss on the shore's top course and the pond rim."""
    n = 0
    for x, z, level, s in STEPPING:
        bed = height(x, z) - 0.05
        top = level + 0.07
        put('cobble_b', x, z, bed, scale=(s, s * rr.uniform(0.8, 0.95), (top - bed) / 0.07), rr=rr)
        n += 1
    n += place_meadow_slabs(rr)
    moss = 0
    for (x, z, y) in SHORE_TOPS:
        if rr.random() < 0.4 and not in_strip(x, z, -9.0):
            s = rr.uniform(0.25, 0.42)
            put('moss_a', x + rr.uniform(-0.25, 0.25), z + rr.uniform(-0.25, 0.25), y - 0.1, scale=(s * 1.5, s * 1.1, s), rr=rr)
            moss += 1
    return n, moss


def build_scatter():
    rr = random.Random(560)
    n = dict(
        avenue=place_avenues(rr),
        trees=plant_groups(random.Random(513)),
        bushes=place_bush_groups(random.Random(502)),
        tufts=scatter(('tuft_a', 'tuft_c'), TUFTS, 503, want_tuft, 0.9, 1.5, tilt=0.15),
        footBoulders=scatter(('boulder_a',), FOOT_BOULDERS, 511, want_foot_boulder, 0.9, 1.5, sink=0.2, tilt=0.2),
    )
    if LEVELS:
        n['cliffFeet'] = place_cliff_feet(random.Random(523))
        n['bridgeEnds'] = place_bridge_ends(random.Random(524))
    n['ledgeShrubs'], n['ledgeFlowers'] = place_ledge_plants(random.Random(519))
    n['clumps'], n['stonyPebbles'] = place_clumps(random.Random(517))
    n['kerbs'] = place_kerbs(rr)
    n['flowers'], n['flowerPatches'], n['flowerBeds'] = place_flowers(rr)
    n['lilies'], n['reeds'] = place_water_plants(rr)
    n['bankStones'] = place_bank_stones(rr)
    n['steppingStones'], n['moss'] = place_stones(rr)
    print('SCATTER placed %s' % json.dumps(n))
    return n


def export_scatter(path):
    """One node per kind with at least 2 copies, each kind one material, instance order shuffled."""
    two_sided, kinds, objs = set(), {}, []
    srng = random.Random(20261213)
    copies = {kind: [o for o in C.INST_OBJS if o.parent == P['root']] for kind, P in C.INST.items()}
    for kind in sorted(C.INST):
        P = C.INST[kind]
        kids = copies[kind]
        if len(kids) < 2:                           # unused kinds of the home island (cobbles, moss) and stray ones
            for o in kids + [P['root']]:
                bpy.data.objects.remove(o)
            continue
        C.outward_check(kind, P['mesh'])
        C.remap_mesh(P['mesh'], C.FLOWER_REMAP if kind.startswith('flowers') else C.REMAP['scatter'], two_sided)
        if len(P['mesh'].materials) != 1:
            raise RuntimeError('scatter kind %s has %d materials' % (kind, len(P['mesh'].materials)))
        srng.shuffle(kids)
        name = kind.replace('_', '-')
        P['root'].name = name
        for i, o in enumerate(kids):
            o.name = '%s-i%05d' % (name, i)
        kinds[name] = dict(count=len(kids), tris=P['tris'])
        objs += [P['root']] + kids
    if len(kinds) > KINDS_MAX:
        raise RuntimeError('%d scatter kinds, at most %d' % (len(kinds), KINDS_MAX))
    C.set_sides(two_sided)
    C.export_selected(path, objs)
    stats = C.check_file(path, two_sided)
    return kinds, stats


WATER_DEEP, WATER_SHALLOW, WATER_FOAM = (0.1, 0.3, 0.38), (0.2, 0.44, 0.47), (0.8, 0.88, 0.88)
FOAM_AT = []            # (x, z, radius): white water round stepping stones and the mill wheel


def water_col(x, z, edge):
    """Colour of the river or pond at (x, z): shallow toward its edge (edge 0..1), foam near FOAM_AT and the pool."""
    c = mix3(WATER_DEEP, WATER_SHALLOW, edge)
    foam = 0.0
    for fx, fz, fr in FOAM_AT:
        foam = max(foam, 1.0 - smoothstep(0.3 * fr, fr, math.hypot(x - fx, z - fz)))
    return mix3(c, WATER_FOAM, 0.85 * foam)


# A fall's curtain: (part of the way from the lip to the pool, part of the drop, lift): over the lip, then down
CURTAIN = [(0.04, 0.0, 0.03), (0.12, 0.0, 0.1), (0.2, 0.03, 0.12), (0.27, 0.1, 0.08), (0.33, 0.24, 0.0), (0.39, 0.45, 0.0),
           (0.46, 0.7, 0.0), (0.54, 0.92, 0.0), (0.62, 1.0, 0.06)]
FALL_V = 5.0            # v on a fall's face grows this many times faster than the distance (the game moves it 0.6 a second)
STILL_U = 2.0           # still water (the pond, the outlet's foam): u outside 0..1, which the game does not move


def build_water():
    """The water, one mesh and one material, coloured per vertex: the river ribbon at its surface level from the
    source to where it meets the sea, the pond, the plunge pool at the source and the waterfall above it."""
    verts, cols, faces, uvs = [], [], [], []
    n = len(RIVER)
    across = (-1.0, -0.45, 0.45, 1.0)
    # The river's rows: (x, z, surface, half width, across x, across z, white); a fall adds its curtain's rows
    # between the sample above it and the first of its pool.
    falls = {k - 1 for k, _ in FALL_AT} if LEVELS else set()
    rows = []
    for i, (x, z, level, half) in enumerate(RIVER):
        # The shoreline: the water mesh stops before its surface comes down to the sea's level. From there the bed
        # lies under the sea plane, which fills it, so no river surface lies on (or just under) the open sea.
        if i > 2 and (level <= SEA + 0.02 or height_dry(x, z) <= SEA + 0.05):
            break
        ax, az = RIVER[max(i - 1, 0)][:2]
        bx, bz = RIVER[min(i + 1, n - 1)][:2]
        tl = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / tl, (bx - ax) / tl
        if i in falls and i and i + 1 < n:
            # the curtain from the lip (sample i - 1) over sample i to the pool (sample i + 1): the water bends over
            # the lip, a little raised, then falls and curves out; white from the lip to the pool
            px, pz, top, phalf = RIVER[i - 1]
            qx, qz = RIVER[i + 1][:2]
            L = math.hypot(qx - px, qz - pz)
            dx, dz = (qx - px) / L, (qz - pz) / L
            drop = top - level
            for a, f, lift in CURTAIN:
                rows.append((px + dx * a * L, pz + dz * a * L, top - drop * f + lift, phalf * (0.95 + 0.1 * f), nx, nz, 1.0))
            continue
        rows.append((x, z, level, half, nx, nz, 0.0))
    v_along = 0.0
    for j, (x, z, level, half, nx, nz, white) in enumerate(rows):
        if j:
            px, pz, pl = rows[j - 1][:3]
            step = math.sqrt((x - px) ** 2 + (z - pz) ** 2 + (level - pl) ** 2)
            v_along += step * (FALL_V if white or rows[j - 1][6] else 1.0)   # down the face on a fall, FALL_V times faster
        for u in across:
            px, pz = x + nx * u * half, z + nz * u * half
            verts.append((px, -pz, level))
            c = water_col(px, pz, abs(u) ** 2)
            if white:
                c = mix3(c, (0.95, 0.97, 0.97), 0.75 + 0.2 * math.sin(7.0 * u + j))
            cols.append(c)
            uvs.append(((u + 1.0) / 2.0, v_along))
        if j:
            a = 4 * (j - 1)
            for k in range(3):
                faces.append((a + k, a + k + 1, a + k + 5, a + k + 4))

    # below the outlet's sill: white water spreading on the sea, just above its plane
    a0 = len(verts)
    foam_y = max(SEA + 0.01, min(SEA + 0.03, rows[-1][2] - 0.003))   # never above the river's last row
    for j, a in enumerate((0.55, 1.15, 1.8, 2.5)):
        w = MOUTH['half'] + 0.15 + 0.35 * j
        for u in across:
            px = MOUTH['x'] + MOUTH['tx'] * a - MOUTH['tz'] * u * w
            pz = MOUTH['z'] + MOUTH['tz'] * a + MOUTH['tx'] * u * w
            verts.append((px, -pz, foam_y))
            cols.append(mix3(WATER_FOAM, WATER_SHALLOW, 0.25 + 0.25 * j + 0.3 * abs(u)))
        if j:
            b = a0 + 4 * (j - 1)
            for k in range(3):
                faces.append((b + k, b + k + 1, b + k + 5, b + k + 4))

    def disc(cx, cz, level, rad_of, rings, seg, edge_of):
        c0 = len(verts)
        verts.append((cx, -cz, level))
        cols.append(water_col(cx, cz, 0.0))
        for j, f in enumerate(rings):
            for k in range(seg):
                a = 2 * math.pi * k / seg
                rr = rad_of(a) * f
                px, pz = cx + rr * math.cos(a), cz + rr * math.sin(a)
                verts.append((px, -pz, level))
                cols.append(water_col(px, pz, edge_of(f)))
        for k in range(seg):
            faces.append((c0, c0 + 1 + (k + 1) % seg, c0 + 1 + k))
        for j in range(len(rings) - 1):
            for k in range(seg):
                a, b = c0 + 1 + j * seg + k, c0 + 1 + j * seg + (k + 1) % seg
                faces.append((a, b, b + seg, a + seg))

    disc(POND['x'], POND['z'], POND_LEVEL, lambda a: POND['r'] * (1.0 + 0.06 * math.sin(3 * a + 1.0)), (0.6, 1.0), 28, lambda f: f * f)
    # the waterfall: a ribbon down the groove in the rock face above the source, its last row on the river's first
    ux, uz = POOL['ux'], POOL['uz']
    while len(uvs) < len(verts):                 # the outlet's foam and the pond: u = 2, which the game keeps still
        vx, vy, _ = verts[len(uvs)]
        uvs.append((STILL_U, vy * 0.25))
    f0 = len(verts)
    top = FALL_RUN + FALL_NOTCH
    rows_a = [top - k * 0.08 for k in range(int((top - 0.25) / 0.08) + 1)] + [0.0]
    rx, rz = RIVER[1][0] - RIVER[0][0], RIVER[1][1] - RIVER[0][1]
    rl = math.hypot(rx, rz)
    rdx, rdz = rz / rl, -rx / rl                 # the river's first row, across, in the same sense as the fall's
    for j, a in enumerate(rows_a):
        t = 1.0 - smoothstep(0.0, 0.6, a)        # 0 on the face, 1 where the fall meets the river
        dx, dz = lerp(-uz, rdx, t), lerp(ux, rdz, t)
        dl = math.hypot(dx, dz)
        dx, dz = dx / dl, dz / dl
        w = lerp(FALL_HALF * 0.92 * lerp(0.85, 1.0, 1.0 - a / top), RIVER[0][3], t)
        slope = abs(fall_stair(a + 0.05) - fall_stair(a - 0.05)) / 0.1 if a > 0 else 0.0
        white = smoothstep(0.8, 3.0, slope)       # the drops white, the ledges pale blue
        for k, u in enumerate((-1.0, -0.45, 0.45, 1.0)):
            px, pz = POOL['sx'] + ux * a + dx * u * w, POOL['sz'] + uz * a + dz * u * w
            y = POOL['slevel'] if a == 0.0 else fall_stair(a) + 0.04
            verts.append((px, -pz, y))
            uvs.append(((u + 1.0) / 2.0, -FALL_V * (a + y - POOL['slevel'])))   # v grows down the face, 0 where it meets the river
            streak = 0.5 + 0.5 * math.sin(k * 2.1 + j * 0.6 + 1.0)
            base = mix3((0.42, 0.62, 0.68), (0.95, 0.97, 0.97), lerp(0.35, 0.8, streak) * (1.0 - 0.25 * abs(u)))
            cols.append(mix3(base, (0.97, 0.98, 0.98), white))
        if j:
            b = f0 + 4 * (j - 1)
            for k in range(3):
                faces.append((b + k, b + k + 1, b + k + 5, b + k + 4))
    me = bpy.data.meshes.new('water')
    me.from_pydata(verts, [], faces)
    me.update()
    flip_up(me)
    while len(uvs) < len(verts):
        vx, vy, _ = verts[len(uvs)]
        uvs.append((STILL_U, vy * 0.25))
    if any(p.normal.z < 0 for p in me.polygons):
        raise RuntimeError('a water face points down')
    me.uv_layers.new(name='UVMap')
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    uvl = me.uv_layers['UVMap'].data              # after every layer exists: a new layer moves the old ones' data
    col = me.color_attributes['Col']
    for lp in me.loops:
        col.data[lp.index].color = (*cols[lp.vertex_index], 1.0)
        u, v = uvs[lp.vertex_index]
        uvl[lp.index].uv = (u, 1.0 - v)          # the glTF export flips v: in the file v grows downstream, as the game's flow.ts reads it
    me.shade_smooth()
    mat = bpy.data.materials.new('water')
    mat.use_backface_culling = True
    me.materials.append(mat)
    o = bpy.data.objects.new('water', me)
    bpy.context.collection.objects.link(o)
    return o


def river_tangent(x, z):
    bi, _ = river_near(x, z)
    if bi < 0:
        bi = min(range(len(RIVER)), key=lambda i: (RIVER[i][0] - x) ** 2 + (RIVER[i][1] - z) ** 2)
    a, b = RIVER[max(bi - 1, 0)], RIVER[min(bi + 1, len(RIVER) - 1)]
    tl = math.hypot(b[0] - a[0], b[1] - a[1])
    return (b[0] - a[0]) / tl, (b[1] - a[1]) / tl


def crossings():
    """Where a path crosses the river: (x, z, tangent x, tangent z, path index), one per crossing."""
    out = []
    for r, run in enumerate(PATHS):
        pts = C.resample(run, 0.25)
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            if river_at(ax, az)[0] < 0.3 and all(math.hypot(ax - c[0], az - c[1]) > 5.0 for c in out):
                tl = math.hypot(bx - ax, bz - az)
                out.append((ax, az, (bx - ax) / tl, (bz - az) / tl, r))
    return out


def plan_bridges():
    """Each crossing's bridge: where, along which way, how long (it follows the angle at which the path meets the
    river) and the deck's two end heights on the undug ground."""
    out = []
    for x, z, tx, tz, r in crossings():
        rx, rz = river_tangent(x, z)
        sin_a = max(0.5, abs(tx * rz - tz * rx))
        half = round((bank_of(river_at(x, z)[2]) + 0.4) / sin_a, 2)
        e0 = height(x - tx * half, z - tz * half) + 0.05
        e1 = height(x + tx * half, z + tz * half) + 0.05
        if LEVELS:
            # Round 5: the bridge crosses level at the road's height, from rim to rim of a gorge
            deck = max(road_h(x - tx * a, z - tz * a, -99.0) for a in (-half - 1.0, half + 1.0))
            reach = []
            for sg in (-1.0, 1.0):
                a = half * 0.6
                while a < 12.0 and height(x + sg * tx * a, z + sg * tz * a) < deck - 0.15:
                    a += 0.1
                reach.append(a)
            if deck - river_at(x, z)[1] > 2.0:
                half = round(max(half, max(reach) + 0.35), 2)
                e0 = e1 = deck + 0.05
            print('BRIDGE PLAN at (%.1f, %.1f) deck %.2f reach %s half %.2f' % (x, z, deck, [round(v, 1) for v in reach], half))
        a, b = PATH_ENDS[r]
        kinds = LAYOUT.get('bridges', {})
        kind = kinds.get('%s-%s' % (a, b)) or kinds.get('%s-%s' % (b, a))
        if kind not in RP.KINDS:
            raise RuntimeError('no bridge kind for the path %s-%s in the layout (got %r)' % (a, b, kind))
        bp = dict(x=x, z=z, tx=tx, tz=tz, half=half, e0=e0, e1=e1, path=r, kind=kind, reach=RP.KINDS[kind]['reach'])
        if LEVELS:                                  # Round 5: 2.0 or more over the water builds road_parts' gorge version
            bp['depth'] = round(e0 - river_at(x, z)[1], 3)
        bp['top'] = RP.deck_top(kind, bp)
        out.append(bp)
    return out


SILLS[:] = plan_sills()
BRIDGE_PLAN[:] = plan_bridges()
BRIDGE_DECKS = []       # (x, z, tangent x, tangent z, half length, deck height along the bridge), one per bridge
BRIDGES = dict(count=0, planks=0, posts=0, piles=0, footings=0, rise=0.0, endGap=0.0, overWater=1e9, clearWidth=0.0, at=[])

ENV = None              # what road_parts needs of this recipe (make_env, once the plants' kinds exist)


def make_env():
    def put_copy(kind, x, z, y, yaw, scale):
        put(kind, x, z, y, yaw=yaw, scale=scale)
        if kind.startswith('broad'):
            add_tree(x, z, 1.25 * scale, False)
    return types.SimpleNamespace(C=C, G=G, height=height, river_at=river_at, glows=GLOWS, put=put_copy,
                                 free=lambda x, z: (plot_gap(x, z) > 0.35 and road_gap(x, z) > 0.12 and water_dist(x, z) > 0.5 and stair_gap(x, z) > 0.8))


def build_bridge(n, bp):
    """The crossing's bridge from road_parts, of the kind the layout names for its path."""
    out = RP.build_bridge(bp['kind'], n, bp, ENV)
    rec = out['record']
    top = out['top']
    BRIDGE_DECKS.append((bp['x'], bp['z'], bp['tx'], bp['tz'], bp['half'], top, out['clear']))
    BRIDGES['count'] += 1
    BRIDGES['at'].append(rec['at'])
    for k in ('planks', 'posts', 'piles', 'footings'):
        BRIDGES[k] += rec.get(k, 0)
    BRIDGES['clearWidth'] = round(min(BRIDGES['clearWidth'] or 9.0, rec['clearWidth']), 3)
    BRIDGES['rise'] = round(min(BRIDGES['rise'] or 9.0, rec['rise']), 3)
    BRIDGES['endGap'] = round(max(BRIDGES['endGap'], rec['endGap']), 3)
    BRIDGES['overWater'] = round(min(BRIDGES['overWater'], rec['overWater']), 3)
    BRIDGES.setdefault('kinds', []).append(bp['kind'])
    OCC.append((bp['x'], bp['z'], 0.6))


def deck_at(x, z):
    """Height of a bridge deck over (x, z) (within its planks' width), or None."""
    for bx, bz, tx, tz, half, top, clear in BRIDGE_DECKS:
        a, b = (x - bx) * tx + (z - bz) * tz, -(x - bx) * tz + (z - bz) * tx
        if abs(a) <= half and abs(b) < clear / 2:
            return top(a), abs(b)
    return None


# ---------------------------------------------------------------- the walking route
WALK = dict(points=[], offPath=0.0, onDeck=0.0, decks=0, length=0.0, closeGap=0.0)
WALK_STEP = 1.0
WALK_RING = 0.6         # the route goes round a plot this far outside its rim (on its cobbled apron)
WALK_LANE = 0.45        # a path walked both ways: each way keeps this far to its own side
# The plots in the order the route visits them: east over the codex bridge, out to the workshop and back, west over
# the spring bridge, up to the gas hill and back, round by the noble cave, the forge, the dock and the town, east
# over the market bridge, and home over the codex bridge (walked both ways, each way on its own side).
WALK_PLOTS = ['breeding', 'codex', 'halogen', 'quarry', 'workshop', 'quarry', 'spring', 'gas', 'spring', 'crystal', 'noble',
              'crystal', 'metal', 'dock', 'extractor', 'market', 'halogen', 'codex']
WALK_XZ = []
WALK_CELLS = {}


def run_between(a, b):
    for r, (s, e) in enumerate(PATH_ENDS):
        if (s, e) == (a, b):
            return list(PATHS[r])
        if (s, e) == (b, a):
            return list(reversed(PATHS[r]))
    raise RuntimeError('no path from %s to %s' % (a, b))


def offset_run(pts, lane):
    if not lane:
        return pts
    out = []
    for i, (x, z) in enumerate(pts):
        ax, az = pts[max(i - 1, 0)]
        bx, bz = pts[min(i + 1, len(pts) - 1)]
        tl = math.hypot(bx - ax, bz - az)
        out.append((x - (bz - az) / tl * lane, z + (bx - ax) / tl * lane))
    return out


def plan_walk_xz():
    """The route's ground track (x, z) about every 1 unit: along the paths, round each plot's rim instead of across
    it. Heights come later (build_walk), once the bridges' decks exist."""
    seq = WALK_PLOTS + [WALK_PLOTS[0]]
    legs = []
    for a, b in zip(seq, seq[1:]):
        both = sum(1 for p, q in zip(seq, seq[1:]) if {p, q} == {a, b}) > 1
        pts = offset_run(C.resample(run_between(a, b), 0.25), WALK_LANE if both else 0.0)
        pa, pb = PLOTS[a], PLOTS[b]
        ring_a, ring_b = pa['r'] + WALK_RING, pb['r'] + WALK_RING
        pts = [p for p in pts if math.hypot(p[0] - pa['x'], p[1] - pa['z']) > ring_a and math.hypot(p[0] - pb['x'], p[1] - pb['z']) > ring_b]
        legs.append((a, b, pts))
    route = []
    for i, (a, b, pts) in enumerate(legs):
        prev = legs[i - 1]
        p = PLOTS[a]
        ring = p['r'] + WALK_RING
        th0 = math.atan2(prev[2][-1][1] - p['z'], prev[2][-1][0] - p['x'])
        th1 = math.atan2(pts[0][1] - p['z'], pts[0][0] - p['x'])
        d = ang_diff(th1, th0)
        if prev[0] == b:                            # a dead end: round the whole plot
            d = d - 2 * math.pi if d > 0 else d + 2 * math.pi
        k = max(2, int(abs(d) * ring / 0.25))
        route += [(p['x'] + ring * math.cos(th0 + d * j / k), p['z'] + ring * math.sin(th0 + d * j / k)) for j in range(k + 1)]
        route += pts
    route.append(route[0])
    pts = C.resample(C.chaikin(route, 2), WALK_STEP)
    if math.hypot(pts[-1][0] - pts[0][0], pts[-1][1] - pts[0][1]) < 0.3:
        pts = pts[:-1]
    WALK_XZ[:] = pts
    WALK_CELLS.clear()
    for a, b in zip(pts, pts[1:] + pts[:1]):
        for i in range(int(math.floor((min(a[0], b[0]) - 3.0) / 2)), int(math.floor((max(a[0], b[0]) + 3.0) / 2)) + 1):
            for j in range(int(math.floor((min(a[1], b[1]) - 3.0) / 2)), int(math.floor((max(a[1], b[1]) + 3.0) / 2)) + 1):
                WALK_CELLS.setdefault((i, j), []).append((a[0], a[1], b[0], b[1]))


def walk_dist(x, z):
    """Distance to the walking route (3.0 or more when far)."""
    best = 3.0
    for ax, az, bx, bz in WALK_CELLS.get((int(math.floor(x / 2)), int(math.floor(z / 2))), ()):
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / l2))
        best = min(best, math.hypot(x - ax - t * vx, z - az - t * vz))
    return best


def on_cobbles(x, z):
    """True on a cobble path, an apron or the plaza (the route's height there is the cobbles' top)."""
    return on_apron(x, z, 0.0) or path_dist(x, z) < PATH_W / 2 - 0.1


def build_walk():
    """The route with heights: the cobbles' top, the ground's, or the deck's on a bridge. Run after the bridges."""
    out, run, decks = [], 0.0, set()
    pts = WALK_XZ
    for i, (x, z) in enumerate(pts):
        if i:
            run += math.hypot(x - pts[i - 1][0], z - pts[i - 1][1])
        dk = deck_at(x, z)
        if dk is not None:                          # on a bridge: keep to its lane, near the deck's middle
            for bx, bz, tx, tz, half, top, clear in BRIDGE_DECKS:
                a, b = (x - bx) * tx + (z - bz) * tz, -(x - bx) * tz + (z - bz) * tx
                if abs(a) <= half and abs(b) < clear / 2:
                    b = max(-WALK_LANE, min(WALK_LANE, b))
                    x, z = bx + tx * a - tz * b, bz + tz * a + tx * b
                    break
            dk = deck_at(x, z)
        y = height(x, z) + (COBBLE_UP if on_cobbles(x, z) else 0.0)
        st = on_stair(x, z)
        if st is not None:                          # on a stair: on the tread under the point
            y = st
        if dk is not None:
            y = max(height(x, z), dk[0])
            for n, deck in enumerate(BRIDGE_DECKS):
                if math.hypot(x - deck[0], z - deck[1]) <= deck[4]:
                    decks.add(n)
            WALK['onDeck'] = max(WALK['onDeck'], dk[1])
        elif water_dist(x, z) < 0.2:
            raise RuntimeError('the walking route is in the water at (%.1f, %.1f)' % (x, z))
        if plot_gap(x, z) > WALK_RING + 0.5:
            WALK['offPath'] = max(WALK['offPath'], path_dist(x, z))
        if y < SEA + 0.3:
            raise RuntimeError('the walking route is in the sea at (%.1f, %.1f)' % (x, z))
        if plot_gap(x, z) < 0.2:
            raise RuntimeError('the walking route crosses a plot at (%.1f, %.1f)' % (x, z))
        out.append([round(x, 2), round(y, 3), round(z, 2)])
    gap = math.hypot(out[-1][0] - out[0][0], out[-1][2] - out[0][2])
    WALK.update(points=out, decks=len(decks), length=round(run + gap, 2), offPath=round(WALK['offPath'], 2),
                onDeck=round(WALK['onDeck'], 2), closeGap=round(gap, 2))
    if WALK['offPath'] > 1.0 or WALK['onDeck'] > 0.9 or WALK['decks'] != len(BRIDGE_DECKS):
        if BARE:
            print('WALK WARNING (bare build) offPath %.2f onDeck %.2f decks %d' % (WALK['offPath'], WALK['onDeck'], WALK['decks']))
            return
        raise RuntimeError('the walking route leaves the path (%.2f), the deck (%.2f) or misses a bridge (%d)' % (WALK['offPath'], WALK['onDeck'], WALK['decks']))
    if WALK['length'] < 150:
        raise RuntimeError('the walking route is %.1f long, wanted at least 150' % WALK['length'])


# ---------------------------------------------------------------- gardens and stepping stones (planned early)
GARDENS = []            # fenced garden patches between the town plots: x, z, L, D, cu, su (axis along L)
GARDEN_L, GARDEN_D = 4.4, 3.2
STEPPING = []           # stepping stones across the river: x, z, level, scale


def in_bridge(x, z, pad=0.0):
    """True on a bridge's deck or its approaches (pad along and across)."""
    for bp in BRIDGE_PLAN:
        a = (x - bp['x']) * bp['tx'] + (z - bp['z']) * bp['tz']
        b = -(x - bp['x']) * bp['tz'] + (z - bp['z']) * bp['tx']
        if abs(a) <= bp['half'] + pad and abs(b) <= bp['reach'] + 0.1 + pad:
            return True
    return False


def plan_gardens():
    """Two or three garden patches on open level lawn between the town plots, each along its nearest path."""
    cands = []
    xs = [PLOTS[k]['x'] for k in TOWN]
    zs = [PLOTS[k]['z'] for k in TOWN]
    for i in range(int(min(xs) - 12), int(max(xs) + 12)):
        for j in range(int(min(zs) - 12), int(max(zs) + 12)):
            x, z = float(i), float(j)
            if town_k(x, z) < 0.4 or water_dist(x, z) < 3.0 or shore_off(x, z) > -6.0:
                continue
            best, ang, _ = path_near(x, z)           # the garden's long side along the nearest path
            if best < GARDEN_D / 2 + 1.5 or best > GARDEN_D / 2 + 5.0:
                continue
            cu, su = math.cos(ang), math.sin(ang)
            ok = True
            for a in (-GARDEN_L / 2 - 0.5, 0.0, GARDEN_L / 2 + 0.5):
                for b in (-GARDEN_D / 2 - 0.5, 0.0, GARDEN_D / 2 + 0.5):
                    px, pz = x + a * cu - b * su, z + a * su + b * cu
                    if (plot_gap(px, pz) < 1.2 or on_apron(px, pz, 0.5) or path_dist(px, pz) < 1.3 or walk_dist(px, pz) < 1.2
                            or slope_at(px, pz) > 0.25):
                        ok = False
                        break
                if not ok:
                    break
            if ok:
                cands.append((town_k(x, z) - 0.02 * best, x, z, cu, su))
    cands.sort(reverse=True)
    print('GARDEN candidates %d' % len(cands))
    for _, x, z, cu, su in cands:
        if all(math.hypot(x - g['x'], z - g['z']) > 7.0 for g in GARDENS):
            GARDENS.append(dict(x=x, z=z, L=GARDEN_L, D=GARDEN_D, cu=cu, su=su))
        if len(GARDENS) == 3:
            break


FARM_L, FARM_D = 4.6, 3.2
FARM_CROPS = (['wheat'], ['crop_leaf'], ['wheat'], ['crop_dark', 'crop_leaf'], ['crop_leaf', 'wheat'])   # a patchwork
ORCHARD = []            # (x, z): the orchard's trees, in rows beside the fields
FARM = dict(cart=None, scarecrow=None)
PLACE_CAMS = {}         # name: (x, y, z, distance, elevation): a still of each new place


def field_free(x, z, cu, su, L, D, pad):
    for a in (-L / 2 - pad, -L / 4, 0.0, L / 4, L / 2 + pad):
        for b in (-D / 2 - pad, 0.0, D / 2 + pad):
            px, pz = x + a * cu - b * su, z + a * su + b * cu
            if (plot_gap(px, pz) < 1.5 or on_apron(px, pz, 0.5) or path_dist(px, pz) < 1.5 or walk_dist(px, pz) < 1.3
                    or trail_dist(px, pz) < 0.9 or slope_at(px, pz) > 0.3 or shore_off(px, pz) > -4.5 or water_dist(px, pz) < 1.5
                    or in_garden(px, pz, 0.8) or math.hypot(px - LIGHTHOUSE['x'], pz - LIGHTHOUSE['z']) < 3.5):
                return False
    return True


def plan_farm():
    """The farmland in the south-west: four or five fenced fields side by side along the avenue to the dock (one
    patchwork, one direction), an orchard in rows beside them, a hay cart at a field's gate, a scarecrow in one."""
    pts = [q for r in range(len(PATHS)) if PATH_ENDS[r] in (('extractor', 'dock'), ('dock', 'extractor')) for q in C.resample(PATHS[r], 1.0)]
    ax, az = pts[0]
    bx, bz = pts[-1]
    ang = math.atan2(bz - az, bx - ax)
    cu, su = math.cos(ang), math.sin(ang)
    cands = []
    for i in range(-58, -14):
        for j in range(4, 40):
            x, z = float(i), float(j)
            if field_free(x, z, cu, su, FARM_L, FARM_D, 0.6):
                cands.append((x, z))
    print('FARM candidates %d' % len(cands))
    if not cands:
        return
    fields = []
    seed = max(cands, key=lambda q: -math.hypot(q[0] + 38.0, q[1] - 24.0))
    fields.append(seed)
    while len(fields) < 4:
        best = None
        for x, z in cands:
            ok = True
            for fx, fz in fields:
                a = abs((x - fx) * cu + (z - fz) * su)
                b = abs(-(x - fx) * su + (z - fz) * cu)
                if a < FARM_L + 1.0 and b < FARM_D + 1.0:
                    ok = False
                    break
            if not ok:
                continue
            d = min(math.hypot(x - fx, z - fz) for fx, fz in fields)
            if best is None or d < best[0]:
                best = (d, x, z)
        if best is None or best[0] > FARM_L + 7.0:
            break
        fields.append((best[1], best[2]))
    for n, (x, z) in enumerate(fields):
        GARDENS.append(dict(x=x, z=z, L=FARM_L, D=FARM_D, cu=cu, su=su, farm=True, n=n))
    # the orchard: three rows of four small trees on free grass next to the fields
    for x, z in sorted(cands, key=lambda q: min(math.hypot(q[0] - fx, q[1] - fz) for fx, fz in fields)):
        if field_free(x, z, cu, su, 7.5, 5.0, 0.3) and all(math.hypot(x - fx, z - fz) > 6.5 for fx, fz in fields):
            for i in range(4):
                for k in range(3):
                    a, b = -3.3 + 2.2 * i, -2.0 + 2.0 * k + (0.5 if i % 2 else 0.0) - 0.25
                    ORCHARD.append((x + a * cu - b * su, z + a * su + b * cu))
            GARDENS.append(dict(x=x, z=z, L=7.5, D=5.0, cu=cu, su=su, orchard=True))
            break
    f = GARDENS[-len(fields) - (1 if ORCHARD else 0)]
    FARM['scarecrow'] = (f['x'] + 0.4 * cu, f['z'] + 0.4 * su)
    for g in [g for g in GARDENS if g.get('farm')][1:] + [f]:
        for sgn in (1, -1):
            x, z = g['x'] + (g['L'] / 2 + 1.2) * cu * sgn, g['z'] + (g['L'] / 2 + 1.2) * su * sgn
            if field_free(x, z, cu, su, 1.2, 0.9, 0.1) and not in_garden(x, z, 0.5):
                FARM['cart'] = (x, z, ang)
                break
        if FARM['cart']:
            break
    PLACE_CAMS['farm'] = (sum(q[0] for q in fields) / len(fields), 0.5, sum(q[1] for q in fields) / len(fields), 30, 42)
    print('FARM fields %s orchard %d cart %s' % (json.dumps([[round(x, 1), round(z, 1)] for x, z in fields]), len(ORCHARD), FARM['cart']))


T_N, T_W, T_U = 3, 1.9, 4.0     # the terraces: treads, each tread's depth, half its length


def terrace_k(x, z, pad=0.0):
    """(how much of the terracing holds at (x, z), u along the slope, v up it from the lowest wall)."""
    t = TERR
    dx, dz = x - t['x'], z - t['z']
    u = dx * t['ux'] + dz * t['uz']
    v = dx * t['vx'] + dz * t['vz']
    k = (1.0 - smoothstep(T_U, T_U + 2.4 + pad, abs(u))) * smoothstep(-1.4 - pad, 0.0, v + 0.4) * (1.0 - smoothstep(T_N * T_W, T_N * T_W + 1.4 + pad, v))
    return k, u, v


def tread_h(v):
    """The level ground at v: tread j (from v = j T_W) stands at H0 + j rise; a short ramp at each wall."""
    t = TERR
    j = max(0, min(T_N - 1, int(math.floor(v / T_W))))
    hj = t['hs'][j]
    below = t['hs'][j - 1] if j > 0 else t['hs'][0] - t['rise']
    if v - j * T_W < 0.2:
        return lerp(below, hj, smoothstep(-0.2, 0.2, v - j * T_W))
    return hj


def terrace_h(x, z, h):
    if abs(x - TERR['x']) > 12 or abs(z - TERR['z']) > 12:
        return h
    k, u, v = terrace_k(x, z)
    if k <= 0:
        return h
    return lerp(h, tread_h(v), k)


def plan_terrace():
    """The terraced hillside between the crystal and gas plots: T_N level treads up a grass slope, each held by a
    straight dry-stone wall; u runs along the slope, v up it."""
    cr, gs = PLOTS['crystal'], PLOTS['gas']
    mx, mz = (cr['x'] + gs['x']) / 2, (cr['z'] + gs['z']) / 2
    best = None
    for i in range(-30, 12):
        for j in range(-50, -16):
            x, z = float(i), float(j)
            sl = slope_at(x, z)
            if not 0.2 < sl < 0.6:
                continue
            gx = height_dry(x + 0.5, z) - height_dry(x - 0.5, z)
            gz = height_dry(x, z + 0.5) - height_dry(x, z - 0.5)
            g = math.hypot(gx, gz) or 1.0
            vx, vz = gx / g, gz / g
            ux, uz = -vz, vx
            ok = True
            for a in (-T_U - 1.6, -T_U / 2, 0.0, T_U / 2, T_U + 1.6):
                for b in (-1.8, 0.0, T_W * T_N / 2, T_W * T_N, T_W * T_N + 1.2):
                    px, pz = x + a * ux + b * vx, z + a * uz + b * vz
                    if (path_dist(px, pz) < 1.8 or plot_gap(px, pz) < 1.2 or water_dist(px, pz) < 2.0 or bench_near(px, pz) is not None
                            or slope_at(px, pz) > 0.85):
                        ok = False
            if ok:
                sc = -math.hypot(x - mx, z - mz) + 25.0 * min(sl, 0.45)
                if best is None or sc > best[0]:
                    best = (sc, x, z, ux, uz, vx, vz)
    if best is None:
        print('TERRACE none')
        return
    _, x, z, ux, uz, vx, vz = best
    hs = []
    for j in range(T_N):                             # each tread at the slope's own height across its middle
        m = (j + 0.5) * T_W
        hs.append(sum(height_dry(x + a * ux + m * vx, z + a * uz + m * vz) for a in (-T_U / 2, 0.0, T_U / 2)) / 3.0)
    for j in range(1, T_N):
        hs[j] = max(hs[j], hs[j - 1] + 0.3)
    TERR.update(x=x, z=z, ux=ux, uz=uz, vx=vx, vz=vz, hs=hs, h0=hs[0], rise=(hs[-1] - hs[0]) / max(T_N - 1, 1), on=False)   # built up, not cut
    cx, cz = x + vx * T_N * T_W / 2, z + vz * T_N * T_W / 2
    PLACES['terrace'] = (cx, cz)
    PLACE_CAMS['terrace'] = (cx, hs[1] + 0.5, cz, 18, 40)
    print('TERRACE at (%.1f, %.1f) slope %.2f rise %.2f' % (x, z, slope_at(x, z), TERR['rise']))


def build_terrace():
    """The terraced garden: T_N beds built up the slope, each a dry-stone wall round a level lawn, each bed higher
    than the one below, a strip of flowers along each bed's front."""
    if not TERR:
        return
    t = TERR
    rr = random.Random(1201)
    P = lambda u, v: (t['x'] + u * t['ux'] + v * t['vx'], t['z'] + u * t['uz'] + v * t['vz'])
    prev = -1e9
    n = 0
    for j in range(T_N):
        v0, v1 = j * T_W - (0.15 if j else 0.0), (j + 1) * T_W
        gs = [height(*P(u, v)) for u in (-T_U, -T_U / 2, 0, T_U / 2, T_U) for v in (v0, (v0 + v1) / 2, v1)]
        top = max(max(gs) + 0.12, prev + 0.32)
        bot = min(gs) - 0.2
        us = [-T_U + 2 * T_U * k / 4 for k in range(5)]
        for u0, u1 in zip(us, us[1:]):               # the wall, in four lengths with uneven tops
            block('rock', (P(u0, v0), P(u0, v1)), (P(u1, v0), P(u1, v1)), (bot, bot), (top + rr.uniform(-0.03, 0.02), top + rr.uniform(-0.03, 0.02)))
            n += 1
        e = 0.16                                     # the lawn inside the coping
        q = [P(-T_U + e, v0 + e), P(T_U - e, v0 + e), P(T_U - e, v1 - e), P(-T_U + e, v1 - e)]
        add_piece('lawn', [(x, -z, top + 0.035) for x, z in q], [(0, 1, 2, 3)], up=True)
        for k in range(16):                          # flowers along the front of the bed
            fu = -T_U + 0.5 + (2 * T_U - 1.0) * k / 15
            for dv in (0.45, 0.85):
                fx, fz = P(fu + rr.uniform(-0.1, 0.1), v0 + dv)
                put(('flowers_y', 'flowers_w', 'flowers_p')[(j + k) % 3], fx, fz, top + 0.02, scale=rr.uniform(1.0, 1.3), rr=rr)
        prev = top
    cx, cz = PLACES['terrace']
    OCC.append((cx, cz, T_N * T_W / 2 + 0.8))
    ROADS['terraceWalls'] = n
    print('TERRACE %d wall pieces, %d beds' % (n, T_N))


def free_spot(x, z, pad):
    return (path_dist(x, z) > pad + 0.9 and plot_gap(x, z) > pad + 0.6 and not on_apron(x, z, pad) and trail_dist(x, z) > pad + 0.45
            and walk_dist(x, z) > pad + 0.6 and water_dist(x, z) > pad + 0.2 and not in_garden(x, z, pad) and not in_bridge(x, z, pad)
            and shore_off(x, z) < -1.5 - pad)


def plan_places():
    """Where the places go: the pine wood's clearing, the pond park's jetty, the fishing hut, the quarry yard, the
    lookout on the meadow hill."""
    # the clearing: the west's open spot farthest from any road
    best = None
    for i in range(-58, -34):
        for j in range(-27, -3):
            x, z = float(i), float(j)
            if shore_off(x, z) > -7 or plot_gap(x, z) < 6 or slope_at(x, z) > 0.3 or in_garden(x, z, 4) or water_dist(x, z) < 5:
                continue
            if path_dist(x, z) < 6.0:
                continue
            d = -math.hypot(x - (PLOTS['metal']['x'] + PLOTS['noble']['x']) / 2, z - (PLOTS['metal']['z'] + PLOTS['noble']['z']) / 2)
            if best is None or d > best[0]:
                best = (d, x, z)
    _, cx, cz = best
    entry = None
    for r in range(len(PATHS)):
        for px, pz in run_pts(r, 0.5):
            d = math.hypot(px - cx, pz - cz)
            if entry is None or d < entry[0]:
                entry = (d, px, pz, r)
    _, ex, ez, er = entry
    d = math.hypot(cx - ex, cz - ez)
    dx, dz = (cx - ex) / d, (cz - ez) / d
    sx, sz = ex + dx * (RUN_HALF[er] + 0.5), ez + dz * (RUN_HALF[er] + 0.5)
    PLACES['clearing'] = dict(x=cx, z=cz, r=3.4, dx=dx, dz=dz, line=(sx, sz, cx - dx * 3.0, cz - dz * 3.0))
    PLACE_CAMS['clearing'] = (cx, height(cx, cz), cz, 22, 45)
    # the pond park: a jetty on the side away from the pergola and the trail's spur, benches and birches round it
    PLACES['pond'] = dict(a=0.5 * math.pi - 0.75)
    PLACE_CAMS['pond'] = (POND['x'], POND_LEVEL, POND['z'], 22, 42)
    # the fishing hut at the end of the hut trail, facing the river
    t = [t for t in TRAILS if t['name'] == 'hut'][0]
    hx, hz = t['pts'][-1]
    i = river_near(hx, hz)[0]
    rx, rz = RIVER[i][0], RIVER[i][1]
    d = math.hypot(rx - hx, rz - hz)
    fx, fz = (rx - hx) / d, (rz - hz) / d
    back = 0.5
    if LEVELS:                                       # on a gorge's rim: step back from the edge to flat ground
        while back < 8.0:
            cx_, cz_ = hx - fx * back, hz - fz * back
            hs = [height(cx_ + a_ * fx + b_ * -fz, cz_ + a_ * fz + b_ * fx) for a_ in (-1.2, 1.2) for b_ in (-1.4, 1.4)]
            if max(hs) - min(hs) < 0.25:
                break
            back += 0.25
    PLACES['hut'] = dict(x=hx - fx * back, z=hz - fz * back, fx=fx, fz=fz, river=i)
    PLACE_CAMS['hut'] = (hx, 1.0, hz, 18, 40)
    # the quarry yard: free level ground near the quarry plot
    q = PLOTS['quarry']
    best = None
    for k in range(48):
        a = 2 * math.pi * k / 48
        for dd in (3.6, 4.4, 5.2, 6.0, 7.0, 8.0):
            x, z = q['x'] + (q['r'] + dd) * math.cos(a), q['z'] + (q['r'] + dd) * math.sin(a)
            if plot_gap(x, z) > 3.5 and all(free_spot(x + ox, z + oz, 0.3) and slope_at(x + ox, z + oz) < 0.3 for ox, oz in ((0, 0), (2.4, 0), (-2.4, 0), (0, 2.4), (0, -2.4))):
                if best is None or dd < best[0]:
                    best = (dd, x, z, a)
    if best:
        _, x, z, a = best
        PLACES['yard'] = dict(x=x, z=z, a=a)
        PLACE_CAMS['yard'] = (x, height(x, z), z, 18, 40)
    # the lookout at the end of the lookout trail (the meadow hill's top)
    t = [t for t in TRAILS if t['name'] == 'lookout'][0]
    lx, lz = t['pts'][-1]
    bx, bz = t['pts'][-6]
    PLACES['lookout'] = dict(x=lx, z=lz, ea=math.atan2(bz - lz, bx - lx))
    PLACE_CAMS['lookout'] = (lx, height(lx, lz), lz, 16, 40)
    t = [t for t in TRAILS if t['name'] == 'promenade'][0]
    m = t['pts'][len(t['pts']) // 2]
    PLACE_CAMS['promenade'] = (m[0], 0.5, m[1], 30, 40)
    print('PLACES %s' % json.dumps({k: [round(v['x'], 1), round(v['z'], 1)] for k, v in PLACES.items() if isinstance(v, dict) and 'x' in v}))


TREE_GROUPS = []        # the seven groups of trees: dict(name, x, z, R, n, pine, kinds, foot=peak or None)
STONY = []              # the stony patches: dict(x, z, R, seed)


def plan_tree_groups():
    """The owner's order: few trees, in clear groups with open lawn between (positions are found when planting)."""
    big = {p['name']: p for p in PEAKS}
    e, w = big['east'], big['west']
    bx = (e['x'] + w['x']) / 2 + 6.0                 # the back rim between the two mountains
    bz = ISL['cz'] - 1.2 * ISL['rz']
    while shore_off(bx, bz) > -7.0 and bz < ISL['cz']:
        bz += 0.5
    c = PLACES['clearing']
    hill = [p for p in PEAKS if p['name'] == 'wood'][0]
    L = LIGHTHOUSE
    TREE_GROUPS[:] = [
        dict(name='eastFoot', x=e['x'], z=e['z'], R=e['r'] * 1.15, n=30, pine=True, kinds=('pine_a', 'pine_b'), foot=e),
        dict(name='westFoot', x=w['x'], z=w['z'], R=w['r'] * 1.15, n=28, pine=True, kinds=('pine_a', 'pine_b'), foot=w),
        dict(name='backRim', x=bx, z=bz - 1.0, R=8.0, n=27, pine=True, kinds=('pine_b', 'pine_a'), foot=None),
        dict(name='westWood', x=c['x'], z=c['z'], R=10.5, n=40, pine=True, kinds=('pine_a', 'pine_b', 'pine_a'), foot=None),
        dict(name='lighthouse', x=L['x'] - 1.0, z=L['z'] - 4.5, R=4.5, n=12, pine=True, kinds=('pine_a', 'pine_b'), foot=None),
        dict(name='woodHill', x=hill['x'], z=hill['z'], R=hill['r'] + 2.5, n=18, pine=False, kinds=('broad_a', 'broad_b', 'broad_a', 'broad_c'), foot=None),
    ]
    print('TREE groups %s' % json.dumps({g['name']: [round(g['x'], 1), round(g['z'], 1), round(g['R'], 1), g['n']] for g in TREE_GROUPS}))


def group_k(x, z):
    """(how deep inside a pine group, inside a broadleaf group) at (x, z): 1 in the middle, 0 outside, an uneven
    edge 3 to 6 wide."""
    kp = kb = 0.0
    for g in TREE_GROUPS:
        dx, dz = x - g['x'], z - g['z']
        if abs(dx) > g['R'] + 3 or abs(dz) > g['R'] + 3:
            continue
        d = math.hypot(dx, dz)
        edge = g['R'] * (0.85 + 0.2 * n2(x * 0.12, z * 0.12, 61.0))
        k = 1.0 - smoothstep(edge - 4.0, edge, d)
        if g['foot'] is not None:                    # round a mountain: only its lower slopes
            k *= smoothstep(0.3, 0.5, d / g['foot']['r'])
        if g['pine']:
            kp = max(kp, k)
        else:
            kb = max(kb, k)
    return kp, kb


def view_clear(x, z):
    """No tree within 6 of a plot's rim, in the 10 in front of (south of) a plot, or between the camera and a bridge,
    the mill, the lighthouse or the waterfall."""
    if plot_gap(x, z) < 6.0:
        return False
    for p in PLOTS.values():
        if abs(x - p['x']) < p['r'] + 2.0 and 0.0 < z - p['z'] < p['r'] + 10.0:
            return False
    marks = [(bp['x'], bp['z'], 4.0) for bp in BRIDGE_PLAN] + [(LIGHTHOUSE['x'], LIGHTHOUSE['z'], 3.5), (POOL['sx'], POOL['sz'], 5.0)]
    if MILL_AT[0] or MILL_AT[1]:
        marks.append((MILL_AT[0], MILL_AT[1], 4.0))
    for mx, mz, w in marks:
        if abs(x - mx) < w and -2.0 < z - mz < 10.0:
            return False
    return True


NO_TREE = [(21.0, 22.0, 6.0)]    # (x, z, r): kept clear of trees (the river corner of the opening view)


# What floats over Cloud Hill as (x, z, reach, lowest point): no tree grows up into it.
FLOATING = [(q['x'], q['z'], q['r'] + 0.9, q['y'] - q['depth']) for q in (LAYOUT.get('cloudHill') or {}).get('islets', [])] \
    + [(x, z, r + 1.0, y - r) for x, y, z, r in (LAYOUT.get('cloudHill') or {}).get('steps', [])]


def tree_ok(x, z, h, pine):
    if any(math.hypot(x - a, z - b) < r for a, b, r in NO_TREE):
        return False
    if cloud_k(x, z) > 0.06:                            # Cloud Hill is open lawn: the floating islands stand against it
        return False
    if any(math.hypot(x - a, z - b) < r and h + 5.0 > low for a, b, r, low in FLOATING):
        return False
    if in_strip(x, z, 1.6) or not open_lawn(x, z, h, 2.2, 2.0, 2.0, 1.0) or slope_at(x, z) > 0.85 or not view_clear(x, z):
        return False
    t, p = big_peak_t(x, z)
    if p is not None and t < 1.0 and h / p['h'] > ROCK_FROM - 0.07:
        return False
    if weights(x, z, h)[0] < 0.7 or shore_off(x, z) > -2.6:
        return False
    return True


def plant_groups(rr):
    n = {}
    for g in TREE_GROUPS:
        placed = tries = 0
        crown = 0.9 if g['pine'] else 1.25
        while placed < g['n'] and tries < 4000:
            tries += 1
            a, d = rr.uniform(0, 2 * math.pi), g['R'] * math.sqrt(rr.random())
            if rr.random() > 1.0 - 0.55 * (d / g['R']) ** 2:   # dense in the middle, thin at the edge
                continue
            x, z = g['x'] + d * math.cos(a), g['z'] + d * math.sin(a)
            if g['foot'] is not None and d < 0.4 * g['foot']['r']:
                continue
            if g['name'] == 'westWood' and not wood_k(x, z):
                continue
            h = height(x, z)
            if not tree_ok(x, z, h, g['pine']):
                continue
            sc = rr.uniform(0.85, 1.35) if g['pine'] else rr.uniform(0.9, 1.2)
            if not tree_free(x, z, crown * sc, g['pine']):
                continue
            put(rr.choice(g['kinds']), x, z, h - 0.05, scale=sc, rr=rr, tilt=0.04)
            add_tree(x, z, crown * sc, g['pine'])
            placed += 1
        n[g['name']] = placed
    singles = []                                     # the river meadows: large trees, each alone
    for i in range(10, MOUTH['i'] - 10, 3):
        if len(singles) >= MEADOW_TREES:
            break
        x0, z0, level, half = RIVER[i]
        tx, tz = river_tangent(x0, z0)
        for side in (1, -1):
            off = half + rr.uniform(2.8, 6.0)
            x, z = x0 - tz * side * off, z0 + tx * side * off
            h = height(x, z)
            if (all(math.hypot(x - a, z - b) > 9.0 for a, b in singles) and tree_ok(x, z, h, False) and tree_free(x, z, 1.7, False)
                    and free_spot(x, z, 0.5)):
                put('broad_a', x, z, h - 0.05, scale=rr.uniform(1.35, 1.55), rr=rr, tilt=0.02)
                add_tree(x, z, 1.25 * 1.5, False)
                singles.append((x, z))
                break
    n['meadowSingles'] = len(singles)
    return n


def plan_stony():
    """About 30 stony patches, 2 to 5 wide: on slopes, at the mountains' feet, inside river bends, beside lanes."""
    rr = random.Random(1401)
    tries = 0
    while len(STONY) < STONY_PATCHES and tries < 20000:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.0, 1.0) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.0, 1.0) * ISL['rz']
        R = rr.uniform(1.0, 2.5)
        if shore_off(x, z) > -3.0 - R or any(math.hypot(x - q['x'], z - q['z']) < 8.0 for q in STONY):
            continue
        pd = path_dist(x, z)
        if (pd < R + 0.6 or plot_gap(x, z) < R + 1.5 or on_apron(x, z, R + 0.4) or trail_dist(x, z) < R + 0.5 or walk_dist(x, z) < R + 0.5
                or water_dist(x, z) < 0.6 or in_garden(x, z, R + 0.5) or in_bridge(x, z, R + 1.0)):
            continue
        if any(math.hypot(x - (v['x'] if isinstance(v, dict) else v[0]), z - (v['z'] if isinstance(v, dict) else v[1])) < 6.0 + R
               for v in PLACES.values() if (isinstance(v, dict) and 'x' in v) or isinstance(v, tuple)):
            continue
        h = height(x, z)
        if weights(x, z, h)[1] > 0.4:
            continue
        sl = slope_at(x, z)
        t, pk = big_peak_t(x, z)
        wd = water_dist(x, z)
        score = (0.08 + 0.6 * smoothstep(0.2, 0.5, sl) + 0.6 * (smoothstep(0.8, 0.95, t) * (1.0 - smoothstep(1.1, 1.3, t)) if pk else 0.0)
                 + 0.5 * smoothstep(0.6, 1.5, wd) * (1.0 - smoothstep(3.0, 4.5, wd)) + 0.4 * (1.0 - smoothstep(2.5, 4.0, pd - R)))
        if rr.random() < score:
            STONY.append(dict(x=x, z=z, R=R, seed=100.0 + len(STONY) * 3.1))
    print('STONY %d patches' % len(STONY))


def stony_k(x, z):
    for q in STONY:
        dx, dz = x - q['x'], z - q['z']
        if abs(dx) > q['R'] + 1.0 or abs(dz) > q['R'] + 1.0:
            continue
        d = math.hypot(dx, dz)
        a = math.atan2(dz, dx)
        e = q['R'] * (1.0 + 0.3 * n2(math.cos(a) * 1.3 + q['seed'], math.sin(a) * 1.3, q['seed']))
        k = 1.0 - smoothstep(0.45 * e, e, d)
        if k > 0:
            return k
    return 0.0


def build_stony(rr):
    """The patches carry no stones of their own in the ground file (flat slabs read as lying on the lawn): their
    half-buried rocks are scatter (place_stones). Here they only keep their room."""
    for q in STONY:
        OCC.append((q['x'], q['z'], q['R'] * 0.8))


def seg_dist(x, z, line):
    ax, az, bx, bz = line
    vx, vz = bx - ax, bz - az
    t = max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz or 1.0)))
    return math.hypot(x - ax - vx * t, z - az - vz * t)


def plan_stepping():
    """Five stepping stones across the upper river, away from the bridges and the pool."""
    best = None
    for i, (x, z, level, half) in enumerate(RIVER):
        if i < 8 or level < 1.0 or half > 1.25 or in_bridge(x, z, 6.0) or path_dist(x, z) < 3.0 or walk_dist(x, z) < 3.0:
            continue
        best = i
        break
    if best is None:
        return
    x, z, level, half = RIVER[best]
    tx, tz = river_tangent(x, z)
    n = 4
    for k in range(n):
        b = -half + 0.35 + k * (2 * half - 0.7) / (n - 1)
        STEPPING.append((x - tz * b + tx * 0.12 * (k % 2), z + tx * b + tz * 0.12 * (k % 2), level, 2.6 + 0.3 * (k % 2)))


def plan_site():
    for px, pz, pr, _, k in FALL_POOLS:          # white water where each fall lands
        FOAM_AT.append((px, pz, pr + 0.8))
        FOAM_AT.append((RIVER[k][0], RIVER[k][1], RIVER[k][3] + 0.8))
    if BARE:
        plan_walk_xz()
        FOAM_AT.append((POOL['sx'], POOL['sz'], 2.0))
        print('SITE bare: walk %d points' % len(WALK_XZ))
        return
    plan_terrace()
    plan_gravel()
    plan_walk_xz()
    plan_gardens()
    plan_farm()
    plan_places()
    plan_tree_groups()
    plan_stony()
    plan_stepping()
    FOAM_AT.extend((x, z, 0.9) for x, z, _, _ in STEPPING)
    FOAM_AT.extend((RIVER[i][0], RIVER[i][1], 1.2) for i in range(4, len(RIVER)) if RIVER[i - 1][2] - RIVER[i][2] > 0.2)   # steps
    FOAM_AT.append((POOL['sx'], POOL['sz'], 2.0))                                    # the pool where the fall lands
    print('SITE walk %d points; gardens %s; stepping %d' % (len(WALK_XZ), json.dumps([[round(g['x'], 1), round(g['z'], 1)] for g in GARDENS]), len(STEPPING)))


# ---------------------------------------------------------------- woodwork, stone and props (the 'pier' node)
PROPS = dict(hut=0, yard=0, lookout=0, farm=0, lanterns=0, bollards=0, signposts=0, planters=0, avenueLamps=0, gates=0, pergolas=0, markers=0, crates=0, barrels=0, boats=0, benches=0, wells=0, gardens=0, mills=0,
             lighthouses=0, woodstacks=0, shoreBlocks=0, seaRocks=0, steps=0, clear=1e9, boatFloor=0.0)
GLOWS = []
BOAT_FLOOR = 0.09
G = 'pier'
LANTERN_GAP, LANTERN_SIDE = 5.0, 1.55
PIER_LEN = 6.2
SHORE_OBJS = []         # stone below the water line gets the wet band (after the transforms)
SHORE_TOPS = []         # (x, z, top) of the shore's top course: moss grows there
# Shore wall tiers: (tier, offset from the outline (+ out), length range, depth range, height, spacing factor).
SHORE_TIERS = [(0, -1.7, (1.25, 1.95), (1.0, 1.3), 1.45, 0.8), (1, -0.75, (1.1, 1.7), (1.0, 1.25), 1.45, 0.82),
               (2, 0.15, (0.95, 1.55), (0.9, 1.15), 1.15, 0.85), (3, 0.95, (0.7, 1.1), (0.6, 0.85), 0.8, 3.4)]
CLIFF_FROM = 2.1        # where the land behind the shore is higher, the wall is a cliff face with stone at its foot
# Dressed sea rocks off the shore: (outline angle in degrees, distance out, top above the sea).
SEA_ROCKS = [(122.0, 4.6, 2.3), (84.0, 5.0, 1.5), (30.0, 4.3, 2.0), (-168.0, 4.4, 2.7)]
MILL_L, MILL_D, WHEEL_R = 3.2, 2.6, 1.1
STEEP = 0.2             # a path climbing more than this per unit gets stone steps


def prop_at(kind, x, z, reach=0.0, occ=None):
    PROPS[kind] += 1
    PROPS['clear'] = min(PROPS['clear'], plot_gap(x, z) - reach)
    if occ:
        OCC.append((x, z, occ))


def dry_open(x, z, off_site, off_path):
    return (height(x, z) > 0.15 and water_dist(x, z) > 1.1 and site_gap(x, z) > off_site
            and path_dist(x, z) >= off_path and slope_at(x, z) < 0.5)


def flip_up(me):
    """Turn every face of an open surface seen from above so that it faces up."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    me.update()


def surface(name, verts, faces, mkey):
    o = C.mesh(name, verts, faces, mkey, G, smooth=True)      # a smooth top: its vertices are shared, not split
    flip_up(o.data)
    return o


def build_pier():
    """The dock's pier: a deck from the dock plot's west rim out over the sea, on posts, mooring posts at its end."""
    d = PLOTS['dock']
    x0 = d['x'] - d['r'] - 0.05
    x1 = x0 - PIER_LEN
    pz, top = d['z'], PIER['top']
    PIER.update(x0=x0, x1=x1, z=pz)
    C.box(((x0 + x1) / 2, -pz, top - 0.07), (PIER_LEN, 2 * PIER['half'], 0.14), 'timber', 'pier', bevel=0.02)
    xx = x0 - 0.4
    while xx > x1:
        g = height(xx, pz)
        tall = 0.95 if xx < x1 + 1.0 else 0.0
        for sz in (-1.0, 1.0):
            bottom = SEABED if g < SEA else g - 0.3
            C.box((xx, -(pz + sz), (top + 0.35 + tall + bottom) / 2), (0.2, 0.2, top + 0.35 + tall - bottom), 'timber_dark', 'pier', bevel=0.02)
        C.box((xx, -pz, top - 0.2), (0.14, 2.3, 0.14), 'timber_dark', 'pier')
        xx -= 2.1
    land = 0.0
    k = 0.0
    while k <= PIER_LEN:
        if height(x0 - k, pz) > SEA:
            land = k
        k += 0.1
    PIER['land'] = round(land, 2)
    PIER['endGround'] = round(height(x1, pz), 3) if island_f(x1, pz) <= 1.0 else None


def lantern_post(x, z, yaw):
    h0, hh = height(x, z), 2.3
    ax, ay = math.cos(yaw), math.sin(yaw)
    C.cyl((x, -z, h0 + 0.05), 0.2, 0.22, 'rock', G, verts=7)
    C.box((x, -z, h0 + hh / 2), (0.15, 0.15, hh), 'timber_dark', G, bevel=0.02)
    C.box((x + ax * 0.28, -z + ay * 0.28, h0 + hh - 0.12), (0.7, 0.1, 0.1), 'timber_dark', G, rot=(0, 0, yaw))
    lx, ly, zc = x + ax * 0.52, -z + ay * 0.52, h0 + hh - 0.6
    C.box((lx, ly, zc + 0.3), (0.03, 0.03, 0.24), 'iron', G)
    C.box((lx, ly, zc), (0.2, 0.2, 0.3), 'lamp', G)
    C.box((lx, ly, zc - 0.18), (0.28, 0.28, 0.04), 'iron', G)
    C.cyl((lx, ly, zc + 0.24), 0.22, 0.16, 'iron', G, verts=4, r_top=0.03, rot=(0, 0, math.pi / 4))
    GLOWS.append(dict(kind='lantern', x=round(lx, 4), y=round(zc, 4), z=round(-ly, 4)))
    prop_at('lanterns', x, z, 0.6)


def bollard(x, z):
    """A low stone lamp post (under STRIP_TALL) where a tall one would stand in front of a plot."""
    h0 = height(x, z)
    C.cyl((x, -z, h0 + 0.3), 0.15, 0.62, 'shore', G, verts=8)
    C.box((x, -z, h0 + 0.63), (0.3, 0.3, 0.06), 'shore', G)
    C.box((x, -z, h0 + 0.77), (0.17, 0.17, 0.22), 'lamp', G)
    for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        C.box((x + dx * 0.1, -z + dz * 0.1, h0 + 0.77), (0.025, 0.025, 0.24), 'iron', G)
    C.cyl((x, -z, h0 + 0.93), 0.17, 0.08, 'iron', G, verts=4, r_top=0.02, rot=(0, 0, math.pi / 4))
    GLOWS.append(dict(kind='lantern', x=round(x, 4), y=round(h0 + 0.77, 4), z=round(z, 4)))
    prop_at('bollards', x, z, 0.2, occ=0.4)


AVENUE_TREES = []       # (x, z, kind): the avenue's paired trees, placed with the plants
AV_STEP = 2.6           # along the avenue: a pair of trees, then a pair of lamps, this far apart
AV_TREE_OUT, AV_LAMP_OUT = 1.05, 0.38   # beyond the kerb


def planter(x, z, r=0.55):
    """A low round stone planter with a clipped shrub (under STRIP_TALL: it may stand in front of a plot)."""
    h0 = height(x, z)
    C.cyl((x, -z, h0 + 0.17), r, 0.42, 'rim', G, verts=10)
    C.cyl((x, -z, h0 + 0.395), r + 0.04, 0.05, 'rim', G, verts=10)
    o = C.sphere((x, -z, h0 + 0.5), r * 0.78, 'bush', G, segs=8, rings=5, scale=(1, 1, 0.72))
    C.lumpy(o, 0.12, 2.2, int(abs(x * 13 + z * 7)) % 97)
    ROADS['planters'] += 1
    prop_at('planters', x, z, r, occ=r + 0.15)


def signpost(x, z, dirs):
    """road_parts' signpost, its first board along the first way (unit vectors in x, z)."""
    RP.signpost(ENV, x, z, height(x, z), math.atan2(dirs[0][1], dirs[0][0]))
    prop_at('signposts', x, z, 0.8, occ=0.5)


def lamp_ok(x, z, placed, gap):
    return (dry_open(x, z, 0.8, 1.15) and not on_apron(x, z, 0.3) and not in_garden(x, z, 0.5) and walk_dist(x, z) >= 0.9
            and occ_free(x, z, 0.3) and trail_dist(x, z) > 0.7 and all(math.hypot(x - p[0], z - p[1]) >= gap for p in placed))


def lamp(x, z, tx, tz, sd):
    """A tall lamp post facing the road, or a low stone bollard in the strip in front of a plot."""
    if in_strip(x, z, 0.4):
        bollard(x, z)
    else:
        lantern_post(x, z, math.atan2(tx * sd, tz * sd))
        OCC.append((x, z, 0.5))


def avenue_stations():
    """Stations along each avenue every AV_STEP, off the aprons, bridges and forks: (x, z, tangent, normal, k)."""
    out = []
    for r in range(len(PATHS)):
        if not is_avenue(r):
            continue
        pts = run_pts(r, 0.5)
        nrm = normals(pts)
        sa = arc_lengths(pts)
        k, nxt = 0, 1.6
        for (x, z), (nx, nz), s in zip(pts, nrm, sa):
            if s < nxt:
                continue
            nxt = s + AV_STEP
            k += 1
            if on_apron(x, z, 0.6) or in_bridge(x, z, 1.4) or joins_here(r, x, z, 2.2):
                continue
            out.append((x, z, nz, -nx, nx, nz, k, r))
    return out


def build_lanterns():
    """The avenue: pairs of trees and pairs of lamps facing each other across it, in turn (low planters and bollards
    where the strip in front of a plot keeps everything low; a pair is both or neither). The lanes: a lantern only at
    a bend, a fork, a bridge's end or a flight's foot, never at equal steps."""
    placed = []
    for x, z, tx, tz, nx, nz, k, r in avenue_stations():
        tree = k % 2 == 0
        off = RUN_HALF[r] + (AV_TREE_OUT if tree else AV_LAMP_OUT)
        spots = [(x + nx * sd * off, z + nz * sd * off, sd) for sd in (1, -1)]
        low = any(in_strip(px, pz, 1.4 if tree else 0.4) for px, pz, _ in spots)
        if tree:
            if all(math.hypot(px - q[0], pz - q[1]) > 0.5 for px, pz, _ in spots for q in placed) and all(
                    open_lawn(px, pz, 0.0, 1.5, 1.2, 0.9, 0.5) and slope_at(px, pz) < 0.5 and height(px, pz) > 0.15
                    and shore_off(px, pz) < -3.0 and trail_dist(px, pz) > 1.0 for px, pz, _ in spots):
                for px, pz, _ in spots:
                    if low:
                        planter(px, pz)
                    else:
                        AVENUE_TREES.append((px, pz))
                        OCC.append((px, pz, 0.45))
        elif all(lamp_ok(px, pz, [], 0) for px, pz, _ in spots):
            for px, pz, sd in spots:
                if in_strip(px, pz, 0.4):
                    bollard(px, pz)
                else:
                    RP.avenue_lamp(ENV, px, pz, height(px, pz), math.atan2(tz, tx))
                    prop_at('avenueLamps', px, pz, 0.7, occ=0.6)
                placed.append((px, pz))
    gap = 6.0
    spots = []                                      # (priority, x, z, tangent x, tangent z, run)
    for f in FORKS:
        r = f['carrier']
        pts = run_pts(r, 0.5)
        i = min(range(len(pts)), key=lambda n: math.hypot(pts[n][0] - f['x'], pts[n][1] - f['z']))
        j = min(i + 1, len(pts) - 1)
        i = j - 1
        tl = math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]) or 1.0
        spots.append((0, f['x'], f['z'], (pts[j][0] - pts[i][0]) / tl, (pts[j][1] - pts[i][1]) / tl, r))
    for bp in BRIDGE_PLAN:
        if bp['kind'] == 'humpback':                # it carries its own lanterns
            placed += [(bp['x'] + bp['tx'] * sgn * bp['half'], bp['z'] + bp['tz'] * sgn * bp['half']) for sgn in (-1, 1)]
            continue
        for sgn in (-1, 1):
            spots.append((1, bp['x'] + bp['tx'] * sgn * (bp['half'] + 0.9), bp['z'] + bp['tz'] * sgn * (bp['half'] + 0.9),
                          bp['tx'], bp['tz'], bp['path']))
    for x, z, tx, tz, r in STAIR_FEET:
        spots.append((2, x, z, tx, tz, r))
    for r in range(len(PATHS)):
        if is_avenue(r):
            continue
        pts = run_pts(r, 0.5)
        hd = [math.atan2(b[1] - a[1], b[0] - a[0]) for a, b in zip(pts, pts[1:])]
        turn = [ang_diff(hd[min(i + 5, len(hd) - 1)], hd[max(i - 5, 0)]) for i in range(len(hd))]
        for i in range(6, len(hd) - 6):
            if abs(turn[i]) > 0.6 and abs(turn[i]) >= max(abs(t) for t in turn[i - 6:i + 7]):
                (ax, az), (bx, bz) = pts[i], pts[i + 1]
                tl = math.hypot(bx - ax, bz - az)
                spots.append((3, ax, az, (bx - ax) / tl, (bz - az) / tl, r, -1 if turn[i] > 0 else 1))
    for sp in sorted(spots, key=lambda q: q[0]):
        _, x, z, tx, tz, r = sp[:6]
        sides = (sp[6], -sp[6]) if len(sp) > 6 else (1, -1)
        if is_avenue(r) and sp[0] != 1:
            continue
        off = RUN_HALF[r] + 0.7
        for sd in sides:
            px, pz = x - tz * sd * off, z + tx * sd * off
            if lamp_ok(px, pz, placed, gap):
                lamp(px, pz, tx, tz, sd)
                placed.append((px, pz))
                break


def build_signposts():
    """At a plot where three or more paths meet: a signpost with a board for each of up to three ways. At a fork: a
    small round planter in its crotch in the town, a signpost out in the country."""
    for key, p in PLOTS.items():
        runs = [PATHS[r] if s == key else list(reversed(PATHS[r])) for r, (s, e) in enumerate(PATH_ENDS) if key in (s, e)]
        if len(runs) < 3:
            continue
        spots = []
        for k in range(36):
            a = k * math.pi / 18
            for extra in (1.9, 2.4, 2.9):
                sx, sz = p['x'] + (p['r'] + extra) * math.cos(a), p['z'] + (p['r'] + extra) * math.sin(a)
                if (dry_open(sx, sz, 1.0, 1.3) and not in_strip(sx, sz, 0.3) and walk_dist(sx, sz) >= 1.1 and not on_apron(sx, sz, 0.2)
                        and occ_free(sx, sz, 0.4) and not in_garden(sx, sz, 0.5) and trail_dist(sx, sz) > 0.8):
                    spots.append((sx, sz))
        if not spots:
            continue
        x, z = max(spots, key=lambda q: -abs(path_dist(q[0], q[1]) - 1.6) - 0.2 * math.hypot(q[0] - p['x'], q[1] - p['z']))
        dirs = []
        for run in runs[:3]:
            far = C.resample(run, 3.0)[1]
            dx, dz = far[0] - p['x'], far[1] - p['z']
            dl = math.hypot(dx, dz)
            dirs.append((dx / dl, dz / dl))
        signpost(x, z, dirs)
    for f in FORKS:
        ROADS['forks'] += 1
        if f['crotch'] is None:
            continue
        x, z = f['crotch']
        if not occ_free(x, z, 0.3) or water_dist(x, z) < 1.0:
            continue
        if in_strip(x, z, 1.3):
            planter(x, z, 0.5)
        elif town_k(x, z) > 0.25:
            RP.fork_planter(ENV, x, z, height(x, z), math.atan2(z - f['z'], x - f['x']))
            ROADS['planters'] += 1
            prop_at('planters', x, z, 1.25, occ=1.35)
        else:
            p = PLOTS[f['plot']]
            dirs = []
            for r in (f['carrier'], f['joiner']):
                pts = C.resample(PATHS[r] if PATH_ENDS[r][0] == f['plot'] else PATHS[r][::-1], 0.5)
                i = min(range(len(pts)), key=lambda n: math.hypot(pts[n][0] - x, pts[n][1] - z))
                q = pts[min(i + 8, len(pts) - 1)]
                dl = math.hypot(q[0] - x, q[1] - z) or 1.0
                dirs.append(((q[0] - x) / dl, (q[1] - z) / dl))
            dl = math.hypot(p['x'] - x, p['z'] - z)
            dirs.append(((p['x'] - x) / dl, (p['z'] - z) / dl))
            signpost(x, z, dirs)


def crate_at(x, z, base, size, yaw):
    C.box((x, -z, base + size / 2), (size, size, size), 'timber', G, rot=(0, 0, yaw), bevel=0.03)
    C.box((x, -z, base + size / 2), (size + 0.02, size * 0.12, size + 0.02), 'timber_dark', G, rot=(0, 0, yaw))
    C.box((x, -z, base + size / 2), (size * 0.12, size + 0.02, size + 0.02), 'timber_dark', G, rot=(0, 0, yaw))
    prop_at('crates', x, z, size)


def barrel_at(x, z, base, hh=0.8, r=0.3):
    o = C.cyl((x, -z, base + hh / 2), r, hh, 'timber', G, verts=12)
    for v in o.data.vertices:
        k = 1 + 0.14 * (1 - (v.co.z / (hh / 2)) ** 2)
        v.co.x *= k
        v.co.y *= k
    o.data.update()
    for up in (0.16, hh - 0.16):
        C.cyl((x, -z, base + up), r * 1.1, 0.05, 'iron', G, verts=12)
    prop_at('barrels', x, z, r)


def boat_at(x, z, base, yaw):
    """A rowing boat: a closed shell (outer hull, inner hull, rim), two thwarts and two oars shipped inside."""
    xs = (-1.25, -1.0, -0.35, 0.45, 0.95, 1.3)
    ws = (0.3, 0.42, 0.52, 0.47, 0.3, 0.05)
    verts, faces = [], []
    for sx, w in zip(xs, ws):
        verts += [(sx, -w, 0.42), (sx, -0.6 * w, 0.0), (sx, 0.6 * w, 0.0), (sx, w, 0.42),
                  (sx, -w + min(0.05, w * 0.5), 0.42), (sx, -0.5 * w, BOAT_FLOOR), (sx, 0.5 * w, BOAT_FLOOR), (sx, w - min(0.05, w * 0.5), 0.42)]
    for i in range(len(xs) - 1):
        a, b = 8 * i, 8 * (i + 1)
        for j in range(3):
            faces.append((a + j, a + j + 1, b + j + 1, b + j))
            faces.append((a + 4 + j, b + 4 + j, b + 5 + j, a + 5 + j))
        faces.append((a, b, b + 4, a + 4))
        faces.append((a + 3, a + 7, b + 7, b + 3))
    last = 8 * (len(xs) - 1)
    for a in (0, last):
        faces += [(a, a + 1, a + 2, a + 3), (a + 4, a + 5, a + 6, a + 7), (a, a + 3, a + 7, a + 4)]
    me = bpy.data.meshes.new('boat')
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('boat', me)
    bpy.context.collection.objects.link(o)
    o.location = (x, -z, base)
    o.rotation_euler = (0, 0, yaw)
    C.reg(o, 'timber', G, smooth=False)
    ca, sa = math.cos(yaw), math.sin(yaw)
    for along in (-0.45, 0.45):
        C.box((x + ca * along, -z + sa * along, base + 0.3), (0.16, 0.86, 0.04), 'timber_dark', G, rot=(0, 0, yaw))
    for side in (-0.16, 0.16):
        C.box((x - sa * side, -z + ca * side, base + 0.34), (1.7, 0.05, 0.04), 'timber_dark', G, rot=(0, 0, yaw + 0.06 * side / 0.16))
    prop_at('boats', x, z, 1.4)
    PROPS['boatFloor'] = base + BOAT_FLOOR
    if PROPS['boatFloor'] <= SEA:
        raise RuntimeError('the sea plane (%.2f) covers the boat floor (%.2f)' % (SEA, PROPS['boatFloor']))


def build_cargo():
    """Cargo stacked on the pier's land end, and a rowing boat moored at the pier's end."""
    x0, pz, deck = PIER['x0'], PIER['z'], PIER['top']
    crate_at(x0 - 1.0, pz - 0.55, deck, 0.6, 0.15)
    crate_at(x0 - 1.7, pz - 0.5, deck, 0.5, -0.2)
    crate_at(x0 - 1.05, pz - 0.55, deck + 0.6, 0.45, 0.5)
    barrel_at(x0 - 1.2, pz + 0.6, deck)
    barrel_at(x0 - 1.9, pz + 0.55, deck, hh=0.7, r=0.26)
    boat_at(PIER['x1'] + 1.6, pz + 1.95, SEA - 0.04, 0.1)


# ---------------------------------------------------------------- the stone shore
def shore_run(step=0.0012):
    """Outline samples (arc length, x, z, tangent x, tangent z) all the way round."""
    pts, th = [], -math.pi
    while th < math.pi:
        x, z = outline_xz(th)
        x2, z2 = outline_xz(th + 0.0005)
        tl = math.hypot(x2 - x, z2 - z)
        pts.append((x, z, (x2 - x) / tl, (z2 - z) / tl))
        th += step
    out, acc = [], 0.0
    for i, p in enumerate(pts):
        if i:
            acc += math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])
        out.append((acc,) + p)
    return out


def at_arc(run, s):
    lo, hi = 0, len(run) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if run[mid][0] < s:
            lo = mid
        else:
            hi = mid
    a, b = run[lo], run[hi]
    t = (s - a[0]) / max(b[0] - a[0], 1e-9)
    return a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3], a[4]


def shore_skip(x, z, pad=0.0):
    d, _, half = river_at(x, z)
    return cove_k(x, z) > 0.01 or plot_gap(x, z) < 1.0 + pad or pier_gap(x, z) < 0.6 + pad or d < half + 1.7 + pad


def shore_block(x, z, yaw, L, D, H, top, seed, mkey='shore'):
    o = C.shore_block((x, -z), yaw, L, D, H, top, seed)
    bm = bmesh.new()                                # its underside (base and lower chamfers) is never seen: drop it
    bm.from_mesh(o.data)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.3], context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    if mkey != 'shore':
        C.reg(o, mkey, G, smooth=False)
        C.PARTS.pop()                               # reg appended it a second time
    C.GROUP[o.name] = G
    SHORE_OBJS.append(o)
    return o


def build_shore():
    """Dressed stone blocks in tiers round the whole island, as on the old island: the top course stands a little
    proud of the lawn, the lower courses step down into the sea. Where the land behind is high, only the foot of the
    cliff gets blocks. A gap for the cove beside the dock and the river's mouth, a big boulder at each end."""
    run = shore_run()
    total = run[-1][0]
    rr = random.Random(500)
    seed = 1000
    for ti, off, Lr, Dr, H, gap in SHORE_TIERS:
        s = rr.uniform(0, 0.6)
        while s < total:
            L = rr.uniform(*Lr)
            x, z, tx, tz = at_arc(run, s)
            nx, nz = tz, -tx                        # outward
            dd = off + rr.uniform(-0.15, 0.15)
            cx, cz = x + nx * dd, z + nz * dd
            seed += 1
            s += L * gap * rr.uniform(0.9, 1.1)
            if shore_skip(cx, cz):
                continue
            h_in = height(x - nx * 2.9, z - nz * 2.9)
            cliff = h_in > CLIFF_FROM
            t0, t2 = h_in + rr.uniform(0.18, 0.42), SEA + rr.uniform(0.3, 0.5)
            if ti == 0:
                if cliff:
                    continue
                top, hh = t0, H
            elif ti == 1:
                if cliff:
                    continue
                top = (h_in + 0.3 + t2) / 2 + rr.uniform(-0.1, 0.1)
                hh = max(H, top - t2 + 0.6)
            elif ti == 2:
                top, hh = t2, H
            else:
                top, hh = SEA + rr.uniform(0.08, 0.28), H
            shore_block(cx, cz, math.atan2(-tz, tx), L, rr.uniform(*Dr), hh * rr.uniform(0.92, 1.08), top, seed)
            if ti == 0:
                SHORE_TOPS.append((cx, cz, top))
            PROPS['shoreBlocks'] += 1
    s = 3.0
    while s < total - 1:                            # big boulders breaking the rhythm
        x, z, tx, tz = at_arc(run, s)
        s += rr.uniform(6.0, 9.0)
        dd = rr.uniform(-0.3, 0.4)
        cx, cz = x + tz * dd, z - tx * dd
        seed += 1
        if shore_skip(cx, cz):
            continue
        sz = rr.uniform(0.95, 1.35)
        SHORE_OBJS.append(C.boulder(cx, -cz, sz, seed, mkey='shore', G='shore', z=SEA + 0.35, sub=1, flat=rr.uniform(0.85, 1.0)))
    ends = [outline_xz(COVE_TH + sgn * (COVE_HALF + COVE_EDGE * 0.6), -0.6) for sgn in (-1, 1)]
    xm, zm, lm, hm = RIVER[-1]
    for i in range(len(RIVER) - 1, 0, -1):          # the river's mouth: where its water meets the sea
        if RIVER[i][2] > SEA + 0.05:
            xm, zm, lm, hm = RIVER[i]
            break
    tx, tz = river_tangent(xm, zm)
    ends += [(xm - tz * sgn * (hm + 1.9), zm + tx * sgn * (hm + 1.9)) for sgn in (-1, 1)]
    for k, (x, z) in enumerate(ends):
        seed += 1
        SHORE_OBJS.append(C.boulder(x, -z, 1.35, seed, mkey='shore', G='shore', z=max(SEA + 0.2, height(x, z) - 0.6), sub=1, flat=0.9))


def build_sea_rocks():
    """Three or four dressed sea rocks standing on the sea bed off the shore."""
    rr = random.Random(950)
    for k, (deg, out, tall) in enumerate(SEA_ROCKS):
        x, z = outline_xz(math.radians(deg), out)
        yaw = rr.uniform(0, 3.1)
        bottom = SEABED - 0.3
        top = SEA + tall * 0.6
        shore_block(x, z, yaw, 2.4, 2.0, top - bottom, top, 9000 + 10 * k)
        top2 = SEA + tall
        shore_block(x + rr.uniform(-0.3, 0.3), z + rr.uniform(-0.3, 0.3), yaw + rr.uniform(0.2, 0.5), 1.5, 1.3, top2 - top + 0.6, top2, 9001 + 10 * k)
        for j in range(3):
            a = yaw + j * 2.1 + rr.uniform(-0.3, 0.3)
            px, pz = x + 1.5 * math.cos(a), z + 1.5 * math.sin(a)
            t = SEA + rr.uniform(0.15, 0.55)
            shore_block(px, pz, a + 1.2, rr.uniform(1.0, 1.4), rr.uniform(0.8, 1.1), t - bottom, t, 9002 + 10 * k + j)
        PROPS['seaRocks'] += 1


# ---------------------------------------------------------------- cobbles and stone steps
PIECES = {}             # mkey -> (verts, faces): small solids gathered into one mesh per key (kerbs, slabs, walls)


def add_piece(mkey, verts, quads, up=False):
    """Add a solid (or, with up, an open surface) to the key's gathered mesh; every face turned outward from the
    piece's centre (or up)."""
    vs, fs = PIECES.setdefault(mkey, ([], []))
    base = len(vs)
    cx = sum(v[0] for v in verts) / len(verts)
    cy = sum(v[1] for v in verts) / len(verts)
    cz = sum(v[2] for v in verts) / len(verts)
    for q in quads:
        nx = ny = nz = 0.0
        for i in range(len(q)):                  # Newell's normal
            ax, ay, az = verts[q[i]]
            bx, by, bz = verts[q[(i + 1) % len(q)]]
            nx += (ay - by) * (az + bz)
            ny += (az - bz) * (ax + bx)
            nz += (ax - bx) * (ay + by)
        if up:
            out = nz
        else:
            fx = sum(verts[i][0] for i in q) / len(q) - cx
            fy = sum(verts[i][1] for i in q) / len(q) - cy
            fz = sum(verts[i][2] for i in q) / len(q) - cz
            out = nx * fx + ny * fy + nz * fz
        fs.append(tuple(base + i for i in (q if out >= 0 else q[::-1])))
    vs.extend(verts)


def flush_pieces():
    for mkey, (vs, fs) in sorted(PIECES.items()):
        if fs:
            C.mesh('pieces_' + mkey, vs, fs, mkey, G, smooth=False)
    PIECES.clear()


def block(mkey, a0, a1, h0, h1):
    """A block without a bottom: (inner, outer) ground points at its two ends a0 and a1 (x, z), from h0 (bottom) to
    h1 (top), one value per end."""
    (i0, o0), (i1, o1) = a0, a1
    v = [(i0[0], -i0[1], h0[0]), (o0[0], -o0[1], h0[0]), (o1[0], -o1[1], h0[1]), (i1[0], -i1[1], h0[1]),
         (i0[0], -i0[1], h1[0]), (o0[0], -o0[1], h1[0]), (o1[0], -o1[1], h1[1]), (i1[0], -i1[1], h1[1])]
    add_piece(mkey, v, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])


def ribbon_pieces(r, step):
    """The drawn part of run r cut where it enters an apron, a bridge or the water: lists of points."""
    def off(x, z):
        if on_apron(x, z, -0.45) or in_bridge(x, z, -0.12) or water_dist(x, z) < 0.3:
            return True
        on = stair_u(x, z) if LEVELS else None                 # under a stair's steps there is no road to draw
        return on is not None and 0.3 < on[1] < on[0]['L'] - 0.3
    pieces, piece, last = [], [], None
    for q in run_pts(r, step):
        out = off(*q)
        if last is not None and last[1] != out:                # the road's end exactly where it is cut
            a, b = (last[0], q) if out else (q, last[0])
            for _ in range(5):
                m = lerp2(a, b, 0.5)
                a, b = (a, m) if off(*m) else (m, b)
            if math.hypot(a[0] - (last[0] if out else q)[0], a[1] - (last[0] if out else q)[1]) > 0.05:
                piece.append(a)
        last = (q, out)
        if out:
            if len(piece) > 1:
                pieces.append(piece)
            piece = []
        else:
            piece.append(q)
    if len(piece) > 1:
        pieces.append(piece)
    return pieces


def tuck(r, x, z):
    """How far a joining road's ribbon sinks under its carrier's at a fork (0 elsewhere)."""
    for f in FORKS:
        if f['joiner'] == r and math.hypot(x - f['x'], z - f['z']) < 5.0:
            d = path_near_run(x, z, f['carrier'])
            return 0.035 * (1.0 - smoothstep(RUN_HALF[f['carrier']], RUN_HALF[f['carrier']] + 0.5, d))
    return 0.0


def path_near_run(x, z, r):
    """Distance to run r's centre line."""
    best = 1e9
    for (ax, az), (bx, bz) in zip(PATHS[r], PATHS[r][1:]):
        if abs(ax - x) > 6 or abs(az - z) > 6:
            continue
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / l2))
        best = min(best, math.hypot(x - ax - t * vx, z - az - t * vz))
    return best


def joins_here(r, x, z, pad):
    """True where a joining road meets run r (the carrier) at a fork: its kerb opens there."""
    for f in FORKS:
        if f['carrier'] == r and math.hypot(x - f['x'], z - f['z']) < 8.0:
            for q in run_pts(f['joiner'], 0.5):
                if math.hypot(x - q[0], z - q[1]) < RUN_HALF[f['joiner']] + pad:
                    return True
    return False


ROADS = dict(avenueSlabs=0, kerbs=0, trailStones=0, forks=0, planters=0, squares=0, wallPieces=0, views=0)


def build_paths():
    """The roads, a few centimetres proud of the grass and following the ground; each ends inside an apron, at a
    bridge's deck or (a joining road) under its carrier at a fork. A lane: cobbles with an uneven edge. The avenue:
    cobbles under a middle band of light stone slabs, and a raised dressed kerb on each side."""
    for r in range(len(PATHS)):
        av = is_avenue(r)
        for pc in ribbon_pieces(r, 0.4):
            verts, faces = [], []
            n = len(pc)
            for i, ((qx, qz), (nx, nz)) in enumerate(zip(pc, normals(pc))):
                if av:
                    wl = wr = RUN_HALF[r]
                else:
                    wl, wr = path_half(qx, qz, 1.3 + r), path_half(qx, qz, 7.1 + r)
                sink = tuck(r, qx, qz)
                for u in (1.0, 0.5, 0.0, -0.5, -1.0):
                    w = wl if u > 0 else wr
                    px, pz = qx + nx * u * w, qz + nz * u * w
                    # the highest ground round the point: on a crease the ground's grid never shows through
                    hg = max(height(px, pz), *(height(px + ox, pz + oz) for ox, oz in ((0.25, 0.0), (-0.25, 0.0), (0.0, 0.25), (0.0, -0.25))))
                    verts.append((px, -pz, hg + COBBLE_UP - 0.022 * u * u - sink))
            for i in range(n - 1):
                for k in range(4):
                    a = i * 5 + k
                    faces.append((a, a + 1, a + 6, a + 5))
            surface('path', verts, faces, 'cobble')
            if av:
                avenue_dress(r, pc)


SLAB_HALF, KERB_W, KERB_UP = 0.62, 0.2, 0.12


def avenue_dress(r, pc):
    """The avenue's middle band of slabs (about 0.75 long, small joints between them) and its two kerbs, in pieces
    about 0.8 long that follow the ground."""
    pts = C.resample(pc, 0.4)
    nrm = normals(pts)
    half = RUN_HALF[r]
    rr = random.Random(5100 + r)
    # slabs: every second point to the next but one (0.8), a 0.05 joint
    for i in range(0, len(pts) - 2, 2):
        (ax, az), (bx, bz) = pts[i], pts[i + 2]
        tl = math.hypot(bx - ax, bz - az)
        tx, tz = (bx - ax) / tl, (bz - az) / tl
        a0 = (ax + tx * 0.025, az + tz * 0.025)
        a1 = (bx - tx * 0.025, bz - tz * 0.025)
        (n0x, n0z), (n1x, n1z) = nrm[i], nrm[i + 2]
        corner = [(a0[0] + n0x * SLAB_HALF, a0[1] + n0z * SLAB_HALF), (a1[0] + n1x * SLAB_HALF, a1[1] + n1z * SLAB_HALF),
                  (a1[0] - n1x * SLAB_HALF, a1[1] - n1z * SLAB_HALF), (a0[0] - n0x * SLAB_HALF, a0[1] - n0z * SLAB_HALF)]
        lift = rr.uniform(0.008, 0.02)
        top = [(x, -z, height(x, z) + COBBLE_UP + lift) for x, z in corner]
        low = [(x, -z, height(x, z) + COBBLE_UP - 0.03) for x, z in corner]
        add_piece('slab', low + top, [(4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6)])
        ROADS['avenueSlabs'] += 1
    # kerbs: pieces two points long (0.8) on each side, a 0.03 joint, open where a road joins at a fork
    for side in (1, -1):
        for i in range(0, len(pts) - 2, 2):
            ends = []
            for j, back in ((i, 1), (i + 2, -1)):
                (qx, qz), (nx, nz) = pts[j], nrm[j]
                tx, tz = nz, -nx
                cx, cz = qx + tx * back * 0.015, qz + tz * back * 0.015
                inner = (cx + nx * side * (half - KERB_W), cz + nz * side * (half - KERB_W))
                outer = (cx + nx * side * (half + 0.01), cz + nz * side * (half + 0.01))
                ends.append((inner, outer))
            mx = (ends[0][0][0] + ends[1][1][0]) / 2
            mz = (ends[0][0][1] + ends[1][1][1]) / 2
            if joins_here(r, mx, mz, 0.35) or water_dist(mx, mz) < 0.4:
                continue
            h0 = [min(height(*ends[k][0]), height(*ends[k][1])) - 0.05 for k in (0, 1)]
            h1 = [max(height(*ends[k][0]), height(*ends[k][1])) + COBBLE_UP + KERB_UP for k in (0, 1)]
            block('slab', ends[0], ends[1], h0, h1)
            ROADS['kerbs'] += 1


def build_aprons():
    """A cobbled ring round every plot (in place of a bare halo); the breeding plot's widens to the south into a small
    square where its three paths leave."""
    for key, p in PLOTS.items():
        if key in MEADOW_PLOTS:
            continue
        plaza = key in SQUARES
        seg = 112 if plaza else 64
        rings = [0.0, 0.2, 0.4, 0.6, 0.8, 1.0] if plaza else [0.0, 0.5, 1.0]
        if key == 'dock':                                          # its square climbs to the roads: a finer surface under its bands
            rings = [j / 10 for j in range(11)]
        verts, faces = [], []
        for k in range(seg):
            th = 2 * math.pi * k / seg
            w = apron_w(key, th)
            for f in rings:
                rad = p['r'] + 0.02 + f * (w - 0.02)
                x, z = p['x'] + rad * math.cos(th), p['z'] + rad * math.sin(th)
                verts.append((x, -z, height(x, z) + APRON_UP - 0.006 * f))
        nr = len(rings)
        for k in range(seg):
            for j in range(nr - 1):
                a, b = k * nr + j, ((k + 1) % seg) * nr + j
                faces.append((a, a + 1, b + 1, b))
        surface('apron_' + key, verts, faces, 'cobble')


STAIR_FEET = []          # (x, z, tangent x, tangent z, run): the lower end of each flight of steps


def build_steps():
    """Stone steps where a path climbs steeply: level slabs across the road, each standing proud of the slope. A
    flight's foot is kept for a lantern."""
    for r in range(len(PATHS)):
        pts = run_pts(r, 0.42)
        prev = False
        flight = []
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            mx, mz = (ax + bx) / 2, (az + bz) / 2
            ha, hb = height(ax, az), height(bx, bz)
            tl = math.hypot(bx - ax, bz - az)
            step = not (on_apron(mx, mz, 0.2) or in_bridge(mx, mz, 0.5)) and abs(hb - ha) / tl >= STEEP
            if step:
                top = max(ha, hb) + COBBLE_UP + 0.02
                low = min(ha, hb) - 0.03
                yaw = math.atan2(-(bz - az), bx - ax)
                C.box((mx, -mz, (top + low) / 2), (tl + 0.03, 2 * RUN_HALF[r] - 0.15, top - low), 'shore', G, rot=(0, 0, yaw), bevel=0.03)
                PROPS['steps'] += 1
                flight.append((ax, az, bx, bz, ha, hb))
            elif prev and flight:
                ax0, az0, bx0, bz0, ha0, hb0 = flight[0] if flight[0][4] < flight[-1][5] else flight[-1]
                lo = (ax0, az0) if ha0 < hb0 else (bx0, bz0)
                tl = math.hypot(bx0 - ax0, bz0 - az0)
                STAIR_FEET.append((lo[0], lo[1], (bx0 - ax0) / tl, (bz0 - az0) / tl, r))
                flight = []
            prev = step


# ---------------------------------------------------------------- Round 5: faces between the levels and in the gorges
FACES = dict(dressed=0.0, rock=0.0, gorge=0.0, buttresses=0, blocks=0, stairs=0, treads=0, cheeks=0, why={})
COURSE = 0.5            # a dressed wall's course height (blocks 0.9 to 1.5 long, every other course offset)
WALL_FRONT, WALL_BACK = 0.45, 0.6   # a wall's front and back from the centre of its ground step (WALL_G inside it)
COPING = 0.12           # its coping slab's thickness, standing this much over the lawn behind
LAYER = 0.65            # a rock ledge's layer height


def inv_ss(f):
    """t in 0..1 with smoothstep(0, 1, t) = f."""
    f = min(1.0, max(0.0, f))
    return 0.5 - math.sin(math.asin(1.0 - 2.0 * f) / 3.0)


def dressed_at(i, x, z):
    """The brief's dressed stretches: edge 1 from x -46 to 44, edge 2 from x -40 to 13, and anywhere within 6 of a
    plot or a road."""
    return ((i == 0 and -46.0 <= x <= 44.0) or (i == 1 and -40.0 <= x <= 13.0) or plot_gap(x, z) < 6.0
            or path_dist(x, z) < 6.0)


def face_clear(x, z):
    """A face may stand here: on the island, off the water, the plots, the roads and the bridges."""
    return (island_f(x, z) < 0.95 and water_dist(x, z) > 1.6 and plot_gap(x, z) > 0.6
            and road_gap(x, z) > 0.45 and not in_bridge(x, z, 0.8))


def road_gap(x, z):
    """Distance from the nearest road's edge (its own width: the main stair is wider than its lane)."""
    best = 9.0
    for n in ROAD_PROF['cells'].get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        p = ROAD_PROF['pts'][n]
        best = min(best, math.hypot(x - p[0], z - p[1]) - p[3])
    return best


def face_runs(samples, least=9):
    """Cut a list of face samples (None where no face stands) into runs of at least `least` samples."""
    runs, cur = [], []
    for q in samples + [None]:
        if q is None:
            if len(cur) >= least:
                runs.append(cur)
            cur = []
        else:
            cur.append(q)
    return runs


def lerp2(a, b, t):
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t))


def strip_at(run, sa):
    """(x, z, nx, nz, lo, hi, front, back, dressed) interpolated at arc length sa along a run of samples."""
    for a, b in zip(run, run[1:]):
        if sa <= b['s'] or b is run[-1]:
            t = max(0.0, min(1.0, (sa - a['s']) / ((b['s'] - a['s']) or 1e-9)))
            return {k: (lerp(a[k], b[k], t) if isinstance(a[k], float) else a[k]) for k in a}
    return run[-1]


def wall_strip(run, rr, mkey='wall'):
    """A dressed retaining wall along a run: coursed blocks (0.9 to 1.5 long, every other course offset, the lowest
    mossy) from below the low ground to just under the high lawn, a coping over its whole top, 0.13 thick,
    standing 0.08 over the lawn, a square pier where it ends in the open. Its height follows the ground on
    both sides, so where the edge turns into a bank or a split the wall lowers into the slope."""
    s0, s1 = run[0]['s'], run[-1]['s']
    n = max(2, int(round(max(q['hi'] - q['lo'] for q in run) / COURSE)))
    for c in range(n):
        sa = s0 - (0.0 if c % 2 == 0 else rr.uniform(0.3, 0.6))
        while sa < s1 - 0.05:
            sb = min(s1, sa + rr.uniform(0.9, 1.5))
            p, q = strip_at(run, max(sa, s0)), strip_at(run, sb)
            ends = []
            for e in (p, q):
                top = e['hi'] - 0.05
                lo = e['lo'] - 0.3 if c == 0 else lerp(e['lo'], top, c / n) - 0.01
                hi = lerp(e['lo'], top, (c + 1) / n)
                ends.append((lo, hi))
            jut = rr.uniform(-0.03, 0.03)
            sec = [((e['x'] + e['nx'] * e['back'], e['z'] + e['nz'] * e['back']),
                    (e['x'] + e['nx'] * (e['front'] + jut), e['z'] + e['nz'] * (e['front'] + jut))) for e in (p, q)]
            block('wall_moss' if c == 0 else mkey, sec[0], sec[1], (ends[0][0], ends[1][0]), (ends[0][1], ends[1][1]))
            FACES['blocks'] += 1
            sa = sb
    sa = s0
    while sa < s1 - 0.05:                                            # the coping
        sb = min(s1, sa + rr.uniform(0.7, 1.0))
        p, q = strip_at(run, sa), strip_at(run, sb)
        sec = [((e['x'] + e['nx'] * (e['back'] + 0.04), e['z'] + e['nz'] * (e['back'] + 0.04)),
                (e['x'] + e['nx'] * (e['front'] - 0.05), e['z'] + e['nz'] * (e['front'] - 0.05))) for e in (p, q)]
        block('coping', sec[0], sec[1], (p['hi'] - 0.05, q['hi'] - 0.05), (p['hi'] + 0.08, q['hi'] + 0.08))
        sa = sb + 0.02
    for e in (run[0], run[-1]):                                      # a pier where the wall ends in the open
        if not e.get('joined') and e['hi'] - e['lo'] > 0.5:
            m, w = (e['front'] + e['back']) / 2, e['back'] - e['front'] + 0.14
            newel(e['x'] + e['nx'] * m, e['z'] + e['nz'] * m, math.atan2(e['nz'], e['nx']), e['lo'] - 0.4, e['hi'] + 0.16, w=w, along=0.7)
    FACES['dressed'] += s1 - s0


def ledge_strip(run, rr, mkey='rock', lip=True):
    """Layered rock ledges along a run: layers of LAYER, each one stepping back as the ground's face does, 1.5 to 3
    long with uneven fronts and tilted tops; a few loose stones at the foot."""
    s0, s1 = run[0]['s'], run[-1]['s']
    n = max(1, int(round(max(q['hi'] - q['lo'] for q in run) / LAYER)))
    for c in range(n):
        sa = s0 + (0.0 if c % 2 == 0 else -rr.uniform(0.4, 0.9))
        while sa < s1 - 0.05:
            sb = min(s1, sa + rr.uniform(1.5, 3.0))
            p, q = strip_at(run, max(sa, s0)), strip_at(run, sb)
            ends, sec = [], []
            jut = rr.uniform(-0.12, 0.18)
            for e in (p, q):
                lo = e['lo'] - 0.3 if c == 0 else lerp(e['lo'], e['hi'], c / n) - 0.05
                hi = lerp(e['lo'], e['hi'], (c + 1) / n) + rr.uniform(-0.08, 0.06) - (0.06 if c == n - 1 else 0.0)
                ends.append((lo, hi))
                fr = e['front_at'](c + 1, n) - jut
                sec.append(((e['x'] + e['nx'] * e['back'], e['z'] + e['nz'] * e['back']),
                            (e['x'] + e['nx'] * fr, e['z'] + e['nz'] * fr)))
            block(mkey, sec[0], sec[1], (ends[0][0], ends[1][0]), (ends[0][1], ends[1][1]))
            FACES['blocks'] += 1
            sa = sb + 0.05
    sa = s0 + rr.uniform(0.5, 3.0)
    while sa < s1:                                                   # loose stones at the foot
        e = strip_at(run, sa)
        fr = e['front_at'](0, n) - rr.uniform(0.3, 0.9)
        rock(e['x'] + e['nx'] * fr, e['z'] + e['nz'] * fr, rr.uniform(0.25, 0.45), e['lo'] + 0.1, rr.randint(0, 999), mkey='crag')
        sa += rr.uniform(3.0, 7.0)
    return s1 - s0


def plan_edge_faces(i):
    """Faces along level edge i: for each face of its stretches (a wall's one, a split's two), samples every 0.5 where
    the kind is pure and the spot is clear; dressed or rock by dressed_at; a buttress where a dressed run ends."""
    e = LV_E[i]
    step = LV_H[i + 1] - LV_H[i]
    lines = {'w': [], 'sa': [], 'sb': []}
    s = 0.0
    while s <= e.cum[-1]:
        k, t = e.seg_at(s)
        x, z = e.point(k, t)
        a, b = e.pts[k], e.pts[k + 1]
        vl = math.hypot(b[0] - a[0], b[1] - a[1]) or 1e-9
        nx, nz = (b[1] - a[1]) / vl, -(b[0] - a[0]) / vl          # toward the high side (north)
        w = e.value(k, t)
        wall, split, bank, ledge, off = edge_shape(i, s, x, z)
        for name, wgt, c, frac in (('w', wall, 0.0, 1.0), ('sa', split, -(ledge / 2 + w / 2), 0.5), ('sb', split, ledge / 2 + w / 2, 0.5)):
            q = None
            if wgt >= 0.9 and w < 2.0:
                cx, cz = x + nx * (off + c), z + nz * (off + c)
                lo = height(cx - nx * (WALL_FRONT + 0.6), cz - nz * (WALL_FRONT + 0.6))
                hi = height(cx + nx * (WALL_BACK + 0.35), cz + nz * (WALL_BACK + 0.35))
                clear = face_clear(cx, cz) and face_clear(cx - nx * (WALL_FRONT + 0.4), cz - nz * (WALL_FRONT + 0.4))
                far = height(cx - nx * (WALL_FRONT + 1.2), cz - nz * (WALL_FRONT + 1.2))
                okh = 0.3 < hi - lo < 1.5 * frac * step + 0.3 and far > lo - 0.3    # the face reaches the low ground
                if island_f(cx, cz) < 0.95:
                    FACES['why'][('c' if not clear else '') + ('h' if not okh else '') or 'ok'] = FACES['why'].get(('c' if not clear else '') + ('h' if not okh else '') or 'ok', 0) + 1
                if clear and okh:
                    dr = dressed_at(i, cx, cz)

                    def front_at(j, n, w=w):
                        return -w / 2 + w * inv_ss(j / n) - 0.3
                    q = dict(s=s, x=cx, z=cz, nx=nx, nz=nz, lo=lo, hi=hi, front=-WALL_FRONT, back=WALL_BACK, dressed=dr, front_at=front_at)
            lines[name].append(q)
        s += 0.5
    for name, smp in lines.items():
        # split runs further where dressed turns to rock
        cut = []
        for q in smp:
            if cut and q is not None and cut[-1] is not None and cut[-1]['dressed'] != q['dressed']:
                cut.append(None)
            cut.append(q)
        for run in face_runs(cut, 3):
            run = join_stairs(run)
            if len(run) >= 9 or (len(run) >= 3 and run[0].get('joined') or run[-1].get('joined')):
                FACE_PLAN.append(run)


FACE_PLAN = []          # every planned wall or rock run along the level edges (lists of samples)
BUILT_CELLS = {}        # (x, z) of the dressed walls' and the stairs' middle lines, in 2 x 2 cells


def join_stairs(run):
    """A run that stops short of a stair runs on into the stair's side wall, so no bare strip shows between them."""
    run = list(run)
    for end in (0, -1):
        e, q = run[end], run[1 if end == 0 else -2]
        tl = math.hypot(e['x'] - q['x'], e['z'] - q['z']) or 1e-9
        tx, tz = (e['x'] - q['x']) / tl, (e['z'] - q['z']) / tl
        d, hit = 0.0, False
        while d < 3.4 and not hit:
            d += 0.1
            x, z = e['x'] + tx * d, e['z'] + tz * d
            if plot_gap(x, z) < 0.5 or water_dist(x, z) < 1.0:
                break
            gaps = [stair_gap(x + e['nx'] * o, z + e['nz'] * o) for o in (e['front'], 0.0, e['back'])]
            hit = min(gaps) < 0.1 or max(gaps) < 0.3
        if not hit:
            continue
        k = max(1, int(math.ceil(d / 0.5)))
        new = []
        for j in range(1, k + 1):
            f = d * j / k
            p = dict(e, x=e['x'] + tx * f, z=e['z'] + tz * f, s=e['s'] + (f if end else -f), joined=True)
            new.append(p)
        run = run + new if end else new[::-1] + run
    return run


def stair_gap(x, z):
    """Distance outside a stair's steps (9 when none is near)."""
    best = 9.0
    for cx in (-1, 0, 1):
        for cz in (-1, 0, 1):
            for p in STAIR_CELLS.get((int(math.floor(x / 2.0)) + cx, int(math.floor(z / 2.0)) + cz), ()):
                best = min(best, math.hypot(x - p[0], z - p[1]) - p[3])
    return best


def plan_faces():
    for i in range(len(LV_E)):
        plan_edge_faces(i)
    pts = []
    for run in FACE_PLAN:
        if run[0]['dressed']:
            for a, b in zip(run, run[1:] + run[-1:]):
                pts += [(a['x'], a['z'], 0.0), (lerp(a['x'], b['x'], 0.5), lerp(a['z'], b['z'], 0.5), 0.0)]
    for d in STAIR_DEFS:
        k = int(math.ceil(d['L'] / 0.25))
        pts += [(*stair_at(d, d['L'] * j / k)[:2], d['half']) for j in range(k + 1)]
    for p in pts:
        for cx in (-1, 0, 1):
            for cz in (-1, 0, 1):
                BUILT_CELLS.setdefault((int(math.floor(p[0] / 2.0)) + cx, int(math.floor(p[1] / 2.0)) + cz), []).append(p)


def built_k(x, z):
    """1 beside a dressed wall or a stair (their stone hides the ground's step, so the ground there is lawn), 0 away."""
    best = 9.0
    for px, pz, half in BUILT_CELLS.get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        best = min(best, math.hypot(x - px, z - pz) - half)
    return 1.0 - smoothstep(1.15, 1.6, best)


def gorge_faces(rr):
    """Rock ledges up both sides of the river wherever it runs 1.5 or more below the land beside it (the gorges below
    the falls), off the bridges and the falls."""
    for sg in (-1.0, 1.0):
        smp = []
        s = 0.0
        for i in range(len(RIVER)):
            x, z, level, half = RIVER[i]
            if i:
                s += math.hypot(x - RIVER[i - 1][0], z - RIVER[i - 1][1])
            a, b = RIVER[max(i - 1, 0)], RIVER[min(i + 1, len(RIVER) - 1)]
            tl = math.hypot(b[0] - a[0], b[1] - a[1]) or 1e-9
            nx, nz = -(b[1] - a[1]) / tl * sg, (b[0] - a[0]) / tl * sg      # away from the water
            bank = bank_of(half)
            q = None
            near_fall = any(abs(i - k) < 4 for k, _ in FALL_AT) or i < 8
            if not near_fall and shore_off(x, z) < -6.0:
                top = height(x + nx * (bank + 5.0), z + nz * (bank + 5.0))
                fx, fz = x + nx * (bank + 0.4), z + nz * (bank + 0.4)
                if top - level > 1.5 and not in_bridge(fx, fz, 1.0) and plot_gap(fx, fz) > 1.0 and path_dist(fx, fz) > 1.5:
                    hi = min(top, level + 0.25 + 4.6 * BANK_SLOPE)

                    def front_at(j, n, level=level, hi=hi, bank=bank):
                        y = lerp(level, hi, j / n)
                        return bank + max(0.0, y - level - 0.25) / BANK_SLOPE - 0.35
                    q = dict(s=s, x=x, z=z, nx=nx, nz=nz, lo=level - 0.15, hi=hi - 0.1, front=bank, back=bank + 0.6 + (hi - level) / BANK_SLOPE,
                             dressed=False, front_at=front_at)
            smp.append(q)
        for run in face_runs(smp):
            FACES['gorge'] += ledge_strip(run, rr, mkey='crag')


STAIR_SINK = 0.2        # the ground under a stair lies this far under its ramp, so no grass shows between the treads


def stair_sink(x, z, h):
    best, q = 1e9, None
    for p in STAIR_CELLS.get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        dd = (x - p[0]) ** 2 + (z - p[1]) ** 2
        if dd < best:
            best, q = dd, p
    if q is None or best > (q[3] + 0.12) ** 2 or q[2] - STAIR_SINK >= h:
        return h
    if (x - q[0]) * q[4] + (z - q[1]) * q[5] > 0.1:              # past the stair's head or foot
        return h
    return lerp(h, q[2] - STAIR_SINK, smoothstep(0.85, 1.0, plot_gap(x, z)))     # a plot's flat ground always wins


def plan_stairs():
    """The stairs' ground: points along each stair's slope line, so that the land under its treads lies below them."""
    for d in STAIR_DEFS:
        k = int(math.ceil(d['L'] / 0.2))
        for i in range(k + 1):
            u = d['L'] * i / k
            x, z, _, _ = stair_at(d, u)
            ex, ez = 0.0, 0.0                          # at both ends: the way out of the stair
            if i in (0, k):
                xo, zo, _, _ = stair_at(d, u + (0.5 if i else -0.5))
                ex, ez = (xo - x) / 0.5, (zo - z) / 0.5
            p = (x, z, stair_ramp(d, u), d['half'], ex, ez)
            for cx in range(int(math.floor((x - d['half'] - 0.2) / 2.0)), int(math.floor((x + d['half'] + 0.2) / 2.0)) + 1):
                for cz in range(int(math.floor((z - d['half'] - 0.2) / 2.0)), int(math.floor((z + d['half'] + 0.2) / 2.0)) + 1):
                    STAIR_CELLS.setdefault((cx, cz), []).append(p)


def stair_u(x, z, pad=0.0):
    """(stair, u along it) of a point on a stair's width (+ pad), or None."""
    for d in STAIR_DEFS:
        x0, z0, _, _ = stair_at(d, d['L'] / 2)
        if math.hypot(x - x0, z - z0) > d['L'] + 3.0:
            continue
        k = int(math.ceil(d['L'] / 0.1))
        best, u = min((math.hypot(x - q[0], z - q[1]), d['L'] * i / k) for i in range(k + 1) for q in (stair_at(d, d['L'] * i / k),))
        if best < d['half'] + pad:
            return d, u
    return None


def build_stairs():
    for d in STAIR_DEFS:
        stair(d)


def road_y(x, z):
    best, y = 1e9, None
    for n in ROAD_PROF['cells'].get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        p = ROAD_PROF['pts'][n]
        dd = (x - p[0]) ** 2 + (z - p[1]) ** 2
        if dd < best:
            best, y = dd, p[2]
    return height(x, z) if y is None else y


TREAD_UP = 0.07         # a tread's top over the slope's step: level with the cobbles at both ends
CHEEK_T, CHEEK_UP = 0.46, 0.42      # a stair's side wall: its thickness, and its top over the slope line
NEWEL = 0.62            # the square pier at each end of a side wall and wherever it changes height


def stair(d):
    """One stair: solid steps of two stones each (an overhanging front edge, a joint that alternates), paved landings,
    and on each side a wall under a stone coping between square piers. Where the land beside it is low the wall
    follows the slope; where the stair is cut into high land it is a level retaining wall up to the lawn."""
    half, L = d['half'], d['L']
    rr = random.Random(int(abs(d['foot']) * 100) + 31 * d['run'])

    def edge(u, b):
        x, z, nx, nz = stair_at(d, u)
        return x + nx * b, z + nz * b

    def slab(mkey, u0, u1, b0, b1, lo, hi):
        block(mkey, (edge(u0, b0), edge(u0, b1)), (edge(u1, b0), edge(u1, b1)), (lo, lo), (hi, hi))
    under = lambda u0, u1: min(height(*edge(u, b)) for u in (u0, u1) for b in (-half, 0.0, half)) - 0.25
    prev = None
    for u0, u1, h0, h1, n in d['flights']:
        if prev is not None:                                  # the landing: two rows of paving on a solid base
            top = h0 + TREAD_UP
            slab('riser', prev, u0 + 0.05, -half - 0.03, half + 0.03, under(prev, u0), top - 0.07)
            um = (prev + u0) / 2
            for ua, ub, c in ((prev, um, 0.12), (um, u0, -0.2)):
                for ba, bb in ((-half - 0.02, c * half), (c * half, half + 0.02)):
                    slab('slab', ua + 0.008, ub - 0.008, ba + 0.008, bb - 0.008, top - 0.07, top + rr.uniform(-0.006, 0.006))
            STAIRS.append((edge(prev, 0.0), edge(u0, 0.0), top, half))
        g, rise = (u1 - u0) / n, (h1 - h0) / n
        for k in range(n):
            ua, ub = u0 + k * g, u0 + (k + 1) * g
            top = h0 + (k + 1) * rise + TREAD_UP
            slab('riser', ua, ub + 0.06, -half - 0.03, half + 0.03, under(ua, ub), top - 0.085)
            c = half * ((0.24 if k % 2 else -0.28) + rr.uniform(-0.08, 0.08))
            for ba, bb in ((-half - 0.02, c), (c, half + 0.02)):
                slab('slab', ua - 0.045 + rr.uniform(-0.008, 0.008), ub - 0.01, ba + 0.008, bb - 0.008, top - 0.085, top + rr.uniform(-0.007, 0.007))
            STAIRS.append((edge(ua, 0.0), edge(ub, 0.0), top, half))
            FACES['treads'] += 1
        prev = u1
    for sg in (1.0, -1.0):
        stair_side(d, sg, edge)
    FACES['stairs'] += 1
    if not d['main']:                                # the main stair's lanterns stand on its own piers
        x, z, nx, nz = stair_at(d, -0.9)
        STAIR_FEET.append((x, z, nz, -nx, d['run']))


def stair_side(d, sg, edge):
    """One side wall of a stair (see stair)."""
    half, L = d['half'], d['L']
    step = 0.2
    n = int(math.ceil((L + 0.5) / step))
    us = [-0.25 + (L + 0.5) * i / n for i in range(n + 1)]
    land = [height(*edge(u, sg * (half + 0.95))) for u in us]           # the lawn beside the stair
    ramp = [stair_ramp(d, u) for u in us]
    cut = [g > y + 0.62 for g, y in zip(land, ramp)]
    runs = []                                                           # [first, last, cut]: stretches of one kind
    for i in range(n + 1):
        if runs and runs[-1][2] == cut[i]:
            runs[-1][1] = i
        else:
            runs.append([i, i, cut[i]])
    k = 0
    while len(runs) > 1 and k < len(runs):                              # a stretch under 1.1 joins its longer neighbour
        a, b, c = runs[k]
        if (b - a) * step < (2.6 if k in (0, len(runs) - 1) else 1.4):
            m = k - 1 if k and (k == len(runs) - 1 or runs[k - 1][1] - runs[k - 1][0] >= runs[k + 1][1] - runs[k + 1][0]) else k + 1
            lo, hi = min(k, m), max(k, m)
            runs[lo:hi + 1] = [[runs[lo][0], runs[hi][1], runs[m][2]]]
            k = 0
        else:
            k += 1
    b0, b1 = sg * (half - 0.0), sg * (half + CHEEK_T)
    tops = {}

    def top_line(a, b, c):
        if not c:
            return [max(ramp[i] + CHEEK_UP, min(land[i] + 0.1, ramp[i] + 0.75)) for i in range(a, b + 1)]
        raw = [max(max(land[max(a, i - 3):min(b, i + 3) + 1]) + 0.1, ramp[i] + CHEEK_UP) for i in range(a, b + 1)]      # never under the lawn's edge
        return [sum(raw[max(0, i - 3):i + 4]) / len(raw[max(0, i - 3):i + 4]) for i in range(len(raw))]
    for a, b, c in runs:
        line = top_line(a, b, c)
        tops[a], tops[b] = max(tops.get(a, -99.0), line[0]), max(tops.get(b, -99.0), line[-1])
        i = a
        while i < b:
            j = min(b, i + 4)
            if b - j == 1:
                j = b
            lo = [min(land[m], ramp[m]) - 0.35 for m in (i, j)]
            sec = [(edge(us[m], b0), edge(us[m], b1)) for m in (i, j)]
            hi = [line[m - a] for m in (i, j)]
            block('wall', sec[0], sec[1], tuple(lo), tuple(hi))
            for m0, m1 in ((i, (i + j) // 2), ((i + j) // 2, j)):       # the coping: stones about 0.4 long
                if m1 > m0:
                    ua, ub = us[m0] + 0.008, us[m1] - 0.008
                    sec = [(edge(u, b0 - sg * 0.05), edge(u, b1 + sg * 0.05)) for u in (ua, ub)]
                    block('coping', sec[0], sec[1], (line[m0 - a] - 0.01, line[m1 - a] - 0.01), (line[m0 - a] + 0.09, line[m1 - a] + 0.09))
            FACES['cheeks'] += 1
            i = j
    ends = sorted({runs[0][0], runs[-1][1]} | {q[0] for q in runs[1:]})
    for i in ends:
        u = us[i]
        x, z, nx, nz = stair_at(d, u)
        tops[i] = max(tops.get(i, -99.0), max((tops[q[1]] for q in runs if q[1] == i - 1), default=-99.0))
        newel(x + nx * sg * (half + CHEEK_T / 2 + 0.02), z + nz * sg * (half + CHEEK_T / 2 + 0.02), math.atan2(nz, nx),
              min(land[i], ramp[i]) - 0.4, tops[i] + 0.2, lamp=d['main'] and i in (runs[0][0], runs[-1][1]))


def newel(x, z, yaw, lo, hi, w=NEWEL, lamp=False, along=None):
    """A pier of dressed stone with a two-stone cap, w across its wall (the direction of yaw) and `along` along it (the
    same when not given); with `lamp` a lantern stands on it."""
    d = along or w
    C.box((x, -z, (lo + hi) / 2), (w, d, hi - lo), 'wall', G, rot=(0, 0, -yaw))
    C.box((x, -z, hi + 0.05), (w + 0.14, d + 0.14, 0.1), 'coping', G, rot=(0, 0, -yaw))
    C.box((x, -z, hi + 0.135), (w - 0.08, d - 0.08, 0.07), 'coping', G, rot=(0, 0, -yaw))
    FACES['newels'] = FACES.get('newels', 0) + 1
    if lamp:
        C.box((x, -z, hi + 0.2), (0.16, 0.16, 0.08), 'iron', G)
        RP.lantern(ENV, x, z, hi + 0.42)
        FACES['lamps'] = FACES.get('lamps', 0) + 1


def build_fall_rocks(rr):
    """Rocks at each fall: a boulder each side of the lip, two stacked down each side of the drop, and five or six
    round the pool's rim."""
    for px, pz, pr, plv, k in FALL_POOLS:
        x0, z0, top, half = RIVER[k - 2]
        x1, z1 = RIVER[k][:2]
        tl = math.hypot(x1 - x0, z1 - z0) or 1e-9
        tx, tz = (x1 - x0) / tl, (z1 - z0) / tl
        nx, nz = -tz, tx
        drop = top - plv
        for sg in (-1.0, 1.0):
            for f, sz in ((0.0, 0.75), (0.45, 0.85), (0.85, 0.95)):
                d = half + 0.35 + 0.25 * f
                rock(x0 + nx * sg * d + tx * (0.1 + 0.3 * f), z0 + nz * sg * d + tz * (0.1 + 0.3 * f), sz,
                     top - drop * f + 0.3, rr.randint(0, 999), mkey='crag')
        m = rr.randint(5, 6)
        for j in range(m):
            a = math.atan2(tz, tx) + math.pi * (0.35 + 1.3 * j / (m - 1)) - math.pi * 0.5 + math.pi
            a = math.atan2(tz, tx) + (j / (m - 1) - 0.5) * math.pi * 1.4 + (math.pi if j % 2 else 0.0) * 0.0
            sg = 1.0 if j % 2 else -1.0
            d = pr + rr.uniform(0.1, 0.5)
            ang = math.atan2(nz * sg, nx * sg) + rr.uniform(-0.6, 0.6)
            rock(px + math.cos(ang) * d, pz + math.sin(ang) * d, rr.uniform(0.35, 0.6), plv + rr.uniform(0.15, 0.4), rr.randint(0, 999), mkey='crag')
        FACES['fallRocks'] = FACES.get('fallRocks', 0) + 6 + m


STAIRS = []             # (point a, point b, top, half width) of every tread piece of every stair


def on_stair(x, z):
    """The top of the tread under (x, z), or None off the stairs."""
    for (ax, az), (bx, bz), top, sh in STAIRS:
        if abs(x - ax) > 3 or abs(z - az) > 3:
            continue
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz or 1e-9
        t = ((x - ax) * vx + (z - az) * vz) / l2
        if 0.0 <= t <= 1.0 and abs(-(x - ax) * vz + (z - az) * vx) / math.sqrt(l2) < sh:
            return top
    return None


def build_faces():
    rr = random.Random(905)
    build_fall_rocks(rr)
    for run in FACE_PLAN:
        if run[0]['dressed']:
            wall_strip(run, rr)
        # elsewhere the ground's own rock face stays (layered ledges read as ruined stairs)
    build_stairs()
    print('FACES %s' % json.dumps({k: (round(v, 1) if isinstance(v, float) else v) for k, v in FACES.items()}))


def build_bench_walls():
    """The low retaining wall on the valley side of the hill road's bench: only in runs of 2 units or more, so no
    stub stands alone; open at the viewing place."""
    v = BENCH['view']
    pts = BENCH['pts']
    ok = []
    for i, (x, z, nx, nz, hc, down, cross, r) in enumerate(pts):
        edge = RUN_HALF[r] + BENCH_IN
        wx, wz = x + nx * down * (edge - 0.1), z + nz * down * (edge - 0.1)
        ox, oz = x + nx * down * (edge + 0.7), z + nz * down * (edge + 0.7)
        good = (cross >= BENCH_CROSS and hc - height(ox, oz) > 0.12 and not on_apron(wx, wz, 0.3) and not in_bridge(wx, wz, 0.5)
                and (v is None or math.hypot(wx - v['x'], wz - v['z']) > v['r'] + 0.5))
        ok.append(good)
    i = 0
    while i < len(pts):
        j = i
        while j < len(pts) and ok[j] and pts[j][7] == pts[i][7] and pts[j][5] == pts[i][5]:
            j += 1
        if j - i >= 5:
            for k in range(i, j - 1):
                ends = []
                for x, z, nx, nz, hc, down, cross, r in (pts[k], pts[k + 1]):
                    edge = RUN_HALF[r] + BENCH_IN
                    ends.append(((x + nx * down * (edge - 0.28), z + nz * down * (edge - 0.28)),
                                 (x + nx * down * (edge + 0.02), z + nz * down * (edge + 0.02))))
                h0 = [min(height(*e[0]), height(*e[1])) - 0.2 for e in ends]
                h1 = [pts[k][4] + COBBLE_UP + 0.3, pts[k + 1][4] + COBBLE_UP + 0.3]
                block('rock', ends[0], ends[1], h0, h1)
                ROADS['wallPieces'] += 1
        i = max(j, i + 1)


def build_view():
    """The viewing place at a bend of the hill road: a small paved half round, a parapet along its rim, a bench."""
    v = BENCH['view']
    if v is None:
        return
    seg, rings = 20, (0.0, 0.5, 1.0)
    verts, faces = [], []
    for k in range(seg):
        th = 2 * math.pi * k / seg
        for f in rings:
            rad = f * v['r']
            x, z = v['x'] + rad * math.cos(th), v['z'] + rad * math.sin(th)
            verts.append((x, -z, height(x, z) + COBBLE_UP - 0.01 * f))
    for k in range(seg):
        for j in range(len(rings) - 1):
            a, b = k * len(rings) + j, ((k + 1) % seg) * len(rings) + j
            faces.append((a, a + 1, b + 1, b))
    surface('view', verts, faces, 'cobble')
    out = math.atan2(v['oz'], v['ox'])
    n = 14
    for k in range(n):
        t0 = out - 1.9 + 3.8 * k / n
        t1 = out - 1.9 + 3.8 * (k + 1) / n
        ends = []
        for t in (t0, t1):
            c, sn = math.cos(t), math.sin(t)
            ends.append(((v['x'] + c * (v['r'] - 0.05), v['z'] + sn * (v['r'] - 0.05)), (v['x'] + c * (v['r'] + 0.25), v['z'] + sn * (v['r'] + 0.25))))
        h0 = [min(height(*e[0]), height(*e[1])) - 0.2 for e in ends]
        block('rock', ends[0], ends[1], h0, [v['h'] + 0.5, v['h'] + 0.5])
        ROADS['wallPieces'] += 1
    bench(v['x'] + v['ox'] * 0.25, v['z'] + v['oz'] * 0.25, v['ox'], v['oz'])
    OCC.append((v['x'], v['z'], v['r']))
    ROADS['views'] += 1


def stone(x, z, rad, yaw, rr, mkey='shore'):
    """A flat stepping stone: an uneven six-sided slab a few centimetres proud of the grass."""
    ring = []
    for k in range(6):
        a = yaw + k * math.pi / 3 + rr.uniform(-0.18, 0.18)
        rk = rad * rr.uniform(0.82, 1.08)
        ring.append((x + rk * math.cos(a), z + rk * math.sin(a)))
    lift = rr.uniform(0.03, 0.05)
    hs = [height(px, pz) for px, pz in ring]
    if max(hs) - min(hs) > 0.4:                      # on a steep bank or a lip it would be drawn out down the face
        return
    top = [(px, -pz, height(px, pz) + lift) for px, pz in ring]
    low = [(px, -pz, height(px, pz) - 0.05) for px, pz in ring]
    add_piece(mkey, low + top, [tuple(range(6, 12))] + [(k, (k + 1) % 6, 6 + (k + 1) % 6, 6 + k) for k in range(6)])


def build_trails():
    """The footpaths: single flat stones in the grass about every 0.72, a little off the line by turns."""
    rr = random.Random(5300)
    for t in TRAILS:
        pts = C.resample(t['pts'], 0.72)
        for (x, z), (nx, nz) in zip(pts, normals(pts)):
            j = rr.uniform(-0.1, 0.1)
            x, z = x + nx * j, z + nz * j
            if (on_apron(x, z, 0.1) or path_dist(x, z) < PATH_W / 2 + 0.3 or water_dist(x, z) < 0.35 or shore_off(x, z) > -2.4
                    or plot_gap(x, z) < 0.7 or in_bridge(x, z, 0.5) or not occ_free(x, z, 0.05) or in_garden(x, z, 0.2)):
                continue
            stone(x, z, rr.uniform(0.27, 0.34), rr.uniform(0.0, math.pi), rr)
            ROADS['trailStones'] += 1


def in_square(key, x, z, pad=0.25):
    """True on the widened part of a plot's apron (its square), pad inside its edges."""
    p = PLOTS[key]
    th = math.atan2(z - p['z'], x - p['x'])
    w = apron_w(key, th)
    rho = math.hypot(x - p['x'], z - p['z'])
    return w - APRON_W > 0.7 and p['r'] + 0.35 < rho < p['r'] + w - pad


def band(key, pts, w, lift=0.022):
    """A light stone band w wide along pts on a square's paving (its pattern)."""
    if len(pts) < 2:
        return
    verts, faces = [], []
    for i, ((x, z), (nx, nz)) in enumerate(zip(pts, normals(pts))):
        for u in (1, -1):
            px, pz = x + nx * u * w / 2, z + nz * u * w / 2
            verts.append((px, -pz, height(px, pz) + APRON_UP + lift))
        if i:
            a = 2 * (i - 1)
            faces.append((a, a + 1, a + 3, a + 2))
    add_piece('slab', verts, faces, up=True)


def build_squares():
    """Each square's own pattern of light stone on its cobbles: rings at the dock, a fan at the market, a grid of
    slabs at the metal plot."""
    for key, q in SQUARES.items():
        if not q['pattern']:
            continue
        p = PLOTS[key]
        ROADS['squares'] += 1
        if q['pattern'] == 'ring':
            for R in (p['r'] + 1.25, p['r'] + 2.05, p['r'] + 2.85):
                run = []
                for k in range(-60, 61):
                    th = q['th'] + k * 0.03
                    x, z = p['x'] + R * math.cos(th), p['z'] + R * math.sin(th)
                    if in_square(key, x, z):
                        run.append((x, z))
                    elif run:
                        break
                band(key, run, 0.2)
        elif q['pattern'] == 'fan':
            for k in range(-9, 10):
                th = q['th'] + k * 0.17
                run = []
                rad = p['r'] + 0.45
                while rad < p['r'] + q['depth'] + APRON_W:
                    x, z = p['x'] + rad * math.cos(th), p['z'] + rad * math.sin(th)
                    if in_square(key, x, z):
                        run.append((x, z))
                    rad += 0.35
                band(key, run, 0.13)
            for R in (p['r'] + 1.7, p['r'] + 2.9):
                run = []
                for k in range(-60, 61):
                    th = q['th'] + k * 0.03
                    x, z = p['x'] + R * math.cos(th), p['z'] + R * math.sin(th)
                    if in_square(key, x, z):
                        run.append((x, z))
                band(key, run, 0.16)
        elif q['pattern'] == 'grid':
            ux, uz = math.cos(q['th']), math.sin(q['th'])
            vx, vz = -uz, ux
            cell, joint = 0.85, 0.07
            rr = random.Random(5400)
            for i in range(12):
                for j in range(-10, 11):
                    a0, a1 = p['r'] + 0.5 + i * cell + joint / 2, p['r'] + 0.5 + (i + 1) * cell - joint / 2
                    b0, b1 = (j - 0.5) * cell + joint / 2, (j + 0.5) * cell - joint / 2
                    corner = [(p['x'] + ux * a + vx * b, p['z'] + uz * a + vz * b) for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))]
                    if not all(in_square(key, x, z, 0.3) for x, z in corner):
                        continue
                    lift = rr.uniform(0.01, 0.02)
                    add_piece('slab', [(x, -z, height(x, z) + APRON_UP + lift) for x, z in corner], [(0, 1, 2, 3)], up=True)


def build_gate_and_pergola():
    """A flower pergola over the pond's
    footpath on its far side (it does not hide the water from the camera); a low lit marker stone where each
    footpath leaves its road."""
    pond = [t for t in TRAILS if t['name'] == 'pond']
    if pond:
        pts = pond[0]['pts']
        best = None
        for i in range(8, len(pts) - 8):
            x, z = pts[i]
            if z > POND['z'] - 1.0 or not occ_free(x, z, 0.4) or path_dist(x, z) < 3.2 or site_gap(x, z) < 3.0:
                continue
            (ax, az), (bx, bz) = pts[i - 8], pts[i + 8]
            straight = math.hypot(bx - ax, bz - az)
            if best is None or straight > best[0]:
                best = (straight, x, z, math.atan2(bz - az, bx - ax))
        if best:
            _, x, z, yaw = best
            reach = RP.pergola(ENV, x, z, height(x, z) + 0.03, yaw)
            prop_at('pergolas', x, z, reach, occ=reach)
    for t in TRAILS:
        if t['loop'] or len(t['pts']) < 8:
            continue
        for k in range(len(t['pts'])):
            x, z = t['pts'][k]
            if path_dist(x, z) > PATH_W / 2 + 0.5 and not on_apron(x, z, 0.2):
                break
        (ax, az), (bx, bz) = t['pts'][max(k - 1, 0)], t['pts'][min(k + 1, len(t['pts']) - 1)]
        tl = math.hypot(bx - ax, bz - az) or 1.0
        mx, mz = x - (bz - az) / tl * 0.65, z + (bx - ax) / tl * 0.65
        if occ_free(mx, mz, 0.2) and water_dist(mx, mz) > 0.5 and plot_gap(mx, mz) > 0.8:
            RP.path_marker(ENV, mx, mz, height(mx, mz), math.atan2(bz - az, bx - ax))
            prop_at('markers', mx, mz, 0.25, occ=0.35)


# ---------------------------------------------------------------- the pond, the river, the waterfall
def build_pond_rim():
    """A ring of dressed stone round the pond."""
    rr = random.Random(910)
    rad0 = POND['r'] + 0.22
    n = int(2 * math.pi * rad0 / 0.85)
    for k in range(n):
        th = 2 * math.pi * k / n + rr.uniform(-0.03, 0.03)
        rad = POND['r'] * (1.0 + 0.06 * math.sin(3 * th + 1.0)) + 0.22
        x, z = POND['x'] + rad * math.cos(th), POND['z'] + rad * math.sin(th)
        L = 2 * math.pi * rad / n * 1.14
        yaw = math.atan2(-math.cos(th), -math.sin(th))
        shore_block(x, z, yaw, L, rr.uniform(0.5, 0.62), 0.66, POND_GROUND + rr.uniform(0.1, 0.2), 9200 + k)
        OCC.append((x, z, 0.45))


def build_bank_edging():
    """Stone edging along both banks beside each bridge."""
    rr = random.Random(930)
    seed = 9400
    for bp in BRIDGE_PLAN:
        tx, tz = river_tangent(bp['x'], bp['z'])
        for along in (-3.1, -2.05, 2.05, 3.1):
            cx, cz = bp['x'] + tx * along, bp['z'] + tz * along
            _, level, half = river_at(cx, cz)
            for side in (-1, 1):
                x, z = cx - tz * side * (half + 0.12), cz + tx * side * (half + 0.12)
                seed += 1
                if in_bridge(x, z, 0.25):
                    continue
                shore_block(x, z, math.atan2(-tz, tx), 1.05, 0.62, 0.8, level + 0.3 + rr.uniform(-0.03, 0.05), seed)
                OCC.append((x, z, 0.6))


def rock(x, z, size, top, seed, flat=0.8, mkey='crag'):
    """A natural boulder whose top stands at `top`."""
    o = C.boulder(x, -z, size, seed, mkey=mkey, G=G, z=top - size * (0.12 + flat), sub=1, flat=flat)
    SHORE_OBJS.append(o)
    return o


def build_pool_rocks():
    """Boulders round the plunge pool (off the river's way out and the fall) and beside the fall's drops."""
    rr = random.Random(940)
    for k in range(10):
        a = k * 2 * math.pi / 10 + rr.uniform(-0.2, 0.2)
        x, z = POOL['x'] + (POOL['r'] + 0.5) * math.cos(a), POOL['z'] + (POOL['r'] + 0.5) * math.sin(a)
        d, lv, half = river_at(x, z)
        fa = (x - POOL['sx']) * POOL['ux'] + (z - POOL['sz']) * POOL['uz']
        fb = abs(-(x - POOL['sx']) * POOL['uz'] + (z - POOL['sz']) * POOL['ux'])
        if d < half + 0.2 or path_dist(x, z) < 1.6 or walk_dist(x, z) < 1.2 or (fa > -0.5 and fb < FALL_HALF + 0.8):
            continue
        rock(x, z, rr.uniform(0.45, 0.7), max(POOL['level'] + 0.3, height(x, z) + 0.15), 9500 + k)
        OCC.append((x, z, 0.8))
    ux, uz = POOL['ux'], POOL['uz']
    for k, f in enumerate(FALL_STEPS + (1.0 + FALL_NOTCH / FALL_RUN,)):
        for sgn in (-1, 1):
            along = f * FALL_RUN + 0.25
            x = POOL['sx'] + ux * along - uz * sgn * (FALL_HALF + 0.55)
            z = POOL['sz'] + uz * along + ux * sgn * (FALL_HALF + 0.55)
            rock(x, z, 0.5, fall_stair(along) + 0.35, 9520 + 2 * k + (sgn > 0), flat=0.9)


def build_sills():
    """A low sill of boulders across the river at each step, the water white below it."""
    rr = random.Random(945)
    for n, i in enumerate(SILLS):
        x0, z0, level, half = RIVER[i]
        up = RIVER[i - 1][2]
        tx, tz = river_tangent(x0, z0)
        k = int(2 * half / 0.4) + 1
        for j in range(k):
            b = -half + 2 * half * j / (k - 1)
            x, z = x0 - tz * b + tx * rr.uniform(-0.12, 0.12), z0 + tx * b + tz * rr.uniform(-0.12, 0.12)
            if j in (k // 2, k // 2 + (n % 2)) and k > 4:
                continue                              # the gap where the water pours through
            rock(x, z, rr.uniform(0.26, 0.36), up + rr.uniform(0.02, 0.1), 9600 + 20 * n + j, flat=0.7, mkey='rock')
        for b in (-0.6 * half, 0.0, 0.6 * half):      # white water right across, below the step
            for along in (0.5, 1.3):
                FOAM_AT.append((x0 - tz * b + tx * along, z0 + tx * b + tz * along, 1.0))




def plan_gravel():
    """A gravel bar on the inside of the two sharpest bends (away from the bridges, the sills and the mill): its
    river sample, the inside's normal and the half width there."""
    n = len(RIVER)
    turns = []
    for i in range(12, n - 12):
        if RIVER[i][2] <= SEA + 0.3:
            break
        ax, az = river_tangent(*RIVER[i - 6][:2])
        bx, bz = river_tangent(*RIVER[i + 6][:2])
        turn = math.atan2(ax * bz - az * bx, ax * bx + az * bz)
        x, z = RIVER[i][:2]
        if in_bridge(x, z, 6.0) or any(abs(i - j) < 12 for j in SILLS) or math.hypot(x - POOL['sx'], z - POOL['sz']) < 8.0:
            continue
        turns.append((abs(turn), i, turn))
    turns.sort(reverse=True)
    for _, i, turn in turns:
        if all(abs(i - g['i']) > 40 for g in GRAVEL):
            x0, z0, level, half = RIVER[i]
            tx, tz = river_tangent(x0, z0)
            sgn = 1.0 if turn > 0 else -1.0             # the inside of the bend: toward the turn
            GRAVEL.append(dict(i=i, x=x0, z=z0, nx=-tz * sgn, nz=tx * sgn, level=level, half=half))
        if len(GRAVEL) == 2:
            break


def gravel_k(x, z):
    """(how much of a gravel bar's shallow bed is at (x, z), its water level): 0 off the bars."""
    for g in GRAVEL:
        dx, dz = x - g['x'], z - g['z']
        if abs(dx) > 6 or abs(dz) > 6:
            continue
        b = dx * g['nx'] + dz * g['nz']                # toward the inside bank
        a = -dx * g['nz'] + dz * g['nx']
        inner = 1.0 - smoothstep(3.2, 4.2, abs(a))
        k = inner * smoothstep(g['half'] - 1.25 + 0.25 * (a / 4.2) ** 2, g['half'] - 0.7, b)
        if k > 0:
            return k, g['level']
    return 0.0, 0.0


def build_gravel_bars():
    """Each bar: small pebbles on its shallow bed, thick at the bank, thinning out into the water."""
    rr = random.Random(961)
    for g in GRAVEL:
        for _ in range(110):
            a = rr.uniform(-3.6, 3.6)
            b = g['half'] - rr.uniform(0.0, 1.2) * (1.0 - 0.5 * (a / 3.6) ** 2)
            x = g['x'] + g['nx'] * b - g['nz'] * a
            z = g['z'] + g['nz'] * b + g['nx'] * a
            sc = rr.uniform(0.09, 0.2)
            put('pebble_a', x, z, max(height(x, z), g['level'] - 0.06), scale=(sc, sc * rr.uniform(0.7, 1.0), sc * 0.6), rr=rr, tilt=0.3)
        OCC.append((g['x'] + g['nx'] * g['half'], g['z'] + g['nz'] * g['half'], 2.0))


MOUTH = dict(i=0, x=0.0, z=0.0, level=0.0, half=1.0, tx=0.0, tz=1.0)


def river_end():
    """Index of the last river sample whose water the ribbon carries (it ends at the outlet's sill)."""
    for i in range(3, len(RIVER)):
        x, z, level, half = RIVER[i]
        if level <= SEA + 0.02 or height_dry(x, z) <= SEA + 0.05:
            return i - 1
    return len(RIVER) - 1


def build_outlet():
    """The river's mouth: dressed stone walls along both banks through the shore wall, and a low sill of slabs
    across the river that the water spills over into the sea."""
    i = river_end()
    x0, z0, level, half = RIVER[i]
    tx, tz = river_tangent(x0, z0)
    MOUTH.update(i=i, x=x0, z=z0, level=level, half=half, tx=tx, tz=tz)
    seed = 9700
    sx, sz = x0 + tx * 0.3, z0 + tz * 0.3
    yaw = math.atan2(-tz, tx)
    for j in range(5):                              # the sill: slabs across, their tops just under the water
        b = -half - 0.25 + (2 * half + 0.5) * (j + 0.5) / 5
        x, z = sx - tz * b, sz + tx * b
        seed += 1
        shore_block(x, z, yaw + math.pi / 2, (2 * half + 0.5) / 5 + 0.05, 0.6, level - SEABED + 0.2, level - 0.035, seed)
    for sgn in (-1, 1):                             # the walls, from 5 units upstream out past the outline
        a = -5.0
        while a < 2.6:
            x = x0 + tx * a - tz * sgn * (half + 0.45)
            z = z0 + tz * a + tx * sgn * (half + 0.45)
            g = max(height(x, z), level + 0.1)
            seed += 1
            shore_block(x, z, yaw, 1.05, 0.7, g - SEABED + 0.3, g + 0.28, seed)
            if g > level + 0.7:
                seed += 1
                shore_block(x - tz * sgn * 0.5, z + tx * sgn * 0.5, yaw, 1.0, 0.6, 0.7, g + 0.5, seed)
            OCC.append((x, z, 0.8))
            a += 1.0
    FOAM_AT.append((sx + tx * 0.8, sz + tz * 0.8, 2.2))


# ---------------------------------------------------------------- landmarks and the square
def basis(tx, tz):
    """Blender yaw for a box whose length runs along (tx, tz), and the left normal (x, z)."""
    return math.atan2(-tz, tx), (-tz, tx)


def wheel_rot(vx, vz):
    """Euler for a torus or cylinder whose axis runs along the ground direction (vx, vz)."""
    return (math.pi / 2, 0.0, math.atan2(vx, vz))


def build_mill():
    """A timber watermill on the river bank between the two bridges: stone plinth, timber walls, a slate gable roof,
    a wheel standing in the river, and a neat stack of firewood beside it."""
    north = sorted(BRIDGE_PLAN, key=lambda bp: bp['z'])[:2]
    i0, i1 = sorted(river_near(bp['x'], bp['z'])[0] for bp in north)
    mid = (i0 + i1) // 2
    hut = [t for t in TRAILS if t['name'] == 'hut'][0]['pts'][-1]
    cands = sorted((i for i in range(i0 + 8, i1 - 7) if all(abs(i - g['i']) > 14 for g in GRAVEL)
                    and math.hypot(RIVER[i][0] - hut[0], RIVER[i][1] - hut[1]) > 10.0), key=lambda i: abs(i - mid))
    for i in cands:
        x0, z0, level, half = RIVER[i]
        tx, tz = river_tangent(x0, z0)
        for sgn in (-1, 1):
            vx, vz = -tz * sgn, tx * sgn                # from the river toward the land
            dist = half + 0.55 + MILL_D / 2
            hx, hz = x0 + vx * dist, z0 + vz * dist
            corners = [(hx + tx * a + vx * b, hz + tz * a + vz * b) for a in (-MILL_L / 2 - 1.6, 0, MILL_L / 2 + 1.6) for b in (-MILL_D / 2, 0, MILL_D / 2 + 0.4)]
            if all(site_gap(x, z) > 1.5 and path_dist(x, z) > 1.8 and walk_dist(x, z) > 1.6 and not in_strip(x, z, 0.5) for x, z in corners):
                return mill_at(x0, z0, level, half, tx, tz, vx, vz, hx, hz)
    raise RuntimeError('no room for the watermill between the bridges')


MILL_AT = [0.0, 0.0]


def mill_at(x0, z0, level, half, tx, tz, vx, vz, hx, hz):
    MILL_AT[:] = [hx, hz]
    yaw = math.atan2(-tz, tx)
    hs = [height(hx + tx * a + vx * b, hz + tz * a + vz * b) for a in (-MILL_L / 2, 0, MILL_L / 2) for b in (-MILL_D / 2, 0, MILL_D / 2)]
    gmin, gmax = min(hs), max(hs)
    floor = gmax + 0.3
    C.box((hx, -hz, (gmin - 0.25 + floor) / 2), (MILL_L + 0.3, MILL_D + 0.3, floor - gmin + 0.25), 'shore', G, rot=(0, 0, yaw), bevel=0.04)
    C.box((hx, -hz, floor + 1.1), (MILL_L, MILL_D, 2.2), 'timber', G, rot=(0, 0, yaw))
    for a in (-1, 1):
        for b in (-1, 1):
            px, pz = hx + tx * a * (MILL_L / 2 - 0.05) + vx * b * (MILL_D / 2 - 0.05), hz + tz * a * (MILL_L / 2 - 0.05) + vz * b * (MILL_D / 2 - 0.05)
            C.box((px, -pz, floor + 1.15), (0.22, 0.22, 2.3), 'timber_dark', G, rot=(0, 0, yaw))
    C.box((hx, -hz, floor + 1.25), (MILL_L + 0.06, MILL_D + 0.06, 0.12), 'timber_dark', G, rot=(0, 0, yaw))
    pitch = 0.62
    rise = (MILL_D / 2) * math.tan(pitch)
    ridge = floor + 2.2 + rise
    # the attic: a closed triangular prism along the ridge
    v = []
    for a in (-MILL_L / 2, MILL_L / 2):
        for b, zz in ((-MILL_D / 2, floor + 2.2), (MILL_D / 2, floor + 2.2), (0.0, ridge)):
            px, pz = hx + tx * a + vx * b, hz + tz * a + vz * b
            v.append((px, -pz, zz))
    o = C.mesh('attic', v, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], 'timber', G, smooth=False)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    span = MILL_D / 2 + 0.35
    ydir = (tz, tx)                                 # Blender local y after the yaw
    s = 1.0 if ydir[0] * vx + ydir[1] * (-vz) > 0 else -1.0
    for sb in (-1, 1):
        b = sb * span / 2
        px, pz = hx + vx * b, hz + vz * b
        zz = ridge - (span / 2) * math.tan(pitch) + 0.07
        C.box((px, -pz, zz), (MILL_L + 0.5, span / math.cos(pitch) + 0.05, 0.12), 'slate', G, rot=(-s * sb * pitch, 0, yaw))
    C.box((hx, -hz, ridge + 0.05), (MILL_L + 0.55, 0.16, 0.12), 'timber_dark', G, rot=(0, 0, yaw))
    dx, dz = hx + vx * (MILL_D / 2 + 0.04), hz + vz * (MILL_D / 2 + 0.04)
    C.box((dx, -dz, floor + 0.75), (0.9, 0.08, 1.5), 'timber_dark', G, rot=(0, 0, yaw))
    for a in (-1, 1):
        wx, wz = hx + tx * a * (MILL_L / 2 + 0.03), hz + tz * a * (MILL_L / 2 + 0.03)
        C.box((wx, -wz, floor + 1.4), (0.08, 0.6, 0.6), 'iron', G, rot=(0, 0, yaw))
    # the wheel, in the river at the bank, its axle into the wall
    wx, wz = x0 + vx * (half - 0.25), z0 + vz * (half - 0.25)
    FOAM_AT.append((wx, wz, 1.6))
    wy = level + WHEEL_R - 0.4
    rot = wheel_rot(vx, vz)
    if LEVELS:                                   # the game draws and turns this wheel (terrain.wheels)
        mill_wheel_levels(x0, z0, tx, tz, vx, vz, hx, hz)
    for sb in (-0.24, 0.24) if not LEVELS else ():
        C.torus((wx + vx * sb, -(wz + vz * sb), wy), WHEEL_R, 0.05, 'timber_dark', G, rot=rot, maj=24, mn=4)
        for k in range(8):
            al = k * math.pi / 4
            px, pz = wx + vx * sb + tx * math.cos(al) * WHEEL_R / 2, wz + vz * sb + tz * math.cos(al) * WHEEL_R / 2
            C.box((px, -pz, wy + math.sin(al) * WHEEL_R / 2), (WHEEL_R, 0.07, 0.07), 'timber_dark', G, rot=(0, -al, yaw))
    for k in range(12 if not LEVELS else 0):
        al = k * math.pi / 6 + 0.13
        px, pz = wx + tx * math.cos(al) * WHEEL_R * 0.93, wz + tz * math.cos(al) * WHEEL_R * 0.93
        C.box((px, -pz, wy + math.sin(al) * WHEEL_R * 0.93), (0.34, 0.56, 0.05), 'timber', G, rot=(0, -al, yaw))
    if not LEVELS:
        C.cyl((wx, -wz, wy), 0.16, 0.62, 'timber_dark', G, verts=10, rot=rot)
    wall = half + 0.55
    ln = wall - (half - 0.25) + 0.1
    ax_, az_ = x0 + vx * ((half - 0.25) + ln / 2), z0 + vz * ((half - 0.25) + ln / 2)
    if not LEVELS:
        C.cyl((ax_, -az_, wy), 0.07, ln, 'iron', G, verts=8, rot=rot)
    OCC.append((hx, hz, max(MILL_L, MILL_D) / 2 + 0.8))
    prop_at('mills', hx, hz, max(MILL_L, MILL_D) / 2)
    # firewood stacked against the hut's end wall, on the land side
    sx, sz = hx + tx * (MILL_L / 2 + 0.75) + vx * 0.2, hz + tz * (MILL_L / 2 + 0.75) + vz * 0.2
    woodstack(sx, sz, math.atan2(-vz, vx), (vx, vz))


WHEELS = []             # the water wheels the game draws and turns (terrain.wheels): x, y, z of the axle, yaw, r, speed, water
WHEEL_DIP = 0.8         # a wheel's axle stands this share of r above the water (wheels.ts WATER_BELOW)


MILL_WHEEL_R = 1.5


def pool_wheel(x2, z2, lv, hf, v2x, v2z, t2x, t2z, r, speed, kind):
    """A wheel at the river's side (v2 toward the bank), its axle on two stone piers: one in the water, one on the
    bank. Returns the bank pier's (x, z) and the axle height."""
    off = hf - 0.25 * r - 0.3
    wx, wz = x2 + v2x * off, z2 + v2z * off
    wy = lv + WHEEL_DIP * r
    WHEELS.append(dict(x=round(wx, 3), y=round(wy, 3), z=round(wz, 3), yaw=round(math.atan2(-t2z, t2x), 4), r=round(r, 3),
                       speed=round(speed, 3), water=round(lv, 3), kind=kind))
    yaw = math.atan2(-v2z, v2x)
    piers = []
    for b in (-0.25 * r - 0.3, 0.25 * r + 0.3):
        px, pz = wx + v2x * b, wz + v2z * b
        g = height(px, pz)
        lo = min(g, lv) - 0.5
        C.box((px, -pz, (lo + wy + 0.15) / 2), (0.45, 0.55, wy + 0.15 - lo), 'wall', G, rot=(0, 0, yaw), bevel=0.03)
        C.box((px, -pz, wy + 0.19), (0.55, 0.65, 0.08), 'slab', G, rot=(0, 0, yaw))
        piers.append((px, pz))
    C.cyl((wx, -wz, wy), 0.06 + 0.02 * r, 0.5 * r + 0.75, 'iron', G, verts=8, rot=wheel_rot(v2x, v2z))
    OCC.append((wx, wz, r + 0.6))                 # nothing grows or lies in front of it
    NO_TREE.append((wx, wz, r + 3.0))
    return piers[1], wy


def mill_wheel_levels(x0, z0, tx, tz, vx, vz, hx, hz):
    """The mill's wheel with land levels: 3 units downstream of the house's middle, by its east end, r 1.5; a timber
    shaft from its bank pier to the house's end wall."""
    i = river_near(x0, z0)[0]
    j = min(i + 6, len(RIVER) - 1)
    x2, z2, lv, hf = RIVER[j]
    t2x, t2z = river_tangent(x2, z2)
    v2x, v2z = -t2z, t2x
    if v2x * vx + v2z * vz < 0:
        v2x, v2z = -v2x, -v2z
    (bx, bz), wy = pool_wheel(x2, z2, lv, hf, v2x, v2z, t2x, t2z, MILL_WHEEL_R, 0.9, 'mill')
    ex, ez = hx + tx * (MILL_L / 2 + 0.05) - vx * (MILL_D / 2 - 0.5), hz + tz * (MILL_L / 2 + 0.05) - vz * (MILL_D / 2 - 0.5)
    beam('timber_dark', (bx, bz), (ex, ez), wy, wy, 0.16, 0.16)
    for f in (0.35, 0.7):
        px, pz = lerp(bx, ex, f), lerp(bz, ez, f)
        g = height(px, pz)
        if wy - g > 0.4:
            square_post('timber_dark', px, pz, 0.12, g - 0.1, wy - 0.08)


def river_wheel(x, z, r):
    """A free-standing wheel in the open river near (x, z), toward its west bank."""
    i = river_near(x, z)[0]
    x2, z2, lv, hf = RIVER[i]
    t2x, t2z = river_tangent(x2, z2)
    v2x, v2z = -t2z, t2x
    if v2x > 0:
        v2x, v2z = -v2x, -v2z
    pool_wheel(x2, z2, lv, hf, v2x, v2z, t2x, t2z, r, 1.3 / r, 'river')
    print('RIVER WHEEL at sample %d (%.1f, %.1f) level %.2f half %.2f' % (i, x2, z2, lv, hf))


def fall_near(x, z):
    return min(range(len(FALL_AT)), key=lambda n: (RIVER[FALL_AT[n][0]][0] - x) ** 2 + (RIVER[FALL_AT[n][0]][1] - z) ** 2)


def build_fall_wheels():
    """The four water wheels at the falls: (a) the mill on the first bank with room below the fall at (18.5, -13.2),
    or below (26, 10.2) (the pools themselves lie in gorges); (b) a wheel in the pool of (18.5, -13.2), in the opening view; (c) a tall lifting wheel at the high fall
    (22.3, -39) with a trough onto the level above; (d) a wheel at (36.7, -21.3). Each pool wheel stands at the pool's
    side with its axle on two stone piers; the game draws and turns the wheels."""
    used = set()
    for fx, fz in ((18.5, -13.2), (26.0, 10.2)):          # (a) the mill: the first bank with room below the fall
        n = fall_near(fx, fz)
        k = FALL_AT[n][0]
        done = False
        for i in range(k + 1, min(k + 45, MOUTH["i"] - 6 if MOUTH.get("i") else len(RIVER) - 1)):
            x0, z0, level, half = RIVER[i]
            tx, tz = river_tangent(x0, z0)
            for sgn in (-1, 1):
                vx, vz = -tz * sgn, tx * sgn
                dist = half + 1.55 + MILL_D / 2         # a unit back from the bank: its wheel stands by its east end
                hx, hz = x0 + vx * dist, z0 + vz * dist
                corners = [(hx + tx * a + vx * b, hz + tz * a + vz * b) for a in (-MILL_L / 2 - 1.0, 0, MILL_L / 2 + 1.0) for b in (-MILL_D / 2, 0, MILL_D / 2 + 0.4)]
                hs = [height(x, z) for x, z in corners]
                if os.environ.get('HOME_MILL_DEBUG'):
                    print('MILL_TRY', i, sgn, round(max(hs) - min(hs), 2), round(min(hs) - level, 2), min(round(site_gap(x, z), 1) for x, z in corners),
                          min(round(path_dist(x, z), 1) for x, z in corners), min(round(walk_dist(x, z), 1) for x, z in corners),
                          any(in_strip(x, z, 0.4) for x, z in corners), any(in_bridge(x, z, 1.0) for x, z in corners))
                if (max(hs) - min(hs) < 0.9 and min(hs) > level + 0.15 and all(site_gap(x, z) > 1.0 and path_dist(x, z) > 1.5 and walk_dist(x, z) > 1.4
                                                                         and not in_strip(x, z, 0.4) and not in_bridge(x, z, 1.0) for x, z in corners)):
                    mill_at(x0, z0, level, half, tx, tz, vx, vz, hx, hz)
                    print('MILL at sample %d (%.1f, %.1f), %d below the fall' % (i, hx, hz, i - k))
                    done = True
                    break
            if done:
                break
        if done:
            break
    for fx, fz, r, lift in ((18.5, -13.2, 1.1, False), (36.7, -21.3, 1.0, False), (22.3, -39.0, 0.0, True)):
        n = fall_near(fx, fz)
        if n in used:
            continue
        used.add(n)
        k, to = FALL_AT[n]
        i = min(k + 2, len(RIVER) - 1)
        x0, z0, level, half = RIVER[i]
        tx, tz = river_tangent(x0, z0)
        top = RIVER[k - 2][2]
        if lift:                                   # its top reaches the level above: r from the drop
            r = min(3.6, (top - level + 0.2) / (1.0 + WHEEL_DIP))
        sides = []
        for sgn in (-1, 1):
            vx, vz = -tz * sgn, tx * sgn
            sides.append((height(x0 + vx * (half + 1.2), z0 + vz * (half + 1.2)), sgn, vx, vz))
        _, sgn, vx, vz = min(sides)                # the side with the lower bank
        off = half - 0.25 * r - 0.35
        wx, wz = x0 + vx * off, z0 + vz * off
        wy = level + WHEEL_DIP * r
        WHEELS.append(dict(x=round(wx, 3), y=round(wy, 3), z=round(wz, 3), yaw=round(math.atan2(-tz, tx), 4), r=round(r, 3),
                           speed=round(0.5 if lift else 1.3 / r, 3), water=round(level, 3), kind='lift' if lift else 'pool'))
        # the axle on two stone piers: one in the water on the river side, one against the bank
        for b in (-0.25 * r - 0.3, 0.25 * r + 0.3):
            px, pz = wx + vx * b, wz + vz * b
            C.box((px, -pz, (level - 0.6 + wy + 0.12) / 2), (0.42, 0.5, wy + 0.12 - level + 0.6), 'wall', G, rot=(0, 0, math.atan2(-vz, vx)), bevel=0.03)
        rot = wheel_rot(vx, vz)
        C.cyl((wx, -wz, wy), 0.06 + 0.02 * r, 0.5 * r + 0.75, 'iron', G, verts=8, rot=rot)
        if lift:                                   # the trough: from the wheel's top, over the bank, onto the land above
            ty = wy + r - 0.1
            L = 0.0
            while L < 9.0:
                L += 0.25
                ex, ez = wx + vx * (0.25 * r + 0.2 + L), wz + vz * (0.25 * r + 0.2 + L)
                if height(ex, ez) >= ty - 0.15 and L > 1.0:
                    break
            for d0, d1 in ((0.25 * r + 0.08, 0.25 * r + 0.2 + L),):
                ax_, az_ = wx + vx * d0, wz + vz * d0
                bx_, bz_ = wx + vx * d1, wz + vz * d1
                for c_, lo_, hi_ in ((0.0, ty - 0.08, ty - 0.02), (-0.2, ty - 0.08, ty + 0.14), (0.2, ty - 0.08, ty + 0.14)):
                    w_ = 0.4 if c_ == 0.0 else 0.04
                    p0 = (ax_ + tx * (c_ - w_ / 2 if c_ else -0.2), az_ + tz * (c_ - w_ / 2 if c_ else -0.2))
                    p1 = (ax_ + tx * (c_ + w_ / 2 if c_ else 0.2), az_ + tz * (c_ + w_ / 2 if c_ else 0.2))
                    q0 = (bx_ + tx * (c_ - w_ / 2 if c_ else -0.2), bz_ + tz * (c_ - w_ / 2 if c_ else -0.2))
                    q1 = (bx_ + tx * (c_ + w_ / 2 if c_ else 0.2), bz_ + tz * (c_ + w_ / 2 if c_ else 0.2))
                    block('timber', (p0, p1), (q0, q1), (lo_, lo_), (hi_, hi_))
                d = 1.2
                while d < d1 - 0.3:                # trestle posts down to the ground or the water
                    px, pz = wx + vx * d, wz + vz * d
                    g = max(height(px, pz), level - 0.3)
                    if ty - g > 0.3:
                        for c_ in (-0.22, 0.22):
                            square_post('timber_dark', px + tx * c_, pz + tz * c_, 0.07, g - 0.1, ty - 0.08)
                    d += 1.5
            FACES['trough'] = round(L, 2)
            bx_, bz_ = wx + vx * (0.25 * r + 0.2 + L + 0.55), wz + vz * (0.25 * r + 0.2 + L + 0.55)   # the stone basin it fills
            g = height(bx_, bz_)
            yaw_ = math.atan2(-vz, vx)
            top_ = max(ty - 0.1, g + 0.25)
            C.box((bx_, -bz_, (g - 0.2 + top_) / 2), (1.3, 1.3, top_ - g + 0.2), 'wall', G, rot=(0, 0, yaw_), bevel=0.03)
            C.box((bx_, -bz_, top_ + 0.03), (1.4, 1.4, 0.06), 'slab', G, rot=(0, 0, yaw_))
            C.box((bx_, -bz_, top_ + 0.045), (1.05, 1.05, 0.04), 'rock_wet', G, rot=(0, 0, yaw_))
            OCC.append((bx_, bz_, 1.2))
    river_wheel(20.5, 15.5, 1.8)                   # the big wheel below the arch bridge, in the opening view
    FACES['wheels'] = len(WHEELS)
    print('WHEELS %s' % json.dumps(WHEELS))


def woodstack(x, z, yaw, along):
    """A neat stack of logs (rows of 4, 3, 2) between two stakes; logs run along `along`."""
    g = min(height(x + along[0] * a, z + along[1] * a) for a in (-0.6, 0.0, 0.6))
    cx_, cz_ = -along[1], along[0]                  # across the logs
    for row, n in enumerate((4, 3, 2)):
        for k in range(n):
            b = (k - (n - 1) / 2) * 0.26
            px, pz = x + cx_ * b, z + cz_ * b
            C.cyl((px, -pz, g + 0.13 + row * 0.225), 0.13, 1.25, 'trunk', G, verts=8, rot=(0, math.pi / 2, yaw))
    for sgn in (-1, 1):
        px, pz = x + cx_ * sgn * 0.62, z + cz_ * sgn * 0.62
        C.box((px, -pz, g + 0.38), (0.08, 0.08, 0.86), 'timber_dark', G)
    prop_at('woodstacks', x, z, 0.8, occ=0.9)


def build_lighthouse():
    """A stone lighthouse about 6 tall on the knoll at the front left: plinth, tapered pale stone tower with two brick
    bands, a gallery, a brass lamp room round a warm glow, a slate cap."""
    x, z = LIGHTHOUSE['x'], LIGHTHOUSE['z']
    hs = [height(x + 1.5 * math.cos(a * math.pi / 4), z + 1.5 * math.sin(a * math.pi / 4)) for a in range(8)] + [height(x, z)]
    gmin, gmax = min(hs), max(hs)
    base = gmax + 0.35
    C.cyl((x, -z, (gmin - 0.3 + base) / 2), 1.5, base - gmin + 0.3, 'shore', G, verts=12)
    tall, r0, r1 = 4.2, 1.05, 0.76
    C.cyl((x, -z, base + tall / 2), r0, tall, 'rim', G, verts=14, r_top=r1)
    for hb in (1.25, 2.75):
        rb = r0 + (r1 - r0) * (hb / tall) + 0.03
        C.cyl((x, -z, base + hb), rb, 0.42, 'brick', G, verts=14, r_top=rb - 0.03)
    top = base + tall
    C.cyl((x, -z, top + 0.08), 1.08, 0.16, 'rim', G, verts=14)
    for k in range(12):
        a = k * math.pi / 6
        C.box((x + 1.0 * math.cos(a), -z + 1.0 * math.sin(a), top + 0.38), (0.05, 0.05, 0.46), 'iron', G)
    C.torus((x, -z, top + 0.62), 1.0, 0.035, 'brass', G, maj=20, mn=4)
    C.cyl((x, -z, top + 0.6), 0.46, 0.84, 'lamp', G, verts=10)
    for k in range(6):
        a = k * math.pi / 3
        C.box((x + 0.55 * math.cos(a), -z + 0.55 * math.sin(a), top + 0.6), (0.07, 0.07, 0.9), 'brass', G)
    C.cyl((x, -z, top + 1.08), 0.62, 0.1, 'brass', G, verts=12)
    C.cyl((x, -z, top + 1.55), 0.78, 0.85, 'slate', G, verts=12, r_top=0.04)
    C.sphere((x, -z, top + 2.02), 0.1, 'brass', G, segs=8, rings=5)
    GLOWS.append(dict(kind='lantern', x=round(x, 4), y=round(top + 0.6, 4), z=round(z, 4)))
    C.box((x, -(z + r0 - 0.02), base + 0.7), (0.62, 0.16, 1.3), 'timber_dark', G)        # door, toward the camera
    for hw in (2.05, 3.45):
        rw = r0 + (r1 - r0) * (hw / tall)
        C.box((x, -(z + rw - 0.01), base + hw), (0.3, 0.08, 0.44), 'iron', G)
    prop_at('lighthouses', x, z, 1.5, occ=2.0)


def bench(x, z, fx, fz):
    """road_parts' bench at (x, z), facing the ground direction (fx, fz)."""
    RP.bench(ENV, x, z, height(x, z), math.atan2(fx, -fz))
    prop_at('benches', x, z, 0.7, occ=0.9)


def well(x, z):
    """A round stone well with a low winch (all under STRIP_TALL)."""
    h0 = height(x, z)
    C.cyl((x, -z, h0 + 0.33), 0.62, 0.7, 'shore', G, verts=14)
    C.cyl((x, -z, h0 + 0.72), 0.7, 0.08, 'rim', G, verts=14)
    C.cyl((x, -z, h0 + 0.62), 0.5, 0.02, 'iron', G, verts=12)
    for sgn in (-1, 1):
        C.box((x + sgn * 0.58, -z, h0 + 0.92), (0.1, 0.1, 0.45), 'timber_dark', G)
    C.cyl((x, -z, h0 + 1.06), 0.05, 1.3, 'timber', G, verts=6, rot=(0, math.pi / 2, 0))
    C.cyl((x + 0.15, -z, h0 + 0.86), 0.12, 0.18, 'timber', G, verts=8)
    prop_at('wells', x, z, 0.7, occ=1.0)


def build_plaza_props():
    """On the square south of the breeding plot: a stone well and two benches, off the walking route."""
    p = PLOTS['breeding']
    spots = []
    for deg in range(30, 151, 4):
        th = math.radians(deg)
        w = apron_w('breeding', th)
        rad = p['r'] + 1.2
        while rad < p['r'] + w + 0.6:
            x, z = p['x'] + rad * math.cos(th), p['z'] + rad * math.sin(th)
            spots.append((min(walk_dist(x, z), path_dist(x, z) - 0.85), x, z, rad < p['r'] + w - 0.5))
            rad += 0.2
    spots.sort(reverse=True)
    on = [sp for sp in spots if sp[3]]
    if not on or on[0][0] < 1.0:
        raise RuntimeError('no room on the square for the well (%.2f from the route)' % (on[0][0] if on else -1))
    _, wx, wz, _ = on[0]
    well(wx, wz)
    n = 0
    benches = []
    for d, x, z, th in spots[1:]:
        if d < 1.05 or math.hypot(x - wx, z - wz) < 1.9 or not occ_free(x, z, 0.4) or any(math.hypot(x - bx_, z - bz_) < 2.0 for bx_, bz_ in benches):
            continue
        fl = math.hypot(wx - x, wz - z)
        bench(x, z, (wx - x) / fl, (wz - z) / fl)
        benches.append((x, z))
        n += 1
        if n == 2:
            break


def square_post(mkey, x, z, w, h0, h1, cu=1.0, su=0.0):
    """A square column without a bottom (10 triangles), its sides along (cu, su)."""
    def at(a, b):
        return (x + a * cu - b * su, z + a * su + b * cu)
    block(mkey, (at(-w / 2, -w / 2), at(-w / 2, w / 2)), (at(w / 2, -w / 2), at(w / 2, w / 2)), (h0, h0), (h1, h1))


def beam(mkey, p0, p1, y0, y1, w, t):
    """A rail from p0 (centre height y0) to p1 (y1), w wide and t deep, without a bottom (10 triangles)."""
    dx, dz = p1[0] - p0[0], p1[1] - p0[1]
    ln = math.hypot(dx, dz) or 1.0
    nx, nz = -dz / ln * w / 2, dx / ln * w / 2
    block(mkey, ((p0[0] - nx, p0[1] - nz), (p0[0] + nx, p0[1] + nz)), ((p1[0] - nx, p1[1] - nz), (p1[0] + nx, p1[1] + nz)),
          (y0 - t / 2, y1 - t / 2), (y0 + t / 2, y1 + t / 2))


def fence(at, L, D, gate_b=None, gate_w=0.6, post=1.15):
    """A timber post-and-rail fence round the rectangle +-L/2 x +-D/2 of the frame `at`, a gate gap at b = gate_b
    (about 26 triangles a metre)."""
    sides = [((-L / 2, -D / 2), (L / 2, -D / 2)), ((L / 2, -D / 2), (L / 2, D / 2)), ((L / 2, D / 2), (-L / 2, D / 2)), ((-L / 2, D / 2), (-L / 2, -D / 2))]
    for (a0, b0), (a1, b1) in sides:
        ln = math.hypot(a1 - a0, b1 - b0)
        n = max(2, int(math.ceil(ln / post)))
        pts = [(a0 + (a1 - a0) * k / n, b0 + (b1 - b0) * k / n) for k in range(n + 1)]
        for (pa, pb), (qa, qb) in zip(pts, pts[1:]):
            x0, z0 = at(pa, pb)
            x1, z1 = at(qa, qb)
            h0, h1 = height(x0, z0), height(x1, z1)
            square_post('timber_dark', x0, z0, 0.1, h0 - 0.1, h0 + 0.72)
            ma, mb = (pa + qa) / 2, (pb + qb) / 2
            if gate_b is not None and abs(mb - gate_b) < 0.01 and abs(ma) < gate_w:
                continue                            # the gate
            for up in (0.3, 0.58):
                beam('timber', (x0, z0), (x1, z1), h0 + up, h1 + up, 0.05, 0.07)


def soil_bed(at, L, D, crop, row=0.55):
    """A tilled bed with straight edges, following the ground, and crop rows along L on it (in the ground file, so
    they never thin out at a lower quality level). crop: a material key, or a list of them taken row by row."""
    nu, nv = max(2, int(math.ceil(L / 0.6))), max(2, int(math.ceil(D / 0.6)))
    verts, faces = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            a, b = -L / 2 + L * i / nu, -D / 2 + D * j / nv
            x, z = at(a, b)
            verts.append((x, -z, height(x, z) + 0.045))
    for j in range(nv):
        for i in range(nu):
            k = j * (nu + 1) + i
            faces.append((k, k + 1, k + nu + 2, k + nu + 1))
    ring = [j * (nu + 1) for j in range(nv + 1)] + [nv * (nu + 1) + i for i in range(1, nu + 1)]
    ring += [j * (nu + 1) + nu for j in range(nv - 1, -1, -1)] + [i for i in range(nu - 1, 0, -1)]
    base = len(verts)
    for k in ring:                                   # a short skirt down into the ground: a clean straight edge
        x, y, zz = verts[k]
        verts.append((x, y, zz - 0.12))
    for n in range(len(ring)):
        a, b = ring[n], ring[(n + 1) % len(ring)]
        faces.append((a, b, base + (n + 1) % len(ring), base + n))
    orient_up(C.mesh('soil_bed', verts, faces, 'soil', G, smooth=False))
    rows = int((D - 0.5) / row) + 1
    keys = crop if isinstance(crop, (list, tuple)) else [crop]
    for r in range(rows):
        b = -D / 2 + 0.25 + r * (D - 0.5) / max(rows - 1, 1)
        n = max(2, int(math.ceil((L - 0.5) / 0.5)))
        rv, rf = [], []
        for i in range(n + 1):
            a = -L / 2 + 0.25 + (L - 0.5) * i / n
            for db, up in ((-0.17, 0.03), (0.0, 0.2 + 0.03 * math.sin(a * 5.0 + r)), (0.17, 0.03)):
                x, z = at(a, b + db)
                rv.append((x, -z, height(x, z) + 0.045 + up))
        for i in range(n):
            k = 3 * i
            rf += [(k, k + 3, k + 4, k + 1), (k + 1, k + 4, k + 5, k + 2)]
        rf += [(0, 1, 2), (3 * n + 2, 3 * n + 1, 3 * n)]
        orient_up(C.mesh('crop_row', rv, rf, keys[r % len(keys)], G, smooth=False))


def orient_up(o):
    """An open shell seen from above: consistent winding, the side that faces up outward."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if sum(f.normal.z * f.calc_area() for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def frame(x, z, cu, su):
    return lambda a, b: (x + a * cu - b * su, z + a * su + b * cu)


def build_gardens():
    """A timber fence round each garden patch (a gate gap toward the nearest path), a tilled bed inside with rows."""
    crops = (['crop_leaf'], ['crop_gold', 'crop_leaf'], ['crop_dark'])
    for gi, g in enumerate(GARDENS):
        cu, su = g['cu'], g['su']
        L, D = g['L'], g['D']
        gate_b = D / 2 if path_dist(g['x'] - su * D / 2, g['z'] + cu * D / 2) < path_dist(g['x'] + su * D / 2, g['z'] - cu * D / 2) else -D / 2
        at = frame(g['x'], g['z'], cu, su)
        fence(at, L, D, gate_b)
        if g.get('farm'):
            soil_bed(at, L - 0.5, D - 0.5, FARM_CROPS[g['n'] % len(FARM_CROPS)], row=0.5)
        elif not g.get('orchard'):
            soil_bed(at, L - 0.5, D - 0.5, crops[gi % len(crops)])
        prop_at('gardens', g['x'], g['z'], max(L, D) / 2)
    build_farm()


def build_farm():
    """The orchard's trees in rows, a hay cart at a field's end, a scarecrow in the first field."""
    rr = random.Random(977)
    for x, z in ORCHARD:
        sc = rr.uniform(0.5, 0.6)
        put('broad_a' if rr.random() < 0.7 else 'broad_c', x, z, height(x, z) - 0.05, scale=sc, rr=rr, tilt=0.02)
        add_tree(x, z, 1.25 * sc, False)
    if FARM['cart']:
        x, z, ang = FARM['cart']
        cu, su = math.cos(ang), math.sin(ang)
        at = frame(x, z, cu, su)
        h = height(x, z)
        y = h + 0.55
        block('timber', (at(-0.6, -0.4), at(-0.6, 0.4)), (at(0.6, -0.4), at(0.6, 0.4)), (y - 0.08, y - 0.08), (y, y))
        for b in (-0.42, 0.42):                      # the sides and the wheels
            beam('timber_dark', at(-0.6, b), at(0.6, b), y + 0.1, y + 0.1, 0.05, 0.2)
            wx, wz = at(0.0, b * 1.12)
            C.cyl((wx, -wz, h + 0.4), 0.4, 0.07, 'timber_dark', G, verts=8, rot=(math.pi / 2, 0, -ang + math.pi / 2), smooth=False)
        for b in (-0.25, 0.25):                      # the shafts, resting on the ground
            beam('timber', at(0.6, b), at(1.7, b * 0.7), y - 0.05, h + 0.06, 0.06, 0.06)
        o = C.sphere((x, -z, y + 0.1), 0.62, 'crop_gold', G, segs=7, rings=4, scale=(1.0, 0.68, 0.5))
        C.lumpy(o, 0.05, 5.0, 978)
        o.rotation_euler = (0, 0, -ang)
        prop_at('farm', x, z, 1.8)
    if FARM['scarecrow']:
        x, z = FARM['scarecrow']
        h = height(x, z)
        square_post('timber_dark', x, z, 0.08, h - 0.1, h + 1.55)
        f = [g for g in GARDENS if g.get('farm')][0]
        beam('timber_dark', (x - 0.55 * f['su'], z + 0.55 * f['cu']), (x + 0.55 * f['su'], z - 0.55 * f['cu']), h + 1.15, h + 1.15, 0.07, 0.07)
        block('crop_gold', ((x - 0.18 * f['su'] - 0.06 * f['cu'], z + 0.18 * f['cu'] - 0.06 * f['su']), (x - 0.18 * f['su'] + 0.06 * f['cu'], z + 0.18 * f['cu'] + 0.06 * f['su'])),
              ((x + 0.18 * f['su'] - 0.06 * f['cu'], z - 0.18 * f['cu'] - 0.06 * f['su']), (x + 0.18 * f['su'] + 0.06 * f['cu'], z - 0.18 * f['cu'] + 0.06 * f['su'])), (h + 0.75, h + 0.75), (h + 1.22, h + 1.22))
        C.sphere((x, -z, h + 1.42), 0.15, 'crop_gold', G, segs=6, rings=4)
        C.cyl((x, -z, h + 1.6), 0.26, 0.2, 'timber_dark', G, verts=6, r_top=0.02, smooth=False)


def place_tree(kind, x, z, sc, rr):
    put(kind, x, z, height(x, z) - 0.05, scale=sc, rr=rr, tilt=0.02)
    add_tree(x, z, 1.25 * sc, False)


def ring_spot(cx, cz, a, r0, r1, ok):
    """The first point out from (cx, cz) along angle a, between r0 and r1, where ok(x, z) holds."""
    r = r0
    while r <= r1:
        x, z = cx + r * math.cos(a), cz + r * math.sin(a)
        if ok(x, z):
            return x, z
        r += 0.2
    return None


def build_places():
    """The places the walk passes: the terraced hillside, the pine wood's clearing, the pond park, the fishing hut
    in the river meadow, the quarry yard, the promenade's lamps and benches, the lookout."""
    rr = random.Random(1301)
    build_terrace()
    build_stony(rr)
    # the clearing in the pine wood: stepping stones in from the road, a stone lantern and a bench facing it
    c = PLACES['clearing']
    sx, sz, gx, gz = c['line']
    n = int(math.hypot(gx - sx, gz - sz) / 0.75)
    for k in range(n + 1):
        x, z = sx + (gx - sx) * k / max(n, 1), sz + (gz - sz) * k / max(n, 1)
        stone(x - c['dz'] * rr.uniform(-0.15, 0.15), z + c['dx'] * rr.uniform(-0.15, 0.15), 0.3, rr.uniform(0, 1), rr)
    bench(c['x'] - c['dx'] * 0.9, c['z'] - c['dz'] * 0.9, c['dx'], c['dz'])
    for k in range(14):                              # wild flowers in the clearing
        a, d = rr.uniform(0, 2 * math.pi), rr.uniform(1.5, c['r'])
        x, z = c['x'] + d * math.cos(a), c['z'] + d * math.sin(a)
        put(('flowers_w', 'flowers_y')[k % 2], x, z, height(x, z) - 0.02, scale=rr.uniform(0.9, 1.3), rr=rr)
    OCC.append((c['x'], c['z'], c['r']))
    # the pond park: a timber jetty, two benches facing the water, four birches
    a = PLACES['pond']['a']
    ca, sa = math.cos(a), math.sin(a)
    y = POND_LEVEL + 0.24
    r0, r1 = POND['r'] + 0.5, POND['r'] - 1.7
    at = lambda r, b: (POND['x'] + r * ca - b * sa, POND['z'] + r * sa + b * ca)
    block('timber', (at(r0, -0.5), at(r0, 0.5)), (at(r1, -0.5), at(r1, 0.5)), (y - 0.08, y - 0.08), (y, y))
    for r in (r1 + 0.1, (r0 + r1) / 2):
        for b in (-0.45, 0.45):
            px, pz = at(r, b)
            square_post('timber_dark', px, pz, 0.12, POND_LEVEL - 0.45, y + (0.35 if r == r1 + 0.1 else -0.02))
    okb = lambda x, z: trail_dist(x, z) > 0.85 and path_dist(x, z) > 1.6 and occ_free(x, z, 0.5) and not in_bridge(x, z, 0.5)
    for da in (1.25, -1.35):
        q = ring_spot(POND['x'], POND['z'], a + da, POND['r'] + 0.9, POND['r'] + 6.0, okb)
        if q:
            bench(q[0], q[1], POND['x'] - q[0], POND['z'] - q[1])
    okt = lambda x, z: okb(x, z) and trail_dist(x, z) > 1.6 and tree_free(x, z, 1.1, False) and water_dist(x, z) > 1.5 and view_clear(x, z)
    birches = 0
    for da in (0.55, 1.6, 2.4, 3.3, 4.1, 4.9):
        q = ring_spot(POND['x'], POND['z'], a + da, POND['r'] + 2.5, POND['r'] + 8.0, okt)
        if q:
            place_tree('broad_b', q[0], q[1], rr.uniform(0.85, 1.0), rr)
            birches += 1
    # the fishing hut: timber walls on a stone footing, a slate roof, a landing stage and a rod over the water
    hp = PLACES['hut']
    fx, fz = hp['fx'], hp['fz']
    ang = math.atan2(fz, fx)
    at = frame(hp['x'], hp['z'], fx, fz)               # a toward the river, b along the bank
    L, D = 1.7, 2.2
    corners = [at(a_, b_) for a_ in (-L / 2, L / 2) for b_ in (-D / 2, D / 2)]
    h0 = min(height(x, z) for x, z in corners)
    hb = max(height(x, z) for x, z in corners)
    block('rock', (at(-L / 2 - 0.1, -D / 2 - 0.1), at(-L / 2 - 0.1, D / 2 + 0.1)), (at(L / 2 + 0.1, -D / 2 - 0.1), at(L / 2 + 0.1, D / 2 + 0.1)), (h0 - 0.2, h0 - 0.2), (hb + 0.15, hb + 0.15))
    wall_top = hb + 1.35
    block('timber', (at(-L / 2, -D / 2), at(-L / 2, D / 2)), (at(L / 2, -D / 2), at(L / 2, D / 2)), (hb + 0.15, hb + 0.15), (wall_top, wall_top))
    rx = lambda a_, b_, yy: (at(a_, b_)[0], -at(a_, b_)[1], yy)
    roof = [rx(-L / 2 - 0.3, -D / 2 - 0.2, wall_top - 0.05), rx(L / 2 + 0.3, -D / 2 - 0.2, wall_top - 0.05), rx(L / 2 + 0.3, D / 2 + 0.2, wall_top - 0.05),
            rx(-L / 2 - 0.3, D / 2 + 0.2, wall_top - 0.05), rx(0, -D / 2 - 0.2, wall_top + 0.85), rx(0, D / 2 + 0.2, wall_top + 0.85)]
    add_piece('slate', roof, [(0, 3, 5, 4), (1, 2, 5, 4), (0, 1, 4), (3, 2, 5), (0, 1, 2, 3)])
    gab = [rx(-L / 2, -D / 2 - 0.01, wall_top), rx(L / 2, -D / 2 - 0.01, wall_top), rx(0, -D / 2 - 0.01, wall_top + 0.8),
           rx(-L / 2, D / 2 + 0.01, wall_top), rx(L / 2, D / 2 + 0.01, wall_top), rx(0, D / 2 + 0.01, wall_top + 0.8)]
    add_piece('timber', gab, [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)])
    block('timber_dark', (at(-L / 2 - 0.04, -0.3), at(-L / 2 + 0.02, -0.3)), (at(-L / 2 - 0.04, 0.3), at(-L / 2 + 0.02, 0.3)), (hb + 0.15, hb + 0.15), (hb + 1.1, hb + 1.1))
    level = RIVER[hp['river']][2]
    e0 = L / 2 + 0.3                                 # the landing stage: from the bank out over the edge of the water
    while e0 < 8.0 and water_dist(*at(e0 + 0.5, 0.8)) > 0.0:
        e0 += 0.1
    ly = level + 0.3
    block('timber', (at(e0, 0.4), at(e0, 1.2)), (at(e0 + 1.3, 0.4), at(e0 + 1.3, 1.2)), (ly - 0.07, ly - 0.07), (ly, ly))
    for a_ in (e0 + 1.2,):
        for b_ in (0.45, 1.15):
            px, pz = at(a_, b_)
            square_post('timber_dark', px, pz, 0.1, level - 0.4, ly - 0.05)
    beam('timber_dark', at(e0 + 1.1, 0.8), at(e0 + 2.6, 1.5), ly + 0.2, ly + 1.2, 0.03, 0.03)   # a fishing rod
    prop_at('hut', hp['x'], hp['z'], 1.8, occ=2.0)
    big = 0
    for k in range(60):
        a_, d_ = rr.uniform(0, 2 * math.pi), rr.uniform(2.5, 8.0)
        x, z = hp['x'] + d_ * math.cos(a_) * 1.4, hp['z'] + d_ * math.sin(a_)
        if free_spot(x, z, 0.1) and occ_free(x, z, 0.2):
            put(('flowers_p', 'flowers_y', 'flowers_w', 'flowers_p')[k % 4], x, z, height(x, z) - 0.02, scale=rr.uniform(1.0, 1.4), rr=rr)
    # the quarry yard: a stepped platform of cut stone, stacks of cut blocks, a small timber crane
    y_ = PLACES.get('yard')
    if y_:
        x, z, a_ = y_['x'], y_['z'], y_['a']
        at = frame(x, z, math.cos(a_), math.sin(a_))
        h = min(height(*at(p, q)) for p in (-1.6, 1.6) for q in (-1.2, 1.2))
        for k, (L, D) in enumerate(((3.2, 2.4), (2.2, 1.8), (1.2, 1.2))):
            block('slab', (at(-L / 2, -D / 2), at(-L / 2, D / 2)), (at(L / 2, -D / 2), at(L / 2, D / 2)), (h - 0.3, h - 0.3), (h + 0.3 * (k + 1), h + 0.3 * (k + 1)))
        for p, q, nst in ((2.4, -0.6, 3), (2.5, 0.6, 2), (0.6, 2.1, 3)):   # the stacks
            bx, bz = at(p, q)
            hh = height(bx, bz)
            for j in range(nst):
                ya = a_ + rr.uniform(-0.15, 0.15)
                ca_, sa_ = math.cos(ya), math.sin(ya)
                bt = frame(bx, bz, ca_, sa_)
                block('slab', (bt(-0.38, -0.27), bt(-0.38, 0.27)), (bt(0.38, -0.27), bt(0.38, 0.27)), (hh - 0.05 + 0.42 * j, hh - 0.05 + 0.42 * j), (hh + 0.37 + 0.42 * j, hh + 0.37 + 0.42 * j))
        prop_at('yard', x, z, 2.9, occ=3.0)
    # the promenade: a lantern every 9 along the coast footpath, a bench every 18 on the sea side
    t = [t for t in TRAILS if t['name'] == 'promenade'][0]
    pts = C.resample(t['pts'], 0.5)
    lamps = benches = 0
    for k in range(6, len(pts) - 6, 12):
        x0, z0 = pts[k - 1]
        x1, z1 = pts[k + 1]
        tx_, tz_ = (x1 - x0), (z1 - z0)
        ln = math.hypot(tx_, tz_) or 1.0
        nx, nz = -tz_ / ln, tx_ / ln
        sea = 1.0 if shore_off(pts[k][0] + nx, pts[k][1] + nz) > shore_off(pts[k][0] - nx, pts[k][1] - nz) else -1.0
        if (k // 12) % 3 != 2:
            x, z = pts[k][0] - nx * sea * 1.0, pts[k][1] - nz * sea * 1.0
            if occ_free(x, z, 0.4) and path_dist(x, z) > 1.0 and not in_garden(x, z, 0.3):
                lantern_post(x, z, math.atan2(nx * sea, nz * sea))
                OCC.append((x, z, 0.5))
                lamps += 1
        else:
            x, z = pts[k][0] + nx * sea * 1.1, pts[k][1] + nz * sea * 1.1
            if not (shore_off(x, z) < -2.4 and height(x, z) > SEA + 0.4):
                x, z = pts[k][0] - nx * sea * 1.1, pts[k][1] - nz * sea * 1.1     # on the land side, looking over the path to the sea
            if occ_free(x, z, 0.5) and shore_off(x, z) < -2.4 and path_dist(x, z) > 1.2 and not in_garden(x, z, 0.3):
                bench(x, z, nx * sea, nz * sea)
                benches += 1
    # the lookout: a round stone platform with a low parapet at the meadow hill's top
    lk = PLACES['lookout']
    x, z, ea = lk['x'], lk['z'], lk['ea']
    R = 1.8
    hs = [height(x + R * math.cos(2 * math.pi * k / 12), z + R * math.sin(2 * math.pi * k / 12)) for k in range(12)]
    top = max(hs) + 0.3                             # the floor: just over the rock's top
    C.cyl((x, -z, (min(hs) - 0.3 + top) / 2), R, top - min(hs) + 0.3, 'rock', G, verts=14, smooth=False)
    C.cyl((x, -z, top + 0.01), R - 0.12, 0.04, 'slab', G, verts=14, smooth=False)
    for k in range(14):
        a0, a1 = 2 * math.pi * k / 14, 2 * math.pi * (k + 0.8) / 14
        if abs(ang_diff(a0 + 0.2, ea)) < 0.45:
            continue                                 # the way in
        p = [(x + rr_ * math.cos(aa), z + rr_ * math.sin(aa)) for aa in (a0, a1) for rr_ in (R - 0.25, R)]
        block('rock', (p[0], p[1]), (p[2], p[3]), (top, top), (top + 0.29, top + 0.29))
        q = [(x + rr_ * math.cos(aa), z + rr_ * math.sin(aa)) for aa in (a0 - 0.02, a1 + 0.02) for rr_ in (R - 0.3, R + 0.04)]
        block('slab', (q[0], q[1]), (q[2], q[3]), (top + 0.29, top + 0.29), (top + 0.35, top + 0.35))     # a flat coping
    for j, st in enumerate((0.3, 0.15)):            # two steps up from the trail
        sx_, sz_ = x + (R + 0.25 + 0.3 * j) * math.cos(ea), z + (R + 0.25 + 0.3 * j) * math.sin(ea)
        ca_, sa_ = math.cos(ea), math.sin(ea)
        hh = height(sx_, sz_)
        bt = frame(sx_, sz_, ca_, sa_)
        block('rock', (bt(-0.16, -0.5), bt(-0.16, 0.5)), (bt(0.16, -0.5), bt(0.16, 0.5)), (hh - 0.2, hh - 0.2), (top - st - 0.0 if j else top - 0.15, top - st if j else top - 0.15))
    prop_at('lookout', x, z, R, occ=R + 0.4)
    PROPS.update(pondBirches=birches, meadowTrees=big, promenadeLamps=lamps, promenadeBenches=benches)
    near = {}
    anchors = dict(farm=PLACE_CAMS['farm'][::2][:2], terrace=PLACES.get('terrace'), clearing=(c['x'], c['z']), pond=(POND['x'], POND['z']),
                   hut=(hp['x'], hp['z']), yard=(y_['x'], y_['z']) if y_ else None, lookout=(lk['x'], lk['z']), wood=(13.0, -32.0))
    for k, q in anchors.items():
        if q:
            near[k] = round(min(math.hypot(q[0] - wx, q[1] - wz) for wx, wz in WALK_XZ), 1)
    print('PLACES walk distance %s' % json.dumps(near))
    print('PLACES built birches %d, meadow trees %d, promenade lamps %d benches %d, yard %s' % (birches, big, lamps, benches, bool(y_)))


def build_woodwork():
    """The pier, a footbridge at every river crossing, the stone shore and sea rocks, the cobbles and steps, the pond
    rim and bank edging, the landmarks, the square, the gardens, the lamps and signs; then the walking route."""
    global ENV
    ENV = make_env()
    mark = len(C.PARTS)
    build_pier()
    for n, bp in enumerate(BRIDGE_PLAN):
        build_bridge(n, bp)
    build_shore()
    build_sea_rocks()
    build_aprons()
    build_squares()
    build_paths()
    if LEVELS:
        build_faces()
    else:
        build_steps()
    if BARE:
        build_outlet()
        flush_pieces()
        return finish_woodwork(mark)
    build_bench_walls()
    build_view()
    build_pond_rim()
    build_bank_edging()
    build_pool_rocks()
    build_sills()
    build_outlet()
    if not LEVELS:              # with land levels the river runs in gorges: the wheels stand at the falls instead
        build_mill()
    else:
        build_fall_wheels()
    build_gravel_bars()
    build_lighthouse()
    build_plaza_props()
    build_gardens()
    build_lanterns()
    build_signposts()
    build_cargo()
    build_trails()
    build_gate_and_pergola()
    build_places()
    flush_pieces()
    return finish_woodwork(mark)


def finish_woodwork(mark):
    print('ROADS %s' % json.dumps(ROADS))
    if PROPS['clear'] < 0.4:
        raise RuntimeError('a prop stands %.2f from a plot edge, wanted 0.4' % PROPS['clear'])
    print('PROPS %s' % json.dumps(PROPS))
    print('BRIDGES %s' % json.dumps(BRIDGES))
    print('PIER %s' % json.dumps(PIER))
    build_walk()
    print('WALK %s' % json.dumps({k: v for k, v in WALK.items() if k != 'points'}))
    parts = C.PARTS[mark:]
    C.apply_transforms()
    C.wet_band(SHORE_OBJS, z=SEA + 0.24)
    for o in parts:
        if 'grain' in o:
            RP.board_uv(o)
        else:
            C.box_uv(o)
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
    if os.environ.get('HOME_SIZES'):
        acc = {}
        for o in parts:
            k = o.name.split('.')[0]
            n = acc.setdefault(k, [0, 0, 0])
            n[0] += 1
            n[1] += len(o.data.loops)
            n[2] += sum(len(p.vertices) - 2 for p in o.data.polygons)
        for k, n in sorted(acc.items(), key=lambda kv: -kv[1][1])[:25]:
            print('SIZE %-22s objs %5d loops %7d tris %6d' % (k, *n))
    del C.PARTS[mark:]
    return C.join(parts, 'pier')


# ---------------------------------------------------------------- the ground mesh
def grid_box():
    x0 = ISL['cx'] - ISL['rx'] * EXTENT
    z0 = ISL['cz'] - ISL['rz'] * EXTENT
    nx = int(math.ceil(ISL['rx'] * 2 * EXTENT / STEP)) + 1
    nz = int(math.ceil(ISL['rz'] * 2 * EXTENT / STEP)) + 1
    return x0, z0, nx, nz


def fine_cell(x, z, h4, hc):
    """True where a 1.0 cell of the ground needs the 0.5 grid: near the plots, paths, water, shore and places, and
    wherever the ground bends (its centre off the corners' mean) or climbs steeply."""
    if abs(hc - sum(h4) / 4) > 0.07 or max(h4) - min(h4) > 0.6:
        return True
    if plot_gap(x, z) < BLEND + FLAT_PAD + 2.5 or shore_off(x, z) > -6.5:
        return True
    d, _, half = river_at(x, z)
    if d < bank_of(half) + 2.5 or math.hypot(x - POND['x'], z - POND['z']) < POND['r'] + 3.5:
        return True
    return path_dist(x, z) < 2.8 or fine_extra(x, z)


def fine_extra(x, z):
    v = BENCH['view']
    return v is not None and math.hypot(x - v['x'], z - v['z']) < v['r'] + 2.0


def stair_cell(x, z, h4):
    """True where a 1.0 cell of the ground holds the cut beside a stair: it needs the 0.25 grid to end inside the wall."""
    g = stair_gap(x, z)
    return -0.6 < g < 1.2 and max(h4) - min(h4) > 0.3


def waterline(x, z, h):
    """(x, z, height) of a ground point beside the river's edge: within 0.12 of it the point moves onto the edge
    (across the stream), and up to 0.25 each side the bank is one even ramp through the water's surface, so the edge
    is a smooth line through the grid's points and not a saw's teeth."""
    foot = river_foot(x, z)
    if foot is None:
        return x, z, h
    px, pz, level, half = foot
    d = math.hypot(x - px, z - pz)
    if not (half - 0.8 < d < bank_of(half) + 0.5) or level < SEA + 0.05:
        return x, z, h
    ux, uz = (x - px) / d, (z - pz) / d
    over = lambda r: height(px + ux * r, pz + uz * r) - level
    a, b = d - 0.42, d + 0.42
    if not (over(a) < 0.0 < over(b)):
        return x, z, h
    for _ in range(8):
        m = (a + b) / 2
        a, b = (a, m) if over(m) > 0 else (m, b)
    off = d - b
    if abs(off) < 0.12:
        return px + ux * b, pz + uz * b, level + 0.002
    return x, z, lerp(level + WATER_RAMP * off, h, smoothstep(0.25, 0.42, abs(off)))


WATER_RAMP = 0.8


WALL_CELLS = {}         # segments of the dressed walls' middle lines, in 2 x 2 cells


def wall_segments():
    for run in FACE_PLAN:
        if not run[0]['dressed']:
            continue
        for a, b in zip(run, run[1:]):
            i, j = int(math.floor((a['x'] + b['x']) / 4.0)), int(math.floor((a['z'] + b['z']) / 4.0))
            for cx in (-1, 0, 1):
                for cz in (-1, 0, 1):
                    WALL_CELLS.setdefault((i + cx, j + cz), []).append((a, b))


def behind_wall(x, z, cell):
    """(x, z) of a ground point beside a dressed wall, in a grid of `cell`: the points on the two sides of the ground's
    step move to just inside the wall's front and its back. So the step runs inside the stone and never shows in front
    of it as a row of green teeth, nor behind it as a ditch."""
    best = None
    for a, b in WALL_CELLS.get((int(math.floor(x / 2.0)), int(math.floor(z / 2.0))), ()):
        tx, tz = b['x'] - a['x'], b['z'] - a['z']
        ll = tx * tx + tz * tz
        if ll < 1e-9:
            continue
        t = ((x - a['x']) * tx + (z - a['z']) * tz) / ll
        if not -0.2 <= t <= 1.2:
            continue
        t = max(0.0, min(1.0, t))
        px, pz = a['x'] + tx * t, a['z'] + tz * t
        d = math.hypot(x - px, z - pz)
        if best is None or d < best[0]:
            nx, nz = lerp(a['nx'], b['nx'], t), lerp(a['nz'], b['nz'], t)
            nl = math.hypot(nx, nz) or 1e-9
            best = (d, nx / nl, nz / nl, (x - px) * nx / nl + (z - pz) * nz / nl)
    if best is None:
        return x, z
    _, nx, nz, off = best
    reach = cell * (abs(nx) + abs(nz))               # the farthest a neighbour in the grid lies across the wall
    if -reach <= off < 0.0:                          # in their own order, so that no square is pressed flat or turns over
        to = lerp(0.02, 0.13, 1.0 + off / reach) - WALL_FRONT
    elif 0.0 <= off <= reach:
        to = WALL_BACK - lerp(0.2, 0.06, off / reach)
    else:
        return x, z
    return x + nx * (to - off), z + nz * (to - off)


def water_cell(x, z):
    """True where a 1.0 cell of the ground holds the river's edge."""
    d, level, half = river_at(x, z)
    if level < SEA + 0.05 or not (half - 1.2 < d < bank_of(half) + 0.8):
        return False
    hs = [height(x + ox, z + oz) > level for ox in (-0.5, 0.0, 0.5) for oz in (-0.5, 0.0, 0.5)]
    return any(hs) and not all(hs)


def build_terrain():
    """The ground: a 1.0 grid on open lawn, split into 0.5 cells where fine_cell asks and into 0.25 cells beside the
    stairs; a cell beside finer ones gets their points on its edges and is cut into a fan round its centre (no cracks)."""
    x0, z0, nx, nz = grid_box()                      # counted in the 0.5 lattice; the points below in the 0.25 one
    nI, nJ = (nx - 1) // 2, (nz - 1) // 2
    Q = STEP / 2
    hcache = {}

    def hat(i, j):
        if (i, j) not in hcache:
            hcache[(i, j)] = height(x0 + i * Q, z0 + j * Q)
        return hcache[(i, j)]
    use, level = [], {}
    for J in range(nJ):
        for I in range(nI):
            corners = [(4 * I, 4 * J), (4 * I + 4, 4 * J), (4 * I, 4 * J + 4), (4 * I + 4, 4 * J + 4)]
            if not any(island_f(x0 + i * Q, z0 + j * Q) <= 1.0 for i, j in corners):
                continue
            use.append((I, J))
            cx, cz = x0 + (4 * I + 2) * Q, z0 + (4 * J + 2) * Q
            h4 = [hat(i, j) for i, j in corners]
            hc = hat(4 * I + 2, 4 * J + 2)
            level[(I, J)] = 2 if LEVELS and (stair_cell(cx, cz, h4 + [hc]) or water_cell(cx, cz)) else (1 if fine_cell(cx, cz, h4, hc) else 0)
    idx, verts, data, faces = {}, [], [], []

    moved, kept = set(), set()                       # grid points drawn into a wall; those that must stay in place

    def vid(i, j):
        if (i, j) not in idx:
            idx[(i, j)] = len(verts)
            v, d = point(i, j)
            verts.append(v)
            data.append(d)
        return idx[(i, j)]

    def point(i, j):
        x, z = x0 + i * Q, z0 + j * Q
        h = hat(i, j)
        if LEVELS:
            near = [level.get((I, J), 0) for I in {i // 4, (i - 1) // 4} for J in {j // 4, (j - 1) // 4}]
            wx, wz = behind_wall(x, z, 4 * Q / (1 << min(near)) if min(near) else STEP)
            if (wx, wz) != (x, z) and (i, j) not in kept:
                x, z, h = wx, wz, height(wx, wz)
                moved.add((i, j))
            x, z, h = waterline(x, z, h)
            if 0.4 < plot_gap(x, z) < 4.6 and on_apron(x, z, -0.2):
                h -= 0.1                         # under a square's paving: the grass never shows through it
        e = 0.3
        slope = math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e)
        return (x, -z, h), ground(x, z, h, slope, built_k(x, z) if BUILT_CELLS else 0.0)
    for (I, J) in use:
        lv = level[(I, J)]
        q = 4 >> lv                                  # this cell's own squares, in lattice steps
        side = {k: 4 >> max(lv, level.get(n_, 0)) for k, n_ in (('w', (I - 1, J)), ('s', (I, J + 1)), ('e', (I + 1, J)), ('n', (I, J - 1)))}
        for a in range(4 * I, 4 * I + 4, q):
            for b in range(4 * J, 4 * J + 4, q):
                # the square's ring, counter-clockwise from above, with a finer neighbour's points on a shared edge
                w = side['w'] if a == 4 * I else q
                so = side['s'] if b + q == 4 * J + 4 else q
                ea = side['e'] if a + q == 4 * I + 4 else q
                no = side['n'] if b == 4 * J else q
                ring = [(a, b + k) for k in range(0, q, w)] + [(a + k, b + q) for k in range(0, q, so)]
                ring += [(a + q, b + q - k) for k in range(0, q, ea)] + [(a + q - k, b) for k in range(0, q, no)]
                if len(ring) == 4:
                    faces.append(tuple(vid(*p) for p in ring))
                else:
                    c = vid(a + q // 2, b + q // 2)
                    for k in range(len(ring)):
                        faces.append((c, vid(*ring[k]), vid(*ring[(k + 1) % len(ring)])))
    at = {v: k for k, v in idx.items()}
    for _ in range(6):                               # where a wall bends too tightly a square would turn over: its points go back
        over = set()
        for f in faces:
            hit = [v for v in f if at[v] in moved and at[v] not in kept]
            if hit and any((verts[b][0] - verts[a][0]) * (verts[c][1] - verts[a][1]) - (verts[b][1] - verts[a][1]) * (verts[c][0] - verts[a][0]) < -1e-6
                           for a, b, c in zip(f, f[1:] + f[:1], f[2:] + f[:2])):
                over.update(hit)
        if not over:
            break
        for v in over:
            kept.add(at[v])
            verts[v], data[v] = point(*at[v])
    print('WALL FEET %d ground points drawn into the walls, %d left in place' % (len(moved) - len(kept), len(kept)), sorted((round(x0 + i * Q, 1), round(z0 + j * Q, 1)) for i, j in kept)[:60])
    rim = [(verts[v][2], verts[v][0], -verts[v][1]) for (i, j), v in idx.items() if island_f(x0 + i * Q, z0 + j * Q) > 1.0]
    top = max(rim)
    if top[0] > SEA:
        raise RuntimeError('a vertex outside the outline stands %.2f above the sea at (%.1f, %.1f): the ground would end in a wall' % (top[0] - SEA, top[1], top[2]))
    print('GROUND cells %d, fine %d, beside stairs %d, vertices %d, faces %d' % (len(use), sum(v == 1 for v in level.values()), sum(v == 2 for v in level.values()), len(verts), len(faces)))
    me = bpy.data.meshes.new('terrain')
    me.from_pydata(verts, [], faces)
    me.update()
    me.uv_layers.new(name='UVMap')
    me.uv_layers.new(name='splat')
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    uv = me.uv_layers['UVMap'].data
    splat = me.uv_layers['splat'].data
    col = me.color_attributes['Col']
    for lp in me.loops:
        v = me.vertices[lp.vertex_index].co
        rock, sand, tint = data[lp.vertex_index]
        uv[lp.index].uv = (v.x * 0.25, v.y * 0.25)
        splat[lp.index].uv = (rock, 1.0 - sand)     # the glTF export flips v: the file holds (rock, sand)
        col.data[lp.index].color = (*tint, 1.0)
    me.shade_smooth()
    if any(p.normal.z < 0 for p in me.polygons):
        raise RuntimeError('a ground face points down')
    mat = bpy.data.materials.new('look:terrain')
    mat.use_backface_culling = True
    me.materials.append(mat)
    o = bpy.data.objects.new('terrain', me)
    bpy.context.collection.objects.link(o)
    return o


def flat_points():
    """Where the exported ground must be flat, in three.js axes: [x, y, z, radius]: every plot's whole disc."""
    return [[p['x'], p['y'], p['z'], p['r']] for p in PLOTS.values()]


def check_recipe():
    """The recipe's own numbers, before anything is exported."""
    for key, p in PLOTS.items():
        if water_dist(p['x'], p['z']) - p['r'] < 1.5:
            raise RuntimeError('plot %s is %.2f from the water' % (key, water_dist(p['x'], p['z']) - p['r']))
        for dx, dz in [(0.0, 0.0)] + [((p['r']) * math.cos(a * math.pi / 12), (p['r']) * math.sin(a * math.pi / 12)) for a in range(24)]:
            if abs(height(p['x'] + dx, p['z'] + dz) - p['y']) > FLAT_TOL / 2:
                raise RuntimeError('plot %s is not flat at (%.2f, %.2f): %.3f, wanted %.3f' % (key, p['x'] + dx, p['z'] + dz, height(p['x'] + dx, p['z'] + dz), p['y']))
    for i in range(1, len(RIVER)):
        if RIVER[i][2] > RIVER[i - 1][2] + 1e-9:
            raise RuntimeError('the river climbs at sample %d' % i)
    lips = {k - j for k, _ in FALL_AT for j in (1, 2)} if LEVELS else set()   # a fall's lip: its sides are its rocks
    for i, (x, z, level, half) in enumerate(RIVER):
        if level <= SEA + 0.05:
            break
        if i in lips:
            continue
        ax, az = RIVER[max(i - 1, 0)][:2]
        bx, bz = RIVER[min(i + 1, len(RIVER) - 1)][:2]
        tl = math.hypot(bx - ax, bz - az)
        for side in (-1, 1):
            ex, ez = x - side * (bz - az) / tl * half, z + side * (bx - ax) / tl * half
            if height(ex, ez) < level - 0.05:
                raise RuntimeError('the river edge hangs %.2f above the ground at (%.1f, %.1f), sample %d level %.2f half %.2f, falls %s' % (level - height(ex, ez), ex, ez, i, level, half, FALL_AT))
    for a in range(16):                             # the pond's edge too
        th = a * math.pi / 8
        ex, ez = POND['x'] + POND['r'] * math.cos(th), POND['z'] + POND['r'] * math.sin(th)
        if height(ex, ez) < POND_LEVEL - 0.05:
            raise RuntimeError('the pond edge hangs above the ground at (%.1f, %.1f)' % (ex, ez))
    # paths: on dry ground except on a bridge
    cross = crossings()
    wet = []
    for r, run in enumerate(PATHS):
        for x, z in C.resample(run, 0.5):
            if water_dist(x, z) < 0.3 and all(math.hypot(x - c[0], z - c[1]) > 3.0 for c in cross):
                wet.append((r, round(x, 1), round(z, 1)))
    if wet:
        raise RuntimeError('paths in the water away from a bridge: %s' % wet[:6])
    if len(cross) != 3:
        raise RuntimeError('%d river crossings, the layout has 3' % len(cross))
    info = {p['name']: round(island_f(p['x'], p['z']), 3) for p in PEAKS}
    info.update({k: round(island_f(p['x'], p['z']), 3) for k, p in PLOTS.items()})
    print('OUTLINE f %s' % json.dumps(info))
    print('PEAK heights %s' % json.dumps({p['name']: round(height(p['x'], p['z']), 2) for p in PEAKS}))
    print('RIVER %.2f -> %.2f over %d samples; pond level %.2f' % (RIVER[0][2], RIVER[-1][2], len(RIVER), POND_LEVEL))


# ---------------------------------------------------------------- stills for checking (render only)
def _sock(coll, name, typ='RGBA'):
    return next(s for s in coll if s.name == name and s.type == typ)


def render_stills(out_dir, terrain, water):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    tex_dir = os.path.join(C.ROOT, 'apps', 'web', 'public', 'assets', 'island-c', 'materials')

    def img(name):
        return bpy.data.images.load(os.path.join(tex_dir, name + '.webp'), check_existing=True)
    m = bpy.data.materials.new('render:terrain')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.95
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (0.22, 0.22, 0.22)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    texs = {}
    for k in ('grass', 'rock', 'plaster'):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img(k)
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        texs[k] = t
    sp = nt.nodes.new('ShaderNodeUVMap')
    sp.uv_map = 'splat'
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(sp.outputs['UV'], sep.inputs['Vector'])
    inv = nt.nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    nt.links.new(sep.outputs['Y'], inv.inputs[1])                  # sand = 1 - v
    m1 = nt.nodes.new('ShaderNodeMix')
    m1.data_type = 'RGBA'
    nt.links.new(sep.outputs['X'], _sock(m1.inputs, 'Factor', 'VALUE'))
    nt.links.new(texs['grass'].outputs['Color'], _sock(m1.inputs, 'A'))
    nt.links.new(texs['rock'].outputs['Color'], _sock(m1.inputs, 'B'))
    m2 = nt.nodes.new('ShaderNodeMix')
    m2.data_type = 'RGBA'
    nt.links.new(inv.outputs['Value'], _sock(m2.inputs, 'Factor', 'VALUE'))
    nt.links.new(_sock(m1.outputs, 'Result'), _sock(m2.inputs, 'A'))
    nt.links.new(texs['plaster'].outputs['Color'], _sock(m2.inputs, 'B'))
    at = nt.nodes.new('ShaderNodeVertexColor')
    at.layer_name = 'Col'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    _sock(mul.inputs, 'Factor', 'VALUE').default_value = 1.0
    nt.links.new(_sock(m2.outputs, 'Result'), _sock(mul.inputs, 'A'))
    nt.links.new(at.outputs['Color'], _sock(mul.inputs, 'B'))
    nt.links.new(_sock(mul.outputs, 'Result'), b.inputs['Base Color'])
    terrain.data.materials[0] = m
    wm = bpy.data.materials.new('render:water')
    wm.use_nodes = True
    wb = wm.node_tree.nodes['Principled BSDF']
    wv = wm.node_tree.nodes.new('ShaderNodeVertexColor')
    wv.layer_name = 'Col'
    wm.node_tree.links.new(wv.outputs['Color'], wb.inputs['Base Color'])
    wb.inputs['Roughness'].default_value = 0.08
    water.data.materials[0] = wm
    for mat in list(C.OUT_MATS.values()):           # slot materials: their average colour times the tint
        if not mat.use_nodes:
            continue
        bb = mat.node_tree.nodes.get('Principled BSDF')
        if bb is None or bb.inputs['Base Color'].is_linked:
            continue
        base = tuple(bb.inputs['Base Color'].default_value)
        vc = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        mx = mat.node_tree.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.blend_type = 'MULTIPLY'
        _sock(mx.inputs, 'Factor', 'VALUE').default_value = 1.0
        _sock(mx.inputs, 'A').default_value = base
        mat.node_tree.links.new(vc.outputs['Color'], _sock(mx.inputs, 'B'))
        mat.node_tree.links.new(_sock(mx.outputs, 'Result'), bb.inputs['Base Color'])
    disc_b = bpy.data.materials.new('render:plot-building')
    disc_b.use_nodes = True
    disc_b.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.9, 0.7, 0.35, 1)
    disc_h = bpy.data.materials.new('render:plot-habitat')
    disc_h.use_nodes = True
    disc_h.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.25, 0.22, 0.32, 1)
    for key, p in PLOTS.items():
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=p['r'], depth=0.05, location=(p['x'], -p['z'], p['y'] + 0.025))
        d = bpy.context.active_object
        d.data.materials.append(disc_b if p['group'] == 'buildings' else disc_h)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.35, depth=1.0, location=(p['x'], -p['z'], p['y'] + 0.55))
        bpy.context.active_object.data.materials.append(disc_b if p['group'] == 'buildings' else disc_h)
    C.setup_world(sc)
    C.setup_lights(sc)
    for ob in sc.objects:                           # the render's open sea at the game's level (FLAT_SEA.y)
        if ob.type == 'MESH' and ob.name.startswith('Plane'):
            ob.location.z = SEA
    C.setup_render(sc, quick=True)
    sc.render.resolution_percentage = 100
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    sc.eevee.taa_render_samples = 24

    def cam(name, target, dist, el_deg, lens=35, ortho=None):
        cd = bpy.data.cameras.new(name)
        cd.lens = lens
        cd.clip_start, cd.clip_end = 0.5, 900
        if ortho:
            cd.type = 'ORTHO'
            cd.ortho_scale = ortho
        o = bpy.data.objects.new(name, cd)
        bpy.context.collection.objects.link(o)
        tx, ty, tz = target[0], -target[2], target[1]
        e = math.radians(el_deg)
        o.location = Vector((tx, ty - dist * math.cos(e), tz + dist * math.sin(e)))   # game +Z = Blender -y
        if el_deg >= 89.9:
            o.location = Vector((tx, ty, tz + dist))
            o.rotation_euler = (0, 0, 0)
        else:
            o.rotation_euler = (Vector((tx, ty, tz)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        return o
    cx_, cz_ = outline_xz(COVE_TH, -5.0)
    shots = [('whole', cam('whole', (ISL['cx'], 2.0, ISL['cz'] + 2.0), 168, 50, lens=35)),
             ('town', cam('town', (0, 0.5, 15), 42, 42, lens=35)),
             ('cove', cam('cove', (cx_, 0.0, cz_), 30, 38, lens=35)),
             ('waterfall', cam('fall', (POOL['sx'], POOL['slevel'] + 2.5, POOL['sz'] + 2.0), 30, 26, lens=35)),
             ('mill', cam('mill', (MILL_AT[0], 1.0, MILL_AT[1]), 24, 34, lens=35)),
             ('lighthouse', cam('lh', (LIGHTHOUSE['x'], 2.5, LIGHTHOUSE['z']), 30, 30, lens=35)),
             ('top', cam('top', (ISL['cx'], 0, ISL['cz']), 200, 90, ortho=150)),
             ('mouth', cam('mouth', (MOUTH['x'], 0.0, MOUTH['z'] - 3.0), 22, 40, lens=35))]
    if GRAVEL:
        shots.append(('bend', cam('bend', (GRAVEL[0]['x'], 1.0, GRAVEL[0]['z']), 20, 42, lens=35)))
    if SILLS:
        i = SILLS[0] if isinstance(SILLS[0], int) else SILLS[0][0]
        shots.append(('sill', cam('sill', (RIVER[i][0], RIVER[i][2], RIVER[i][1]), 16, 40, lens=35)))
    for name, (x, y, z, dist, elev) in PLACE_CAMS.items():
        shots.append((name, cam(name, (x, y, z), dist, elev, lens=35)))
    def game_cam(name, tx, ty, tz, dist, polar=0.8, az=0.0):
        cd = bpy.data.cameras.new(name)
        cd.sensor_fit = 'VERTICAL'
        cd.angle = math.radians(45)
        cd.clip_start, cd.clip_end = 0.5, 900
        o = bpy.data.objects.new(name, cd)
        bpy.context.collection.objects.link(o)
        o.location = Vector((tx + math.sin(polar) * dist * math.sin(az), -(tz + math.sin(polar) * dist * math.cos(az)), ty + math.cos(polar) * dist))
        o.rotation_euler = (Vector((tx, -tz, ty)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        return o
    shots += [('start', game_cam('start', 0.5, 4, 5, 40)), ('all', game_cam('all', 0, 6, -6, 112)),
              ('low', game_cam('low', 8, 5, -4, 70, 1.1, 0.35))]
    if LEVELS and MAIN_STAIR['run'] >= 0:          # close views: the main stair with its walls, the fall at the arch bridge
        p5, y5, _ = ROAD_PROF['runs'][MAIN_STAIR['run']]
        sm = (MAIN_STAIR['s0'] + MAIN_STAIR['s1']) / 2
        acc = arc_lengths(p5)
        j = min(range(len(p5)), key=lambda m: abs(acc[m] - sm))
        shots.append(('stair', game_cam('stair', p5[j][0], y5[j], p5[j][1], 17, 1.0, 0.55)))
    if LEVELS:
        shots.append(('wall', game_cam('wall', 7.0, 2.4, 19.5, 13, 1.0, -0.5)))     # a town wall and its end at a stair
        shots.append(('notch', game_cam('notch', -10.0, height(-10.0, 1.5), 1.5, 14, 0.8, 0.0)))
        shots.append(('cope', game_cam('cope', 9.0, 1.5, 13.0, 15, 0.9, 0.0)))
        for n_, w_ in enumerate(WHEELS):
            shots.append(('wheel%d' % n_, game_cam('wheel%d' % n_, w_['x'], w_['y'], w_['z'], 9 + 2 * w_['r'], 0.95, w_['yaw'] + 0.9)))
        fl = [f for f in LAYOUT['falls'] if abs(f['x'] - 26.0) < 1.0 and abs(f['z'] - 10.2) < 1.0]
        if fl:
            shots.append(('fall', game_cam('fall', fl[0]['x'] - 1.5, 1.5, fl[0]['z'] + 1.5, 16, 0.95, 1.25)))
    only = C.arg('--shots', None)
    if only:
        shots = [sh for sh in shots if sh[0] in only.split(',')]
    for name, c in shots:
        sc.camera = c
        sc.render.filepath = os.path.join(out_dir, C.arg('--prefix', '') + name + '.png')
        bpy.ops.render.render(write_still=True)
        print('RENDERED', sc.render.filepath)


def level_check(grid):
    """Round 5's number check on the exported height grid: of the land that is not range, spur, peak, bank, wall,
    shore, river or road ramp, the share within 0.6 of one of the five levels."""
    if not LEVELS:
        return
    n = ok = nh = 0
    per = [0] * len(LV_H)
    for j in range(grid['nz']):
        for i in range(grid['nx']):
            x, z = grid['x0'] + i * grid['step'], grid['z0'] + j * grid['step']
            y = grid['y'][j * grid['nx'] + i]
            if island_f(x, z) > 0.97 or shore_off(x, z) > WALL_IN - 0.5:
                continue
            q = RANGE.near(x, z)
            if q is not None and q[0] < 12.0:
                continue
            if any((lambda r: r is not None and r[0] < 7.5)(sp.near(x, z)) for sp in SPURS):
                continue
            if any(math.hypot(x - p['x'], z - p['z']) < p['r'] for p in PEAKS):
                continue
            edge = False
            for e in LV_E:
                r = e.near(x, z)
                if r is not None and r[0] < 5.5:
                    edge = True
            half = HALF_LEVELS and half_level_h(x, z) > 0.05
            d, _, hw = river_at(x, z)
            if edge or d < bank_of(hw) + 2.0:
                continue
            n += 1
            nh += 1 if half else 0
            best = min(range(len(LV_H)), key=lambda k: abs(y - LV_H[k]))
            if abs(y - LV_H[best]) <= 0.6:
                ok += 1
                per[best] += 1
    print('LEVEL_CHECK %d of %d grid points (%.1f%%) within 0.6 of a level (%d of them on half levels); per level %s' % (ok, n, 100.0 * ok / max(n, 1), nh, json.dumps(dict(zip([str(h) for h in LV_H], per)))))


def main():
    out_dir = C.arg('--out', None)
    if not out_dir:
        raise SystemExit('usage: blender -b --python terrain.py -- --out DIR [--render DIR]')
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    check_recipe()
    plan_site()
    if LEVELS:
        plan_stairs()
        plan_faces()
        wall_segments()
        plan_cliffs()
    setup_kinds()
    o = build_terrain()
    pier = build_woodwork()
    water = build_water()
    path = os.path.join(out_dir, 'terrain.glb')
    C.set_sides(set())
    C.export_selected(path, [o, water, pier])
    stats = C.check_file(path, set())
    if stats['tris'] > MAX_TRIS or stats['drawCalls'] > MAX_DRAWS:
        raise RuntimeError('terrain.glb has %d triangles and %d draw calls, budget %d and %d (%s)' % (stats['tris'], stats['drawCalls'], MAX_TRIS, MAX_DRAWS, stats['materials']))
    gstep = 2.0
    gx0 = ISL['cx'] - math.ceil(ISL['rx'] * EXTENT / gstep) * gstep
    gz0 = ISL['cz'] - math.ceil(ISL['rz'] * EXTENT / gstep) * gstep
    gnx, gnz = int(round(2 * (ISL['cx'] - gx0) / gstep)) + 1, int(round(2 * (ISL['cz'] - gz0) / gstep)) + 1
    grid = dict(x0=gx0, z0=gz0, step=gstep, nx=gnx, nz=gnz,
                y=[round(height(gx0 + i * gstep, gz0 + j * gstep), 2) for j in range(gnz) for i in range(gnx)])
    sidecar = {}
    sidecar['@terrain'] = dict(
        file='terrain.glb', flat=flat_points(), flatTol=FLAT_TOL, heights=grid, glows=GLOWS,
        plots={k: [p['x'], p['y'], p['z']] for k, p in PLOTS.items()},
        props={k: (round(v, 2) if isinstance(v, float) else v) for k, v in PROPS.items()},
        bridges={k: (round(v, 2) if isinstance(v, float) else v) for k, v in BRIDGES.items()},
        pier=dict(start=[round(PIER['x0'], 2), PIER['top'], PIER['z']], end=[round(PIER['x1'], 2), PIER['top'], PIER['z']],
                  land=PIER['land'], endGround=PIER['endGround']),
        river=[[round(x, 3), round(level, 4), round(z, 3), round(half, 3)] for x, z, level, half in RIVER],
        fall=dict(x=round(POOL['sx'], 3), z=round(POOL['sz'], 3), ux=round(POOL['ux'], 4), uz=round(POOL['uz'], 4), run=FALL_RUN + FALL_NOTCH + 0.1, half=FALL_HALF + 0.2, level=round(POOL['slevel'], 4)),
        cascades=cascade_info(),
        wheels=[{k: v for k, v in w.items() if k != 'kind'} for w in WHEELS],
        sea=SEA, walk=WALK, water=dict(river='water', falls='water'))
    level_check(grid)
    if BARE:
        json.dump(sidecar, open(os.path.join(out_dir, 'sidecar.json'), 'w'), indent=1)
        print('TERRAIN_OK %s (bare: no scatter)' % json.dumps(stats))
        shots = C.arg('--render', None)
        if shots:
            render_stills(shots, o, water)
        return
    placed = build_scatter()
    kinds, sstats = export_scatter(os.path.join(out_dir, 'scatter.glb'))
    sidecar['@scatter'] = dict(file='scatter.glb', kinds=[dict(name=k, **v) for k, v in sorted(kinds.items())],
                               plots=[[p['x'], p['z'], p['r']] for k, p in PLOTS.items() if k not in MEADOW_PLOTS], sea=SEA, placed=placed)
    json.dump(sidecar, open(os.path.join(out_dir, 'sidecar.json'), 'w'), indent=1)
    hs = [v.co.z for v in o.data.vertices]
    print('TERRAIN_OK %s lowest=%.2f highest=%.2f river=%.2f..%.2f gridTop=%.2f' % (json.dumps(stats), min(hs), max(hs), RIVER[0][2], RIVER[-1][2], max(grid['y'])))
    print('SCATTER_OK %s drawn=%d instances=%d' % (json.dumps(sstats), sum(v['count'] * v['tris'] for v in kinds.values()), sum(v['count'] for v in kinds.values())))
    shots = C.arg('--render', None)
    if shots:
        render_stills(shots, o, water)


main()
