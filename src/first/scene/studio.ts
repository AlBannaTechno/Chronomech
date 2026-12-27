import { color, length, mix, screenUV, smoothstep, vec2 } from 'three/tsl';
import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowNodeMaterial,
  type WebGPURenderer,
} from 'three/webgpu';
import type { Vec2 } from '../../engine/gear';
import { frameMetal } from './materials';
import { circle, extrude } from './solids';

const PLINTH_HEIGHT = 0.07;
const GROUND_Y = -1.62;
/** Top of the plinth, where the machine stands. */
export const FLOOR_Y = GROUND_Y + PLINTH_HEIGHT;

/** A daylit room with warm walls and one broad window overhead. No small bright lamps, so no glints. */
function daylightRoom() {
  const room = new Scene();
  room.add(
    new Mesh(new BoxGeometry(30, 20, 30), new MeshBasicMaterial({ color: '#8f877d', side: BackSide })),
  );
  const panel = (hex: string, power: number, size: [number, number], at: [number, number, number]) => {
    const material = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(power) });
    const mesh = new Mesh(new BoxGeometry(size[0], size[1], 0.1), material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel('#fffcf7', 5.2, [20, 14], [-3, 9.5, 3]);
  panel('#fbf6ee', 3, [12, 14], [-14, 1, 4]);
  panel('#f6eee3', 1.7, [26, 13], [-2, 3, 14.5]);
  panel('#6b6259', 0.5, [10, 16], [14, 0, 2]);
  panel('#8a7f73', 0.7, [30, 6], [0, -8, 0]);
  return room;
}

export interface Studio {
  /** Sizes plinth and shadows for a machine, given its width and depth in world units. */
  fit: (width: number, height: number, round: boolean) => void;
  /** Draws the shadows again with the next picture. Without this they stay as they are. */
  shade: () => void;
}

export function buildStudio(scene: Scene, renderer: WebGPURenderer): Studio {
  const spread = length(screenUV.sub(vec2(0.5, 0.42)).mul(vec2(1.15, 1)));
  scene.backgroundNode = mix(color('#ede5da'), color('#cdbca6'), smoothstep(0.1, 0.85, spread));

  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(daylightRoom(), 0.035).texture;
  pmrem.dispose();

  const sun = new DirectionalLight('#fff8ef', 1.8);
  sun.position.set(-3.4, 6.5, 4.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.012;
  sun.shadow.autoUpdate = false;
  scene.add(sun);

  // The ground only catches shadow, so the backdrop runs on without a horizon.
  const ground = new Mesh(
    new PlaneGeometry(30, 30),
    new ShadowNodeMaterial({ color: '#5b4330', transparent: true, opacity: 0.3 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  scene.add(ground);

  let slab: Mesh | null = null;
  return {
    fit(width, height, round) {
      if (slab) {
        slab.removeFromParent();
        slab.geometry.dispose();
      }
      slab = round ? drum(Math.max(1.25, width * 0.36)) : plinth(Math.max(1.2, width * 0.55));
      scene.add(slab);

      const reach = Math.max(1, width / 4.5, height / 2.8);
      sun.position.set(-3.4, 6.5, 4.6).multiplyScalar(reach);
      const box = { left: -3.8, right: 3.8, top: 3.4, bottom: -3.4, near: 1, far: 17 };
      for (const [side, value] of Object.entries(box))
        Object.assign(sun.shadow.camera, { [side]: value * reach });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.needsUpdate = true;
    },
    shade() {
      sun.shadow.needsUpdate = true;
    },
  };
}

/** Low round stand, for things that are taller than they are wide. */
function drum(radius: number) {
  const outline = circle(radius, 220);
  return standing(new Mesh(extrude(outline, [], 0, PLINTH_HEIGHT, 0.014), frameMetal('#b5aa9b', 0.85, 0)));
}

function plinth(half: number) {
  const outline = Array.from({ length: 160 }, (_, i): Vec2 => {
    const a = (i / 160) * Math.PI * 2;
    const round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.16;
    return [half * round(Math.cos(a)), 0.95 * round(Math.sin(a))];
  });
  const slab = new Mesh(extrude(outline, [], 0, PLINTH_HEIGHT, 0.012), frameMetal('#b5aa9b', 0.85, 0));
  slab.position.z = 0.15;
  return standing(slab);
}

function standing(slab: Mesh) {
  slab.rotation.x = -Math.PI / 2;
  slab.position.y = GROUND_Y;
  slab.receiveShadow = true;
  slab.castShadow = true;
  return slab;
}
