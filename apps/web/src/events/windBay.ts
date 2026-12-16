import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

const wood='#87402b', teak='#ba6535', bamboo='#f6b153', ink='#322733', ivory='#fff1c7';
const red='#ce3d24', blue='#147282', blueBlack='#153c52';
const pick=(colors:string[],random:()=>number)=>colors[Math.floor(random()*colors.length)]!;

function hull(b:Batch) {
  const ribs=24;
  const plank=(u:number,side:number,t:number):Point=>{
    const beam=(1-Math.pow(Math.abs(u),2.43))*(.36+.23*t);
    return [u*(1.57+.31*t),-.21+.64*t+.32*Math.pow(Math.abs(u),3.2),side*beam];
  };
  for(let j=0;j<ribs;j++){
    const a=j/12-1,c=(j+1)/12-1;
    for(const s of [-1,1]){
      for(let k=0;k<6;k++){
        const y=k/6;
        b.quad(plank(a,s,y),plank(c,s,y),plank(c,s,y+1/6),plank(a,s,y+1/6),
          [ink,red,blueBlack,wood,teak,wood][k]!);
      }
      for(const t of [.36,.79,1]){
        b.beam(plank(a,s,t),plank(c,s,t),t===1?.072:.031,t===.79?ivory:ink);
      }
      if(j%3===0) b.beam(plank(a,s,.47),plank(a,s,1),.051,ink);
    }
    b.quad(plank(a,1,.96),plank(c,1,.96),plank(c,-1,.96),plank(a,-1,.96),j%2?teak:'#985537');
  }
}

// Sail sections are sewn between slanted bamboo battens. The middle of each
// panel bows under wind pressure while the luff stays attached to the mast.
function sailcloth(b:Batch,x:number,y:number,w:number,h:number,main:boolean) {
  const p=(u:number,t:number):Point=>{
    const span=w*(1-.38*t*t);
    const bell=Math.sin(Math.PI*u)*(.17+.11*t)*w;
    return [x+span*u,y+h*t+u*(.13+.42*t*t)*h,.065+bell+.09*u];
  };
  const panels=main?7:5;
  for(let j=0;j<=panels;j++){
    const t=j/panels,v=(j+1)/panels;
    const color=main ? ['#d94c27','#ea602b','#f78236','#ffcb79','#fc9040','#ea6528','#cf4222'][j] : j===2?red:ivory;
    for(let k=0;k<9;k++) {
      const u=k/9,q=(k+1)/9;
      b.beam(p(u,t),p(q,t),j===0||j===panels?.046:.023,j===0||j===panels?ink:wood);
      if(j<panels) b.quad(p(u,t),p(q,t),p(q,v),p(u,v),color!);
    }
    if(j<panels) b.beam(p(1,t),p(1,v),.027,wood);
  }
  b.column([x,(y+h+.61)/2,0],.065,.04,y+h-.27,ink,9);
  b.beam([x,y+h+.12,0],p(1,1),.021,ink);
  b.beam([x,y+h,0],p(1,0),.012,ink);
  for(const t of [0,.55,1]) b.column([x,y+t*h,0],.081,.081,.072,bamboo,8);
}

export function surveyJunk() {
  const b=new Batch();
  hull(b);
  sailcloth(b,.49,.95,-1.64,1.37,true);
  sailcloth(b,1.45,.87,-.8,.86,false);
  // Cabin, weathered roof boards and a sampler in its own cradle.
  b.box([-.88,.65,0],[.97,.54,.76],wood);
  for(const z of [-.39,.39]){
    b.box([-.9,.69,z],[.74,.245,.04],blueBlack);
    for(const x of [-1.22,-.9,-.57]) b.box([x,.69,z],[.044,.29,.055],bamboo);
  }
  for(let i=0;i<8;i++) b.box([-.88,.96-.013*(i-3.5)**2,(i-3.5)*.129],[1.17,.069,.136],
    i%2?'#217c7b':'#216b70',[.18*(i-3.5),0,0]);
  b.column([.029,.59,.25],.16,.148,.32,blue,12);
  b.column([.029,.78,.25],.146,.13,.1,bamboo,12);
  for(const z of [-.48,.48]){
    b.beam([.49,2.43,0],[.015,.45,z],.02,ink);
    b.beam([1.45,1.73,0],[1.12,.49,z*.87],.016,ink);
    b.rock([-.2,.44,z],[.101,.164,.095],ivory);
  }
  b.beam([-1.72,.74,0],[-1.8,1.78,0],.052,wood);
  b.tri([-1.8,1.78,0],[-2.36,1.68,.08],[-1.78,1.46,0],red);
  b.beam([1.5,.63,0],[2.17,.91,0],.075,ink);
  b.beam([2.17,.91,0],[1.45,1.85,0],.018,wood);
  b.beam([.49,2.44,0],[1.45,1.85,0],.016,ink);
  return b.finish();
}

