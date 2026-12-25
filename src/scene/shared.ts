import { type BufferAttribute, BufferGeometry, type Matrix4 } from 'three/webgpu';

/** What describes a body: names, numbers and outlines. */
type Recipe = string | number | readonly Recipe[];

/** The numbers of a recipe boiled down to two, so that long outlines make a short name. */
class Digest {
  private readonly number = new Float64Array(1);
  private readonly words = new Uint32Array(this.number.buffer);
  private a = 0x811c9dc5;
  private b = 0x1b873593;

  add(part: Recipe) {
    if (typeof part === 'string') for (const c of part) this.put(c.codePointAt(0) ?? 0);
    else if (typeof part === 'number') this.put(part);
    else {
      this.put(part.length);
      for (const p of part) this.add(p);
    }
  }
  private put(n: number) {
    this.number[0] = n;
    for (const word of this.words) {
      this.a = Math.imul(this.a ^ word, 0x01000193) ^ (this.a >>> 13);
      this.b = Math.imul(this.b ^ word, 0x5bd1e995) ^ (this.b >>> 15);
    }
  }
  get name() {
    return `${this.a >>> 0} ${this.b >>> 0}`;
  }
}

interface Kept {
  body: BufferGeometry;
  /** The last copy handed out, by which the graphics card knows the points. */
  last: Copy;
  used: number;
}
const kept = new Map<string, Kept>();
let round = 0;

/**
 * A body with the points of a kept one. The points go to the graphics card once, whoever uses them. Someone
 * who moves the points themselves gets a set of their own first.
 */
class Copy extends BufferGeometry {
  private own = false;

  constructor(from: BufferGeometry) {
    super();
    for (const [name, attribute] of Object.entries(from.attributes)) this.setAttribute(name, attribute);
    this.setIndex(from.index);
    this.boundingSphere = from.boundingSphere?.clone() ?? null;
  }

  override applyMatrix4(matrix: Matrix4): this {
    if (!this.own) {
      this.own = true;
      for (const [name, a] of Object.entries(this.attributes))
        this.setAttribute(name, (a as BufferAttribute).clone());
    }
    return super.applyMatrix4(matrix);
  }

  /** The kept points stay, because the next model most likely needs them again. */
  override dispose() {
    if (this.own) super.dispose();
  }

  release() {
    super.dispose();
  }
}

/** Makes a body, or gives back the one that was made from the same recipe before. */
export function shared(recipe: Recipe, make: () => BufferGeometry): BufferGeometry {
  const digest = new Digest();
  digest.add(recipe);
  const found = kept.get(digest.name);
  const body = found?.body ?? make();
  if (!found) body.computeBoundingSphere();
  const last = new Copy(body);
  kept.set(digest.name, { body, last, used: round });
  return last;
}

/** Called before a model is built. Bodies that several models in a row did without are thrown away. */
export function nextRound() {
  round++;
  for (const [name, { last, used }] of kept) {
    if (used > round - 12) continue;
    last.release();
    kept.delete(name);
  }
}
