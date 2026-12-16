import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute,
  IcosahedronGeometry, Matrix4, Quaternion, Vector3,
} from 'three';

export type Point = [number, number, number];
export const TAU = 2 * Math.PI;
const up = new Vector3(0, 1, 0);
const cube = new BoxGeometry();
const stone = new IcosahedronGeometry(1);
const round = new IcosahedronGeometry(1, 1);
const columns = new Map<string, BufferGeometry>();
const origin: Point = [0, 0, 0];
export const at = (p: Point, x: number, y: number, z: number): Point => [p[0] + x, p[1] + y, p[2] + z];

export function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Bake a whole landscape into one vertex-coloured draw, with separate batches only for moving pieces. */
export class Batch {
  private positions: number[] = [];
  private colors: number[] = [];
  private point = new Vector3();
  private matrix = new Matrix4();
  private tint = new Color();

  private stamp(geometry: BufferGeometry, pos: Point, size: Point, color: string, rot: Point | Quaternion) {
    const q = rot instanceof Quaternion ? rot : new Quaternion().setFromEuler(new Euler(...rot));
    this.matrix.compose(new Vector3(...pos), q, new Vector3(...size));
    const vertices = geometry.getAttribute('position');
    const index = geometry.index;
    const c = this.tint.set(color);
    for (let i = 0; i < (index?.count ?? vertices.count); i++) {
      const v = this.point.fromBufferAttribute(vertices, index ? index.getX(i) : i).applyMatrix4(this.matrix);
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(c.r, c.g, c.b);
    }
  }

  box(p: Point, size: Point, color: string, rot: Point | Quaternion = origin) {
    this.stamp(cube, p, size, color, rot);
  }

  rock(p: Point, size: Point, color: string, yaw = 0, soft = false) {
    this.stamp(soft ? round : stone, p, size, color, [0, yaw, 0]);
  }

  column(p: Point, radius: number, top: number, height: number, color: string, sides = 12, rot: Point | Quaternion = origin) {
    const ratio = Math.round(100 * top / radius) / 100;
    const key = sides + ':' + ratio;
    let shape = columns.get(key);
    if (!shape) {
      shape = new CylinderGeometry(ratio, 1, 1, sides);
      columns.set(key, shape);
    }
    this.stamp(shape, p, [radius, height, radius], color, rot);
  }

  beam(a: Point, b: Point, w: number, color: string, depth = w) {
    const delta = new Vector3(...b).sub(new Vector3(...a));
    this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [w, delta.length(), depth], color, new Quaternion().setFromUnitVectors(up, delta.normalize()));
  }

  tri(a: Point, b: Point, c: Point, color: string) {
    this.positions.push(...a, ...b, ...c);
    const { r, g, b: blue } = this.tint.set(color);
    for (let i = 0; i < 3; i++) this.colors.push(r, g, blue);
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: string) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  finish() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}
