"""Cascade sluices with riffles and a stone-lined settling pool."""
import math
from mathutils import Vector


def beam(a, b, width, material='timber'):
    a, b = Vector(a), Vector(b)
    axis = b-a
    rotation = Vector((0,0,1)).rotation_difference(axis.normalized()).to_euler()
    return C.box(tuple((a+b)/2), (width,width,axis.length), material,G,rot=tuple(rotation))


def post_lamp(api,x,y):
    beam((x,y,0),(x,y,1.52),.12)
    beam((x-.12,y,1.47),(x+.35,y,1.47),.10)
    C.box((x+.24,y,1.29),(.18,.17,.24),'lamp',G)
    C.box((x+.24,y,1.14),(.23,.23,.05),'timber_dark',G)
    api.glow('lantern',x+.24,1.29,-y)

G = 'gold'


def water(obj):
    paint(obj,lambda x,y: (.24,.65+.10*math.sin(5*x+y),.74))
    return obj


def build(site,api):
    api.tint('gravel','sandstone',(.82,.52,.18))
    api.tint('foam','plaster',(.83,.94,.98))
    ripples=[]
    for level in range(4):
        x=-1.23+level*1.30
        z=.45+level*.36
        y=1.07
        for dy in (-.43,.43):
            C.box((x,y+dy,z+.04),(1.39,.10,.26),'timber',G)
            for dx in (-.50,.50):
                beam((x+dx,y+dy,0),(x+dx,y+dy,z),.12)
            beam((x-.50,y+dy,.02),(x+.50,y+dy,z-.10),.09)
        C.box((x,y,z-.10),(1.4,.89,.12),'timber_dark',G)
        water(C.box((x,y,z),(1.31,.78,.035),'water',G))
        water(C.box((x-.64,y,z-.17),(.046,.72,.36),'water',G))
        for dx in (-.47,-.22,.03,.28,.53):
            C.box((x+dx,y,z+.016),(.046,.79,.039),'timber_dark',G)
        for dx in (0,.50):
            ripples.append(C.box((x+dx,y,z+.034),(.035,.64,.012),'foam',G))
        for lip in (-.54,.54):
            C.box((x+lip,y,z+.09),(.25,.96,.09),'timber',G)
    api.mover('ripples',ripples,'loop',(0,0,0),(-.50,0,0),1.6)
    pool=(-2.40,1)
    water(C.cyl((*pool,.07),.83,.07,'water',G,verts=32))
    for i in range(20):
        a=i*math.tau/20
        chunk(pool[0]+.84*math.cos(a),pool[1]+.83*math.sin(a),.16+.035*math.cos(3*a),'rock',47+i)
    for i in range(16):
        x=-1.9+.95*math.sin(i*1.8)
        y=-.27+.32*math.cos(i*2.4)
        chunk(x,y,.13+.07*math.sin(i)**2,'gravel',68+i)
    for i in range(4):
        x=.12+i*.41
        y=-.46+.12*math.sin(i*3)
        C.cyl((x,y,.14),.15,.12,'brass',G,verts=16,r_top=.25,caps=False)
        C.cyl((x,y,.085),.15,.02,'brass',G,verts=16)
    for dx in (-.34,.34):
        beam((2.48+dx,-.78,.06),(2.48+dx,-.14,.47),.10)
    C.box((2.48,-.38,.46),(.89,.70,.10),'timber',G)
    for dx in (-.44,.44):
        C.box((2.48+dx,-.38,.56),(.07,.72,.23),'timber_dark',G)
    post_lamp(api,-3,-.49)
    post_lamp(api,1.60,1.92)
    # Return wheel at the first drop, with paddles under the spillway.
    hub=(-1.68,.48,.53)
    for dy in (-.14,.14):
        C.torus((hub[0],hub[1]+dy,hub[2]),.50,.052,'timber_dark',G,rot=(math.pi/2,0,0))
    for j in range(10):
        a=j*math.tau/10
        px=hub[0]+.48*math.cos(a)
        pz=hub[2]+.48*math.sin(a)
        beam(hub,(px,hub[1],pz),.052)
        C.box((px,hub[1],pz),(.20,.39,.05),'timber',G,rot=(0,-a,0))
    for j in range(7):
        a=j*math.tau/7
        chunk(-2.02+.35*math.cos(a),-.46+.19*math.sin(a),.085,'brass',177+j)
    # A coopered pail and a prospector's pick mark the panning bench.
    for px, py in ((1.28,-.38),(1.65,-.35)):
        C.cyl((px,py,.20),.14,.35,'timber',G,verts=12,r_top=.18,caps=False)
        C.torus((px,py,.32),.169,.018,'brass',G,maj=12,mn=5)
        C.torus((px,py,.38),.15,.019,'timber_dark',G,rot=(math.pi/2,0,0),maj=16,mn=5)
    beam((2.10,-.64,.05),(2.27,-.50,.86),.052)
    beam((2.06,-.50,.81),(2.27,-.50,.86),.053,'brass')
    beam((2.27,-.50,.86),(2.50,-.50,.76),.053,'brass')
    api.crates(-2.77,1.24)
