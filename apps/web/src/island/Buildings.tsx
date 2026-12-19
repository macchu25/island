import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BoxGeometry, CylinderGeometry, MeshBasicMaterial, type Mesh } from 'three';
import { useExpeditions } from '../api/queries';
import { dockLabel, readyCount } from '../mining/state';
import { miningEnabled } from '../mining/variant';
import { useUi } from '../state/ui';
import { BreedingMachine } from './BreedingMachine';
import { IslandAsset, useShadowRefresh } from './IslandAsset';
import { BUILDING_IDS, LAYOUT, type BuildingId } from './layout';
import { Sign } from './Sign';

/** A drag (pan) that ends on an object still fires click; ignore releases this far (px) from the press. */
export const CLICK_SLOP_PX = 6;

// Shared invisible hit volume: raycasts hit one cylinder instead of every triangle of the model.
const HIT_GEO = new CylinderGeometry(1, 1, 1, 12);
const HIT_BOX = new BoxGeometry(1, 1, 1);
const HIT_MAT = new MeshBasicMaterial({ visible: false });

export const setCursor = (c: 'pointer' | 'auto') => {
  if (typeof document !== 'undefined') document.body.style.cursor = c;
};

/**
 * Pointer-cursor handlers for one clickable object. If the object unmounts while hovered (a monster disappears,
 * the scene closes), the cleanup puts the cursor back, but only when this object was the one that set it.
 */
export function useHoverCursor() {
  const hovered = useRef(false);
  useEffect(
    () => () => {
      if (hovered.current) setCursor('auto');
    },
    [],
  );
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      hovered.current = true;
      setCursor('pointer');
    },
    onPointerOut: () => {
      hovered.current = false;
      setCursor('auto');
    },
  };
}

function FallbackExtractor() {
  return (
    <group name="extractor-fallback">
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow><boxGeometry args={[2.2, 1.2, 1.6]} /><meshStandardMaterial color="#c9d3dc" roughness={0.5} metalness={0.3} /></mesh>
      <mesh position={[-0.5, 1.75, 0]} castShadow><cylinderGeometry args={[0.45, 0.45, 1.1, 20]} /><meshStandardMaterial color="#7fd1c7" roughness={0.3} /></mesh>
      <mesh position={[0.55, 1.5, 0]} castShadow><cylinderGeometry args={[0.12, 0.12, 0.6, 10]} /><meshStandardMaterial color="#8a939b" /></mesh>
      <mesh position={[0.55, 1.85, 0]}><sphereGeometry args={[0.2, 16, 12]} /><meshStandardMaterial color="#ffe27a" emissive="#ffcc33" emissiveIntensity={0.8} /></mesh>
      <mesh position={[0, 0.7, 0.81]}><boxGeometry args={[0.9, 0.5, 0.04]} /><meshStandardMaterial color="#2c3e50" emissive="#3fd0ff" emissiveIntensity={0.4} /></mesh>
    </group>
  );
}

