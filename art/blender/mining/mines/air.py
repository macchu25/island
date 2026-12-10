"""Paired distillation columns with a helical condenser and frost sleeves."""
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

G='air'


def build(site,api):
    api.tint('enamel','plaster',(.84,.92,.94))
    api.tint('ice','plaster',(.63,.91,1))
    api.tint('air_base','stone-slabs',(.64,.68,.68))
    x,y=-.67,1.04
    for cx,cy,r,h,mat in ((x,y,.61,5.85,'brass'),(1.11,1.62,.42,3.88,'enamel')):
        C.cyl((cx,cy,.18),r+.27,.36,'air_base',G)
        C.cyl((cx,cy,h/2+.18),r,h-.20,mat,G,verts=32)
        C.sphere((cx,cy,h+.06),r,mat,G,segs=32,rings=10,scale=(1,1,.64))
        for j in range(7):
            C.torus((cx,cy,.55+j*(h-.72)/6),r+.012,.045,'brass',G)
    C.cyl((x,y,6.32),.09,.42,'brass',G,r_top=.024)
    # Sweep a circular pipe along the helix. The radial vector is perpendicular
    # to its tangent, so the rings meet without twisting at the turn boundaries.
    def coil(first, last, radius, material):
        vertices, faces = [], []
        sides = 8
        for station in range(first, last+1):
            angle = station*math.tau/24
            radial = Vector((math.cos(angle), math.sin(angle), 0))
            tangent = Vector((-.735*math.sin(angle), .735*math.cos(angle), .043*24/math.tau)).normalized()
            normal = tangent.cross(radial)
            center = Vector((x,y,.40+station*.043)) + .735*radial
            for k in range(sides):
                phi = k*math.tau/sides
                vertices.append(tuple(center+radius*(math.cos(phi)*radial+math.sin(phi)*normal)))
                if station > first:
                    a = (station-first)*sides+k
                    b = (station-first)*sides+(k+1)%sides
                    faces.append((a-sides,b-sides,b,a))
        return C.mesh('wound pipe',vertices,faces,material,G,smooth=True)
    coil(0,120,.078,'brass')
    frost = [coil(i,i+13,.095,'ice') for i in range(0,120,24)]
    C.cyl((x,y,3.90),1.10,.11,'brass',G,verts=32)
    for i in range(16):
        a=i*math.tau/16
        cx,cy=x+1.04*math.cos(a),y+1.04*math.sin(a)
        beam((cx,cy,3.94),(cx,cy,4.42),.045,'brass')
        frost.append(C.cyl((cx,cy,3.75),.012,.31,'ice',G,r_top=.064))
    C.torus((x,y,4.42),1.04,.037,'brass',G,maj=32)
    api.state('frost',frost,'lab')
    for dx in (-.20,.20):
        beam((x+dx,y-.98,0),(x+dx,y-.98,3.94),.055,'brass')
    for j in range(14):
        beam((x-.20,y-.98,.18+j*.28),(x+.20,y-.98,.18+j*.28),.04,'brass')
    for j in range(3):
        cx=1.04+j*.42
        C.cyl((cx,-.32,.65),.18,1.2,'enamel',G)
        C.sphere((cx,-.32,1.25),.18,'enamel',G,scale=(1,1,.65))
        C.cyl((cx,-.32,1.42),.05,.18,'brass',G)
    wheel=C.torus((1.1,.58,1.16),.34,.048,'brass',G,rot=(math.pi/2,0,0))
    spokes=[beam((1.1-.32,.58,1.16),(1.1+.32,.58,1.16),.05,'brass'),beam((1.1,.58,.84),(1.1,.58,1.48),.05,'brass')]
    api.mover('wheel',[wheel,*spokes],'spin',(1.1,1.16,-.58),(1.1,1.16,.42),12)
    for cx,h,cz,when in ((x-.54,.45,-y,None),(x+.88,3.78,-y,None),(1.13,3.9,-1.62,'lab'),(x,5.65,-y,'lab')):
        api.vapour('cold',cx,h,cz,.5,1.6,when=when)
    post_lamp(api,-2.31,-.49)
    post_lamp(api,2.22,1.09)
    # The insulated transfer line arches between the two heads.
    pipe=[(x,y,5.65),(x,1.77,5.65),(.18,1.77,5.65),(.87,1.77,5.06),(1.11,1.77,4.12)]
    for a,b in zip(pipe,pipe[1:]):
        beam(a,b,.19,'enamel')
    for j in range(4):
        C.torus((2.15,.08,.06+j*.064),.32,.036,'brass',G)
    for z in (.3,.85):
        C.box((1.45,-.54,z),(1.26,.08,.09),'timber',G)
    for px in (.88,2.03):
        beam((px,-.54,0),(px,-.54,1.02),.08)
    # The gauge faces the operator at the base of the white column.
    C.cyl((1.09,1.13,1.90),.23,.12,'brass',G,rot=(math.pi/2,0,0))
    C.cyl((1.09,1.060,1.90),.193,.022,'enamel',G,rot=(math.pi/2,0,0))
    for i in range(7):
        theta=(i-3)*.39
        gx=1.09+.155*math.sin(theta)
        gz=1.90+.155*math.cos(theta)
        beam((gx,1.044,gz),(gx+.023*math.sin(theta),1.044,gz+.023*math.cos(theta)),.018,'brass')
    beam((1.09,1.034,1.90),(1.18,1.034,2.00),.023,'brass')
    api.crates(-2.76,1.16)
