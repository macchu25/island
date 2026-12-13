"""Home island (island C): the ground of the whole island, in island space.

  blender -b --python art/blender/home/terrain.py -- --out apps/web/public/assets/island-c [--render DIR]
  then: pnpm home:pack

Writes OUT/terrain.glb and OUT/scatter.glb (uncompressed) and OUT/sidecar.json (`@terrain`, `@scatter`);
art/blender/home/pack.mjs compresses the files, checks them against the layout and writes manifest.json version 2.
With --render DIR it also renders stills of the finished ground (top view, two views from the game's side) into DIR.

A port of art/blender/mining/terrain.py (the mining island's ground), reading apps/web/src/island/layout.json:
  - one height field over the island outline: sea-level land in front, a ridge along the back rim that joins the
    two back mountains (the plot `gas` sits on its saddle), the layout's peaks as mountains with ledges, rock faces
    and crags, a cliff where high land meets the sea and a beach where low land does;
  - every plot flat at its own `y` inside its radius (and FLAT_PAD more), blending into the land over BLEND;
  - the layout's river cut into the land from its source on the east mountain to the sea, its surface only ever
    going down; the pond as still water of the same kind; a timber bridge where a path crosses the river;
  - the layout's path graph painted into the ground (trodden earth), lanterns, fences and signposts beside it;
  - a timber pier from the dock plot out over the sea, with a moored boat.
Ground kinds are not separate meshes: every vertex carries (rock, sand) weights in the second UV set and a tint in
the vertex colour, so apps/web/src/mining/terrainMaterial.ts draws the ground unchanged.

The builders below are copies of the mining recipe's (bridge, lantern, fence, signpost, crate, barrel, boat, wood
litter, scatter export): those read the mining module's own globals (its layout, its height function), so they
cannot be imported. The helpers they call are the home island's (art/blender/island_c/build.py executed without its
last line, as the mining recipe does).

Axes: functions below work in three.js ground axes (x, z); a vertex is written as Blender (x, -z, height).
"""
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

LAYOUT = json.load(open(os.path.join(C.ROOT, 'apps', 'web', 'src', 'island', 'layout.json'), encoding='utf-8'))
ISL = LAYOUT['island']
PLOTS = {}
for _grp in ('buildings', 'habitats'):
    for _k, _v in LAYOUT[_grp].items():
        PLOTS[_k] = dict(x=_v['x'], y=_v['y'], z=_v['z'], r=_v['r'], group=_grp)
PEAKS = [dict(p, seed=61.0 + 7.0 * i) for i, p in enumerate(LAYOUT['peaks'])]
POND = LAYOUT['pond']
TOWN = ('breeding', 'market', 'extractor', 'codex')

MAX_TRIS, MAX_BYTES = 48000, 560_000
STEP = 0.5              # grid step of the ground
BLEND = 3.0             # a plot's flat ground reaches the land's own height this far outside its flat disc
FLAT_PAD = 0.8          # the flat disc reaches this far outside the plot's radius (a triangle across the rim stays flat)
SEA = -1.25             # apps/web/src/island/c/look.ts FLAT_SEA.y
SEABED = -1.9
FLAT_TOL = 0.02         # pack.mjs: the exported ground is this flat at every plot
EXTENT = 1.25           # the ground mesh and the height grid cover the ellipse radii times this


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


# Headlands: where a mountain or the dock stands near the ellipse's rim, the outline reaches out (angle in degrees
# from the island centre, three.js x/z; amount as a factor of the radius; half width in degrees).
HEADLANDS = [(-59.0, 0.11, 16.0), (-140.5, 0.11, 15.0), (-15.6, 0.05, 13.0), (156.0, 0.08, 11.0)]


def outline_r(th):
    """The island outline as a factor of the ellipse radius by angle: bays and headlands, never a plain ellipse."""
    r = (1.0 + 0.045 * math.sin(3 * th + 0.7) + 0.03 * math.sin(5 * th + 2.1) + 0.02 * math.sin(7 * th + 0.4)
         + 0.012 * math.sin(11 * th + 1.3))
    for deg, amount, width in HEADLANDS:
        d = ang_diff(th, math.radians(deg)) / math.radians(width)
        r += amount * math.exp(-d * d)
    return r


def island_f(x, z):
    """0 at the island centre, 1 on the outline."""
    dx = (x - ISL['cx']) / ISL['rx']
    dz = (z - ISL['cz']) / ISL['rz']
    return math.hypot(dx, dz) / outline_r(math.atan2(dz, dx))


def plot_gap(x, z):
    """Distance to the nearest plot rim (negative inside a plot)."""
    return min(math.hypot(x - p['x'], z - p['z']) - p['r'] for p in PLOTS.values())


# ---------------------------------------------------------------- the land
# The ridge along the back rim: (x, z, crest height). It joins the cave peak, the two back mountains and the
# quarry peak; the plot `gas` sits on its saddle between the west and east mountains.
RIDGE = [(-28.0, -24.0, 2.8), (-13.0, -28.0, 4.2), (-1.0, -28.0, 5.9), (8.0, -29.0, 4.4), (17.0, -29.0, 4.2),
         (26.0, -22.0, 2.8), (32.0, -13.0, 2.0)]
RIDGE_W = 8.0


def ridge_h(x, z):
    best, hh = 1e9, 0.0
    for (ax, az, ah), (bx, bz, bh) in zip(RIDGE, RIDGE[1:]):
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


def peak_h(p, x, z):
    """A mountain or hill of the layout: the summit at its `h`, the foot at its `r` (spurs and gullies by direction),
    ledges and crags on its flanks."""
    dx, dz = x - p['x'], z - p['z']
    d = math.hypot(dx, dz)
    if d > p['r'] * 1.4:
        return 0.0
    th = math.atan2(dz, dx)
    s = p['seed']
    mod = 1.0 + 0.2 * n2(math.cos(th) * 1.6, math.sin(th) * 1.6, s) + 0.08 * n2(math.cos(th) * 4.0, math.sin(th) * 4.0, s + 1)
    mod = lerp(1.0, mod, smoothstep(0.0, 0.35 * p['r'], d))     # a round summit: the grid round it stays high
    t = d / (p['r'] * mod)
    if t >= 1.0:
        return 0.0
    big = p['h'] >= 4.0
    if big:
        prof = massif(t)
    else:
        prof = 1.0 - smoothstep(0.0, 1.0, t)
    h = p['h'] * prof
    rid = 1.0 - abs(n2(x * 0.3, z * 0.3, s + 2))
    h += p['h'] * (0.16 if big else 0.06) * 4 * t * (1 - t) * smoothstep(0.12, 0.3, t) * (rid * rid - 0.45)
    return h


