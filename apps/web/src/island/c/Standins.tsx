import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type { InstancedMesh, Object3D } from 'three';
import { LAYOUT, type IslandLayout } from '../layout';
import type { IslandCManifest } from './manifest';
import type { ModuleKey } from './Modules';

/*
 * Stand-ins (default; `standins=0` turns them off): only two plots of island C are modelled so far, so until the
 * other plots are built their content stands in for them. Every building plot without its own file gets a copy of
 * the breeding file, every habitat plot without one a copy of the metal file (scaled by plot radius), each at its
 * plot's ground height; Cloud Hill has its own gate (cloud/CloudEntrance). The ground itself is one terrain file for
 * the whole island: it is never copied.
 *
 * Copies are clones of the node tree of the loaded, prepared scenes: same geometry, same materials, same
 * instance buffers. Nothing is downloaded again and no GPU buffer is duplicated. Click volumes, signs and monsters
 * are not part of the copies: they belong to the plots and are drawn on every plot anyway.
 */

export type StandinFile = 'breeding' | 'metal';
export interface StandinPlace { id: string; file: StandinFile; x: number; y: number; z: number; scale: number }

/**
 * Every building plot without its own file gets `breeding`, every habitat plot without one `metal`, at the plot's
 * centre and ground height, scaled by plot radius over the source plot radius. A plot whose file exists (the source
 * plots today) gets no stand-in, nor does Cloud Hill: its gate is drawn by Terrain.
 */
export function standinPlan(manifest: IslandCManifest, layout: IslandLayout): { places: StandinPlace[] } {
  const places: StandinPlace[] = [];
  const add = (file: StandinFile, plots: Record<string, { x: number; y: number; z: number; r: number }>) => {
    const source = plots[file];
    if (!manifest.files[file] || !source) return;
    for (const [id, p] of Object.entries(plots)) if (id !== 'gas' && !manifest.files[id]) places.push({ id, file, x: p.x, y: p.y, z: p.z, scale: p.r / source.r });
  };
  add('breeding', layout.buildings);
  add('metal', layout.habitats);
  return { places };
}

/**
 * Node-tree clone that shares everything heavy with `source`: Mesh.copy keeps the geometry and material
 * references; InstancedMesh.copy would copy the instance matrices into a new buffer, so the copy is pointed
 * back at the source attributes. Node names get a `standin:` prefix so scene lookups by name still find
 * only the real files.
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
  return copy;
}

interface Placement { name: string; position: [number, number, number]; scale: number }

/** Copies of one loaded scene, one per placement. */
function Copies({ source, placements }: { source: Object3D; placements: Placement[] }) {
  const gl = useThree((s) => s.gl);
  const copies = useMemo(() => placements.map(() => standinCopy(source)), [source, placements]);
  useEffect(() => {
    // Static shadow map: render it once more so the copies cast shadows too.
    if (copies.length > 0) gl.shadowMap.needsUpdate = true;
  }, [copies, gl]);
  return (
    <>
      {placements.map((p, i) => (
        <group key={p.name} name={p.name} position={p.position} scale={p.scale}>
          {/* The source scene carries its own plot's position (Modules sets it on the object): a copy starts at its placement. */}
          <primitive object={copies[i]!} position={[0, 0, 0]} />
        </group>
      ))}
    </>
  );
}

/** All stand-in copies, in world space. `scenes` holds the prepared scenes of the files that have loaded. */
export function StandinCopies({ manifest, scenes }: { manifest: IslandCManifest; scenes: Readonly<Record<ModuleKey, Object3D>> }) {
  const plan = useMemo(() => standinPlan(manifest, LAYOUT), [manifest]);
  const placements = useMemo(() => {
    const at = (file: StandinFile): Placement[] =>
      plan.places.filter((p) => p.file === file).map((p) => ({ name: `standin-place-${p.id}`, position: [p.x, p.y, p.z], scale: p.scale }));
    return { breeding: at('breeding'), metal: at('metal') };
  }, [plan]);
  return (
    <group name="standins">
      {(['breeding', 'metal'] as const).map((k) => {
        const source = scenes[k];
        return source ? <Copies key={k} source={source} placements={placements[k]} /> : null;
      })}
    </group>
  );
}
