import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

// The deck centres are also the pivots of the five retractable canopies.
export const decks: Point[] = [
  [-8.24, .86, -.74], [-4.85, .54, 3.29], [0, .4, 4.43], [4.85, .54, 3.29], [8.24, .86, -.74],
];
export const vent: Point = [0, 3.52, -2.02];
export const pilot = '#71f6dc';
export const lamp = '#ffdf82';
const ink = '#251c2a', steel = '#504451', bronze = '#ad5f36', gold = '#efad51', green = '#157e79';
const slate = ['#4c3840','#382934','#53404c','#674544','#392b3a','#402f3d'];
const rim = ['#986341','#72433b','#965338','#754638','#5c4140'];
const choose = (list:string[], rand:()=>number) => list[Math.floor(rand()*list.length)]!;
const ring = (p:Point, a:number, r:number, h:number) => at(p, Math.sin(a)*r, h, Math.cos(a)*r);
const lerp = (a:Point,b:Point,t:number):Point =>
  [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];

// Plates meet on copper ribs. The renderer deploys the same model above each vial.
export function canopy() {
  const b = new Batch();
  const p:Point = [0, 0, 0];
  for (let i=0; i<12; i++) {
    const a=i*TAU/12, c=(i+1)*TAU/12;
    const panel = (u:number) => [ring(p,u,.16,.75),ring(p,u,.72,.26),ring(p,u,1.31,.08),ring(p,u,1.32,0)];
    const [v,w,x,y] = panel(a) as [Point,Point,Point,Point];
    const [v2,w2,x2,y2] = panel(c) as [Point,Point,Point,Point];
    b.quad(v,v2,w2,w,i%2 ? '#189692':'#20afa1');
    b.quad(w,w2,x2,x,i%2 ? '#157976':'#198886');
    b.quad(x,x2,y2,y,gold);
    b.beam(v,w,.038,bronze);
    b.beam(w,x,.039,gold);
    b.beam(x,x2,.044,gold);
    b.rock(x,[.064,.058,.064],lamp);
  }
  b.column([0,.76,0],.26,.19,.13,gold);
  b.column([0,.9,0],.095,.06,.24,ink);
  b.rock([0,1.04,0],[.125,.155,.125],pilot);
  return b.finish();
}

function sampler(b:Batch,p:Point) {
  const hoop = (y:number,r:number,h:number,c:string,top=r) => b.column(at(p,0,y,0),r,top,h,c,16);
  hoop(.02,1.29,.26,ink,1.18);
  hoop(.16,1.18,.1,bronze);
  hoop(.22,1.07,.06,steel);
  hoop(.29,.75,.13,ink);
  hoop(.41,.66,.13,gold,.59);
  hoop(.5,.54,.09,green);
  hoop(.81,.39,.63,pilot);
  hoop(1.15,.49,.11,bronze);
  hoop(1.25,.47,.12,gold,.37);
  hoop(1.36,.23,.16,ink,.19);
  hoop(1.47,.22,.07,pilot);
  for(let i=0;i<12;i++) {
    const a=i*TAU/12;
    b.box(ring(p,a,1.09,.23),[.2,.12,.29],ink,[0,a,0]);
    b.column(ring(p,a,1.09,.32),.051,.051,.075,gold,6);
    if(i%3===1) {
      b.beam(ring(p,a,.5,.49),ring(p,a,.45,1.15),.075,bronze);
      b.beam(ring(p,a,.95,.24),ring(p,a,.63,.54),.12,green);
    }
  }
  for (const side of [-1,1]) {
    const rod = at(p,side*.92,0,-.38);
    b.column(at(rod,0,.94,0),.078,.071,1.6,steel,8);
    for (const h of [.46,1.38,1.69]) b.column(at(rod,0,h,0),.135,.135,.12,h===1.38 ? pilot : bronze);
    b.beam(at(p,side*1.08,.28,.14),at(rod,0,.88,0),.095,gold);
  }
}

