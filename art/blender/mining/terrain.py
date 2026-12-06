"""Mining island: the ground of the whole island, in island space.

  blender -b --python art/blender/mining/terrain.py -- --out apps/web/public/assets/mining
  then: pnpm mining:pack

Writes OUT/terrain.glb (uncompressed) and adds the entry `@terrain` to OUT/sidecar.json; pack.mjs compresses the
file, checks it against the layout and lists it in manifest.json.

The ground is one height field over the island outline of apps/web/src/mining/layout.json (design 6.8):
  - every site is flat at its own height inside its radius and blends into the land over BLEND outside it;
  - the land rises from the shore near the pier to the back of the island, with hills between the sites;
  - a site with `rise` (a mine with a hill) lifts the land behind it, so the mine reads as cut into a slope;
  - the outer band of the irregular outline falls under the sea: a beach where the land is low, a cliff where it is high.
Ground kinds are not separate meshes. Every vertex carries two weights in the second UV set, (rock, sand); grass is
what is left. The game mixes the three slot textures by them (apps/web/src/mining/terrainMaterial.ts) and multiplies
by the vertex colour, which holds the tint: each site colours the land around it, with a noisy edge.

The helper functions are the home island's (art/blender/island_c/build.py executed without its last line, as in
build.py of this folder); only its export and read-back are used here.

Axes: functions below work in three.js ground axes (x, z); a vertex is written as Blender (x, -z, height).
"""
import json
import math
import os
import types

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


def height(x, z):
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


# Ground kind and tint of each site. A tint multiplies the mixed textures; values are linear, at most 1.
KIND = dict(sand='sand', salt='sand', gold='sand', well='rock', iron='rock', air='grass', copper='rock', volcano='rock')
GRASS_T, GRASS_DRY_T, ROCK_T, SAND_T = (0.84, 0.93, 0.72), (1.0, 0.9, 0.62), (0.8, 0.75, 0.7), (1.0, 0.95, 0.82)


def site_tint(key, lx, lz):
    if key == 'iron':                       # red seam left, black seam right, the split wanders
        return (0.9, 0.5, 0.38) if lx + 0.9 * n2(lx * 0.5, lz * 0.5, 31.0) < 0 else (0.4, 0.4, 0.46)
    if key == 'volcano':                    # dark basalt with sulphur patches
        return (0.86, 0.76, 0.24) if n2(lx * 0.45, lz * 0.45, 37.0) > 0.38 else (0.3, 0.27, 0.27)
    return dict(sand=(1.0, 0.97, 0.86), salt=(1.0, 0.94, 0.95), gold=(0.9, 0.78, 0.5), well=(0.62, 0.68, 0.74),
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
    tot = rock + sand
    if tot > 1.0:
        rock, sand = rock / tot, sand / tot
    grass = 1.0 - rock - sand
    shade = 0.92 + 0.08 * b
    green = mix3(GRASS_T, GRASS_DRY_T, smoothstep(-0.1, 0.55, n2(x * 0.045, z * 0.045, 21.0)))     # greener and drier fields
    tint = tuple((grass * green[i] + rock * ROCK_T[i] + sand * SAND_T[i]) * shade for i in range(3))
    for key, s, w in reach:
        if w > 0:
            tint = mix3(tint, site_tint(key, x - s['x'], z - s['z']), w)
    if h < SEA + 0.45:                      # wet band at the water line and the sea bed
        tint = tuple(c * lerp(0.62, 1.0, smoothstep(SEA - 0.2, SEA + 0.45, h)) for c in tint)
    return rock, sand, tuple(min(1.0, max(0.0, c)) for c in tint)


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
    """Where the exported ground must be flat, in three.js axes: [x, y, z, radius]. A site's centre disc (inside
    the part a `rise` lifts) and every standing point of its yards."""
    out = []
    for key, s in SITES.items():
        out.append([s['x'], s['y'], s['z'], min(s['r'] - 0.4, 2.6)])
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
    o = build_terrain()
    for x, y, z, r in flat_points():            # the functions themselves, before the export
        for dx, dz in ((0, 0), (r, 0), (-r, 0), (0, r), (0, -r)):
            if abs(height(x + dx, z + dz) - y) > 1e-6:
                raise RuntimeError('the ground is not flat at (%.2f, %.2f): %.3f, wanted %.3f' % (x + dx, z + dz, height(x + dx, z + dz), y))
    path = os.path.join(out_dir, 'terrain.glb')
    C.set_sides(set())
    C.export_selected(path, [o])
    stats = C.check_file(path, set())
    if stats['tris'] > MAX_TRIS:
        raise RuntimeError('terrain.glb has %d triangles, budget %d' % (stats['tris'], MAX_TRIS))
    if stats['bytes'] > MAX_BYTES * 4:
        raise RuntimeError('terrain.glb is %d bytes before compression' % stats['bytes'])
    side_path = os.path.join(out_dir, 'sidecar.json')
    sidecar = json.load(open(side_path)) if os.path.exists(side_path) else {}
    sidecar['@terrain'] = dict(file='terrain.glb', flat=flat_points(), flatTol=FLAT_TOL,
                               sites={k: [s['x'], s['y'], s['z']] for k, s in SITES.items()})
    json.dump(sidecar, open(side_path, 'w'), indent=1)
    hs = [v.co.z for v in o.data.vertices]
    print('TERRAIN_OK %s lowest=%.2f highest=%.2f' % (json.dumps(stats), min(hs), max(hs)))


main()