# A big peak's profile, summit to foot: (distance as a part of the foot radius, height as a part of h). A clear summit
# over a steep upper half (rock faces), then low shoulders (grass) run out to the foot.
# Between two points the curve is half straight, half smoothstep, so each point is a ledge.
MASSIF = [(0.0, 1.0), (0.08, 0.95), (0.25, 0.72), (0.5, 0.38), (0.7, 0.16), (0.85, 0.05), (1.0, 0.0)]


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


def shore_start(x, z, h):
    """Where the land starts to fall to the sea (outline factor): a wide beach where the land is low and in front,
    a cliff right at the rim where it is high."""
    front = smoothstep(-0.1 * ISL['rz'], 0.5 * ISL['rz'], z - ISL['cz'])
    low = lerp(0.86, 0.8, front)
    return lerp(low, 0.955, smoothstep(0.8, 4.0, h))


def height_land(x, z):
    """Land, ridge and peaks, before the shore and the plots."""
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
    h = lerp(h, SEABED, smoothstep(shore_start(x, z, h), 1.0, f))
    # level ground round the pond (before the plots: a plot's flat disc always wins)
    d = math.hypot(x - POND['x'], z - POND['z'])
    if d < POND['r'] + 4.0:
        h = lerp(h, POND_GROUND, 1.0 - smoothstep(POND['r'] + 0.8, POND['r'] + 4.0, d))
    ks = {}
    for key, p in PLOTS.items():
        k = plot_k(p, x, z, DOCK_BLEND if key == 'dock' else BLEND)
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


def _pond_level():
    global POND_GROUND, POND_LEVEL
    POND_GROUND = pond_ground()
    POND_LEVEL = POND_GROUND - 0.22


POND_LEVEL = 0.0
_pond_level()


# The river: the layout's course from its source on the east mountain to the sea.
RIVER_BED = 0.35
BRIDGE_WIDE, BRIDGE_RISE, PLANK = 2.5, 0.6, 0.06
BEAM_DROP = 0.36       # the cross beam under an inner post: its underside this far below the deck's top


def plan_river():
    """Samples (x, z, water surface, half width) every 0.5 along the course. The surface only ever goes down: where
    the land would rise in front of the water, the bed is cut through it."""
    run = C.resample(C.chaikin([tuple(p) for p in LAYOUT['river']], 3), 0.5)
    total = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(run, run[1:]))
    out, level, s = [], 1e9, 0.0
    for i, (x, z) in enumerate(run):
        if i:
            s += math.hypot(x - run[i - 1][0], z - run[i - 1][1])
        level = min(level, max(height_dry(x, z) - 0.3, SEA - 0.02))
        out.append((x, z, level, lerp(0.75, 1.75, smoothstep(0.0, 0.4, s / total))))
    return out


RIVER = plan_river()
RIVER_BOX = (min(p[0] for p in RIVER) - 4.0, max(p[0] for p in RIVER) + 4.0, min(p[1] for p in RIVER) - 4.0, max(p[1] for p in RIVER) + 4.0)


def river_at(x, z):
    """(distance to the river's centre line, water surface there, half width there); far away: (1e9, 0, 1)."""
    if not (RIVER_BOX[0] <= x <= RIVER_BOX[1] and RIVER_BOX[2] <= z <= RIVER_BOX[3]):
        return 1e9, 0.0, 1.0
    best, bi = 1e9, 0
    for i, (px, pz, _, _) in enumerate(RIVER):
        d = (px - x) * (px - x) + (pz - z) * (pz - z)
        if d < best:
            best, bi = d, i
    return math.sqrt(best), RIVER[bi][2], RIVER[bi][3]


def bank_of(half):
    return half + 0.8


def height(x, z):
    h = height_dry(x, z)
    d, level, half = river_at(x, z)
    bank = bank_of(half)
    if d < bank:
        if level - RIVER_BED < h:
            h = lerp(level - RIVER_BED, h, smoothstep(0.45 * half, bank, d))
        # Where the land beside the river is lower than the water (a river along a slope), a low levee holds it.
        if d > half - 0.25 and level > SEA + 0.05:
            h = max(h, level + 0.04 - 2.0 * max(0.0, d - half - 0.25))
    for bp in BRIDGE_PLAN:                      # under a bridge the bank is dug below the planks
        a = (x - bp['x']) * bp['tx'] + (z - bp['z']) * bp['tz']
        b = abs(-(x - bp['x']) * bp['tz'] + (z - bp['z']) * bp['tx'])
        if abs(a) <= bp['half'] and b < 1.9:
            h = lerp(min(h, deck_line(bp, a) - PLANK - 0.03), h, smoothstep(1.3, 1.9, b))
    return h


BRIDGE_PLAN = []        # filled once the crossings are known (below): empty while they are planned


def deck_line(bp, a):
    """The deck's top along a bridge: from bank to bank with an arch of BRIDGE_RISE."""
    s = (a + bp['half']) / (2 * bp['half'])
    return bp['e0'] + (bp['e1'] - bp['e0']) * s + BRIDGE_RISE * (1 - (2 * s - 1) ** 2)


def water_dist(x, z):
    """Distance to open water of the river or the pond (from the water's edge; negative in the water)."""
    d, _, half = river_at(x, z)
    return min(d - half, math.hypot(x - POND['x'], z - POND['z']) - POND['r'])


# ---------------------------------------------------------------- ground kinds
# Ground kind and tint of each plot's surroundings. A tint multiplies the mixed textures; values are linear, at most 1.
PLOT_LOOK = dict(
    breeding=('grass', None), extractor=('grass', None), codex=('grass', None), market=('grass', None),
    dock=('sand', (0.94, 0.82, 0.62)), workshop=('rock', (0.66, 0.62, 0.6)),
    metal=('rock', (0.46, 0.4, 0.38)), quarry=('sand', (0.97, 0.92, 0.82)), crystal=('rock', (0.52, 0.44, 0.56)),
    spring=('sand', (0.6, 0.64, 0.6)), gas=('grass', (0.86, 1.0, 0.84)), noble=('rock', (0.56, 0.6, 0.7)),
    halogen=('grass', (0.9, 1.0, 0.72)))
GRASS_T, GRASS_DRY_T, MEADOW_T = (0.72, 0.86, 0.56), (0.93, 0.84, 0.52), (0.8, 0.92, 0.5)
ROCK_T, SAND_T, BEACH_T = (0.78, 0.73, 0.68), (0.94, 0.8, 0.58), (1.0, 0.9, 0.7)
PATH_T, WET_T = (0.64, 0.5, 0.35), (0.5, 0.5, 0.44)      # trodden earth; wet gravel of the river bank
WOOD_SHADE = 0.22       # the ground under a wood is this much darker


