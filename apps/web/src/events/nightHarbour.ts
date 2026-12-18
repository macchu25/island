import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';
import { BUOYS, LENS_HEIGHT } from './moonless';

export const LIGHT:Point = [-5.55,7.85,-10.5];
const masonry='#b3af9f', rust='#b34031', slate='#283149', copper='#c88444', brass='#ffc679';
const wood='#80503b', oak='#ac7350', ink='#19213a', glass='#ffbe58', hot='#fff3b8';
type Rand = ()=>number;

function lighthouse(b:Batch,glow:Batch) {
  const [x,,z]=LIGHT;
  const p=(y:number,r=0,a=0):Point=>[x+Math.sin(a)*r,y,z+Math.cos(a)*r];
  const drum=(y:number,r:number,top:number,h:number,color:string,n=24)=>b.column(p(y),r,top,h,color,n);
  drum(1.6,1.39,1.29,.44,slate);
  drum(1.87,1.24,1.24,.16,copper);
  drum(2.84,1.16,1.036,1.8,masonry);
  drum(4.2,1.036,.974,.92,rust);
  drum(5.48,.974,.86,1.64,'#e6dec4');
  drum(6.37,.91,1.09,.23,slate);
  drum(6.55,1.29,1.26,.15,copper);
  drum(6.72,.79,.79,.24,ink);
  for(let j=0;j<16;j++) {
    const a=j*TAU/16, q=(j+1)*TAU/16;
    b.beam(p(6.61,1.22,a),p(7.03,1.22,a),.045,slate);
    for(const h of [6.81,7.03]) b.beam(p(h,1.22,a),p(h,1.22,q),.043,h===7.03?brass:slate);
    if(j%2===0) b.beam(p(6.01,.857,a),p(6.5,1.21,a),.09,slate);
  }
  for(const [h,r,a] of [[2.81,1.11,.34],[4.19,1.01,-.29],[5.46,.927,.36],[3.32,1.067,1.33],[5.47,.923,-1.05]] as const){
    b.box(p(h,r,a),[.434,.676,.126],slate,[0,a,0]);
    glow.box(p(h,r+.077,a),[.271,.483,.046],glass,[0,a,0]);
    b.box(p(h,r+.11,a),[.032,.54,.038],ink,[0,a,0]);
    b.box(p(h-.32,r+.048,a),[.53,.08,.211],copper,[0,a,0]);
  }
  // Overlapping masonry courses and the stone lintels under the gallery.
  const rand=randomSequence(972);
  for(let j=0;j<69;j++){
    const h=2.03+Math.floor(rand()*24)*.17;
    if(h>3.68 && h<4.73) continue;
    const a=(Math.floor(rand()*32)+.5*(j%2))*TAU/32;
    b.box(p(h,1.16-.069*(h-1.94),a),[.16,.109,.018],j%2?'#aca598':'#d8c9af',[0,a,0]);
  }
  drum(6.97,.725,.765,.35,rust,12);
  drum(7.17,.851,.851,.079,brass,12);
  drum(7.28,.64,.49,.19,slate,12);
  glow.column(p(7.843),.45,.45,.952,glass,16);
  glow.rock(p(7.85),[.548,.437,.548],hot,0,true);
  for(let i=0;i<8;i++) {
    const a=(i+.5)*TAU/8;
    b.column(p(7.82,.718,a),.045,.045,1.33,ink,6);
  }
  for(const y of [7.39,8.21,8.45]) drum(y,.756,.756,.051,copper,16);
  drum(8.5,1.039,1.039,.118,slate,16);
  drum(8.79,1.057,.29,.482,rust,16);
  for(let j=0;j<8;j++) b.beam(p(8.55,1.048,j*TAU/8),p(9.06,.236,j*TAU/8),.039,copper);
  drum(9.105,.31,.18,.188,slate);
  drum(9.464,.058,.024,.66,copper);
  b.rock(p(9.27),[.14,.14,.14],brass);
  b.beam([x-.414,9.687,z],[x+.443,9.687,z],.04,brass);
  b.tri([x-.43,9.82,z],[x-.43,9.52,z],[x-.119,9.69,z],brass);
}

