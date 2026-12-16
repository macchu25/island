import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

const dark = '#18182e', iron = '#435075', stone = '#525478', snow = '#c9e1ff';
const copper = '#be6e42', brass = '#f9ba62', wood = '#81463c', pine = '#102842';
export const windowLight = '#ffdd82';
export const lens = '#77f5ff';
export const scopePivot:Point = [-5.83,-1.29,.15];
const east:Point=[8.58,-4.75,-4.51];
export const chimney=at(east,.9,3.46,-.35);
const polar = (p:Point,a:number,r:number,h:number) => at(p,Math.sin(a)*r,h,Math.cos(a)*r);

// Distant ridgelines are in camera space. Each layer has its own crags and snowline.
export function ridges() {
  const b=new Batch(), rand=randomSequence(302);
  const pick=(a:string[])=>a[Math.floor(rand()*a.length)]!;
  for(let layer=0;layer<3;layer++){
    const y=-1.31-.16*layer, z=layer*1.5;
    const shade=[['#594776','#493e70','#634977'],['#393667','#282958','#443863'],['#1c244b','#292854','#202349']][layer]!;
    const ice=[['#f39ea6','#bb8eb9','#9f82b7'],['#9b86bd','#6e71a5','#757bb1'],['#4f5989','#475588','#393e71']][layer]!;
    for(let i=-9;i<=9;i++) {
      const x=i*2.3+(rand()-.5)*1.87;
      const h=(1.05+rand()*1.38+.82*Math.cos(x*.7+1.8))*(1-.23*layer);
      const apex:Point=[x,y+h,z+.2+rand()*.2];
      const base=(dx:number):Point=>[x+dx*h,y,z+.54+rand()*.1];
      const snowline=(p:Point,f:number):Point=>[x+(p[0]-x)*f,y+h*(1-f),z+.57];
      let foot=base(-1.81), tip=snowline(foot,.32);
      for(let k=0;k<11;k++){
        const next=base(-1.52+k*.34+rand()*.15);
        const edge=snowline(next,.14+rand()*.27);
        b.quad(foot,next,edge,tip,pick(shade));
        b.tri(apex,tip,edge,k<4 ? ice[2]! : pick(ice));
        foot=next;
        tip=edge;
      }
    }
  }
  for(let i=0;i<590;i++){
    const x=(rand()-.5)*40, y=-1.64-.079*Math.sin(x*1.93);
    b.rock([x,y,5],[.34,.13+rand()*.21,.15],'#151e40');
    if(rand()<.28) b.box([x,y+.11+rand()*.12,5.25],[.027+rand()*.036,.03,.015],'#ffb565');
  }
  return b.finish();
}

function dome(b:Batch,base:Point) {
  const cyl=(h:number,r:number,t:number,c:string,top=r)=>b.column(at(base,0,h,0),r,top,t,c,32);
  cyl(.08,2.29,.42,dark,2.22);
  cyl(.33,2.19,.16,stone);
  cyl(1.32,1.92,1.87,'#977579',1.81);
  cyl(.55,2.02,.18,copper);
  cyl(2.22,1.94,.2,dark);
  cyl(2.39,2.12,.16,copper);
  cyl(2.52,2.09,.11,snow);
  for(let i=0;i<16;i++){
    const a=i*TAU/16;
    const local=(r:number,h:number)=>polar(base,a,r,h);
    b.box(local(1.901,1.39),[.46,1.13,.16],dark,[0,a,0]);
    b.box(local(1.99,1.42),[.315,.86,.036],windowLight,[0,a,0]);
    for(const h of [1.27,1.65]) b.box(local(2.017,h),[.36,.045,.042],wood,[0,a,0]);
    b.box(local(1.97,.85),[.52,.096,.25],snow,[0,a,0]);
    b.column(polar(base,a+TAU/32,1.88,1.39),.077,.077,1.56,iron,7);
  }
  const coord=(a:number,t:number)=>polar(base,a,1.96*Math.cos(t),2.58+1.71*Math.sin(t));
  for(let i=0;i<24;i++){
    const a=i*TAU/24, c=(i+1)*TAU/24;
    for(let j=0;j<8;j++) {
      const t=j*Math.PI/16, u=t+Math.PI/16;
      const v=coord(a,t), w=coord(a,u);
      const shade=['#267283','#285f7d','#286783','#2b7585'][i%4]!;
      b.quad(v,coord(c,t),coord(c,u),w,j>6 ? snow : shade);
      if(i%2===0) b.beam(v,w,.062,j===7 ? snow : copper);
      if(j===0 || j===3) b.beam(v,coord(c,t),.061,brass);
    }
  }
  cyl(4.32,.44,.14,brass);
  cyl(4.47,.31,.19,dark,.23);
  cyl(4.69,.07,.39,brass);
  b.rock(at(base,0,4.91,0),[.1,.12,.1],windowLight);
  // A wide, braced slit across the roof for the telescope trunnion.
  for (let i=0;i<9;i++) {
    const a=i*.155,c=a+.155;
    const p=(v:number,x:number)=>at(base,x,2.6+1.78*Math.cos(v),2.01*Math.sin(v));
    b.quad(p(a,-.47),p(a,.47),p(c,.47),p(c,-.47),dark);
    for(const x of [-.49,.49]) b.beam(p(a,x),p(c,x),.11,brass);
  }
  for(let i=0;i<30;i++){
    const a=i*TAU/30;
    b.box(polar(base,a,2.114,2.4),[.057,i%5===0?.155:.082,.046],brass,[0,a,0]);
  }
}

