"""Mining island: the ground of the whole island, in island space.

  blender -b --python art/blender/mining/terrain.py -- --out apps/web/public/assets/mining
  then: pnpm mining:pack

Writes OUT/terrain.glb and OUT/scatter.glb (uncompressed) and adds the entries `@terrain` and `@scatter` to
OUT/sidecar.json; pack.mjs compresses the files, checks them against the layout and lists them in manifest.json.

The ground is one height field over the island outline of apps/web/src/mining/layout.json (design 6.8):
  - every site is flat at its own height inside its radius and blends into the land over BLEND outside it;
  - the land rises from the shore near the pier to the back of the island, with hills between the sites;
  - a site with `rise` (a mine with a hill) lifts the land behind it, so the mine reads as cut into a slope;
  - the outer band of the irregular outline falls under the sea: a beach where the land is low, a cliff where it is high.
Ground kinds are not separate meshes. Every vertex carries two weights in the second UV set, (rock, sand); grass is
what is left. The game mixes the three slot textures by them (apps/web/src/mining/terrainMaterial.ts) and multiplies
by the vertex colour, which holds the tint: each site colours the land around it, with a noisy edge.

Plants and stones (scatter.glb, one GPU-instanced node per kind) follow the same weights: pines, bushes, grass
tufts and flowers where the ground is grass, boulders and pebbles where it is rock or sand. So a wood thins out
toward a rocky mine or a beach instead of stopping at a line. Nothing stands on a site, on a path, in front of a
site (it would hide the working monsters from the camera) or in the water.

The helper functions are the home island's (art/blender/island_c/build.py executed without its last line, as in
build.py of this folder): its export and read-back, and the builders of its plant kinds.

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
        raise RuntimeError('island_c/build.py no longer ends with main(): the mining recipe cannot load it')
    mod = types.ModuleType('island_c_build')
    mod.__file__ = os.path.abspath(HOME_RECIPE)
    exec(compile(src[:-len('main()')], mod.__file__, 'exec'), mod.__dict__)
    return mod


C = load_home_recipe()


def load_layout():
    """layout.json with its `scale` applied: the rule of apps/web/src/mining/layout.ts scaleLayout."""
    raw = json.load(open(os.path.join(C.ROOT, 'apps', 'web', 'src', 'mining', 'layout.json'), encoding='utf-8'))
    k = raw.get('scale', 1)
    isl = raw['island']
    sites = {i: dict(s, x=s['x'] * k, z=s['z'] * k) for i, s in raw['sites'].items()}
    return dict(scale=k, island=dict(cx=isl['cx'], cz=isl['cz'], rx=isl['rx'] * k, rz=isl['rz'] * k),
                pier=dict(raw['pier'], x=raw['pier']['x'] * k, z=raw['pier']['z'] * k), sites=sites)


L = load_layout()
ISL = L['island']
SITES = L['sites']

MAX_TRIS, MAX_BYTES = 40000, 1_500_000      # design 6.5
STEP = 0.6              # grid step
BLEND = 3.0             # a site's flat ground reaches the land's own height this far outside its radius
SEA = -1.25             # apps/web/src/island/c/look.ts FLAT_SEA.y
SEABED = -1.9
SHORE_FRONT, SHORE_BACK = 0.83, 0.92    # where the land starts to fall to the sea: a wide beach in front, a cliff behind
FLAT_TOL = 0.02         # pack.mjs: the exported ground is this flat at every site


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


def outline_r(th):
    """The island outline as a factor of the ellipse radius by angle: bays and headlands, never a plain ellipse."""
    return (1.0 + 0.045 * math.sin(3 * th + 0.7) + 0.03 * math.sin(5 * th + 2.1) + 0.02 * math.sin(7 * th + 0.4)
            + 0.012 * math.sin(11 * th + 1.3))


def island_f(x, z):
    """0 at the island centre, 1 on the outline."""
    dx = (x - ISL['cx']) / ISL['rx']
    dz = (z - ISL['cz']) / ISL['rz']
    return math.hypot(dx, dz) / outline_r(math.atan2(dz, dx))


def land_h(x, z):
    """The land without sites and shore: low near the pier (+z), high at the back, hills growing inland."""
    t = smoothstep(0.55 * ISL['rz'], -0.75 * ISL['rz'], z - ISL['cz'])
    h = 0.3 + 4.3 * t
    h += (0.25 + 0.75 * t) * 1.5 * n2(x * 0.06, z * 0.06, 1.7)
    h += 0.22 * n2(x * 0.19, z * 0.19, 5.3)
    # a ridge along the back rim of the island: the skyline behind the far mines, a cliff into the sea
    f = island_f(x, z)
    back = smoothstep(0.1 * ISL['rz'], -0.45 * ISL['rz'], z - ISL['cz'])
    h += 4.6 * smoothstep(0.58, 0.86, f) * back * (0.62 + 0.38 * n2(x * 0.1, z * 0.1, 7.9))
    return max(h, 0.12)


def site_k(s, x, z):
    """1 on a site's flat ground, 0 where the land is its own again."""
    return 1.0 - smoothstep(s['r'], s['r'] + BLEND, math.hypot(x - s['x'], z - s['z']))


def rise_bump(s, x, z):
    """A site with `rise`: the land behind it (away from the camera) comes up, from inside the mine's own hill outward."""
    rise = s.get('rise', 0.0)
    if not rise:
        return 0.0
    lx, lz = x - s['x'], z - s['z']
    rho = math.hypot(lx, lz)
    if rho < 1e-6:
        return 0.0
    back = smoothstep(-0.35, 0.25, -lz / rho)
    return rise * back * smoothstep(3.0, 4.8, rho) * (1.0 - smoothstep(s['r'] + 1.0, s['r'] + 9.0, rho))


def height_dry(x, z):
    """The ground before the river is cut into it."""
    h = land_h(x, z)
    for s in SITES.values():
        k = site_k(s, x, z)
        if k > 0:
            h = lerp(h, s['y'], k)
    for s in SITES.values():
        h += rise_bump(s, x, z)
    f = island_f(x, z)
    shore = lerp(SHORE_FRONT, SHORE_BACK, smoothstep(0.35 * ISL['rz'], -0.2 * ISL['rz'], z - ISL['cz']))
    return lerp(h, SEABED, smoothstep(shore, 1.0, f))


