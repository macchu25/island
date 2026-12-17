import { AdditiveBlending, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute,
  FogExp2, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Scene, ShaderMaterial,
  SphereGeometry, Vector3, type WebGLRenderer } from 'three';
import { at, Batch, randomSequence } from '../cloud/geometry';
import { bandAt, ENTRY, EXIT, PLANE_X, type Flight, type Leg } from './stratosphere';

export type StratoScene={updateLeg:(leg:Leg|null)=>void;dispose:()=>void};

const cloudNoise=`
  float hash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noiseAt(vec2 p){
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
      mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
  float cloudFbm(vec2 p){
    return .55*noiseAt(p)+.29*noiseAt(p*2.13)+.16*noiseAt(p*4.61);
  }
`;

function dawnSky(){
  const material=new ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms:{aspect:{value:1},seconds:{value:0}},
    vertexShader:`
      varying vec2 uvScreen;
      void main(){uvScreen=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,1.,1.);}
    `,
    fragmentShader:`
      varying vec2 uvScreen;
      uniform float aspect,seconds;
      ${cloudNoise}
      void main(){
        vec2 p=vec2((uvScreen.x-.72)*aspect,uvScreen.y);
        float haze=exp(-length(p-vec2(0.,.245))*8.4);
        vec3 sky=mix(vec3(.036,.096,.216),vec3(.18,.43,.61),smoothstep(.07,.84,uvScreen.y));
        sky=mix(sky,vec3(.973,.648,.516),.75*smoothstep(.04,.37,uvScreen.y));
        sky+=vec3(.25,.275,.23)*haze;
        vec2 c=vec2(uvScreen.x*aspect,uvScreen.y);
        float n=cloudFbm(c*vec2(5.,13.)+vec2(seconds*.004,0.));
        sky=mix(sky,vec3(.82,.82,.91),.24*smoothstep(.61,.82,n)*smoothstep(.3,.87,uvScreen.y));
        sky+=vec3(1.,.79,.48)*exp(-length(p-vec2(0.,.245))*24.)*.15;
        float sun=length(vec2(p.x,p.y-.246));
        sky=mix(sky,vec3(1.,.914,.73),1.-smoothstep(.021,.023,sun));
        sky+=vec3(.36,.22,.18)*exp(-abs(p.y-.247)*42.)*(1.-smoothstep(.15,.77,abs(p.x)));
        gl_FragColor=vec4(sky,1.);
      }
    `,
  });
  const mesh=new Mesh(new PlaneGeometry(2,2),material);
  mesh.frustumCulled=false;mesh.renderOrder=-20;
  return mesh;
}

function atmosphericDeck(){
  const geometry=new PlaneGeometry(270,150,1,1);
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,side:DoubleSide,
    uniforms:{time:{value:0},colorA:{value:new Color('#fff4e4')},colorB:{value:new Color('#c8e7f5')}},
    vertexShader:`
      varying vec3 world;
      void main(){vec4 v=modelMatrix*vec4(position,1.);world=v.xyz;gl_Position=projectionMatrix*viewMatrix*v;}
    `,
    fragmentShader:`
      varying vec3 world;
      uniform float time;
      uniform vec3 colorA,colorB;
      ${cloudNoise}
      void main(){
        vec2 p=world.xz;
        vec2 warp=vec2(cloudFbm(p*.035+vec2(time*.004,0.)),cloudFbm(p*.03+vec2(0.,time*.003)));
        float n=.71*cloudFbm(p*.072+warp*2.)+.29*cloudFbm(p*.19-warp);
        float shore=1.-smoothstep(.008,.18,abs(n-.525+(.5-cloudFbm(p*.021))* .08));
        float blanket=smoothstep(.424,.55,n);
        float cloud=max(blanket,shore*.79);
        vec3 tint=mix(colorB,colorA,clamp(.35+.6*cloudFbm(p*.026),0.,1.));
        float silver=smoothstep(.5,.76,cloudFbm(p*.15+time*.002));
        tint=mix(tint,vec3(.95,.83,.81),silver*.48);
        float alpha=cloud*smoothstep(.03,.22,cloudFbm(p*.11+warp));
        gl_FragColor=vec4(tint,alpha*.84);
      }
    `,
  });
  const deck=new Mesh(geometry,material);
  deck.rotation.x=-Math.PI/2;
  deck.position.set(0,-4,-54);
  deck.renderOrder=-4;
  return deck;
}

