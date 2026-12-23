import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three/webgpu';

/** A flat strip of spring steel bent along a path that can change every frame. */
export class Ribbon {
  readonly geometry = new BufferGeometry();
  private readonly position: BufferAttribute;
  private readonly normal: BufferAttribute;

  constructor(
    private readonly points: number,
    private readonly thickness: number,
    private readonly height: number,
  ) {
    // Two sides and two edges, each with its own normals so the edges stay crisp.
    this.position = new BufferAttribute(new Float32Array(points * 8 * 3), 3).setUsage(DynamicDrawUsage);
    this.normal = new BufferAttribute(new Float32Array(points * 8 * 3), 3).setUsage(DynamicDrawUsage);
    const index: number[] = [];
    for (let i = 0; i < points - 1; i++) {
      for (const [a, b] of [
        [0, 1],
        [3, 2],
        [4, 5],
        [7, 6],
      ] as const) {
        const [p, q] = [i * 8 + a, i * 8 + b];
        index.push(p, q, q + 8, p, q + 8, p + 8);
      }
    }
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('normal', this.normal);
    this.geometry.setIndex(index);
  }

  /** Bends the strip into a spiral. `radius` and `angle` take a share of the length, 0 at the middle. */
  spiral(radius: (u: number) => number, angle: (u: number) => number) {
    const half = this.height / 2;
    const { position, normal } = this;
    for (let i = 0; i < this.points; i++) {
      const u = i / (this.points - 1);
      const r = radius(u);
      const a = angle(u);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const outer = r + this.thickness / 2;
      const inner = r - this.thickness / 2;
      const put = (k: number, d: number, z: number, side: number, up: number) => {
        position.setXYZ(i * 8 + k, d * c, d * s, z);
        normal.setXYZ(i * 8 + k, side * c, side * s, up);
      };
      put(0, outer, half, 1, 0);
      put(1, outer, -half, 1, 0);
      put(2, inner, half, -1, 0);
      put(3, inner, -half, -1, 0);
      put(4, inner, half, 0, 1);
      put(5, outer, half, 0, 1);
      put(6, inner, -half, 0, -1);
      put(7, outer, -half, 0, -1);
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }
}
