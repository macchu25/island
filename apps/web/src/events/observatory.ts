import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

const dark = '#18182e', iron = '#435075', stone = '#525478', snow = '#c9e1ff';
const copper = '#be6e42', brass = '#f9ba62', wood = '#81463c', pine = '#102842';
export const windowLight = '#ffd092';
export const lanternGlass = '#fff1be';
const towerBase:Point=[-6.92,-4.84,-2.86];
export const scopePivot:Point=[-3.94,-2.49,-.02];
export const cameraPitch=.295;
// The telescope pivots around the fixed Z axle. A world Y unit projects to
// cos(pitch) screen units when the camera looks down on the viewing deck.
export const scopeAngle = (dx:number,dy:number) => Math.atan2(dy/Math.cos(cameraPitch),dx);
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

// A hooded lantern hangs from a hook. The warm pane, spill and halo all
// share the same centre, including on the sloping spans of the bridge.
function lantern(b:Batch,hook:Point,size=1) {
  const c=at(hook,0,-.29*size,0);
  const part=(y:number,r:number,t:number,h:number,color:string)=>
    b.column(at(c,0,y*size,0),r*size,t*size,h*size,color,8);
  part(.23,.021,.021,.15,dark);
  part(.153,.16,.05,.106,iron);
  part(.098,.158,.158,.027,copper);
  part(-.016,.093,.111,.21,lanternGlass);
  part(-.14,.13,.136,.054,dark);
  for(const side of [-1,1]) {
    b.beam(at(c,side*.087*size,-.137*size,.047*size),at(c,side*.103*size,.1*size,.047*size),.018*size,wood);
  }
  return c;
}

function wallLight(b:Batch,p:Point) {
  b.box(p,[.135,.43,.11],dark);
  const hook=at(p,0,.17,.36);
  b.beam(at(p,0,.17,0),hook,.06,iron);
  b.beam(p,at(hook,0,0,-.095),.04,copper);
  return lantern(b,hook);
}

function dome(b:Batch) {
  const cyl=(h:number,r:number,t:number,c:string,top=r)=>b.column(at(towerBase,0,h,0),r,top,t,c,32);
  // Dressed stone plinth and a timber lantern floor.
  cyl(.14,1.765,.46,dark,1.748);
  cyl(.44,1.748,.24,stone);
  cyl(1.54,1.59,2.06,'#977d7b');
  cyl(.61,1.69,.125,iron);
  cyl(2.52,1.7,.16,wood);
  cyl(2.65,1.82,.16,iron);
  cyl(2.765,1.85,.077,snow);
  cyl(2.83,1.74,.085,copper);
  for(let i=0;i<24;i++){
    const a=i*TAU/24;
    for(const j of [0,1]){
      const u=a+j*TAU/48;
      b.box(polar(towerBase,u,1.78,.22+.204*j),[.46,.192,.114],
        [stone,'#74677a','#48516c'][(i+2*j)%3]!,[0,u,0]);
    }
    b.box(polar(towerBase,a,1.695,2.39),[.086,.21,.29],wood,[0,a,0]);
    b.box(polar(towerBase,a,1.744,2.83),[.042,.058,.04],brass,[0,a,0]);
  }
  for(let i=0;i<10;i++) {
    const a=i*TAU/10;
    const local=(r:number,h:number)=>polar(towerBase,a,r,h);
    const board=(r:number,h:number,sz:Point,color:string)=>b.box(local(r,h),sz,color,[0,a,0]);
    b.column(polar(towerBase,a+TAU/20,1.57,1.54),.082,.084,1.87,wood,7);
    if(!i) continue;
    board(1.585,1.6,[.565,1.13,.108],wood);
    board(1.654,1.61,[.413,.945,.043],i%3===0 ? '#304469' : windowLight);
    board(1.69,1.61,[.044,.98,.048],wood);
    for(const h of [1.45,1.89]) board(1.69,h,[.46,.052,.053],wood);
    board(1.64,1.033,[.63,.093,.25],snow);
  }
  const entry=(x:number,y:number,z:number)=>at(towerBase,x,y,z);
  b.box(entry(0,1.24,1.644),[.86,1.76,.21],dark);
  for(let i=0;i<5;i++) b.box(entry((i-2)*.139,1.23,1.765),[.133,1.56,.079],i%2 ? wood:'#704038');
  for(const h of [.69,1.25]) b.box(entry(0,h,1.82),[.69,.061,.035],dark);
  b.box(entry(0,1.69,1.82),[.42,.36,.042],windowLight);
  b.box(entry(0,1.69,1.85),[.047,.37,.036],wood);
  b.rock(entry(.215,1.08,1.875),[.057,.055,.065],brass);
  for(const s of [-1,1]){
    b.beam(entry(s*.51,1.96,1.55),entry(s*.51,2.27,2.04),.074,wood);
  }
  b.box(entry(0,2.29,1.855),[1.35,.135,.82],dark,[.18,0,0]);
  b.box(entry(0,2.365,1.855),[1.375,.086,.84],snow,[.18,0,0]);
  for(let j=0;j<3;j++) b.box(entry(0,.365-.121*j,1.99+.259*j),[1.26,.18,.36],stone);
  // Segmented copper shutter, closed when using the outdoor refractor.
  const coord=(a:number,t:number)=>polar(towerBase,a,1.698*Math.cos(t),2.87+1.54*Math.sin(t));
  for(let i=0;i<32;i++){
    const a=i*TAU/32, c=(i+1)*TAU/32;
    for(let j=0;j<10;j++) {
      const t=j*Math.PI/20, u=t+Math.PI/20;
      const v=coord(a,t), w=coord(a,u);
      const color=['#315e71','#2b536c','#28526a','#356780'][i%4]!;
      b.quad(v,coord(c,t),coord(c,u),w,j>=8 ? snow : color);
      if(i%2===0) b.beam(v,w,.044,j>=8 ? snow : '#955546');
      if(j===0 || j===4) b.beam(v,coord(c,t),.045,copper);
    }
  }
  for(let k=0;k<16;k++) {
    const a=k*Math.PI/16, c=(k+1)*Math.PI/16;
    const p=(x:number,t:number)=>at(towerBase,x,2.875+1.57*Math.sin(t),1.739*Math.cos(t));
    for(const x of [-.32,.32]){
      b.quad(p(0,a),p(x,a),p(x,c),p(0,c),'#243b57');
      b.beam(p(x,a),p(x,c),.062,copper);
    }
    b.beam(p(0,a),p(0,c),.044,dark);
    if(k%2===0) b.beam(p(-.32,a),p(.32,a),.03,iron);
  }
}

