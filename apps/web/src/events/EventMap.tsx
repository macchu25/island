import { useLayoutEffect, useRef } from 'react';
import { PlaneGeometry, Float32BufferAttribute, PCFShadowMap, Color, DoubleSide, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { Batch, randomSequence } from '../cloud/geometry';
import { sulfurScene } from './sulfurScene';
import { mountAurora, type Aim } from './auroraScene';
import { mountBay } from './windScene';
import { mountInlet } from './mistScene';
import { mountReef } from './reefScene';
import { mountStratosphere, type StratoScene } from './stratosphereScene';
import { mountNight } from './moonlessScene';
import type { Beacon } from './moonless';
import { newHelm, type Helm } from './seaWind';
import type { Flight } from './stratosphere';
import { maps, terrain } from './maps';
import { stormSea } from './stormSea';
import { glass, light } from './stormCoast';

export function EventMap({ index, covered, aim, helm, flight, beacon }: {
  index: number; covered?: readonly number[]; aim?: Aim; helm?: Helm; flight?: Flight; beacon?: Beacon;
}) {
  const setRoofs = useRef<((ids:readonly number[])=>void) | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<WebGLRenderer | null>(null);
  useLayoutEffect(() => {
    const gl = new WebGLRenderer({ canvas: canvas.current!, antialias: true });
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFShadowMap;
    renderer.current = gl;
    return () => { gl.dispose(); renderer.current = null; };
  }, []);
  useLayoutEffect(() => {
    if (index===3) return mountAurora(renderer.current!,aim ?? {x:.5,y:.3,active:false});
    if (index===4) return mountBay(renderer.current!,helm ?? newHelm());
    if (index===5) return mountInlet(renderer.current!);
    if (index===6) return mountReef(renderer.current!);
    if (index===8) return mountNight(renderer.current!,beacon ?? {sweep:null});
    if (index===7) {
      const scene=mountStratosphere(renderer.current!,flight!);
      const host=window as Window&{__stratoScene?:StratoScene};
      host.__stratoScene=scene;
      return ()=>{
        if(host.__stratoScene===scene) delete host.__stratoScene;
        scene.dispose();
      };
    }
    const scene = new Scene();
    scene.background = new Color(maps[index]![2]);
    const winter = index === 0;
    const storm = index === 1;
    const sulfur = index === 2;
    const procedural = storm || sulfur;
    const sun = new DirectionalLight('#fff1df', 2.55);
    if (sulfur) {
      sun.color.set('#ffe2bd');
      sun.intensity = 2.14;
      const bounce = new DirectionalLight('#ff7543',1.45);
      bounce.position.set(1,3,-6);
      scene.add(bounce);
    }
    if (winter) {
      sun.color.set('#ffdbc2');
      sun.intensity = 1.84;
    }
    if (storm) {
      sun.color.set('#b0dfff');
      sun.intensity = 2.25;
      const rim = new DirectionalLight('#ffbc8e', 1.32);
      rim.position.set(3, 4, 5);
      scene.add(rim);
    }
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left:-16, right:16, bottom:-16, top:16, far:45 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = .035;
    sun.shadow.bias = -.0002;
    const rng = randomSequence(421);
    const plane = procedural ? new PlaneGeometry(52,48) : new PlaneGeometry(52, 48, 168, 156).toNonIndexed();
    const pos = plane.getAttribute('position');
    const colors: number[] = [];
    const [, , water, , glint] = maps[index]!;
    const lava = index === 11;
    for (let i=0; !procedural && i<pos.count; i+=3) {
      const x = pos.getX(i), z = pos.getY(i);
      const wave = Math.sin(z*2 + Math.sin(x*.7)) + Math.cos(x*1.1+z*.86);
      const value = lava ? Math.max(0, 1 - Math.abs(wave)*4) : .06 + .04*wave;
      const tint = new Color(water).lerp(new Color(glint), value + rng()*.054)
        .multiplyScalar((.68 + rng()*.22) * Math.max(.48, 1.18 - (x*x+z*z)*.0029));
      for (let k=0;k<3;k++) {
        if (winter) {
          const u = pos.getX(i+k), v = pos.getY(i+k);
          const depth = .38 + .13*Math.sin(u+Math.sin(v*2)) + .14*Math.cos(v*2.5+u*.4) + .08*Math.sin(v*13+u);
          tint.set('#09294b').lerp(new Color('#167c93'),depth);
        }
        colors.push(tint.r,tint.g,tint.b);
      }
    }
    if (!procedural) plane.setAttribute('color', new Float32BufferAttribute(colors,3));
    const sea = new Mesh(plane,new MeshStandardMaterial({vertexColors:!procedural}));
    const seconds = { value: 0 };
    if (storm) stormSea(sea.material,seconds);
    if (winter) {
      sea.material.onBeforeCompile = shader => {
        shader.uniforms.lakeTime = seconds;
        shader.vertexShader = 'varying vec2 lakePoint;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nlakePoint = vec2(position.x,-position.y);');
        shader.fragmentShader = 'varying vec2 lakePoint; uniform float lakeTime;\n' + shader.fragmentShader.replace(
          '#include <color_fragment>', `
          #include <color_fragment>
          float x = lakePoint.x;
          float z = lakePoint.y;
          float swell = sin(x*2.4 + z*3.0 + lakeTime*.8) + .55*sin(z*8.0 - lakeTime + x);
          float wave = sin(z*30.0 + swell*2.3 + lakeTime*2.0) + .55*cos(z*53.0 - lakeTime*1.5 + x*4.0);
          float glints = smoothstep(1.18,1.55,wave);
          diffuseColor.rgb *= 1.0 + swell*.09 + wave*.075;
          diffuseColor.rgb += vec3(.12,.32,.4)*glints*.48;
          // Broken reflections under the string of lanterns on the bridge.
          float dx = mod(x + swell*.085 + .48,.96)-.48;
          float dz = z + 5.38 - x*x*.012;
          float reflected = exp(-dx*dx*32.0 - dz*dz*1.9) * (1.0-smoothstep(6.6,7.7,abs(x)));
          diffuseColor.rgb += vec3(1.0,.46,.09)*reflected*(glints*1.8 + .11 + .06*wave);
        `);
      };
    }
    sea.rotation.x = -Math.PI/2;
    sea.position.y = winter ? -.14 : -.6;
    sea.receiveShadow = true;
    sun.position.set(-6, 9, winter ? 2 : 4);
    if (storm) sun.position.set(-4, 6, -7);
    const melt = new Batch();
    const mesh = new Mesh(terrain(index,melt), new MeshStandardMaterial({ vertexColors: true, side: DoubleSide }));
    const basin = sulfur ? sulfurScene(scene,mesh.material,melt,seconds) : null;
    if (basin) {
      const pool = new Mesh(plane,basin.lava);
      pool.rotation.copy(sea.rotation);
      pool.position.copy(sea.position);
      scene.add(pool);
    } else scene.add(sea);
    if (storm) {
      // The glass and lamp tints are unique to the coast. Let these glow even in the shadow pass.
      mesh.material.onBeforeCompile = shader => {
        shader.uniforms.coreGlass = {value:new Color(glass)};
        shader.uniforms.lampGlass = {value:new Color(light)};
        shader.fragmentShader = 'uniform vec3 coreGlass, lampGlass;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          float core = 1.0-step(.02, distance(vColor.rgb,coreGlass));
          float lamp = 1.0-step(.02, distance(vColor.rgb,lampGlass));
          totalEmissiveRadiance += vec3(.31,1.0,1.5)*core+vec3(1.4,.76,.21)*lamp;
        `);
      };
    }
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh, sun, new HemisphereLight(storm ? '#a4baf7' : winter ? '#b3d9ff' : '#f5fbff', '#8594cc', winter ? 1.56 : 1.08));
    const camera = new OrthographicCamera(-12,12,6,-6,.1,90);
    camera.position.set(0,20,20);
    camera.lookAt(0,0,0);
    const gl = renderer.current!;
    const surface = gl.domElement;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
    function draw() {
      const { clientWidth: width, clientHeight: height } = surface;
      if (!width || !height) return;
      // Project the DOM hit areas with the same scale as the orthographic camera.
      const unit = Math.min(width / 24, height / 13);
      surface.parentElement!.style.setProperty('--map-unit', unit + 'px');
      camera.left = -width / (2 * unit);
      camera.right = -camera.left;
      camera.top = height / (2 * unit);
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      gl.setPixelRatio(Math.min(window.devicePixelRatio, Math.sqrt(3200000 / (width * height))));
      gl.setSize(width, height, false);
      gl.render(scene, camera);
    }
    const observer = new ResizeObserver(draw);
    observer.observe(surface);
    draw();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let initial = true;
    if (basin) setRoofs.current = ids => {
      basin.setRoofs(ids);
      if (initial || motion.matches) {
        basin.update(100);
        gl.render(scene,camera);
      }
      initial=false;
    };
    let frame = 0;
    let last = 0;
    function animate(now: number) {
      if (now - last >= 1000 / 24) {
        seconds.value = now / 1000;
        basin?.update(now-last);
        gl.render(scene, camera);
        last = now;
      }
      frame = requestAnimationFrame(animate);
    }
    function updateMotion() {
      cancelAnimationFrame(frame);
      if (basin && motion.matches) { basin.update(100); gl.render(scene,camera); }
      if ((winter || procedural) && !motion.matches && !document.hidden) frame = requestAnimationFrame(animate);
    }
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateMotion);
    updateMotion();
    return () => {
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateMotion);
      cancelAnimationFrame(frame);
      observer.disconnect();
      sun.shadow.dispose();
      setRoofs.current = null;
      basin?.dispose();
      plane.dispose();
      sea.material.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }, [index,aim,helm,flight,beacon]);
  useLayoutEffect(() => { setRoofs.current?.(covered ?? []); }, [index,covered]);
  return <>
    <canvas ref={canvas} aria-label={maps[index]![0]} />
    {(index<3 || index>8) && <div aria-hidden="true" className="event-air" data-zone={index}>
      {index === 0 && Array.from({ length: 16 }, (_, i) => {
        const x = (i - 8) * .96;
        const height = .32 + .012*x*x + .8 - .14*(i%2);
        return <b key={i} style={{
          left: `calc(50% + ${x} * var(--map-unit))`,
          top: `calc(50% + ${(-5.83-height)/Math.SQRT2} * var(--map-unit))`,
        }} />;
      })}
      {Array.from({ length: index === 0 ? 104 : index === 1 ? 146 : 42 }, (_, i) => <i key={i} style={{
        left: (i * 37 % 101) + '%', top: (i * 67 % (index === 1 ? 103 : 101)) + '%',
        animationDelay: -(i % 13) * .44 + 's', animationDuration: 3 + i % 4 + 's',
      }} />)}
      {index === 0 && [-1,1].flatMap(side => {
        const x = side < 0 ? -8.43 : 8.8;
        const z = side < 0 ? 1.7 : -2.24;
        return [-.71,.71].map(offset => <span key={side + '/' + offset} style={{
          left: `calc(50% + ${x+offset} * var(--map-unit))`,
          top: `calc(50% + ${(z+.18)/Math.SQRT2} * var(--map-unit))`,
        }} />);
      })}
    </div>}
  </>;
}
