import { Batch, randomSequence, TAU, type Point } from '../cloud/geometry';

const snow = '#e0edff';
const bark = '#573b3b';

export function winterLake(b: Batch, floes: Point[]) {
  const rand = randomSequence(324);
  function pine(x: number, z: number, h: number, base = 0) {
    b.column([x,base+h*.46,z],h*.047,.025,h*.96,bark,7);
    for (let tier=0; tier<6; tier++) {
      const y = base+h*(.3+tier*.121);
      for (let j=0; j<8; j++) {
        const a = TAU*j/8 + tier*1.72 + rand()*.21;
        const r = h*(.29-tier*.036)*(.7+rand()*.45);
        const tip: Point = [x+r*Math.cos(a), y-r*.43, z+r*Math.sin(a)];
        const root: Point = [x,y+h*.1,z];
        const left: Point = [x+r*.73*Math.cos(a-.51),y-r*.4,z+r*.73*Math.sin(a-.51)];
        const right: Point = [x+r*.73*Math.cos(a+.51),y-r*.4,z+r*.73*Math.sin(a+.51)];
        b.quad(root,left,tip,right,rand()>.5?'#174558':'#236163');
        if (rand()>.25) {
          const drift: Point = [x+r*.52*Math.cos(a),y+h*.028,z+r*.52*Math.sin(a)];
          b.tri(root,left,drift,'#b4d4eb');
          b.tri(root,drift,right,snow);
          b.tri(left,tip,drift,'#c5def1');
          b.tri(drift,tip,right,snow);
        }
      }
    }
    b.column([x,base+h*.97,z],h*.056,0,h*.17,snow,7);
  }

  function ice([x,y,z]: Point) {
    const n = 11;
    const edges = Array.from({ length:n }, (_,i) => {
      const a=(i+rand()*.38)*TAU/n;
      const r=1.16+.26*rand();
      return (s:number,dy:number):Point => [x+s*r*Math.cos(a),y+dy,z+s*r*Math.sin(a)];
    });
    for (let i=0;i<n;i++) {
      const a=edges[i]!, c=edges[(i+1)%n]!;
      const inner=.76+rand()*.19;
      b.quad(a(.95,-.65),c(.95,-.65),c(1,-.18),a(1,-.18),i%2?'#398fb1':'#54bcd0');
      b.quad(a(1,-.18),c(1,-.18),c(.97,-.04),a(.97,-.04),'#a4edf9');
      b.quad(a(.97,-.04),c(.97,-.04),c(.89,0),a(.89,0),snow);
      b.tri([x,y,z],c(.89,0),a(.89,0),i%3?'#85cbdd':'#95d4e4');
      b.tri(a(.91,.009),c(.91,.009),a(inner,.009),'#d7f4ff');
      if (i%3===0) {
        const elbow = a(.68,.016);
        b.beam(a(.9,.016),elbow,.02,'#eefeff');
        b.beam(elbow,c(.43,.016),.014,'#eefeff');
        b.beam(elbow,a(.56,.016),.012,'#ecfbff');
      }
    }
    for(let i=0;i<18;i++) {
      const angle=rand()*TAU, r=.72+rand()*.36;
      b.rock([x+r*Math.cos(angle),y+.018,z+r*Math.sin(angle)],[rand()*.09,.02,.05],snow);
    }
  }
  for (const p of floes) ice(p);
  for (const side of [-1,1]) {
    for(let i=0;i<55;i++) {
      const z=i*.45-12;
      const x=side*(8.84+Math.sin(z*1.1)*.26+rand()*.45);
      b.rock([x,-.84,z],[2.1,1.18,1.45],'#485771',rand(),true);
      b.rock([x,-.65,z],[2.21,.96,1.49],snow,rand(),true);
      b.rock([x+side*3,-.4,z],[2.7,1.4,1.8],'#b4cde6',rand(),true);
      const edge=x-side*2.11;
      b.rock([edge,-.21,z],[.46,.29+rand()*.43,.37],'#446482',rand());
      b.rock([edge,-.03,z],[.41,.19,.36],snow,rand());
    }
    for(let i=0;i<44;i++) {
      const x=7.84+rand()*6, z=rand()*24-12;
      const cabin = side < 0 ? 1.7 : -2.24;
      if(x<10.6 && z>cabin-2 && z<cabin+5) continue;
      pine(side*x,z,1.3+rand()*3.1,.32);
    }
  }
  for(let i=0;i<52;i++) {
    const x=rand()*21-10.5, z=-9-rand()*2;
    b.rock([x,-.46,z],[1.9,1.35,1.72],'#a9c8e0',i,true);
    pine(x,z,1.8+rand()*3,.5);
  }

  // The walkway sags between its anchors. Both handrails follow the boards.
  const deck = (x:number,dy:number,side:number):Point =>
    [x,.32+.012*x*x+dy,-6.45+side*.62];
  for(let i=0;i<48;i++) {
    const x=(i-24)*.32;
    b.box(deck(x,0,0),[.305,.14,1.4],i%3?'#925a40':'#764736');
    if(rand()>.4) b.box(deck(x,.09,-.74),[.31,.06,rand()*.44],snow);
    for(const side of [-1,1]) {
      if(i%6===0) {
        b.column(deck(x,.39,side),.083,.077,1.22,bark,7);
        b.column(deck(x,1,side),.097,.08,.09,snow,7);
      }
      const cord = (k:number) => deck((k-24)*.32,.8-.14*Math.sin(Math.PI*(k%6)/6),side);
      b.beam(cord(i),cord(i+1),.045,bark);
      if(i%3===0 && side===1) b.rock(cord(i),[.09,.12,.09],'#ffda76');
    }
  }
  for(let i=0;i<230;i++) {
    const x=rand()*16-8, z=5.7+rand()*5;
    const r=.05+rand()**3*.74;
    b.rock([x,-.12,z],[r,.04+r*.14,r*.61],i%3?'#9ad5e4':'#e2faff',rand()*3);
  }
  for(let i=0;i<720;i++) {
    const x=rand()*19-9.5,z=rand()*18-9;
    b.box([x,-.125,z],[.028+rand()**3*.43,.009,.008+rand()*.017],i%5?'#4795ac':'#97dfe7',[0,.15*Math.sin(x+z),0]);
  }
}
