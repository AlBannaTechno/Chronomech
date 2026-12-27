import {
  BufferAttribute,
  BufferGeometry,
  type DataTexture,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  type Object3D,
} from 'three/webgpu';
import { FACTS, FINISHES, factsFor, type Look, type Metal, metalOf, PLAIN, together } from './materials';

/** The layer of what is drawn here. No camera looks at it, but it can still be picked. */
export const DRAWN_TOGETHER = 1;
/** Numbers that the table keeps for one body. */
const SIZE = FACTS.texels * 4;

/** The points of a body, each of them once, and the corners of its faces. */
interface Welded {
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
}
const welds = new WeakMap<object, Welded>();

/**
 * Bodies are made face by face, so most points are there up to six times. The graphics card works through
 * each point, so this takes most of its work away.
 */
export function weld(geometry: BufferGeometry): Welded {
  const from = geometry.getAttribute('position');
  const known = welds.get(from);
  if (known) return known;
  const position = from.array as Float32Array;
  const normal = geometry.getAttribute('normal').array as Float32Array;
  const corners = geometry.index;
  const count = corners?.count ?? from.count;
  const index = new Uint32Array(count);
  const [bitsP, bitsN] = [position, normal].map((a) => new Uint32Array(a.buffer, a.byteOffset, a.length)) as [
    Uint32Array,
    Uint32Array,
  ];
  let size = 1024;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const kept: number[] = [];
  for (let i = 0; i < count; i++) {
    const v = (corners ? corners.getX(i) : i) * 3;
    let hash = 0x811c9dc5;
    for (let k = 0; k < 3; k++) {
      hash = Math.imul(hash ^ (bitsP[v + k] as number), 0x01000193);
      hash ^= hash >>> 15;
      hash = Math.imul(hash ^ (bitsN[v + k] as number), 0x01000193);
      hash ^= hash >>> 13;
    }
    let slot = (hash >>> 0) & (size - 1);
    for (;;) {
      const at = table[slot] as number;
      if (at < 0) {
        table[slot] = kept.length;
        index[i] = kept.length;
        kept.push(v);
        break;
      }
      const u = kept[at] as number;
      if (
        position[u] === position[v] &&
        position[u + 1] === position[v + 1] &&
        position[u + 2] === position[v + 2] &&
        normal[u] === normal[v] &&
        normal[u + 1] === normal[v + 1] &&
        normal[u + 2] === normal[v + 2]
      ) {
        index[i] = at;
        break;
      }
      slot = (slot + 1) & (size - 1);
    }
  }
  const gather = (list: Float32Array) => {
    const out = new Float32Array(kept.length * 3);
    kept.forEach((v, i) => {
      out[i * 3] = list[v] as number;
      out[i * 3 + 1] = list[v + 1] as number;
      out[i * 3 + 2] = list[v + 2] as number;
    });
    return out;
  };
  const welded = { position: gather(position), normal: gather(normal), index };
  welds.set(from, welded);
  return welded;
}

/** A body of the model, and its number in the table. */
interface Body {
  mesh: Mesh;
  material: Mesh['material'];
  metal: Metal;
  number: number;
}
/** Bodies that share their points, and so are drawn in one go. */
interface Bundle {
  mesh: Mesh;
  bodies: Body[];
}

/**
 * Draws all metal bodies of a model in one go, instead of one after the other. The bodies stay where they are
 * in the model, to be moved, coloured and picked, and `sync` brings over what has changed about them.
 */
export class Batch {
  /** Goes into the scene beside the model. */
  readonly group = new Group();
  private readonly bundles: Bundle[] = [];
  private readonly known = new WeakSet<Mesh>();
  private facts: DataTexture = factsFor(1);
  /** Numbers that no body has at the moment. */
  private free: number[] = [];
  private next = 0;
  private readonly fresh = new Float32Array(SIZE);

  constructor(private readonly root: Object3D) {}

  /** Takes in the bodies that were added to the model since the last time. Some are only built once it runs. */
  private collect() {
    const found: { mesh: Mesh; metal: Metal }[] = [];
    this.root.traverse((o) => {
      if (!(o instanceof Mesh) || o instanceof InstancedMesh || this.known.has(o)) return;
      const metal = metalOf(o.material);
      if (!metal || !o.castShadow || !o.receiveShadow) return;
      // What bends has other points in each picture.
      const position = o.geometry.getAttribute('position');
      if (!(position instanceof BufferAttribute) || position.usage === DynamicDrawUsage) return;
      found.push({ mesh: o, metal });
    });
    if (found.length === 0) return;
    const bodies = found.map(({ mesh, metal }): Body => {
      this.known.add(mesh);
      return { mesh, metal, material: mesh.material, number: this.free.pop() ?? this.next++ };
    });
    this.grow();
    const mesh = new Mesh(this.join(bodies), together);
    mesh.userData.facts = this.facts;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.bundles.push({ mesh, bodies });
  }

