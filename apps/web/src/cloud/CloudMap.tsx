import { MapControls } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { DoubleSide, type Group, type DirectionalLight, type BufferGeometry } from 'three';
import { create } from 'zustand';
import { useCatalog } from '../api/queries';
import { CLICK_SLOP_PX, useHoverCursor } from '../island/Buildings';
import { E2EProbe, e2eProbeEnabled } from '../island/E2EProbe';
import type { Dpr } from '../island/IslandView';
import { prefersReducedMotion } from '../mining/motion';
import { MonsterModel } from '../monsters/MonsterModel';
import { useUi } from '../state/ui';
import { balloon, HUB, sails } from './buildings';
import { type Point, TAU } from './geometry';
import { BALLOONS, landscape, STATIONS } from './land';
import { PilotCat } from './Pilot';
import { Falls, Sky } from './Sky';
import { ATMOSPHERE_ENTRIES, entryById, type AtmosphereEntry } from './atmosphere';
import { aligned, atLevel, collect, initialWind, LEVELS, rollRareEncounter, rotate, unlocked, visited, type Wind } from './wind';
import './cloud.css';

export function createWindStore(player?: string) {
  // Cosmetic field journal, isolated from chemistry, inventory, and the server's First Discovery.
  const key = player ? 'chemimon.cloud.v1.' + player : null;
  const ticketKey = player ? 'chemimon.cloud.tickets.v1.' + player : null;
  let count = null;
  let savedTickets = [3, 3, 3];
  let savedCollection: string[] = [];
  try { if (key) count = localStorage.getItem(key); } catch { /* private session */ }
  try {
    const raw = ticketKey ? localStorage.getItem(ticketKey) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === LEVELS.length && parsed.every(n => Number.isInteger(n) && n >= 0 && n <= 9)) savedTickets = parsed;
    }
  } catch { /* private session */ }
  try {
    const raw = player ? localStorage.getItem('chemimon.cloud.collection.v1.' + player) : null;
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed) && parsed.every(id => typeof id === 'string')) savedCollection = parsed;
  } catch { /* private session */ }
  return create<{
    wind: Wind; tickets: readonly number[]; collection: readonly string[]; bonus: AtmosphereEntry | null; huntResult: 'hit' | 'miss' | null;
    turn(i: number): void; catchRare(): void; huntAgain(): void; travel(i: number): void;
  }>((set) => ({
    wind: initialWind(count), tickets: savedTickets, collection: savedCollection, bonus: null, huntResult: null,
    turn: i => set(({ wind }) => ({ wind: rotate(wind, i) })),
    catchRare: () => set(({ wind }) => {
      const next = collect(wind);
      if (next !== wind && key) {
        try {
          const saved = initialWind(localStorage.getItem(key)).collected;
          localStorage.setItem(key, String(Math.max(saved, next.collected)));
        } catch { /* Keep the session playable. */ }
      }
      return { wind: next };
    }),
    huntAgain: () => set(({ wind, tickets, collection }) => {
      if (!visited(wind) || tickets[wind.level] === 0) return { wind, tickets, bonus: null, huntResult: 'miss' as const };
      const nextTickets = tickets.map((count, index) => index === wind.level ? count - 1 : count);
      try { if (ticketKey) localStorage.setItem(ticketKey, JSON.stringify(nextTickets)); } catch { /* Keep the session playable. */ }
      if (!rollRareEncounter(LEVELS[wind.level]!.rareChance)) return { wind, tickets: nextTickets, bonus: null, huntResult: 'miss' as const };
      const candidates = ATMOSPHERE_ENTRIES.filter(entry => entry.cloudLayer === LEVELS[wind.level]!.id && entry.rarity !== 'common');
      const bonus = candidates[Math.floor(Math.random() * candidates.length)] ?? null;
      const nextCollection = bonus && !collection.includes(bonus.id) ? [...collection, bonus.id] : collection;
      try { if (ticketKey) localStorage.setItem('chemimon.cloud.collection.v1.' + player, JSON.stringify(nextCollection)); } catch { /* Keep the session playable. */ }
      return { wind, tickets: nextTickets, collection: nextCollection, bonus, huntResult: bonus ? 'hit' as const : 'miss' as const };
    }),
    travel: i => set(({ wind, tickets }) => {
      if (!unlocked(wind.collected, i) || tickets[i] === 0) return { wind, tickets };
      const nextTickets = tickets.map((count, index) => index === i ? count - 1 : count);
      try { if (ticketKey) localStorage.setItem(ticketKey, JSON.stringify(nextTickets)); } catch { /* Keep the session playable. */ }
      return { wind: atLevel(wind.collected, i), tickets: nextTickets };
    }),
  }));
}