function cloudBanks(){
  const puffData:[{position:Vector3;scale:Vector3;rotation:number;color:Color}[],
    {position:Vector3;scale:Vector3;rotation:number;color:Color}[]]=[[],[]];
  const materials=[
    new MeshStandardMaterial({side:DoubleSide,roughness:1,transparent:true,opacity:.96}),
    new MeshStandardMaterial({side:DoubleSide,roughness:1,transparent:true,opacity:.76}),
  ];
  const rng=randomSequence(74821);
  const clusters=[
    {center:[0,.35,-10] as const,rx:20,rz:17,count:86},
    {center:[0,1.15,-24] as const,rx:29,rz:23,count:102},
    {center:[0,2.45,-40] as const,rx:37,rz:28,count:96},
    {center:[0,4.7,-44] as const,rx:39,rz:30,count:38},
  ];
  for(const c of clusters) for(let i=0;i<c.count;i++){
    const a=rng()*Math.PI*2,u=Math.sqrt(rng());
    const x=c.center[0]+Math.cos(a)*u*c.rx;
    const z=c.center[2]+Math.sin(a)*u*c.rz;
    const y=c.center[1]+(rng()-.5)*(c.center[1]<2?1.1:2.2);
    const r=.88+rng()*1.42;
    const colors=c.center[1]<2?['#fcf7ee','#fffdf3','#e0edf5','#f5eee8','#d5e8f3']:
      ['#f7f0ed','#e4edf5','#d9e6f1','#fff8f0'];
    const paletteColor=new Color(colors[Math.floor(rng()*colors.length)]!);
    const layer=puffData[c.center[1]<2?0:1]!;
    layer.push({position:new Vector3(x,y,z),
      scale:new Vector3(r*(1.14+rng()*.7),r*(.55+rng()*.3),r*(.88+rng()*.66)),
      rotation:rng()*Math.PI*2,color:paletteColor});
  }
  const puffGeometry=new SphereGeometry(1,12,9);
  const vertices=puffGeometry.getAttribute('position');
  for(let i=0;i<vertices.count;i++){
    const p=new Vector3().fromBufferAttribute(vertices,i);
    const bump=.032*Math.sin(p.x*8.2+p.z*5.4)*Math.cos(p.y*6.8-p.x*3.2)
      +.016*Math.sin(p.z*12.+p.y*7.1);
    vertices.setXYZ(i,p.x*(1+bump),p.y*(1+bump),p.z*(1+bump));
  }
  puffGeometry.computeVertexNormals();
  const dummy=new Object3D();
  return puffData.map((layer,i)=>{
    const mesh=new InstancedMesh(puffGeometry,materials[i]!,layer.length);
    layer.forEach((puff,j)=>{
      dummy.position.copy(puff.position);
      dummy.scale.copy(puff.scale);
      dummy.rotation.set(.03*Math.sin(j*2.1),puff.rotation,.025*Math.cos(j*1.7));
      dummy.updateMatrix();
      mesh.setMatrixAt(j,dummy.matrix);
      mesh.setColorAt(j,puff.color);
    });
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();
    return mesh;
  });
}

