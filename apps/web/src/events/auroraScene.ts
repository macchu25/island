import { AdditiveBlending, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, PointLight,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, Points,
  Scene, ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { bandY } from './aurora';
import { auroraSky } from './auroraSky';
import { chimney, lens, observatory, ridges, scopePivot, telescope, windowLight } from './observatory';

export type Aim = {x:number; active:boolean};

export function mountAurora(gl:WebGLRenderer,aim:Aim) {
  const scene=new Scene();
  const camera=new OrthographicCamera(-12,12,7,-7,.1,80);
  const angle=.295;
  camera.position.set(0,30*Math.sin(angle),30*Math.cos(angle));
  camera.lookAt(0,0,0);
  const sky=auroraSky();
  const far=new Mesh(ridges(),new MeshBasicMaterial({side:DoubleSide,vertexColors:true}));
  far.quaternion.copy(camera.quaternion);
  far.position.set(0,0,-18).applyQuaternion(camera.quaternion);
  const site=observatory();
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide});
  material.onBeforeCompile = shader=>{
    shader.uniforms.windowLight={value:new Color(windowLight)};
    shader.uniforms.lensTint={value:new Color(lens)};
    shader.fragmentShader='uniform vec3 windowLight, lensTint;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `
        float fire=1.-step(.018,distance(vColor.rgb,windowLight));
        float glass=1.-step(.018,distance(vColor.rgb,lensTint));
        totalEmissiveRadiance+=fire*vec3(1.3,.71,.19)+glass*vec3(.2,1.,1.);
      `);
  };
  const ridge=new Mesh(site.geometry,material);
  const scope=new Mesh(telescope(),material);
  scope.position.set(...scopePivot);
  const sun=new DirectionalLight('#a9c6ff',1.44);
  sun.position.set(5,6,3);
  const fill=new DirectionalLight('#ff6682',2.57);
  fill.position.set(-4,4,-5);
  const porch=new PointLight('#ff9d51',2.8,2.97,1.52);
  porch.position.set(8.58,-3.82,-3.06);
  const lamps=new PointLight('#ff9856',2.5,3.44,1.65);
  lamps.position.set(scopePivot[0],-3.65,.56);
  scene.add(sky,far,ridge,scope,sun,fill,porch,lamps,new HemisphereLight('#abb6fe','#71507e',.96));

  const positions=new BufferGeometry();
  positions.setAttribute('position',new Float32BufferAttribute(site.glow.flat(),3));
  const shine=new ShaderMaterial({
    transparent:true, blending:AdditiveBlending, depthWrite:false, depthTest:false,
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
        gl_FragColor=vec4(1.,.46,.108,.66*glow*glow);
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
  let frame=0, last=0,prevX=-1;
  function draw(now:number) {
    const seconds=motion.matches ? 0 : now/1000;
    sky.material.uniforms.skyTime!.value=seconds;
    const x=aim.active ? aim.x : .62;
    screen.set(...scopePivot).project(camera);
    const dx=(2*x-1-screen.x)*camera.right;
    const dy=(1-2*bandY(x,seconds)-screen.y)*camera.top;
    scope.rotation.set(0,-.24,Math.max(.14,Math.min(2.9,Math.atan2(dy,dx))));
    gl.render(scene,camera);
    prevX=x;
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
    gl.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(2800000/(w*h))));
    gl.setSize(w,h,false);
    sky.material.uniforms.aspect!.value=aspect;
    shine.uniforms.pixelScale!.value=gl.domElement.height/camera.top*.86;
    mist.uniforms.size!.value=gl.domElement.height/camera.top*.91;
    draw(performance.now());
  }
  function animate(now:number) {
    if(!document.hidden && ((!motion.matches && now-last>=1000/28) || prevX!==(aim.active ? aim.x : .62))) {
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
    for(const object of [sky,far,scope,ridge]) object.geometry.dispose();
    for(const mat of [sky.material,far.material,material,shine]) mat.dispose();
    positions.dispose();
    vapor.dispose();
    mist.dispose();
  };
}
