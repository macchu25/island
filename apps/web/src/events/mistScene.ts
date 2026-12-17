import { BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Fog, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Points,
  Scene, ShaderMaterial, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { randomSequence } from '../cloud/geometry';
import { vents } from './iodine';
import { mistCoast } from './mistCoast';
import { fogBank, mistSky, mistWater } from './mistWater';

function petals() {
  const geometry=new BufferGeometry(),rand=randomSequence(2517);
  const seeds=Array.from({length:212*3},rand);
  geometry.setAttribute('position',new Float32BufferAttribute(seeds,3));
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:{value:0},resolution:{value:720}},
    vertexShader:`
      uniform float time,resolution;
      varying float angle,opacity;
      void main(){
        float fall=fract(position.y+time*(.053+.04*position.z));
        float x=(position.x-.5)*24.+sin(time*1.31+position.z*52.)*.339+fall*2.5;
        float z=position.z*13.-7.5;
        vec3 v=vec3(x,7.83*(1.-fall),z);
        vec4 pos=modelViewMatrix*vec4(v,1.);
        angle=position.z*18.+time*1.063;
        gl_Position=projectionMatrix*pos;
        gl_PointSize=max(1.,resolution*.109/-pos.z);
        opacity=smoothstep(.01,.19,fall)*(1.-smoothstep(.913,1.,fall));
      }
    `,
    fragmentShader:`
      varying float angle,opacity;
      void main(){
        vec2 p=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(gl_PointCoord-.5);
        float a=1.-smoothstep(.21,.42,length(p*vec2(1.,1.74+.46*sin(angle))));
        gl_FragColor=vec4(1.,.741,.848,a*opacity);
      }
    `
  });
  const cloud=new Points(geometry,material);
  cloud.frustumCulled=false;
  return cloud;
}

export function inletCamera(aspect:number) {
  const fov=2*Math.atan(.384*Math.max(1,1.59/aspect))*180/Math.PI;
  const camera=new PerspectiveCamera(fov,aspect,.15,155);
  camera.position.set(0,6.25,15);
  camera.rotation.x=-.203;
  camera.updateMatrixWorld();
  return camera;
}

export function mountInlet(gl:WebGLRenderer){
  const scene=new Scene(),mirror=new Scene(),camera=inletCamera(1);
  const reflection=new WebGLRenderTarget(840,480);
  const sky=mistSky(),water=mistWater(reflection.texture),drift=petals();
  const coast=mistCoast();
  const stone=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.96});
  const lights=new MeshBasicMaterial({vertexColors:true});
  const landscape=new Mesh(coast.geometry,stone),lanterns=new Mesh(coast.glow,lights);
  const moonlight=new DirectionalLight('#eeeaff',2.16);
  moonlight.position.set(2,9,-6);
  const warm=new DirectionalLight('#ffccbb',1.23);
  warm.position.set(-5,4,7);
  const ambient=new HemisphereLight('#c3c3ff','#9781df',1.48);
  const porch=new PointLight('#ff8e37',12,5);
  porch.position.set(-8.15,2.69,-5.82);
  const gate=new PointLight('#ff9064',16,6);
  gate.position.set(8.36,2.83,-3.44);
  scene.fog=mirror.fog=new Fog('#aa8bcb',14.4,67);
  for(const source of [moonlight,warm,ambient,porch,gate]){
    scene.add(source);
    mirror.add(source.clone());
  }
  mirror.add(landscape.clone(),lanterns.clone());
  scene.add(sky,landscape,lanterns,water,drift);
  const fog=fogBank(),plane=new PlaneGeometry(1,1);
  for(const [x,z,w,h] of [[0,-21,67,8.4],[-8,-13.09,31,4.81],[9,-10.15,22,3.61],
    [-6,-5.15,14,2.636],[5,-3.31,18,2.29],[-3,1.6,13,1.69],[6,2.43,12,1.81]] as const){
    const cloud=new Mesh(plane,fog);
    cloud.position.set(x,h*.5-.11,z);
    cloud.scale.set(w,h,1);
    scene.add(cloud);
  }
  const canvas=gl.domElement,field=canvas.parentElement!;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=0;
  function render(now:number){
    const t=motion.matches?0:now/1000;
    for(const m of [water.material,drift.material,fog]) m.uniforms.time!.value=t;
    gl.render(scene,camera);
    last=now;
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h) return;
    const aspect=w/h;
    camera.copy(inletCamera(aspect));
    const below=camera.clone();
    below.position.y=-camera.position.y;
    below.rotation.x=-camera.rotation.x;
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2550000/(w*h))));
    gl.setSize(w,h,false);
    sky.material.uniforms.aspect!.value=aspect;
    sky.material.uniforms.horizon!.value=.5+.5*Math.tan(camera.rotation.x)/Math.tan(camera.fov*Math.PI/360);
    drift.material.uniforms.resolution!.value=canvas.height;
    water.material.uniforms.size!.value.set(canvas.width,canvas.height);
    vents.forEach(([x,z],i)=>{
      const q=new Vector3(x,0,z).project(camera);
      field.style.setProperty('--mist-x'+i,((q.x+1)*50)+'%');
      field.style.setProperty('--mist-y'+i,((1-q.y)*50)+'%');
    });
    // Only the static architecture and shoreline are reflected. Ripples
    // animate in the water shader without a second full scene on each frame.
    const alpha=gl.getClearAlpha(),color=gl.getClearColor(new Color());
    reflection.setSize(Math.round(478*aspect),478);
    gl.setRenderTarget(reflection);
    gl.setClearColor(0,0);
    gl.render(mirror,below);
    gl.setRenderTarget(null);
    gl.setClearColor(color,alpha);
    render(performance.now());
  }
  function animate(now:number){
    if(!motion.matches && !document.hidden && now-last>=1000/30) render(now);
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
    vents.forEach((_,i)=>{
      field.style.removeProperty('--mist-x'+i);
      field.style.removeProperty('--mist-y'+i);
    });
    for(const g of [coast.geometry,coast.glow,water.geometry,sky.geometry,plane,drift.geometry]) g.dispose();
    for(const m of [stone,lights,sky.material,water.material,fog,drift.material]) m.dispose();
    reflection.dispose();
  };
}