type Props = { useWind: ReturnType<typeof createWindStore> };
const directions = ['↑', '→', '↓', '←'];
const words = ['lên', 'phải', 'xuống', 'trái'];

export function CloudHud({ useWind }: Props) {
  const { wind, tickets, collection, bonus, huntResult, turn, travel, catchRare, huntAgain } = useWind();
  const [journalOpen, setJournalOpen] = useState(false);
  const { level, vanes, collected } = wind;
  const stage = LEVELS[level]!;
  const atmosphere = stage.atmosphereIds.map(entryById).filter(Boolean);
  const fly = useUi(s => s.fly);
  const busy = useUi(s => !!s.flight || s.panel !== 'none');
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (busy) return;
    back.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fly('home');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, fly]);

  return <div className="map-ui cloud-ui" data-testid="cloud-hud">
    <button className="cloud-journal-button cloud-wood" onClick={() => setJournalOpen(open => !open)}>Sổ khí quyển <b>{collection.length}/34</b></button>
    {journalOpen && <aside className="cloud-journal cloud-wood" aria-label="Sổ khí quyển">
      <div className="cloud-journal-title"><strong>Sổ khí quyển</strong><button aria-label="Đóng sổ khí quyển" onClick={() => setJournalOpen(false)}>×</button></div>
      <p>Những chất gặp trong các tầng mây.</p>
      <div className="cloud-journal-grid">{ATMOSPHERE_ENTRIES.map(entry => {
        const known = collection.includes(entry.id);
        return <div key={entry.id} className={known ? 'cloud-journal-card known' : 'cloud-journal-card'}><strong>{known ? entry.formula : '???'}</strong><span>{known ? entry.vietnameseName : 'Chưa khám phá'}</span><small>{known ? entry.practicalUse : entry.clue}</small></div>;
      })}</div>
    </aside>}
    {bonus && <article key={bonus.id} className="cloud-discovery" role="status" aria-label={'Đã săn được ' + bonus.vietnameseName}>
      <div className="cloud-discovery-shine" />
      <div className="cloud-discovery-top"><span>SỔ KHÍ QUYỂN</span><b>CỰC HIẾM</b></div>
      <div className="cloud-discovery-formula">{bonus.formula}</div>
      <h2>{bonus.vietnameseName}</h2>
      <p>{bonus.naturalRole}</p>
      <small>Ứng dụng · {bonus.practicalUse}</small>
      <div className="cloud-discovery-foot">Đã thêm vào bộ sưu tập</div>
    </article>}
    <div className="cloud-head cloud-wood">
      <button ref={back} aria-label="Về đảo" onClick={() => fly('home')} title="Về đảo (Esc)">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
      </button>
      <div><h1>{stage.name}</h1><p>{stage.sky} · {stage.altitude}</p><small className="cloud-atmosphere-hint">{atmosphere[0]?.formula} · {atmosphere[0]?.clue}</small></div>
    </div>
    <nav className="cloud-levels cloud-wood" aria-label="Tầng mây">
      {LEVELS.map(({ name, id, rare }, i) => <button key={id} disabled={!unlocked(collected, i)}
        title={i < collected ? rare : name} aria-label={name} aria-current={level === i ? 'step' : undefined}
        onClick={() => travel(i)}>
        {i <= collected ? <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <path d="M9 25a6 6 0 0 1-.6-12 8.5 8.5 0 0 1 16.3-1.2A6.7 6.7 0 0 1 25 25Z" fill="#fff" stroke="#6f93ab" strokeWidth="1.8" strokeLinejoin="round" />
            <text x="17" y="21.5" textAnchor="middle" fontSize="12" fontWeight="800" fill="#3f617a">{i + 1}</text>
          </svg> :
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>}
        {i < collected && <b>✓</b>}
      </button>)}
    </nav>
    <section className="cloud-task cloud-wood" aria-label="Trạm gió">
      <div className="cloud-resource" aria-label={'Vé ' + stage.name}><strong>Vé {tickets[level] ?? 0}</strong><small> · {wind.turnsLeft} lượt xoay</small></div>
      {aligned(wind) ? <>
        <div role="status"><strong>{bonus ? bonus.vietnameseName : stage.rare}</strong><p>{visited(wind) ? (bonus ? bonus.formula + ' · đã ghi vào sổ' : huntResult === 'miss' ? 'Gió đã tan, chưa gặp chất hiếm.' : 'Đã sưu tầm · ' + collected + '/3') : 'Quái hiếm đã xuất hiện trên đài gió!'}</p></div>
        {!visited(wind) ? <button className="cloud-cta" onClick={catchRare}>Thu phục</button> :
          <>{(tickets[level] ?? 0) > 0 && <button className="cloud-cta" onClick={huntAgain}>Săn chất hiếm · {Math.round(stage.rareChance * 100)}%</button>}{level < 2 && <button className="cloud-cta" onClick={() => travel(level + 1)}>Đến {LEVELS[level + 1]!.name}</button>}</>}
      </> : <>
        <div>
          <strong>Chỉnh hướng gió</strong>
          <p>{['Xoay ba mũi tên theo hướng mẫu.', 'Gió xoay cả trạm kế bên phải.', 'Ba trạm nối vòng, cùng xoay theo cặp.'][level]} {wind.turnsLeft === 0 ? 'Hết lượt, hãy dùng vé khác.' : ''}</p>
        </div>
        <div className="cloud-dials">
          {vanes.map((d, i) => <button key={i} onClick={() => turn(i)} data-correct={d === stage.goal[i]}
            aria-label={'Trạm ' + (i + 1) + ', hướng ' + words[d] + ', cần hướng ' + words[stage.goal[i]!]}>
            <span>{directions[d]}</span><small>{directions[stage.goal[i]!]}</small>
          </button>)}
        </div>
        {level > 0 && <button className="cloud-reset" aria-label="Đặt lại hướng gió" onClick={() => travel(level)}>↺</button>}
      </>}
    </section>
  </div>;
}