// Crater and lava use the same irregular radial grid so the falls follow the slopes.
function caldera(b:Batch, melt:Batch, rand:()=>number) {
  const n=84;
  const center:Point = [vent[0],-.62,vent[2]];
  const fall = (i:number) => {
    const d=Math.min(Math.abs(i-4),Math.abs(i-69),Math.abs(i-22),Math.abs(i-45));
    return d<=1 ? 1 : d===2 ? .48 : 0;
  };
  const grid = Array.from({length:n},(_,i)=>{
    const a=i*TAU/n, channel=fall(i);
    const distortion=.11*Math.sin(3*a)+.13*Math.cos(7*a)+rand()*.18;
    const lip=4.61+.23*Math.sin(a*5)+rand()*.36-.67*channel;
    const p=(r:number,h:number,f:number,s=0):Point=>{
      const u = ring(center,a+s,r+distortion*f,h);
      return [u[0]*1.13,u[1],center[2]+(u[2]-center[2])*.9];
    };
    return [p(1.45,4.08,.5),p(1.61,lip-.08,.72),p(1.94,lip+.05,1),
      p(2.44,3.69+rand()*.32-.47*channel,1.43,.058),p(3.01,2.36+rand()*.42-.43*channel,1.65,.02),
      p(3.93,1.36+rand()*.31-.34*channel,1.75,-.048),p(4.7,.61+rand()*.31-.24*channel,1.6,.035),
      p(5.25,-.18,2,.08)];
  });
  const pool:Point=[0,3.51,center[2]];
  for(let i=0;i<n;i++) {
    const j=(i+1)%n, line=grid[i]!, next=grid[j]!;
    melt.tri(pool,line[0]!,next[0]!,lamp);
    for(let k=0;k<7;k++) {
      const v=line[k]!, w=next[k]!, x=next[k+1]!, y=line[k+1]!;
      const stream = fall(i)===1 && fall(j)===1;
      if (stream) {
        melt.quad(v,w,x,y,lamp);
        continue;
      }
      const colors = k<2 || fall(i)>0 ? rim : slate;
      b.tri(v,w,x,choose(colors,rand));
      b.tri(v,x,y,choose(colors,rand));
      if(k>=2 && k<7 && !fall(i) && rand()<.49) {
        const size=.12+rand()*.43;
        b.rock(lerp(v,x,.51),[size*.83,size*1.25,size],choose(colors,rand),rand()*4);
      }
    }
  }
}

function basalt(b:Batch, rand:()=>number, p:Point, radius:number) {
  const [x,h,z]=p;
  const n=6, angle=rand();
  const lean=radius*(rand()-.5)*.37;
  const face=choose(slate,rand), cap=choose(rim,rand);
  const corners=Array.from({length:n},(_,i)=>{
    const a=angle+i*TAU/n, r=radius*(.9+rand()*.21);
    const foot=ring([x,-.86,z],a,r*1.1,0);
    const top=ring([x+lean,h,z],a,r*.78,(rand()-.5)*radius*.22);
    const shoulder=ring([x+lean,top[1]-.18*radius,z],a,r*.96,0);
    return {foot,top,shoulder};
  });
  for(let i=0;i<n;i++) {
    const u=corners[i]!, v=corners[(i+1)%n]!;
    b.quad(u.foot,v.foot,v.shoulder,u.shoulder,i%3 ? face : choose(slate,rand));
    b.quad(u.shoulder,v.shoulder,v.top,u.top,face);
    b.tri(v.top,u.top,[x+lean,h+.03,z],cap);
  }
}

function sulfur(b:Batch,p:Point,scale:number,rand:()=>number) {
  for(let i=0;i<10;i++) {
    const a=i*2.4, h=(.44+rand()*.95)*scale, r=(.105+rand()*.17)*scale;
    const base=ring(p,a,scale*rand()*.55,-.08);
    const tip=ring(base,a,h*.32,h);
    const facet=(u:number)=>ring(lerp(base,tip,.65),u,r,0);
    for(let j=0;j<5;j++){
      const u=j*TAU/5, v=(j+1)*TAU/5;
      b.quad(ring(base,u,r*.87,0),ring(base,v,r*.87,0),facet(v),facet(u),
        choose(['#d77a0e','#f7ac12','#ffca18','#f1a410'],rand));
      b.tri(facet(u),facet(v),tip,choose(['#ffdc2b','#fff498','#fff04d'],rand));
    }
  }
}

