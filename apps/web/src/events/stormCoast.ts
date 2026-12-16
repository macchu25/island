import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

// Deck centres, in the same order as the keyboard shortcuts.
export const stations: Point[] = [[-6.9, .62, 2.75], [0, 1.4, -1], [6.85, .9, 2.05]];
export const rodHeight = 3.94;
export const beacon: Point = [-5.66, .66, -3.38];
export const buoy: Point = [-2.1, -.52, 5.65];

const ink = '#182033', iron = '#34405a', edge = '#617387', copper = '#c26035', brass = '#efae5d';
const teak = '#824734', oxide = '#247277', flag = '#ed5434';
export const light = '#ffdb81', glass = '#83faff';
const stone = ['#3e485e', '#444b64', '#525b71', '#313e5b', '#485469'];
const polar = (p: Point, a: number, r: number, h: number) => at(p, r*Math.sin(a), h, r*Math.cos(a));

function rail(b: Batch, p: Point, radius: number, height: number, width: number, color: string) {
  for (let i=0; i<24; i++) {
    b.beam(polar(p, i*TAU/24, radius, height), polar(p, (i+1)*TAU/24, radius, height), width, color);
  }
}

function collector(b: Batch, base: Point) {
  const up = (y: number) => at(base,0,y,0);
  const ring = (h: number, r: number, t: number, color: string, top = r) =>
    b.column(up(h),r,top,t,color,24);
  ring(.06,1.72,.23,ink,1.61);
  ring(.2,1.59,.08,edge);
  ring(.26,1.48,.08,iron);
  rail(b,base,1.38,.31,.047,brass);
  ring(.34,1.04,.09,ink);
  ring(.56,.79,.46,oxide,.64);
  ring(.74,.78,.12,copper);
  ring(.84,.66,.1,brass);
  ring(1.53,.41,1.32,glass,.35);
  ring(2.2,.59,.18,iron,.51);
  for (let i=0;i<12;i++) {
    const a = i*TAU/12;
    const pos = (r:number, y:number) => polar(base,a,r,y);
    b.box(pos(1.56,.28),[.23,.14,.32],ink,[0,a,0]);
    b.box(pos(1.56,.36),[.13,.035,.22],i%3 ? copper : light,[0,a,0]);
    b.beam(pos(.51,.86),pos(.43,2.13),.065,ink);
    if (i%3 !== 1) continue;
    b.box(pos(1.1,.52),[.36,.42,.41],iron,[0,a,0]);
    b.beam(pos(1.18,.45),pos(.53,2.26),.18,copper);
    b.beam(pos(1.25,.45),pos(.62,2.21),.075,brass);
    b.beam(pos(1.53,.32),pos(.71,1.77),.045,ink);
    b.column(pos(1.1,.79),.09,.09,.14,brass,6);
  }
  for(const y of [1.04,1.93]) {
    ring(y,.52,.09,iron);
    ring(y+.06,.51,.035,brass);
  }
  for(let i=0;i<3;i++) {
    const h = 2.36 + i*.29, r = .84 - .14*i;
    ring(h,r,.14,copper,r-.04);
    ring(h+.08,r-.04,.04,brass);
    ring(h+.17,.32,.14,i===2 ? iron : glass);
    ring(h+.12,r*.7,.05,ink);
  }
  ring(3.19,.35,.18,oxide,.2);
  ring(3.5,.13,.6,brass,.056);
  ring(3.78,.19,.08,copper);
  b.rock(up(rodHeight),[.14,.18,.14],glass,0,true);
}

function crossing(a:Point,c:Point) {
  // Leave the ends of the suspension cables anchored in the rock.
  const dx=c[0]-a[0], dz=c[2]-a[2], length=Math.hypot(dx,dz);
  const point = (t:number, side:number, height:number):Point => {
    const u = (1.87+t*(length-3.74))/length;
    return [a[0]+dx*u - side*dz/length,
      a[1]+(c[1]-a[1])*u+.17-.38*Math.sin(t*Math.PI)+height, a[2]+dz*u+side*dx/length];
  };
  return {point, length, dx, dz};
}