function cottage(b:Batch,glow:Batch) {
  const o:Point=[-8.92,1.59,-10.41];
  const p=(x:number,y:number,z:number)=>at(o,x,y,z);
  b.box(p(0,0,0),[3.49,.38,2.69],slate);
  for(let k=0;k<10;k++) b.box(p(0,.258+k*.16,0),[3.22,.152,2.41],k%2?'#ae6443':'#99583c');
  for(const s of [-1,1]){
    b.tri(p(-1.61,1.772,s*1.2),p(0,3.19,s*1.2),p(1.61,1.772,s*1.2),wood);
    b.beam(p(0,3.237,1.48),p(s*1.93,1.568,1.48),.142,oak);
    b.beam(p(s*1.54,.17,1.237),p(s*1.54,1.89,1.237),.12,wood);
    b.box(p(s*.949,2.375,0),[2.59,.16,3.05],ink,[0,0,-s*.714]);
    for(let k=0;k<9;k++) {
      b.box(p(s*(.148+k*.215),3.197-.185*k,0),[.352,.101,3.09],
        k%3?'#306171':'#355466',[0,0,-s*.644]);
    }
    for(const j of [-1,0,1]) glow.box(p(s*1.622,1.084,j*.73),[.026,.783,.422],glass);
    b.box(p(s*.941,1.031,1.244),[.844,.964,.11],ink);
    for(const v of [-1,1]) for(const k of [-1,1])
      glow.box(p(s*.941+k*.157,1.058+v*.192,1.305),[.257,.334,.03],k===1?glass:hot);
    b.box(p(s*.941,.546,1.33),[.932,.096,.352],oak);
  }
  b.box(p(0,3.28,0),[.211,.153,3.227],copper);
  b.box(p(0,.873,1.24),[.76,1.49,.118],wood);
  glow.box(p(0,1.219,1.31),[.47,.493,.03],glass);
  b.box(p(0,2.31,1.22),[.631,.63,.097],ink);
  glow.box(p(0,2.31,1.28),[.46,.451,.037],glass);
  b.box(p(0,2.31,1.32),[.051,.458,.039],wood);
  b.box(p(-.979,2.97,-.49),[.471,1.69,.448],slate);
  b.box(p(-.979,3.828,-.49),[.585,.17,.569],wood);
  for(let i=0;i<3;i++) b.box(p(0,.12-.08*i,1.51+.242*i),[1.14,.16,.245],oak);
}

function quay(b:Batch,glow:Batch){
  // The gangway meets the top of the jetty. Its rails and mooring lines
  // share the same post centres, all the way down to the water.
  const x=-7.16;
  const height=(z:number)=>.49+Math.max(0,-4.3-z)*.369;
  for(let i=0;i<=30;i++){
    const z=-7.52+i*.252;
    b.box([x,height(z),z],[1.645,.127,.239],i%3?oak:wood,[z<-4.3?.35:0,0,0]);
  }
  for(const s of [-1,1]){
    const u=x+s*.736;
    for(let j=0;j<=5;j++) {
      const z=-7.47+j*1.5,y=height(z);
      b.column([u,(y+.48)/2-.22,z],.092,.091,y+.975,wood,8);
      b.column([u,y+.511,z],.111,.111,.115,copper,8);
      if(j>0) for(const t of [0,.5]){
        const f=(v:number):Point=>[u,height(z-1.5+v*1.5)+.387-.111*Math.sin(v*Math.PI),z-1.5+v*1.5];
        b.beam(f(t),f(t+.5),.036,'#cca96d');
      }
      if(j%2===1){
        glow.column([u,y+.695,z],.116,.1,.291,glass,8);
        b.column([u,y+.886,z],.18,.04,.139,slate,8);
      }
    }
    b.beam([u,.386,-4.29],[u,.386,.16],.18,wood);
    b.beam([u,height(-7.5)-.101,-7.5],[u,.386,-4.29],.18,wood);
  }
  // A double-ended hull with five thwarts, moored between two posts.
  const hull=(s:number,t:number,r:number):Point=>[x+1.53+s*.512*Math.sin(Math.PI*t)*r,
    -.109+r*.61+.116*Math.cos(TAU*t),-3.49+3.84*t];
  for(const s of [-1,1]){
    for(let i=0;i<14;i++){
      const a=i/14,c=(i+1)/14;
      for(let j=0;j<3;j++) b.quad(hull(s,a,j/3),hull(s,a,(j+1)/3),hull(s,c,(j+1)/3),
        hull(s,c,j/3),[ink,'#305264',rust][j]!);
      b.beam(hull(s,a,1),hull(s,c,1),.076,oak);
    }
  }
  for(let i=1;i<=5;i++) b.beam(hull(-1,i/6,.82),hull(1,i/6,.82),.13,oak,.24);
  b.beam(hull(1,1,1),[x+.736,.83,.03],.034,'#cca96d');
  b.beam(hull(1,0,1),[x+.736,.83,-2.97],.034,'#cca96d');
  b.beam(hull(-1,.23,1),hull(1,.74,1),.054,'#e4aa61');
}

