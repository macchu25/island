"""Wind-rippled dunes, a rope scraper and an ascending sand conveyor."""
import math
from mathutils import Vector

G = 'sand'


def box(loc, size, material='timber', yaw=0):
    return C.box(loc, size, material, G, rot=(0, 0, yaw))


def beam(a, b, width, depth=None, material='timber'):
    a, b = Vector(a), Vector(b)
    v = b - a
    rotation = Vector((0, 0, 1)).rotation_difference(v.normalized()).to_euler()
    return C.box(tuple((a + b) / 2), (width, depth or width, v.length), material, G, rot=tuple(rotation))


def dune(cx, cy, rx, ry, height, seed, material):
    # Polar rings taper below grade. Offsetting their centres puts the crest downwind.
    vertices, faces = [(cx + rx * .18, cy, height)], []
    spokes = 56
    for j in range(1, 19):
        u = j / 18
        for i in range(spokes):
            t = math.tau * i / spokes
            edge = 1 + .06 * math.sin(3*t + seed) + .04 * math.cos(7*t - seed)
            x = cx + rx * (.18 * (1-u) + u * edge * math.cos(t))
            y = cy + ry * u * edge * math.sin(t)
            ripple = .035 * math.sin(30*y + 3*math.sin(x + seed)) * math.sin(math.pi*u)
            z = height * (1-u**1.35) + ripple - .045*u
            vertices.append((x, y, z))
            n = 1 + (j-1)*spokes + i
            m = 1 + (j-1)*spokes + (i+1)%spokes
            faces.append((0,n,m) if j == 1 else (n-spokes,n,m,m-spokes))
    o = C.mesh('wind sand', vertices, faces, material, G, smooth=True)
    def tint(x, y):
        k = .86 + .1*math.sin(29*y+3*math.sin(x+seed)) + .035*math.cos(4*x-y)
        return (1, .99, .96) if material == 'fine' else (k, k*.88, k*.65)
    paint(o, tint)


def build(site, api):
    api.tint('dune', 'sandstone', (.96,.87,.66))
    api.tint('fine', 'plaster', (1,.98,.92))
    api.tint('belt', 'timber', (.19,.16,.15))
    dune(-1.45, 2.28, 1.58, 1.05, .84, 2, 'dune')
    dune(.55, 3.07, 1.56, .69, .57, 5, 'dune')
    dune(2.94, 1.26, 1.02, .90, 1.30, 1, 'fine')

    # A pair of trestles under each stringer and cleats on the belt.
    x = 2.1
    for dx in (-.38,.38):
        beam((x+dx,-1.27,.26),(x+dx,1.72,1.46),.12,.16)
        for y,z in ((-.94,.38),(.15,.82),(1.24,1.25)):
            beam((x+dx,y,0),(x+dx,y,z),.12)
        beam((x+dx,-.94,.08),(x+dx,.15,.78),.075)
    beam((x,-1.28,.31),(x,1.72,1.51),.65,.075,'belt')
    load = []
    for i in range(6):
        y = -1.20 + .48*i
        h = .405 + .4*(y+1.2)
        load.append(C.sphere((x,y,h),.16,'fine',G,segs=9,rings=5,scale=(1.35,.8,.58)))
    api.mover('belt-load',load,'loop',(x,.405,1.2),(x,.597,.72),2.4)
    for y,z in ((-1.21,.54),(1.52,1.65)):
        for dx in (-.38,.38):
            box((x+dx,y,z),(.085,.68,.39))
        box((x,y,z+.21),(.83,.70,.09),'timber_dark')

    # Twin uprights carry the pulley drum and toothed scraper bucket.
    for dx in (-.52,.52):
        beam((-2.26+dx,-.40,0),(-2.26+dx,.1,1.37),.13)
        beam((-2.26+dx,.77,0),(-2.26+dx,.1,1.37),.13)
    beam((-2.94,.1,1.32),(-1.58,.1,1.32),.16)
    C.cyl((-2.26,.1,1.17),.19,.50,'brass',G,rot=(0,math.pi/2,0))
    beam((-2.26,-.02,1.19),(-2.19,-1.16,.25),.045,material='belt')
    box((-2.19,-1.16,.18),(.72,.43,.25),'timber_dark')
    for i in range(6):
        box((-2.49+i*.12,-1.43,.1),(.058,.21,.09),'brass')

    for i,(px,py) in enumerate(((-3.48,.43),(-3.34,.87),(-3.13,1.26),(-.87,-.52),(-.49,-.46),(.03,-.57))):
        C.sphere((px,py,.21),.24,'dune',G,segs=12,rings=8,scale=(.78,1.1,.92),rot=(0,.12,i*.63))
        C.torus((px+.02,py,.38),.067,.017,'belt',G,maj=10,mn=4)
    for i in range(3):
        px,py = .54+i*.27,-.88+i*.17
        beam((px,py,.15),(px+.12,py+.34,.86),.045)
        box((px,py,.12),(.20,.08,.22),'brass',i*.17)
    for px,py in ((-3.3,-.71),(.99,1.39)):
        beam((px,py,0),(px,py,1.48),.11)
        box((px+.11,py,1.45),(.36,.10,.09))
        box((px+.23,py,1.25),(.15,.15,.23),'lamp')
        box((px+.23,py,1.10),(.20,.20,.05),'timber_dark')
        api.glow('lantern',px+.23,1.25,-py)
    # Two framed sorting sieves sit beside the sacks.
    for px, py, yaw in ((-.85,.28,.26),(-.18,.18,-.13)):
        for dx in (-.23,.23):
            box((px+dx*math.cos(yaw),py+dx*math.sin(yaw),.19),(.045,.56,.15),'timber',yaw)
        for j in range(8):
            dy=(j-3.5)*.073
            box((px-dy*math.sin(yaw),py+dy*math.cos(yaw),.17),(.48,.022,.025),'brass',yaw)
    # The weighing gallery shelters the sorting tables under a striped sail.
    api.tint('sail', 'plaster', (.82,.36,.13))
    for px in (-1.25,.51):
        for py in (-.16,1.10):
            beam((px,py,.02),(px,py,1.62),.105)
            beam((px,py,1.20),(px+.23,py,1.57),.075)
        beam((px,-.24,1.62),(px,.47,2.01),.095)
        beam((px,.47,2.01),(px,1.18,1.62),.095)
    for i in range(9):
        left=-1.40+i*.23
        vertices=[]
        faces=[]
        for j in range(9):
            y=-.28+j*.19
            z=1.58+.44*(1-abs(j-4)/4)-.055*math.sin(j*math.pi/4)**2
            vertices.extend([(left,y,z),(left+.23,y,z-.014)])
            if j:
                k=2*j
                faces.append((k-2,k-1,k+1,k))
        C.mesh('sewn canvas',vertices,faces,'sail' if i%3 else 'fine',G,smooth=True)
    for px in (-2.63,-1.89):
        C.torus((px,.1,1.17),.44,.053,'brass',G,rot=(0,math.pi/2,0))
        for i in range(4):
            dy=.43*math.cos(i*math.pi/4)
            dz=.43*math.sin(i*math.pi/4)
            beam((px,.1-dy,1.17-dz),(px,.1+dy,1.17+dz),.043,material='brass')
    beam((2.12,1.66,1.54),(2.96,1.28,1.32),.36,.065)
    api.crates(-2.76,2.03)
