import {
  abs,
  atan,
  color,
  fract,
  length,
  mix,
  mx_noise_float,
  positionWorld,
  reflector,
  smoothstep,
  vec3,
} from 'three/tsl';
import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  type Node,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type WebGPURenderer,
} from 'three/webgpu';
import { falloff } from './shaderMath';

export const FLOOR_Y = -1.55;
const BACKGROUND = '#07090c';

/** Softboxes in a dark room. Metal has no look of its own; it only shows what surrounds it. */
function lightRoom() {
  const room = new Scene();
  room.add(
    new Mesh(new BoxGeometry(40, 24, 40), new MeshBasicMaterial({ color: '#141b21', side: BackSide })),
  );
  const box = (hex: string, power: number, size: [number, number], at: [number, number, number]) => {
    const material = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(power) });
    const panel = new Mesh(new BoxGeometry(size[0], size[1], 0.1), material);
    panel.position.set(...at);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };
  box('#eaf4ff', 11, [16, 3], [-4, 11, 6]);
  box('#dcecff', 7, [2.2, 15], [-15, 2, 7]);
  box('#fff0e0', 5, [1.2, 13], [15, 3, 4]);
  box('#bcd8ee', 3, [9, 1], [5, -3, 17]);
  box('#ffffff', 5, [22, 0.7], [0, 7, -14]);
  box('#9fc3d8', 2, [16, 10], [-9, 4, 15]);
  box('#dfe9ef', 2.4, [10, 7], [13, 7, 10]);
  return room;
}

export function buildStudio(scene: Scene, renderer: WebGPURenderer) {
  scene.background = new Color(BACKGROUND);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(lightRoom(), 0.015).texture;
  scene.environmentIntensity = 1.25;
  pmrem.dispose();

  const key = new DirectionalLight('#f3f8ff', 2.2);
  key.position.set(-3.2, 5.5, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3, bottom: -3, near: 1, far: 14 });
  key.shadow.normalBias = 0.01;
  scene.add(key);

  const edge = new DirectionalLight('#9fdcff', 1.1);
  edge.position.set(4, 3, -5);
  scene.add(edge);

  const group = new Group();
  group.add(backdrop(), floor());
  scene.add(group);
}

/** Large dome with a faint pool of light behind the machine, so silhouettes read. */
function backdrop() {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  const p = positionWorld;
  const pool = falloff(0, 26, length(p.sub(vec3(3, 1, -21))));
  material.colorNode = mix(color(BACKGROUND), color('#2b4350'), pool.pow(1.6));
  return new Mesh(new SphereGeometry(24, 48, 24), material);
}

/** Dark polished turntable, engraved with a degree scale around the machine. */
function floor() {
  const material = new MeshBasicNodeMaterial({ transparent: true });
  const mirror = reflector({ resolutionScale: 0.5 });
  mirror.target.rotateX(-Math.PI / 2);
  mirror.target.position.y = FLOOR_Y;

  const p = positionWorld;
  const r = length(p.xz);
  const grain = mx_noise_float(p.mul(vec3(60, 1, 60))).mul(0.0035);
  mirror.uvNode = (mirror.uvNode as Node<'vec2'>).add(grain);

  const line = (at: number, width: number) => falloff(width * 0.4, width, abs(r.sub(at)));
  const degrees = atan(p.z, p.x).mul(180 / Math.PI);
  // Widths are in degrees, scaled so that ticks keep an even thickness.
  const tick = (every: number, width: number) => {
    const offset = abs(fract(degrees.div(every).add(0.5)).sub(0.5)).mul(every);
    return falloff(width * 0.5, width, offset);
  };
  const band = (from: number, to: number) =>
    smoothstep(from, from + 0.006, r).mul(falloff(to, to + 0.006, r));
  const engraving = line(2.95, 0.008)
    .add(tick(2, 0.24).mul(band(2.98, 3.05)).mul(0.7))
    .add(tick(10, 0.3).mul(band(2.98, 3.14)))
    .add(line(3.9, 0.006).mul(0.5))
    .clamp(0, 1);

  const fade = falloff(2, 7.5, r);
  const base = mix(color(BACKGROUND), color('#10171b'), fade);
  material.colorNode = base
    .add(mirror.rgb.mul(0.42).mul(fade))
    .add(color('#7fa6b8').mul(engraving).mul(0.32));
  material.opacityNode = falloff(3.2, 7.5, r);

  const disc = new Mesh(new CircleGeometry(9, 96), material);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = FLOOR_Y;
  const group = new Group();
  group.add(disc, mirror.target);
  return group;
}