def plot_reach(key, p, x, z):
    d = math.hypot(x - p['x'], z - p['z'])
    seed = 11.0 + 3.0 * sorted(PLOTS).index(key)
    return 1.0 - smoothstep(p['r'] - 1.0, p['r'] + 2.5 + 1.8 * n2(x * 0.3, z * 0.3, seed), d)


def town_k(x, z):
    """1 in the meadow round the town plots, 0 away from them."""
    return 1.0 - smoothstep(3.0, 9.0, min(math.hypot(x - PLOTS[k]['x'], z - PLOTS[k]['z']) - PLOTS[k]['r'] for k in TOWN))


def beach_k(x, z, h):
    """The sandy beach: the low shore, widest in front."""
    f = island_f(x, z)
    front = smoothstep(-0.05 * ISL['rz'], 0.45 * ISL['rz'], z - ISL['cz'])
    start = lerp(0.9, 0.8, front)
    return smoothstep(start, start + 0.05, f) * (1.0 - smoothstep(0.5, 1.6, h)) * lerp(0.6, 1.0, front)


def ground(x, z, h, slope):
    """(rock weight, sand weight, tint) of a point."""
    a = n2(x * 0.11, z * 0.11, 9.0)
    b = n2(x * 0.23, z * 0.23, 3.0)
    beach = max(beach_k(x, z, h), 1.0 - smoothstep(-0.9, -0.3, h + 0.2 * a))
    back = smoothstep(-0.05 * ISL['rz'], -0.45 * ISL['rz'], z - ISL['cz'])
    # bare rock on the high ground at the back: all of it where steep, patchy on the flat ledges
    high = smoothstep(3.5, 4.5, h + 0.8 * a) * back * lerp(0.6, 1.0, smoothstep(0.3, 0.7, slope))
    rock = max(smoothstep(0.7, 1.05, slope + 0.15 * b), high)
    for p in PEAKS:                                     # rock faces from about mid-height up on the big peaks
        if p['h'] >= 4.0:
            d = math.hypot(x - p['x'], z - p['z'])
            if d < p['r'] * 1.05:
                rock = max(rock, smoothstep(0.38, 0.52, h / p['h'] + 0.06 * a) * (1.0 - smoothstep(0.75 * p['r'], 1.05 * p['r'], d)))
    sand = beach * (1.0 - rock)
    reach = [(key, p, plot_reach(key, p, x, z)) for key, p in PLOTS.items()]
    for key, p, w in reach:
        if w <= 0:
            continue
        kind = PLOT_LOOK[key][0]
        rock = max(rock, w) if kind == 'rock' else rock * (1 - w)
        sand = max(sand, w) if kind == 'sand' else sand * (1 - w)
    worn = 1.0 - smoothstep(0.85, 1.45 + 0.25 * b, path_dist(x, z))
    bank = 1.0 - smoothstep(0.4, 1.4, water_dist(x, z) + 0.0)
    bare = max(worn, bank)
    rock *= 1.0 - bare
    sand = max(sand, 0.85 * worn, 0.75 * bank)
    tot = rock + sand
    if tot > 1.0:
        rock, sand = rock / tot, sand / tot
    grass = 1.0 - rock - sand
    shade = (0.92 + 0.08 * b) * (1.0 - WOOD_SHADE * grass * forest(x, z))
    green = mix3(GRASS_T, GRASS_DRY_T, smoothstep(-0.1, 0.55, n2(x * 0.045, z * 0.045, 21.0)))
    green = mix3(green, MEADOW_T, 0.6 * town_k(x, z))
    sand_t = mix3(SAND_T, BEACH_T, beach)
    tint = tuple((grass * green[i] + rock * ROCK_T[i] + sand * sand_t[i]) * shade for i in range(3))
    for key, p, w in reach:
        look = PLOT_LOOK[key][1]
        if w > 0 and look:
            tint = mix3(tint, look, w)
    tint = mix3(tint, PATH_T, 0.9 * worn)
    tint = mix3(tint, WET_T, 0.8 * bank)
    if h < SEA + 0.45:                      # wet band at the water line and the sea bed
        tint = tuple(c * lerp(0.62, 1.0, smoothstep(SEA - 0.2, SEA + 0.45, h)) for c in tint)
    return rock, sand, tuple(min(1.0, max(0.0, c)) for c in tint)


# ---------------------------------------------------------------- paths (three.js ground axes)
def plot_edge(key, frm):
    """The point of a plot's rim that faces `frm`."""
    p = PLOTS[key]
    d = math.hypot(frm[0] - p['x'], frm[1] - p['z'])
    return (p['x'] + (frm[0] - p['x']) / d * p['r'], p['z'] + (frm[1] - p['z']) / d * p['r'])


def plan_paths():
    """The layout's path graph: each entry from plot rim to plot rim through its way points."""
    runs, ends = [], []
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
        runs.append(C.chaikin(way, 2))
        ends.append((pts[0], pts[-1]))
    return runs, ends


PATHS, PATH_ENDS = plan_paths()
SEGS = [(a[0], a[1], b[0], b[1]) for run in PATHS for a, b in zip(run, run[1:])]


def path_dist(x, z):
    best = 1e9
    for ax, az, bx, bz in SEGS:
        if max(ax, bx) + 3.0 < x or min(ax, bx) - 3.0 > x or max(az, bz) + 3.0 < z or min(az, bz) - 3.0 > z:
            best = min(best, 3.0) if best > 3.0 else best
            continue
        vx, vz = bx - ax, bz - az
        wx, wz = x - ax, z - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, (wx * vx + wz * vz) / l2))
        best = min(best, math.hypot(wx - t * vx, wz - t * vz))
    return best


# ---------------------------------------------------------------- plants and stones
# At most 2,600 instances in all (pack.mjs): the counts below add up to 2,590.
PINES, BUSHES, TUFTS, FLOWERS, PEBBLES, BOULDERS = 260, 150, 800, 520, 130, 90
FOOT_BOULDERS = 40
EDGING, REEDS, RIVER_STONES, SHORE_ROCKS = 280, 200, 50, 80
PINE_TIERS = 7
KINDS_MAX = 14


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


def in_front(x, z, reach):
    """True between a plot and the camera: a tall thing there would stand in front of the monsters."""
    return any(abs(x - p['x']) < p['r'] + 1.5 and 0 < z - p['z'] < p['r'] + reach for p in PLOTS.values())


def forest(x, z):
    """0 in open meadow, 1 inside a wood: pine woods on the west side and on the knoll, patches elsewhere, none
    in the town meadow."""
    patch = smoothstep(0.0, 0.4, n2(x * 0.07, z * 0.07, 41.0))
    west = smoothstep(-15.0, -24.0, x) * smoothstep(-0.2, 0.25, n2(x * 0.11, z * 0.11, 44.0) + 0.3)
    kn = [p for p in PEAKS if p['name'] == 'knoll'][0]
    knoll = 1.0 - smoothstep(kn['r'] - 1.0, kn['r'] + 3.0, math.hypot(x - kn['x'], z - kn['z']))
    v = max(0.55 * patch, west, knoll)
    back = smoothstep(-0.05 * ISL['rz'], -0.4 * ISL['rz'], z - ISL['cz'])
    high = smoothstep(2.4, 3.4, height(x, z)) * back                # bare rock on the high ground at the back
    return v * (1.0 - 0.95 * town_k(x, z)) * (1.0 - 0.9 * high)