function FallbackCodex() {
  const books = ['#e76f51', '#2a9d8f', '#e9c46a', '#8e7dbe', '#f4a261'];
  return (
    <group name="codex-fallback">
      <mesh position={[0, 0.8, 0]} castShadow receiveShadow><boxGeometry args={[2.4, 1.6, 1.8]} /><meshStandardMaterial color="#f3e9d2" roughness={0.8} /></mesh>
      <mesh position={[0, 2.05, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[1.95, 0.9, 4]} /><meshStandardMaterial color="#b5523b" roughness={0.7} /></mesh>
      {books.map((c, i) => (
        <mesh key={c} position={[-0.8 + i * 0.4, 0.75, 0.92]}><boxGeometry args={[0.3, 0.9, 0.06]} /><meshStandardMaterial color={c} /></mesh>
      ))}
    </group>
  );
}

function FallbackMarket() {
  const goods = ['#ff7a7a', '#ffb347', '#9be37a', '#b79cff'];
  return (
    <group name="market-fallback">
      <mesh position={[0, 0.1, 0]} receiveShadow><boxGeometry args={[2.8, 0.2, 2.2]} /><meshStandardMaterial color="#fff4e2" roughness={0.7} /></mesh>
      <mesh position={[0, 0.55, 0.7]} castShadow receiveShadow><boxGeometry args={[2.4, 0.7, 0.6]} /><meshStandardMaterial color="#e8a87c" roughness={0.7} /></mesh>
      {[-1.25, 1.25].flatMap((x) => [-0.7, 0.6].map((z) => (
        <mesh key={`${x},${z}`} position={[x, 1.25, z]} castShadow><cylinderGeometry args={[0.08, 0.08, 2.3, 8]} /><meshStandardMaterial color="#7edcc4" /></mesh>
      )))}
      <mesh position={[0, 2.5, -0.05]} castShadow><boxGeometry args={[3.0, 0.15, 1.9]} /><meshStandardMaterial color="#ff9ec4" roughness={0.6} /></mesh>
      {goods.map((c, i) => (
        <mesh key={c} position={[-0.75 + i * 0.5, 1.02, 0.7]}><sphereGeometry args={[0.16, 12, 8]} /><meshStandardMaterial color={c} /></mesh>
      ))}
    </group>
  );
}

function FallbackDock() {
  return (
    <group name="dock-fallback">
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow><boxGeometry args={[1.8, 0.15, 3.4]} /><meshStandardMaterial color="#b98a5c" roughness={0.8} /></mesh>
      {[-0.8, 0.8].flatMap((x) => [-1.5, 1.5].map((z) => (
        <mesh key={`${x},${z}`} position={[x, 0.5, z]} castShadow><cylinderGeometry args={[0.1, 0.1, 1.0, 8]} /><meshStandardMaterial color="#8a6240" /></mesh>
      )))}
      <mesh position={[0.4, 0.55, 0.3]} castShadow><boxGeometry args={[0.7, 0.4, 0.5]} /><meshStandardMaterial color="#7edcc4" roughness={0.6} /></mesh>
      <mesh position={[-0.5, 1.2, -1.2]} castShadow><boxGeometry args={[0.12, 2.0, 0.12]} /><meshStandardMaterial color="#8a6240" /></mesh>
      <mesh position={[-0.5, 2.1, -1.1]} castShadow><boxGeometry args={[0.9, 0.4, 0.08]} /><meshStandardMaterial color="#ffc93c" /></mesh>
    </group>
  );
}

function FallbackWorkshop() {
  return (
    <group name="workshop-fallback">
      <mesh position={[0, 0.8, 0.5]} castShadow receiveShadow><boxGeometry args={[2.4, 1.6, 1.5]} /><meshStandardMaterial color="#ffc9a0" roughness={0.6} /></mesh>
      <mesh position={[0, 1.9, 0.5]} castShadow><boxGeometry args={[2.7, 0.5, 1.7]} /><meshStandardMaterial color="#b8a4ff" roughness={0.5} /></mesh>
      <mesh position={[0.8, 2.4, 0.8]} castShadow><boxGeometry args={[0.4, 1.0, 0.4]} /><meshStandardMaterial color="#e07b5c" /></mesh>
    </group>
  );
}

/**
 * Running-session marker: a teal ring on the ground just outside the building base that breathes, plus a ripple
 * that expands and fades every 1.6 s. Separate primitives, so it works for the .glb and the fallback and never
 * touches the model's shared materials. Normal blending: an additive glow vanishes on the pale base.
 */
function RunningGlow({ r }: { r: number }) {
  const ring = useRef<Mesh>(null);
  const ripple = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) (ring.current.material as MeshBasicMaterial).opacity = 0.7 + 0.2 * Math.sin(t * 3);
    if (ripple.current) {
      const k = (t / 1.6) % 1;
      ripple.current.scale.set(1 + 0.35 * k, 1 + 0.35 * k, 1);
      (ripple.current.material as MeshBasicMaterial).opacity = 0.7 * (1 - k);
    }
  });
  return (
    <group name="breeding-running" position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh ref={ring} renderOrder={2}>
        <ringGeometry args={[r * 1.0, r * 1.16, 64]} />
        <meshBasicMaterial color="#14b8a6" transparent opacity={0.7} depthWrite={false} />
      </mesh>
      <mesh ref={ripple} renderOrder={2}>
        <ringGeometry args={[r * 1.0, r * 1.06, 64]} />
        <meshBasicMaterial color="#5eead4" transparent opacity={0.6} depthWrite={false} />
      </mesh>
    </group>
  );
}

// Heights of the primitive fallbacks (the breeding machine is drawn at 1.5x: dome top 2.2 * 1.5).
const FALLBACK_TOP: Record<BuildingId, number> = { breeding: 3.3, extractor: 2.1, codex: 2.5, market: 2.6, dock: 2.4, workshop: 3.0 };

/** Replaces a building's classic model: receives `onTop` so the hit volume follows the model height. */
export type BuildingModel = (id: BuildingId, onTop: (top: number) => void) => ReactNode;