  private grow() {
    const { facts } = this;
    const room = (facts.image.height as number) * FACTS.inRow;
    if (this.next <= room) return;
    this.facts = factsFor(this.next + (this.bundles.length > 0 ? this.next : 0));
    (this.facts.image.data as Float32Array).set(facts.image.data as Float32Array);
    this.facts.needsUpdate = true;
    facts.dispose();
    for (const { mesh } of this.bundles) mesh.userData.facts = this.facts;
  }

  private join(bodies: Body[]) {
    const parts = bodies.map(({ mesh, number }) => ({ number, ...weld(mesh.geometry) }));
    const points = parts.reduce((sum, p) => sum + p.position.length / 3, 0);
    const corners = parts.reduce((sum, p) => sum + p.index.length, 0);
    const position = new Float32Array(points * 3);
    const normal = new Float32Array(points * 3);
    const body = new Float32Array(points);
    const index = new Uint32Array(corners);
    let [point, corner] = [0, 0];
    for (const p of parts) {
      position.set(p.position, point * 3);
      normal.set(p.normal, point * 3);
      const count = p.position.length / 3;
      body.fill(p.number, point, point + count);
      for (let i = 0; i < p.index.length; i++) index[corner + i] = (p.index[i] as number) + point;
      point += count;
      corner += p.index.length;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('body', new BufferAttribute(body, 1));
    geometry.setIndex(new BufferAttribute(index, 1));
    return geometry;
  }

  /** Whether a body is in the model, and nothing it hangs on is hidden. */
  private place(mesh: Mesh): 'shown' | 'hidden' | 'gone' {
    let shown = true;
    for (let o: Object3D | null = mesh; o; o = o.parent) {
      shown &&= o.visible;
      if (o === this.root) return shown ? 'shown' : 'hidden';
    }
    return 'gone';
  }

  /** Brings everything to where it is in the model. True when anything is not as it was. */
  sync(): boolean {
    this.collect();
    let changed = false;
    for (const [i, bundle] of [...this.bundles.entries()].reverse()) {
      const alive = bundle.bodies.filter((body) => {
        const place = this.place(body.mesh);
        // As an outline it is drawn by itself.
        const ours = body.mesh.material === body.material;
        body.mesh.layers.set(ours ? DRAWN_TOGETHER : 0);
        if (this.write(body, place === 'shown' && ours)) changed = true;
        if (place === 'gone') this.free.push(body.number);
        return place !== 'gone';
      });
      bundle.bodies = alive;
      if (alive.length > 0) continue;
      bundle.mesh.removeFromParent();
      bundle.mesh.geometry.dispose();
      this.bundles.splice(i, 1);
      changed = true;
    }
    if (changed) this.facts.needsUpdate = true;
    return changed;
  }

  private write({ mesh, metal, number }: Body, shown: boolean): boolean {
    const { fresh } = this;
    // Without a size, nothing of it is left to draw.
    fresh.fill(0);
    if (shown) {
      const m = mesh.matrixWorld.elements;
      for (let row = 0; row < 3; row++)
        for (let column = 0; column < 4; column++) fresh[row * 4 + column] = m[column * 4 + row] as number;
      const look = (mesh.userData.look as Look | undefined) ?? PLAIN;
      fresh.set([metal.tone.r, metal.tone.g, metal.tone.b, metal.roughness], 12);
      fresh.set([look.paint.r, look.paint.g, look.paint.b, metal.metalness], 16);
      fresh.set([look.chosen, look.hovered, look.fault, look.painted], 20);
      fresh.set([FINISHES.indexOf(metal.finish), look.slant, look.faded], 24);
    }
    const data = this.facts.image.data as Float32Array;
    const at = number * SIZE;
    let changed = false;
    for (let i = 0; i < SIZE; i++) {
      if (data[at + i] === fresh[i]) continue;
      data[at + i] = fresh[i] as number;
      changed = true;
    }
    return changed;
  }

  dispose() {
    this.group.removeFromParent();
    for (const { mesh } of this.bundles) mesh.geometry.dispose();
    this.facts.dispose();
  }
}
