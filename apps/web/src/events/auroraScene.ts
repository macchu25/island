import { AdditiveBlending, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, PointLight,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, Points,
  Scene, ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { auroraSky } from './auroraSky';
import { cameraPitch, chimney, lanternGlass, observatory, ridges, scopeAngle, scopePivot, telescope, windowLight } from './observatory';

export type Aim = {x:number; y:number; active:boolean};

// Damped altitude drive. Keep the reticle responsive while the instrument
// accelerates and brakes, even if the pointer jumps across the whole sky.
export function slewScope(angle:number,speed:number,target:number,seconds:number) {
  let remaining=Math.min(.1,seconds);
  while(remaining>0) {
    const dt=Math.min(remaining,1/120);
    const error=target-angle;
    const acceleration=18*18*error-36*speed;
    speed=Math.max(-4.2,Math.min(4.2,speed+acceleration*dt));
    if (Math.abs(error)<.0005 || (target-angle-speed*dt)*error<=0) {
      return {angle:target,speed:0};
    }
    angle+=speed*dt;
    remaining-=dt;
  }
  return {angle,speed};
}

export function mountAurora(gl:WebGLRenderer,aim:Aim) {
  const scene=new Scene();
  const camera=new OrthographicCamera(-12,12,7,-7,.1,80);
  camera.position.set(0,30*Math.sin(cameraPitch),30*Math.cos(cameraPitch));
  camera.lookAt(0,0,0);
  const sky=auroraSky();
  const far=new Mesh(ridges(),new MeshBasicMaterial({side:DoubleSide,vertexColors:true}));
  far.quaternion.copy(camera.quaternion);
  far.position.set(0,0,-18).applyQuaternion(camera.quaternion);
  const site=observatory();
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide});
  material.onBeforeCompile = shader=>{
    shader.uniforms.windowLight={value:new Color(windowLight)};
    shader.uniforms.lanternGlass={value:new Color(lanternGlass)};
    shader.fragmentShader='uniform vec3 windowLight, lanternGlass;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `
        float pane=1.-step(.018,distance(vColor.rgb,windowLight));
        float lamp=1.-step(.018,distance(vColor.rgb,lanternGlass));
        totalEmissiveRadiance+=pane*vec3(.73,.291,.059)+lamp*vec3(1.8,.93,.31);
      `);
  };
  const ridge=new Mesh(site.geometry,material);
  const scope=new Mesh(telescope(),material);
  scope.position.set(...scopePivot);
  const sun=new DirectionalLight('#b4d1ff',1.63);
  sun.position.set(7,9,5);
  sun.target.position.set(0,-4,-1);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-14,right:14,top:10,bottom:-10,near:1,far:40});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.028;
  sun.shadow.bias=-.00022;
  sun.shadow.autoUpdate=false;
  ridge.castShadow=ridge.receiveShadow=true;
  scope.castShadow=scope.receiveShadow=true;
  const fill=new DirectionalLight('#ff6682',1.34);
  fill.position.set(-4,4,-5);
  scene.add(sky,far,ridge,scope,sun,sun.target,fill,new HemisphereLight('#abb6fe','#71507e',.85));
  const sources=[...site.entrances,...site.lanterns];
  sources.forEach((p,i)=>{
    const doorway=i<site.entrances.length;
    const bulb=new PointLight('#ffac55',doorway ? 1.72 : .64,doorway ? 3.15 : 1.52,2);
    bulb.position.set(...p);
    scene.add(bulb);
  });

  const positions=new BufferGeometry();
  positions.setAttribute('position',new Float32BufferAttribute(sources.flat(),3));
  const shine=new ShaderMaterial({
    transparent:true, blending:AdditiveBlending, depthWrite:false, depthTest:true,
    uniforms:{pixelScale:{value:0}},
    vertexShader:`
      uniform float pixelScale;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=pixelScale;
      }`,
    fragmentShader:`
      void main(){
        float glow=max(0.,1.-length(gl_PointCoord-.5)*2.);
        gl_FragColor=vec4(1.,.46,.108,.42*glow*glow);
      }`,
  });
  scene.add(new Points(positions,shine));

  const vapor=new BufferGeometry();
  const puffs=new Float32BufferAttribute(new Float32Array(9*3),3);
  vapor.setAttribute('position',puffs);
  const mist=new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{size:{value:0},time:sky.material.uniforms.skyTime!},
    vertexShader:`
      uniform float size, time;
      varying float age;
      void main(){
        age=fract(float(gl_VertexID)/9.+time*.167);
        vec3 p=position+vec3(-age*age*1.76+sin(age*13.+time)*.065,age*2.14,0.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=size*(.21+age*.95);
      }`,
    fragmentShader:`
      varying float age;
      void main(){
        float a=1.-smoothstep(.03,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.85,.79,.96,a*(1.-age)*.24);
      }`,
  });
  const smoke = new Points(vapor,mist);
  smoke.position.set(...chimney);
  scene.add(smoke);

  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const screen=new Vector3();
  let frame=0, last=0,shadowAngle=-1;
  const parked=.62;
  let drive={angle:parked,speed:0};
  function targetAngle(){
    if(!aim.active) return parked;
    const dx=(2*aim.x-1-screen.x)*camera.right;
    const dy=(1-2*aim.y-screen.y)*camera.top;
    return scopeAngle(dx,dy);
  }
  function draw(now:number) {
    sky.material.uniforms.skyTime!.value=motion.matches ? 0 : now/1000;
    const target=targetAngle();
    drive=motion.matches ? {angle:target,speed:0} :
      slewScope(drive.angle,drive.speed,target,(now-last)/1000);
    scope.rotation.z=drive.angle;
    if(Math.abs(scope.rotation.z-shadowAngle)>.016){
      sun.shadow.needsUpdate=true;
      shadowAngle=scope.rotation.z;
    }
    gl.render(scene,camera);
    last=now;
  }
  function resize() {
    const {clientWidth:w,clientHeight:h}=gl.domElement;
    if(!w || !h) return;
    const aspect=w/h;
    camera.top=Math.max(7,10.8/aspect);
    camera.bottom=-camera.top;
    camera.right=aspect*camera.top;
    camera.left=-camera.right;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    screen.set(...scopePivot).project(camera);
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2800000/(w*h))));
    gl.setSize(w,h,false);
    sky.material.uniforms.aspect!.value=aspect;
    shine.uniforms.pixelScale!.value=gl.domElement.height/camera.top*.61;
    mist.uniforms.size!.value=gl.domElement.height/camera.top*.91;
    draw(performance.now());
  }
  function animate(now:number) {
    if(!document.hidden && (motion.matches ? drive.angle!==targetAngle() : now-last>=1000/28)) {
      draw(now);
    }
    frame=requestAnimationFrame(animate);
  }
  const observer=new ResizeObserver(resize);
  observer.observe(gl.domElement);
  motion.addEventListener('change',resize);
  resize();
  frame=requestAnimationFrame(animate);
  return ()=>{
    cancelAnimationFrame(frame);
    motion.removeEventListener('change',resize);
    observer.disconnect();
    sun.shadow.dispose();
    for(const object of [sky,far,scope,ridge]) object.geometry.dispose();
    for(const mat of [sky.material,far.material,material,shine]) mat.dispose();
    positions.dispose();
    vapor.dispose();
    mist.dispose();
  };
}
