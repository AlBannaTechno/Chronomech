import {
  abs,
  cameraPosition,
  color,
  float,
  fract,
  mix,
  normalLocal,
  normalWorld,
  positionLocal,
  positionWorld,
  uniform,
} from 'three/tsl';
import { type Color, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, type Node } from 'three/webgpu';

const FAULT = '#b0472a';
const CHOSEN = '#0f7a83';

const toCamera = cameraPosition.sub(positionWorld).normalize();
const rim = float(1).sub(abs(normalWorld.dot(toCamera)));

/** Machined and anodised metals: satin, never mirror-like. */
function satin(hex: string, roughness: number, metalness: number) {
  const material = new MeshPhysicalNodeMaterial({ roughness, metalness });
  material.colorNode = color(hex);
  return material;
}

/** Metal of a single part, which turns red when it is at fault and petrol when it is chosen. */
export function partMetal(hex: string, roughness: number, metalness = 1, striped = false) {
  const fault = uniform(0);
  const chosen = uniform(0);
  const material = satin(hex, roughness, metalness);
  let tone = material.colorNode as Node<'color'>;
  if (striped) {
    // Broad parallel strokes, as a finishing wheel leaves them on the bridges of a movement.
    const stroke = fract(positionLocal.x.mul(0.82).add(positionLocal.y.mul(0.57)).div(11));
    const face = abs(normalLocal.z).greaterThan(0.9).select(stroke, float(0.5));
    tone = mix(tone, color('#ffffff'), face.mul(0.09)) as unknown as Node<'color'>;
    material.roughnessNode = mix(float(0.36), float(0.5), face);
  }
  material.colorNode = mix(mix(tone, color(FAULT), fault.mul(0.7)), color(CHOSEN), chosen.mul(0.55));
  return { material, fault, chosen };
}

const frameMetals = new Map<string, MeshPhysicalNodeMaterial>();

/** Shared by every part of the same finish, so rebuilding a machine compiles nothing new. */
export function frameMetal(hex: string, roughness: number, metalness = 0.9) {
  const key = `${hex} ${roughness} ${metalness}`;
  const material = frameMetals.get(key) ?? satin(hex, roughness, metalness);
  frameMetals.set(key, material);
  return material;
}

/** Pencil-drawing view: outlines are dark, faces nearly clear, so inner parts stay visible. */
export function xray(tint: Color) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const strength = uniform(1);
  const hue = uniform(tint.clone());
  material.colorNode = hue;
  material.opacityNode = rim.pow(2.4).mul(0.8).add(0.07).mul(strength);
  return { material, strength, tint: hue };
}
