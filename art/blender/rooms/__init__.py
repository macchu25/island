"""Room art recipes (backdrops, phone bands, stall keepers, UI props). One module per room.

Run through art/blender/rooms.py:  blender -b -P art/blender/rooms.py -- market [--only keepers|props]
(backdrop and band only with --backdrop: the shipped ones are painted; see rooms/README.md).
Each room module defines PARTS: an ordered dict of part name -> function(draft) that renders and encodes it.
"""
ROOMS = ['market']