def weights(x, z, h):
    rock, sand, _ = ground(x, z, h, slope_at(x, z))
    return 1.0 - rock - sand, rock, sand


def want_pine(x, z, h):
    if site_gap(x, z) < 2.2 or in_front(x, z, 9.0) or path_dist(x, z) < 1.9 or slope_at(x, z) > 0.6:
        return 0.0
    grass, _, _ = weights(x, z, h)
    return 0.0 if grass < 0.55 else forest(x, z)


def want_bush(x, z, h):
    if site_gap(x, z) < 1.0 or in_front(x, z, 3.5) or path_dist(x, z) < 1.4:
        return 0.0
    grass, _, _ = weights(x, z, h)
    return 0.0 if grass < 0.35 else 0.15 + 0.85 * forest(x, z)


def want_tuft(x, z, h):
    if site_gap(x, z) < 0.4 or path_dist(x, z) < 1.1:
        return 0.0
    grass, _, _ = weights(x, z, h)
    return 0.0 if grass < 0.45 else grass * (0.35 + 0.65 * (0.5 + 0.5 * n2(x * 0.21, z * 0.21, 43.0)))


def want_flower(x, z, h):
    if site_gap(x, z) < 0.6 or path_dist(x, z) < 1.15:
        return 0.0
    grass, _, _ = weights(x, z, h)
    if grass < 0.6:
        return 0.0
    patches = smoothstep(0.0, 0.4, n2(x * 0.13, z * 0.13, 47.0))
    return (1.0 - 0.8 * forest(x, z)) * max(0.35 * patches, town_k(x, z) * (0.35 + 0.65 * patches))


def want_pebble(x, z, h):
    if site_gap(x, z) < 0.3 or path_dist(x, z) < 1.0:
        return 0.0
    grass, _, _ = weights(x, z, h)
    return 0.0 if grass > 0.55 else 0.8


def want_boulder(x, z, h):
    if site_gap(x, z) < 1.3 or in_front(x, z, 4.5) or path_dist(x, z) < 1.8:
        return 0.0
    grass, rock, _ = weights(x, z, h)
    high = smoothstep(2.5, 4.5, h)                      # the bare high ground at the back
    return max(smoothstep(0.35, 0.8, rock) * (0.25 + 0.35 * high), 0.03)


def want_foot_boulder(x, z, h):
    """Big boulders round the foot of the big peaks, fallen from their faces."""
    if site_gap(x, z) < 1.5 or in_front(x, z, 4.5) or path_dist(x, z) < 2.0:
        return 0.0
    best = 0.0
    for p in PEAKS:
        if p['h'] >= 4.0:
            t = math.hypot(x - p['x'], z - p['z']) / p['r']
            best = max(best, smoothstep(0.55, 0.7, t) * (1.0 - smoothstep(0.95, 1.15, t)))
    return best


def want_edging(x, z, h):
    """Stones along a path's two edges, in loose runs."""
    d = path_dist(x, z)
    if not 1.05 <= d <= 1.6 or site_gap(x, z) < 0.3:
        return 0.0
    return 0.25 + 0.75 * smoothstep(-0.25, 0.2, n2(x * 0.35, z * 0.35, 53.0))


def want_reed(x, z, h):
    d = water_dist(x, z)
    return 1.0 if 0.05 <= d <= 1.2 and site_gap(x, z) > 0.5 and path_dist(x, z) > 1.5 else 0.0


def want_river_stone(x, z, h):
    d = water_dist(x, z)
    return 1.0 if -0.35 <= d <= 0.45 and site_gap(x, z) > 0.5 and path_dist(x, z) > 1.8 else 0.0


def want_shore_rock(x, z, h):
    """Blocks of rock along the shore where it is not a beach: the island's rocky rim."""
    f = island_f(x, z)
    if not 0.9 <= f <= 1.0 or h > 1.6 or site_gap(x, z) < 1.5 or path_dist(x, z) < 1.8 or in_front(x, z, 4.0):
        return 0.0
    return 1.0 - smoothstep(0.2, 0.6, beach_k(x, z, max(h, 0.0)))


def setup_kinds():
    """The home island's plant kinds (pines, bushes, tufts, flowers, pebbles), two boulders and a block of rock."""
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    C.T.make_standins(force=False)
    C.make_materials()
    full = C.pine_geom
    C.pine_geom = lambda seed, tiers, width, height: full(seed, min(tiers, PINE_TIERS), width, height)
    C.make_protos()
    C.pine_geom = full

    def boulder(seed):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0)
        o = C.reg(C._active(), 'rock', 'scatter')
        C.lumpy(o, 0.24, 1.3, seed)
        C.lumpy(o, 0.08, 3.6, seed + 50)
        o.scale = (1.25, 1.0, 0.72)
        o.location = (0, 0, 0.2)

    def block(seed):
        """An angular block: a bevelled cube, a little lumpy, flat shaded."""
        bpy.ops.mesh.primitive_cube_add(size=1.0)
        o = C.reg(C._active(), 'rock', 'scatter', smooth=False)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.12, segments=1, affect='EDGES')
        bm.to_mesh(o.data)
        bm.free()
        C.lumpy(o, 0.08, 2.2, seed)
        o.scale = (1.3, 0.95, 0.75)
        o.location = (0, 0, 0.18)
    C.proto('boulder_a', 'boulders', lambda: boulder(401))
    C.proto('boulder_b', 'boulders', lambda: boulder(402))
    C.proto('block_a', 'boulders', lambda: block(403))
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k


def scatter(kinds, n, seed, want, smin, smax, sink=0.03, tilt=0.1, water_min=None):
    rr = random.Random(seed)
    placed = tries = 0
    while placed < n and tries < n * 150:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.15, 1.15) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.15, 1.15) * ISL['rz']
        if island_f(x, z) > 0.995:
            continue
        h = height(x, z)
        if h < SEA + 0.45:
            continue
        if water_min is None and water_dist(x, z) < 1.0:
            continue
        if rr.random() > want(x, z, h):
            continue
        C.inst(rr.choice(kinds), (x, -z, h - sink), rot=(rr.uniform(-tilt, tilt), rr.uniform(-tilt, tilt), rr.uniform(0, 6.3)),
               scale=rr.uniform(smin, smax))
        placed += 1
    return placed


