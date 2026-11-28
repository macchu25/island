import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import type { InstancedMesh, Object3D } from 'three';
import { LAYOUT, type IslandLayout } from '../layout';
import type { IslandCManifest } from './manifest';
import { stripWater, type ModuleKey } from './Modules';
import { LEVELS, type Level } from './quality';

/*
 * Stand-ins (default; `standins=0` turns them off): only the corner of island C is modelled so far, so until the
 * other plots are built the finished corner's content stands in for them. Every building plot without its own
 * file gets a copy of the breeding file, every habitat plot without one a copy of the metal file (scaled by plot
 * radius), and the corner's base and scatter are repeated at 90 degree turns around the island centre. The scene
 * then draws about as many triangles as a finished island. The copies overlap each other (ground on ground); each
 * extra base copy sits BASE_DROP lower than the one before, so the real file is always on top and coplanar ground,
 * paths and shore never z-fight. The detailed water is never copied (one flat sea is drawn once).
 *
 * Copies are clones of the node tree of the loaded, prepared scenes: same geometry, same materials, same
 * instance buffers. Nothing is downloaded again and no GPU buffer is duplicated. Click volumes, signs and monsters
 * are not part of the copies: they belong to the plots and are drawn on every plot anyway.
 */

/** Height step between base copies: copy i (1 to 3) sits at y = -BASE_DROP x i, the real file (copy 0) on top. */
export const BASE_DROP = 0.004;

export type StandinFile = 'breeding' | 'metal';
export interface StandinPlace { id: string; file: StandinFile; x: number; z: number; scale: number }

/** Base copies (the original plus 3 turned ones): base.glb covers about a quarter of the island. */
export const BASE_COPIES = 4;

/**
 * Every building plot without its own file gets `breeding`, every habitat plot without one `metal`, scaled by plot
 * radius over the source plot radius. A plot whose file exists (the source plots today) gets no stand-in.
 */
export function standinPlan(manifest: IslandCManifest, layout: IslandLayout): { places: StandinPlace[]; scatterCopies: number } {
  const places: StandinPlace[] = [];
  const add = (file: StandinFile, plots: Record<string, { x: number; z: number; r: number }>) => {
    const source = plots[file];
    if (!manifest.files[file] || !source) return;
    for (const [id, p] of Object.entries(plots)) if (!manifest.files[id]) places.push({ id, file, x: p.x, z: p.z, scale: p.r / source.r });
  };
  add('breeding', layout.buildings);
  add('metal', layout.habitats);
  // The corner's scatter covers about a quarter of the island: 4 copies, the original included.
  return { places, scatterCopies: 4 };
}

/**
 * Node-tree clone that shares everything heavy with `source`: Mesh.copy keeps the geometry and material
 * references; InstancedMesh.copy would copy the instance matrices into a new buffer, so the copy is pointed
 * back at the source attributes. Node names get a `standin:` prefix so scene lookups by name still find
 * only the real files. The detailed water is never copied: four coplanar seas z-fight (the flat sea or, with
 * `water=1`, the one real water is drawn once).
 */
export function standinCopy(source: Object3D): Object3D {
  const copy = source.clone(true);
  const from: Object3D[] = [];
  const to: Object3D[] = [];
  source.traverse((o) => from.push(o));
  copy.traverse((o) => to.push(o));
  to.forEach((o, i) => {
    const src = from[i] as InstancedMesh;
    const im = o as InstancedMesh;
    if (im.isInstancedMesh && src.isInstancedMesh) {
      im.instanceMatrix = src.instanceMatrix;
      im.instanceColor = src.instanceColor;
    }
    if (o.name) o.name = `standin:${o.name}`;
  });
  stripWater(copy);
  return copy;
}

interface Placement { name: string; position: [number, number, number]; rotationY: number; scale: number; inner: [number, number, number] }

function turns(key: string, copies: number, drop = 0): Placement[] {
  const { cx, cz } = LAYOUT.island;
  // Copy 0 is the real file; copies past 4 repeat the same four angles.
  return Array.from({ length: Math.max(0, copies - 1) }, (_, i) => ({
    name: `standin-${key}-${i + 1}`,
    position: [cx, drop > 0 ? -drop * (i + 1) : 0, cz],
    rotationY: (((i + 1) % 4) * Math.PI) / 2,
    scale: 1,
    inner: [-cx, 0, -cz],
  }));
}

/** Copies of one loaded scene. Scatter copies follow the level's instance share, like the real scatter. */
function Copies({ source, placements, level, scatter }: { source: Object3D; placements: Placement[]; level: Level; scatter: boolean }) {
  const gl = useThree((s) => s.gl);
  const copies = useMemo(() => placements.map(() => standinCopy(source)), [source, placements]);
  useEffect(() => {
    // Static shadow map: render it once more so the copies cast shadows too.
    if (copies.length > 0) gl.shadowMap.needsUpdate = true;
  }, [copies, gl]);
  // A layout effect: the scatter share is in place at the commit of a level change's scene stage.
  useLayoutEffect(() => {
    if (!scatter) return;
    for (const c of copies) {
      c.traverse((o) => {
        const im = o as InstancedMesh;
        if (im.isInstancedMesh) im.count = Math.ceil((im.userData.total as number) * LEVELS[level].scatterFraction);
      });
    }
  }, [copies, scatter, level]);
  return (
    <>
      {placements.map((p, i) => (
        <group key={p.name} name={p.name} position={p.position} rotation-y={p.rotationY} scale={p.scale}>
          <primitive object={copies[i]!} position={p.inner} />
        </group>
      ))}
    </>
  );
}

/** All stand-in copies, in world space. `scenes` holds the prepared scenes of the files that have loaded. */
export function StandinCopies({ manifest, scenes, level }: { manifest: IslandCManifest; scenes: Readonly<Record<ModuleKey, Object3D>>; level: Level }) {
  const plan = useMemo(() => standinPlan(manifest, LAYOUT), [manifest]);
  const placements = useMemo(() => {
    const at = (file: StandinFile): Placement[] =>
      plan.places
        .filter((p) => p.file === file)
        .map((p) => ({ name: `standin-place-${p.id}`, position: [p.x, 0, p.z], rotationY: 0, scale: p.scale, inner: [0, 0, 0] }));
    return { breeding: at('breeding'), metal: at('metal'), base: turns('base', BASE_COPIES, BASE_DROP), scatter: turns('scatter', plan.scatterCopies) };
  }, [plan]);
  return (
    <group name="standins">
      {(['base', 'breeding', 'metal', 'scatter'] as const).map((k) => {
        const source = scenes[k];
        return source ? <Copies key={k} source={source} placements={placements[k]} level={level} scatter={k === 'scatter'} /> : null;
      })}
    </group>
  );
}