function gantry(b:Batch,a:Point,c:Point) {
  const span=Math.hypot(c[0]-a[0],c[2]-a[2]), yaw=-Math.atan2(c[2]-a[2],c[0]-a[0]);
  const point=(t:number,d:number,h:number) => at(lerp(a,c,t),Math.sin(yaw)*d,h,Math.cos(yaw)*d);
  for(let i=0;i<10;i++){
    const t=.22+i*.062;
    b.box(point(t,0,.11),[span*.058,.1,.86],i%2 ? '#8f6751':'#795548',[0,yaw,0]);
  }
  for(const s of [-.42,.42]) {
    b.beam(point(.15,s,0),point(.85,s,0),.16,ink);
    b.beam(point(.18,s,.55),point(.82,s,.55),.06,gold);
    for(const t of [.21,.5,.79]){
      b.beam(point(t,s,-.14),point(t,s,.58),.089,bronze);
      b.rock(point(t,s,.61),[.086,.094,.086],lamp);
    }
  }
  b.beam(point(.25,0,-.14),point(.5,0,-.69),.11,ink);
  b.beam(point(.75,0,-.14),point(.5,0,-.69),.11,ink);
}

function cableway(b:Batch, side:number) {
  for(const p of [cablePoint(side,0),cablePoint(side,1)]) {
    // Anchor each pair of legs independently of the nearby rock scatter.
    const height = p[1]-2.35;
    b.column([p[0],(height-.9)/2,p[2]],1.02,.85,height+.9,slate[0]!,8);
    b.box(at(p,0,-2.34,0),[1.46,.16,.66],steel);
    for(const s of [-1,1]) {
      b.box(at(p,.53*s,-2.21,0),[.33,.14,.4],bronze);
      b.beam(at(p,.53*s,-2.32,0),at(p,.23*s,.15,0),.19,ink);
      b.beam(at(p,.35*s,-.53,0),at(p,-.42*s,-1.85,0),.11,bronze);
    }
    b.box(p,[1.36,.19,.54],bronze);
    b.box(at(p,0,.17,0),[1.14,.14,.4],ink);
  }
  const cable=(t:number)=>cablePoint(side,t);
  for(let i=0;i<14;i++) b.beam(cable(i/14),cable((i+1)/14),.054,ink);
}

// Turn before either hanger can reach the support braces.
export const bucketOffsets = [.31,.69] as const;
export const bucketTravel = .13;

export function cablePoint(side:number,t:number):Point {
  return [side*(4.41+6.89*t),2.66+.2*t-.56*Math.sin(Math.PI*t),-5.91+4.22*t];
}

export function oreBucket() {
  const b=new Batch();
  b.column([0,0,0],.11,.11,.14,steel,10,[Math.PI/2,0,0]);
  for (const s of [-1,1]) {
    b.beam([0,-.02,0],[s*.48,-.7,0],.055,ink);
    b.column([s*.48,-.68,0],.065,.065,.14,gold,6);
  }
  b.column([0,-.92,0],.37,.55,.55,bronze,8);
  b.column([0,-.7,0],.58,.58,.087,ink,8);
  b.column([0,-1.12,0],.43,.43,.087,ink,8);
  for(let i=0;i<6;i++) b.rock(ring([0,0,0],i*TAU/6,.24,-.62),[.19,.21,.21],i%2 ? '#ffd242':'#e7a30a');
  return b.finish();
}

