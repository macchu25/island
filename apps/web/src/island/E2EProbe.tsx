import { useProgress } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Quaternion, Vector3, type Object3D } from 'three';
import { forceMineFlags, shownMineFlags } from '../mining/probeFlags';
import { CAMERA_LIMITS } from './camera';
import { LAYOUT } from './layout';
import { MONSTER_ISLAND_SCALE } from './placement';

/** Read-only view of the island scene for end-to-end tests. Exists only when the page URL has `?e2e`. */
export interface IslandProbe {
  /** Chemical ids of the monsters standing on the island. */
  monsters(): string[];
  /** How many of them render their .glb model (not the placeholder). */
  gltfMonsters(): number;
  /** True while any model file is still downloading or parsing. */
  loading(): boolean;
  hasNode(name: string): boolean;
  nodeVisible(name: string): boolean;
  nodeRotation(name: string): number[] | null;
  /** CSS pixels, relative to the canvas, of a node's world position raised by `lift` units. Null if absent. */
  screenOf(name: string, lift?: number): { x: number; y: number } | null;
  /** World position of a node. Null if absent. */
  worldOf(name: string): { x: number; y: number; z: number } | null;
  camera(): { target: { x: number; y: number; z: number }; distance: number; maxDistance: number };
  /** How many frames the renderer has drawn since the page opened (three's gl.info.render.frame). */
  frames(): number;
  renderStats(): { triangles: number; calls: number };
  /** Geometries and textures the renderer holds on the GPU right now (three's gl.info.memory). */
  memory(): { geometries: number; textures: number };
  /** Forces a React re-render of the island scene (the parent of the camera controls), at a moment the test chooses. */
  rerender(): void;
  /** The island's current quality level (0..4); null on the classic island. */
  level(): number | null;
  /** Mining island: overrides the flags (`lab`, `trip`, `trip:<option>`) of site `id` until called with null. */
  forceMineFlags(id: string, flags: string[] | null): void;
  /** Mining island: the flags site `id` shows now, sorted; empty for a site that is not drawn. */
  mineFlags(id: string): string[];
  limits: { island: typeof LAYOUT.island; targetFraction: number; maxDistance: number; monsterScale: number };
}

declare global {
  interface Window {
    __island?: IslandProbe;
  }
}

/** Test hook gate: nothing is exposed to players, only to a page opened with `?e2e`. */
export const e2eProbeEnabled = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('e2e');

interface OrbitLike {
  target: Vector3;
  maxDistance: number;
}

/** `island`: the outline of the island on screen, for `limits.island` (default: home). */
export function E2EProbe({ onRerender, level, island = LAYOUT.island }: { onRerender?: () => void; level?: number; island?: typeof LAYOUT.island }) {
  const levelRef = useRef<number | null>(level ?? null);
  levelRef.current = level ?? null;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null;
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const islandMonsters = (): Object3D[] => scene.getObjectByName('island-monsters')?.children ?? [];
    const v = new Vector3();
    window.__island = {
      monsters: () => islandMonsters().map((o) => o.name.replace('island-monster-', '')),
      gltfMonsters: () => islandMonsters().filter(hasGltf).length,
      loading: () => useProgress.getState().active,
      hasNode: (name) => scene.getObjectByName(name) !== undefined,
      nodeVisible: (name) => scene.getObjectByName(name)?.visible ?? false,
      nodeRotation: (name) => scene.getObjectByName(name)?.getWorldQuaternion(new Quaternion()).toArray() ?? null,
      memory: () => ({ geometries: gl.info.memory.geometries, textures: gl.info.memory.textures }),
      screenOf: (name, lift = 0) => {
        const o = scene.getObjectByName(name);
        if (!o) return null;
        o.getWorldPosition(v);
        v.y += lift;
        v.project(camera);
        return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
      },
      worldOf: (name) => {
        const o = scene.getObjectByName(name);
        if (!o) return null;
        o.getWorldPosition(v);
        return { x: v.x, y: v.y, z: v.z };
      },
      camera: () => {
        const t = controls?.target ?? new Vector3();
        return { target: { x: t.x, y: t.y, z: t.z }, distance: camera.position.distanceTo(t), maxDistance: controls?.maxDistance ?? NaN };
      },
      frames: () => gl.info.render.frame,
      renderStats: () => ({ triangles: gl.info.render.triangles, calls: gl.info.render.calls }),
      rerender: () => onRerender?.(),
      level: () => levelRef.current,
      forceMineFlags,
      mineFlags: shownMineFlags,
      limits: { island, targetFraction: CAMERA_LIMITS.targetFraction, maxDistance: CAMERA_LIMITS.maxDistance, monsterScale: MONSTER_ISLAND_SCALE },
    };
    return () => {
      delete window.__island;
    };
  }, [scene, camera, size, controls, gl, onRerender, island]);
  return null;
}

function hasGltf(o: Object3D): boolean {
  let found = false;
  o.traverse((c) => {
    if (c.name.startsWith('gltf-')) found = true;
  });
  return found;
}
