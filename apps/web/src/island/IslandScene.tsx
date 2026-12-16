import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import { LocalEnvironment } from '../three/LocalEnvironment';
import { Buildings } from './Buildings';
import { HOME_FOG } from './c/look';
import { E2EProbe, e2eProbeEnabled } from './E2EProbe';
import type { NdcRect } from './camera';
import { IslandControls } from './IslandControls';
import { IslandMonsters } from './IslandMonsters';
import { LAYOUT } from './layout';
import { Terrain } from './Terrain';

/** Horizon colour: the bottom of the sky gradient and the fog colour, so the sea fades into the sky. */
export const HORIZON = '#cfe9f7';
const ZENITH = '#6fb6ea';

function skyTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext?.('2d') ?? null;
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, ZENITH);
    g.addColorStop(0.65, '#a9d7f3');
    g.addColorStop(1, HORIZON);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const { rx, rz, cz } = LAYOUT.island;
/** Sun shadow box covers the whole island (the default box is only 10 units wide). */
const SHADOW_HALF = Math.max(rx, rz + Math.abs(cz)) + 4;
/**
 * The sun stands this far from its target (the origin), along (16, 30, 18): every island point (at most SHADOW_HALF
 * from the origin across, the peaks below 20 high) then lies 13 to 163 deep, inside near 5 and far 2 x SUN_DISTANCE.
 */
const SUN_DISTANCE = SHADOW_HALF + 20;
const SUN_POSITION = new Vector3(16, 30, 18).setLength(SUN_DISTANCE).toArray();

/** running: a breeding session is in progress. hudRects: screen areas covered by HUD panels (start view avoids them). */
export function IslandScene({ running = false, hudRects }: { running?: boolean; hudRects?: () => NdcRect[] }) {
  const sky = useMemo(skyTexture, []);
  useEffect(() => () => sky.dispose(), [sky]);
  return (
    <>
      <primitive attach="background" object={sky} />
      {/* The home island's fixed fog: the whole island stays clear at the farthest zoom-out, only the far sea fades. */}
      <fog attach="fog" args={[HORIZON, HOME_FOG.near, HOME_FOG.far]} />
      <hemisphereLight args={['#e6f4ff', '#7c9a5c', 1.1]} />
      <directionalLight
        // Target stays at the origin (inside the island); the shadow box around it covers every plot.
        position={SUN_POSITION}
        intensity={2.0}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={3}
        shadow-camera-left={-SHADOW_HALF}
        shadow-camera-right={SHADOW_HALF}
        shadow-camera-top={SHADOW_HALF}
        shadow-camera-bottom={-SHADOW_HALF}
        shadow-camera-near={5}
        shadow-camera-far={2 * SUN_DISTANCE}
      />
      <LocalEnvironment />
      <Terrain />
      <Buildings running={running} />
      <IslandMonsters />
      <IslandControls avoid={hudRects} />
      {e2eProbeEnabled() && <E2EProbe />}
    </>
  );
}