# The river (design 6.2): from the foot of the volcano past Sông đãi vàng into the sea, east of the paths' main
# trunk. Way points in three.js ground axes, set on the 1.5 island.
RIVER_BED, RIVER_FLAT, RIVER_BANK, RIVER_HALF = 0.35, 0.8, 2.4, 1.75    # the water's edge lies inside the bank


def plan_river():
    """Samples (x, z, water surface) every 0.5 along the course. The surface only ever goes down: where the land
    would rise in front of the water, the bed is cut through it."""
    k = L['scale'] / 1.5
    # every point is at least RIVER_BANK outside every site's radius: the cut never reaches a site's flat ground
    pts = [(17.5, -13.5), (17.5, -7), (13, 1), (11.6, 7), (11.2, 10.5), (10.8, 15), (9.3, 20.5), (8.6, 25.5), (8.2, 31), (8, 37)]
    run = C.resample(C.chaikin([(x * k, z * k) for x, z in pts], 3), 0.5)
    out, level = [], 1e9
    for x, z in run:
        level = min(level, max(height_dry(x, z) - 0.3, SEA - 0.02))
        out.append((x, z, level))
    return out


RIVER = plan_river()
RIVER_BOX = (min(p[0] for p in RIVER) - 3.0, max(p[0] for p in RIVER) + 3.0, min(p[1] for p in RIVER) - 3.0, max(p[1] for p in RIVER) + 3.0)


def river_at(x, z):
    """(distance to the river's centre line, water surface there); far away: (1e9, 0)."""
    if not (RIVER_BOX[0] <= x <= RIVER_BOX[1] and RIVER_BOX[2] <= z <= RIVER_BOX[3]):
        return 1e9, 0.0
    best, level = 1e9, 0.0
    for px, pz, s in RIVER:
        d = (px - x) * (px - x) + (pz - z) * (pz - z)
        if d < best:
            best, level = d, s
    return math.sqrt(best), level


def height(x, z):
    h = height_dry(x, z)
    d, level = river_at(x, z)
    if d < RIVER_BANK:
        if level - RIVER_BED < h:
            h = lerp(level - RIVER_BED, h, smoothstep(RIVER_FLAT, RIVER_BANK, d))
        # Where the land beside the river is lower than the water (a river along a slope), a low levee holds it:
        # from 1.5 out, the ground is at least just above the water, easing off toward the bank's end.
        if d > 1.5 and level > SEA + 0.05:
            h = max(h, level + 0.04 - 2.0 * max(0.0, d - 2.0))
    return h


# Ground kind and tint of each site. A tint multiplies the mixed textures; values are linear, at most 1.
KIND = dict(sand='sand', salt='sand', gold='sand', well='rock', iron='rock', air='grass', copper='rock', volcano='rock')
GRASS_T, GRASS_DRY_T, ROCK_T, SAND_T = (0.72, 0.86, 0.56), (0.93, 0.84, 0.52), (0.78, 0.73, 0.68), (0.94, 0.8, 0.58)
PATH_T, WET_T = (0.64, 0.5, 0.35), (0.5, 0.5, 0.44)      # trodden earth; wet gravel of the river bank
WOOD_SHADE = 0.2        # the ground under a wood is this much darker


def site_tint(key, lx, lz):
    if key == 'iron':                       # red seam left, black seam right, the split wanders
        return (0.9, 0.5, 0.38) if lx + 0.9 * n2(lx * 0.5, lz * 0.5, 31.0) < 0 else (0.4, 0.4, 0.46)
    if key == 'volcano':                    # dark basalt with sulphur patches
        return (0.86, 0.76, 0.24) if n2(lx * 0.45, lz * 0.45, 37.0) > 0.38 else (0.3, 0.27, 0.27)
    return dict(sand=(0.98, 0.86, 0.62), salt=(1.0, 0.94, 0.95), gold=(0.88, 0.72, 0.42), well=(0.62, 0.68, 0.74),
                air=(0.84, 1.0, 0.8), copper=(0.55, 0.7, 0.62))[key]


def site_reach(key, s, x, z):
    """How much of a site's ground kind and colour a point takes: 1 on the site, fading with an uneven edge."""
    d = math.hypot(x - s['x'], z - s['z'])
    seed = 11.0 + 3.0 * sorted(SITES).index(key)
    return 1.0 - smoothstep(s['r'] - 1.0, s['r'] + 3.5 + 2.2 * n2(x * 0.3, z * 0.3, seed), d)


def ground(x, z, h, slope):
    """(rock weight, sand weight, tint) of a point."""
    a = n2(x * 0.11, z * 0.11, 9.0)
    b = n2(x * 0.23, z * 0.23, 3.0)
    sand = 1.0 - smoothstep(-0.55, 0.2, h + 0.2 * a)      # the beach: the shore slope and the sea bed
    rock = max(smoothstep(0.75, 1.25, slope + 0.15 * b), smoothstep(3.9, 4.9, h + 0.7 * a))
    reach = [(key, s, site_reach(key, s, x, z)) for key, s in SITES.items()]
    for key, s, w in reach:
        if w <= 0:
            continue
        kind = KIND[key]
        rock = max(rock, w) if kind == 'rock' else rock * (1 - w)
        sand = max(sand, w) if kind == 'sand' else sand * (1 - w)
    # a trodden path and the river's bank: bare, sandy ground whatever the land around is
    worn = 1.0 - smoothstep(0.5, 1.2 + 0.25 * b, path_dist(x, z))
    bank = 1.0 - smoothstep(1.0, 2.6, river_at(x, z)[0])
    bare = max(worn, bank)
    rock *= 1.0 - bare
    sand = max(sand, 0.85 * worn, 0.75 * bank)
    tot = rock + sand
    if tot > 1.0:
        rock, sand = rock / tot, sand / tot
    grass = 1.0 - rock - sand
    shade = (0.92 + 0.08 * b) * (1.0 - WOOD_SHADE * grass * forest(x, z))
    green = mix3(GRASS_T, GRASS_DRY_T, smoothstep(-0.1, 0.55, n2(x * 0.045, z * 0.045, 21.0)))     # greener and drier fields
    tint = tuple((grass * green[i] + rock * ROCK_T[i] + sand * SAND_T[i]) * shade for i in range(3))
    for key, s, w in reach:
        if w > 0:
            tint = mix3(tint, site_tint(key, x - s['x'], z - s['z']), w)
    tint = mix3(tint, PATH_T, 0.9 * worn)
    tint = mix3(tint, WET_T, 0.8 * bank)
    if h < SEA + 0.45:                      # wet band at the water line and the sea bed
        tint = tuple(c * lerp(0.62, 1.0, smoothstep(SEA - 0.2, SEA + 0.45, h)) for c in tint)
    return rock, sand, tuple(min(1.0, max(0.0, c)) for c in tint)


