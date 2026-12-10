"""A cut in a malachite bluff, with a timber drift at each level."""
import math
from mathutils import Vector

G = 'copper'


def beam(a, b, width, material='timber'):
    a, b = Vector(a), Vector(b)
    span = b-a
    rotation = Vector((0,0,1)).rotation_difference(span.normalized()).to_euler()
    return C.box(tuple((a+b)/2), (width,width,span.length), material,G,rot=tuple(rotation))


def bluff():
    # A continuous folded face. Deepen each doorway by more than a metre.
    vertices, faces = [], []
    for i in range(77):
        x = (i-38)*.091
        crown = 3.38 - .15*x*x + .19*math.sin(3*x) + .09*math.cos(8*x)
        for j in range(31):
            t = j/30
            z = crown*t
            cave = any(abs(x-cx)<.54 and base-.04 < z < base+1.20 for cx,base in ((-1.65,0),(1.54,.68)))
            y = .72 + .19*math.sin(3*x+t*5) + .10*math.cos(x*11+t*8) + .48*t + (1.25 if cave else 0)
            vertices.append((x,y,z-.03))
            if i and j:
                k=i*31+j
                faces.append((k-32,k-1,k,k-31))
        # crown and scree slope down toward the back edge
    for i in range(77):
        x,y,z = vertices[i*31+30]
        end = 3.65 - .16*x*x
        for j in range(1,11):
            t=j/10
            vertices.append((x,y+(end-y)*t,z*(1-t*t)-.03*t))
            if i:
                k=len(vertices)-1
                prev = i*31+30 if j==1 else k-1
                left = (i-1)*31+30 if j==1 else k-11
                faces.append((left,prev,k,k-10))
    cliff=C.mesh('malachite bluff',vertices,faces,'rock',G,smooth=False)
    def colour(x,y):
        stripe=math.sin(7*x+9*y+.55*math.cos(x*12))
        if stripe>.70:
            return (.09,.43+.07*stripe,.27)
        v=.15+.07*math.cos(4*x-9*y)
        return (v*.88,v,v*1.12)
    paint(cliff,colour)


def build(site,api):
    bluff()
    api.tint('copper_ore','rock',(.16,.52,.31))
    for name,x,base,period in (('shallow',-1.65,0,3.1),('deep',1.54,.68,3.7)):
        for y in (.49,1.27,1.74):
            for dx in (-.57,.57):
                beam((x+dx,y,base),(x+dx*.91,y,base+1.32),.16)
            C.box((x,y,base+1.35),(1.42,.20,.20),'timber_dark',G)
        for dx in (-.36,.36):
            beam((x+dx,-1.19,.07),(x+dx,1.47,base+.08),.13)
        for j in range(16):
            t=j/15
            C.box((x,-1.17+2.64*t,.10+base*t),(.97,.16,.075),'timber',G)
        api.mover('lamp-'+name,[
            beam((x,.78,base+.88),(x,.78,base+1.27),.032,'brass'),
            C.box((x,.78,base+.79),(.16,.15,.23),'lamp',G)
        ],'sway',(x-.25,base+1.27,-.78),(x+.25,base+1.27,-.78),period,angle=.22)
        api.glow('lantern',x,base+.79,-.78,when='trip:'+name)
        for i in range(9):
            px=x+.88+.20*math.sin(i*2.4)
            py=-.10+.30*math.cos(i*2.4)
            chunk(px,py,.14+.04*(i%3),'copper_ore',43+i,z=.065*(i//3))
        px=x-.95
        beam((px,-.65,0),(px,-.65,1.34),.11)
        C.box((px,-.65,1.45),(.17,.17,.22),'lamp',G)
        C.box((px,-.65,1.59),(.23,.23,.06),'timber_dark',G)
        api.glow('lantern',px,1.45,.65)
    for y in (1.22,1.74):
        api.glow('lantern',1.56,1.47,-y,when='trip:deep')
    for i in range(5):
        beam((-.72,.04+i*.13,.10),(.36,.12+i*.13,.10),.12)
    for dx in (-.19,.19):
        beam((-.37+dx,-.47,.04),(-.37+dx,.99,2.86),.064)
    for j in range(9):
        t=(j+.5)/9
        beam((-.56,-.47+1.46*t,.04+2.82*t),(-.18,-.47+1.46*t,.04+2.82*t),.052)
    # Cantilevered hoist above the deep drift. Splayed legs frame the opening.
    for px in (.78,2.30):
        for py in (-.05,1.18):
            beam((px,py,.06),(1.54+(px-1.54)*.74,py+.09,2.85),.17)
        beam((px,.02,.78),(1.54+(px-1.54)*.74,1.26,2.72),.11)
    for py in (.04,1.21):
        beam((.77,py,2.84),(2.30,py,2.84),.20)
    for i in range(9):
        C.box((.78+.19*i,.60,2.97),(.17,1.58,.10),'timber',G)
    for dx in (-.49,.49):
        beam((1.54+dx,.97,3.01),(1.54+dx,-.45,3.58),.13)
        beam((1.54+dx,-.45,3.58),(1.54+dx,-.01,2.84),.10)
    C.cyl((1.54,-.42,3.54),.17,1.10,'brass',G,rot=(0,math.pi/2,0))
    beam((1.54,-.42,3.42),(1.54,-.42,1.56),.035,'timber_dark')
    for dx in (-.27,.27):
        beam((1.54,-.42,1.56),(1.54+dx,-.42,1.18),.045)
    C.cyl((1.54,-.42,1.04),.24,.33,'timber',G,verts=12,r_top=.31)
    for height,radius in ((.92,.25),(1.15,.30)):
        C.torus((1.54,-.42,height),radius,.025,'brass',G,maj=12,mn=5)
    # Split logs and a loaded low sled make the shallow drift read as a working entrance.
    for px in (-2.91,-2.42):
        beam((px,-1.23,.09),(px,-.38,.09),.09,'timber_dark')
    for j in range(6):
        C.box((-2.66,-1.15+.13*j,.17),(.62,.12,.09),'timber',G)
    for j in range(5):
        chunk(-2.64+.18*math.cos(j),-.82+.15*math.sin(j),.14,'copper_ore',219+j,z=.24)
    for px,py,tilt in ((-.73,-.48,.14),(.18,-.64,-.08)):
        tip=(px+tilt,py+.12,.76)
        beam((px,py,.06),tip,.053)
        beam((tip[0]-.16,tip[1],.70),(tip[0]+.16,tip[1],.82),.061,'brass')
    api.crates(0,3.88)