function Camera({ onDpr }: { onDpr: (v: Dpr) => void }) {
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const size = useThree(s => s.size);
  const camera = useThree(s => s.camera);
  const moved = useRef(false);
  const onStart = useCallback(() => { moved.current = true; }, []);
  const clamp = useCallback(() => {
    const t = controls.current?.target;
    if (!t) return;
    const x = Math.min(9, Math.max(-9, t.x)), z = Math.min(5, Math.max(-5, t.z));
    camera.position.x += x - t.x;
    camera.position.y += 0.95 - t.y;
    camera.position.z += z - t.z;
    t.set(x, 0.95, z);
  }, [camera]);
  const d = Math.max(24.3, 38.4 * size.height / Math.max(size.width, 1));
  useLayoutEffect(() => {
    onDpr(Math.min(window.devicePixelRatio, 1.65, Math.sqrt(2900000 / Math.max(1, size.width * size.height))));
    if (!controls.current || moved.current) return;
    controls.current.target.set(0, 0.95, 0);
    camera.position.set(0, 0.95 + 0.49 * d, 0.872 * d);
    controls.current.update();
  }, [camera, d, size, onDpr]);
  return <MapControls makeDefault ref={controls} onStart={onStart} onChange={clamp} zoomToCursor
    minDistance={9} maxDistance={d * 1.45} minPolarAngle={0.55} maxPolarAngle={1.17}
    minAzimuthAngle={-0.48} maxAzimuthAngle={0.48} enableDamping dampingFactor={0.14} />;
}

