"""A steel gas tree feeds three tethered lifting bags and a pressure bottle rack."""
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

G='well'


def bottle(x,y,mat):
    parts=[C.cyl((x,y,.57),.16,1.05,mat,G),
           C.sphere((x,y,1.09),.16,mat,G,scale=(1,1,.76)),
           C.cyl((x,y,1.24),.055,.15,mat,G)]
    return parts


def build(site,api):
    api.tint('well_steel','brass',(.30,.54,.68))
    api.tint('well_curb','rock',(.63,.59,.50))
    api.tint('well_fabric','plaster',(.85,.8,.72))
    x,y=-.58,.91
    C.cyl((x,y,.13),.83,.26,'well_curb',G,verts=14)
    C.cyl((x,y,.77),.32,1.09,'well_steel',G)
    for z in (.34,.62,.98,1.24):
        C.cyl((x,y,z),.46,.11,'well_steel',G,verts=16)
        for j in range(8):
            a=j*math.tau/8
            C.cyl((x+.38*math.cos(a),y+.38*math.sin(a),z+.072),.035,.06,'brass',G,verts=6)
    for dx in (-.63,.63):
        beam((x,y,.91),(x+dx,y,.91),.21,'well_steel')
        C.torus((x+dx,y,.91),.23,.038,'brass',G,rot=(0,math.pi/2,0))
    C.cyl((x,y-.33,1.36),.20,.095,'brass',G,rot=(math.pi/2,0,0))
    beam((x,y-.39,1.35),(x+.08,y-.39,1.46),.024,'timber_dark')
    beam((x,y,.45),(1.86,y,.45),.18,'well_steel')
    for px in (.43,1.33,1.84):
        beam((px,y,0),(px,y,.43),.14)
    beam((1.65,.32,.68),(1.65,1.88,.68),.16,'well_steel')
    for index,(cx,cy,z,period,col) in enumerate(((.90,.30,2.85,4.3,(.73,.36,.26)),(1.97,1.01,3.67,5.1,(.30,.62,.67)),(.95,2.05,3.28,3.7,(.85,.66,.31)))):
        tie=(1.63,cy,.68)
        string=beam(tie,(cx,cy,z-.51),.024,'well_fabric')
        paint(string,lambda x,y:(.35,.29,.24))
        bag=C.sphere((cx,cy,z),.57,'well_fabric',G,segs=24,rings=14,scale=(.92,.91,1.23))
        def stripe(x,y,c=col,px=cx,py=cy):
            k=.86+.14*math.cos(10*math.atan2(y-py,x-px))
            return tuple(k*s for s in c)
        paint(bag,stripe)
        knot=C.cyl((cx,cy,z-.62),.07,.13,'well_fabric',G)
        api.mover('balloon-'+'abc'[index],[string,bag,knot],'sway',(1.63,.68,-cy),(1.63,.68,1-cy),period,angle=.10+.02*index)
    tanks=[]
    for j in range(5):
        tanks+=bottle(-2.45+.38*j,-.56,'well_steel')
    tanks.append(beam((-2.48,-.56,1.33),(-.88,-.56,1.33),.067,'well_steel'))
    tanks.append(C.box((-1.69,-.56,.10),(1.98,.50,.15),'well_steel',G))
    api.state('tanks',tanks,'lab')
    for px in (2.18,2.54):
        bottle(px,-.50,'well_steel')
    C.box((2.36,-.5,.13),(.86,.62,.13),'timber',G)
    post_lamp(api,-2.69,.29)
    post_lamp(api,2.40,.36)
    # Windsock above the delivery cart and a rope coil beside its wheels.
    beam((2.64,.68,0),(2.64,.68,2.36),.075)
    for j in range(5):
        C.cyl((2.63-.15*j,.68,2.32-.045*j),.16-.019*j,.18,'well_fabric' if j%2 else 'well_steel',G,
              verts=12,r_top=.144-.019*j,rot=(0,-1.28,0))
    for px in (1.94,2.78):
        C.torus((px,-.48,.19),.15,.044,'well_steel',G,rot=(0,math.pi/2,0))
    for j in range(3):
        C.torus((-.38,-.18,.068+j*.048),.24,.032,'timber',G)
    # Spare handwheel and open-ended spanner on the service bench.
    C.box((-.45,-.68,.33),(1.12,.38,.07),'timber',G)
    for px in (-.88,-.02):
        beam((px,-.68,0),(px,-.68,.32),.10)
    C.torus((-.75,-.67,.39),.16,.029,'well_steel',G,maj=16,mn=6)
    beam((-.90,-.67,.39),(-.60,-.67,.39),.036,'well_steel')
    beam((-.44,-.72,.39),(-.06,-.66,.39),.051,'brass')
    for dy in (-.062,.062):
        beam((-.06,-.66,.39),(.015,-.66+dy,.39),.037,'brass')
    api.crates(-1.65,-2.52)
