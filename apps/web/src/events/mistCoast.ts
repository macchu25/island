import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';
import { lantern, shrine } from './mistShrine';

// X, Z, radius, height of the basalt terraces. Water uses the same outlines.
export const banks=[
  [-8.43,-8.36,4.16,1.068],[-12.6,-3.96,2.38,.92],[-5.65,-3.18,1.07,.82],
  [-14.72,-10.4,4.18,3.25],[-10.5,.12,2.51,1.41],
  [13.78,-8.43,3.84,2.17],[13.56,-4.31,2.4,1.81],[9.99,-.93,2.31,1.14],
  [-8.51,4.53,2.71,1.29],[8.76,4.56,2.81,1.23],
] as const;
type Rand=()=>number;
const moss=['#453f65','#42556e','#4b686a','#516374'];
const pick=(list:string[],rand:Rand)=>list[Math.floor(rand()*list.length)]!;

function bluff(b:Batch,[x,z,r,h]:typeof banks[number],rand:Rand) {
  const n=25;
  const centre:Point=[x,h,z];
  const rim=Array.from({length:n},(_,i)=>{
    const a=i*TAU/n,rad=r*(.93+rand()*.096);
    const pos=(k:number,y:number):Point=>[x+rad*k*Math.cos(a),y,z+rad*k*Math.sin(a)];
    return [pos(1.07,-.21),pos(1,.139+rand()*.13),pos(.913,h*.83),pos(.88,h)];
  });
  for(let i=0;i<n;i++){
    const a=rim[i]!,q=rim[(i+1)%n]!;
    for(let j=0;j<3;j++) b.quad(a[j]!,q[j]!,q[j+1]!,a[j+1]!,
      j===0?'#171934':j===1?pick(['#343050','#372945','#343954','#263052'],rand):pick(moss,rand));
    b.tri(a[3]!,q[3]!,centre,pick(moss,rand));
    const s=Math.min(.665,r*.092)*(1+rand());
    b.rock(a[1]!,[s,.28+rand()*.254,s*.937],pick(['#26203d','#374064','#262d51','#685675'],rand),i);
    if(i%2===0) b.rock(a[2]!,[s*.64,s*.599,s*.71],pick(moss,rand),i);
    if(i%3===0) {
      const p=a[3]!;
      for(let j=0;j<9;j++) {
        const angle=j*2.4;
        const v=at(p,Math.sin(angle)*.196,0,Math.cos(angle)*.196);
        b.tri(at(p,-.054,-.08,0),at(v,.071,-.03,0),
          at(v,Math.sin(angle)*.142,.167+rand()*.31,Math.cos(angle)*.176),j%2?'#9e87b3':'#557b7e');
      }
    }
  }
}

function cherry(b:Batch,p:Point,size:number,sign:number,rand:Rand) {
  const pos=(u:number,h:number,v:number)=>at(p,u*size*sign,h*size,v*size);
  const trunk=[pos(0,-.114,0),pos(.069,.286,0),pos(-.042,.588,.046),pos(.131,.82,.016)];
  const branch=(a:Point,q:Point,r:number)=>{
    b.beam(a,q,r*size,'#362035');
    b.rock(a,[size*r*.773,size*r*.778,size*r*.74],'#362035');
  };
  for(let j=0;j<3;j++) branch(trunk[j]!,trunk[j+1]!,.092-j*.021);
  for(let j=0;j<5;j++){
    const a=j*2.4;
    branch(trunk[1]!,pos(.192*Math.sin(a),-.025,.18*Math.cos(a)),.042);
  }
  for(let j=0;j<14;j++){
    const a=j*2.4;
    const span=.54-.026*j;
    const u=Math.sin(a)*span+.145,h=.66+.036*j+rand()*.096,v=Math.cos(a)*span*.71;
    const joint=pos(u*.59,h-.156,v*.79);
    const tip=pos(u,h,v);
    branch(trunk[j<5?1:j<10?2:3]!,joint,.039);
    branch(joint,tip,.024);
    const tint=pick(['#ee639d','#ff7ea9','#e3518b','#ed68a6','#f996c6'],rand);
    for(let k=0;k<6;k++){
      const a=k*TAU/6;
      const s=(.077+rand()*.092)*size;
      const q=at(tip,size*.135*Math.sin(a),size*.08*rand(),size*.106*Math.cos(a));
      b.rock(q,[s*1.25,s*.749,s],k%3?tint:'#ffb0d1',a);
      if(k%2===0) b.rock(at(q,0,s*.439,0),[s*.675,s*.458,s*.678],'#ffbfd4',a);
    }
  }
}

function pine(b:Batch,x:number,z:number,y:number,h:number,rand:Rand) {
  b.column([x,y+.37*h,z],.047*h,.019*h,.84*h,'#231e35',6);
  for(let i=0;i<4;i++){
    const r=h*(.231-.033*i);
    b.column([x,y+(.393+i*.144)*h,z],r,0,h*.402,
      pick(['#222446','#263357','#38365d','#174059'],rand),7);
  }
}

function ridges(b:Batch,rand:Rand) {
  // Overlapping bands of headlands, kept low below the moon.
  for(const [layer,z] of [-23,-38,-62,-92].entries()){
    let last:Point|undefined;
    for(let i=-46;i<=46;i++){
      const x=i*(-z+15)*.023;
      const edge=Math.min(1.13,Math.abs(x)/(15-z)*2.46);
      const crest=1.593+1.18*layer+3.4*edge+.726*Math.cos(i*.47+layer)
        +edge*Math.sin(i*.286+layer*1.46)*2+edge*(1.18*layer+rand()*1.32);
      const p:Point=[x,crest,z+Math.sin(i*.45)*1.31];
      if(last) b.quad([last[0],-.4,last[2]],last,p,[x,-.4,p[2]],layer%2?'#433865':'#272749');
      last=p;
      if(layer<2) pine(b,x,p[2],crest-.51,1.34+rand()*1.267,rand);
    }
  }
  for(const s of [-1,1]){
    for(let j=0;j<13;j++){
      const x=s*(9.73+rand()*19.33),z=-13-rand()*8.3;
      const r=1.56+rand()*2.31,h=(1+rand()*2.257)*Math.min(2,Math.abs(x)/11);
      b.rock([x,-.31,z],[r,h,r*.86],'#343055',rand()*TAU,true);
      for(let i=0;i<5;i++) pine(b,x+r*(rand()-.5),z+r*(rand()-.5),h*.589,1.76+rand()*3.58,rand);
    }
  }
}

export function mistCoast(){
  const b=new Batch(),glow=new Batch(),rand=randomSequence(2413);
  ridges(b,rand);
  for(const bank of banks) bluff(b,bank,rand);
  shrine(b,glow);
  for(const [x,y,z,h,s] of [
    [-13.85,3,-9.45,4.98,1],[-5.63,1.05,-8.87,2.77,1],[-12.22,.91,-4.32,3.93,-1],
    [13.74,2.15,-8.46,5.32,-1],[12.94,1.78,-3.96,3.26,1],[9.71,1.12,-.59,2.37,1],
    [-8.65,1.229,4.56,2.99,1],[8.98,1.21,4.63,3.36,-1],
  ] as const) cherry(b,[x,y,z],h,s,rand);
  for(const [x,y,z,s] of [[-6.49,1.05,-5.81,1.526],
    [8.77,1.12,-1.89,1.15],[8.46,1.12,-.035,1.12],[-6.6,1.27,4.42,1.12],[6.99,1.218,4.24,1.04]] as const) {
    lantern(b,glow,[x,y,z],s);
  }
  return {geometry:b.finish(),glow:glow.finish()};
}