function floats(b:Batch,glow:Batch){
  for (const [x,z] of BUOYS) {
    const p=(y:number):Point=>[x,y,z];
    b.column(p(.04),.397,.535,.266,ink,16);
    b.column(p(.188),.533,.503,.087,copper,16);
    b.column(p(.304),.503,.328,.163,'#19637a',16);
    b.column(p(.463),.312,.247,.157,slate);
    b.column(p(.561),.339,.328,.069,brass);
    glow.column(p(LENS_HEIGHT),.176,.176,.472,'#87e7ea');
    for(let j=0;j<4;j++){
      const a=(j+.5)*TAU/4;
      b.column([x+.238*Math.sin(a),.849,z+.238*Math.cos(a)],.025,.025,.54,copper,6);
    }
    b.column(p(1.128),.33,.129,.169,slate);
    b.rock(p(1.243),[.079,.093,.079],brass);
  }
}

const stones=['#252e4c','#3f4967','#293859','#49465c','#373954','#504e65'];
const moss=['#28615c','#235258','#384e59','#22676a'];
const pick=(a:string[],rand:Rand)=>a[Math.floor(rand()*a.length)]!;

// Radii of the low, flooded shelves are also used for the water's edge.
export const shores = [
  [-7.73,-10.86,5.06,1.59],[-13.83,-7.6,3.91,2.31],[-14.56,-2.1,3.05,1.39],
  [-4.073,-9.72,1.86,.826],[12.9,-9.57,4.21,2.66],[7.24,-8.6,1.64,1.04],
  [12.73,-3.1,3.91,1.54],[9.16,1.08,2.17,.78],
  [-7.74,5.89,2.82,.829],[7.53,5.5,2.37,.896],[-5.66,7.29,1.916,.456],[5.35,7.65,2.29,.58],
] as const;

function shelf(b:Batch,[x,z,r,h]:typeof shores[number],rand:Rand) {
  const n=Math.ceil(12+r*4);
  const nodes=Array.from({length:n},(_,j)=>{
    const a=TAU*j/n;
    const pt=(k:number,y:number):Point=>[x+Math.sin(a)*k*r,y,z+Math.cos(a)*k*r];
    return [pt(1.01+rand()*.066,-.256),pt(.91+rand()*.124,h*(.28+rand()*.42)),
      pt(.828+rand()*.101,h*.88),pt(.79+rand()*.049,h)];
  });
  nodes.forEach((left,j)=>{
    const right=nodes[(j+1)%n]!;
    for(let k=0;k<3;k++){
      const palette=k<2?stones:moss;
      b.tri(left[k]!,right[k]!,right[k+1]!,pick(palette,rand));
      b.tri(left[k]!,right[k+1]!,left[k+1]!,pick(palette,rand));
    }
    b.tri(left[3]!,right[3]!,[x,h,z],pick(moss,rand));
    const pos=left[0]!,size=.19+rand()*.44;
    b.rock(at(pos,0,.32,0),[size,size*(.64+rand()),size*.86],pick(stones,rand),rand()*TAU);
    if(j%3===0) b.rock(left[1]!,[size*.66,size*.98,size*.91],pick(stones,rand),rand()*TAU);
  });
}

