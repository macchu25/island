import { Batch, at, TAU, type Point } from '../cloud/geometry';

const skin='#80ab76',cream='#f7e59b',spots='#396e5b',eye='#13263e';
const scutes=['#387d63','#548345','#508e55','#287056','#79a745','#3d8564'];

function shell(b:Batch){
  // Put each plate on the same oval carapace and leave a narrow exposed
  // amber seam. The outer row folds over the rim above the plastron.
  function point(x:number,z:number,offset=0):Point {
    return [1.55*x,.061+.633*Math.sqrt(Math.max(0,1-x*x-z*z))+offset,z*(1+.12*x)];
  }
  function plate(poly:Point[],index:number) {
    const mid=poly.reduce<Point>((m,[x,,z])=>at(m,x/poly.length,0,z/poly.length),[0,0,0]);
    const ring=([x,,z]:Point,k:number,h:number)=>point(mid[0]+k*(x-mid[0]),mid[2]+k*(z-mid[2]),h);
    for(let j=0;j<poly.length;j++){
      const a=poly[j]!,c=poly[(j+1)%poly.length]!;
      b.quad(ring(a,1,0),ring(c,1,0),ring(c,.909,.022),ring(a,.909,.022),'#e3be68');
      b.quad(ring(a,.909,.022),ring(c,.909,.022),ring(c,.71,.053),ring(a,.71,.053),'#295944');
      b.tri(ring(a,.71,.053),ring(c,.71,.053),ring(a,0,.119),scutes[(index+j%2)%scutes.length]!);
    }
  }
  const p=(i:number,r:number):Point=>[r*Math.cos(i*TAU/16),0,r*Math.sin(i*TAU/16)];
  for(let i=0;i<16;i++){
    plate([p(i,.838),p(i+1,.838),p(i+1,1),p(i,1)],i);
    const a=point(p(i,1)[0],p(i,1)[2]),c=point(p(i+1,1)[0],p(i+1,1)[2]);
    b.quad(a,c,[c[0]*.86,-.173,c[2]*.86],[a[0]*.86,-.173,a[2]*.86],'#dfb569');
  }
  const row:Point[]=[[.838,0,0],[.586,0,.239],[.284,0,.317],[0,0,.253],[-.28,0,.318],[-.59,0,.241],[-.838,0,0]];
  const opposite=row.map<Point>(([x,,z])=>[x,0,-z]);
  for(const [i,j] of [[0,2],[2,4],[4,6]] as const) {
    plate([row[i]!,row[i+1]!,row[j]!,opposite[j]!,opposite[i+1]!,opposite[i]!],i+1);
  }
  for(const s of [-1,1]){
    const path=s>0?row:opposite;
    for(const [n,i,j] of [[0,0,1],[2,1,3],[4,3,5],[6,5,6]] as const){
      plate([p(n*s,.838),p((n+1)*s,.838),p((n+2)*s,.838),...path.slice(i,j+1).reverse()],n);
    }
  }
  b.rock([.04,-.108,0],[1.39,.284,.931],cream,0,true);
}

export function turtle(){
  const b=new Batch();
  shell(b);
  b.rock([1.32,.025,0],[.684,.296,.34],skin,0,true);
  b.rock([1.805,.178,0],[.563,.44,.445],skin,0,true);
  b.rock([1.873,-.01,0],[.473,.236,.387],cream,0,true);
  b.rock([2.173,.111,0],[.233,.213,.294],'#a6bf70',0,true);
  for(const s of [-1,1]){
    const q=(x:number,y:number,z:number):Point=>[x,y,z*s];
    b.rock(q(2.336,.203,.128),[.034,.022,.024],spots);
    b.rock(q(2.003,.252,.363),[.136,.145,.074],'#fcdc7e',-s*.362,true);
    b.rock(q(2.02,.265,.388),[.104,.116,.068],eye,-s*.43,true);
    b.rock(q(2.058,.311,.446),[.031,.031,.028],'#fffefa');
    for(const [x,y,z,r] of [[1.721,.22,.422,.07],[1.627,.36,.352,.073],
      [1.801,.476,.301,.084],[1.9,.536,.173,.066],[1.596,.064,.355,.057],[1.801,.106,.411,.044]] as const)
      b.rock(q(x,y,z),[r,r*.86,r*.43],spots,s*.25);
    b.beam(q(2.332,.027,.147),q(2.113,.008,.304),.019,spots);
    b.beam(q(2.113,.008,.304),q(2.043,.032,.341),.018,spots);
  }
  b.rock([-1.439,-.076,0],[.289,.094,.104],skin);
  return b.finish();
}

export function flipper(side:number,rear:boolean){
  const b=new Batch();
  // Taper both lobes toward the trailing tip. The shoulder is the local pivot.
  function p(t:number,w:number,top:number):Point{
    const a=Math.sin(Math.PI*(.12+.88*t));
    const width=(rear?.291:.447)*Math.sqrt(Math.max(0,a));
    return [(rear?-1.076*t:.548*t-1.209*t*t)+w*width,
      -.163*t+.22*t*t+top*(1-.64*t)*(.128-w*w*.094),side*(rear?.534:1.738)*t];
  }
  for(let i=0;i<10;i++){
    const t=i/10,v=t+.1;
    for(let j=-2;j<2;j++){
      const a=j/2,c=a+.5;
      for(const s of [-1,1]) b.quad(p(t,a,s),p(t,c,s),p(v,c,s),p(v,a,s),
        s<0?cream:(i+j)%3?skin:'#79a36b');
    }
    for(const w of [-1,1]) b.quad(p(t,w,1),p(v,w,1),p(v,w,-1),p(t,w,-1),'#cece83');
    if(i>0&&i<9) for(const w of [-.441,.32]){
      const size=(rear?.092:.142)*(1-i*.047);
      b.rock(p(t,w,1),[size,.026,size*.83],spots,t);
    }
  }
  return b.finish();
}

export function reefFish(bands:boolean){
  const b=new Batch(),body=bands?'#fd7926':'#ffcf49';
  const v=(i:number,j:number):Point=>{
    const u=i/14,k=Math.sin(Math.PI*u)**.789;
    return [1-1.81*u,k*.497*Math.sin(TAU*j/10),k*.254*Math.cos(TAU*j/10)];
  };
  for(let i=0;i<14;i++) for(let j=0;j<10;j++){
    const color=bands? [4,8,12].includes(i)?'#ffffda':[3,7,11].includes(i)?'#472841':body
      :j===1||j===4?'#1985a9':body;
    b.quad(v(i,j),v(i+1,j),v(i+1,j+1),v(i,j+1),color);
  }
  for(const s of [-1,1]){
    b.tri([-.619,.119*s,0],[-1.168,.393*s,0],[-.943,0,0],body);
    b.tri([-.619,.119*s,0],[-.943,0,0],[-.608,-.14*s,0],body);
    b.rock([.573,.099,.206*s],[.079,.088,.047],eye);
    b.tri([.15,.07,.224*s],[-.19,-.244,.461*s],[-.05,-.15,.23*s],body);
  }
  b.tri([.423,.397,0],[-.208,.69,0],[-.469,.231,0],body);
  return b.finish();
}