export const crossings = [crossing(stations[0]!,stations[1]!),crossing(stations[1]!,stations[2]!)];

function bridge(b:Batch, {point,length,dx,dz}:ReturnType<typeof crossing>, rand:()=>number) {
  const planks = 17;
  for(let i=0;i<planks;i++) {
    const t = (i+.5)/planks, w=.54+rand()*.08;
    b.box(point(t,0,0),[(length-3.74)/planks-.018,.12,w*2],
      ['#a3613a','#824937','#b57945'][Math.floor(rand()*3)]!, [0,-Math.atan2(dz,dx),0]);
  }
  for(const s of [-.51,.51]) {
    for(let j=0;j<=8;j++){
      const t=j/8;
      const cable=(f:number)=>point(f,s,.92-.3*Math.sin(f*Math.PI));
      const end = !j || j===8;
      if (j%2===0) b.beam(point(t,s,-.22),cable(t),end?.15:.066,teak);
      if (end) {
        b.beam(cable(t),point(t,s,1.16),.14,light);
        b.box(point(t,s,1.18),[.23,.07,.23],ink);
      }
      if(j===8) break;
      b.beam(cable(t),cable(t+1/8),.045,ink);
      b.beam(point(t,s,-.1),point(t+1/8,s,-.1),.115,teak);
    }
  }
}

function lighthouse(b:Batch) {
  const p = (h:number) => at(beacon,0,h,0);
  b.column(p(.12),1,.86,.34,iron);
  for(let i=0;i<4;i++) {
    b.column(p(.57+i*.62),.78-i*.08,.7-i*.08,.62,i%2 ? '#c93732':'#fae3bc',16);
    b.box(at(p(.57+i*.62),0,0,.744-.08*i),[.18,.32,.075],ink);
    b.box(at(p(.57+i*.62),0,0,.785-.08*i),[.105,.22,.04],light);
  }
  b.column(p(2.78),.62,.84,.22,ink,16);
  b.column(p(2.92),.84,.84,.08,copper,16);
  rail(b,beacon,.75,3.26,.04,ink);
  b.column(p(3.32),.4,.4,.78,light);
  for(let i=0;i<8;i++) {
    const a = i*TAU/8;
    b.column(polar(beacon,a,.75,3.11),.021,.021,.33,ink,5);
    b.column(polar(beacon,a,.41,3.32),.034,.034,.75,ink,5);
  }
  b.column(p(3.72),.59,.56,.1,ink);
  b.column(p(3.99),.63,.09,.47,flag);
  b.column(p(4.35),.046,.032,.36,brass);
}

// Hand-built workboat tied to the lee side of the eastern station.
function dock(b:Batch) {
  const pier: Point = [6.5,.16,5.55];
  for(let i=0;i<11;i++) {
    b.box(at(pier,0,-i*.034,.25*i-1.3),[1.52,.12,.232],i%3 ? '#9c6341':teak);
  }
  for(const s of [-.63,.63]) for(let i=0;i<3;i++){
    const p=at(pier,s,-.28,.94*i-.96);
    b.column(p,.105,.09,1.42,teak,7);
    b.column(at(p,0,.66,0),.12,.12,.11,brass,8);
  }
  for(const dx of [-.36,.15]){
    const p=at(pier,dx,.24,-.66);
    b.box(p,[.44,.45,.44],copper);
    for(const a of [-.15,.15]) b.box(at(p,a,0,0),[.05,.475,.47],ink);
  }
  const boat: Point = [8.25,-.52,6.14];
  const bow = at(boat,-.28,0,-1.56), stern = at(boat,.34,0,1.25);
  for(const s of [-1,1]) {
    const hull = [bow,at(boat,s*.49-.08,0,-.79),at(boat,s*.56+.1,0,.23),
      at(boat,s*.41+.32,0,1.21),stern];
    for(let i=0;i<4;i++) {
      const p=hull[i]!, q=hull[i+1]!;
      b.beam(p,q,.16,'#cb402a',.34);
      b.beam(at(p,0,.19,0),at(q,0,.19,0),.09,'#ffe7bb');
      b.tri(p,q,boat,teak);
    }
    b.beam(at(boat,s*.44,0,-.42),at(boat,s*.64,1,.3),.044,iron);
  }
  b.box(at(boat,0,.28,-.25),[.83,.62,.87],ink,[0,.2,0]);
  b.box(at(boat,0,.47,-.25),[.85,.26,.9],light,[0,.2,0]);
  b.box(at(boat,0,.67,-.25),[1,.14,1.01],flag,[0,.2,0]);
  b.column(at(boat,.23,.96,-.28),.042,.042,.62,ink,6);
  b.beam(at(boat,-.16,.19,-1.16),at(pier,.63,.63,-.96),.04,teak);
  b.beam(at(boat,.1,.2,1.16),at(pier,.63,.63,.92),.04,teak);
}

