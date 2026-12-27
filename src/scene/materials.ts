import {
  abs,
  attribute,
  cameraFar,
  cameraNear,
  cameraPosition,
  color,
  cross,
  dot,
  Fn,
  float,
  floor,
  fract,
  frontFacing,
  fwidth,
  int,
  ivec2,
  length,
  mix,
  mod,
  normalGeometry,
  normalLocal,
  normalWorld,
  output,
  positionGeometry,
  positionLocal,
  positionView,
  positionWorld,
  smoothstep,
  textureLoad,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  viewZToPerspectiveDepth,
} from 'three/tsl';
import {
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  FrontSide,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  type Node,
  type NodeFrame,
  type Plane,
  RGBAFormat,
  Vector3,
} from 'three/webgpu';

const FAULT = '#b0472a';
const CHOSEN = '#0f7a83';
/** What steps back, so that something else is seen, turns to pale clay. */
const PALE = '#e2d7c8';

/**
 * How one part looks right now. It hangs on every mesh of the part as `userData.look`, so that parts can share
 * their materials: a new part, or a design that changed, then has nothing to compile.
 */
export interface Look {
  chosen: number;
  hovered: number;
  fault: number;
  /** How far it has stepped back behind what is looked at. */
  faded: number;
  /** A colour that stands for a speed or a torque, and how much of it shows. */
  paint: Color;
  painted: number;
  /** Way the hatching runs where it is cut open. Neighbours differ. */
  slant: 1 | -1;
}
export const newLook = (slant: 1 | -1 = 1): Look => ({
  ...{ chosen: 0, hovered: 0, fault: 0, faded: 0, painted: 0, slant },
  paint: new Color('#ddd2c3'),
});

export const PLAIN = newLook();
const own = <K extends keyof Look>(key: K, start: Look[K] & (number | Color)) =>
  uniform(start as number).onObjectUpdate(
    ({ object }: NodeFrame) => ((object?.userData.look as Look | undefined) ?? PLAIN)[key] as number,
  );

/** What the shader of a metal has to know about the part that it draws. */
interface Traits {
  chosen: Node<'float'>;
  hovered: Node<'float'>;
  fault: Node<'float'>;
  faded: Node<'float'>;
  painted: Node<'float'>;
  slant: Node<'float'>;
  paint: Node<'color'>;
}

const look: Traits = {
  chosen: own('chosen', 0),
  hovered: own('hovered', 0),
  fault: own('fault', 0),
  faded: own('faded', 0),
  painted: own('painted', 0),
  slant: own('slant', 1),
  paint: own('paint', new Color('#ffffff')) as unknown as Node<'color'>,
};

const toCamera = cameraPosition.sub(positionWorld).normalize();
const rim = float(1).sub(abs(normalWorld.dot(toCamera)));

/** Where a design is cut open: everything on the far side of the plane from its direction is gone. */
const cut = { normal: uniform(new Vector3(0, 0, -1)), constant: uniform(0) };

/**
 * Behind the cut one looks into the bodies, at the backs of their walls. Those are drawn as if the cut were
 * closed: a flat tone with hatching that lies in the plane of the cut.
 */
function cap(tone: Node<'color'>, slant: Node<'float'>) {
  const ray = positionWorld.sub(cameraPosition).normalize();
  const far = cut.normal.dot(cameraPosition).add(cut.constant).negate().div(cut.normal.dot(ray));
  const at = cameraPosition.add(ray.mul(far));
  const along = at.x.add(at.z).add(at.y.mul(slant)).mul(15);
  const line = abs(fract(along).sub(0.5));
  const soft = fwidth(along).clamp(0.001, 0.5);
  const ink = smoothstep(float(0.09).add(soft), float(0.09), line).mul(0.34);
  const paper = mix(tone, color('#fbf4e8'), 0.42);
  return mix(paper, color('#4b3a2c'), ink);
}

export type Finish = 'plain' | 'striped' | 'grained';

