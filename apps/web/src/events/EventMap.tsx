import { useLayoutEffect, useRef } from 'react';
import { PlaneGeometry, Float32BufferAttribute, PCFShadowMap, Color, DoubleSide, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { randomSequence } from '../cloud/geometry';
import { maps, terrain } from './maps';

export function EventMap({ index }: { index: number }) {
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
    const scene = new Scene();
    scene.background = new Color(maps[index]![2]);
    const winter = index === 0;
    const sun = new DirectionalLight('#fff1df', 2.55);
    if (winter) {
      sun.color.set('#ffdbc2');
      sun.intensity = 1.84;
    }
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left:-16, right:16, bottom:-16, top:16, far:45 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = .035;
    sun.shadow.bias = -.0002;
    const rng = randomSequence(421);
    const plane = new PlaneGeometry(52, 48, 168, 156).toNonIndexed();
    const pos = plane.getAttribute('position');
    const colors: number[] = [];
    const [, , water, , glint] = maps[index]!;
    const lava = index === 2 || index === 11;
    for (let i=0; i<pos.count; i+=3) {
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
    plane.setAttribute('color', new Float32BufferAttribute(colors,3));
    const sea = new Mesh(plane,new MeshStandardMaterial({vertexColors:true}));
    sea.rotation.x = -Math.PI/2;
    sea.position.y = winter ? -.14 : -.6;
    sea.receiveShadow = true;
    scene.add(sea);
    sun.position.set(-6, 9, winter ? 2 : 4);
    const mesh = new Mesh(terrain(index), new MeshStandardMaterial({ vertexColors: true, side: DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh, sun, new HemisphereLight(winter ? '#b3d9ff' : '#f5fbff', '#8594cc', winter ? 1.56 : 1.08));
    const camera = new OrthographicCamera(-12,12,6,-6,.1,90);
    camera.position.set(0,20,20);
    camera.lookAt(0,0,0);
    const gl = renderer.current!;
    const surface = gl.domElement;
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
    return () => {
      observer.disconnect();
      sun.shadow.dispose();
      plane.dispose();
      sea.material.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }, [index]);
  return <>
    <canvas ref={canvas} aria-label={maps[index]![0]} />
    <div aria-hidden="true" className="event-air" data-zone={index}>
      {Array.from({ length: 42 }, (_, i) => <i key={i} style={{
        left: (i * 37 % 101) + '%', top: (i * 67 % 101) + '%',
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
    </div>
  </>;
}