# ---------------------------------------------------------------- paths (three.js ground axes)
# Foot paths from the pier to every mine. Task 3 paints them into the ground; plants keep off them already.
def _site_edge(key, frm):
    """The point of a site's rim that faces `frm`."""
    s = SITES[key]
    d = math.hypot(frm[0] - s['x'], frm[1] - s['z'])
    return (s['x'] + (frm[0] - s['x']) / d * s['r'], s['z'] + (frm[1] - s['z']) / d * s['r'])


WAY = {}                # named way points of the paths (the walking route follows some of them)


def plan_paths():
    k = L['scale'] / 1.5                    # way points were set on the 1.5 island
    P = lambda x, z: (x * k, z * k)
    pier = (L['pier']['x'], L['pier']['z'] - 1.0)
    hub, west, east, mid, north = P(0, 25.5), P(1.5, 19), P(3.5, 14.5), P(-2, 9), P(-5, 0)
    WAY.update(hub=hub, west=west, east=east, bend=P(10, 11.5), rise=P(16, 9.5))
    runs = [
        [pier, hub],
        [hub, P(8, 25.2), _site_edge('sand', P(8, 25.2))],
        [hub, P(-8, 25.2), _site_edge('salt', P(-8, 25.2))],
        [hub, west, east, _site_edge('gold', east)],
        [east, P(10, 11.5), P(16, 9.5), _site_edge('iron', P(16, 9.5))],
        [west, P(-8, 15), P(-18, 11), _site_edge('well', P(-18, 11))],
        [P(-18, 11), P(-21, 3), _site_edge('air', P(-21, 3))],
        [west, mid, north, P(-8, -8), _site_edge('copper', P(-8, -8))],
        [north, P(3, -6), P(8, -11), _site_edge('volcano', P(8, -11))],
    ]
    return [C.chaikin(r, 2) for r in runs]


PATHS = plan_paths()
SEGS = [(a[0], a[1], b[0], b[1]) for run in PATHS for a, b in zip(run, run[1:])]


def path_dist(x, z):
    best = 1e9
    for ax, az, bx, bz in SEGS:
        vx, vz = bx - ax, bz - az
        wx, wz = x - ax, z - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, (wx * vx + wz * vz) / l2))
        best = min(best, math.hypot(wx - t * vx, wz - t * vz))
    return best


# ---------------------------------------------------------------- plants and stones
PINES, BUSHES, TUFTS, FLOWERS, PEBBLES, BOULDERS = 104, 130, 2300, 400, 280, 110
EDGING, REEDS, RIVER_STONES = 560, 260, 40    # stones along the paths' edges; reeds and stones at the river
PINE_TIERS = 7          # the home island's pines have 10 to 12 tiers of branches: these are lighter
KINDS_MAX = 14          # one draw call per kind


def slope_at(x, z, e=0.3):
    return math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e)


def site_gap(x, z):
    """Distance to the nearest site rim (negative inside a site) or the pier."""
    gap = math.hypot(x - L['pier']['x'], z - L['pier']['z']) - L['pier']['r']
    return min([gap] + [math.hypot(x - s['x'], z - s['z']) - s['r'] for s in SITES.values()])


def in_front(x, z, reach):
    """True between a site and the camera: a tall thing there would stand in front of the working monsters."""
    return any(abs(x - s['x']) < s['r'] + 1.5 and 0 < z - s['z'] < s['r'] + reach for s in SITES.values())


def forest(x, z):
    """0 in open meadow, 1 inside a wood: woods are patches, not an even sprinkle."""
    return smoothstep(-0.05, 0.38, n2(x * 0.07, z * 0.07, 41.0))


def weights(x, z, h):
    rock, sand, _ = ground(x, z, h, slope_at(x, z))
    return 1.0 - rock - sand, rock, sand


def want_pine(x, z, h):
    grass, _, _ = weights(x, z, h)
    if grass < 0.55 or slope_at(x, z) > 0.55 or site_gap(x, z) < 2.2 or in_front(x, z, 9.0) or path_dist(x, z) < 1.7:
        return 0.0
    return forest(x, z)


def want_bush(x, z, h):
    grass, _, _ = weights(x, z, h)
    if grass < 0.35 or site_gap(x, z) < 1.0 or in_front(x, z, 3.5) or path_dist(x, z) < 1.1:
        return 0.0
    return 0.2 + 0.8 * smoothstep(-0.3, 0.2, n2(x * 0.07, z * 0.07, 41.0))      # wood edges and inside woods


def want_tuft(x, z, h):
    grass, _, _ = weights(x, z, h)
    if grass < 0.45 or site_gap(x, z) < 0.4 or path_dist(x, z) < 0.75:
        return 0.0
    return grass * (0.35 + 0.65 * (0.5 + 0.5 * n2(x * 0.21, z * 0.21, 43.0)))


def want_flower(x, z, h):
    grass, _, _ = weights(x, z, h)
    if grass < 0.6 or site_gap(x, z) < 0.6 or path_dist(x, z) < 0.85:
        return 0.0
    return (1.0 - 0.8 * forest(x, z)) * smoothstep(0.0, 0.4, n2(x * 0.13, z * 0.13, 47.0))    # meadow patches


def want_pebble(x, z, h):
    grass, _, _ = weights(x, z, h)
    return 0.0 if grass > 0.55 or site_gap(x, z) < 0.3 or path_dist(x, z) < 0.6 else 0.8


def want_boulder(x, z, h):
    grass, rock, _ = weights(x, z, h)
    if site_gap(x, z) < 1.3 or in_front(x, z, 4.5) or path_dist(x, z) < 1.6:
        return 0.0
    beach = 0.3 if h < 0.5 else 0.0                                              # a few on the beach and the shallows' edge
    return max(smoothstep(0.35, 0.8, rock), beach, 0.06)