/** `at` and `up` are a point of the body and the height of its normal, as it was built. */
function finished(tone: Node<'color'>, finish: Finish, at: Node<'vec3'>, up: Node<'float'>) {
  const flat = abs(up).greaterThan(0.9);
  if (finish === 'striped') {
    // Broad parallel strokes, as a finishing wheel leaves them on the bridges of a movement.
    const stroke = fract(at.x.mul(0.82).add(at.y.mul(0.57)).div(11));
    const face = flat.select(stroke, float(0.5));
    return {
      tone: mix(tone, color('#ffffff'), face.mul(0.09)) as unknown as Node<'color'>,
      roughness: mix(float(0.38), float(0.52), face),
    };
  }
  // Small overlapping circles, ground in rows, as on the plate under the wheels.
  const cell = at.xy.div(4.4);
  const row = floor(cell.y);
  const spot = fract(vec2(cell.x.add(mod(row, 2).mul(0.5)), cell.y)).sub(0.5);
  const ring = smoothstep(0.16, 0.6, length(spot));
  const face = flat.select(ring, float(0.4));
  return {
    tone: mix(tone, color('#fff6e6'), face.mul(0.08)) as unknown as Node<'color'>,
    roughness: mix(float(0.42), float(0.54), face),
  };
}

const metals = new Map<string, MeshPhysicalNodeMaterial>();
/** Which way the hatching of a material runs. */
const slants = new WeakMap<MeshPhysicalNodeMaterial, Node<'float'>>();
let opened = false;

/** Shows the backs of walls as cut faces, or not at all. */
function dress(material: MeshPhysicalNodeMaterial) {
  material.side = opened ? DoubleSide : FrontSide;
  const tone = material.colorNode as unknown as Node<'color'>;
  const slant = slants.get(material) ?? look.slant;
  material.outputNode = opened ? frontFacing.select(output, vec4(cap(tone, slant), 1)) : null;
  // An arbor and its hole share a wall. The cut face that it closes goes before it.
  material.depthNode = opened
    ? viewZToPerspectiveDepth(
        positionView.z.add(frontFacing.select(float(0), float(0.004))),
        cameraNear,
        cameraFar,
      )
    : null;
  material.needsUpdate = true;
}

/** Cuts everything open along a plane in the world, or closes it again. */
export function openMetals(plane: Plane | null) {
  if (plane) {
    cut.normal.value.copy(plane.normal);
    cut.constant.value = plane.constant;
  }
  if (opened === (plane !== null)) return;
  opened = plane !== null;
  for (const material of metals.values()) dress(material);
  dress(together);
}

/** Chalk takes the place of metal when colours carry a meaning. */
function coat(material: MeshPhysicalNodeMaterial, tone: Node<'color'>, metalness: Node<'float'>, by: Traits) {
  const base = mix(tone, by.paint, by.painted);
  material.metalnessNode = mix(metalness, float(0.1), by.painted).mul(by.faded.oneMinus());
  const marked = mix(mix(base, color(FAULT), by.fault.mul(0.7)), color(CHOSEN), by.chosen.mul(0.55));
  const shown = mix(marked, color(CHOSEN), by.hovered.mul(0.2));
  material.colorNode = mix(shown, color(PALE), by.faded.mul(0.8));
}

/** What a metal is made of, for those who draw it together with others. */
export interface Metal {
  tone: Color;
  roughness: number;
  metalness: number;
  finish: Finish;
}
const made = new WeakMap<object, Metal>();
/** The metal that a material shows, or nothing when it is something else. */
export const metalOf = (material: object): Metal | undefined => made.get(material);

/**
 * Machined and anodised metals: satin, never mirror-like. Shared by everything with the same finish. A part
 * turns red when it is at fault and petrol when it is chosen, by its own look.
 */
export function metal(hex: string, roughness: number, metalness = 0.9, finish: Finish = 'plain') {
  // A little of the colour itself keeps polished parts from going dark where the room is.
  metalness = Math.min(metalness, 0.82);
  const key = `${hex} ${roughness} ${metalness} ${finish}`;
  const known = metals.get(key);
  if (known) return known;
  const material = new MeshPhysicalNodeMaterial({ roughness, metalness });
  let tone = color(hex) as unknown as Node<'color'>;
  if (finish !== 'plain') {
    const surface = finished(tone, finish, positionLocal, normalLocal.z);
    tone = surface.tone;
    material.roughnessNode = surface.roughness;
  }
  coat(material, tone, float(metalness), look);
  metals.set(key, material);
  made.set(material, { tone: new Color(hex), roughness, metalness, finish });
  if (opened) dress(material);
  return material;
}

// ------------------------------------------------------------ many bodies at once

/**
 * Many bodies are drawn in one go. Each point of them carries the number of its body, under which a table
 * keeps where the body is, what it is made of and how it looks: eight times four numbers.
 */
export const FACTS = { texels: 8, inRow: 64 } as const;
export const FINISHES: Finish[] = ['plain', 'striped', 'grained'];