function Model({ shape, shadow = false }: { shape: BufferGeometry; shadow?: boolean }) {
  useEffect(() => () => shape.dispose(), [shape]);
  return <mesh geometry={shape} receiveShadow castShadow={shadow}>
    <meshLambertMaterial vertexColors side={DoubleSide} />
  </mesh>;
}

function Vane({ at, index, useWind }: Props & { at: Point; index: number }) {
  const { wind, turn } = useWind();
  const hover = useHoverCursor();
  const dir = wind.vanes[index]!;
  const ok = LEVELS[wind.level]!.goal[index] === dir;
  const color = ok ? '#a4ff9e' : '#ffdd70';
  return <group position={[at[0], at[1] + 0.62, at[2]]} rotation-y={-dir * Math.PI / 2}>
    <mesh rotation-x={-Math.PI / 2}><torusGeometry args={[0.61, 0.039, 6, 30]} /><meshBasicMaterial color={color} /></mesh>
    <mesh position={[0, 0, 0.14]}><boxGeometry args={[0.14, 0.08, 0.59]} /><meshBasicMaterial color={color} /></mesh>
    <mesh rotation-x={-Math.PI / 2} position={[0, 0, -0.23]}><coneGeometry args={[0.29, 0.49, 4]} /><meshBasicMaterial color={color} /></mesh>
    <mesh name={'vane-' + index} {...hover} onClick={e => { e.stopPropagation(); if (e.delta <= CLICK_SLOP_PX) turn(index); }}>
      <cylinderGeometry args={[0.94, 0.94, 1]} /><meshBasicMaterial visible={false} />
    </mesh>
  </group>;
}

function Flier({ i, still, useWind }: Props & { i: number; still: boolean }) {
  const { wind, catchRare } = useWind();
  const stage = LEVELS[wind.level]!;
  const id = LEVELS[i]!.id;
  const special = aligned(wind) && id === stage.id;
  const monster = useCatalog().data?.monsters.find(m => m.chemicalId === id);
  const open = useUi(s => s.open);
  const hover = useHoverCursor();
  const ref = useRef<Group>(null);
  const pos: Point = special ? [0, 1.83, -0.54] : [[-2.56, 1.37, 1.68], [0, 0.64, -0.54], [2.56, 1.33, 1.6]][i] as Point;
  useFrame(({ clock }) => {
    if (!ref.current || still) return;
    const t = clock.elapsedTime * 0.62 + 4 * i;
    ref.current.position.set(pos[0] + (special ? 0 : 0.39 * Math.sin(t)), pos[1] + 0.24 * Math.sin(2 * t), pos[2] + 0.4 * Math.cos(t));
    ref.current.rotation.y = 0.36 * Math.cos(t) - pos[0] * 0.05;
  });
  if (!monster || (aligned(wind) && i === 1 && !special)) return null;
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > CLICK_SLOP_PX) return;
    if (special && !visited(wind)) catchRare();
    else open('monster', id);
  };
  return <group ref={ref} position={pos} name={'sky-' + id} scale={special ? 2.05 : 1.31}>
    <MonsterModel monster={monster} phase={i * 1.74} />
    {special && <group position={[0, 0.55, 0]}>
      <mesh rotation={[0, 0, 0.3]} position={[0, 0, -0.44]}>
        <torusGeometry args={[0.85, 0.038, 8, 48]} /><meshBasicMaterial color={stage.tint} />
      </mesh>
      <pointLight color={stage.tint} intensity={4} distance={4.5} position={[-0.44, 0.72, 1.09]} />
      {i === 0 && <mesh rotation-x={Math.PI * 0.47} position={[0, 0.69, 0]}>
        <torusGeometry args={[0.36, 0.046, 8, 30]} /><meshBasicMaterial color="#ffd35b" />
      </mesh>}
      {i === 1 && [-1, 1].map(side => <mesh key={side} position={[side * 0.37, 0.43, 0]} rotation-z={side * -0.5}>
        <coneGeometry args={[0.11, 0.38, 5]} /><meshBasicMaterial color={stage.tint} />
      </mesh>)}
      {i === 2 && [-1, 0, 1].map(side => <mesh key={side} position={[side * 0.15, side ? 0.49 : 0.56, 0.16]} rotation-z={side * -0.36}>
        <octahedronGeometry args={[0.116]} /><meshBasicMaterial color={side ? stage.tint : '#fff5a3'} />
      </mesh>)}
      {Array.from({ length: 9 }, (_, n) => <mesh key={n} position={[0.89 * Math.cos(TAU * n / 9), 0.89 * Math.sin(TAU * n / 9), -0.32]}>
        <octahedronGeometry args={[n % 3 === 0 ? 0.13 : 0.078]} /><meshBasicMaterial color={stage.tint} />
      </mesh>)}
    </group>}
    <mesh position={[0, 0.52, 0]} onClick={tap} {...hover}><sphereGeometry args={[0.76, 12, 8]} /><meshBasicMaterial visible={false} /></mesh>
  </group>;
}