/** The dock's sign with the mining switch on: a dot after the name while a trip waits to be collected on the mining island. */
function DockSign({ label, position }: { label: string; position: [number, number, number] }) {
  const trips = useExpeditions().data?.trips;
  const waiting = (trips ?? []).some((t) => t.status === 'running');
  const [now, setNow] = useState(() => Date.now());
  // A tick only while a trip is out: it flips the dot on when the trip is back.
  useEffect(() => {
    if (!waiting) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waiting]);
  return <Sign name="sign-dock" place="dock" text={dockLabel(label, readyCount(trips ?? [], now))} hang="below" position={position} />;
}

/** Everything of a building (model, sign, click volume, running marker) stands at its plot's ground height. */
function Building({ id, running, model }: { id: BuildingId; running: boolean; model?: BuildingModel }) {
  const plot = LAYOUT.buildings[id];
  const open = useUi((s) => s.open);
  const pulseHud = useUi((s) => s.pulseHud);
  const sail = useUi((s) => s.sail);
  const [top, setTop] = useState(FALLBACK_TOP[id]);
  const onTop = useCallback((t: number) => setTop(t), []);
  const hitTop = id === 'dock' ? Math.min(top, LAYOUT.harbour.plotTop) : top;
  useShadowRefresh(id);
  const hover = useHoverCursor();
  const enterPlace = useUi((s) => s.enterPlace);
  const leavePlace = useUi((s) => s.leavePlace);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > CLICK_SLOP_PX) return;
    if (id === 'codex') open('codex');
    else if (id === 'breeding') open('breeding');
    else if (id === 'market') open('market');
    // With the mining switch on, the dock is where the ship leaves; without it, it opens the list panel as before.
    else if (id === 'dock') (miningEnabled(window.location.search) ? sail('mining') : open('expedition'));
    else if (id === 'workshop') open('workshop');
    else pulseHud('extractor');
  };
  // The dock has several click volumes on one ray. The place and the cursor follow a count of the volumes under the
  // pointer, so leaving one volume while another is still under it changes nothing.
  const under = useRef(0);
  const hit = {
    onClick,
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      under.current += 1;
      if (under.current > 1) return;
      hover.onPointerOver(e);
      enterPlace(id);
    },
    onPointerOut: () => {
      under.current = Math.max(0, under.current - 1);
      if (under.current > 0) return;
      hover.onPointerOut();
      leavePlace(id);
    },
  };
  const fallback =
    id === 'breeding' ? (
      <group scale={1.5}><BreedingMachine running={running} /></group>
    ) : id === 'extractor' ? <FallbackExtractor /> : id === 'codex' ? <FallbackCodex /> : id === 'dock' ? <FallbackDock /> : id === 'workshop' ? <FallbackWorkshop /> : <FallbackMarket />;
  return (
    <group name={`building-${id}`} position={[plot.x, plot.y, plot.z]}>
      {model ? model(id, onTop) : <IslandAsset assetKey={id} fallback={fallback} onTop={onTop} />}
      {id === 'breeding' && running && <RunningGlow r={plot.r} />}
      {/* Hangs below the front edge of the plot, like the habitat boards: never collides with a tall roof. */}
      {id === 'dock' && miningEnabled(window.location.search) ? (
        <DockSign label={plot.label} position={[plot.sign?.x ?? 0, 0.1, plot.sign?.z ?? plot.r]} />
      ) : (
        <Sign name={`sign-${id}`} place={id} text={plot.label} hang="below" position={[plot.sign?.x ?? 0, 0.1, plot.sign?.z ?? plot.r]} />
      )}
      <mesh
        name={`hit-${id}`}
        geometry={HIT_GEO}
        material={HIT_MAT}
        position={[0, hitTop / 2, 0]}
        scale={[plot.r * 0.85, hitTop, plot.r * 0.85]}
        {...hit}
      />
      {/* The modelled dock reaches past its plot: its house, its pier and the ship at the pier's end take the click too. */}
      {id === 'dock' && model && LAYOUT.harbour.hits.map((h) => (
        <mesh key={h.id} name={`hit-dock-${h.id}`} geometry={HIT_BOX} material={HIT_MAT} position={[h.x, h.y, h.z]} scale={[h.w, h.h, h.d]} {...hit} />
      ))}
    </group>
  );
}

/** model: optional model source (island C supplies its own files); without it, the classic models and fallbacks. */
export function Buildings({ running = false, model }: { running?: boolean; model?: BuildingModel }) {
  return (
    <group name="buildings">
      {BUILDING_IDS.map((id) => <Building key={id} id={id} running={running} model={model} />)}
    </group>
  );
}