export function gull() {
  const b=new Batch();
  b.rock([0,0,0],[.16,.066,.063],ivory);
  for(const s of [-1,1]) {
    b.tri([.1,0,0],[0,.125,s*.23],[-.13,0,0],ivory);
    b.tri([0,.125,s*.23],[-.12,.092,s*.216],[-.21,-.026,s*.47],blueBlack);
    b.tri([0,.125,s*.23],[-.13,0,0],[-.12,.092,s*.216],ivory);
  }
  return b.finish();
}

export const headlands = [
  [-11.15,-5.6,3.66,5.8],[-12.45,-10.56,3.46,8.4],
  [-8.86,-9.76,2.34,4.96],[-10.31,-14.3,2.97,6.28],
  [14.83,-11.74,4.35,7.7],[9.47,-14.86,3.28,5.48],[15.6,-6.1,2.93,5.7],
  [-9.44,2.63,2.58,1.52],[10.26,2.22,3.01,1.76],
] as const;

function karst(b:Batch,x:number,z:number,r:number,height:number,rand:()=>number,near:boolean) {
  const rock=['#54636a','#485868','#51666b','#687475','#879591','#536370'];
  const leaves=['#32634c','#508242','#688c3f','#8eaa3e','#34725a','#255b51'];
  const n=near?29:15;
  // A separate seed for weathering leaves the coastline and islet positions intact.
  const detail=randomSequence(Math.abs(Math.round(x*771+z*527)));
  const ring=(a:number,rad:number,h:number):Point=>[x+Math.sin(a)*rad,h,z+.85*Math.cos(a)*rad];
  const ridge=Array.from({length:n},(_,i)=>{
    const a=i*TAU/n;
    const radius=r*(.89+rand()*.19+.09*Math.cos(a*3));
    const h=height*(.78+rand()*.17+.114*Math.sin(a*3));
    return [
      ring(a,radius*.97,-.22),
      ring(a,radius*.96,.114+rand()*.062),
      ring(a,radius*1.02,h*.145+.13),
      ring(a+.04,radius*(.79+.2*rand()),h*.55),
      ring(a+.08,radius*(.44+rand()*.37),h*.88),
      ring(a+.18,radius*.36,h),
    ];
  });
  for(let i=0;i<n;i++) {
    const a=ridge[i]!,c=ridge[(i+1)%n]!;
    const face=pick(rock,rand);
    for(let j=0;j<5;j++) {
      const col=j===0?'#213e44':j===1?'#394850':j===4?pick(leaves,rand):face;
      b.tri(a[j]!,c[j]!,c[j+1]!,col);
      b.tri(a[j]!,c[j+1]!,a[j+1]!,j===3?pick(rock,rand):col);
    }
    b.tri(a[5]!,c[5]!,[x,height,z],pick(leaves,rand));
    if(!near) {
      if(z < -46) continue;
      const scale=(.092+detail()*.16)*r;
      for(const k of [4,5]) b.rock(a[k]!,[scale,scale*.65,scale],pick(leaves,detail),i);
      if(i%2===0) {
        b.rock(a[2]!,[scale*.73,.15*height,scale],face,i);
        b.rock(a[1]!,[scale,scale*.52,scale],pick(rock,detail),i);
        b.rock(a[3]!,[scale*.63,.2*height,scale*.72],pick(rock,detail),i);
        b.rock(at(a[3]!,0,height*.131,0),[scale*.69,scale*.57,scale*.73],pick(leaves,detail),i);
      }
      continue;
    }
    const scale=(.12+rand()*.128)*r;
    for(const k of [4,5]) b.rock(a[k]!,[scale,scale*(.55+rand()*.4),scale*.9],pick(leaves,rand),rand()*TAU);
    if(i%3===0) {
      const ledge=a[3]!;
      b.rock(at(ledge,0,-.53*scale,0),[scale,.69*scale,scale],face,i);
      b.rock(ledge,[scale*.91,.37*scale,scale*.91],pick(leaves,rand),i);
      for(let j=0;j<4;j++) {
        const p=at(ledge,scale*(detail()-.5),.14*scale,scale*(detail()-.5));
        b.rock(p,[scale*.55,scale*.49,scale*.59],pick(leaves,detail),j);
      }
    }
    if(i%2===0) b.rock(a[2]!,[scale*.5,height*(.08+rand()*.17),scale*.55],face,i);
    b.rock(a[1]!,[scale*.83,scale*.53,scale],pick(rock,rand),i);
  }
}

