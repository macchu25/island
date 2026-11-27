import { Environment, Lightformer } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { memo, useEffect, useState } from 'react';

/**
 * Local studio environment for PBR reflections: no HDR file, no network. Rendered once (frames=1).
 * Memoised: drei bakes the environment again (6 cube faces and the PMREM blur, about 40 draws) whenever its children
 * change, and new children are made on every render of the scene. Without memo every re-render of the screen above
 * (a panel opening or closing, a new /api/me) re-baked it.
 * A lost and restored WebGL context empties the baked texture, so each `webglcontextrestored` on the renderer's canvas
 * remounts the environment once (its key), which bakes it again.
 */
export const LocalEnvironment = memo(function LocalEnvironment() {
  const canvas = useThree((s) => s.gl.domElement);
  const [restores, setRestores] = useState(0);
  useEffect(() => {
    const onRestored = () => setRestores((n) => n + 1);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => canvas.removeEventListener('webglcontextrestored', onRestored);
  }, [canvas]);
  return (
    <Environment key={restores} resolution={64} frames={1} environmentIntensity={0.7}>
      <color attach="background" args={['#9cc4e4']} />
      <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
      <Lightformer form="rect" intensity={1.2} color="#fff1d6" position={[6, 2, 4]} rotation={[0, -Math.PI / 3, 0]} scale={[6, 3, 1]} />
      <Lightformer form="rect" intensity={0.8} color="#cfe6ff" position={[-6, 2, 3]} rotation={[0, Math.PI / 3, 0]} scale={[6, 3, 1]} />
      <Lightformer form="rect" intensity={0.5} color="#a8d08a" position={[0, -4, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[14, 14, 1]} />
    </Environment>
  );
});