export function stormCoast(b:Batch) {
  const rand=randomSequence(4571);
  const weathering=randomSequence(57);
  const pick=(colors:string[])=>colors[Math.floor(rand()*colors.length)]!;

  // Basalt split into leaning prisms. Pale chipped edges catch the blue backlight.
  function crag(x:number, z:number, radius:number, height:number, lean=0) {
    const n=5+Math.floor(3*rand()), spin=rand()*TAU;
    const top:Point[] = [], foot:Point[] = [];
    for(let i=0;i<n;i++) {
      const a=spin+i*TAU/n, r=radius*(.77+.29*rand());
      foot.push([x+Math.sin(a)*r,-.89,z+Math.cos(a)*r]);
      top.push([x+lean+Math.sin(a)*r*.76,height+radius*(rand()-.55)*.46,z+Math.cos(a)*r*.79]);
    }
    const cap = pick(['#677690','#536782','#465a76','#556884']);
    for(let i=0;i<n;i++){
      const j=(i+1)%n, t=top[i]!, q=top[j]!;
      const tint=pick(stone);
      const a=foot[i]!, c=foot[j]!;
      const mix=(v:Point,w:Point,f:number):Point=>[v[0]+(w[0]-v[0])*f,v[1]+(w[1]-v[1])*f,v[2]+(w[2]-v[2])*f];
      const lip = (v:Point,w:Point) => {
        const h = mix(v,w,.94);
        return at(h,(h[0]-x-lean)*.09,0,(h[2]-z)*.09);
      };
      const l=lip(a,t), r=lip(c,q);
      b.quad(a,c,r,l,tint);
      b.quad(l,r,q,t,weathering()>.66 ? '#527078':cap);
      if(weathering()<.6) {
        // A fine seam just above the water line.
        const m=mix(a,l,.28), n=mix(c,r,.2);
        b.tri(m,n,at(mix(m,n,.7),(m[0]-x)*.07,-.1,(m[2]-z)*.07),'#222f4d');
      }
      b.tri(q,t,[x+lean,height+radius*.09,z],cap);
    }
  }

  function grass(p:Point) {
    for(let i=0;i<9;i++){
      const stem=at(p,rand()*.32-.16,0,rand()*.21-.1);
      b.tri(stem,at(stem,.09,0,0),at(stem,-rand()*.28,.14+rand()*.3,.04),
        pick(['#69978a','#339389','#c89b57','#c2ae63']));
    }
  }

  function stack(p:Point, radius:number) {
    const [x,y,z]=p;
    b.column([x,(y-.9)/2,z],radius*1.16,radius,y+.9,'#28334d',11);
    for(let i=0;i<22;i++) {
      const a=i*TAU/22;
      const [u,,v]=polar(p,a,radius*(.86+.24*rand()),0);
      const roof=y-rand()*.54;
      crag(u,v,.36+rand()*.41,roof,.12*rand());
      if(i%3) grass([u,roof+.035,v]);
      const [f,,g]=polar(p,a,radius+.53+rand()*.25,0);
      crag(f,g,.21+rand()*.42,-.48+rand()*(.35+y*.53));
    }
  }

  for(const p of stations) {
    stack(p,1.98);
    collector(b,p);
  }
  for(const span of crossings) bridge(b,span,rand);
  stack(beacon,1.24);
  lighthouse(b);
  dock(b);

  // Eastern lookout on a narrow ridge and a cluster of wind-bent pines.
  const ridge:Point = [9.55,.98,-4.72];
  stack(ridge,1.63);
  const cabin = (x:number,z:number) => {
    b.box([x,1.55,z],[1.84,1.16,1.53],teak);
    for(const s of [-1,1]) {
      for(let i=0;i<7;i++) {
        b.box([x+s*.56,2.35,z+(i-3)*.28],[1.39,.14,.295],i%3 ? oxide:'#296469',[0,0,-s*.53]);
      }
      b.box([x+s*.56,1.6,z+.78],[.43,.51,.07],light);
      b.box([x+s*.56,1.6,z+.85],[.049,.51,.06],teak);
      b.box([x+s*.91,1.49,z+.79],[.12,1.12,.13],ink);
    }
    b.tri([x-.95,2,z+.78],[x+.95,2,z+.78],[x,2.69,z+.78],copper);
    b.box([x,1.4,z+.81],[.46,.89,.11],ink);
    b.box([x+.6,2.62,z-.34],[.25,.84,.25],iron);
  };
  cabin(9.55,-4.61);
  // A wind sock points into the rain above the lookout.
  b.column([8.21,2,-4.51],.043,.03,2.5,ink,6);
  b.rock([8.21,3.29,-4.51],[.08,.08,.08],brass);
  for(let i=0;i<6;i++) {
    b.column([8.11-i*.19,3.16-i*.053,-4.51],.18-i*.021,.159-i*.021,.204,
      i%2 ? '#fcdec3':flag,8,[0,0,1.84]);
  }
  for(const s of [-1,1]){
    for(let i=0;i<30;i++) {
      const z=rand()*19-10, x=s*(11.64+rand()*3.1+.84*Math.cos(z*.95));
      const y=.38+rand()*2.16;
      crag(x,z,1.13+rand()*.74,y,-.32);
      if(i%2) {
        for(let k=0;k<3;k++)
          b.column([x-.35-k*.13,y+.5+k*.48,z],.62-k*.11,0,1.44,
            ['#12384b','#1d5059','#286363'][k]!,7,[0,0,.21]);
      }
    }
    for(let i=0;i<24;i++) {
      const x=s*(3.92+rand()*7.9), z=8.42+rand()*2.3;
      const h=rand()*1.58-.4;
      crag(x,z,.45+rand()*1.1,h,-.26);
      if(i%2) grass([x-.26,h+.075,z]);
    }
  }
  for(let i=0;i<44;i++){
    const x=rand()*26-13;
    const z=-9.1+Math.sin(x*.79)+rand()*1.45;
    crag(x,z,.6+rand()*1.31,.16+rand()*2.5,-.64);
  }
  for(const [x,z] of [[-3.8,-5.6],[4.6,-4.7],[3.7,5],[-9.9,-.55],[-5.6,6.4],[9.7,-1.94]] as const) {
    for(let i=0;i<7;i++) crag(x+rand()*1.8-.9,z+rand()-.5,.25+rand()*.53,rand()*.77-.45,-.24);
  }
  for(const [y,r,h,color] of [[.08,.36,.29,flag],[.27,.29,.1,'#fef2d5'],[.42,.13,.3,iron],[.68,.12,.19,light]] as const) {
    b.column(at(buoy,0,y,0),r,r*.94,h,color);
  }
}
