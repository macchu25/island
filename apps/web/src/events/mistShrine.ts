import { at, Batch, TAU, type Point } from '../cloud/geometry';

const lacquer='#d84431', vermilion='#fb6641', ink='#241d39', tile='#314169', brass='#ffa754';
const post='#69203a', ivory='#ffd5ad', wood='#9c453c';
export const gateX=8.66, gateZ=-5.57;
export const lampGlass='#ffe499';

// The central ridge drops to four folded eaves. The ribs and trim follow
// exactly the same profile as the tiled surface, including the raised tips.
function roof(b:Batch,centre:Point,r:number) {
  for(let side=0;side<4;side++) {
    const a=side*Math.PI/2,s=Math.sin(a),c=Math.cos(a);
    function point(u:number,t:number) {
      const v=.135+.865*t;
      const lift=.49*(1-t)**2+.115*t*t*u**4;
      return at(centre,r*v*(s+c*u),r*lift,r*v*(c-s*u));
    }
    for(let i=-10;i<10;i++){
      const u=i/10, v=u+.1;
      for(let j=0;j<5;j++){
        const t=j/5;
        const p=point(u,t),q=point(u,t+.2);
        b.quad(p,q,point(v,t+.2),point(v,t),i%2 ? tile:'#273453');
        if(i%2===0) b.beam(p,q,i===-10?.044*r:.014*r,i===-10?brass:'#465079');
      }
      const p=point(u,1),q=point(v,1);
      b.beam(at(p,0,-.06,0),at(q,0,-.06,0),r*.059,ink);
      b.beam(p,q,.033*r,'#627495');
      b.beam(at(p,0,-.124,0),at(q,0,-.124,0),.036,brass);
      b.tri(p,q,at(centre,0,-.22,0),post);
    }
    const tip=point(-1,1);
    b.beam(tip,at(tip,.12*(s-c),.17,.12*(c+s)),.059,brass);
    b.column(at(tip,0,-.227,0),.057,.02,.178,brass,7);
  }
  b.box(at(centre,0,.466*r,0),[.3*r,.08*r,.3*r],ink);
}

function pagoda(b:Batch,glow:Batch) {
  const x=-8.15,z=-8.39;
  for(let k=0;k<3;k++) {
    const y=1.17+2.01*k, r=1.73-k*.289;
    const p=(dx:number,h:number,dz:number):Point=>[x+dx,y+h,z+dz];
    b.box(p(0,.037,0),[r*2.52,.223,r*2.52],ink);
    b.box(p(0,.156,0),[r*2.54,.081,r*2.54],wood);
    b.box(p(0,.95,0),[r*2,1.64,r*2],post);
    for(const s of [-1,1]) {
      for(const across of [true,false]){
        const f=(u:number,h:number,d=0)=>across ? p(u,h,s*(r+d)) : p(s*(r+d),h,u);
        for(let j=-1;j<2;j++){
          const offset=r*.63*j;
          const door=k===0 && j===0;
          glow.box(f(offset,.963,.028),across?[r*.53,1.04,.045]:[.045,1.04,r*.53],door?'#ffa256':lampGlass);
          for(const bar of [-1,0,1]){
            const a=offset+r*.13*bar;
            b.beam(f(a,.41,.069),f(a,1.51,.069),.028,wood);
          }
          for(const h of [.71,1.23]) b.beam(f(offset-r*.28,h,.066),f(offset+r*.28,h,.066),.033,wood);
        }
        for(const u of [-1,-.32,.32,1]) {
          b.column(f(r*u,.994,.062),.075,.067,1.71,lacquer,8);
          b.beam(f(r*u,1.39),f(r*u,1.758,.56),.092,vermilion);
        }
        for(const h of [.36,1.55,1.713]) b.beam(f(-r,h,.067),f(r,h,.067),.092,lacquer);
        if(k>0){
          for(let j=-4;j<=4;j++) b.beam(f(j*.303*r,.2,r*.212),f(j*.303*r,.54,r*.212),.046,lacquer);
          b.beam(f(-1.22*r,.54,r*.212),f(1.22*r,.54,r*.212),.07,vermilion);
        }
      }
    }
    roof(b,p(0,1.897,0),r+.805);
  }
  const finial:Point=[x,8.04,z];
  b.column(at(finial,0,.51,0),.064,.022,1.46,brass,9);
  for(let i=0;i<6;i++) b.column(at(finial,0,i*.155,0),.234-i*.024,.14-i*.011,.106,brass,10);
  b.rock(at(finial,0,1.036,0),[.105,.16,.105],brass);
  for(let k=0;k<3;k++) b.box([x,1.261-.113*k,z+2.319+k*.25],[1.69,.123,.263],k%2?'#756686':'#9a8492');
}