function oreRail(b:Batch) {
  const atTrack=(x:number,z:number,y:number):Point=>[x,.57+y,7.13+.025*x*x+z];
  for(let i=-28;i<=28;i++) {
    const x=i*.43;
    b.box(atTrack(x,0,0),[.23,.17,1.55],'#58372b',[0,-.05*x,0]);
    for(const s of [-.46,.46]) {
      b.beam(atTrack(x,s,.14),atTrack(x+.43,s,.14),.104,steel);
      if(i%4===0) b.column(atTrack(x,s,-.65),.13,.12,1.4,ink,7);
    }
  }
  for(const x of [-6.6,-4.84,6.3]){
    const p=atTrack(x,0,.53);
    for(const s of [-1,1]) for(const u of [-1,1]){
      b.column(at(p,s*.48,0,u*.51+.05*x*s*.48),.26,.26,.15,ink,12,[Math.PI/2,0,0]);
    }
    b.box(at(p,0,.42,0),[1.55,.73,1.18],bronze,[0,-x*.05,0]);
    for(const h of [.13,.78]) b.box(at(p,0,h,0),[1.63,.088,1.24],ink,[0,-x*.05,0]);
    for(let j=0;j<8;j++) b.rock(ring(p,j*TAU/8,.35,.86),[.29,.27,.21],j%2 ? '#e8ab20':'#fadc38',j);
  }
}

export function sulfurTerrain(b:Batch,melt:Batch) {
  const rand=randomSequence(84246);
  caldera(b,melt,rand);
  for(const [i,p] of decks.entries()) {
    b.column(at(p,0,-.76,0),1.82,1.44,1.52,slate[0]!,11);
    for(let k=0;k<17;k++) {
      const q=ring(p,k*TAU/17,1.49+rand()*.29,-.15-rand()*.56);
      basalt(b,rand,q,.34+rand()*.4);
      if(k===2 || k===11) sulfur(b,q,.49,rand);
    }
    sampler(b,p);
    if(i) gantry(b,decks[i-1]!,p);
  }
  for(const s of [-1,1]) {
    for(let i=0;i<46;i++) {
      const z=rand()*22-12;
      const x=10.68+rand()*4.4+.79*Math.cos(z*.78);
      const p:Point=[x*s,rand()*2.22+.5+.48*(x-12),z];
      // Recess the tall ore outcrops behind the outer span and keep a low
      // basalt shelf under the cars. Preserve the seed for the rest of the map.
      if (x<12 && z> -4.5 && z< -.8) {
        if (i%4===0) p[2]-=3.1;
        else p[1]=Math.min(p[1],.67);
      }
      basalt(b,rand,p,.69+rand()*1.12);
      if(i%4===0) sulfur(b,p,.75+rand()*.82,rand);
    }
    for(let i=0;i<20;i++) {
      const p:Point=[s*(4.2+rand()*4.45),rand()*1.1-.3,-6.16-rand()*2.5];
      basalt(b,rand,p,.48+rand()*.75);
      if(i%3===0) sulfur(b,p,.64+rand()*.57,rand);
    }
    for(const [x,z] of [[3.51,1.37],[6.38,-1.68],[8.16,4.52],[1.74,6.03]] as const) {
      for(let i=0;i<7;i++) {
        const q:Point=[s*(x+rand()-.5),rand()*.94-.46,z+rand()-.5];
        basalt(b,rand,q,.35+rand()*.4);
        if(i===1) sulfur(b,q,.83,rand);
      }
    }
    cableway(b,s);
  }
  for(let i=0;i<72;i++){
    const p:Point=[rand()*28-14,rand()*4-.1,-7.5-rand()*4];
    basalt(b,rand,p,.51+rand()*1.49);
    if(i%7===0) sulfur(b,p,1.07,rand);
  }
  for(let i=0;i<50;i++){
    const x=rand()*29-14;
    const p:Point=[x,.44+rand()*.98,8.24+rand()*2.6+.015*x*x];
    basalt(b,rand,p,.49+rand()*1.29);
    if(i%7===0) sulfur(b,p,.96,rand);
  }
  oreRail(b);
}