function palm(b:Batch,p:Point,h:number,s:number) {
  const trunk=(u:number):Point=>at(p,s*h*(.32*u-.12*u*u),h*u,.11*Math.sin(u*3));
  for(let i=0;i<11;i++) {
    b.beam(trunk(i/11),trunk((i+1)/11),(.071-.002*i)*h,i%3?wood:'#63342b');
  }
  const crown=trunk(1);
  for(let i=0;i<11;i++) {
    const a=i*2.4;
    const v=(t:number,d:number):Point=>{
      const w=d*Math.sin(Math.PI*t)*.074*h;
      return at(crown,h*.53*t*Math.cos(a)-w*Math.sin(a),h*(.22*Math.sin(t*2.7)-t*(.066+.07*(i%4)))-Math.abs(w)*.6,
        h*.53*t*Math.sin(a)+w*Math.cos(a));
    };
    for(let k=0;k<5;k++) {
      const t=k/5, next=t+.2;
      for(const side of [-1,1]) b.quad(v(t,0),v(next,0),v(next,side),v(t,side),
        side>0 ? ['#8fbd45','#c4ca4c','#579d4c'][i%3]! : '#317849');
    }
  }
  b.rock(at(crown,-.1,-.11,.08),[.14,.17,.14],wood);
}

function house(b:Batch,x:number,z:number,roof:string) {
  const p=(u:number,h:number,v:number):Point=>[x+u,h,z+v];
  for(const s of [-1,1]) for(const t of [-1,1]){
    b.column(p(.94*s,.27,t*.72),.107,.094,1.22,ink,7);
    b.beam(p(.94*s,.045,t*.72),p(.32*s,.864,t*.72),.085,wood);
  }
  b.box(p(0,.88,0),[2.34,.16,1.92],teak);
  b.box(p(0,1.64,0),[1.978,1.41,1.58],wood);
  for(let i=0;i<10;i++){
    b.box(p(0,1.03+i*.14,0),[2,.136,1.63],i%3 ? '#d29454':'#c4884c');
  }
  b.tri(p(-1,2.29,.819),p(1,2.29,.819),p(0,3.106,.819),teak);
  b.box(p(0,2.31,.865),[2.14,.105,.11],wood);
  b.box(p(0,2.67,.86),[.09,.72,.1],wood);
  for(const s of [-1,1]) {
    b.box(p(.62*s,1.69,.826),[.55,.54,.074],ivory);
    b.box(p(.62*s,1.69,.872),[.413,.433,.06],blueBlack);
    b.box(p(.62*s,1.69,.913),[.047,.43,.043],bamboo);
    b.box(p(.62*s,1.69,.91),[.44,.041,.043],bamboo);
    b.box(p(.62*s,1.407,.909),[.623,.07,.176],wood);
    b.beam(p(0,3.055,.87),p(.85*s,2.31,.87),.085,wood);
    b.box(p(.969*s,1.68,.82),[.105,1.46,.1],wood);
    for(let i=0;i<11;i++) {
      const q=p(.624*s,2.672,(i-5)*.204);
      b.box(q,[1.57,.116,.21],roof,[0,0,-s*.61]);
      b.beam(at(q,-.631*s,.512,0),at(q,.638*s,-.382,0),.046,wood);
    }
    b.beam(p(0,3.17,1.153),p(1.277*s,2.28,1.153),.09,ivory);
  }
  b.box(p(0,1.47,.86),[.499,1.07,.12],wood);
  b.box(p(0,1.73,.934),[.326,.357,.03],blueBlack);
  b.box(p(0,3.15,0),[.128,.118,2.36],ink);
  b.column(p(.16,1.374,.934),.032,.032,.062,bamboo,8);
}