function gate(b:Batch) {
  const p=(x:number,y:number,z=0):Point=>[gateX+x,y,gateZ+z];
  for(const s of [-1,1]) {
    const x=1.82*s;
    b.column(p(x,.09),.522,.431,.83,ink,10);
    b.column(p(x,.59),.38,.364,.28,'#492742',10);
    b.column(p(x,2.669),.265,.201,4.4,lacquer,12);
    for(const y of [.754,3.26,4.033,4.468]) b.column(p(x,y),.281,.281,.071,brass,12);
    b.box(p(x,4.37),[.706,.214,.734],post);
    for(const t of [-1,1]){
      b.column(p(x,.16,t*.996),.215,.173,.8,ink,8);
      b.column(p(x,.93,t*.996),.145,.123,.944,lacquer,9);
      b.beam(p(x,1.28),p(x,1.28,t*1.13),.186,vermilion);
      b.beam(p(x,2.37),p(x,1.28,t*.996),.147,post);
    }
  }
  b.box(p(0,3.65),[5.39,.325,.326],lacquer);
  b.box(p(0,4.22),[.34,1.17,.33],post);
  b.box(p(0,4.092,.215),[.6,.803,.112],brass);
  b.box(p(0,4.092,.29),[.51,.716,.055],ink);
  b.box(p(0,4.092,.34),[.223,.223,.044],brass,[0,0,Math.PI/4]);
  for(let i=-15;i<15;i++) {
    const eave=(j:number,h:number)=>p(j*.223,h+.399*(j/15)**4);
    for(const [y,w,d,color] of [[4.56,.263,.6,vermilion],[4.79,.228,.8,ink],[4.95,.091,.88,tile]] as const){
      // Segment tangent is in XY. Keep the broad cap horizontal in Z.
      const a=eave(i,y),c=eave(i+1,y),dy=c[1]-a[1];
      b.box(at(a,.1115,dy*.5,0),[Math.hypot(.223,dy)+.012,w,d],color,[0,0,Math.atan2(dy,.223)]);
    }
  }
  const rope=(i:number)=>p(i*.146,2.89+.445*(i/12)**2,.194);
  for(let j=-12;j<12;j++) b.beam(rope(j),rope(j+1),.074,j%2?'#d99248':ivory);
  for(let j=-9;j<=9;j+=3) {
    const a=rope(j);
    b.column(at(a,0,-.166,0),.084,.033,.332,brass,7);
    if(j%2) for(let i=0;i<3;i++) b.box(at(a,.067*(i%2),-.368-.13*i,0),
      [.109,.172,.019],ivory,[0,0,(i%2?.55:-.55)]);
  }
}

export function lantern(b:Batch,glow:Batch,p:Point,scale=1) {
  const up=(y:number)=>at(p,0,scale*y,0);
  b.column(up(.27),.101*scale,.077*scale,.59*scale,ink,7);
  for(const h of [.047,.502,1.01]) b.column(up(h),.158*scale,.155*scale,.076*scale,wood,8);
  glow.column(up(.76),.148*scale,.15*scale,.42*scale,lampGlass,8);
  for(let j=0;j<4;j++){
    const a=j*TAU/4;
    b.column(at(up(.76),.149*scale*Math.sin(a),0,.149*scale*Math.cos(a)),.014*scale,.014*scale,.449*scale,post,5);
  }
  b.column(up(1.108),.241*scale,.044*scale,.179*scale,tile,8);
  b.rock(up(1.22),[.056*scale,.068*scale,.056*scale],brass);
}

function bridge(b:Batch,glow:Batch) {
  const p=(i:number,s:number,h:number):Point=>[-11.57+i*.266,.88+1.196*Math.sin(Math.PI*i/24)+h,-2.78+s*.576];
  for(let i=0;i<=24;i++){
    const rise=p(Math.min(24,i+1),0,0)[1]-p(Math.max(0,i-1),0,0)[1];
    b.box(p(i,0,0),[.302,.119,1.238],i%2?wood:'#aa5845',[0,0,Math.atan2(rise,.532)]);
    for(const s of [-1,1]){
      if(i<24) for(const h of [-.178,.31,.624])
        b.beam(p(i,s,h),p(i+1,s,h),h<0?.249:.093,h<0?post:vermilion);
      if(i%2) continue;
      b.column(p(i,s,.29),.064,.058,.82,lacquer,8);
      b.column(p(i,s,.707),.07,.07,.063,brass,8);
      if(i%12===0) lantern(b,glow,p(i,s,.738),.648);
      if(i===4||i===20){
        const [x,y,z]=p(i,s,-.156);
        b.column([x,y*.5-.16,z],.117,.108,y+.32,wood,8);
        b.beam([x,.38,z],p(i===4?i+4:i-4,s,-.206),.146,post);
      }
    }
  }
}

export function shrine(b:Batch,glow:Batch){
  pagoda(b,glow);
  bridge(b,glow);
  gate(b);
}
