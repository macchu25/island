"""The clouds round Cloud Hill on the home island: eight real volumes, each rendered to one cell of a picture atlas.

  blender -b --factory-startup --python art/blender/home/clouds.py -- --out DIR [--only N] [--samples 96]

Writes DIR/cloud_0.png .. cloud_7.png (CELL pixels, straight alpha). art/blender/home/clouds_atlas.mjs puts them into
apps/web/public/assets/island-c/clouds.webp (2 columns, 4 rows). The game draws the cells as camera-facing quads
(apps/web/src/cloud/HillClouds.tsx).

A cloud is a density grid: a union of balls on a nearly flat base, eaten at its edge by three octaves of noise. The
light comes from the game's sun side (the left, a little behind), white, under a cool sky: the game tints the pictures.
"""
import math
import os
import sys

import bpy
import numpy as np
import openvdb as vdb
from mathutils import Vector

CELL = (768, 384)
VOX = 0.035             # world units a voxel; a cloud is about 5.6 wide and 2.4 high
NX, NY, NZ = 184, 112, 88
ELEVATION = 34.0        # the camera's height angle: the middle of the game's range of tilts

# (seed, half width, half depth, top, balls, wisp): low banks first, then heaped clouds, then thin wisps
KINDS = [
    (11, 2.75, 1.25, 1.0, 70, 0.5), (23, 2.8, 1.3, 1.15, 78, 0.55),
    (37, 2.5, 1.35, 1.8, 84, 0.3), (41, 2.2, 1.3, 2.1, 78, 0.3),
    (59, 2.65, 1.35, 1.6, 90, 0.35), (67, 1.9, 1.2, 1.6, 60, 0.35),
    (73, 2.8, 1.0, 0.7, 54, 0.9), (89, 2.7, 1.05, 0.8, 56, 0.85),
]


def arg(name, default=None):
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return a[a.index(name) + 1] if name in a else default


def noise3(rng, cells):
    """Smooth value noise on the grid: random numbers on a lattice of `cells` per axis, blended with smoothstep."""
    lat = rng.random(tuple(c + 2 for c in cells)).astype(np.float32)
    idx, w = [], []
    for n, c in zip((NX, NY, NZ), cells):
        p = np.linspace(0, c, n, endpoint=False)
        i = p.astype(int)
        f = p - i
        idx.append(i)
        w.append((f * f * (3 - 2 * f)).astype(np.float32))
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                wx = w[0] if dx else 1 - w[0]
                wy = w[1] if dy else 1 - w[1]
                wz = w[2] if dz else 1 - w[2]
                out = out + lat[np.ix_(idx[0] + dx, idx[1] + dy, idx[2] + dz)] * wx[:, None, None] * wy[None, :, None] * wz[None, None, :]
    return out * 2 - 1


def density(seed, hw, hd, top, balls, wisp):
    rng = np.random.default_rng(seed)
    x = (np.arange(NX) - NX / 2)[:, None, None] * VOX
    y = (np.arange(NY) - NY / 2)[None, :, None] * VOX
    z = (np.arange(NZ))[None, None, :] * VOX - 0.45
    f = np.full((NX, NY, NZ), -9.0, np.float32)
    for k in range(balls):
        u = rng.uniform(-1, 1)
        heap = math.cos(u * math.pi / 2) ** 0.8          # the heap is highest in the middle
        r = (0.2 + 0.5 * rng.random() ** 1.3) * (0.6 + 0.55 * heap)
        bx = u * (hw - r * 0.8)
        by = rng.uniform(-1, 1) * (hd - r * 0.7) * math.sqrt(max(0.05, 1 - u * u))
        bz = rng.random() ** 1.4 * max(0.0, top * heap - r) + r * 0.45
        f = np.maximum(f, r - np.sqrt((x - bx) ** 2 + (y - by) ** 2 + ((z - bz) * 1.12) ** 2))
    f = f + 0.16 * noise3(rng, (14, 9, 7)) + 0.085 * noise3(rng, (32, 19, 15)) + 0.045 * noise3(rng, (70, 42, 33))
    f = f - wisp * 0.16 * (noise3(rng, (9, 6, 5)) + 0.35)
    base = np.clip((z + 0.28 + 0.1 * noise3(rng, (11, 7, 4))) / 0.35, 0, 1)      # a soft, nearly flat underside
    edge = 0.1 + 0.14 * wisp
    d = np.clip(f / edge, 0, 1)
    return (d * d * (3 - 2 * d) * base).astype(np.float32)


def scene(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.volume_bounces = 12
    sc.cycles.max_bounces = 14
    sc.cycles.volume_step_rate = 1.5
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = CELL
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.72, 1.0, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.62
    sc.world = w
    for name, az, el, power, col in (('sun', 158.0, 38.0, 3.6, (1.0, 0.95, 0.88)), ('front', 285.0, 50.0, 0.9, (1.0, 0.96, 0.95))):
        ld = bpy.data.lights.new(name, 'SUN')
        ld.energy, ld.color, ld.angle = power, col, 0.12
        lo = bpy.data.objects.new(name, ld)
        a, e = math.radians(az), math.radians(el)
        d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        lo.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        sc.collection.objects.link(lo)
    cd = bpy.data.cameras.new('cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = 6.3
    cam = bpy.data.objects.new('cam', cd)
    e = math.radians(ELEVATION)
    d = Vector((0, -math.cos(e), math.sin(e)))
    cam.location = Vector((0, 0, 0.55)) + d * 12
    cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    sc.collection.objects.link(cam)
    sc.camera = cam
    m = bpy.data.materials.new('cloud')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (0.985, 0.985, 0.99, 1)
    vol.inputs['Density'].default_value = 11.0
    vol.inputs['Anisotropy'].default_value = 0.25
    nt.links.new(vol.outputs['Volume'], out.inputs['Volume'])
    return sc, m


def main():
    out_dir = arg('--out')
    if not out_dir:
        raise SystemExit('usage: blender -b --python clouds.py -- --out DIR [--only N] [--samples N]')
    os.makedirs(out_dir, exist_ok=True)
    sc, mat = scene(int(arg('--samples', 96)))
    only = arg('--only')
    for i, kind in enumerate(KINDS):
        if only is not None and int(only) != i:
            continue
        grid = vdb.FloatGrid()
        grid.copyFromArray(density(*kind), tolerance=0.001)
        grid.name = 'density'
        grid.transform = vdb.createLinearTransform(voxelSize=VOX)
        path = os.path.join(out_dir, 'cloud_%d.vdb' % i)
        vdb.write(path, grids=[grid])
        v = bpy.data.volumes.new('cloud_%d' % i)
        v.filepath = path
        v.materials.append(mat)
        o = bpy.data.objects.new(v.name, v)
        o.location = (-NX * VOX / 2, -NY * VOX / 2, -0.45)
        sc.collection.objects.link(o)
        sc.render.filepath = os.path.join(out_dir, 'cloud_%d.png' % i)
        bpy.ops.render.render(write_still=True)
        print('CLOUD', i, sc.render.filepath, flush=True)
        bpy.data.objects.remove(o)
        os.remove(path)


main()
