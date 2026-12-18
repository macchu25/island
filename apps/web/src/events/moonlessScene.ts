import { AdditiveBlending, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, PointLight, Points, Scene, ShaderMaterial, Vector3, WebGLRenderTarget,
  type WebGLRenderer } from 'three';
import { randomSequence } from '../cloud/geometry';
import { fogBank } from './mistWater';
import { BUOYS, LENS_HEIGHT, sweepAt, type Beacon } from './moonless';
import { LIGHT, nightHarbour } from './nightHarbour';
import { nightLake, nightSky } from './nightWater';

function searchlight() {
  const shaft = new Mesh(new CylinderGeometry(1.21,.19,1,52,1,true).translate(0,.5,0),
    new ShaderMaterial({
      transparent:true,depthWrite:false,blending:AdditiveBlending,side:DoubleSide,
      vertexShader:`
        varying float u,edge,height;
        void main(){
          vec4 v=modelViewMatrix*vec4(position,1.);
          u=position.y;
          height=(modelMatrix*vec4(position,1.)).y;
          edge=dot(normalize(normalMatrix*normal),normalize(v.xyz));
          gl_Position=projectionMatrix*v;
        }
      `,
      fragmentShader:`
        varying float u,edge,height;
        void main(){
          float strength=smoothstep(0.,.701,abs(edge))*(.094+.246*exp(-u*3.));
          gl_FragColor=vec4(1.,.804,.467,strength*smoothstep(0.,.31,height));
        }
      `,
    }));
  shaft.position.set(...LIGHT);
  shaft.renderOrder=2;
  return shaft;
}