function fir(b:Batch,p:Point,h:number,rand:Rand,near=false) {
  b.column(at(p,0,.311*h,0),.044*h,.014*h,.81*h,'#392933',7);
  const tiers=near?7:4;
  for(let j=0;j<tiers;j++){
    const r=h*(.211-j*.144/tiers),y=h*(.202+j*.66/tiers);
    const top=at(p,0,y+h*(.413-.112*j/tiers),0);
    const n=near?13:7;
    const ring=Array.from({length:n},(_,i)=>{
      const a=i*TAU/n+j*2.53,s=r*(.7+rand()*.51);
      return at(p,s*Math.cos(a),y-rand()*h*.075,s*Math.sin(a));
    });
    const tint=pick(['#16354a','#135061','#275862','#225457','#173949'],rand);
    for(let i=0;i<n;i++){
      const v=ring[i]!,q=ring[(i+1)%n]!;
      b.tri(v,q,top,i%3?tint:'#204857');
      if(near){
        const e=at(v,(v[0]-p[0])*.345,-.041*h,(v[2]-p[2])*.345);
        b.tri(e,at(p,0,y+h*.157,0),q,i%2?'#226362':'#173c4c');
      }
    }
  }
}

function cliffs(b:Batch,rand:Rand){
  // Recess the central valley to preserve a long, dark sight line over the lake.
  for(const [k,z] of [-31,-49,-68,-91].entries()){
    let prev:Point[]|undefined;
    for(let i=-65;i<=65;i++){
      const x=i*(15-z)*.025,edge=Math.min(1,Math.abs(i)/29);
      const h=(15-z)*(.032+.013*k+edge*(.034+.032*k)+.021*Math.cos(i*.423+k*2.4)
        +.019*Math.sin(i*.649+k*3.2)+rand()*.025);
      const point:Point=[x,h,z+rand()*2.6];
      // Adjacent slices share the whole ridge profile down to the waterline.
      const slice:Point[]=[point,[x+Math.sin(i)*.918,h*(.68+.27*rand()),z+3+rand()*2],
        [x+.713,h*.491,z+6+rand()*5],[x,-.51,z+11+rand()*3]];
      if(prev){
        for(let j=0;j<3;j++){
          const pale=k>1 && j===0 && h>8.7;
          b.tri(prev[j]!,slice[j]!,prev[j+1]!,pale?'#8b93bf':'#353660');
          b.tri(slice[j]!,slice[j+1]!,prev[j+1]!,pale?'#686295':'#222941');
        }
      }
      if(k<2) fir(b,at(point,0,-.538,0),.92+rand()*1.98,rand);
      prev=slice;
    }
  }
  for(const s of [-1,1]) for(let i=0;i<40;i++){
    const x=s*(9+rand()*33),z=-27+rand()*11.5;
    const h=(1+rand()*4.5)*Math.min(Math.abs(x)/12,1.71);
    b.rock([x,-.61,z],[3.58,h,3.83],pick(stones,rand),rand()*TAU,true);
    for(let j=0;j<4;j++) fir(b,[x+rand()*2-1,h*.67-.58,z+rand()-.5],1.75+rand()*3.9,rand);
  }
  // Weathered natural arch, built from connected rings with a broken crown.
  const n=18;
  const rings=Array.from({length:n+1},(_,j)=>{
    const a=j*Math.PI/n;
    const x=10.64+3.58*Math.cos(a),y=-.27+5.147*Math.sin(a),z=-8.69-.87*Math.cos(a);
    const size=1.18+.34*Math.cos(a*2)+rand()*.252;
    return Array.from({length:9},(_,k):Point=>{
      const v=TAU*k/9,r=size*(.84+.33*rand());
      return [x+r*Math.cos(v)*Math.cos(a),y+r*Math.cos(v)*Math.sin(a),z+1.39*r*Math.sin(v)];
    });
  });
  for(let j=0;j<n;j++){
    const a=rings[j]!,c=rings[j+1]!;
    for(let k=0;k<9;k++){
      const l=(k+1)%9;
      b.tri(a[k]!,a[l]!,c[l]!,pick(stones,rand));
      b.tri(a[k]!,c[l]!,c[k]!,pick(stones,rand));
    }
    if(j>=3&&j<14){
      const top=a[0]!;
      b.rock(top,[.82,.391,.96],pick(moss,rand),j);
      if(j%3!==1) fir(b,top,1.244+rand()*1.907,rand,true);
    }
  }
}

