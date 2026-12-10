"""Mine modules of the mining island: one file per mine, mines/<id>.py, built by

  blender -b --python art/blender/mining/build.py -- --mine <id> --out DIR

build.py runs the module with these names already defined (it is not imported: build.py is Blender's main script):

  C        the home island recipe (art/blender/island_c/build.py): C.box, C.cyl, C.sphere, C.torus, C.mesh, C.sweep,
           C.lumpy, C.cut_below, C.smoothstep, C.M (material keys). Every part a module builds goes through these.
  heap(x, y, r, mkey, seed, h=0.62)          a lumpy heap on the ground
  chunk(x, y, r, mkey, seed, z=0.0)          a loose lump lying at height z
  ladder(x0, y0, x1, y1, z1)                 a ladder from the ground at (x0, y0) up to z1 at (x1, y1)
  tool(x, y, yaw, 'pick' | 'shovel')         a tool leaning on a rack
  paint(o, tint_at)                          after the material tints are written, tint_at(x, y) -> (r, g, b)
                                             per vertex of part o (linear colour, Blender x, y)
  empty(name, x, y, z=0.0)                   an empty node (not needed by the contract below)

These helpers take BLENDER axes: x right, y away from the camera, z up. The material key (`mkey`) is one of C.M:
make_materials() of the home recipe, the iron keys of build.py add_materials(), or one made with api.tint. A part
group name (the `group` argument of C.box and friends) is only a label; any string works.

A module defines build(site, api). `site` is its entry of apps/web/src/mining/layout.json (r, yards, ...). A test
mine (id starting with _) is no site of the layout and defines SITE, a dict with r and yards, instead.

`api` takes points in THREE.JS site axes: x right, y up, z toward the camera (Blender (x, y, z) is three.js
(x, z, -y)). What it registers:

  api.static(parts)                          parts that never move or hide (a part given to nothing is static too)
  api.mover(name, parts, kind, a, b, period, phase=0, angle=None, shadow=False)
                                             one moving node; kind slide | loop | spin | sway (apps/web/src/mining/
                                             manifest.ts MineMotion); the parts are built where the node rests
  api.state(name, parts, when)               one node shown only while `when` matches: lab, trip, trip:<option>,
                                             each with an optional leading !
  api.glow(kind, x, y, z, when=None)         lantern | fire
  api.vapour(kind, x, y, z, r, h, when=None) cold (falls h) | hot (rises h)
  api.crates(x, z)                           where the crates of a finished trip stand (flat, outside the yards)
  api.tint(key, slot, rgb)                   a new material key on one of the 10 texture slots

The static parts join into one node named <id>; each mover and each state name joins into one node of that name.
One material per mover and per state keeps a mine inside 10 draw calls.
"""
