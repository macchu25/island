"""Test mine (never shipped: pack.mjs refuses an id starting with _ in the game's assets): one mover of each kind,
two state parts, glows and a vapour, in about 160 triangles. Built only into a temporary directory, to prove the
contract of mines/__init__.py from Blender through the pack to the game's manifest parser
(apps/web/test/fixtures/mine-demo-manifest.json).

C, paint: given by build.py (mines/__init__.py). C.box and friends take Blender axes; api points take three.js axes.
"""
# Not a site of layout.json: the well's size and yard.
SITE = dict(r=4.0, yards=dict(main=dict(x=0.0, z=2.2)))


def build(site, api):  # noqa: ARG001 (site: the contract gives it; the demo needs no number of it)
    api.tint('demo_red', 'rock', (0.8, 0.31, 0.18))
    slab = C.box((0.0, 1.5, 0.05), (3.0, 1.2, 0.1), 'demo_red', 'demo')
    paint(slab, lambda x, y: (0.6 + 0.1 * x, 0.3, 0.2))
    C.box((2.6, 0.5, 0.8), (0.12, 0.12, 1.6), 'timber', 'demo')
    C.box((2.6, 0.5, 1.7), (0.2, 0.2, 0.25), 'lamp', 'demo')
    api.glow('lantern', 2.6, 1.7, -0.5)
    api.glow('lantern', -2.6, 1.2, -1.0, when='trip:deep')

    # slide: a sled on the left, from behind the slab toward the camera; its blob shadow follows it
    sled = C.box((-2.6, 1.0, 0.2), (0.6, 0.8, 0.4), 'timber', 'demo')
    api.mover('sled', [sled], 'slide', (-2.6, 0.0, -1.0), (-2.6, 0.0, 0.6), 9, shadow=True)
    # loop: two lumps one repeat (0.5) apart, moving right along the back
    belt = [C.box((x, 2.2, 0.3), (0.2, 0.3, 0.1), 'iron', 'demo') for x in (-0.5, 0.0)]
    api.mover('belt', belt, 'loop', (0.0, 0.3, -2.2), (0.5, 0.3, -2.2), 2.4)
    # spin: two crossed blades on a hub, about the up axis through (1.2, -2.6)
    rotor = [C.box((1.2, 2.6, 1.3), (1.0, 0.1, 0.04), 'timber', 'demo'),
             C.box((1.2, 2.6, 1.3), (0.1, 1.0, 0.04), 'timber', 'demo'),
             C.cyl((1.2, 2.6, 1.3), 0.08, 0.12, 'timber', 'demo', verts=8)]
    api.mover('rotor', rotor, 'spin', (1.2, 0.8, -2.6), (1.2, 1.8, -2.6), 7)
    # sway: a weight hanging from a bar along x at height 1.3
    bob = C.box((-1.2, 2.6, 1.0), (0.15, 0.15, 0.6), 'brass', 'demo')
    api.mover('bob', [bob], 'sway', (-1.5, 1.3, -2.6), (-0.9, 1.3, -2.6), 3.1, phase=0.25, angle=0.3)

    # states: a dry crust while a trip is on, brine otherwise, in the same pan
    api.state('dry', [C.box((2.6, 2.0, 0.06), (0.8, 0.8, 0.12), 'sand', 'demo')], 'trip')
    api.state('wet', [C.box((2.6, 2.0, 0.05), (0.8, 0.8, 0.1), 'water', 'demo')], '!trip')

    api.vapour('cold', 2.6, 0.3, -2.0, 0.4, 1.0)
    api.crates(0.0, -0.4)