def want_edging(x, z, h):
    """Stones along a path's two edges, in loose runs."""
    d = path_dist(x, z)
    if not 0.8 <= d <= 1.4 or site_gap(x, z) < 0.3:
        return 0.0
    return 0.25 + 0.75 * smoothstep(-0.25, 0.2, n2(x * 0.35, z * 0.35, 53.0))


def want_reed(x, z, h):
    d = river_at(x, z)[0]
    return 1.0 if RIVER_HALF + 0.05 <= d <= RIVER_BANK + 0.6 and site_gap(x, z) > 0.5 and path_dist(x, z) > 1.3 else 0.0


def want_river_stone(x, z, h):
    d = river_at(x, z)[0]
    return 1.0 if RIVER_HALF - 0.35 <= d <= RIVER_HALF + 0.45 and site_gap(x, z) > 0.5 and path_dist(x, z) > 1.6 else 0.0


def setup_kinds():
    """The home island's plant kinds (pines, bushes, tufts, flowers, pebbles) and three boulders."""
    C.T.set_texture_dir(C.arg('--textures-dir', None))
    C.T.make_standins(force=False)
    C.make_materials()
    full = C.pine_geom                               # make_protos looks the name up when it runs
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
    for name, seed in (('boulder_a', 401), ('boulder_b', 402), ('boulder_c', 403)):
        C.proto(name, 'boulders', lambda seed=seed: boulder(seed))
    for m in list(bpy.data.materials):              # free the output names
        m.name = 'src_' + m.name
    for k, (m, _) in C.M.items():
        C.MAT_KEY[m.as_pointer()] = k


def scatter(kinds, n, seed, want, smin, smax, sink=0.03, tilt=0.1, river_min=RIVER_BANK):
    rr = random.Random(seed)
    placed = tries = 0
    while placed < n and tries < n * 120:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.1, 1.1) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.1, 1.1) * ISL['rz']
        if island_f(x, z) > 0.97:
            continue
        h = height(x, z)
        if h < SEA + 0.45 or river_at(x, z)[0] < river_min or rr.random() > want(x, z, h):
            continue
        C.inst(rr.choice(kinds), (x, -z, h - sink), rot=(rr.uniform(-tilt, tilt), rr.uniform(-tilt, tilt), rr.uniform(0, 6.3)),
               scale=rr.uniform(smin, smax))
        placed += 1
    return placed


def build_scatter():
    n = dict(
        pines=scatter(('pine_a', 'pine_b', 'pine_c'), PINES, 501, want_pine, 0.8, 1.3, sink=0.05, tilt=0.04),
        bushes=scatter(('bush_a', 'bush_b'), BUSHES, 502, want_bush, 0.7, 1.35),
        tufts=scatter(('tuft_a', 'tuft_c'), TUFTS, 503, want_tuft, 0.8, 1.5, tilt=0.15),
        flowers=scatter(('flowers_y', 'flowers_w'), FLOWERS, 504, want_flower, 0.9, 1.4),
        pebbles=scatter(('pebble_a',), PEBBLES, 505, want_pebble, 0.08, 0.2, tilt=0.3),
        boulders=scatter(('boulder_a', 'boulder_b', 'boulder_c'), BOULDERS, 506, want_boulder, 0.3, 1.25, sink=0.12, tilt=0.2),
        edging=scatter(('pebble_a',), EDGING, 507, want_edging, 0.11, 0.27, tilt=0.3),
        reeds=scatter(('tuft_c',), REEDS, 508, want_reed, 2.2, 3.4, tilt=0.12, river_min=0.0),
        riverStones=scatter(('boulder_a', 'boulder_c'), RIVER_STONES, 509, want_river_stone, 0.16, 0.38, sink=0.08, tilt=0.25, river_min=0.0),
    )
    print('SCATTER placed %s' % json.dumps(n))
    return n


def export_scatter(path):
    """One node per kind with at least 2 copies, each kind one material, instance order shuffled."""
    two_sided, kinds, objs = set(), {}, []
    srng = random.Random(20261206)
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
            o.name = '%s-i%05d' % (name, i)         # the exporter walks children in name order
        kinds[name] = dict(count=len(kids), tris=P['tris'])
        objs += [P['root']] + kids
    if len(kinds) > KINDS_MAX:
        raise RuntimeError('%d scatter kinds, at most %d' % (len(kinds), KINDS_MAX))
    C.set_sides(two_sided)
    C.export_selected(path, objs)
    stats = C.check_file(path, two_sided)
    return kinds, stats


def build_river():
    """The water: a ribbon along the course at the surface level, from the source to where it meets the sea."""
    verts, faces = [], []
    n = len(RIVER)
    for i, (x, z, level) in enumerate(RIVER):
        ax, az, _ = RIVER[max(i - 1, 0)]
        bx, bz, _ = RIVER[min(i + 1, n - 1)]
        tl = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / tl, (bx - ax) / tl
        half = RIVER_HALF
        verts += [(x + nx * half, -(z + nz * half), level), (x - nx * half, -(z - nz * half), level)]
        if i:
            a = 2 * (i - 1)
            faces.append((a, a + 1, a + 3, a + 2))
    me = bpy.data.meshes.new('river')
    me.from_pydata(verts, [], faces)
    me.update()
    if me.polygons[0].normal.z < 0:
        me.flip_normals()
    me.uv_layers.new(name='UVMap')
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    col = me.color_attributes['Col']
    for lp in me.loops:
        col.data[lp.index].color = (0.15, 0.38, 0.45, 1.0)
    me.shade_smooth()
    mat = bpy.data.materials.new('water')            # the game's water look (apps/web/src/island/c/Modules.tsx)
    mat.use_backface_culling = True
    me.materials.append(mat)
    o = bpy.data.objects.new('river', me)
    bpy.context.collection.objects.link(o)
    return o


def crossings():
    """Where a path crosses the river: (x, z, tangent x, tangent z), one per crossing."""
    out = []
    for run in PATHS:
        pts = C.resample(run, 0.25)
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            if river_at(ax, az)[0] < 0.3 and all(math.hypot(ax - c[0], az - c[1]) > 5.0 for c in out):
                tl = math.hypot(bx - ax, bz - az)
                out.append((ax, az, (bx - ax) / tl, (bz - az) / tl))
    return out


