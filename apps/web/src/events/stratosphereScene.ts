import { BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, FogExp2, Group, HemisphereLight,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import { Batch } from '../cloud/geometry';
import { dawnClouds } from './stratoClouds';
import { bandAt, ENTRY, EXIT, PLANE_X, type Flight, type Leg } from './stratosphere';

export type StratoScene={updateLeg:(leg:Leg|null)=>void;dispose:()=>void};

function crystal(sample:number){
  const g=new BufferGeometry(),p:number[]=[],color=new Color();
  const palettes=sample===1?['#fff2bf','#f09039','#ffcf6e']:['#a8ebff','#2698be','#7acff7'];
  // Eight long cut facets around a pale ice core, with sharp glacial tips.
  const sections:[[number,number,number,number],[number,number,number,number],[number,number,number,number],[number,number,number,number]]=
    [[0,-.52,.14,.12],[0,-.21,.29,.23],[.032,.26,.22,.18],[.074,.61,.035,.03]];
  for(let ring=0;ring<sections.length-1;ring++)for(let j=0;j<8;j++){
    const a=j*Math.PI/4,b=(j+1)*Math.PI/4;
    const vertex=(s:typeof sections[number],theta:number):Vector3=>
      new Vector3(s[2]*Math.cos(theta)+s[0],s[1],s[3]*Math.sin(theta));
    const verts=ring%2===0
      ? [vertex(sections[ring]!,a),vertex(sections[ring+1]!,a),vertex(sections[ring+1]!,b),
         vertex(sections[ring]!,a),vertex(sections[ring+1]!,b),vertex(sections[ring]!,b)]
      : [vertex(sections[ring]!,a),vertex(sections[ring+1]!,a),vertex(sections[ring]!,b),
         vertex(sections[ring+1]!,a),vertex(sections[ring+1]!,b),vertex(sections[ring]!,b)];
    for(const v of verts)p.push(v.x,v.y,v.z);
  }
  g.setAttribute('position',new Float32BufferAttribute(p,3));
  const colors:number[]=[];
  for(let i=0;i<p.length/3;i++){
    const c=color.set(palettes[Math.floor(i/18)%palettes.length]!);
    colors.push(c.r,c.g,c.b);
  }
  g.setAttribute('color',new Float32BufferAttribute(colors,3));g.computeVertexNormals();
  return g;
}

// A compact, braced two-wing survey biplane with a radial engine and a
// geared propeller. Each colour family stays in one draw call.
function airplane(){
  const red=new Batch(),cream=new Batch(),trim=new Batch(),brass=new Batch();
  red.box([-.18,.45,0],[1.64,.105,5.05],'#ce4b38');
  red.box([-.18,-.34,0],[1.54,.092,4.36],'#d95a43');
  // Tailplane, fin and cream rudder stripe.
  red.box([-1.59,.03,0],[.58,.072,1.84],'#cc382b');
  red.rock([-1.64,.31,0],[.36,.48,.065],'#cc382b',0,true);
  cream.box([-1.64,.48,0],[.6,.083,.13],'#ffdfb1');
  // Engine cowling and the long cloth-covered fuselage.
  red.rock([1.03,.01,0],[.47,.43,.43],'#b84331',0,true);
  red.rock([-.1,.015,0],[1.9,.33,.315],'#b84a37',0,true);
  red.rock([-.74,.02,0],[.62,.251,.276],'#923d3b',0,true);
  trim.rock([-.98,.209,0],[.33,.206,.247],'#3c3540',0,true);
  brass.rock([-1.04,.34,0],[.156,.15,.15],'#dda65a',0,true);
  // Tapered rounded wing tips and the cockpit combing.
  for(const s of [-1,1]){
    red.box([-.18,.45,s*2.47],[1.45,.09,.13],'#ba4034',[0,0,-s*.035]);
    red.box([-.18,-.34,s*2.12],[1.33,.08,.13],'#c34338');
    cream.box([-.18,.452,s*2.11],[1.656,.113,.21],'#ffdeaa');
    cream.box([-.18,.452,s*1.87],[1.656,.113,.07],'#ffdeaa');
    cream.box([-.18,-.34,s*1.88],[1.552,.1,.205],'#ffdfb3');
    trim.box([-.78,.508,s*1.61],[.024,.012,1.62],'#913425');
    brass.box([.614,.508,s*1.32],[.03,.012,2.17],'#ffc078');
    // Interplane struts, paired in swept-forward bays.
    for(const z of [s*1.18,s*2.08]){
      trim.beam([-.78,-.31,z],[.05,.42,z],.054,'#433c46');
      trim.beam([.04,-.31,z],[.58,.42,z],.045,'#56424a');
    }
    trim.beam([-.95,-.1,s*.28],[-.49,.45,s*.27],.035,'#f6dcae');
    trim.beam([-.4,-.31,s*.29],[.1,.45,s*.31],.034,'#f6dcae');
    trim.beam([-.83,-.31,s*1.17],[-.83,.45,s*2.08],.018,'#573d38');
    brass.beam([1.21,.25,s*.07],[1.43,.05,s*.07],.021,'#f7ca82');
    // Both legs terminate on the same axle, inboard of the wheel.
    trim.beam([.38,-.32,s*.31],[.08,-.89,s*.595],.069,'#393946');
    trim.beam([-.61,-.32,s*.31],[.08,-.89,s*.595],.057,'#393946');
    trim.column([.08,-.89,s*.69],.169,.169,.119,'#262636',12,[Math.PI/2,0,0]);
    brass.column([.08,-.89,s*.69],.083,.083,.128,'#d59647',12,[Math.PI/2,0,0]);
  }
  trim.beam([.08,-.89,-.67],[.08,-.89,.67],.065,'#383743');
  cream.box([-.16,.26,0],[.32,.13,.205],'#f7e9cc');
  trim.box([-.33,.25,0],[.065,.43,.058],'#242d41');
  brass.column([1.34,.01,0],.14,.14,.09,'#a94334',12,[0,0,Math.PI/2]);
  const prop=new Batch();
  prop.rock([.012,0,.02],[.1,.83,.093],'#433947',-.14,true);
  prop.rock([-.012,0,-.02],[.1,.83,.093],'#433947',.14,true);
  prop.rock([0,0,0],[.17,.17,.17],'#f2c77d',0,true);
  const mk=(batch:Batch,material:MeshStandardMaterial)=>new Mesh(batch.finish(),material);
  const body=new Group();
  body.add(mk(red,new MeshStandardMaterial({vertexColors:true,roughness:.63,flatShading:true})),
    mk(cream,new MeshStandardMaterial({vertexColors:true,roughness:.47,flatShading:true})),
    mk(trim,new MeshStandardMaterial({vertexColors:true,roughness:.71,flatShading:true})),
    mk(brass,new MeshStandardMaterial({vertexColors:true,roughness:.6,flatShading:true})));
  const propeller=mk(prop,new MeshStandardMaterial({vertexColors:true,roughness:.53}));
  propeller.position.x=1.49;
  body.add(propeller);
  return {body,propeller};
}

export function stratoCamera(aspect:number){
  const fov=2*Math.atan(.393*Math.max(1,1.6/aspect))*180/Math.PI;
  const camera=new PerspectiveCamera(fov,aspect,.1,200);
  camera.position.set(0,13.3,28);
  camera.lookAt(0,4.1,-2);
  camera.updateMatrixWorld();
  return camera;
}

export function samplePosition(leg:Leg,seconds:number){
  const progress=Math.max(0,Math.min(1,seconds/leg.duration));
  const travel=Math.max(0,Math.min(1,(progress-ENTRY)/(EXIT-ENTRY)));
  return new Vector3(10.8-24.7*travel,11.25-13.5*bandAt(leg,progress),-1.35);
}

export function mountStratosphere(gl:WebGLRenderer,flight:Flight){
  const scene=new Scene(),camera=stratoCamera(1);
  scene.fog=new FogExp2('#bfd5e5',.011);
  const clouds=dawnClouds(gl,camera);
  const band=new Group();
  const iceMats=[
    new MeshStandardMaterial({vertexColors:true,roughness:.19,metalness:.02,emissive:'#a9e4fa',emissiveIntensity:.23}),
    new MeshStandardMaterial({vertexColors:true,roughness:.13,metalness:.06,emissive:'#ffb647',emissiveIntensity:.31}),
  ];
  const crystals=[new Mesh(crystal(0),iceMats[0]!),new Mesh(crystal(1),iceMats[1]!)];
  for (const crystal of crystals) crystal.position.set(0,.2,.13);
  crystals[1]!.scale.setScalar(1.28);
  crystals[1]!.visible=false;
  band.add(clouds.ribbon,...crystals);
  band.visible=false;
  scene.add(band);

  const aircraft=airplane(),planeLight=new HemisphereLight('#fff6e9','#859bb4',1.25);
  const sun=new DirectionalLight('#ffe3bd',3.4);
  sun.position.set(6,6,-12);
  const rim=new DirectionalLight('#d8ecff',1.61);
  rim.position.set(-7,9,6);
  const fill=new DirectionalLight('#ffd5bf',.8);
  fill.position.set(-10,4,-4);
  aircraft.body.position.set(PLANE_X,0,.35);
  aircraft.body.scale.setScalar(1.30);
  scene.add(clouds.sky,aircraft.body,planeLight,sun,rim,fill);
  const samplePts=new Vector3(),surface=gl.domElement,overlay=surface.parentElement!;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=0,currentLeg:Leg|null=null;

  function render(now:number){
    const seconds=motion.matches?0:now/1000;
    if(flight.active){
      aircraft.body.position.y=11.25-13.5*flight.y+.055*Math.sin(seconds*2.25);
      aircraft.body.rotation.set(.045*Math.sin(seconds*1.6),Math.PI/2-.18+.07*Math.sin(seconds*.48),
        Math.max(-.16,Math.min(.16,-flight.velocity*.31)),'YXZ');
      aircraft.propeller.rotation.x=seconds*52;
    }else{
      aircraft.body.position.y=11.25-13.5*flight.y;
      aircraft.body.rotation.set(.065*Math.sin(seconds*.78),Math.PI/2-(currentLeg ? .18 : .45),.014*Math.sin(seconds*.77),'YXZ');
      aircraft.propeller.rotation.x=seconds*12;
    }
    if(currentLeg){
      const target=samplePosition(currentLeg,flight.seconds);
      band.position.copy(target);
      band.rotation.z=.036*Math.sin(seconds*1.15);
      band.rotation.y=.045*Math.sin(seconds*.83);
      crystals[currentLeg.sample]!.rotation.y=seconds*.83;
      samplePts.set(target.x,target.y+1.42,-1.2).project(camera);
      const rect=surface.getBoundingClientRect();
      const left=(samplePts.x+1)*rect.width*.5,top=(1-samplePts.y)*rect.height*.5;
      overlay.style.setProperty('--specimen-x',left+'px');
      overlay.style.setProperty('--specimen-y',top+'px');
      overlay.style.setProperty('--specimen-alpha',String(Math.min(1,Math.max(0,
        (EXIT-flight.seconds/currentLeg.duration)/.07))));
      samplePts.set(PLANE_X,target.y,aircraft.body.position.z).project(camera);
      overlay.style.setProperty('--band-y',((1-samplePts.y)*50)+'%');
    }else{
      overlay.style.removeProperty('--specimen-x');
      overlay.style.removeProperty('--specimen-y');
      overlay.style.removeProperty('--specimen-alpha');
      overlay.style.removeProperty('--band-y');
    }
    clouds.seconds.value=seconds;
    gl.render(scene,camera);
    last=now;
  }
  function updateLeg(leg:Leg|null){
    currentLeg=leg;
    band.visible=!!leg;
    clouds.ribbon.material.uniforms.rare!.value=leg?.sample??0;
    crystals.forEach((m,i)=>{m.visible=i===leg?.sample;});
    render(performance.now());
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=surface;
    if(!w||!h)return;
    camera.copy(stratoCamera(w/h));
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2550000/(w*h))));
    gl.setSize(w,h,false);
    clouds.aspect.value=w/h;
    render(performance.now());
  }
  function animate(now:number){
    if(!document.hidden && now-last>=1000/30)render(now);
    frame=requestAnimationFrame(animate);
  }
  const observer=new ResizeObserver(resize);
  observer.observe(surface);
  motion.addEventListener('change',resize);
  resize();
  frame=requestAnimationFrame(animate);
  const api:StratoScene={
    updateLeg,
    dispose:()=>{
      cancelAnimationFrame(frame);observer.disconnect();motion.removeEventListener('change',resize);
      for(const prop of ['--specimen-x','--specimen-y','--specimen-alpha','--band-y'])
        overlay.style.removeProperty(prop);
      clouds.dispose();
      const geometries=[...crystals.map(m=>m.geometry),...aircraft.body.children.map(m=>(m as Mesh).geometry)];
      geometries.forEach(g=>g.dispose());
      const materials=[...iceMats,
        ...aircraft.body.children.map(m=>(m as Mesh).material)];
      materials.flatMap(m=>Array.isArray(m)?m:[m]).filter((m,i,a)=>a.indexOf(m)===i)
        .forEach(m=>m.dispose());
    },
  };
  return api;
}
