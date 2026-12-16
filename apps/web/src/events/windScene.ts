import { Color, DirectionalLight, DoubleSide, FogExp2, HemisphereLight, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { bayTerrain, gull, surveyJunk } from './windBay';
import { baySky, bayWater } from './windWater';
import type { Helm } from './seaWind';

const pitch=.17;
export const spacing=3.78;
const depth=13;
const eyeHeight=4.65;

export function mountBay(gl:WebGLRenderer,helm:Helm) {
  const scene=new Scene(), coast=new Scene();
  const camera=new PerspectiveCamera(39,1,.12,132);
  camera.position.set(0,eyeHeight,depth);
  camera.rotation.x=-pitch;
  const reflected=camera.clone();
  reflected.position.y=-eyeHeight;
  reflected.rotation.x=pitch;
  const reflection=new WebGLRenderTarget(768,432);
  const sky=baySky();
  const water=bayWater(reflection.texture);
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.89});
  const cliffs=new Mesh(bayTerrain(),material);
  const junk=new Mesh(surveyJunk(),material);
  const wing=gull();
  const birds=Array.from({length:7},()=>new Mesh(wing,material));
  const sun=new DirectionalLight('#ffe0ad',2.84);
  sun.position.set(8,12,-7);
  sun.target.position.set(0,0,-7);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-16,right:16,bottom:-14,top:14,near:.5,far:45});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.038;
  sun.shadow.bias=-.0003;
  sun.shadow.autoUpdate=false;
  sun.shadow.needsUpdate=true;
  cliffs.castShadow=cliffs.receiveShadow=true;
  junk.receiveShadow=true;
  const ambient=new HemisphereLight('#fff5d4','#6cbed9',1.58);
  const fill=new DirectionalLight('#ffe4cd',1.16);
  fill.position.set(-6,4,7);
  scene.fog=new FogExp2('#ffcfac',.016);
  scene.add(sky,water,cliffs,junk,...birds,sun,sun.target,ambient,fill);
  const reflectedSun=sun.clone();
  reflectedSun.castShadow=false;
  coast.fog=scene.fog;
  coast.add(new Mesh(cliffs.geometry,material),reflectedSun,reflectedSun.target,ambient.clone(),fill.clone());
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const surface=gl.domElement;
  const field=surface.parentElement!;
  const uniforms=water.material.uniforms;
  let frame=0,last=0,oldX=-1,oldHeading=0;

  function render(now:number) {
    const t=motion.matches ? 0 : now/1000;
    const x=helm.position*spacing;
    junk.position.set(x,.047*Math.sin(t*1.74+x),0);
    junk.rotation.set(.034*Math.sin(t*1.63)+.029*helm.speed,helm.heading,.026*Math.cos(t*1.79),'YXZ');
    uniforms.seconds!.value=t;
    uniforms.hull!.value.set(x,helm.heading,helm.speed);
    birds.forEach((bird,i)=>{
      const a=i*.36+t*.117;
      bird.position.set(10*Math.sin(a)-2,4.32+.41*Math.sin(i*5.3+t*.57),-14-4*Math.cos(a));
      bird.rotation.set(.31*Math.cos(a*2),-.4*Math.sin(a),Math.cos(a*5)*.23);
    });
    gl.render(scene,camera);
    last=now;
    oldX=helm.position;
    oldHeading=helm.heading;
  }

  function resize(){
    const {clientWidth:w,clientHeight:h}=surface;
    if(!w||!h) return;
    const aspect=w/h;
    camera.aspect=reflected.aspect=aspect;
    camera.fov=reflected.fov=2*Math.atan(.354*Math.max(1,1.54/aspect))*180/Math.PI;
    camera.updateProjectionMatrix();
    reflected.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const projected=new Vector3(spacing,0,0).project(camera);
    field.style.setProperty('--channel-gap',(projected.x*w*.5)+'px');
    field.style.setProperty('--waterline',((1-projected.y)*50)+'%');
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2500000/(w*h))));
    gl.setSize(w,h,false);
    sky.material.uniforms.aspect!.value=aspect;
    sky.material.uniforms.horizon!.value=.5-.5*Math.tan(pitch)/Math.tan(camera.fov*Math.PI/360);
    uniforms.size!.value.set(surface.width,surface.height);
    // The cliffs and the camera stay fixed, so their reflection only needs
    // refreshing on resize. Water distorts it independently on each frame.
    const oldAlpha=gl.getClearAlpha(), oldColor=gl.getClearColor(new Color());
    reflection.setSize(Math.round(426*aspect),426);
    gl.setRenderTarget(reflection);
    gl.setClearColor(0,0);
    gl.render(coast,reflected);
    gl.setRenderTarget(null);
    gl.setClearColor(oldColor,oldAlpha);
    render(performance.now());
  }
  function animate(now:number){
    if(!document.hidden && (motion.matches ? oldX!==helm.position || oldHeading!==helm.heading : now-last>=1000/30)) render(now);
    frame=requestAnimationFrame(animate);
  }
  const observer=new ResizeObserver(resize);
  observer.observe(surface);
  motion.addEventListener('change',resize);
  resize();
  frame=requestAnimationFrame(animate);
  return ()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    motion.removeEventListener('change',resize);
    field.style.removeProperty('--channel-gap');
    field.style.removeProperty('--waterline');
    for(const g of [wing,cliffs.geometry,junk.geometry,sky.geometry,water.geometry]) g.dispose();
    for(const m of [material,sky.material,water.material]) m.dispose();
    sun.shadow.dispose();
    reflection.dispose();
  };
}
