import {
  abs,
  atan,
  cameraPosition,
  color,
  float,
  fract,
  length,
  mix,
  mx_noise_float,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  uniform,
  uv,
  vec2,
} from 'three/tsl';
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  SpriteNodeMaterial,
} from 'three/webgpu';
import type { GearFinish } from '../engine/machine';
import { falloff } from './shaderMath';

const FINISHES: Record<GearFinish, { color: string; roughness: number }> = {
  steel: { color: '#d9dfe3', roughness: 0.16 },
  titanium: { color: '#a9b5be', roughness: 0.27 },
  gold: { color: '#dba46f', roughness: 0.24 },
  graphite: { color: '#69737c', roughness: 0.25 },
};

const toCamera = cameraPosition.sub(positionWorld).normalize();
const rim = float(1).sub(abs(normalWorld.dot(toCamera)));

/** Lathe-turned metal: fine rings vary the roughness, so highlights break up as the gear spins. */
export function turnedMetal(finish: GearFinish) {
  const { color: base, roughness } = FINISHES[finish];
  const material = new MeshPhysicalNodeMaterial({ color: base, metalness: 1 });
  const radius = length(positionLocal.xy);
  const rings = mx_noise_float(vec2(radius.mul(0.9), positionLocal.z.mul(0.2)));
  material.roughnessNode = rings.mul(0.05).add(roughness);

  const highlight = uniform(0);
  const tint = uniform(new Color());
  material.emissiveNode = tint.mul(rim.pow(2.2)).mul(highlight);
  return { material, highlight, tint };
}

export function plainMetal(hex: string, roughness: number, metalness = 1) {
  return new MeshPhysicalNodeMaterial({ color: hex, roughness, metalness });
}

/** Clear plate that is nearly invisible face-on and lights up along its edges. */
export function sapphire() {
  const material = new MeshPhysicalNodeMaterial({
    color: '#cfeefa',
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    transparent: true,
    depthWrite: false,
  });
  material.opacityNode = rim.pow(1.6).mul(0.6).add(0.07);
  return material;
}

/** Glowing edges and drifting scan lines. Drawn additively, so parts show through each other. */
export function hologram(tint: Color) {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  const lines = smoothstep(0.35, 0.5, abs(fract(positionWorld.y.mul(26)).sub(0.5)));
  const strength = uniform(1);
  material.colorNode = uniform(tint)
    .mul(rim.pow(2.5).mul(0.55).add(lines.mul(0.05)).add(0.022))
    .mul(strength);
  return { material, strength };
}

/** Flat ring with one dash per tooth, laid along the pitch circle. */
export function pitchRing(teeth: number, tint: Color) {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  const strength = uniform(0);
  const turn = atan(positionLocal.y, positionLocal.x).mul(teeth / (2 * Math.PI));
  const dash = smoothstep(0.16, 0.22, abs(fract(turn).sub(0.5)));
  material.colorNode = uniform(tint)
    .mul(mix(0.25, 1.6, dash))
    .mul(strength);
  return { material, strength };
}

/** Thin bar of light that fades out towards both ends. */
export function beamLine(tint: Color) {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  material.colorNode = uniform(tint)
    .mul(falloff(0, 0.5, abs(uv().x.sub(0.5))))
    .mul(0.9);
  return { material };
}

/** Soft round glow that always faces the viewer. */
export function glow(tint: Color) {
  const material = new SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const strength = uniform(0);
  const d = length(uv().sub(0.5)).mul(2);
  const core = falloff(0, 0.22, d).mul(5);
  const halo = float(1).sub(d).clamp(0, 1).pow(3).mul(0.7);
  material.colorNode = mix(uniform(tint), color('#ffffff'), falloff(0, 0.25, d))
    .mul(core.add(halo))
    .mul(strength);
  return { material, strength };
}

/** Matt surface that glows evenly, for coils, brake discs and light guides. */
export function emitter(base: string, tint: Color, roughness = 0.4, metalness = 0.6) {
  const material = new MeshPhysicalNodeMaterial({ color: base, roughness, metalness });
  const strength = uniform(0);
  // Unlit faces keep some shape because the glow is weaker where they turn away.
  material.emissiveNode = uniform(tint).mul(strength).mul(rim.oneMinus().mul(0.75).add(0.25));
  return { material, strength };
}

/** Smear left by teeth or spokes that move too fast to draw one by one. */
export function motionSmear(finish: GearFinish) {
  return new MeshPhysicalNodeMaterial({
    color: FINISHES[finish].color,
    metalness: 1,
    roughness: 0.35,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: DoubleSide,
  });
}