function Landscape({ level, still }: { level: number; still: boolean }) {
  const terrain = useMemo(() => landscape(level), [level]);
  const blades = useMemo(sails, []);
  const envelope = useMemo(balloon, []);
  const rotor = useRef<Group>(null);
  const basket = useRef<Group>(null);
  const sun = useRef<DirectionalLight>(null);
  const gl = useThree(s => s.gl);
  useLayoutEffect(() => { gl.shadowMap.needsUpdate = true; }, [gl, terrain]);
  useFrame(({ clock }) => {
    if (still) return;
    const t = clock.elapsedTime;
    if (rotor.current) rotor.current.rotation.z = 0.54 - t * (level === 1 ? 0.85 : 0.37);
    if (basket.current) {
      basket.current.position.y = BALLOONS[0]!.at[1] + BALLOONS[0]!.ride * Math.sin(t * 0.63);
      basket.current.rotation.z = 0.052 * Math.sin(t * 0.72);
    }
    if (sun.current && level === 1) sun.current.intensity = 1.55 + 1.8 * Math.pow(Math.max(0, Math.cos(t * 0.75)), 18);
  });
  return <>
    <hemisphereLight args={['#fff9ee', '#c8b3da', [1.76, 1.36, 1.1][level]]} />
    <directionalLight key={level} ref={sun} position={[-14, 21, 11]} intensity={[2.18, 1.55, 1.18][level]}
      color={['#fff2d7', '#ffc191', '#99dbff'][level]} castShadow shadow-mapSize={[1536, 1536]}
      shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={12} shadow-camera-bottom={-12}
      shadow-camera-near={4} shadow-camera-far={57} shadow-normalBias={0.025} shadow-bias={-0.00025} />
    <Model shape={terrain} shadow />
    <group name="windmill-sails" position={HUB} ref={rotor} rotation-z={0.5}><Model shape={blades} /></group>
    <group name="cloud-balloon" position={BALLOONS[0]!.at} ref={basket} scale={BALLOONS[0]!.scale}><Model shape={envelope} /></group>
    <group position={BALLOONS[1]!.at} scale={BALLOONS[1]!.scale}><Model shape={envelope} /></group>
    <Falls still={still} />
  </>;
}

export function CloudScene({ useWind, onDpr }: Props & { onDpr: (v: Dpr) => void }) {
  const level = useWind(s => s.wind.level);
  const [still] = useState(prefersReducedMotion);
  return <>
    <Camera onDpr={onDpr} />
    <Sky layer={level} still={still} />
    <Landscape level={level} still={still} />
    {STATIONS.map((at, i) => <Vane key={i} at={at} index={i} useWind={useWind} />)}
    {LEVELS.map((stage, i) => <Flier key={stage.id} i={i} still={still} useWind={useWind} />)}
    <PilotCat level={level} still={still} />
    {e2eProbeEnabled() && <E2EProbe />}
  </>;
}