def build_scatter():
    n = dict(
        pines=scatter(('pine_a', 'pine_b', 'pine_c'), PINES, 501, want_pine, 0.8, 1.35, sink=0.05, tilt=0.04),
        bushes=scatter(('bush_a', 'bush_b'), BUSHES, 502, want_bush, 0.7, 1.35),
        tufts=scatter(('tuft_a', 'tuft_c'), TUFTS, 503, want_tuft, 0.9, 1.6, tilt=0.15),
        flowers=scatter(('flowers_y', 'flowers_w', 'flowers_p'), FLOWERS, 504, want_flower, 0.9, 1.4),
        pebbles=scatter(('pebble_a',), PEBBLES, 505, want_pebble, 0.08, 0.2, tilt=0.3),
        boulders=scatter(('boulder_a', 'boulder_b', 'block_a'), BOULDERS, 506, want_boulder, 0.3, 0.95, sink=0.12, tilt=0.2),
        footBoulders=scatter(('boulder_a', 'boulder_b', 'block_a'), FOOT_BOULDERS, 511, want_foot_boulder, 0.9, 1.5, sink=0.2, tilt=0.2),
        edging=scatter(('pebble_a',), EDGING, 507, want_edging, 0.11, 0.27, tilt=0.3),
        reeds=scatter(('tuft_c',), REEDS, 508, want_reed, 2.2, 3.4, tilt=0.12, water_min=0.0),
        riverStones=scatter(('boulder_a', 'block_a'), RIVER_STONES, 509, want_river_stone, 0.16, 0.38, sink=0.08, tilt=0.25, water_min=0.0),
        shoreRocks=scatter(('block_a', 'boulder_b'), SHORE_ROCKS, 510, want_shore_rock, 0.6, 1.25, sink=0.2, tilt=0.25),
    )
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


def build_water():
    """The water: a ribbon along the river's course at its surface level, from the source to where it meets the sea,
    and the pond's disc. One mesh, one material."""
    verts, faces = [], []
    n = len(RIVER)
    for i, (x, z, level, half) in enumerate(RIVER):
        # The shoreline: the water mesh stops before its surface comes down to the sea's level. From there the bed
        # lies under the sea plane, which fills it, so no river surface lies on (or just under) the open sea.
        if i > 2 and (level <= SEA + 0.02 or height_dry(x, z) <= SEA + 0.05):
            break
        ax, az = RIVER[max(i - 1, 0)][:2]
        bx, bz = RIVER[min(i + 1, n - 1)][:2]
        tl = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / tl, (bx - ax) / tl
        verts += [(x + nx * half, -(z + nz * half), level), (x - nx * half, -(z - nz * half), level)]
        if i:
            a = 2 * (i - 1)
            faces.append((a, a + 1, a + 3, a + 2))
    flip = None
    me = bpy.data.meshes.new('water')
    me.from_pydata(verts, [], faces)
    me.update()
    flip = me.polygons[0].normal.z < 0
    if flip:
        faces = [tuple(reversed(f)) for f in faces]
    c0 = len(verts)                                 # the pond: a fan of 28 triangles
    verts.append((POND['x'], -POND['z'], POND_LEVEL))
    seg = 28
    for k in range(seg):
        a = 2 * math.pi * k / seg
        rr = POND['r'] * (1.0 + 0.06 * math.sin(3 * a + 1.0))
        verts.append((POND['x'] + rr * math.cos(a), -(POND['z'] + rr * math.sin(a)), POND_LEVEL))
    for k in range(seg):
        faces.append((c0, c0 + 1 + (k + 1) % seg, c0 + 1 + k))     # Blender y = -z flips the turn: this order faces up
    bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new('water')
    me.from_pydata(verts, [], faces)
    me.update()
    if any(p.normal.z < 0 for p in me.polygons):
        raise RuntimeError('a water face points down')
    me.uv_layers.new(name='UVMap')
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    col = me.color_attributes['Col']
    for lp in me.loops:
        col.data[lp.index].color = (0.15, 0.38, 0.45, 1.0)
    me.shade_smooth()
    mat = bpy.data.materials.new('water')
    mat.use_backface_culling = True
    me.materials.append(mat)
    o = bpy.data.objects.new('water', me)
    bpy.context.collection.objects.link(o)
    return o


def river_tangent(x, z):
    best, bi = 1e9, 0
    for i, p in enumerate(RIVER):
        d = (p[0] - x) ** 2 + (p[1] - z) ** 2
        if d < best:
            best, bi = d, i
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
        out.append(dict(x=x, z=z, tx=tx, tz=tz, half=half, e0=e0, e1=e1, path=r))
    return out


BRIDGE_PLAN[:] = plan_bridges()
BRIDGE_DECKS = []       # (x, z, tangent x, tangent z, half length, deck height along the bridge), one per bridge
BRIDGES = dict(count=0, planks=0, posts=0, piles=0, footings=0, rise=0.0, endGap=0.0, overWater=1e9, clearWidth=0.0, at=[])

POST_IN, POST_END = 0.12, 0.16


