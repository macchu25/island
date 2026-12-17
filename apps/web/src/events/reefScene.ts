import { BufferGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, FogExp2, Group, HemisphereLight,
  InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Points, Scene, ShaderMaterial,
  type WebGLRenderer } from 'three';
import { randomSequence } from '../cloud/geometry';
import { coralReef } from './reef';
import { flipper, reefFish, turtle } from './reefLife';
import { reefLight, waterCeiling } from './reefWater';

function plankton(){
  const random=randomSequence(5991);
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(Array.from({length:620*3},random),3));
  const cloud=new Points(g,new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:{value:0},height:{value:720}},
    vertexShader:`
      uniform float time,height;
      varying float bubble,alpha;
      void main(){
        bubble=step(.86,position.x);
        float f=fract(position.y+time*(.013+.031*bubble+.006*position.z));
        float a=time*.62+position.z*41.;
        float x=mix(position.x*25.-10.75,(position.x<.93?-4.63:4.98)+.541*sin(a*.21),bubble);
        vec3 v=vec3(x+.259*sin(a+f*9.),f*9.,position.z*14.-11.43);
        vec4 pos=modelViewMatrix*vec4(v,1.);
        gl_Position=projectionMatrix*pos;
        gl_PointSize=height*(.027+.038*position.y+.14*bubble*position.z)/-pos.z;
        alpha=(.69+.24*sin(a*2.))*smoothstep(0.,.144,f);
      }
    `,
    fragmentShader:`
      varying float bubble,alpha;
      void main(){
        vec2 v=gl_PointCoord-.5;
        float a=1.-smoothstep(.06,.481,length(v));
        float rim=1.-smoothstep(.008,.053,abs(length(v)-.423));
        float flash=1.-smoothstep(.05,.137,length(v+vec2(.213,.231)));
        gl_FragColor=vec4(mix(vec3(.867,1.,.792),vec3(.768,.98,1.),bubble),
          alpha*mix(a,.58*rim+flash+.15*a,bubble));
      }
    `,
  }));
  cloud.frustumCulled=false;
  return cloud;
}

export function reefCamera(aspect:number){
  const camera=new PerspectiveCamera(2*Math.atan(.436*Math.max(1,1.6/aspect))*180/Math.PI,aspect,.1,73);
  camera.position.set(0,3.47,11);
  camera.rotation.x=-.033;
  camera.updateMatrixWorld();
  return camera;
}

export const schoolSizes=[5,16] as const;

// Separate depth bands for the two schools. Turn along the tangent to
// each orbit so the fish keep facing their direction of travel.
export function swimFish(object:Object3D,distant:boolean,i:number,t:number){
  const a=t*(distant?.193:.314)+(distant?-.837:2.973);
  const rx=distant?3.76:.804,rz=distant?1.72:.965;
  const x=distant?(i%6-2.5)*.948+Math.sin(i*3.32)*.241 : 3.32+(i-2)*.55;
  const y=distant ? 4.89+Math.floor(i/6)*.502+.134*Math.cos(i*4.63+t*.5)
    : 2.44-.421*Math.cos(i*2.614)+.162*Math.sin(a*2+i);
  const z=distant?-6.88-.24*(i%3):-2.96-.22*(i%4);
  object.position.set(x+rx*Math.sin(a),y,z+rz*Math.cos(a));
  object.rotation.set(.076*Math.sin(3*a),Math.atan2(rz*Math.sin(a),rx*Math.cos(a))
    +.129*Math.sin(4.66*t+i),.119*Math.sin(t+i),'YXZ');
  object.scale.setScalar(distant?.212+.027*(i%4):.293+.039*(i%3));
  object.updateMatrix();
}

export function mountReef(gl:WebGLRenderer){
  const scene=new Scene(),camera=reefCamera(1);
  const overhead=waterCeiling(),floor=new Mesh(coralReef(),reefLight()),specks=plankton();
  const scales=new MeshStandardMaterial({vertexColors:true,roughness:.87,side:DoubleSide});
  const swimmer=new Group(),body=new Mesh(turtle(),scales);
  swimmer.add(body);
  const fins=[1,-1].flatMap(side=>[false,true].map(rear=>{
    const fin=new Mesh(flipper(side,rear),scales);
    fin.position.set(rear?-.982:.758,-.091,(rear?.449:.614)*side);
    swimmer.add(fin);
    return {fin,side,rear};
  }));
  const schools=schoolSizes.map((count,k)=>new InstancedMesh(reefFish(k===0),scales,count));
  for(const school of schools) school.frustumCulled=false;
  const ambient=new HemisphereLight('#faffeb','#8cbfd3',1.88);
  const light=new DirectionalLight('#fff4b7',2.26);
  light.position.set(5,7,4);
  const rim=new DirectionalLight('#9ffbff',1.57);
  rim.position.set(-3,5,-6);
  scene.fog=new FogExp2('#087d9e',.025);
  scene.add(overhead,floor,specks,swimmer,...schools,ambient,light,rim);
  const canvas=gl.domElement,object=new Object3D();
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=0;
  const start=performance.now();
  function render(now:number){
    const t=motion.matches ? 0:(now-start)/1000;
    const cycle=t*1.53;
    swimmer.position.set(-.72+1.06*Math.sin(t*.263),3.168+.246*Math.sin(t*.716),.28+.36*Math.cos(t*.417));
    swimmer.rotation.set(.388+.057*Math.cos(cycle),-.474+.146*Math.sin(t*.31),.084+.07*Math.sin(cycle),'YXZ');
    swimmer.scale.setScalar(1.08);
    for(const {fin,side,rear} of fins){
      fin.rotation.x=side*(rear?.13+.23*Math.sin(cycle-.95):.52+.536*Math.cos(cycle));
      fin.rotation.y=side*(rear?.14:.21*Math.sin(cycle));
      fin.rotation.z=.149*Math.sin(cycle-.24);
    }
    schools.forEach((school,k)=>{
      for(let i=0;i<school.count;i++) {
        swimFish(object,k===1,i,t);
        school.setMatrixAt(i,object.matrix);
      }
      school.instanceMatrix.needsUpdate=true;
    });
    floor.material.uniforms.turtle!.value.copy(swimmer.position);
    for(const material of [overhead.material,floor.material,specks.material]) material.uniforms.time!.value=t;
    gl.render(scene,camera);
    last=now;
  }
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h) return;
    camera.copy(reefCamera(w/h));
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2110000/(w*h))));
    gl.setSize(w,h,false);
    specks.material.uniforms.height!.value=canvas.height;
    overhead.material.uniforms.aspect!.value=w/h;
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
    observer.disconnect();
    motion.removeEventListener('change',resize);
    cancelAnimationFrame(frame);
    for(const school of schools) school.dispose();
    for(const mesh of [overhead,floor,specks,body,...schools,...fins.map(f=>f.fin)]) mesh.geometry.dispose();
    for(const material of [scales,overhead.material,floor.material,specks.material]) material.dispose();
  };
}