function crystal(sample:number){
  const g=new BufferGeometry(),p:number[]=[],color=new Color();
  const palettes=sample===1?['#eaffff','#b9eeff','#faffff']:['#dffbff','#c1f1f1','#faffff'];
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

function ribbonCloud(){
  const b=new Batch(),rng=randomSequence(2271);
  for(let i=0;i<23;i++){
    const x=(i-11)*.43,y=.18*Math.sin(i*.78),z=.41*Math.cos(i*.44);
    const r=.35+rng()*.28;
    b.rock([x,y,z],[r*1.52,r*.59,r*.96],
      i%4===0?'#eaf7ff':i%2?'#f4f7fc':'#fff8ef',rng()*.18,true);
  }
  return b.finish();
}

// A compact, braced two-wing survey biplane with a radial engine and a
// geared propeller. Each colour family stays in one draw call.
function airplane(){
  const red=new Batch(),cream=new Batch(),trim=new Batch(),brass=new Batch();
  red.box([-.18,.45,0],[1.64,.105,5.05],'#ce4b38');
  red.box([-.18,-.34,0],[1.54,.092,4.36],'#d95a43');
  red.box([-.82,.73,0],[.55,.07,1.34],'#bd473b');
  red.box([-.78,-.56,0],[.53,.06,1.38],'#ce4b38');
  red.box([-1.02,-.04,0],[.55,.068,2.11],'#cf4e43');
  red.box([-1.31,-.04,0],[.62,.055,.62],'#ce4b43');
  // Engine cowling and the long cloth-covered fuselage.
  red.rock([1.03,.01,0],[.47,.43,.43],'#b84331',0,true);
  red.rock([-.1,.015,0],[1.9,.33,.315],'#b84a37',0,true);
  red.rock([-.74,.02,0],[.62,.251,.276],'#923d3b',0,true);
  // Tapered rounded wing tips and the cockpit combing.
  for(const s of [-1,1]){
    red.box([-.18,.45,s*2.47],[1.45,.09,.13],'#ba4034',[0,0,-s*.035]);
    red.box([-.18,-.34,s*2.12],[1.33,.08,.13],'#c34338');
    cream.box([-.61,.502,s*1.92],[.18,.018,.86],'#ffdeaa');
    cream.box([-.61,-.289,s*1.69],[.17,.016,.72],'#ffdfb3');
    // Interplane struts, paired in swept-forward bays.
    for(const z of [s*1.18,s*2.22]){
      trim.beam([-.78,-.31,z],[.05,.42,z],.054,'#433c46');
      trim.beam([.04,-.31,z],[.78,.42,z],.045,'#56424a');
    }
    trim.beam([-.95,-.1,s*.28],[-.49,.71,s*.27],.035,'#f6dcae');
    trim.beam([-.4,-.31,s*.29],[.1,.76,s*.31],.034,'#f6dcae');
    trim.beam([-1.13,-.11,s*.27],[-.71,.75,s*.28],.031,'#544044');
    brass.beam([1.21,.25,s*.07],[1.43,.05,s*.07],.021,'#f7ca82');
  }
  // Landing gear, axles, and two small fabric-covered tail surfaces.
  trim.beam([.25,-.21,-.43],[.15,-.88,-.53],.052,'#393946');
  trim.beam([.25,-.21,.43],[.15,-.88,.53],.052,'#393946');
  trim.beam([-.45,-.89,-.67],[-.45,-.89,.67],.055,'#383743');
  trim.rock([-.45,-.9,-.69],[.16,.13,.1],'#292c39',0,true);
  trim.rock([-.45,-.9,.69],[.16,.13,.1],'#292c39',0,true);
  red.box([-1.13,.1,0],[.39,.085,.96],'#d65145');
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

function starfield(){
  const count=690,rng=randomSequence(3045),positions:number[]=[],colors:number[]=[];
  const color=new Color();
  for(let i=0;i<count;i++){
    const x=(rng()-.5)*135,y=4+rng()*47,z=-62-rng()*92;
    positions.push(x,y,z);
    const c=color.set(i%11===0?'#fff1d1':i%4?'#cad8fa':'#ffddc4');
    colors.push(c.r,c.g,c.b);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  const points=new Points(g,new PointsMaterial({size:.095,sizeAttenuation:true,transparent:true,vertexColors:true,opacity:.69}));
  points.frustumCulled=false;
  return points;
}

function wisps(){
  const rng=randomSequence(8134),b=new Batch();
  for(let i=0;i<44;i++){
    const x=(rng()-.5)*96,z=-8-rng()*62,y=2.8+rng()*6.3;
    const s=.29+rng()*1.14;
    b.rock([x,y,z],[s*2.6,s*.34,s*.8],i%3?'#d9e8f5':'#f3e8e2',rng()*6.2,true);
  }
  return b.finish();
}

export function mountStratosphere(gl:WebGLRenderer,flight:Flight){
  const scene=new Scene(),camera=stratoCamera(1);
  scene.fog=new FogExp2('#bfd5e5',.011);
  const sky=dawnSky(),deck=atmosphericDeck(),banks=cloudBanks(),stars=starfield();
  const highVeil=new Mesh(wisps(),new MeshStandardMaterial({vertexColors:true,side:DoubleSide,
    roughness:1,transparent:true,opacity:.53,flatShading:true}));
  banks.forEach(mesh=>{scene.add(mesh);mesh.receiveShadow=true;});
  const bandGeometry=ribbonCloud();
  const bandMat=new MeshStandardMaterial({vertexColors:true,roughness:1,transparent:true,opacity:.92,
    flatShading:true,side:DoubleSide});
  const band=new Group(),bandPuff=new Mesh(bandGeometry,bandMat);
  const iceMats=[
    new MeshStandardMaterial({vertexColors:true,roughness:.19,metalness:.02,emissive:'#a9e4fa',emissiveIntensity:.23}),
    new MeshStandardMaterial({vertexColors:true,roughness:.13,metalness:.06,emissive:'#d6fbff',emissiveIntensity:.42}),
  ];
  const crystals=[new Mesh(crystal(0),iceMats[0]!),new Mesh(crystal(1),iceMats[1]!)];
  crystals[0]!.position.set(.6,.22,.1);
  crystals[0]!.scale.setScalar(.73);
  crystals[1]!.position.set(.6,.22,.1);
  crystals[1]!.visible=false;
  const haloGeometry=new IcosahedronGeometry(.71,2);
  const halo=new Mesh(haloGeometry,new MeshBasicMaterial({color:'#d8ffff',transparent:true,opacity:.32,
    wireframe:true,blending:AdditiveBlending,depthWrite:false}));
  halo.position.set(.6,.22,.1);
  band.add(bandPuff,halo,...crystals);
  scene.add(band);

  const aircraft=airplane(),planeLight=new HemisphereLight('#fff6e9','#859bb4',1.25);
  const sun=new DirectionalLight('#fff3d5',2.7);
  sun.position.set(-6,12,8);
  const rim=new DirectionalLight('#c6e9ff',1.48);
  rim.position.set(6,5,-12);
  const fill=new DirectionalLight('#ffd5bf',.8);
  fill.position.set(-10,4,-4);
  aircraft.body.position.set(PLANE_X,0,.35);
  aircraft.body.scale.setScalar(1.22);
  scene.add(sky,deck,highVeil,stars,aircraft.body,planeLight,sun,rim,fill);
  const samplePts=new Vector3(),surface=gl.domElement,overlay=surface.parentElement!;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=0,currentLeg:Leg|null=null;

  function render(now:number){
    const seconds=motion.matches?0:now/1000;
    if(flight.active){
      aircraft.body.position.y=11.25-13.5*flight.y+.055*Math.sin(seconds*2.25);
    aircraft.body.rotation.set(.045*Math.sin(seconds*1.6),Math.PI/2+.055*Math.sin(seconds*.48),
        Math.max(-.16,Math.min(.16,-flight.velocity*.31)),'YXZ');
      aircraft.propeller.rotation.x=seconds*52;
    }else{
      aircraft.body.position.y=11.25-13.5*flight.y;
      aircraft.body.rotation.set(.018*Math.sin(seconds),Math.PI/2,.014*Math.sin(seconds*.77),'YXZ');
      aircraft.propeller.rotation.x=seconds*12;
    }
    if(currentLeg){
      const target=samplePosition(currentLeg,flight.seconds);
      band.position.copy(target);
      band.rotation.z=.036*Math.sin(seconds*1.15);
      band.rotation.y=.045*Math.sin(seconds*.83);
      halo.rotation.set(seconds*.42,seconds*.61,seconds*.28);
      samplePts.set(target.x,target.y+.78,-1.2).project(camera);
      const rect=surface.getBoundingClientRect();
      const left=(samplePts.x+1)*rect.width*.5,top=(1-samplePts.y)*rect.height*.5;
      overlay.style.setProperty('--specimen-x',left+'px');
      overlay.style.setProperty('--specimen-y',top+'px');
      overlay.style.setProperty('--approach',String(Math.max(0,Math.min(1,
        (flight.seconds/currentLeg.duration-ENTRY)/(EXIT-ENTRY)))));
      overlay.style.setProperty('--specimen-alpha',String(Math.min(1,Math.max(0,
        (flight.seconds/currentLeg.duration-ENTRY)/.12))));
      overlay.style.setProperty('--band-y',((1-samplePts.y)*50)+'%');
    }else{
      overlay.style.removeProperty('--specimen-x');
      overlay.style.removeProperty('--specimen-y');
      overlay.style.removeProperty('--approach');
      overlay.style.removeProperty('--specimen-alpha');
      overlay.style.removeProperty('--band-y');
    }
    deck.material.uniforms.time!.value=seconds;
    if(!motion.matches){
      const drift=.07*Math.sin(seconds*.074);
      banks[0]!.position.x=drift;
      banks[1]!.position.x=-drift*.57;
      highVeil.position.x=.11*Math.sin(seconds*.04);
    }
    gl.render(scene,camera);
    last=now;
  }
  function updateLeg(leg:Leg|null){currentLeg=leg;render(performance.now());}
  function resize(){
    const {clientWidth:w,clientHeight:h}=surface;
    if(!w||!h)return;
    camera.copy(stratoCamera(w/h));
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2550000/(w*h))));
    gl.setSize(w,h,false);
    sky.material.uniforms.aspect!.value=w/h;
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
      for(const prop of ['--specimen-x','--specimen-y','--approach','--band-y'])
        overlay.style.removeProperty(prop);
      const geometries=[sky.geometry,deck.geometry,banks[0]!.geometry,banks[1]!.geometry,
        highVeil.geometry,stars.geometry,bandGeometry,haloGeometry,
        ...crystals.map(m=>m.geometry),...aircraft.body.children.map(m=>(m as Mesh).geometry)];
      geometries.forEach(g=>g.dispose());
      const materials=[sky.material,deck.material,banks[0]!.material,banks[1]!.material,
        highVeil.material,stars.material,bandMat,...iceMats,halo.material,
        ...aircraft.body.children.map(m=>(m as Mesh).material)];
      materials.flatMap(m=>Array.isArray(m)?m:[m]).filter((m,i,a)=>a.indexOf(m)===i)
        .forEach(m=>m.dispose());
    },
  };
  return api;
}