// Local +X is the optical axis. The pivot follows the scanner in the sky.
export function telescope() {
  const b=new Batch();
  const tube=(x:number,r:number,h:number,c:string,top=r)=>
    b.column([x,0,0],r,top,h,c,24,[0,0,-Math.PI/2]);
  tube(.79,.34,2.26,dark,.46);
  tube(1.84,.46,1.84,'#b57546',.53);
  tube(1.86,.48,1.28,'#176376',.51);
  for(const x of [.12,.57,.84,1.13,2.55,2.74]) tube(x,x<1?.453:.56,.095,brass);
  tube(2.97,.62,.43,dark,.65);
  tube(3.16,.67,.156,brass);
  tube(3.25,.55,.05,'#174269');
  tube(3.285,.45,.043,'#2384aa');
  tube(3.31,.32,.032,lens);
  b.rock([3.36,.18,.075],[.033,.117,.113],'#f6ffff');
  for(const z of [-.44,.44]) b.beam([1.14,0,z],[2.68,0,z*1.16],.046,brass);
  b.column([.18,0,.46],.39,.39,.24,iron,16,[Math.PI/2,0,0]);
  for(let i=0;i<14;i++){
    const a=i*TAU/14;
    b.box([.18+.354*Math.sin(a),.354*Math.cos(a),.57],[.082,.125,.14],copper,[0,0,-a]);
  }
  b.column([.18,0,.62],.25,.25,.16,brass,16,[Math.PI/2,0,0]);
  b.column([.18,0,.712],.115,.115,.06,dark,10,[Math.PI/2,0,0]);
  for(const x of [1.4,2.12]) b.box([x,.51,0],[.1,.31,.15],dark);
  b.column([1.78,.696,0],.11,.15,1.26,brass,10,[0,0,-Math.PI/2]);
  return b.finish();
}

function chalet(b:Batch,p:Point) {
  const q=(x:number,y:number,z:number)=>at(p,x,y,z);
  b.box(q(0,.78,0),[2.58,1.56,1.97],wood);
  for(let i=0;i<7;i++) b.box(q(0,.21*i+.12,1),[2.68,.045,.055],'#532f38');
  for(const s of [-1,1]){
    for(let i=0;i<9;i++){
      const z=(i-4)*.287;
      b.box(q(s*.79,2.04,z),[2.08,.19,.29],dark,[0,0,-s*.64]);
      b.box(q(s*.79,2.18,z),[2.08,.159,.29],snow,[0,0,-s*.64]);
    }
    b.box(q(s*.821,.9,1.039),[.61,.64,.12],dark);
    b.box(q(s*.821,.9,1.116),[.46,.49,.048],windowLight);
    b.box(q(s*.821,.9,1.16),[.049,.58,.04],wood);
    b.box(q(s*.821,.9,1.16),[.54,.05,.04],wood);
  }
  b.tri(q(-1.31,1.53,1),q(1.31,1.53,1),q(0,2.78,1),wood);
  b.box(q(0,1.98,1.12),[.37,.39,.11],windowLight);
  b.box(q(0,.66,1.07),[.56,1.32,.15],dark);
  b.box(q(0,.72,1.16),[.4,1.15,.06],'#57303a');
  b.box(q(0,1.01,1.21),[.24,.32,.03],windowLight);
  b.box(q(0,.12,1.31),[.9,.16,.49],wood);
  b.box(q(0,.04,1.6),[1,.1,.31],snow);
  b.rock(q(.12,.6,1.23),[.045,.045,.05],brass);
  b.box(q(.9,2.66,-.35),[.34,1.32,.36],wood);
  b.box(q(.9,3.34,-.35),[.49,.18,.54],snow);
}

const bridgeEnds:Point[]=[[-3.34,-4.77,-1.54],[5.27,-4.61,-4.42]];
const crossing = (t:number,s:number,h:number):Point => [
  -3.34+8.61*t+.24*s,-4.77+.16*t-.55*Math.sin(t*Math.PI)+h,-1.54-2.88*t+s,
];