def build_bridge(n, bp):
    """A timber footbridge along (tx, tz) through (x, z): single planks on three arched beams, stone footings on both
    banks, piles in the river under the inner rail posts, a hand rail and a knee rail from post to post. Its length
    follows the angle at which the path meets the river; the clear width between the rail posts is at least 2.2."""
    rr = random.Random(700 + n)
    x, z, tx, tz, half = bp['x'], bp['z'], bp['tx'], bp['tz'], bp['half']
    posts = [-half + 0.3 + k * (2 * half - 0.6) / 4 for k in range(5)]
    yaw = math.atan2(-tz, tx)
    at = lambda a, b: (x + tx * a - tz * b, z + tz * a + tx * b)

    def line(a):
        return deck_line(bp, a)
    inner = [k * 0.15 for k in range(-int((half - 0.5) / 0.15), int((half - 0.5) / 0.15) + 1)]
    lift = max(0.0, max(height(*at(a, b)) + PLANK + 0.02 - line(a) for a in inner for b in (-1.2, -0.6, 0.0, 0.6, 1.2)))
    top = lambda a: line(a) + lift
    slope = lambda a0, a1: -math.atan2(top(a1) - top(a0), a1 - a0)

    def beam(a0, a1, b, up, size, mkey):
        px, pz = at((a0 + a1) / 2, b)
        ln = math.hypot(a1 - a0, top(a1) - top(a0))
        C.box((px, -pz, (top(a0) + top(a1)) / 2 + up), (ln + 0.06, size[0], size[1]), mkey, 'pier', rot=(0, slope(a0, a1), yaw))

    a = -half + 0.15
    while a < half - 0.1:
        px, pz = at(a, rr.uniform(-0.03, 0.03))
        C.box((px, -pz, top(a) - PLANK / 2 + rr.uniform(-0.012, 0.012)), (0.27, BRIDGE_WIDE + rr.uniform(-0.05, 0.08), PLANK), 'timber', 'pier',
              rot=(0, slope(a - 0.14, a + 0.14), yaw + rr.uniform(-0.02, 0.02)))
        BRIDGES['planks'] += 1
        a += 0.3
    stations = (-half, *posts[1:-1], half)
    for b in (-0.95, 0.0, 0.95):
        for a0, a1 in zip(stations, stations[1:]):
            beam(a0, a1, b, -PLANK - 0.08, (0.12, 0.16), 'timber_dark')
    side = BRIDGE_WIDE / 2 - 0.04
    for k, a in enumerate(posts):
        end = k in (0, len(posts) - 1)
        wet = river_at(*at(a, 0))[0] < river_at(*at(a, 0))[2] - 0.15
        for b in (-side, side):
            px, pz = at(a, b)
            w, tall = (POST_END, 1.0) if end else (POST_IN, 0.9)
            C.box((px, -pz, top(a) + tall / 2 - 0.1), (w, w, tall), 'timber_dark', 'pier', rot=(0, 0, yaw), bevel=0.02 if end else 0.0)
            BRIDGES['posts'] += 1
            if wet and not end:
                low = height(px, pz) - 0.3
                C.cyl((px, -pz, (top(a) - 0.1 + low) / 2), 0.1, top(a) - 0.1 - low, 'timber_dark', 'pier', verts=7)
                BRIDGES['piles'] += 1
        if wet and not end:
            px, pz = at(a, 0)
            C.box((px, -pz, top(a) - BEAM_DROP + 0.07), (0.14, BRIDGE_WIDE + 0.3, 0.14), 'timber_dark', 'pier', rot=(0, 0, yaw))
            # the lowest timber across the river (the cross beam's underside) above the water
            BRIDGES['overWater'] = min(BRIDGES['overWater'], top(a) - BEAM_DROP - river_at(px, pz)[1])
    for b in (-side, side):
        for a0, a1 in zip(posts, posts[1:]):
            beam(a0, a1, b, 0.62, (0.07, 0.09), 'timber')
            beam(a0, a1, b, 0.34, (0.06, 0.08), 'timber')
    for sgn in (-1, 1):
        a = sgn * (half - 0.6)
        px, pz = at(a, 0)
        low, high = min(height(*at(a - 0.4, 0)), height(*at(a + 0.4, 0))) - 0.45, top(a) - PLANK - 0.17
        if high - low < 0.3:
            raise RuntimeError('bridge %d: no room for a footing at %.1f (%.2f)' % (n, a, high - low))
        C.box((px, -pz, (low + high) / 2), (0.8, BRIDGE_WIDE + 0.5, high - low), 'rock', 'pier', rot=(0, 0, yaw), bevel=0.06)
        BRIDGES['footings'] += 1
    BRIDGE_DECKS.append((x, z, tx, tz, half, top))
    BRIDGES['count'] += 1
    BRIDGES['at'].append([round(x, 2), round(top(0), 3), round(z, 2), round(half, 2)])
    BRIDGES['clearWidth'] = round(2 * (side - POST_END / 2), 3)
    BRIDGES['rise'] = round(min(BRIDGES['rise'] or 9.0, top(0) - (top(-half) + top(half)) / 2), 3)
    BRIDGES['endGap'] = round(max(BRIDGES['endGap'], top(-half) - height(*at(-half, 0)), top(half) - height(*at(half, 0))), 3)
    if BRIDGES['endGap'] > 0.12:
        raise RuntimeError('bridge %d: a deck end hangs %.2f above the ground' % (n, BRIDGES['endGap']))
    if BRIDGES['overWater'] < 0.08:
        raise RuntimeError('bridge %d: its cross beams are %.2f above the water, wanted 0.08' % (n, BRIDGES['overWater']))


def deck_at(x, z):
    """Height of a bridge deck over (x, z) (within its planks' width), or None."""
    for bx, bz, tx, tz, half, top in BRIDGE_DECKS:
        a, b = (x - bx) * tx + (z - bz) * tz, -(x - bx) * tz + (z - bz) * tx
        if abs(a) <= half and abs(b) < BRIDGE_WIDE / 2:
            return top(a), abs(b)
    return None


# ---------------------------------------------------------------- the walking route
WALK = dict(points=[], offPath=0.0, onDeck=0.0, decks=0, length=0.0, closeGap=0.0)
WALK_STEP = 1.0
WALK_RING = 0.6         # the route goes round a plot this far outside its rim
WALK_LANE = 0.45        # a path walked both ways: each way keeps this far to its own side
# The plots in the order the route visits them: the east loop over both bridges, the west loop by the dock, then
# out to the market and back (the market is a dead end), round to the start.
WALK_PLOTS = ['breeding', 'codex', 'halogen', 'quarry', 'spring', 'crystal', 'metal', 'dock', 'extractor', 'breeding', 'market']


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


def build_walk():
    """A closed route for a small animal along the paths: [x, y, z] about every 1 unit, the ground's height or the
    deck's on a bridge. It goes round each plot's rim instead of across it. Run after the bridges are built."""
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
    out, run, decks = [], 0.0, set()
    for i, (x, z) in enumerate(pts):
        if i:
            run += math.hypot(x - pts[i - 1][0], z - pts[i - 1][1])
        y = height(x, z)
        dk = deck_at(x, z)
        if dk is not None:
            y = max(y, dk[0])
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
        raise RuntimeError('the walking route leaves the path (%.2f), the deck (%.2f) or misses a bridge (%d)' % (WALK['offPath'], WALK['onDeck'], WALK['decks']))
    if WALK['length'] < 150:
        raise RuntimeError('the walking route is %.1f long, wanted at least 150' % WALK['length'])


# ---------------------------------------------------------------- woodwork and props (the 'pier' node)
PROPS = dict(lanterns=0, signposts=0, fences=0, crates=0, barrels=0, boats=0, stumps=0, logs=0, clear=1e9, boatFloor=0.0)
GLOWS = []
BOAT_FLOOR = 0.09
G = 'pier'
LANTERN_GAP, LANTERN_SIDE, FENCE_STEP, FENCE_SIDE = 6.5, 1.55, 1.7, 1.45
PIER_LEN = 6.2


def prop_at(kind, x, z, reach=0.0):
    PROPS[kind] += 1
    PROPS['clear'] = min(PROPS['clear'], plot_gap(x, z) - reach)


def dry_open(x, z, off_site, off_path):
    return (height(x, z) > 0.15 and water_dist(x, z) > 1.1 and site_gap(x, z) > off_site
            and path_dist(x, z) >= off_path and slope_at(x, z) < 0.5)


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


