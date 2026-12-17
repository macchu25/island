import { Quaternion, Vector3 } from 'three';
import { at, Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

type Rand=()=>number;
const basalt=['#24496b','#35617d','#3e7482','#21516e','#35476c'];
const reds=['#e9464e','#ff6b60','#ec5b86','#eb4086','#ff8e66'];
const pick=(list:string[],r:Rand)=>list[Math.floor(r()*list.length)]!;
const up=new Vector3(0,1,0);
function tube(b:Batch,a:Point,c:Point,r:number,tip:number,color:string){
  const u=new Vector3(...c).sub(new Vector3(...a));
  const rotation=new Quaternion().setFromUnitVectors(up,u.clone().normalize());
  b.column(at(a,u.x*.5,u.y*.5,u.z*.5),r,tip,u.length(),color,6,rotation);
}

function antler(b:Batch,p:Point,h:number,rand:Rand) {
  const color=pick(reds,rand);
  function fork(a:Point,angle:number,l:number,r:number,n:number) {
    const q=at(a,l*Math.sin(angle),l*Math.cos(angle),l*(rand()-.5)*.82);
    tube(b,a,q,r,.735*r,color);
    b.rock(q,[r*.91,r,r*.84],n?color:'#ffc89c');
    if(!n) return;
    const s=rand()<.5?-1:1;
    fork(q,angle*.69+.22*s,l*.793,r*.762,n-1);
    fork(q,angle*.48-(.61+rand()*.5)*s,l*.683,r*.64,n-1);
  }
  for(let i=-1;i<=1;i++) fork(p,.77*i,h*(.26+rand()*.047),h*.064,4);
}

function plates(b:Batch,p:Point,h:number,rand:Rand){
  const shade=rand()<.5?['#fc7f35','#d64737','#ffce61']:['#a259c0','#674597','#f9a7d0'];
  for(let k=0;k<7;k++){
    const a=TAU*k/7,r=h*(.399+rand()*.322);
    const root=at(p,Math.cos(a)*.23*h,h*(k*.086+.17),Math.sin(a)*.23*h);
    tube(b,p,root,.135*h,.104*h,shade[1]!);
    const ring=(i:number,t:number)=> {
      const u=TAU*i/22;
      const w=t*r*(1+.149*Math.sin(u*5+k)+.078*Math.cos(u*3));
      return at(root,Math.cos(u)*w,w*(.179+.104*Math.sin(u*4+k)),Math.sin(u)*w*.76);
    };
    for(let j=0;j<22;j++){
      b.tri(root,ring(j,.91),ring(j+1,.91),shade[0]!);
      b.tri(at(root,0,-.133*h,0),ring(j+1,1),ring(j,1),shade[1]!);
      b.quad(ring(j,.91),ring(j,1),ring(j+1,1),ring(j+1,.91),shade[2]!);
    }
  }
}

function sponges(b:Batch,p:Point,h:number,rand:Rand) {
  const orange=rand()<.63;
  for(let i=0;i<7;i++){
    const a=i*2.4,x=Math.cos(a),z=Math.sin(a),l=h*(.56+rand()*.557);
    const r=h*(.104+rand()*.061);
    const q=at(p,h*.318*x,l,h*.318*z);
    const rim=(j:number,s:number)=>at(q,Math.cos(j*TAU/10)*r*s,-Math.sin(j*TAU/10)*r*s*.533,Math.sin(j*TAU/10)*r*s);
    for(let j=0;j<10;j++){
      const base=(j:number)=>at(p,(x*.236+Math.cos(j*TAU/10)*.102)*h,-.071,(z*.236+Math.sin(j*TAU/10)*.102)*h);
      b.quad(base(j),base(j+1),rim(j+1,1),rim(j,1),orange?'#ffa52a':'#9352be');
      b.quad(rim(j,1),rim(j+1,1),rim(j+1,.685),rim(j,.685),orange?'#ffed85':'#ffabd9');
      b.tri(rim(j,.685),rim(j+1,.685),at(q,0,-.19*l,0),orange?'#68271b':'#411962');
      if(j%2===0) {
        const a=base(j),c=rim(j,1),t=.323+.446*Math.sin(i+j)**2;
        b.rock([a[0]*(1-t)+c[0]*t,a[1]*(1-t)+c[1]*t,a[2]*(1-t)+c[2]*t],
          [r*.16,r*.2,r*.16],orange?'#fece5e':'#cea2ec');
      }
    }
  }
}

function kelp(b:Batch,p:Point,h:number,rand:Rand){
  for(let i=0;i<10;i++){
    const a=TAU*i/10, length=h*(.59+rand()*.51), bend=.296*Math.cos(a);
    const v=(t:number,s:number)=>{
      const w=Math.sin(Math.PI*t)**.6*s*.039;
      return at(p,length*(Math.sin(t*6+a)*t*.104+bend*t+w),length*t,
        length*(.165*Math.sin(a)*t+w*Math.cos(t*4)));
    };
    for(let j=0;j<9;j++) for(const s of [-1,1]){
      const t=j/9,u=(j+1)/9;
      b.quad(v(t,0),v(t,s),v(u,s),v(u,0),
        i%3===0 ? s>0?'#bfdc55':'#61a347' : s>0?'#239d79':'#1e655b');
    }
  }
}

function seaFan(b:Batch,p:Point,size:number,rand:Rand){
  const point=(a:number,t:number):Point=>at(p,
    Math.sin(a)*size*t*.764,t*size*(Math.cos(a)*.775+.252),.166*Math.sin(4*a)*t);
  const limbs:Point[][]=[];
  for(let i=0;i<15;i++){
    const branch=[p];
    const angle=(i-7)*.158;
    const span=.943+rand()*.147;
    for(let j=1;j<=8;j++){
      const q=point(angle*(.731+.269*j/8)+(rand()-.5)*.081,span*j/8);
      const r=.043-.0038*j;
      tube(b,branch[j-1]!,q,r,r*.904,j<5?'#e64055':'#fe786c');
      if(i && j>2) tube(b,q,limbs[i-1]![j-(j+i)%2]!,.012,.011,'#ff9278');
      if(j===8) b.rock(q,[.029,.039,.032],'#ffdb83');
      branch.push(q);
    }
    limbs.push(branch);
  }
}

function star(b:Batch,p:Point,r:number) {
  const v=(i:number,t=1):Point=>{
    const a=i*TAU/10,w=t*r*(i%2?.381:1);
    const x=p[0]+Math.cos(a)*w,z=p[2]+Math.sin(a)*w;
    return [x,seabed(x,z)+.066+.119*(1-t),z];
  };
  for(let i=0;i<10;i++) {
    b.tri(v(i,0),v(i),v(i+1),i%2?'#ed4631':'#ff894a');
    b.quad(v(i),v(i+1),at(v(i+1),0,-.116,0),at(v(i),0,-.116,0),'#df542c');
    if(i%2===0) for(let j=1;j<4;j++) b.rock(v(i,j*.222),[.027,.028,.027],'#ffeb8f');
  }
}

export function seabed(x:number,z:number) {
  return -.19+.184*Math.cos(x*1.142+z*.706)+.153*Math.sin(z*1.3)+.026*Math.max(0,-z);
}

export function coralReef(){
  const b=new Batch(),rand=randomSequence(29336);
  for(let i=0;i<74;i++) for(let j=0;j<62;j++){
    const v=(u:number,w:number):Point=>{
      const x=(u-37)*.67,z=7.6-.62*w;
      return [x,seabed(x,z),z];
    };
    b.quad(v(i,j),v(i+1,j),v(i+1,j+1),v(i,j+1),pick(['#f5d39f','#fbdca8','#f1d2a1','#fce2b9'],rand));
  }
  for(let i=0;i<860;i++){
    const x=rand()*25-12.5,z=rand()*18-13.48,r=.019+rand()**3*.131;
    b.rock([x,seabed(x,z),z],[r,.537*r,r*.78],pick(['#b79569','#faecce','#bc9480','#eab779'],rand),i);
  }
  // The reef drops in ledges towards the channel between the two banks.
  for(const s of [-1,1]){
    for(let i=0;i<36;i++){
      const z=rand()*24-20,x=s*(6.21-z*.184+rand()*4.23+(s<0&&z<-4?4:0));
      const h=1.36+rand()*3.53;
      b.rock([x,-.76,z],[1.73,h,2.37],pick(basalt,rand),i,true);
      if(i%2===0) kelp(b,[x,h*.65-1,z],1.09+rand()*2.92,rand);
    }
    for(let i=0;i<17;i++){
      const z=rand()*14-24,x=s*(5.6+rand()*8.3);
      b.rock([x,-1,z],[2.16,2.1+rand()*3.84,2.99],pick(basalt,rand),i,true);
    }
    for(let i=0;i<11;i++){
      const z=3.65-i*1.24,x=s*(5.75-.35*z+rand()*.75),h=1.024+rand()*1.24;
      b.rock([x,-.41,z],[1.97,h,1.733],pick(basalt,rand),i,true);
      for(let k=0;k<5;k++) {
        const q:Point=[x-s*(.38+k*.354),h*(.727-k*.121)-.44,z+rand()*.47];
        b.rock(q,[.83,.565,.661],pick(basalt,rand),i+k);
        const grow=[antler,plates,sponges,kelp][(k+i+(s>0?2:0))%4]!;
        if(k<4 && (i<6||k%2===0)) grow(b,at(q,0,.317,0),
          (k===0 && grow!==sponges?1.57:k===3?.639:.914)*(.74+rand()*.556),rand);
      }
    }
    for(let j=0;j<7;j++){
      const x=s*(2.6+rand()*2.75),z=2.12+rand()*2.41;
      const p:Point=[x,seabed(x,z)-.11,z];
      b.rock(p,[.491,.29,.441],pick(basalt,rand),j);
      if(j%2===0) kelp(b,p,.718+rand()*.55,rand);
    }
  }
  // Eroded volcanic arch farther back in the blue.
  for(let j=0;j<=22;j++){
    const a=Math.PI*j/22;
    const x=-7.72+4.85*Math.cos(a),y=6.629*Math.sin(a);
    b.rock([x,y,-12.92],[1.14+rand()*.627,1.229,1.881],pick(basalt,rand),a,true);
    if(j%3===0 && y>3) plates(b,[x,y+.92,-12.92],1,rand);
  }
  for(const s of [-1,1]) {
    kelp(b,[3.86*s,.347,4.36],1.127,rand);
    antler(b,[3.39*s,.311,4.25],.98,rand);
    b.rock([3.491*s,-.146,4.26],[.939,.694,.886],pick(basalt,rand),0,true);
  }
  seaFan(b,[-4.089,.434,4.148],1.497,rand);
  kelp(b,[4.49,.31,4.218],1.849,rand);
  for(const [x,z,r] of [[-2.236,.48,.504],[2.72,.97,.478],[1.816,-1.33,.325],[-2.85,-2.4,.359]] as const)
    star(b,[x,seabed(x,z)+.038,z],r);
  return b.finish();
}
