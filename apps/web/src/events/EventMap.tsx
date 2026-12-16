import { useLayoutEffect, useRef } from 'react';
import { Color, DoubleSide, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { maps, terrain } from './maps';

export function EventMap({ index }: { index: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<WebGLRenderer | null>(null);
  useLayoutEffect(() => {
    const gl = new WebGLRenderer({ canvas: canvas.current!, antialias: true });
    gl.setSize(1600, 800, false);
    renderer.current = gl;
    return () => { gl.dispose(); renderer.current = null; };
  }, []);
  useLayoutEffect(() => {
    const scene = new Scene();
    scene.background = new Color(maps[index]![2]);
    const sun = new DirectionalLight('#fff1cf', 2.2);
    sun.position.set(-6, 9, 4);
    const mesh = new Mesh(terrain(index), new MeshStandardMaterial({ vertexColors: true, side: DoubleSide }));
    scene.add(mesh, sun, new HemisphereLight('#f5fbff', '#8594cc', 1.65));
    const camera = new OrthographicCamera(-12,12,6,-6,.1,90);
    camera.position.set(0,20,20);
    camera.lookAt(0,0,0);
    renderer.current!.render(scene,camera);
    return () => { mesh.geometry.dispose(); mesh.material.dispose(); };
  }, [index]);
  return <canvas ref={canvas} aria-label={maps[index]![0]} />;
}
