import { Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

const brass = '#ffbf52', timber = '#723936', slate = '#252b4a', ivory = '#fff4cd';

export function details(b: Batch, index: number, glow: string) {
  const rand = randomSequence(9821 + index);
  const polar = (x: number, y: number, z: number, r: number, a: number): Point =>
    [x + r * Math.cos(a), y, z + r * Math.sin(a)];
  function rim(x: number, y: number, z: number, r: number, color: string, count = 24) {
    for (let i = 0; i < count; i++) {
      b.beam(polar(x,y,z,r,i*TAU/count), polar(x,y,z,r,(i+1)*TAU/count), .089, color);
    }
  }
  function lamp(x: number, z: number, y = 0) {
    b.column([x,y+.55,z],.085,.065,1.1,timber,6);
    b.column([x,y+1.22,z],.17,.2,.35,'#ffde70',6);
    b.column([x,y+1.5,z],.29,.03,.24,slate,6);
    b.rock([x,y+1.65,z],[.07,.1,.07],brass);
  }
  function lodge(x: number,z: number,roof: string, snow = false) {
    b.box([x,.6,z],[2.2,1.22,1.65],timber);
    for(let i=0;i<6;i++) b.box([x,.12+i*.19,z],[2.26,.15,1.71],'#b56c40');
    b.tri([x-1.1,1.2,z+.83],[x,2.2,z+.83],[x+1.1,1.2,z+.83],timber);
    for(const s of [-1,1]) {
      b.box([x+.66*s,1.64,z],[1.83,.19,2.25],roof,[0,0,-s*.73]);
      if(snow) b.box([x+.66*s,1.78,z],[1.79,.14,2.23],'#eeffff',[0,0,-s*.73]);
      b.box([x+s*.71,.77,z+.88],[.5,.53,.11],slate);
      for(const k of [-1,1]) b.box([x+s*.71+k*.1,.77,z+.95],[.15,.37,.04],'#ffe080');
    }
    b.box([x,.48,z+.89],[.55,.94,.11],slate);
    b.box([x,1.47,z+.86],[.29,.3,.08],brass);
    b.box([x+.67,2.03,z-.37],[.34,1.18,.35],'#803b36');
    for(let i=0;i<4;i++) b.rock([x+.67+i*.2,2.86+i*.39,z-.37],[.19+i*.06,.22,.24],'#dae6ef',i,true);
    lamp(x-.94,z+1.26);
  }
  function path(a: Point, end: Point) {
    for(let i=0;i<=14;i++) {
      const t=i/14;
      const x=a[0]*(1-t)+end[0]*t, z=a[2]*(1-t)+end[2]*t;
      const y=a[1]*(1-t)+end[1]*t-.32*Math.sin(t*Math.PI);
      b.box([x,y,z],[1.02,.13,.52],i%2?'#9f5432':'#c17a43',[0,Math.atan2(end[0]-a[0],end[2]-a[2]),0]);
      if(i%7===0) lamp(x+.52,z,y);
    }
  }
  function palm(x:number,z:number) {
    b.beam([x,0,z],[x+.34,1.85,z],.2,'#945437');
    for(let i=0;i<8;i++) {
      const a=i*TAU/8;
      const root: Point=[x+.34,1.85,z];
      const tip=polar(x+.34,1.54+rand()*.38,z,1.4,a);
      const mid=polar(x+.34,2.19,z,.68,a);
      for(const side of [-1,1]) {
        const edge=polar(x+.34,2.07,z,.73,a+side*.41);
        b.quad(root,edge,tip,mid,side===1?'#90cc39':'#209553');
      }
    }
  }
  function shrine(x:number,z:number,y:number) {
    for(let i=0;i<3;i++) b.column([x,y+i*.15,z],1.15-.16*i,1.15-.16*i,.15,i===1?brass:slate,8);
    for(const s of [-1,1]) {
      b.column([x+s*.63,y+1,z],.13,.1,1.45,brass,8);
      b.rock([x+s*.63,y+1.83,z],[.2,.37,.2],glow);
    }
    b.column([x,y+2.1,z],1.18,.08,.78,'#2c8490',8);
    b.column([x,y+1.78,z],1.22,1.2,.09,brass,8);
    b.rock([x,y+2.57,z],[.11,.24,.11],brass);
  }
  if(index===0) {
    lodge(-8.43,1.7,'#a82c26',true);
    lodge(8.8,-2.24,'#186084',true);
    for(const s of [-1,1]) {
      for(let i=0;i<5;i++) lamp(s*(6.9+rand()*.4),i*2.8-5);
      for(let i=0;i<32;i++) {
        const x=s*(6.6+rand()*1.1),z=rand()*14-7;
        b.rock([x,-.3,z],[.22,.37,.31],i%3?'#e1fbff':'#699eb6',i);
      }
    }
    for(let i=0;i<28;i++) {
      const x=rand()*12-6;
      b.rock([x,-.48,5.3+rand()*2],[.15+rand()*.5,.13,.38],'#bcf4ff',i);
    }
  }
  if(index===1 || index===10) {
    const towers=index===1?[-7,0,7]:[-7.5,-2.5,2.5,7.5];
    for(const x of towers) {
      rim(x,.11,0,1.85,brass);
      for(let i=0;i<12;i++) {
        const a=i*TAU/12;
        b.box(polar(x,.2,0,2.05,a),[.32,.46,.47],slate,[0,-a,0]);
        b.box(polar(x,.45,0,2.05,a),[.17,.05,.28],glow,[0,-a,0]);
      }
      for(const y of [.65,1.05,3.8]) rim(x,y,0,index===1?.8:1.18,brass);
      for(const s of [-1,1]) b.beam([x+s*1.48,.1,0],[x+s*.54,2.35,0],.2,timber);
    }
    for(const z of [-4.5,4.5]) for(let i=-2;i<=2;i++) {
      const x=i*5;
      b.column([x,-.29,z],.83,.74,.75,slate,8);
      lamp(x,z);
      if(i<2) for(const d of [-.13,.13]) b.beam([x,.04,z+d],[x+5,.04,z+d],.1,brass);
    }
  }
  if(index===2 || index===11) {
    for(let i=0;i<115;i++) {
      const a=rand()*TAU,r=5.2+rand()*6;
      const p=polar(0,-.54,0,r,a);
      b.rock(p,[.15+rand()*.7,rand()*.8,.52],i%4?slate:'#b94724',a);
    }
    for(const s of [-1,1]) {
      const x = s * (index === 11 ? 10 : 7);
      const z = index === 11 ? -1 : 3;
      b.column([x,-.1,z],2,1.76,1.1,slate,8);
      shrine(x,z,.54);
      path([x,.56,z+1],[x-s*2,.24,z+5]);
    }
  }
  if(index===3 || index===8) {
    rim(0,.13,0,2.43,brass);
    for(let i=0;i<16;i++) {
      const a=i*TAU/16;
      b.box(polar(0,.17,0,2.22,a),[.32,.07,.12],ivory,[0,-a,0]);
    }
    if(index===3) {
      rim(0,2.07,0,2.06,brass);
      for(let i=0;i<12;i++) b.column(polar(0,1,0,1.89,i*TAU/12),.14,.14,1.95,timber,6);
    } else shrine(0,0,.12);
    path([0,.22,2],[0,.22,6]);
  }
  if(index===4 || index===5) {
    for(const x of [-7,0,7]) {
      for(const side of [-1,1]) palm(x+side*1.45,-1);
      lamp(x,1.85);
      for(let j=0;j<8;j++) b.rock(polar(x,0,0,2.4,j*TAU/8),[.36,.28,.44],ivory,j);
    }
    if(index===4) lodge(0,0,'#dc5036');
    else shrine(-7,0,.08);
  }
  if(index===6 || index===12) {
    for(let i=0;i<90;i++) {
      const x=rand()*23-11.5,z=rand()*15-7.5;
      b.column([x,-.51,z],.34,.34,.04,'#93c54e',8);
      if(i%3===0) for(let j=0;j<6;j++) b.rock(polar(x,-.39,z,.14,j*TAU/6),[.09,.18,.09],j%2?'#ff9fac':ivory);
    }
    if(index===12) lodge(4,2,'#7d3537');
    else {
      b.column([0,-.1,0],2.5,2.2,.7,'#d3bd78');
      shrine(0,0,.28);
    }
  }
  if(index===7) {
    shrine(0,2,3.17);
    for(const x of [-7,-4,4,7]) {
      const z=-2.1+rand()*1.4;
      b.rock([x,2,z],[.87,1.13,.87],x>0?'#ff8a52':'#408cdb',0,true);
      b.box([x,.32,z],[.49,.43,.48],timber);
      for(const s of [-1,1]) b.beam([x+s*.21,.5,z],[x+s*.42,1.3,z],.034,brass);
    }
  }
  if(index===9) {
    lodge(-4,2,'#a63426');
    path([0,.35,2],[0,.22,-4]);
    for(let i=0;i<60;i++) {
      const x=(i%2?1:-1)*(1.6+rand()*1.4),z=rand()*12-6;
      b.rock([x,.14,z],[.21,.19,.21],i%3?'#f5b753':'#ff7d91');
    }
  }
  if(index===13 || index===14) {
    for(let i=0;i<32;i++) {
      const a=i*TAU/32;
      b.box(polar(0,.19,index===13?-1:0,3.22,a),[.41,.2,.14],brass,[0,-a,0]);
    }
    rim(0,.3,index===13?-1:0,2.7,ivory);
    if(index===13) {
      b.rock([0,2,-2],[1.53,1.53,.52],'#fff2a6',0,true);
      for(const x of [-6,6]) shrine(x,1,.17);
    } else {
      for(const y of [1,2,3]) rim(0,y,0,2.6-y*.25,brass);
      for(const x of [-8,8]) shrine(x,0,.1);
    }
  }
}