BRIDGE_DECKS = []       # (x, z, tangent x, tangent z, deck height along the bridge), one per bridge
BRIDGES = dict(count=0, planks=0, posts=0, piles=0, footings=0, rise=0.0, endGap=0.0, overWater=1e9)
BRIDGE_HALF, BRIDGE_WIDE, BRIDGE_RISE, PLANK = 2.7, 1.5, 0.26, 0.06
BRIDGE_POSTS = (-2.4, -1.2, 0.0, 1.2, 2.4)          # along the deck; the two inner ones stand on piles in the river


def build_bridge(n, x, z, tx, tz):
    """A timber footbridge along (tx, tz) through (x, z): single planks on two arched beams, stone footings on both
    banks, piles in the river under the inner rail posts, a hand rail and a knee rail from post to post."""
    rr = random.Random(700 + n)
    half, yaw = BRIDGE_HALF, math.atan2(-tz, tx)         # Blender y = -three.js z
    at = lambda a, b: (x + tx * a - tz * b, z + tz * a + tx * b)
    e0, e1 = height(*at(-half, 0)) + 0.05, height(*at(half, 0)) + 0.05

    def line(a):
        s = (a + half) / (2 * half)
        return e0 + (e1 - e0) * s + BRIDGE_RISE * (1 - (2 * s - 1) ** 2)
    # Lifted where the ground between the ends would poke through the planks.
    inner = [k * 0.15 for k in range(-int((half - 0.5) / 0.15), int((half - 0.5) / 0.15) + 1)]
    lift = max(0.0, max(height(*at(a, b)) + PLANK + 0.02 - line(a) for a in inner for b in (-0.7, 0.0, 0.7)))
    top = lambda a: line(a) + lift
    slope = lambda a0, a1: -math.atan2(top(a1) - top(a0), a1 - a0)

    def beam(a0, a1, b, up, size, mkey):
        """A straight piece from a0 to a1 at side offset b, `up` above the planks; size = (across, thick)."""
        px, pz = at((a0 + a1) / 2, b)
        ln = math.hypot(a1 - a0, top(a1) - top(a0))
        C.box((px, -pz, (top(a0) + top(a1)) / 2 + up), (ln + 0.06, size[0], size[1]), mkey, 'pier', rot=(0, slope(a0, a1), yaw))

    # Planks: one board each, a little uneven.
    a = -half + 0.15
    while a < half - 0.1:
        px, pz = at(a, rr.uniform(-0.03, 0.03))
        C.box((px, -pz, top(a) - PLANK / 2 + rr.uniform(-0.012, 0.012)), (0.27, BRIDGE_WIDE + rr.uniform(-0.06, 0.08), PLANK), 'timber', 'pier',
              rot=(0, slope(a - 0.14, a + 0.14), yaw + rr.uniform(-0.025, 0.025)))
        BRIDGES['planks'] += 1
        a += 0.3
    # Two beams under the planks, in straight pieces from station to station.
    stations = (-half, *BRIDGE_POSTS[1:-1], half)
    for b in (-0.5, 0.5):
        for a0, a1 in zip(stations, stations[1:]):
            beam(a0, a1, b, -PLANK - 0.08, (0.12, 0.16), 'timber_dark')
    # Rail posts; the inner ones continue down as piles into the river bed, tied by a cross beam under the deck.
    side = BRIDGE_WIDE / 2 - 0.04
    for k, a in enumerate(BRIDGE_POSTS):
        end = k in (0, len(BRIDGE_POSTS) - 1)
        wet = river_at(*at(a, 0))[0] < RIVER_HALF - 0.15
        for b in (-side, side):
            px, pz = at(a, b)
            w, tall = (0.16, 1.0) if end else (0.12, 0.9)
            C.box((px, -pz, top(a) + tall / 2 - 0.1), (w, w, tall), 'timber_dark', 'pier', rot=(0, 0, yaw), bevel=0.02 if end else 0.0)
            BRIDGES['posts'] += 1
            if wet and not end:
                low = height(px, pz) - 0.3
                C.cyl((px, -pz, (top(a) - 0.1 + low) / 2), 0.1, top(a) - 0.1 - low, 'timber_dark', 'pier', verts=7)
                BRIDGES['piles'] += 1
        if wet and not end:
            px, pz = at(a, 0)
            C.box((px, -pz, top(a) - PLANK - 0.23), (0.14, BRIDGE_WIDE + 0.3, 0.14), 'timber_dark', 'pier', rot=(0, 0, yaw))
            BRIDGES['overWater'] = min(BRIDGES['overWater'], top(a) - PLANK - river_at(px, pz)[1])
    for b in (-side, side):                              # a hand rail and a knee rail, as high as the fences'
        for a0, a1 in zip(BRIDGE_POSTS, BRIDGE_POSTS[1:]):
            beam(a0, a1, b, 0.62, (0.07, 0.09), 'timber')
            beam(a0, a1, b, 0.34, (0.06, 0.08), 'timber')
    # A stone footing on each bank slope carries the deck's end.
    for sgn in (-1, 1):
        a = sgn * (half - 0.6)
        px, pz = at(a, 0)
        low, high = min(height(*at(a - 0.4, 0)), height(*at(a + 0.4, 0))) - 0.45, top(a) - PLANK - 0.17
        if high - low < 0.3:
            raise RuntimeError('bridge %d: no room for a footing at %.1f (%.2f)' % (n, a, high - low))
        o = C.box((px, -pz, (low + high) / 2), (0.8, BRIDGE_WIDE + 0.5, high - low), 'rock', 'pier', rot=(0, 0, yaw), bevel=0.06)
        BRIDGES['footings'] += 1
    BRIDGE_DECKS.append((x, z, tx, tz, top))
    BRIDGES['count'] += 1
    BRIDGES['rise'] = round(min(BRIDGES['rise'] or 9.0, top(0) - (top(-half) + top(half)) / 2), 3)
    BRIDGES['endGap'] = round(max(BRIDGES['endGap'], top(-half) - height(*at(-half, 0)), top(half) - height(*at(half, 0))), 3)
    if BRIDGES['endGap'] > 0.12:
        raise RuntimeError('bridge %d: a deck end hangs %.2f above the ground' % (n, BRIDGES['endGap']))


WALK = dict(points=[], offPath=0.0, onDeck=0.0, decks=0, length=0.0)
WALK_STEP, WALK_SHORT = 0.4, 1.3      # point spacing; the route stops this far before the mine's rim


