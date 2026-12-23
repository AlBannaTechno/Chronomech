import { type BufferGeometry, Color, Group, type Mesh } from 'three/webgpu';
import type { Look } from '../state/store';
import { solid } from './hardware';
import { partMetal, xray } from './materials';

/** A selectable part made of several metals. It fades, blushes and turns to x-ray as one. */
export class Piece {
  readonly group = new Group();
  private readonly skins = new Map<string, ReturnType<typeof partMetal>>();
  private readonly ghost;
  private readonly solids: { mesh: Mesh; key: string }[] = [];

  constructor(tint: string) {
    this.ghost = xray(new Color(tint));
  }

  add(geometry: BufferGeometry, hex: string, roughness = 0.32, metalness = 1, into = this.group): Mesh {
    const key = `${hex} ${roughness} ${metalness}`;
    const skin = this.skins.get(key) ?? partMetal(hex, roughness, metalness);
    this.skins.set(key, skin);
    const mesh = solid(geometry, skin.material);
    this.solids.push({ mesh, key });
    into.add(mesh);
    return mesh;
  }

  setLook(look: Look) {
    for (const { mesh, key } of this.solids) {
      const skin = this.skins.get(key);
      if (skin) mesh.material = look === 'xray' ? this.ghost.material : skin.material;
    }
  }

  update(selected: boolean, background: boolean, fault = false) {
    for (const { fade, fault: blush } of this.skins.values()) {
      fade.value += ((background ? 1 : 0) - fade.value) * 0.18;
      blush.value += ((fault ? 1 : 0) - blush.value) * 0.18;
    }
    this.ghost.strength.value = selected ? 1.5 : background ? 0.35 : 1;
  }

  dispose() {
    for (const { mesh } of this.solids) mesh.geometry.dispose();
  }
}