function sparks(){
  const rand=randomSequence(492),positions:number[]=[],intensities:number[]=[];
  function place(x:number,y:number,z:number,size:number) {
    positions.push(x,y,z);
    intensities.push(size);
  }
  place(...LIGHT,4.53);
  for(const x of [-9.86,-8.92,-7.98]) place(x,2.66,-9.04,1.11);
  for(const side of [-1,1]) for(const z of [-5.97,-2.97,.03])
    place(-7.16+side*.736,1.19+Math.max(0,-4.3-z)*.369,z,.98);
  for(const [x,z] of BUOYS) place(x,LENS_HEIGHT,z,-1.3);
  for(let i=0;i<137;i++){
    const z=rand()*18-10;
    const span=(15-z)*.562;
    place((i%2?-1:1)*span*(.32+.76*rand()),.16+rand()*(z<0?3.3:1.45),z,.114+.193*rand());
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('intensity',new Float32BufferAttribute(intensities,1));
  const points=new Points(g,new ShaderMaterial({
    uniforms:{time:{value:0},pixels:{value:720}},
    transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:`
      attribute float intensity;
      uniform float time,pixels;
      varying float seed,alpha;
      void main(){
        seed=intensity;
        alpha=1.;
        vec3 p=position;
        if(abs(seed)<.4){
          float a=time*.92+seed*136.;
          p+=vec3(.32*sin(a),.14*sin(a*1.76),.36*cos(a));
          alpha=.52+.47*sin(a*1.53);
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=max(1.,pixels*abs(seed)/-v.z);
      }
    `,
    fragmentShader:`
      varying float seed,alpha;
      void main(){
        vec2 d=abs(gl_PointCoord-.5);
        float r=length(d);
        float glow=pow(max(0.,1.-2.*r),3.);
        float core=1.-smoothstep(.015,.155,r);
        float rays=max(0.,1.-min(d.x,d.y)*83.)*glow;
        vec3 tint=seed<0.?vec3(.1,.825,1.):vec3(1.,.507,.124);
        if(abs(seed)<.4)tint=vec3(1.,.841,.31);
        gl_FragColor=vec4(tint*glow*.65+core*(tint+.38)+rays*.27,alpha);
      }
    `,
  }));
  points.renderOrder=3;
  return points;
}

export function mountNight(gl:WebGLRenderer,beacon:Beacon) {
  const scene=new Scene(),mirror=new Scene(),camera=new PerspectiveCamera(44,1,.1,193);
  camera.position.set(0,4.65,15);
  camera.rotation.x=-.11;
  const sky=nightSky(),reflection=new WebGLRenderTarget(800,450),water=nightLake(reflection.texture);
  const shore=nightHarbour();
  const stone=new Mesh(shore.geometry,new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:1}));
  const glass=new Mesh(shore.glow,new MeshBasicMaterial({vertexColors:true}));
  scene.fog=mirror.fog=new Fog('#536ca6',14.3,129);
  const rim=new DirectionalLight('#83baff',2.36);
  rim.position.set(4,7,-8);
  const ambient=new HemisphereLight('#9bbafa','#7474b9',1.12);
  const key=new DirectionalLight('#cfc5fc',.944);
  key.position.set(-5,4,9);
  const porch=new PointLight('#ff9747',14,5.5);
  porch.position.set(-8.42,2.79,-7.84);
  const dock=new PointLight('#ff992b',5,4.1);
  dock.position.set(-6.73,1.79,-1.48);
  const lamp=new PointLight('#ffb73f',12,5.4);
  lamp.position.set(LIGHT[0]+.41,LIGHT[1],LIGHT[2]+1.21);
  for(const object of [rim,ambient,key,porch,dock,lamp,stone,glass]){
    scene.add(object);
    mirror.add(object.clone());
  }
  const light=searchlight(),drift=sparks(),fog=fogBank(),plane=new PlaneGeometry(1,1);
  for(const [x,z,w,h] of [[0,-24,69,6.8],[-7,-13,24,2.51],[9,-12.74,23,3.15],
    [5,-7.32,14,1.22],[-5,-5.72,11,.78]] as const){
    const patch=new Mesh(plane,fog);
    patch.position.set(x,h*.5+.01,z);
    patch.scale.set(w,h,1);
    scene.add(patch);
  }
  scene.add(sky,light,water,drift);
  const up=new Vector3(0,1,0),axis=new Vector3(),hit=new Vector3();
  const canvas=gl.domElement,field=canvas.parentElement!;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let last=0,frame=0,wasPlaying=false;
  function render(now:number){
    const time=motion.matches?0:now/1000;
    for (const mat of [sky.material,water.material,drift.material,fog]) mat.uniforms.time!.value=time;
    const sweep=beacon.sweep ?? sweepAt(0,5.26+2.43*Math.sin(time*.56));
    // Continue the ray past the sampling lens to its actual water intercept.
    axis.set(sweep.x,LENS_HEIGHT,sweep.z).sub(light.position);
    hit.copy(light.position).addScaledVector(axis,LIGHT[1]/(LIGHT[1]-LENS_HEIGHT));
    light.scale.y=hit.distanceTo(light.position);
    light.quaternion.setFromUnitVectors(up,axis.normalize());
    water.material.uniforms.spot!.value.set(hit.x,hit.z);
    gl.render(scene,camera);
    wasPlaying=!!beacon.sweep;
    last=now;
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h) return;
    const aspect=w/h;
    const tan=.406*Math.max(1,1.41/aspect);
    camera.aspect=aspect;
    camera.fov=Math.atan(tan)*360/Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    BUOYS.forEach(([x,z],i)=>{
      const q=new Vector3(x,LENS_HEIGHT,z).project(camera);
      field.style.setProperty('--buoy-x'+i,((q.x+1)*50)+'%');
      field.style.setProperty('--buoy-y'+i,((1-q.y)*50)+'%');
    });
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2320000/(w*h))));
    gl.setSize(w,h,false);
    sky.material.uniforms.aspect!.value=aspect;
    sky.material.uniforms.horizon!.value=.5+Math.tan(camera.rotation.x)*.5/tan;
    water.material.uniforms.size!.value.set(canvas.width,canvas.height);
    drift.material.uniforms.pixels!.value=canvas.height*.52/tan;
    // Only the static coast needs a mirrored pass. The pool of searchlight
    // and ripples are computed directly on the lake each frame.
    const below=camera.clone();
    below.position.y*=-1;
    below.rotation.x*=-1;
    const alpha=gl.getClearAlpha(),color=gl.getClearColor(new Color());
    reflection.setSize(Math.min(2048,Math.round(512*aspect)),512);
    gl.setRenderTarget(reflection);
    gl.setClearColor(0,0);
    gl.render(mirror,below);
    gl.setRenderTarget(null);
    gl.setClearColor(color,alpha);
    render(performance.now());
  }
  function animate(now:number){
    if(!document.hidden && (beacon.sweep || wasPlaying || (!motion.matches && now-last>=1000/30))) render(now);
    frame=requestAnimationFrame(animate);
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  motion.addEventListener('change',resize);
  resize();
  frame=requestAnimationFrame(animate);
  return ()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    motion.removeEventListener('change',resize);
    BUOYS.forEach((_,i)=>{
      field.style.removeProperty('--buoy-x'+i);
      field.style.removeProperty('--buoy-y'+i);
    });
    for(const m of [sky,light,water,drift,stone,glass]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    plane.dispose();
    fog.dispose();
    reflection.dispose();
  };
}