def build_walk():
    """The route a small animal walks (apps/web/src/mining/MiningCat.tsx): from the beach at the pier along the
    paths, over the bridge, to just outside Mỏ sắt. Heights are the ground's, and the deck's on a bridge. Run after
    the bridges are built."""
    start = (L['pier']['x'], L['pier']['z'] - 3.0)        # on the beach, inland of the pier's deck
    raw = [start, WAY['hub'], WAY['west'], WAY['east'], WAY['bend'], WAY['rise'], _site_edge('iron', WAY['rise'])]
    pts = C.resample(C.chaikin(raw, 2), WALK_STEP)
    total = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
    out, run, decks = [], 0.0, set()
    for i, (x, z) in enumerate(pts):
        if i:
            run += math.hypot(x - pts[i - 1][0], z - pts[i - 1][1])
        if run > total - WALK_SHORT:
            break
        y = height(x, z)
        for n, (bx, bz, tx, tz, top) in enumerate(BRIDGE_DECKS):
            a, b = (x - bx) * tx + (z - bz) * tz, -(x - bx) * tz + (z - bz) * tx
            if abs(a) <= BRIDGE_HALF and abs(b) < BRIDGE_WIDE / 2:
                y = max(y, top(a))
                decks.add(n)
                WALK['onDeck'] = max(WALK['onDeck'], abs(b))
        WALK['offPath'] = max(WALK['offPath'], path_dist(x, z))
        if y < SEA + 0.3:
            raise RuntimeError('the walking route is in the water at (%.1f, %.1f)' % (x, z))
        out.append([round(x, 2), round(y, 3), round(z, 2)])
    WALK.update(points=out, decks=len(decks), length=round(run, 2), offPath=round(WALK['offPath'], 2), onDeck=round(WALK['onDeck'], 2))
    if WALK['offPath'] > 1.0 or WALK['onDeck'] > 0.45:
        raise RuntimeError('the walking route leaves the path (%.2f) or the deck\'s middle (%.2f)' % (WALK['offPath'], WALK['onDeck']))


def build_woodwork():
    """The pier (a deck on posts from the beach out over the water) and a footbridge at every river crossing."""
    mark = len(C.PARTS)
    px, pz = L['pier']['x'], L['pier']['z']
    z0, z1, top = pz - 2.3, pz + 6.2, -0.2
    C.box((px, -(z0 + z1) / 2, top - 0.07), (2.2, z1 - z0, 0.14), 'timber', 'pier', bevel=0.02)
    zz = z0 + 0.5
    while zz < z1:
        tall = 0.95 if zz > z1 - 1.0 else 0.0           # mooring posts at the end
        for sx in (-1.0, 1.0):
            C.box((px + sx, -zz, (top + 0.35 + tall + SEABED) / 2), (0.2, 0.2, top + 0.35 + tall - SEABED), 'timber_dark', 'pier', bevel=0.02)
        C.box((px, -zz, top - 0.2), (2.3, 0.14, 0.14), 'timber_dark', 'pier')
        zz += 2.1
    for n, (x, z, tx, tz) in enumerate(crossings()):
        build_bridge(n, x, z, tx, tz)
    build_props()
    parts = C.PARTS[mark:]
    C.apply_transforms()
    for o in parts:
        C.box_uv(o)
        C.outward_check(o.name, o.data)
        if not C.remap_mesh(o.data, {}, None):
            raise RuntimeError('%s lost all its faces in the remap' % o.name)
    del C.PARTS[mark:]
    return C.join(parts, 'pier')


# ---------------------------------------------------------------- props (part of the 'pier' node, one primitive per material)
PROPS = dict(lanterns=0, signposts=0, fences=0, crates=0, barrels=0, boats=0, stumps=0, logs=0, clear=1e9, boatFloor=0.0)
BOAT_FLOOR = 0.09       # the inside floor of the boat above its keel
G = 'pier'
LANTERN_GAP, LANTERN_SIDE, FENCE_STEP, FENCE_SIDE = 6.0, 1.3, 1.7, 1.18


def prop_at(kind, x, z, reach=0.0):
    """Counts a prop and keeps the nearest one's distance to a site edge (pack.mjs and the tests read both)."""
    PROPS[kind] += 1
    PROPS['clear'] = min(PROPS['clear'], min(math.hypot(x - t['x'], z - t['z']) - t['r'] for t in SITES.values()) - reach)


def dry_open(x, z, off_site, off_path):
    """A place where a prop can stand: on land above the beach, off the sites, the water and the paths, not steep."""
    return (height(x, z) > 0.15 and river_at(x, z)[0] > RIVER_BANK + 0.3 and site_gap(x, z) > off_site
            and path_dist(x, z) >= off_path and slope_at(x, z) < 0.5)


def lantern_post(x, z, yaw):
    """The home island's gallows lantern: a timber post on a stone foot, the lamp box hangs from its arm."""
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
    prop_at('lanterns', x, z, 0.6)


def path_sides(step, off):
    """Points beside the paths: (x, z, tangent x, tangent z, side, noise), `off` to the left or right of a path."""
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
    placed = []
    for x, z, tx, tz, side, r, i in path_sides(LANTERN_GAP, LANTERN_SIDE):
        if side != (1 if (i + r) % 2 == 0 else -1):         # alternate sides along a path
            continue
        if not dry_open(x, z, 1.7, 1.0) or in_front(x, z, 4.0) or any(math.hypot(x - p[0], z - p[1]) < 4.5 for p in placed):
            continue
        lantern_post(x, z, math.atan2(tx * side, tz * side))    # the arm reaches over the path
        placed.append((x, z))


def build_fences():
    """Post-and-rail fences beside the paths, in stretches (not along every path): two rails follow the ground."""
    pts = [p for p in path_sides(FENCE_STEP, FENCE_SIDE)]
    ok = lambda x, z: dry_open(x, z, 1.3, 0.95) and not in_front(x, z, 2.5)
    for (x, z, tx, tz, side, r, i), nxt in zip(pts, pts[2:]):       # the next point of the same side is two on
        bx, bz = nxt[0], nxt[1]
        if nxt[4] != side or nxt[5] != r or n2(x * 0.11, z * 0.11, 77.0 + 13.0 * side) < -0.08 or not (ok(x, z) and ok(bx, bz)):
            continue
        ha, hb = height(x, z), height(bx, bz)
        d = math.hypot(bx - x, bz - z)
        if d > FENCE_STEP * 1.6 or not ok((x + bx) / 2, (z + bz) / 2):     # the span must not cut a path or the bank either
            continue
        yaw, pitch = math.atan2(-(bz - z), bx - x), -math.atan2(hb - ha, d)
        for end_x, end_z, hh in ((x, z, ha), (bx, bz, hb)):
            C.box((end_x, -end_z, hh + 0.36), (0.12, 0.12, 0.9), 'timber_dark', G)
        for up in (0.34, 0.62):
            C.box(((x + bx) / 2, -(z + bz) / 2, (ha + hb) / 2 + up), (math.hypot(d, hb - ha) + 0.1, 0.06, 0.09), 'timber', G, rot=(0, pitch, yaw))
        prop_at('fences', x, z, 0.1)
        prop_at('fences', bx, bz, 0.1)
        PROPS['fences'] -= 1                                # one fence run, two ends checked


