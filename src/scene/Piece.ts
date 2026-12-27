import { type BufferGeometry, Group, InstancedMesh, type Material, Mesh, type Object3D } from 'three/webgpu';
import { solid } from './hardware';
import { type Finish, type Look, metal, newLook } from './materials';

/** A selectable part made of several metals. It changes colour, or to outlines, as one. */
export class Piece {
  readonly group = new Group();
  readonly look: Look;
  private shadow = true;
  private readonly solids: { mesh: Mesh; material: Mesh['material'] }[] = [];

  constructor(slant: 1 | -1 = 1) {
    this.look = newLook(slant);
  }

  add(
    geometry: BufferGeometry,
    hex: string,
    roughness = 0.32,
    metalness = 1,
    into = this.group,
    finish: Finish | boolean = 'plain',
  ) {
    const kind = finish === true ? 'striped' : finish || 'plain';
    const mesh = solid(geometry, metal(hex, roughness, metalness, kind));
    into.add(mesh);
    this.adopt(mesh);
    return mesh;
  }

  /** Lets everything in an object look like this part. */
  adopt(object: Object3D) {
    object.traverse((o) => {
      if (!(o instanceof Mesh) || o.userData.look) return;
      o.userData.look = this.look;
      this.solids.push({ mesh: o, material: o.material });
    });
  }

  /** Many of the same, such as the links of a chain. Their places are set with `setMatrixAt`. */
  many(geometry: BufferGeometry, count: number, hex: string, roughness: number, into = this.group) {
    const material = metal(hex, roughness, 1);
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.userData.look = this.look;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // They move all the time, within the same loop.
    mesh.frustumCulled = false;
    this.solids.push({ mesh, material });
    into.add(mesh);
    return mesh;
  }

  /** Another material for all of it, without a shadow, or nothing to see at all. */
  wear(material: Mesh['material'], shown: boolean) {
    this.shadow = false;
    for (const solid of this.solids) {
      solid.material = material;
      Object.assign(solid.mesh, { material, visible: shown, castShadow: false, receiveShadow: false });
    }
  }

  /** Outlines only, so that what lies behind stays visible, or the metals again. They may keep their shadow. */
  setClear(outlines: Material | null, shadow = outlines === null) {
    for (const { mesh, material } of this.solids) {
      mesh.material = outlines ?? material;
      mesh.castShadow = shadow && this.shadow;
    }
  }

  /** Whether it is made of its metals, and not of outlines. */
  get solid(): boolean {
    return this.solids.every(({ mesh, material }) => mesh.material === material);
  }

  /** Moves the look a little closer to what it should be. True while it is not there yet. */
  update(to: Record<'chosen' | 'hovered' | 'fault' | 'painted' | 'faded', boolean>): boolean {
    const { look } = this;
    let busy = false;
    for (const key of ['chosen', 'hovered', 'fault', 'painted', 'faded'] as const) {
      const left = (to[key] ? 1 : 0) - look[key];
      if (left === 0) continue;
      look[key] = Math.abs(left) < 0.02 ? Number(to[key]) : look[key] + left * 0.3;
      busy = true;
    }
    return busy;
  }

  dispose() {
    for (const { mesh } of this.solids) mesh.geometry.dispose();
  }
}