function undergrowth(b:Batch,glow:Batch,rand:Rand){
  for(const [x,z,r,h] of shores){
    for(let j=0;j<Math.ceil(r*13);j++){
      const a=rand()*TAU;
      const base:Point=[x+Math.sin(a)*r*.784,h-.06,z+Math.cos(a)*r*.784];
      for(let k=0;k<8;k++){
        const u=2.4*k,dx=Math.cos(u),dz=Math.sin(u);
        const s=.13+.308*rand();
        const mid=at(base,s*dx,.69*s,s*dz);
        const tip=at(mid,s*dx*.381,s*.71,s*dz*.38);
        b.quad(base,at(mid,-dz*.071,0,dx*.071),tip,at(mid,dz*.071,0,-dx*.071),k%2?'#308778':'#287576');
      }
      if(j%3===0 && z>0){
        const stem=at(base,.076,.28+rand()*.347,0);
        b.beam(base,stem,.022,'#2b7664');
        for(let k=0;k<5;k++) {
          const a=k*TAU/5;
          b.rock(at(stem,.067*Math.sin(a),.014,.067*Math.cos(a)),[.048,.065,.085],
            j%2?'#bc7ca8':'#8e8fc7',a);
        }
        glow.rock(stem,[.042,.041,.042],glass);
      }
    }
  }
  for(const s of [-1,1]) for(let j=0;j<52;j++){
    const x=s*(2.3+rand()*3.7),z=5.2+rand()*3.2;
    const r=.08+.209*rand(),a=rand()*TAU;
    for(let i=1;i<12;i++){
      const pt=(i:number):Point=>[x+r*Math.sin(a+i*TAU/12),.024,z+r*Math.cos(a+i*TAU/12)];
      b.tri([x,.042,z],pt(i),pt(i+1),i<5?'#28675e':'#37836c');
    }
    if(j%9===0){
      for(let k=0;k<7;k++){
        const angle=k*TAU/7;
        b.rock([x+.076*Math.sin(angle),.101,z+.076*Math.cos(angle)],[.058,.097,.091],'#d2afd8',angle);
      }
      glow.rock([x,.154,z],[.054,.056,.054],brass);
    }
  }
}

export function nightHarbour() {
  const b=new Batch(),glow=new Batch(),rand=randomSequence(4179);
  cliffs(b,randomSequence(7348));
  for(const s of shores) shelf(b,s,rand);
  for(const [x,y,z,h] of [
    [-11.44,1.52,-10.45,5.71],[-10.56,1.52,-12.38,6.21],[-8.43,1.51,-13.72,5.42],
    [-6.99,1.53,-13.21,4.49],[-4.59,1.54,-12.78,3.91],[-4.01,.799,-9.18,1.91],
    [-12.96,2.29,-6.03,6.66],[-15.22,2.28,-6.52,7.43],[-13.846,1.37,-1.78,4.31],
    [13.35,2.61,-7.32,6.05],[15.4,2.64,-8.41,7.12],[12,1.5,-2.65,4.08],
    [10.02,.75,.33,3.56],[8.78,.75,.81,2.87],[9.05,.75,1.95,2.26],
    [7.05,1.01,-8.06,1.66],[-7.89,.81,5.94,5.72],[-6.71,.81,5.13,3.68],
    [7.73,.87,5.44,4.28],[6.86,.87,6.12,3.17],
  ] as const) fir(b,[x,y,z],h,rand,true);
  lighthouse(b,glow);
  cottage(b,glow);
  quay(b,glow);
  floats(b,glow);
  undergrowth(b,glow,rand);
  return {geometry:b.finish(),glow:glow.finish()};
}