def build_signposts():
    """Where a path leaves another one: a post with one arrow board for every way from there."""
    forks = {}
    for run in PATHS[1:]:
        key = (round(run[0][0], 2), round(run[0][1], 2))
        forks.setdefault(key, []).append(run)
    for (fx, fz), runs in forks.items():
        spots = [(fx + 1.5 * math.cos(a), fz + 1.5 * math.sin(a)) for a in [k * math.pi / 6 for k in range(12)]]
        spots = [p for p in spots if dry_open(p[0], p[1], 1.5, 1.0) and not in_front(p[0], p[1], 4.0)]
        if not spots:
            continue
        x, z = max(spots, key=lambda p: path_dist(p[0], p[1]))
        h0 = height(x, z)
        C.box((x, -z, h0 + 0.95), (0.13, 0.13, 1.9), 'timber_dark', G, bevel=0.02)
        C.cyl((x, -z, h0 + 0.05), 0.18, 0.2, 'rock', G, verts=7)
        for k, run in enumerate(runs[:3]):
            far = C.resample(run, 3.0)[1]
            dx, dz = far[0] - fx, far[1] - fz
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
    for v in o.data.vertices:                               # the bulge of a cask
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
        verts += [(sx, -w, 0.42), (sx, -0.6 * w, 0.0), (sx, 0.6 * w, 0.0), (sx, w, 0.42),                    # outer
                  (sx, -w + min(0.05, w * 0.5), 0.42), (sx, -0.5 * w, BOAT_FLOOR), (sx, 0.5 * w, BOAT_FLOOR), (sx, w - min(0.05, w * 0.5), 0.42)]   # inner
    for i in range(len(xs) - 1):
        a, b = 8 * i, 8 * (i + 1)
        for j in range(3):
            faces.append((a + j, a + j + 1, b + j + 1, b + j))                  # outer hull
            faces.append((a + 4 + j, b + 4 + j, b + 5 + j, a + 5 + j))          # inner hull
        faces.append((a, b, b + 4, a + 4))                                      # rim
        faces.append((a + 3, a + 7, b + 7, b + 3))
    last = 8 * (len(xs) - 1)
    for a in (0, last):                                                         # the two ends: outside, inside, top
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
    """Cargo on the pier's land end and the beach beside it, and a rowing boat moored at the pier."""
    px, pz = L['pier']['x'], L['pier']['z']
    deck = -0.2
    crate_at(px - 0.55, pz - 1.3, deck, 0.6, 0.15)
    crate_at(px - 0.5, pz - 0.6, deck, 0.5, -0.2)
    crate_at(px - 0.55, pz - 1.25, deck + 0.6, 0.45, 0.5)
    barrel_at(px + 0.62, pz - 1.5, deck)
    barrel_at(px + 0.55, pz - 0.75, deck, hh=0.7, r=0.26)
    for dx, dz, size in ((-2.2, -2.6, 0.62), (-2.9, -2.2, 0.5), (2.3, -2.9, 0.55)):       # on the beach
        crate_at(px + dx, pz + dz, height(px + dx, pz + dz) - 0.04, size, 0.3 * dx)
    barrel_at(px + 2.9, pz - 2.4, height(px + 2.9, pz - 2.4) - 0.03)
    boat_at(px + 1.95, pz + 3.4, SEA - 0.04, math.pi / 2 + 0.12)     # its floor (0.09 up) stays above the sea plane


def build_wood_litter():
    """Stumps and felled logs where a wood thins out."""
    rr = random.Random(611)
    spots, tries = [], 0
    while len(spots) < 26 and tries < 6000:
        tries += 1
        x = ISL['cx'] + rr.uniform(-1.0, 1.0) * ISL['rx']
        z = ISL['cz'] + rr.uniform(-1.0, 1.0) * ISL['rz']
        if island_f(x, z) > 0.9 or not 0.2 < forest(x, z) < 0.75 or weights(x, z, height(x, z))[0] < 0.6:
            continue
        if not dry_open(x, z, 1.6, 1.5) or in_front(x, z, 3.5) or any(math.hypot(x - p[0], z - p[1]) < 2.2 for p in spots):
            continue
        spots.append((x, z))
        h0 = height(x, z)
        if len(spots) % 3:
            r, hh = rr.uniform(0.2, 0.3), rr.uniform(0.28, 0.45)
            C.cyl((x, -z, h0 + hh / 2 - 0.05), r, hh, 'trunk', G, verts=8, r_top=r * 0.86)
            prop_at('stumps', x, z, r)
        else:
            r, ln, yaw = rr.uniform(0.16, 0.22), rr.uniform(1.5, 2.3), rr.uniform(0, 3.1)
            # a log lies along (cos yaw, sin yaw) in Blender axes: both ends must be on open ground too
            ends = [(x + side * ln / 2 * math.cos(yaw), z - side * ln / 2 * math.sin(yaw)) for side in (-1, 1)]
            if not all(dry_open(ex, ez, 0.6, 1.0) for ex, ez in ends):
                spots.pop()
                continue
            C.cyl((x, -z, h0 + r * 0.8), r, ln, 'trunk', G, verts=8, rot=(0, math.pi / 2, yaw))
            prop_at('logs', x, z, ln / 2)


def build_props():
    build_lanterns()
    build_fences()
    build_signposts()
    build_cargo()
    build_wood_litter()
    if PROPS['clear'] < 0.4:
        raise RuntimeError('a prop stands %.2f from a site edge, wanted 0.4' % PROPS['clear'])
    print('PROPS %s' % json.dumps(PROPS))
    print('BRIDGES %s' % json.dumps(BRIDGES))
    build_walk()
    print('WALK %s' % json.dumps({k: v for k, v in WALK.items() if k != 'points'}))


