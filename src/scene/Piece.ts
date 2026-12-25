import { type BufferGeometry, Color, Group, InstancedMesh, type Mesh } from 'three/webgpu';
import { solid } from './hardware';
import { partMetal, xray } from './materials';

/** A selectable part made of several metals. It changes colour, or to outlines, as one. */
export class Piece {
  readonly group = new Group();
  private readonly skins = new Map<string, ReturnType<typeof partMetal>>();
  private readonly ghost;
  private readonly solids: { mesh: Mesh; key: string }[] = [];

  constructor(tint: string) {
    this.ghost = xray(new Color(tint));
  }

  add(
    geometry: BufferGeometry,
    hex: string,
    roughness = 0.32,
    metalness = 1,
    into = this.group,
    striped = false,
  ) {
    const key = `${hex} ${roughness} ${metalness} ${striped}`;
    const skin = this.skins.get(key) ?? partMetal(hex, roughness, metalness, striped);
    this.skins.set(key, skin);
    const mesh = solid(geometry, skin.material);
    this.solids.push({ mesh, key });
    into.add(mesh);
    return mesh;
  }

  /** Many of the same, such as the links of a chain. Their places are set with `setMatrixAt`. */
  many(geometry: BufferGeometry, count: number, hex: string, roughness: number, into = this.group) {
    const key = `${hex} ${roughness} 1 false`;
    const skin = this.skins.get(key) ?? partMetal(hex, roughness, 1);
    this.skins.set(key, skin);
    const mesh = new InstancedMesh(geometry, skin.material, count);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // They move all the time, within the same loop.
    mesh.frustumCulled = false;
    this.solids.push({ mesh, key });
    into.add(mesh);
    return mesh;
  }

  /** Outlines only, so that what lies behind stays visible. */
  setClear(clear: boolean) {
    for (const { mesh, key } of this.solids) {
      const skin = this.skins.get(key);
      if (skin) mesh.material = clear ? this.ghost.material : skin.material;
      mesh.castShadow = !clear;
    }
  }

  update(chosen: boolean, fault: boolean) {
    for (const s of this.skins.values()) {
      s.fault.value += ((fault ? 1 : 0) - s.fault.value) * 0.2;
      s.chosen.value += ((chosen ? 1 : 0) - s.chosen.value) * 0.3;
    }
    this.ghost.strength.value = chosen ? 1.8 : 1;
  }

  dispose() {
    for (const { mesh } of this.solids) mesh.geometry.dispose();
  }
}