def path_sides(step, off):
    out = []
    for r, run in enumerate(PATHS):
        pts = C.resample(run, step)
        for i, ((ax, az), (bx, bz)) in enumerate(zip(pts, pts[1:])):
            tl = math.hypot(bx - ax, bz - az)
            if tl < 1e-6:
                continue
            tx, tz = (bx - ax) / tl, (bz - az) / tl
            for side in (-1, 1):
                out.append((ax - tz * side * off, az + tx * side * off, tx, tz, side, r, i))
    return out


def build_lanterns():
    """Along every path a lantern about every LANTERN_GAP, on alternate sides where there is room."""
    placed = []
    for r, run in enumerate(PATHS):
        pts = C.resample(run, 0.5)
        since, side = LANTERN_GAP * 0.55, 1 if r % 2 else -1
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            since += 0.5
            if since < LANTERN_GAP:
                continue
            tl = math.hypot(bx - ax, bz - az)
            tx, tz = (bx - ax) / tl, (bz - az) / tl
            for sd in (side, -side):
                x, z = ax - tz * sd * LANTERN_SIDE, az + tx * sd * LANTERN_SIDE
                if not dry_open(x, z, 1.7, 1.25) or in_front(x, z, 4.0) or any(math.hypot(x - p[0], z - p[1]) < 4.5 for p in placed):
                    continue
                lantern_post(x, z, math.atan2(tx * sd, tz * sd))
                placed.append((x, z))
                since, side = 0.0, -sd
                break


def build_fences():
    """Post-and-rail fences beside the paths, in stretches: two rails follow the ground. Only near the town and
    on the slopes up to the high plots, where a fence reads as a guard."""
    pts = path_sides(FENCE_STEP, FENCE_SIDE)
    ok = lambda x, z: dry_open(x, z, 1.3, 1.2) and not in_front(x, z, 2.5)
    for (x, z, tx, tz, side, r, i), nxt in zip(pts, pts[2:]):
        bx, bz = nxt[0], nxt[1]
        if nxt[4] != side or nxt[5] != r or n2(x * 0.11, z * 0.11, 77.0 + 13.0 * side) < 0.05 or not (ok(x, z) and ok(bx, bz)):
            continue
        ha, hb = height(x, z), height(bx, bz)
        d = math.hypot(bx - x, bz - z)
        if d > FENCE_STEP * 1.6 or not ok((x + bx) / 2, (z + bz) / 2):
            continue
        yaw, pitch = math.atan2(-(bz - z), bx - x), -math.atan2(hb - ha, d)
        for end_x, end_z, hh in ((x, z, ha), (bx, bz, hb)):
            C.box((end_x, -end_z, hh + 0.36), (0.12, 0.12, 0.9), 'timber_dark', G)
        for up in (0.34, 0.62):
            C.box(((x + bx) / 2, -(z + bz) / 2, (ha + hb) / 2 + up), (math.hypot(d, hb - ha) + 0.1, 0.06, 0.09), 'timber', G, rot=(0, pitch, yaw))
        prop_at('fences', x, z, 0.1)
        prop_at('fences', bx, bz, 0.1)
        PROPS['fences'] -= 1


def build_signposts():
    """At a plot where three or more paths meet: a post with one arrow board for each of up to three ways."""
    for key, p in PLOTS.items():
        runs = [PATHS[r] if s == key else list(reversed(PATHS[r])) for r, (s, e) in enumerate(PATH_ENDS) if key in (s, e)]
        if len(runs) < 3:
            continue
        spots = []
        for k in range(24):
            a = k * math.pi / 12
            sx, sz = p['x'] + (p['r'] + 1.9) * math.cos(a), p['z'] + (p['r'] + 1.9) * math.sin(a)
            if dry_open(sx, sz, 1.5, 1.3) and not in_front(sx, sz, 4.0):
                spots.append((sx, sz))
        if not spots:
            continue
        x, z = max(spots, key=lambda q: path_dist(q[0], q[1]) - 0.3 * abs(path_dist(q[0], q[1]) - 1.8))
        h0 = height(x, z)
        C.box((x, -z, h0 + 0.95), (0.13, 0.13, 1.9), 'timber_dark', G, bevel=0.02)
        C.cyl((x, -z, h0 + 0.05), 0.18, 0.2, 'rock', G, verts=7)
        for k, run in enumerate(runs[:3]):
            far = C.resample(run, 3.0)[1]
            dx, dz = far[0] - p['x'], far[1] - p['z']
            dl = math.hypot(dx, dz)
            dx, dz = dx / dl, dz / dl
            C.box((x + dx * 0.34, -(z + dz * 0.34), h0 + 1.7 - 0.27 * k), (0.86, 0.05, 0.2), 'timber', G, rot=(0, 0, math.atan2(-dz, dx)))
        prop_at('signposts', x, z, 0.8)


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
    """Cargo on the pier's land end and on the beach beside it, and a rowing boat moored at the pier's end."""
    x0, pz, deck = PIER['x0'], PIER['z'], PIER['top']
    crate_at(x0 - 1.0, pz - 0.55, deck, 0.6, 0.15)
    crate_at(x0 - 1.7, pz - 0.5, deck, 0.5, -0.2)
    crate_at(x0 - 1.05, pz - 0.55, deck + 0.6, 0.45, 0.5)
    barrel_at(x0 - 1.2, pz + 0.6, deck)
    barrel_at(x0 - 1.9, pz + 0.55, deck, hh=0.7, r=0.26)
    for dx, dz, size in ((-0.8, -2.4, 0.62), (-1.5, -2.9, 0.5), (-0.9, 2.6, 0.55)):
        cx, cz = x0 + dx, pz + dz
        if height(cx, cz) > SEA + 0.3:
            crate_at(cx, cz, height(cx, cz) - 0.04, size, 0.3 * dx)
    boat_at(PIER['x1'] + 1.6, pz + 1.95, SEA - 0.04, 0.1)


def build_wood_litter():
    """Stumps and felled logs where a wood thins out."""
    rr = random.Random(611)
    spots, tries = [], 0
    while len(spots) < 34 and tries < 9000:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.0, 1.0) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.0, 1.0) * ISL['rz']
        if island_f(x, z) > 0.9 or not 0.2 < forest(x, z) < 0.8 or weights(x, z, height(x, z))[0] < 0.6:
            continue
        if not dry_open(x, z, 1.6, 1.6) or in_front(x, z, 3.5) or any(math.hypot(x - p[0], z - p[1]) < 2.2 for p in spots):
            continue
        spots.append((x, z))
        h0 = height(x, z)
        if len(spots) % 3:
            r, hh = rr.uniform(0.2, 0.3), rr.uniform(0.28, 0.45)
            C.cyl((x, -z, h0 + hh / 2 - 0.05), r, hh, 'trunk', G, verts=8, r_top=r * 0.86)
            prop_at('stumps', x, z, r)
        else:
            r, ln, yaw = rr.uniform(0.16, 0.22), rr.uniform(1.5, 2.3), rr.uniform(0, 3.1)
            ends = [(x + side * ln / 2 * math.cos(yaw), z - side * ln / 2 * math.sin(yaw)) for side in (-1, 1)]
            if not all(dry_open(ex, ez, 0.6, 1.2) for ex, ez in ends):
                spots.pop()
                continue
            C.cyl((x, -z, h0 + r * 0.8), r, ln, 'trunk', G, verts=8, rot=(0, math.pi / 2, yaw))
            prop_at('logs', x, z, ln / 2)


