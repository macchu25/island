"""Texture slots for the island C sample corner.

Every textured surface asks for a texture by NAME (cobblestone, slate-roof, timber, plaster, grass,
rock, stone-slabs, sandstone, brass, brick). The loader looks for <name>.png in the painted-texture
folder first (art/gemini/textures by default, or --textures-dir) and falls back to the procedural
stand-in in art/blender/island_c/standin/. Dropping the painted PNGs in and rebuilding is the whole swap.

From the colour image the loader derives two companion maps (cached in out/derived/):
  - <name>_mr.png  glTF metallic-roughness map: G = roughness (darker crevices rougher), B = metallic
  - <name>_n.png   tangent-space normal map from the luminance (height = blurred luminance)
so the painted textures get relief and roughness variation through the same path.

write_web_textures() writes the game's copies of all 10 slots as WebP (module export, build.py --modules):
<slot>.webp (1024), <slot>@512.webp, <slot>_n.webp (512) and <slot>_mr.webp (512, G roughness, B metalness).

Stand-ins are generated with numpy inside Blender: tileable by construction (FFT-filtered noise
is periodic; Worley cells, bricks and slabs use wrap-around coordinates).
"""
import os
import subprocess

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
STANDIN_DIR = os.path.join(HERE, 'standin')
DERIVED_DIR = os.path.join(HERE, 'out', 'derived')
DEFAULT_TEX_DIR = os.path.join(ROOT, 'art', 'gemini', 'textures')
SIZE = 1024
MAP_SIZE = 512

# name -> world metres covered by one texture tile (consistent texel density per surface type),
# base roughness, roughness spread, metallic, normal strength
SPEC = {
    'cobblestone': dict(tile=2.4, rough=0.82, spread=0.18, metal=0.0, normal=1.0),
    'stone-slabs': dict(tile=4.4, rough=0.72, spread=0.22, metal=0.0, normal=0.9),
    'grass':       dict(tile=7.0, rough=0.92, spread=0.08, metal=0.0, normal=0.5),
    'rock':        dict(tile=2.6, rough=0.86, spread=0.14, metal=0.0, normal=1.0),
    'brick':       dict(tile=1.6, rough=0.85, spread=0.15, metal=0.0, normal=1.0),
    'sandstone':   dict(tile=2.4, rough=0.80, spread=0.16, metal=0.0, normal=0.8),
    'brass':       dict(tile=1.2, rough=0.32, spread=0.22, metal=1.0, normal=0.3),
    'timber':      dict(tile=1.6, rough=0.78, spread=0.15, metal=0.0, normal=0.7),
    'plaster':     dict(tile=2.4, rough=0.90, spread=0.08, metal=0.0, normal=0.4),
    'slate-roof':  dict(tile=2.0, rough=0.70, spread=0.20, metal=0.0, normal=0.9),
}

TEX_DIR = DEFAULT_TEX_DIR
USED = {}   # name -> path actually loaded (for the build report)


def set_texture_dir(path):
    global TEX_DIR
    TEX_DIR = os.path.abspath(path) if path else DEFAULT_TEX_DIR


# ---------------------------------------------------------------- numpy helpers (all periodic)

def _rng(seed):
    return np.random.default_rng(seed)


def fbm(seed, beta=2.0, n=SIZE, lo=2.0, hi=None):
    """Periodic 1/f^beta noise in [0, 1]. lo/hi: frequency band in cycles per tile."""
    r = _rng(seed)
    w = r.standard_normal((n, n))
    F = np.fft.fft2(w)
    fy = np.fft.fftfreq(n) * n
    fx = np.fft.fftfreq(n) * n
    f = np.sqrt(fx[None, :] ** 2 + fy[:, None] ** 2)
    f[0, 0] = 1
    amp = 1.0 / f ** (beta / 2)
    amp[f < lo] *= (f[f < lo] / lo) ** 4
    if hi:
        amp *= np.exp(-(f / hi) ** 2)
    amp[0, 0] = 0
    out = np.real(np.fft.ifft2(F * amp))
    out -= out.min()
    return out / out.max()