// The fixed deck and both bearings are independent of the rotating tube.
function viewingDeck(b:Batch) {
  const p=(x:number,y:number,z:number)=>at(scopePivot,x,y,z);
  for(const x of [-.93,.93]) for(const z of [-.79,.79]){
    b.box(p(x,-2.27,z),[.175,.67,.17],wood);
    b.box(p(x,-2.24,z),[.25,.17,.25],stone);
  }
  for(const z of [-.83,.83]) b.box(p(0,-2.09,z),[2.43,.21,.126],wood);
  for(let i=0;i<11;i++) b.box(p(0,-1.947,(i-5)*.184),[2.5,.12,.172],i%2 ? '#8a5142':'#a2654c');
  for(let j=0;j<2;j++) b.box(p(-1.35-j*.221,-2.066-.12*j,0),[.24,.15,1.27],wood);
  b.column(p(0,-1.818,0),.59,.56,.157,dark);
  b.column(p(0,-1.641,0),.394,.32,.23,'#52627b');
  b.column(p(0,-1.519,0),.388,.388,.089,brass);
  b.column(p(0,-1.41,0),.46,.46,.14,iron);
  for(let i=0;i<8;i++){
    const a=i*TAU/8;
    b.column(polar(scopePivot,a,.469,-1.72),.048,.048,.082,iron,6);
  }
  // Trunnion axis runs through both cheeks and the centre of the tube.
  for(const s of [-1,1]){
    b.box(p(0,-1.41,.315*s),[.47,.143,.39],dark);
    for (const x of [-.163,.163]) b.beam(p(x,-1.36,.418*s),p(0,0,.418*s),.117,iron,.148);
    b.box(p(0,-.866,.418*s),[.295,.082,.166],copper);
    b.column(p(0,0,s*.411),.216,.216,.184,brass,16,[Math.PI/2,0,0]);
    b.column(p(0,0,s*.532),.119,.119,.065,dark,12,[Math.PI/2,0,0]);
  }
}