def build_terrain():
    x0 = ISL['cx'] - ISL['rx'] * 1.13
    z0 = ISL['cz'] - ISL['rz'] * 1.13
    nx = int(math.ceil(ISL['rx'] * 2.26 / STEP)) + 1
    nz = int(math.ceil(ISL['rz'] * 2.26 / STEP)) + 1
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
            # Blender y = -z: this order faces up
            faces.append((vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)))
    me = bpy.data.meshes.new('terrain')
    me.from_pydata(verts, [], faces)
    me.update()
    # Create every layer first, then fetch them: adding a layer moves the data of the ones made before it.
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
    me.shade_smooth()                       # one normal per vertex: the export then shares vertices between faces
    if me.polygons[0].normal.z < 0:
        raise RuntimeError('the terrain faces down')
    mat = bpy.data.materials.new('look:terrain')
    mat.use_backface_culling = True         # exported single sided
    me.materials.append(mat)
    o = bpy.data.objects.new('terrain', me)
    bpy.context.collection.objects.link(o)
    return o


def flat_points():
    """Where the exported ground must be flat, in three.js axes: [x, y, z, radius]. A site's whole disc (for a site
    with `rise`, the part its hill does not lift) and every standing point of its yards."""
    out = []
    for key, s in SITES.items():
        out.append([s['x'], s['y'], s['z'], 2.6 if s.get('rise') else s['r'] - 0.05])
        for yd in s['yards'].values():
            for dx in (-1.05, 1.05):                # apps/web/src/mining/layout.ts STAND_GAP / 2
                # as much room around the monster as the site's flat ground has there, at most 0.9
                room = s['r'] - math.hypot(yd['x'] + dx, yd['z']) - 0.05
                out.append([s['x'] + yd['x'] + dx, s['y'], s['z'] + yd['z'], round(min(0.9, room), 3)])
    return out


def main():
    out_dir = C.arg('--out', None)
    if not out_dir:
        raise SystemExit('usage: blender -b --python terrain.py -- --out DIR')
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_kinds()                               # before the terrain: it renames every material made so far
    o = build_terrain()
    river = build_river()
    pier = build_woodwork()
    for x, y, z, r in flat_points():            # the functions themselves, before the export
        ring = [(0.0, 0.0)] + [(r * math.cos(a * math.pi / 12), r * math.sin(a * math.pi / 12)) for a in range(24)]
        for dx, dz in ring:
            if abs(height(x + dx, z + dz) - y) > FLAT_TOL / 2:      # half of what the pack allows on the exported file
                raise RuntimeError('the ground is not flat at (%.2f, %.2f): %.3f, wanted %.3f' % (x + dx, z + dz, height(x + dx, z + dz), y))
    for i, (x, z, level) in enumerate(RIVER):   # the water's edge is in the bank, never in the air
        if level <= SEA + 0.05:                 # the sea covers the mouth
            break
        ax, az, _ = RIVER[max(i - 1, 0)]
        bx, bz, _ = RIVER[min(i + 1, len(RIVER) - 1)]
        tl = math.hypot(bx - ax, bz - az)
        half = RIVER_HALF
        for side in (-1, 1):
            ex, ez = x - side * (bz - az) / tl * half, z + side * (bx - ax) / tl * half
            if height(ex, ez) < level - 0.05:
                raise RuntimeError('the river edge hangs %.2f above the ground at (%.1f, %.1f)' % (level - height(ex, ez), ex, ez))
    path = os.path.join(out_dir, 'terrain.glb')
    C.set_sides(set())
    C.export_selected(path, [o, river, pier])
    stats = C.check_file(path, set())
    if stats['tris'] > MAX_TRIS:
        raise RuntimeError('terrain.glb has %d triangles, budget %d' % (stats['tris'], MAX_TRIS))
    if stats['bytes'] > MAX_BYTES * 4:
        raise RuntimeError('terrain.glb is %d bytes before compression' % stats['bytes'])
    side_path = os.path.join(out_dir, 'sidecar.json')
    sidecar = json.load(open(side_path)) if os.path.exists(side_path) else {}
    # Heights on a coarse grid for the game's camera (its target rests on the ground): the recipe's own function.
    gstep = 2.0
    gx0, gz0 = ISL['cx'] - math.ceil(ISL['rx'] * 1.13 / gstep) * gstep, ISL['cz'] - math.ceil(ISL['rz'] * 1.13 / gstep) * gstep
    gnx, gnz = int(round(2 * (ISL['cx'] - gx0) / gstep)) + 1, int(round(2 * (ISL['cz'] - gz0) / gstep)) + 1
    grid = dict(x0=gx0, z0=gz0, step=gstep, nx=gnx, nz=gnz,
                y=[round(height(gx0 + i * gstep, gz0 + j * gstep), 2) for j in range(gnz) for i in range(gnx)])
    sidecar['@terrain'] = dict(file='terrain.glb', flat=flat_points(), flatTol=FLAT_TOL, heights=grid,
                               sites={k: [s['x'], s['y'], s['z']] for k, s in SITES.items()},
                               props={k: (round(v, 2) if isinstance(v, float) else v) for k, v in PROPS.items()},
                               bridges={k: (round(v, 2) if isinstance(v, float) else v) for k, v in BRIDGES.items()}, walk=WALK)
    placed = build_scatter()
    kinds, sstats = export_scatter(os.path.join(out_dir, 'scatter.glb'))
    sidecar['@scatter'] = dict(file='scatter.glb', kinds=[dict(name=k, **v) for k, v in sorted(kinds.items())],
                               sites=[[s['x'], s['z'], s['r']] for s in SITES.values()], sea=SEA, placed=placed)
    json.dump(sidecar, open(side_path, 'w'), indent=1)
    hs = [v.co.z for v in o.data.vertices]
    print('TERRAIN_OK %s lowest=%.2f highest=%.2f river=%.2f..%.2f crossings=%d' % (json.dumps(stats), min(hs), max(hs), RIVER[0][2], RIVER[-1][2], len(crossings())))
    print('SCATTER_OK %s drawn=%d' % (json.dumps(sstats), sum(v['count'] * v['tris'] for v in kinds.values())))


main()
