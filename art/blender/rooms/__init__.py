"""Room art recipes (backdrops, phone bands, stall keepers, UI props). One module per room.

Run through art/blender/rooms.py:  blender -b -P art/blender/rooms.py -- market [--only backdrop|band|keepers|props]
Each room module defines PARTS: an ordered dict of part name -> function(draft) that renders and encodes it.
"""
ROOMS = ['market']