// Long, narrow refractor with an eyepiece, balance collar and recessed objective.
// The glass reflects the night sky and has no emissive component.
export function telescope() {
  const b=new Batch();
  const tube=(x:number,r:number,h:number,c:string,top=r)=>
    b.column([x,0,0],r,top,h,c,24,[0,0,-Math.PI/2]);
  tube(.588,.187,2.478,'#b7c6d4',.258);
  for(const x of [-.49,.41,1.52]) tube(x,x>1?.266:.228,.085,copper);
  tube(-.688,.147,.196,iron);
  tube(-.521,.259,.183,'#2e394f');
  tube(-.616,.261,.035,brass);
  tube(-.924,.083,.336,brass);
  tube(-1.129,.134,.111,dark);
  tube(.035,.263,.53,'#304358');
  tube(-.222,.271,.062,brass);
  tube(.295,.271,.062,brass);
  b.column([0,0,0],.096,.096,1.135,iron,16,[Math.PI/2,0,0]);
  tube(1.87,.272,.182,brass,.33);
  tube(2.154,.34,.46,'#215164',.347);
  tube(2.367,.355,.064,copper);
  tube(2.402,.301,.022,dark);
  tube(2.418,.243,.016,'#355787');
  for (const x of [.61,1.23]) b.box([x,.292,0],[.081,.166,.086],iron);
  b.column([.91,.413,0],.073,.084,1.095,brass,12,[0,0,-Math.PI/2]);
  b.column([1.438,.413,0],.1,.1,.106,dark,12,[0,0,-Math.PI/2]);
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

const crossing = (t:number,s:number,h:number):Point => [
  -2.84+8.11*t+.3*s,-4.68+.1*t-.55*Math.sin(t*Math.PI)+h,-1.99-2.43*t+s,
];

export function observatory() {
  const b=new Batch(), rand=randomSequence(53718);
  const lanterns:Point[]=[];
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
  const west:Point=[-5.96,-4.84,-1.53];
  bluff(west,3.78);
  bluff(east,3.73);
  dome(b);
  viewingDeck(b);
  chalet(b,east);
  for(let i=0;i<9;i++){
    const a=i*.17;
    b.rock(at(east,-3.11+3.08*(1-Math.cos(a)),.08,1.98*Math.sin(a)),[.29,.049,.24],stone,i);
  }
  for(let i=0;i<6;i++){
    const pos=at(east,-2.46+i*.72+(i>2?.8:0),.04,2.36-.026*(i-3)**2);
    b.column(at(pos,0,.24,0),.056,.062,.51,wood,6);
    b.rock(at(pos,0,.52,0),[.106,.068,.091],snow);
    if(i!==2 && i<5) b.beam(at(pos,0,.39,0),at(pos,.72,.39,-.026*(2*i-5)),.076,wood);
  }
  const entrances=[
    wallLight(b,at(towerBase,.544,1.839,1.522)),
    wallLight(b,at(east,-.427,1.36,1.045)),
  ];
  for(const t of [0,1]) {
    for(const s of [-.47,.47]){
      b.column(crossing(t,s,-.09),.12,.12,2.39,dark,8);
      b.column(crossing(t,s,1.11),.151,.151,.1,copper,8);
    }
  }
  for(let i=0;i<39;i++) {
    const t=i/38;
    b.box(crossing(t,0,0),[.21,.14,1.22],pick([wood,'#995344','#88513d']),[0,.291,0]);
  }
  for(const side of [-.47,.47]) {
    const line=(t:number)=>crossing(t,side,1.04-.19*Math.sin(Math.PI*t));
    for(let i=0;i<20;i++){
      const t=i/20;
      b.beam(line(t),line(t+.05),.043,dark);
      b.beam(crossing(t,side,-.1),crossing(t+.05,side,-.1),.11,wood);
      if(i%2===0) b.beam(crossing(t,side,-.25),line(t),.083,wood);
      if(side>0 && i%4===2) {
        const post=line(t);
        const hook=at(post,0,.148,.178);
        b.beam(post,at(post,0,.148,0),.112,wood);
        b.beam(at(post,0,.148,0),hook,.06,iron);
        lanterns.push(lantern(b,hook,.79));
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
  for(const [x,y,z,h] of [[-9.38,-4.78,-1.24,3.84],[-8.45,-4.94,.74,1.88],[6,-4.75,-5.86,2.86],
    [6.91,-4.71,-6.44,3.59],[10.16,-4.83,-2.69,2.45],[5.67,-4.23,7.5,2.21]] as const) {
    fir([x,y,z],h);
  }
  return {geometry:b.finish(),lanterns,entrances};
}
