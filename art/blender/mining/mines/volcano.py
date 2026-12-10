"""A fluted basalt caldera with sulphur seams, fumaroles and a collector's sled."""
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

G='volcano'


def build(site,api):
    api.tint('sulphur','sandstone',(.98,.79,.13))
    vertices,faces=[],[]
    steps=72
    def point(t,a):
        ripple=.06*math.sin(9*a+.7*t)+.035*math.sin(17*a-2*t)
        radius=(3.90*(1-t)**1.30+.62*t)*(1+ripple)
        return (radius*math.cos(a)+.18*t,1.49+radius*math.sin(a),7.47*t+.16*t*math.sin(7*a)-.04)
    for j in range(26):
        for i in range(steps):
            a=math.tau*i/steps
            t=min(j,24)/24
            x,y,z=point(t,a)
            if j==25:
                x=.18+(x-.18)*.72
                y=1.49+(y-1.49)*.72
                z=6.59
            vertices.append((x,y,z))
            if j:
                k=j*steps+i
                n=j*steps+(i+1)%steps
                faces.append((k-steps,n-steps,n,k))
    cone=C.mesh('gullied shield',vertices,faces,'rock',G,smooth=False)
    def mineral(x,y):
        r=math.hypot(x-.18,y-1.49)
        a=math.atan2(y-1.49,x-.18)
        if r<.73 or (r<2.7 and abs(math.sin(a*3.0+.21*r))<.052):
            return (.91,.65,.075)
        k=.13+.08*math.sin(8*a+r)**2+.06*math.cos(6*r+a)**2
        return (k*1.03,k*.87,k*.90)
    paint(cone,mineral)
    C.cyl((.18,1.49,6.60),.48,.06,'fire',G,verts=32)
    for i in range(3):
        a=i*math.tau/3
        api.glow('fire',.18+.22*math.cos(a),6.78,-1.49+.22*math.sin(a))
    api.vapour('hot',.18,7.35,-1.49,.90,2.6)
    # Two exposed seams follow the rock surface from the vents toward the scree.
    for bearing in (-1.03,-2.19):
        seam, quads = [], []
        for j in range(19):
            t=.12+.17*j/18
            angle=bearing+.038*math.sin(j*.83)
            half_width=.012+.012*math.sin(math.pi*j/18)
            for edge in (-1,1):
                a=angle+edge*half_width
                px,py,pz=point(t,a)
                seam.append((px+.045*math.cos(a),py+.045*math.sin(a),pz+.015))
            if j:
                k=j*2
                quads.append((k-2,k-1,k+1,k))
        C.mesh('incandescent fissure',seam,quads,'fire',G,smooth=False)
    for a in (-1.03,-2.19):
        x,y,z=point(.29,a)
        for j in range(7):
            angle=j*math.tau/7
            chunk(x+.20*math.cos(angle),y+.20*math.sin(angle),.13,'sulphur',31+j,z=z-.04)
        C.cyl((x,y,z+.07),.16,.06,'fire',G)
        api.glow('fire',x,z+.17,-y)
        api.vapour('hot',x,z+.19,-y,.31,1.23)
    for i in range(27):
        a=-2.88+i*.098
        x,y,_=point(0,a)
        if abs(x)<2.05 and y< -2.06:
            continue
        chunk(x,y,.16+.08*math.sin(i)**2,'sulphur' if i%5==0 else 'rock',103+i)
    for j in range(15):
        a=math.tau*j/15
        chunk(-3.44+.62*math.cos(a),-1.66+.42*math.sin(a),.15,'rock',77+j)
    for dx in (-.27,.27):
        beam((3.12+dx,-2.32,.10),(3.12+dx,-.97,.10),.12)
    for j in range(8):
        C.box((3.12,-2.18+.14*j,.21),(.83,.125,.12),'timber',G)
    for j in range(5):
        chunk(3.07+.16*math.sin(j*2),-1.62+.24*math.cos(j),.15,'sulphur',44+j,z=.28)
    post_lamp(api,-3.38,-2.48)
    post_lamp(api,3.71,-2.05)
    # Sulphur chimneys flank the summit and broken basalt ribs line its gullies.
    for i in range(12):
        a=i*math.tau/12+.12
        t=.54+.25*(.5+.5*math.sin(i*2.7))
        x,y,z=point(t,a)
        chunk(x,y,.24+.10*math.cos(a)**2,'rock',201+i,z=z-.08)
    for j in range(16):
        a=j*math.tau/16
        x,y,z=point(1,a)
        chunk(x,y,.13+.04*math.cos(3*a),'sulphur',253+j,z=z-.06)
    for x,y in ((-3.13,-1.93),(2.57,-1.94)):
        C.cyl((x,y,.24),.18,.40,'timber',G,verts=12,r_top=.27,caps=False)
        C.torus((x,y,.44),.25,.033,'timber_dark',G,maj=12)
        chunk(x,y,.16,'sulphur',309,z=.33)
    # Long iron tongs lie across the sled, clear of the standing yard.
    for a,b in (((2.73,-2.23,.32),(3.29,-1.41,.44)),
                ((2.93,-2.27,.32),(3.16,-1.36,.44)),
                ((3.29,-1.41,.44),(3.25,-1.30,.46)),
                ((3.16,-1.36,.44),(3.21,-1.28,.46))):
        beam(a,b,.046,'rock')
    api.crates(0,4.92)