def blur(a, sigma):
    """Periodic gaussian blur (sigma in pixels) through the FFT."""
    n = a.shape[0]
    fy = np.fft.fftfreq(n)
    fx = np.fft.fftfreq(a.shape[1])
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx[None, :] ** 2 + fy[:, None] ** 2))
    if a.ndim == 3:
        return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[..., c]) * g)) for c in range(a.shape[2])], -1)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def worley(seed, cells, n=SIZE, jitter=0.85, warp=0.0, warp_seed=None):
    """Periodic jittered-grid Worley noise. Returns F1, F2 (in cell units) and the cell id per pixel."""
    r = _rng(seed)
    pts = (r.random((cells, cells, 2)) - 0.5) * jitter + 0.5      # point offset inside its cell
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32) * (cells / n)
    if warp:
        wx = fbm(warp_seed or seed + 1, beta=2.2, lo=1, hi=cells * 2) - 0.5
        wy = fbm((warp_seed or seed + 1) + 7, beta=2.2, lo=1, hi=cells * 2) - 0.5
        xs = xs + wx * warp
        ys = ys + wy * warp
    cx = np.floor(xs).astype(int)
    cy = np.floor(ys).astype(int)
    f1 = np.full((n, n), 9.0, np.float32)
    f2 = np.full((n, n), 9.0, np.float32)
    cid = np.zeros((n, n), np.int32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gx = (cx + dx) % cells
            gy = (cy + dy) % cells
            px = cx + dx + pts[gy, gx, 0]
            py = cy + dy + pts[gy, gx, 1]
            d = np.hypot(xs - px, ys - py)
            idd = gy * cells + gx
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            cid = np.where(closer, idd, cid)
            f1 = np.where(closer, d, f1)
    return f1, f2, cid


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def lerp(a, b, t):
    t = np.asarray(t)[..., None]
    return a * (1 - t) + b * t


def per_cell(cid, seed, count):
    return _rng(seed).random(count)[cid]


def save_png(rgb, path, linear=False):
    """rgb: (n, n, 3) float in [0, 1], row 0 = top of the image."""
    n = rgb.shape[0]
    img = bpy.data.images.new(os.path.basename(path), rgb.shape[1], n, alpha=False)
    if linear:
        img.colorspace_settings.name = 'Non-Color'
    px = np.ones((n, rgb.shape[1], 4), np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px[::-1].ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


# ---------------------------------------------------------------- stand-in recipes
# Albedo colours start from the painting samples but brighter and more neutral (the painting
# shows lit colour under a warm sun; these are surface colours before lighting).

def gen_cobblestone():
    cells = 9
    f1, f2, cid = worley(11, cells, warp=0.3)
    edge = f2 - f1                                   # 0 at the seams
    stone = np.clip(edge * 3.2, 0, 1) ** 0.7         # rounded stone top
    gap = 1 - np.clip((edge - 0.05) * 7, 0, 1)
    nc = cells * cells
    tint = per_cell(cid, 12, nc)
    n1 = fbm(13, beta=1.6, lo=8)
    base = lerp(hexc('#7E7A70'), hexc('#A09580'), tint)
    base = lerp(base, hexc('#686A60'), (per_cell(cid, 14, nc) > 0.7) * 0.8)
    base = lerp(base, hexc('#8C7E62'), (per_cell(cid, 16, nc) > 0.85) * 0.7)
    col = base * (0.62 + 0.42 * stone[..., None]) * (0.86 + 0.26 * n1[..., None])
    moss = fbm(15, beta=2.0, lo=3)
    gapcol = lerp(hexc('#3A3626'), hexc('#4C6024'), np.clip(moss * 1.8 - 0.3, 0, 1))
    col = lerp(col, gapcol, np.clip(gap * 1.2, 0, 1))
    return col


def gen_stone_slabs():
    n = SIZE
    r = _rng(21)
    rows = []
    y = 0
    while y < n:
        h = int(r.integers(150, 240))
        if n - y - h < 140:
            h = n - y
        rows.append((y, h))
        y += h
    sid = np.zeros((n, n), np.int32)
    k = 0
    for (y0, h) in rows:
        off = int(r.integers(0, n))
        x = 0
        while x < n:
            w = int(r.integers(180, 320))
            if n - x - w < 150:
                w = n - x
            xs = (np.arange(x, x + w) + off) % n
            sid[y0:y0 + h][:, xs] = k
            k += 1
            x += w
    # seams: where the slab id changes (periodic neighbours)
    seam = ((sid != np.roll(sid, 1, 0)) | (sid != np.roll(sid, 1, 1))
            | (sid != np.roll(sid, -1, 0)) | (sid != np.roll(sid, -1, 1))).astype(np.float32)
    seam = np.clip(blur(seam, 2.2) * 2.4, 0, 1)
    tint = _rng(22).random(k)[sid]
    n1 = fbm(23, beta=1.8, lo=4)
    n2 = fbm(24, beta=1.2, lo=24)
    base = lerp(hexc('#4F4F57'), hexc('#6A6863'), tint)
    base = lerp(base, hexc('#5A5048'), (_rng(25).random(k)[sid] > 0.8) * 0.6)
    col = base * (0.8 + 0.25 * n1[..., None]) * (0.9 + 0.15 * n2[..., None])
    # edge wear: slabs slightly lighter just inside the seam
    col = col * (1 + 0.12 * (blur(seam, 6) - seam)[..., None])
    col = lerp(col, hexc('#24232A'), seam * 0.9)
    return col


def gen_grass():
    n1 = fbm(31, beta=2.2, lo=2)
    n2 = fbm(32, beta=1.4, lo=40)
    n3 = fbm(33, beta=0.8, lo=200)
    col = lerp(hexc('#3D581E'), hexc('#67852C'), n1)
    col = lerp(col, hexc('#76723A'), np.clip((fbm(34, beta=2.4, lo=2) - 0.6) * 2.5, 0, 1) * 0.8)  # dry patches
    col = lerp(col, hexc('#2C3D1A'), np.clip((fbm(35, beta=2.0, lo=4) - 0.62) * 3, 0, 1) * 0.7)   # dark clumps
    col = col * (0.75 + 0.4 * n2[..., None]) * (0.8 + 0.35 * n3[..., None])
    f1, f2, _ = worley(36, 64, warp=0.4)             # small grass tufts: lit tops, dark roots
    tuft = np.clip(1 - f1 * 1.6, 0, 1)
    col = col * (0.9 + 0.16 * tuft[..., None])
    return col


def gen_rock():
    f1, f2, cid = worley(41, 5, warp=0.6)
    crack = 1 - np.clip((f2 - f1) * 14, 0, 1)
    n1 = fbm(42, beta=2.0, lo=2)
    n2 = fbm(43, beta=1.3, lo=20)
    tint = per_cell(cid, 44, 25)
    col = lerp(hexc('#7D7469'), hexc('#9A8E7C'), n1 * 0.7 + tint * 0.3)
    col = lerp(col, hexc('#6E7266'), np.clip((fbm(45, beta=2.2, lo=3) - 0.6) * 2.5, 0, 1))  # cool lichen
    col = col * (0.78 + 0.35 * n2[..., None])
    col = lerp(col, hexc('#3B342E'), crack * 0.75)
    return col


def gen_brick():
    n = SIZE
    rows, cols = 10, 4
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    rh = n / rows
    row = np.floor(ys / rh).astype(int)
    xo = xs + (row % 2) * (n / cols / 2)
    cw = n / cols
    col_i = np.floor(xo / cw).astype(int) % cols
    fy = (ys % rh) / rh
    fx = (xo % cw) / cw
    my =np.minimum(fy, 1 - fy) * rh
    mx = np.minimum(fx, 1 - fx) * cw
    mort = 1 - np.clip((np.minimum(mx, my) - 5) / 4, 0, 1)
    bid = row * cols + col_i
    tint = _rng(51).random(rows * cols)[bid]
    n1 = fbm(52, beta=1.5, lo=16)
    base = lerp(hexc('#9A5536'), hexc('#B87A4E'), tint)
    base = lerp(base, hexc('#6E3F2C'), (_rng(53).random(rows * cols)[bid] > 0.82) * 0.8)
    col = base * (0.82 + 0.3 * n1[..., None])
    col = col * (0.9 + 0.1 * np.clip(np.minimum(mx, my) / 30, 0, 1))[..., None]
    col = lerp(col, hexc('#857868'), mort)
    return col


def gen_sandstone():
    n = SIZE
    r = _rng(61)
    rows = 4
    rh = n // rows
    sid = np.zeros((n, n), np.int32)
    k = 0
    for i in range(rows):
        off = int(r.integers(0, n))
        x = 0
        while x < n:
            w = int(r.integers(260, 420))
            if n - x - w < 200:
                w = n - x
            sid[i * rh:(i + 1) * rh][:, (np.arange(x, x + w) + off) % n] = k
            k += 1
            x += w
    seam = ((sid != np.roll(sid, 1, 0)) | (sid != np.roll(sid, 1, 1))
            | (sid != np.roll(sid, -1, 0)) | (sid != np.roll(sid, -1, 1))).astype(np.float32)
    seam = np.clip(blur(seam, 1.8) * 2.5, 0, 1)
    tint = _rng(62).random(k)[sid]
    n1 = fbm(63, beta=1.8, lo=3)
    n2 = fbm(64, beta=1.1, lo=40)
    col = lerp(hexc('#B79C78'), hexc('#CDB491'), tint * 0.6 + n1 * 0.4)
    col = col * (0.86 + 0.2 * n2[..., None])
    col = lerp(col, hexc('#6F5C47'), seam * 0.8)
    return col


def gen_brass():
    n = SIZE
    streak = fbm(71, beta=2.0, lo=1)
    # brushed: blur strongly along x only
    s2 = np.real(np.fft.ifft2(np.fft.fft2(fbm(72, beta=1.0, lo=40))
                               * np.exp(-2 * (np.pi * 30) ** 2 * (np.fft.fftfreq(n)[None, :] ** 2))))
    s2 = (s2 - s2.min()) / (s2.max() - s2.min())
    pat = fbm(73, beta=2.4, lo=2)
    col = lerp(hexc('#B08A42'), hexc('#D8B266'), streak)
    col = col * (0.9 + 0.18 * s2[..., None])
    col = lerp(col, hexc('#6E6A3E'), np.clip((pat - 0.7) * 3, 0, 1) * 0.6)   # dull patina patches
    return col


def gen_timber():
    n = SIZE
    planks = 5
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    pw = n / planks
    pid = np.floor(xs / pw).astype(int)
    fx = (xs % pw) / pw
    warp = fbm(81, beta=2.4, lo=1) * 6
    grain = 0.5 + 0.5 * np.sin((xs / n * 70 + warp + pid * 1.7) * np.pi * 2 / 7 * 3)
    fine = fbm(82, beta=1.0, lo=60)
    tint = _rng(83).random(planks)[pid]
    col = lerp(hexc('#6B4A2E'), hexc('#93693F'), tint * 0.6 + grain * 0.4)
    col = col * (0.86 + 0.2 * fine[..., None])
    gap = 1 - np.clip((np.minimum(fx, 1 - fx) * pw - 2) / 3, 0, 1)
    # plank ends (one butt joint per plank at a random height)
    ends = _rng(84).random(planks)[pid] * n
    endgap = 1 - np.clip((np.abs(((ys - ends) + n / 2) % n - n / 2) - 1.5) / 2.5, 0, 1)
    col = lerp(col, hexc('#2E2014'), np.maximum(gap, endgap))
    return col


def gen_plaster():
    n1 = fbm(91, beta=2.2, lo=2)
    n2 = fbm(92, beta=1.2, lo=30)
    col = lerp(hexc('#CDBC9C'), hexc('#E2D4B6'), n1)
    col = col * (0.9 + 0.12 * n2[..., None])
    col = lerp(col, hexc('#A08C70'), np.clip((fbm(93, beta=2.6, lo=2) - 0.72) * 3, 0, 1) * 0.5)
    return col


def gen_slate_roof():
    n = SIZE
    rows, cols = 8, 6
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    rh = n / rows
    row = np.floor(ys / rh).astype(int)
    cw = n / cols
    xo = xs + (row % 2) * cw / 2
    ci = np.floor(xo / cw).astype(int) % cols
    fy = (ys % rh) / rh
    fx = (xo % cw) / cw
    tid = row * cols + ci
    tint = _rng(101).random(rows * cols)[tid]
    n1 = fbm(102, beta=1.4, lo=20)
    col = lerp(hexc('#454C58'), hexc('#5F6670'), tint)
    col = col * (0.75 + 0.3 * fy[..., None]) * (0.88 + 0.2 * n1[..., None])   # lower edge lit, top shadowed
    side = 1 - np.clip((np.minimum(fx, 1 - fx) * cw - 2) / 3, 0, 1)
    bottom = 1 - np.clip(((1 - fy) * rh - 2) / 4, 0, 1)
    col = lerp(col, hexc('#22262C'), np.maximum(side, bottom))
    return col


GENERATORS = {
    'cobblestone': gen_cobblestone, 'stone-slabs': gen_stone_slabs, 'grass': gen_grass, 'rock': gen_rock,
    'brick': gen_brick, 'sandstone': gen_sandstone, 'brass': gen_brass, 'timber': gen_timber,
    'plaster': gen_plaster, 'slate-roof': gen_slate_roof,
}


def make_standins(force=False):
    os.makedirs(STANDIN_DIR, exist_ok=True)
    for name, fn in GENERATORS.items():
        path = os.path.join(STANDIN_DIR, name + '.png')
        if os.path.exists(path) and not force:
            continue
        save_png(fn(), path)
        print('STANDIN', name)


# ---------------------------------------------------------------- loader and derived maps

def find_texture(name):
    for d in (TEX_DIR, STANDIN_DIR):
        p = os.path.join(d, name + '.png')
        if os.path.exists(p):
            return p
    raise FileNotFoundError(name)


def _load_rgb(path, size):
    img = bpy.data.images.load(path, check_existing=False)
    if img.size[0] != size or img.size[1] != size:
        img.scale(size, size)
    w, h = img.size
    a = np.array(img.pixels[:], np.float32).reshape(h, w, img.channels)[::-1, :, :3]
    bpy.data.images.remove(img)
    return a


def _derive(name, path):
    """Write <name>_mr.png and <name>_n.png next to the cache, keyed on the source file's mtime."""
    os.makedirs(DERIVED_DIR, exist_ok=True)
    stamp = '%d' % int(os.path.getmtime(path))
    tag = os.path.join(DERIVED_DIR, name + '.src')
    mr = os.path.join(DERIVED_DIR, name + '_mr.png')
    nm = os.path.join(DERIVED_DIR, name + '_n.png')
    key = path + '|' + stamp
    if os.path.exists(tag) and open(tag).read() == key and os.path.exists(mr) and os.path.exists(nm):
        return mr, nm
    s = SPEC[name]
    rgb = _load_rgb(path, MAP_SIZE)
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    lum = (lum - lum.min()) / max(lum.max() - lum.min(), 1e-6)
    # metallic-roughness (glTF channel layout: G roughness, B metallic)
    rough = np.clip(s['rough'] + s['spread'] * (0.5 - blur(lum, 1.5)) * 2, 0.04, 1)
    out = np.zeros(rgb.shape, np.float32)
    out[..., 0] = 1.0
    out[..., 1] = rough
    out[..., 2] = s['metal']
    save_png(out, mr, linear=True)
    # normal map from height = luminance (periodic central differences)
    hgt = blur(lum, 1.2)
    k = 3.0 * s['normal']
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * k
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * k
    nx, ny, nz = -dx, dy, np.ones_like(dx)      # row 0 = top: image y points down, flip for OpenGL +Y
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([nx / ln, ny / ln, nz / ln], -1) * 0.5 + 0.5
    save_png(nrm, nm, linear=True)
    open(tag, 'w').write(key)
    return mr, nm


_CAPPED = {}


def _capped(name, path):
    """Painted textures may arrive larger than the web budget: embed a SIZE x SIZE copy instead."""
    if path in _CAPPED:
        return _CAPPED[path]
    _CAPPED[path] = path
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    if w == SIZE and h == SIZE:
        bpy.data.images.remove(img)
        return path
    os.makedirs(DERIVED_DIR, exist_ok=True)
    out = os.path.join(DERIVED_DIR, name + '_c.png')
    img.scale(SIZE, SIZE)
    img.filepath_raw = out
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    print('TEXTURE_CAPPED %s %dx%d -> %d' % (name, w, h, SIZE))
    _CAPPED[path] = out
    return out


def _img(path, non_color=False):
    img = bpy.data.images.load(path, check_existing=True)
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    return img


_MATS = {}


def tex_mat(name, tint=None, label=None):
    """Principled material fed by the named texture slot. tint multiplies the base colour
    (exported as glTF baseColorFactor). Returns (material, tile metres)."""
    key = (name, tint, label)
    if key in _MATS:
        return _MATS[key]
    path = find_texture(name)
    USED[name] = path
    mr, nm = _derive(name, path)
    path = _capped(name, path)
    m = bpy.data.materials.new(label or ('t_' + name))
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = _img(path)
    tc.location = (-700, 300)
    if tint:
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[7].default_value = (*tint, 1.0)
        nt.links.new(tc.outputs['Color'], mix.inputs[6])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
    else:
        nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
    tm = nt.nodes.new('ShaderNodeTexImage')
    tm.image = _img(mr, True)
    tm.location = (-700, 0)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = _img(nm, True)
    tn.location = (-700, -300)
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = 1.0
    nt.links.new(tn.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    _MATS[key] = (m, SPEC[name]['tile'])
    return _MATS[key]


# ---------------------------------------------------------------- water ripple normal map (not a slot)

def ripple_normal(size=512):
    """Tileable small-wave normal map for the sea (procedural; painted textures do not replace it).
    Height = a few periodic directional waves with integer frequencies plus fine noise."""
    os.makedirs(DERIVED_DIR, exist_ok=True)
    path = os.path.join(DERIVED_DIR, 'water_ripple_n.png')
    if os.path.exists(path):
        return path
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32) / size
    warp = (fbm(201, beta=2.4, n=size, lo=1, hi=6) - 0.5) * 0.35
    h = np.zeros((size, size), np.float32)
    for (kx, ky, a) in ((3, 1, 1.0), (-2, 4, 0.7), (5, -3, 0.5), (1, 7, 0.35), (-7, -2, 0.3), (9, 5, 0.2)):
        h += a * np.sin(2 * np.pi * (kx * (xs + warp) + ky * (ys - warp)))
    h = h / 3.0 + (fbm(202, beta=1.6, n=size, lo=10, hi=80) - 0.5) * 0.8
    k = 2.2
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    nx, ny, nz = -dx, dy, np.ones_like(dx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    save_png(np.stack([nx / ln, ny / ln, nz / ln], -1) * 0.5 + 0.5, path, linear=True)
    return path


def water_mat(normal_strength=0.55, rough=0.12):
    """Sea material: base colour from the mesh colour attribute (shore gradient and foam band, exported as
    glTF COLOR_0) and the ripple normal map. Returns (material, None) like plain()."""
    m = bpy.data.materials.new('water')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor')
    ca.layer_name = 'Col'
    nt.links.new(ca.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = 0.0
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = _img(ripple_normal(), True)
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = normal_strength
    nt.links.new(tn.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    return m


# ---------------------------------------------------------------- web texture files (module export)

WEB_COLOR_Q = 88          # libwebp quality of the colour maps
WEB_MAP_Q = 92            # normal and metallic-roughness maps: higher, they suffer more from block artefacts
WEB_MAX_BYTES = 4_500_000  # all 40 files together (design 6.2)


def _srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


_AVG = {}


def slot_average(name):
    """Mean surface colour of a slot (linear RGB): the flat fallback colour of slot:<name> materials."""
    if name not in _AVG:
        rgb = _load_rgb(find_texture(name), 128)
        _AVG[name] = tuple(float(v) for v in _srgb_to_linear(np.clip(rgb, 0, 1)).reshape(-1, 3).mean(0))
    return _AVG[name]


def write_web_textures(out_dir, ffmpeg):
    """Write the 4 WebP files of every slot into out_dir/materials. Returns {file name: bytes}."""
    mdir = os.path.join(out_dir, 'materials')
    os.makedirs(mdir, exist_ok=True)
    sizes = {}

    def webp(src, dst, q, scale=None):
        vf = ['-vf', 'scale=%d:%d:flags=lanczos' % (scale, scale)] if scale else []
        subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', src, *vf, '-c:v', 'libwebp', '-quality', str(q),
                        '-compression_level', '6', '-preset', 'none', os.path.join(mdir, dst)], check=True)
        sizes[dst] = os.path.getsize(os.path.join(mdir, dst))

    for name in SPEC:
        src = find_texture(name)
        USED[name] = src
        mr, nm = _derive(name, src)
        col = _capped(name, src)
        webp(col, name + '.webp', WEB_COLOR_Q)
        webp(col, name + '@512.webp', WEB_COLOR_Q, scale=MAP_SIZE)
        webp(nm, name + '_n.webp', WEB_MAP_Q)
        webp(mr, name + '_mr.webp', WEB_MAP_Q)
    total = sum(sizes.values())
    print('WEB_TEXTURES %d files, %d bytes' % (len(sizes), total))
    if total > WEB_MAX_BYTES:
        raise RuntimeError('textures are %d bytes in total, budget %d' % (total, WEB_MAX_BYTES))
    return sizes
