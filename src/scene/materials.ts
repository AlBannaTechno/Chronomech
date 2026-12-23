import { abs, cameraPosition, color, float, mix, normalWorld, positionWorld, uniform } from 'three/tsl';
import {
  type Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  type Node,
} from 'three/webgpu';
import type { GearFinish } from '../engine/machine';

/** Machined and anodised metals: satin, never mirror-like. */
const FINISHES: Record<GearFinish, { color: string; roughness: number }> = {
  steel: { color: '#c2beb8', roughness: 0.3 },
  titanium: { color: '#aaa59d', roughness: 0.36 },
  bronze: { color: '#d6ae88', roughness: 0.32 },
  umber: { color: '#a4968a', roughness: 0.36 },
};

/** What parts fade towards when another part is in focus. */
const PAPER = '#e2d7c8';
const FAULT = '#b0472a';

/** 0 when nothing is selected, 1 when the frame should step back behind a selected part. */
export const frameFade = uniform(0);

const toCamera = cameraPosition.sub(positionWorld).normalize();
const rim = float(1).sub(abs(normalWorld.dot(toCamera)));

function satin(hex: string, roughness: number, metalness: number, fade: Node<'float'>) {
  const material = new MeshPhysicalNodeMaterial({ roughness });
  material.colorNode = mix(color(hex), color(PAPER), fade.mul(0.8));
  material.metalnessNode = float(metalness).mul(fade.oneMinus());
  return material;
}

/** Gear metal that can step back, or blush when the part is at fault. */
export function gearMetal(finish: GearFinish) {
  const { color: hex, roughness } = FINISHES[finish];
  const fade = uniform(0);
  const fault = uniform(0);
  const material = satin(hex, roughness, 1, fade);
  material.colorNode = mix(material.colorNode as Node<'color'>, color(FAULT), fault.mul(0.7));
  return { material, fade, fault };
}

const frameMetals = new Map<string, MeshPhysicalNodeMaterial>();

/** Shared by every part of the same finish, so rebuilding a machine compiles nothing new. */
export function frameMetal(hex: string, roughness: number, metalness = 0.9) {
  const key = `${hex} ${roughness} ${metalness}`;
  const material = frameMetals.get(key) ?? satin(hex, roughness, metalness, frameFade);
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

/** Flat drafting ink for lines laid over the parts. */
export function ink(tint: Color, onTop = false) {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: !onTop,
    side: DoubleSide,
  });
  const opacity = uniform(1);
  const hue = uniform(tint.clone());
  material.colorNode = hue;
  material.opacityNode = opacity;
  return { material, opacity, tint: hue };
}

/** Smear left by teeth or spokes that move too fast to draw one by one. */
export function motionSmear(finish: GearFinish) {
  const { color: hex, roughness } = FINISHES[finish];
  return new MeshPhysicalNodeMaterial({
    color: hex,
    metalness: 0.5,
    roughness,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
}