export function observatory() {
  const b=new Batch(), rand=randomSequence(53718);
  const glow:Point[]=[];
  const pick=(colors:string[])=>colors[Math.floor(rand()*colors.length)]!;
  const rock=['#22213c','#282542','#353559','#434169'];
  function fir(p:Point,h:number) {
    b.column(at(p,0,.28*h,0),h*.063,h*.027,.56*h,wood,7);
    const lean=(rand()-.5)*.16;
    for(let i=0;i<5;i++){
      const root=at(p,h*lean*i*.16,h*(.15+i*.15),0);
      const r=h*(.24-i*.033);
      const tip=at(root,h*lean*.23,h*(.44-i*.035),0);
      const edge=(j:number)=>polar(root,j*TAU/10+i,r*(1-.24*(j%2)),(j%2)*h*.053);
      for(let k=0;k<10;k++) {
        const a=edge(k), c=edge(k+1);
        b.tri(a,c,tip,pick([pine,'#17223f','#16355a']));
        if(i>0 || k%2) b.tri(at(a,0,.079*h,0),at(c,0,.079*h,0),at(tip,0,.028*h,0),
          pick(['#a5bce5','#a4b3e1','#7893bc','#b8c9ed']));
      }
    }
  }
  function bluff(p:Point,r:number) {
    b.column(at(p,0,-2.06,0),r*1.18,r,4,rock[0]!,13);
    b.column(at(p,0,-.05,0),r*1.05,r,.23,snow,13);
    for(let i=0;i<31;i++){
      const a=i*TAU/31;
      const q=polar(p,a,r*(.93+rand()*.12),rand()*.27-.24);
      const w=.32+rand()*.55;
      b.rock(at(q,0,-1.72,0),[w,1.93,w*1.34],pick(rock),a);
      b.rock(q,[w*1.06,.3,w*1.34],pick([snow,'#acbfe6','#95acd7']),a);
    }
  }
  const west:Point=[scopePivot[0],-4.84,-1.53];
  bluff(west,3.63);
  bluff(east,3.73);
  dome(b,west);
  chalet(b,east);
  for(let i=0;i<9;i++){
    const a=i*.17;
    b.rock(at(east,-3.11+3.08*(1-Math.cos(a)),.08,1.98*Math.sin(a)),[.29,.049,.24],stone,i);
  }
  for(let i=0;i<7;i++){
    const pos=at(east,-2.46+i*.72,.04,2.36-.026*(i-3)**2);
    b.column(at(pos,0,.24,0),.056,.062,.51,wood,6);
    b.rock(at(pos,0,.52,0),[.106,.068,.091],snow);
    if(i<6) b.beam(at(pos,0,.39,0),at(pos,.72,.39,-.026*(2*i-5)),.076,wood);
  }
  for(const x of [-.821,.821]) glow.push(at(east,x,.9,1.31));
  glow.push(at(east,0,1.98,1.3),at(east,0,1,1.28));
  for(let i=-3;i<=3;i++) glow.push(polar(west,i*TAU/16,2.17,1.42));
  for(const edge of bridgeEnds) {
    for(const s of [-.52,.52]) b.column(at(edge,0,-.09,s),.12,.12,2.27,dark,8);
  }
  for(let i=0;i<39;i++) {
    const t=i/38;
    b.box(crossing(t,0,0),[.219,.14,1.22],pick([wood,'#995344','#88513d']),[0,.32,0]);
  }
  for(const side of [-.47,.47]) {
    const line=(t:number)=>crossing(t,side,1.04-.33*Math.sin(Math.PI*t));
    for(let i=0;i<20;i++){
      const t=i/20;
      b.beam(line(t),line(t+.05),.043,dark);
      b.beam(crossing(t,side,-.1),crossing(t+.05,side,-.1),.11,wood);
      if(i%2===0) b.beam(crossing(t,side,-.25),line(t),.083,wood);
      if(side>0 && i%2===1) {
        const pos=at(line(t),0,-.16,0);
        b.beam(pos,line(t),.033,dark);
        b.rock(pos,[.082,.117,.082],windowLight);
        glow.push(pos);
      }
    }
  }
  for(const s of [-1,1]){
    for(let i=0;i<13;i++) {
      const p:Point=[s*(9.6+rand()*7.7),-4.18-rand()*1.35,rand()*7.3-6];
      b.rock(at(p,0,-1.73,0),[2.19,1.93,1.98],pick(rock),rand());
      b.rock(p,[2.14,.49,1.93],snow,rand());
      if(i%2===0) fir(at(p,0,.16,0),2.41+rand()*3.41);
    }
    for(let i=0;i<13;i++){
      const p:Point=[s*(.55+rand()*15.4),-4.72+rand()*.58,7.87+rand()*2.9];
      b.rock(at(p,0,-1.1,0),[2,1.37,2.35],pick(rock),rand());
      b.rock(p,[2.1,.41,2.36],pick([snow,'#93a7d1']),rand());
      if(Math.abs(p[0])>6 && i%2===0) fir(p,1.55+rand()*2.73);
    }
  }
  for(const [x,y,z,h] of [[-9.06,-4.78,-1.24,3.84],[-8.05,-4.94,1,2.28],[6,-4.75,-5.86,2.86],
    [6.91,-4.71,-6.44,3.59],[9.9,-4.83,-2.69,2.45],[5.67,-4.23,7.5,2.21],[-3.37,-5.1,.36,1.45]] as const) {
    fir([x,y,z],h);
  }
  return {geometry:b.finish(),glow};
}
