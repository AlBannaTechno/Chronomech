import {
  abs,
  cameraFar,
  cameraNear,
  cameraPosition,
  color,
  float,
  floor,
  fract,
  frontFacing,
  fwidth,
  length,
  mix,
  mod,
  normalLocal,
  normalWorld,
  output,
  positionLocal,
  positionView,
  positionWorld,
  smoothstep,
  uniform,
  vec2,
  vec4,
  viewZToPerspectiveDepth,
} from 'three/tsl';
import {
  Color,
  DoubleSide,
  FrontSide,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  type Node,
  type NodeFrame,
  type Plane,
  Vector3,
} from 'three/webgpu';

const FAULT = '#b0472a';
const CHOSEN = '#0f7a83';

/**
 * How one part looks right now. It hangs on every mesh of the part as `userData.look`, so that parts can share
 * their materials: a new part, or a design that changed, then has nothing to compile.
 */
export interface Look {
  chosen: number;
  hovered: number;
  fault: number;
  /** A colour that stands for a speed or a torque, and how much of it shows. */
  paint: Color;
  painted: number;
  /** Way the hatching runs where it is cut open. Neighbours differ. */
  slant: 1 | -1;
}
export const newLook = (slant: 1 | -1 = 1): Look => ({
  ...{ chosen: 0, hovered: 0, fault: 0, painted: 0, slant },
  paint: new Color('#ddd2c3'),
});

const PLAIN = newLook();
const own = <K extends keyof Look>(key: K, start: Look[K] & (number | Color)) =>
  uniform(start as number).onObjectUpdate(
    ({ object }: NodeFrame) => ((object?.userData.look as Look | undefined) ?? PLAIN)[key] as number,
  );

const look = {
  chosen: own('chosen', 0),
  hovered: own('hovered', 0),
  fault: own('fault', 0),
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
function cap(tone: Node<'color'>) {
  const ray = positionWorld.sub(cameraPosition).normalize();
  const far = cut.normal.dot(cameraPosition).add(cut.constant).negate().div(cut.normal.dot(ray));
  const at = cameraPosition.add(ray.mul(far));
  const along = at.x.add(at.z).add(at.y.mul(look.slant)).mul(15);
  const line = abs(fract(along).sub(0.5));
  const soft = fwidth(along).clamp(0.001, 0.5);
  const ink = smoothstep(float(0.09).add(soft), float(0.09), line).mul(0.34);
  const paper = mix(tone, color('#fbf4e8'), 0.42);
  return mix(paper, color('#4b3a2c'), ink);
}

export type Finish = 'plain' | 'striped' | 'grained';

function finished(tone: Node<'color'>, finish: Finish) {
  const flat = abs(normalLocal.z).greaterThan(0.9);
  if (finish === 'striped') {
    // Broad parallel strokes, as a finishing wheel leaves them on the bridges of a movement.
    const stroke = fract(positionLocal.x.mul(0.82).add(positionLocal.y.mul(0.57)).div(11));
    const face = flat.select(stroke, float(0.5));
    return {
      tone: mix(tone, color('#ffffff'), face.mul(0.09)) as unknown as Node<'color'>,
      roughness: mix(float(0.38), float(0.52), face),
    };
  }
  // Small overlapping circles, ground in rows, as on the plate under the wheels.
  const cell = positionLocal.xy.div(4.4);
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
let opened = false;

/** Shows the backs of walls as cut faces, or not at all. */
function dress(material: MeshPhysicalNodeMaterial) {
  material.side = opened ? DoubleSide : FrontSide;
  const tone = material.colorNode as unknown as Node<'color'>;
  material.outputNode = opened ? frontFacing.select(output, vec4(cap(tone), 1)) : null;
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
}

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
    const made = finished(tone, finish);
    tone = made.tone;
    material.roughnessNode = made.roughness;
  }
  // Chalk takes the place of metal when colours carry a meaning.
  const base = mix(tone, look.paint, look.painted);
  material.metalnessNode = mix(float(metalness), float(0.1), look.painted);
  const marked = mix(mix(base, color(FAULT), look.fault.mul(0.7)), color(CHOSEN), look.chosen.mul(0.55));
  material.colorNode = mix(marked, color(CHOSEN), look.hovered.mul(0.2));
  metals.set(key, material);
  if (opened) dress(material);
  return material;
}

/** Pencil-drawing view: outlines are dark, faces nearly clear, so inner parts stay visible. */
export const ghost = (() => {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = mix(color('#6a5b4d'), color(CHOSEN), look.chosen);
  material.opacityNode = rim.pow(2.4).mul(0.8).add(0.07).mul(look.chosen.mul(0.8).add(1));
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
