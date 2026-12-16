import { details } from './details';
import { Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

export const maps = [
  ['Mưa Đá Toàn Cầu','Hồ băng · H₂O, H₂O₂','#2178a4','#edfaff','#85dded'],
  ['Siêu Bão Điện','Trạm thu sét · NO, NO₂, O₃','#323174','#6865a2','#ffe45e'],
  ['Mưa Lưu Huỳnh','Miệng núi lửa · SO₂, H₂S, H₂SO₄','#a33531','#633b46','#ffbc34'],
  ['Đêm Cực Quang Đỏ','Đài thiên văn · O, N₂*, N₂⁺','#171942','#8790c3','#ff608e'],
  ['Gió Biển Sâu','Quần đảo đón gió · OCS, DMS, CS₂','#087ab0','#ffd988','#42eee2'],
  ['Sương Iodine','Vịnh sương · CH₃I','#65579e','#dbacf1','#f782da'],
  ['Mùa Tảo Nở Hoa','Đầm san hô · CHBr₃, CH₂Br₂','#075f72','#48ba84','#96ff87'],
  ['Mây Tầng Bình Lưu','Đỉnh băng · HNO₃·3H₂O, HNO₃','#819ee2','#fffaff','#76f7ff'],
  ['Đêm Không Trăng','Hồ trăng khuyết · NO₃•, N₂O₅','#091839','#344373','#90e1ff'],
  ['Rừng Hô Hấp','Thung lũng thông · Isoprene, α-pinene, methanol','#176d71','#9cc958','#ffdb55'],
  ['Tuần Lễ Khí Hiếm','Đảo quang phổ · Ne, He, Kr, Xe','#123567','#375481','#77fce3'],
  ['Vụ Phun Trào Trên Mây','Vành đai tro · HCl, HF, sulfate','#522940','#423849','#ff692e'],
  ['Mưa Carbon','Đầm lầy · CO, N₂O, CH₄','#235049','#56733d','#c4ff73'],
  ['Bình Minh Ozone','Cổng mặt trời · O₃','#ea8b74','#ffc588','#fff386'],
  ['Săn Chất Cực Hiếm','Thánh địa pha lê · Xe, OCS, CH₃I, HNO₃·3H₂O','#251853','#735099','#ffdc66'],
] as const;

// Orthographic view, 24 × 12 world units at 45 degrees.
export const floes: Point[] = Array.from({ length: 12 }, (_, i) =>
  [(i % 4 - 1.5) * 3.18 + (i < 4 ? -.45 : i < 8 ? .4 : 0), .38,
    -2.65 + Math.floor(i / 4) * 3.15 + (i % 2 ? .26 : -.12)]);

export function terrain(index: number) {
  const [, , , land, light] = maps[index]!;
  const b = new Batch();
  const random = randomSequence(782 + index);
  const dark = '#343453';
  const wood = '#804530';
  const snow = '#f5ffff';
  function isle(x: number,z: number,r: number,y = 0) {
    b.column([x,y-.69,z],r*1.06,r,.99,dark,9);
    b.column([x,y-.12,z],r,r*.97,.3,land,9);
    for (let i=0;i<10;i++) {
      const a = i*TAU/10;
      b.rock([x+r*Math.sin(a),y-.25,z+r*Math.cos(a)],[.43,.36,.4],land,a);
    }
  }
  function pine(x:number,z:number,h:number,y=0) {
    b.column([x,y+h*.22,z],h*.065,h*.04,h*.44,wood,6);
    for(let i=0;i<3;i++) {
      const top = y+h*(.4+i*.22);
      const r=h*(.29-i*.048);
      b.column([x,top,z],r,0,h*.52,i===0?'#115263':'#158573',7);
      if(index===0 || index===3) b.column([x,top+h*.08,z],r*.86,0,h*.42,snow,7);
    }
  }
  function crystal(x:number,z:number,h:number,color:string=light,y=0) {
    b.column([x,y+h*.39,z],.18*h,.14*h,h*.78,color,5);
    b.column([x,y+h*.89,z],.14*h,0,h*.22,snow,5);
  }
  function arch(x:number,z:number,r:number,color:string,y=0) {
    const p=(a:number):Point=>[x+r*Math.cos(a),y+r*Math.sin(a),z];
    for(let i=0;i<16;i++) b.beam(p(i*Math.PI/16),p((i+1)*Math.PI/16),.26,color,.46);
  }
  function tower(x:number,z:number,h:number) {
    b.column([x,h/2,z],.85,.54,h,snow,10);
    b.column([x,h*.55,z],.74,.65,h*.24,'#d24a34',10);
    b.column([x,h,z],.95,.95,.22,dark);
    b.column([x,h+.5,z],.5,.5,.85,light);
    b.column([x,h+1.16,z],.88,0,.62,'#a83337');
  }
  function volcano(x:number,z:number,h:number) {
    isle(x,z,h);
    b.column([x,h/2,z],h,h*.39,h,dark,10);
    b.column([x,h+.02,z],h*.36,h*.36,.08,light);
    for(let i=0;i<18;i++) {
      const a=i*TAU/18;
      for(let k=0;k<4;k++) {
        const u = .18 + k*.18;
        const r = h*(1-.61*u);
        b.rock([x+r*Math.cos(a),h*u,z+r*Math.sin(a)],[.32,h*.15,.33],k%2?'#503446':'#422f44',a);
      }
      const p=(s:number,y:number):Point=>[x+h*s*Math.cos(a),y,z+h*s*Math.sin(a)];
      b.beam(p(.34,h),p(1,.02),.14,light);
      b.rock([x+random()-.5,h+random()*1.6,z+random()-.5],[.14,.19,.14],light);
    }
  }
  function bridge(a:Point,c:Point) {
    b.beam(a,c,.94,wood,.15);
    for(let i=0;i<=12;i++) {
      const x=a[0]+(c[0]-a[0])*i/12;
      b.box([x,a[1]+.1,a[2]],[.35,.12,1.12],'#cc8142');
      if(i%3===0) for(const side of [-1,1]) b.column([x,a[1]+.28,a[2]+side*.52],.08,.08,.7,wood,6);
    }
  }

  if(index===0) {
    for(const side of [-1,1]) {
      for(let i=0;i<11;i++) {
        const x=side*(8.3+random()*2.5), z=i*1.35-7;
        isle(x,z,1.9);
        if (Math.abs(z-(side<0?1.7:-2.24))>1.65) pine(x,z,1+random()*2.4);
        crystal(x-side*1.1,z,random()+.5);
      }
    }
    for(let i=-5;i<=5;i++) {
      const h=1+random()*1.7;
      b.column([i*1.5,h/2,-6.2],1.65,0,h,'#589fc4',6);
      b.column([i*1.5,h*.82,-6.2],.76,0,h*.48,snow,6);
    }
    for(const [x,y,z] of floes) {
      b.column([x,0,z],1.34,1.29,.55,'#80d3f8',8);
      b.column([x,.3,z],1.3,1.24,.16,snow,8);
      b.column([x,y,z],.99,.99,.04,'#64bada',8);
    }
  } else if(index===1) {
    for(const x of [-7,0,7]) {
      isle(x,0,2.65);
      for(const side of [-1,1]) b.beam([x+side,0,0],[x,4,0],.21,dark);
      for(let i=0;i<5;i++) b.column([x,2+i*.46,0],1-i*.1,1-i*.1,.18,light);
      crystal(x,0,1.3,light,4);
    }
    for(const x of [-7,0]) for(let i=0;i<8;i++) b.beam([x+i*.875,4+i%2*.7,0],[x+(i+1)*.875,4+(i+1)%2*.7,0],.1,snow);
  } else if(index===2 || index===11) {
    if(index===2) volcano(0,-1,4.5);
    else for(const x of [-6,0,6]) volcano(x,Math.abs(x)-3,3.2);
    for(let i=0;i<18;i++) {
      const a=i*TAU/18;
      isle(9*Math.sin(a),6*Math.cos(a),.75+random()*.7);
      crystal(9*Math.sin(a),6*Math.cos(a),.5+random());
    }
  } else if(index===3 || index===8) {
    for(let i=0;i<23;i++) {
      const a=i*.205;
      const x=7*Math.cos(a),z=5*Math.sin(a);
      isle(x,z,1.55);
      if(index===3) pine(x,z,2);
      else crystal(x,z,1+random()*2);
    }
    isle(0,0,2.7);
    if(index===3) {
      b.column([0,1,0],1.9,1.9,2,snow);
      b.rock([0,2,0],[2,2,2],'#277286',0,true);
      b.beam([0,3,0],[2,4.7,.5],.69,'#edb548');
      // The aurora is drawn in the sky overlay.
    } else arch(0,0,2,light);
  } else if(index===4 || index===5) {
    for(const x of [-7,0,7]) isle(x,0,2.6);
    bridge([-6,.24,0],[-1,.24,0]);
    bridge([1,.24,0],[6,.24,0]);
    if(index===4) tower(-7,0,4);
    else arch(0,0,2.5,light);
    for(let i=0;i<14;i++) {
      const x=random()*20-10,z=(i%2?1:-1)*(3+random()*3);
      if(index===5) b.rock([x,.3,z],[1.8,.65,1],i%3?land:snow);
      else {
        b.column([x,0,z],.36,.68,.48,wood,7);
        b.tri([x,.2,z],[x,1.8,z],[x+.9,.3,z],snow);
      }
    }
    for(const x of [6,7,8]) crystal(x,.6,1+random()*2);
  } else if(index===6 || index===12) {
    for(let i=0;i<35;i++) {
      const x=random()*20-10,z=random()*12-6;
      isle(x,z,.65+random());
      if(index===12) pine(x,z,1+random()*2);
      else for(let j=0;j<6;j++) {
        const a=j*TAU/6;
        b.beam([x,0,z],[x+Math.sin(a)*.65,random()*1.4+.45,z+Math.cos(a)*.65],.18,i%2?'#ff8a87':light);
      }
    }
    if(index===12) for(let i=0;i<4;i++) bridge([-10+i*5,.45,3],[i*5-5,.45,3]);
  } else if(index===7) {
    for(let i=-4;i<=4;i++) {
      const y=3-Math.abs(i)*.8;
      isle(i*2.25,2,1.55,y);
      crystal(i*2.25,2,1.8,light,y);
    }
    for(let i=0;i<40;i++) b.rock([random()*24-12,random(),-4-random()*3],[2,1,1.6],snow);
  } else if(index===9) {
    for(const side of [-1,1]) for(let i=0;i<44;i++) {
      const z=random()*13-6;
      const x=side*(3+random()*7)+Math.sin(z*.6);
      isle(x,z,1.6);
      pine(x,z,random()*2.5+1);
    }
    bridge([-2.5,.46,2],[2.5,.46,2]);
  } else if(index===10) {
    for(const [i,color] of ['#ff6347','#ffee72','#57f5ff','#ed81ff'].entries()) {
      const x=i*5-7.5;
      isle(x,0,2.35);
      for(const y of [.25,4]) b.column([x,y,0],1.45,1.45,.42,dark);
      for(let j=-2;j<=2;j++) b.column([x+j*.44,2,0],.15,.15,3.7,color);
      crystal(x,0,1.4,color,4.2);
    }
  } else if(index===13) {
    isle(0,-1,4);
    for(const r of [2,3,4]) arch(0,-1,r,light);
    for(let i=0;i<11;i++) b.box([0,.16+i*.12,6-i*.6],[5-i*.21,.32,.65],i%2?land:light);
    for(const x of [-8,-6,6,8]) { isle(x,1,1.3); crystal(x,1,3); }
  } else {
    isle(0,0,3.5);
    crystal(0,0,5);
    for(let i=0;i<8;i++) {
      const a=i*TAU/8;
      const x=8*Math.sin(a),z=5.6*Math.cos(a);
      isle(x,z,1.6);
      crystal(x,z,2,i%2?'#ed85fc':'#73eefa');
      b.beam([0,.1,0],[x,.1,z],.18,light);
    }
  }
  details(b,index,light);
  return b.finish();
}