def build_woodwork():
    """The pier, a footbridge at every river crossing, the props beside the paths; then the walking route."""
    mark = len(C.PARTS)
    build_pier()
    for n, bp in enumerate(BRIDGE_PLAN):
        build_bridge(n, bp)
    build_lanterns()
    build_fences()
    build_signposts()
    build_cargo()
    build_wood_litter()
    if PROPS['clear'] < 0.4:
        raise RuntimeError('a prop stands %.2f from a plot edge, wanted 0.4' % PROPS['clear'])
    print('PROPS %s' % json.dumps(PROPS))
    print('BRIDGES %s' % json.dumps(BRIDGES))
    print('PIER %s' % json.dumps(PIER))
    build_walk()
    print('WALK %s' % json.dumps({k: v for k, v in WALK.items() if k != 'points'}))
    parts = C.PARTS[mark:]
    C.apply_transforms()
    for o in parts:
        C.box_uv(o)
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
    del C.PARTS[mark:]
    return C.join(parts, 'pier')


# ---------------------------------------------------------------- the ground mesh
def grid_box():
    x0 = ISL['cx'] - ISL['rx'] * EXTENT
    z0 = ISL['cz'] - ISL['rz'] * EXTENT
    nx = int(math.ceil(ISL['rx'] * 2 * EXTENT / STEP)) + 1
    nz = int(math.ceil(ISL['rz'] * 2 * EXTENT / STEP)) + 1
    return x0, z0, nx, nz


def build_terrain():
    x0, z0, nx, nz = grid_box()
    inside = [[island_f(x0 + i * STEP, z0 + j * STEP) <= 1.0 for i in range(nx)] for j in range(nz)]
    idx, verts, data, faces = {}, [], [], []

    def vid(i, j):
        if (i, j) not in idx:
            x, z = x0 + i * STEP, z0 + j * STEP
            h = height(x, z)
            e = 0.3
            slope = math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e)
            idx[(i, j)] = len(verts)
            verts.append((x, -z, h))
            data.append(ground(x, z, h, slope))
        return idx[(i, j)]
    for j in range(nz - 1):
        for i in range(nx - 1):
            if not (inside[j][i] or inside[j][i + 1] or inside[j + 1][i] or inside[j + 1][i + 1]):
                continue
            faces.append((vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)))
    rim = [verts[v][2] for (i, j), v in idx.items() if not inside[j][i]]
    if max(rim) > SEA:
        raise RuntimeError('a vertex outside the outline stands %.2f above the sea: the ground would end in a wall' % (max(rim) - SEA))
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
    if me.polygons[0].normal.z < 0:
        raise RuntimeError('the terrain faces down')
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
    for i, (x, z, level, half) in enumerate(RIVER):
        if level <= SEA + 0.05:
            break
        ax, az = RIVER[max(i - 1, 0)][:2]
        bx, bz = RIVER[min(i + 1, len(RIVER) - 1)][:2]
        tl = math.hypot(bx - ax, bz - az)
        for side in (-1, 1):
            ex, ez = x - side * (bz - az) / tl * half, z + side * (bx - ax) / tl * half
            if height(ex, ez) < level - 0.05:
                raise RuntimeError('the river edge hangs %.2f above the ground at (%.1f, %.1f)' % (level - height(ex, ez), ex, ez))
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
    if len(cross) != 2:
        raise RuntimeError('%d river crossings, the layout has 2' % len(cross))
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
    wb.inputs['Base Color'].default_value = (0.06, 0.2, 0.26, 1)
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
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
    sc.eevee.taa_render_samples = 24

    def cam(name, target, dist, el_deg, lens=35, ortho=None):
        cd = bpy.data.cameras.new(name)
        cd.lens = lens
        cd.clip_start, cd.clip_end = 0.5, 600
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
    shots = [('top', cam('top', (0, 0, -5), 120, 90, ortho=100)),
             ('oblique_back', cam('back', (4, 3.0, -20), 46, 38, lens=35)),
             ('oblique_whole', cam('whole', (0, 1.5, -3), 92, 45, lens=35)),
             ('oblique_town', cam('town', (6, 0.5, 5), 40, 45, lens=35))]
    for name, c in shots:
        sc.camera = c
        sc.render.filepath = os.path.join(out_dir, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('RENDERED', sc.render.filepath)


def main():
    out_dir = C.arg('--out', None)
    if not out_dir:
        raise SystemExit('usage: blender -b --python terrain.py -- --out DIR [--render DIR]')
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    check_recipe()
    setup_kinds()
    o = build_terrain()
    water = build_water()
    pier = build_woodwork()
    path = os.path.join(out_dir, 'terrain.glb')
    C.set_sides(set())
    C.export_selected(path, [o, water, pier])
    stats = C.check_file(path, set())
    if stats['tris'] > MAX_TRIS:
        raise RuntimeError('terrain.glb has %d triangles, budget %d' % (stats['tris'], MAX_TRIS))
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
        sea=SEA, walk=WALK)
    placed = build_scatter()
    kinds, sstats = export_scatter(os.path.join(out_dir, 'scatter.glb'))
    sidecar['@scatter'] = dict(file='scatter.glb', kinds=[dict(name=k, **v) for k, v in sorted(kinds.items())],
                               plots=[[p['x'], p['z'], p['r']] for p in PLOTS.values()], sea=SEA, placed=placed)
    json.dump(sidecar, open(os.path.join(out_dir, 'sidecar.json'), 'w'), indent=1)
    hs = [v.co.z for v in o.data.vertices]
    print('TERRAIN_OK %s lowest=%.2f highest=%.2f river=%.2f..%.2f gridTop=%.2f' % (json.dumps(stats), min(hs), max(hs), RIVER[0][2], RIVER[-1][2], max(grid['y'])))
    print('SCATTER_OK %s drawn=%d instances=%d' % (json.dumps(sstats), sum(v['count'] * v['tris'] for v in kinds.values()), sum(v['count'] for v in kinds.values())))
    shots = C.arg('--render', None)
    if shots:
        render_stills(shots, o, water)


main()
