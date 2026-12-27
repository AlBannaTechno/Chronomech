import { type BufferGeometry, type Color, Group, Mesh, PlaneGeometry, RingGeometry } from 'three/webgpu';
import { gearOutline, pitchRadius, rootRadius, tipRadius } from '../../engine/gear';
import type { GearSpec } from '../engine/machine';
import type { Look } from '../store';
import { solid } from './hardware';
import { gearMetal, ink, motionSmear, xray } from './materials';
import { circle, extrude, spokeWindows } from './solids';

/** Past this many teeth or spokes per frame the eye sees them run backwards, so draw a smear. */
const ALIASING_LIMIT = 0.48;
const EASE = 0.18;

/** What decides the shape of a gear. Two gears with equal shapes share their geometry. */
export type GearShape = Pick<GearSpec, 'teeth' | 'module' | 'pressureAngle' | 'width'> & { bore: number };

interface Geometries {
  teeth: BufferGeometry;
  body: BufferGeometry | null;
  boss: BufferGeometry | null;
  blurCore: BufferGeometry;
  blurTeeth: BufferGeometry;
  blurBody: BufferGeometry | null;
  windows: number;
  markAt: number;
}

const shapes = new Map<string, Geometries>();

/** Lets go of all shapes, together with the graphics that they were made for. */
export function forgetShapes() {
  for (const { windows: _, markAt: __, ...parts } of shapes.values())
    for (const part of Object.values(parts)) part?.dispose();
  shapes.clear();
}

function shapeOf(shape: GearShape): Geometries {
  const key = [shape.teeth, shape.module, shape.width, shape.bore.toFixed(2)].join(' ');
  const known = shapes.get(key);
  if (known) return known;

  const half = shape.width / 2;
  const root = rootRadius(shape);
  const chamfer = Math.min(0.16 * shape.module, half * 0.2);
  // A whisper of backlash, as any real pair needs, so flanks never flicker through each other.
  const outline = gearOutline(shape, 0.04 * shape.module);
  const rimInner = root - Math.min(5, Math.max(2, root * 0.08));
  const hub = shape.bore + Math.max(2.5, shape.bore * 1.6);
  const isWheel = rimInner - hub > 14;
  const windows = root > 90 ? 8 : 6;
  const rim = isWheel ? [circle(rimInner)] : [];
  const web = half * 0.42;
  const cut = () => spokeWindows(hub + 3.5, rimInner - 3, windows, Math.min(8, Math.max(3, root * 0.085)), 0);

  const made: Geometries = {
    teeth: extrude(outline, rim, -half, half, chamfer),
    body: isWheel ? extrude(circle(rimInner + 0.5), cut(), -web, web, 0.5) : null,
    boss: isWheel ? extrude(circle(hub), [], -half * 1.02, half * 1.02, 0.8) : null,
    blurCore: extrude(circle(root), rim, -half, half, chamfer),
    blurTeeth: extrude(circle(tipRadius(shape)), [circle(root)], -half, half, chamfer),
    blurBody: isWheel ? extrude(circle(rimInner), [circle(hub)], -web, web, 0.4) : null,
    windows,
    markAt: isWheel ? rimInner + 1 : (root + shape.bore) / 2,
  };
  shapes.set(key, made);
  return made;
}

export interface GearState {
  /** How far the gear turned since the last frame, radians. */
  moved: number;
  selected: boolean;
  /** How far it steps back while another part is selected, 0 to 1. */
  background: number;
  annotated: boolean;
}

/** One gear as drawn, with its solid, x-ray and motion-smeared looks. */
export class GearModel {
  readonly group = new Group();
  private readonly teeth: Mesh;
  private readonly body: Mesh | null = null;
  private readonly smearTeeth = new Group();
  private readonly smearBody: Mesh | null = null;
  private readonly windows: number;
  private readonly metal;
  private readonly ghost;
  private readonly line;

  constructor(
    private readonly shape: GearShape,
    finish: GearSpec['finish'],
    tint: Color,
  ) {
    const g = shapeOf(shape);
    this.windows = g.windows;
    this.metal = gearMetal(finish);
    this.ghost = xray(tint);
    this.line = ink(tint);
    const smear = motionSmear(finish);

    this.teeth = solid(g.teeth, this.metal.material);
    this.smearTeeth.add(solid(g.blurCore, this.metal.material), new Mesh(g.blurTeeth, smear));
    this.smearTeeth.visible = false;
    this.group.add(this.teeth, this.smearTeeth);
    if (g.body && g.boss && g.blurBody) {
      this.body = solid(g.body, this.metal.material);
      this.body.add(solid(g.boss, this.metal.material));
      this.smearBody = new Mesh(g.blurBody, smear);
      this.smearBody.visible = false;
      this.group.add(this.body, this.smearBody);
    }

    const rp = pitchRadius(shape);
    const pitchLine = new Mesh(new RingGeometry(rp - 0.32, rp + 0.32, 192), this.line.material);
    // One mark on each gear, so its rotation is easy to follow.
    const mark = new Mesh(new PlaneGeometry(Math.min(6, rp * 0.2), 0.9), this.line.material);
    mark.position.x = g.markAt;
    for (const m of [pitchLine, mark]) {
      m.position.z = shape.width / 2 + 0.3;
      this.group.add(m);
    }
  }

  setLook(look: Look) {
    const material = look === 'xray' ? this.ghost.material : this.metal.material;
    this.teeth.material = material;
    this.body?.traverse((o) => {
      (o as Mesh).material = material;
    });
  }

  update({ moved, selected, background, annotated }: GearState) {
    this.metal.fade.value += (background - this.metal.fade.value) * EASE;
    this.ghost.strength.value = selected ? 1.5 : background ? 0.35 : 1;
    this.line.opacity.value = selected ? 1 : !annotated ? 0 : background ? 0.25 : 0.9;

    const turns = moved / (2 * Math.PI);
    const blurTeeth = turns * this.shape.teeth > ALIASING_LIMIT;
    const blurBody = turns * this.windows > ALIASING_LIMIT;
    this.teeth.visible = !blurTeeth;
    this.smearTeeth.visible = blurTeeth;
    if (this.body && this.smearBody) {
      this.body.visible = !blurBody;
      this.smearBody.visible = blurBody;
    }
  }
}