export function factsFor(bodies: number) {
  const rows = Math.max(1, Math.ceil(bodies / FACTS.inRow));
  const wide = FACTS.texels * FACTS.inRow;
  return new DataTexture(new Float32Array(wide * rows * 4), wide, rows, RGBAFormat, FloatType);
}

/** The one material for all metals of all bodies that are drawn together. The mesh has its table as `facts`. */
export const together = (() => {
  const table = textureLoad(factsFor(1)).onObjectUpdate(
    ({ object }: NodeFrame) => object?.userData.facts as DataTexture,
  );
  const body = int(attribute('body', 'float'));
  const fact = (n: number) =>
    textureLoad(
      table,
      ivec2(body.mod(FACTS.inRow).mul(FACTS.texels).add(n), body.div(FACTS.inRow)),
    ) as unknown as Node<'vec4'>;
  const each = (n: number) => varying(fact(n)).setInterpolation('flat') as unknown as Node<'vec4'>;

  const material = new MeshPhysicalNodeMaterial();
  material.positionNode = Fn(() => {
    const [x, y, z] = [fact(0).toVar(), fact(1).toVar(), fact(2).toVar()];
    // Normals keep their right angle when a body is stretched along one side only.
    const [a, b, c] = [vec3(x.x, y.x, z.x), vec3(x.y, y.y, z.y), vec3(x.z, y.z, z.z)];
    const n = normalGeometry;
    normalLocal.assign(cross(b, c).mul(n.x).add(cross(c, a).mul(n.y)).add(cross(a, b).mul(n.z)).normalize());
    const at = vec4(positionGeometry, 1);
    return vec3(dot(x, at), dot(y, at), dot(z, at));
  })() as unknown as Node<'vec3'>;

  const [own, paint, marks, kind] = [each(3), each(4), each(5), each(6)];
  const by: Traits = {
    chosen: marks.x,
    hovered: marks.y,
    fault: marks.z,
    painted: marks.w,
    slant: kind.y,
    faded: kind.z,
    paint: paint.rgb as unknown as Node<'color'>,
  };
  const plain = own.rgb as unknown as Node<'color'>;
  const at = varying(positionGeometry) as unknown as Node<'vec3'>;
  const up = varying(normalGeometry.z) as unknown as Node<'float'>;
  const striped = finished(plain, 'striped', at, up);
  const grained = finished(plain, 'grained', at, up);
  const which = <T extends 'color' | 'float'>(none: Node<T>, first: Node<T>, second: Node<T>) =>
    kind.x.lessThan(0.5).select(none, kind.x.lessThan(1.5).select(first, second)) as unknown as Node<T>;
  coat(material, which(plain, striped.tone, grained.tone), paint.w, by);
  material.roughnessNode = which(own.w, striped.roughness, grained.roughness);
  slants.set(material, by.slant);
  return material;
})();

/** Pencil-drawing view: outlines are dark, faces nearly clear, so inner parts stay visible. */
export const ghost = (() => {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = mix(color('#6a5b4d'), color(CHOSEN), look.chosen);
  material.opacityNode = rim.pow(2.4).mul(0.8).add(0.07).mul(look.chosen.mul(0.8).add(1));
  return material;
})();

/**
 * The same for all of a machine, each part in the colour that stands for its speed. What is looked at comes
 * forward, and the others step back.
 */
export const glass = (() => {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = look.paint;
  const strength = look.chosen.mul(0.5).add(1).mul(look.faded.mul(0.65).oneMinus());
  material.opacityNode = rim.pow(2.4).mul(0.8).add(0.07).mul(strength);
  return material;
})();

/** What would be placed by a click: petrol, or sienna where it would run into something. It is seen through. */
export const coming = (() => {
  const material = new MeshBasicNodeMaterial({ transparent: true });
  const tone = mix(color(CHOSEN), color(FAULT), look.fault);
  // It takes no light, so faces that look up are a little lighter to tell them apart.
  material.colorNode = mix(tone, color('#ffffff'), abs(normalWorld.y).mul(0.22));
  material.opacityNode = rim.mul(0.3).add(0.6);
  return material;
})();
/** The same where something stands in front of it, so that it is never out of sight. */
export const through = (() => {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
  material.colorNode = mix(color(CHOSEN), color(FAULT), look.fault);
  material.opacityNode = rim.mul(0.25).add(0.26);
  return material;
})();