function wharf(b:Batch) {
  house(b,9.33,-6.13,'#d94527');
  house(b,11.98,-6.13,'#156866');
  house(b,7.84,-9.58,'#ba512d');
  // Return walkway from the quay to the rear stilt house.
  for(let i=0;i<13;i++) {
    b.box([7.72,.814,-5.18-i*.274],[.84,.112,.268],i%2 ? teak:wood);
  }
  for(const x of [7.39,8.04]){
    b.box([x,.71,-6.87],[.12,.13,3.75],wood);
    for(const z of [-5.17,-7.12,-8.49]) b.column([x,.32,z],.072,.072,.82,ink,7);
  }
  for(let i=4;i<27;i++) {
    const x=6.16+i*.27;
    b.box([x,.805,-4.28],[.264,.112,1.53],i%3 ? '#a46340':wood);
    if(i%4===0){
      for(const z of [-4.91,-3.62]) {
        b.column([x,.51,z],.085,.088,1.38,ink,7);
        b.column([x,1.09,z],.107,.109,.109,bamboo,8);
      }
    }
  }
  for(const z of [-4.91,-3.62]) b.box([10.21,.684,z],[6.21,.16,.14],wood);
  for(const x of [9.33,11.98]) b.box([x,.89,-5.11],[.88,.09,.36],wood);
  for(let i=0;i<3;i++){
    const x=i===0 ? 9.98 : 10.54, y=i===2 ? 1.683 : 1.134;
    b.box([x,y,-4.19],[.516,.52,.517],teak);
    for(const dx of [-.2,.2]) b.box([x+dx,y,-4.19],[.058,.549,.536],ink);
  }
  const p=(t:number):Point=>[7.28+3.58*t,3.245-1.86*t*(1-t),-3.84];
  for(const x of [7.28,10.86]) b.column([x,1.986,-3.84],.053,.046,2.81,wood,8);
  for(let k=0;k<14;k++) {
    const a=p(k/14),c=p((k+1)/14);
    b.beam(a,c,.019,ink);
    b.tri(a,c,at(a,.13,-.29,.088),[ivory,red,blue,bamboo][k%4]!);
  }
}

export function bayTerrain() {
  const b=new Batch(),rand=randomSequence(9658);
  for(let i=0;i<36;i++) {
    const x=rand()*118-59, z=-49-rand()*44;
    karst(b,x,z,2+rand()*6.72,(3+rand()*11)*(.53+.5*Math.min(1,Math.abs(x)/20)),rand,false);
  }
  for(const s of [-1,1]) {
    for(let i=0;i<9;i++) {
      const x=s*(7.71+rand()*23.6);
      karst(b,x,-18-rand()*28,1.8+rand()*3.65,3.67+rand()*9.3,rand,false);
    }
  }
  for(const [x,z,r,h] of headlands) karst(b,x,z,r,h,rand,true);
  wharf(b);
  for(const [x,y,z,h,s] of [[-7.74,.83,-6.44,3.01,1],[-8.62,.75,-3.86,3.78,1],
    [-8.2,.83,2.79,3.62,1],[-9.23,.86,2.99,4.62,1],[9.04,.94,2.41,3.69,-1],
    [10.11,1.23,2.94,5.2,-1],[7.84,1.1,-11.83,3.87,1],[11.48,.82,-10.17,4.62,-1]] as const) {
    b.rock([x,y*.4,z],[.72,y*.95,.73],'#475966');
    b.rock([x,y*.88,z],[.66,.33,.58],'#639143');
    palm(b,[x,y,z],h,s);
  }
  return b.finish();
}
