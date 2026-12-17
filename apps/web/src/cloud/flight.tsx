import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Vector3, type Camera } from 'three';
import { LAYOUT } from '../island/layout';
import { prefersReducedMotion } from '../mining/motion';
import { useUi } from '../state/ui';
import { flightWind } from './gust';
import './flight.css';

const mill = LAYOUT.cloudHill.islets[0]!;
/** Where the camera dives to before the clouds close: the lawn of the largest floating island. */
export const FLIGHT_TARGET = new Vector3(mill.x, mill.y + 0.85, mill.z);
type Controls = { target: Vector3; enabled: boolean; update(): void };
type Snapshot = { position: Vector3; target: Vector3 };
type CloudMap = typeof import('./CloudMap');

export function useCloudFlight() {
  const flight = useUi(s => s.flight);
  const scene = useUi(s => s.scene);
  const [map, load] = useState<CloudMap>();
  const [error, setError] = useState(false);
  const [revealing, reveal] = useState(false);
  const [still] = useState(prefersReducedMotion);
  const saved = useRef<Snapshot | null>(null);
  const ready = useCallback(() => reveal(true), []);

  useEffect(() => {
    if (flight && !still) return flightWind(flight === 'home');
  }, [flight, still]);

  useEffect(() => {
    if (!flight) { reveal(false); return; }
    if (flight === scene) return;
    setError(false);
    let cancelled = false;
    const cross = useUi.getState().crossClouds;
    const done = useUi.getState().finishFlight;
    // The map starts loading with the zoom. Never expose a half-loaded scene.
    const delay = still ? 100 : flight === 'cloud' ? 1350 : 650;
    let timer: ReturnType<typeof setTimeout>;
    const veil = new Promise<void>(resolve => { timer = setTimeout(resolve, delay); });
    const timeout = setTimeout(() => {
      cancelled = true;
      setError(true);
      done();
    }, 15000);
    Promise.all([veil, flight === 'cloud' ? import('./CloudMap') : null]).then(([, mod]) => {
      if (cancelled) return;
      if (mod) load(mod);
      cross();
    }).catch(() => {
      if (cancelled) return;
      setError(true);
      done();
    });
    return () => { cancelled = true; clearTimeout(timer); clearTimeout(timeout); };
  }, [flight, scene, still]);

  useEffect(() => {
    if (!flight || flight !== scene) return;
    // A hidden tab can have a suspended canvas. Let the player leave even if no frame arrives.
    const timer = setTimeout(revealing ? useUi.getState().finishFlight : ready, revealing ? (still ? 140 : 1050) : 3400);
    return () => clearTimeout(timer);
  }, [flight, scene, revealing, ready, still]);

  return {
    map,
    busy: !!flight,
    camera: flight && <Passage key={scene} entering={scene !== flight} home={scene === 'home'} still={still} saved={saved} ready={ready} />,
    veil: flight ? (
      <div role="status" aria-label={flight === 'cloud' ? 'Đang bay tới Đồi Mây' : 'Đang về đảo'}
        data-testid="cloud-flight" className="cloud-veil" data-return={flight === 'home'} data-reveal={revealing}>
        <i /><i /><i />
      </div>
    ) : error ? (
      <button className="cloud-retry hud-panel" onClick={() => useUi.getState().fly('cloud')}>Không tải được Đồi Mây. Thử lại</button>
    ) : null,
  };
}

function putBack(camera: Camera, controls: Controls, view: Snapshot) {
  controls.target.copy(view.target);
  camera.position.copy(view.position);
  controls.update();
}

/** Move from the player's actual viewpoint. On the return flight restore both the camera and the pan target. */
function Passage({ entering, home, still, saved, ready }: {
  entering: boolean; home: boolean; still: boolean; saved: RefObject<Snapshot | null>; ready(): void;
}) {
  const [motion] = useState(() => ({ camera: null as Camera | null, time: 0, frames: 0, from: new Vector3(), offset: new Vector3(), aim: new Vector3() }));
  const control = useRef<Controls | null>(null);
  const back = useRef<{ camera: Camera; controls: Controls } | null>(null);
  useEffect(() => () => {
    // A slow machine: the veil lifts on its timer before the last settling frame. Put the view back now.
    if (back.current && saved.current) putBack(back.current.camera, back.current.controls, saved.current);
    if (back.current) saved.current = null;
    if (control.current) {
      control.current.enabled = true;
      // A network failure can leave the same home scene mounted. Reset its target too.
      if (saved.current && useUi.getState().scene === 'home' && entering) {
        if (motion.camera) putBack(motion.camera, control.current, saved.current);
        saved.current = null;
      }
    }
  }, [entering, motion, saved]);
  useFrame(({ camera, controls }, delta) => {
    const c = controls as unknown as Controls | null;
    if (!c?.target) return;
    if (!entering) {
      const last = still ? 4 : 24;
      motion.frames += 1;
      // On every frame under the veil: the island's controls set their own start view when the terrain's frame
      // arrives, a few frames in, and until then their zoom-out limit is the closer default one.
      if (home && saved.current) {
        back.current = { camera, controls: c };
        putBack(camera, c, saved.current);
        if (motion.frames >= last) saved.current = null;
      }
      // Let the destination scene settle through several render/upload frames before lifting the veil.
      // This prevents the return flight from revealing the island while its GLBs or textures are still appearing.
      if (motion.frames === last) ready();
      return;
    }
    if (!home) return;
    if (!control.current) {
      motion.camera = camera;
      control.current = c;
      c.enabled = false;
      saved.current = { position: camera.position.clone(), target: c.target.clone() };
      motion.from.copy(c.target);
      motion.offset.subVectors(camera.position, c.target);
    }
    if (still) return;
    motion.time += Math.min(delta, 0.12);
    const u = Math.min(1, motion.time / 1.23);
    const zoom = u * u * (3 - 2 * u);
    const pan = 1 - (1 - u) ** 4;
    motion.aim.lerpVectors(motion.from, FLIGHT_TARGET, pan);
    const length = motion.offset.length();
    camera.position.copy(motion.offset).setLength(length * (1 - zoom) + 4.6 * zoom).add(motion.aim);
    camera.lookAt(motion.aim);
  });
  return null;
}
