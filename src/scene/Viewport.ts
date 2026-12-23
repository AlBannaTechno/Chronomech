import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import {
  ClippingGroup,
  Color,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RenderPipeline,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import { addGearAt, blocked, type Spot, spotFor } from '../engine/build';
import { Clockwork } from '../engine/clockwork';
import { Drivetrain } from '../engine/drivetrain';
import { dragGroup, finishFor, moveShafts, snap } from '../engine/edit';
import { STANDARD_PRESSURE_ANGLE, tipRadius } from '../engine/gear';
import { type Machine, partsOf } from '../engine/machine';
import { meshPhase } from '../engine/meshing';
import { placePart } from '../state/build';
import { type CameraPreset, type Look, useStore } from '../state/store';
import { analyse } from '../state/useTrain';
import { ClockView } from './ClockView';
import { GearModel } from './GearModel';
import { MachineView, PartsBin } from './MachineView';
import { setSectioned } from './materials';
import { tick } from './sound';
import { buildStudio, FLOOR_Y, type Studio } from './studio';
import { MM, type View } from './View';

const PHYSICS_STEP = 1 / 240;
const TELEMETRY_INTERVAL = 0.1;
const VIEWS: Record<CameraPreset, Vector3> = {
  overview: new Vector3(-0.46, 0.2, 1),
  front: new Vector3(0, 0.03, 1),
  side: new Vector3(-1, 0.16, 0.22),
  back: new Vector3(0.4, 0.14, -1),
};
/** Camera distance for a machine of `VIEW_SIZE`; others scale from it. */
const VIEW_DISTANCE = 8.2;
const VIEW_SIZE = { width: 450, height: 270 };
/** Share of that size below which a gearbox is not framed any closer. */
const SMALLEST_BENCH = 0.8;
/** A clock is read from the front, so its first view is turned less. */
const CLOCK_OVERVIEW = new Vector3(-0.42, 0.1, 1);
/** Turntable speed, in OrbitControls units: 1 is one turn a minute. */
const TURNTABLE_SPEED = 0.45;
/** Stillness after a touch before the turntable starts again, seconds. */
const TURNTABLE_REST = 6;
/** How far apart the parts of a newly opened machine start before they come together. */
const ENTRANCE = 1.15;
/** How close a dragged gear has to come before it snaps into mesh, in mm at the default distance. */
const SNAP_REACH = 16;
/** Width over height that a machine needs at the default distance. */
const FULL_ASPECT = 1.3;
const WARM_UP = 3;
const MIN_PIXEL_RATIO = 0.75;

interface Drag {
  part: string;
  /** Shaft under the pointer, and everything that moves with it. */
  shaftId: string;
  shafts: Set<string>;
  /** Pointer position on the plane of the gear when the drag began, mm. */
  from: Vector3;
  dx: number;
  dy: number;
  active: boolean;
}

export interface ViewportOptions {
  forceWebGL: boolean;
  onDeviceLost: () => void;
  /** Holds one element per part, marked with `data-part`, to be kept over that part. */
  markers: HTMLElement;
  /** Covers the part of the picture that no panel lies over. The machine is centred in it. */
  clear: HTMLElement;
}

/** Owns the canvas: runs the simulation clock, draws the machine and handles the camera. */
export class Viewport {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly cutter = new ClippingGroup();
  private readonly cut = new Plane(new Vector3(0, 0, -1), 100);
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 60);
  private readonly controls: OrbitControls;
  private pipeline: RenderPipeline | null = null;
  private readonly bin = new PartsBin();
  private train: Drivetrain;
  private view: View;
  private clockwork: Clockwork | null = null;
  private machine: Machine;
  private look: Look;
  private studio: Studio | null = null;
  private faults: ReadonlySet<string> = new Set();
  private drag: Drag | null = null;
  private ghost: { key: string; model: GearModel } | null = null;
  private readonly raycaster = new Raycaster();
  private viewScale = 1;
  private readonly resizer = new ResizeObserver(() => this.resize());
  private readonly cleanup = new AbortController();

  private lastTime = 0;
  private angle = 0;
  private physicsDebt = 0;
  private sinceTelemetry = 0;
  private explode = 0;
  private entering = false;
  /** Seconds until the turntable may move again. */
  private rest = 0;
  /** Frames drawn so far. */
  private warmth = 0;
  private selected: string | null = null;
  private released = 0;
  private windUp = useStore.getState().windUp;
  private setHands = useStore.getState().setHands;
  private flight: {
    from: Vector3;
    to: Vector3;
    targetFrom: Vector3;
    targetTo: Vector3;
    t: number;
    seconds: number;
  } | null = null;
  private cameraRequest = useStore.getState().camera;

  private readonly anchorPoint = new Vector3();
  private fitted = 0;
  private watched: { part: string | null; depth: number } = { part: null, depth: 0 };
  private readonly shift = new Vector2();

  private pixelRatio = Math.min(window.devicePixelRatio, 2);
  private frameTime = 1 / 60;
  private sinceQualityCheck = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly options: ViewportOptions,
  ) {
    const state = useStore.getState();
    this.machine = state.machine;
    this.look = state.look;
    this.train = new Drivetrain(this.machine);
    this.view = this.buildView();
    this.renderer = new WebGPURenderer({
      antialias: true,
      powerPreference: 'high-performance',
      forceWebGL: options.forceWebGL,
    });
    this.renderer.onDeviceLost = () => {
      if (!this.cleanup.signal.aborted) options.onDeviceLost();
    };
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.settle();
    this.controls.target.copy(this.centre());
    this.controls.autoRotateSpeed = TURNTABLE_SPEED;
    this.controls.addEventListener('start', () => {
      this.flight = null;
      this.rest = TURNTABLE_REST;
    });
    this.camera.position.copy(this.presetPosition('overview'));
    this.enter();
  }

  private buildView(): View {
    const before = this.clockwork;
    if (!this.machine.clock) {
      this.clockwork = null;
      return new MachineView(this.train, this.bin, this.look);
    }
    this.clockwork = new Clockwork(this.train);
    if (before) this.clockwork.adopt(before);
    else this.clockwork.setTime(localTime());
    return new ClockView(this.train, this.clockwork, this.bin, this.look);
  }

  /** Lets the parts of a machine come together as it is opened. */
  private enter() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.explode = ENTRANCE;
    this.entering = true;
  }

  /** Resolves once the first frame is on screen. */
  async start(): Promise<void> {
    await this.renderer.init();
    if (this.cleanup.signal.aborted) return;
    this.host.appendChild(this.renderer.domElement);
    this.studio = buildStudio(this.scene, this.renderer);
    this.studio.fit(this.view.size.width * MM, this.view.size.height * MM, this.view.round);
    this.cutter.clipShadows = true;
    this.cutter.enabled = false;
    this.cutter.clippingPlanes = [this.cut];
    this.cutter.add(this.view.root);
    this.scene.add(this.cutter);
    this.pipeline = this.buildPipeline();
    this.resizer.observe(this.host);
    this.resizer.observe(this.options.clear);
    this.resize();
    this.listen();
    await new Promise<void>((resolve) => {
      this.renderer.setAnimationLoop((time) => {
        this.frame(time / 1000);
        resolve();
      });
    });
  }

  dispose() {
    this.cleanup.abort();
    this.resizer.disconnect();
    this.controls.dispose();
    this.renderer.domElement.remove();
    if (this.pipeline) {
      this.renderer.setAnimationLoop(null);
      this.pipeline.dispose();
      this.renderer.dispose();
    }
  }

  private buildPipeline() {
    // A first pass finds depth and normals, from which corners and crevices get their soft shade.
    const shapes = pass(this.scene, this.camera);
    shapes.transparent = false;
    shapes.setMRT(mrt({ output: normalView }));
    const shade = ao(shapes.getTextureNode('depth'), shapes.getTextureNode(), this.camera);
    shade.resolutionScale = 0.5;
    shade.radius.value = 0.32;

    const image = pass(this.scene, this.camera, { samples: 4 });
    image.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = image;
    return pipeline;
  }

  /** Works out faults and viewing distance, and puts the machine on its plinth. */
  private settle() {
    this.faults = new Set(
      analyse(this.machine)
        .issues.filter((i) => i.level === 'error')
        .flatMap((i) => i.parts),
    );
    // What stands on a round plinth is seen alone, and may fill more of the picture.
    const closer = this.view.round ? 0.72 : 0.92;
    const width = this.view.size.width * closer;
    const height = this.view.size.height * closer;
    // A gearbox that has just been started needs room around it for what is still to come.
    const least = this.view.round ? 0 : SMALLEST_BENCH;
    const size = Math.max(width / VIEW_SIZE.width, height / VIEW_SIZE.height, least);
    // Small machines are about as deep as large ones, so the camera closes in on them less.
    this.viewScale = Math.max(size, 0.3 + 0.7 * size);
    this.controls.minDistance = 1.6 * Math.min(1, this.viewScale);
    this.controls.maxDistance = 16 * Math.max(1, this.viewScale);
    this.view.root.position.set(this.view.home.x, this.view.home.y, 0);
  }

  private setMachine(machine: Machine) {
    const before = { speed: this.train.speed, scale: this.viewScale };
    // Asking for the overview along with a new machine is how the store opens another one.
    const opened = useStore.getState().camera !== this.cameraRequest;
    if (opened) this.clockwork = null;
    this.machine = machine;
    this.train = new Drivetrain(machine);
    this.train.speed = before.speed;
    this.view.dispose();
    this.view = this.buildView();
    this.cutter.add(this.view.root);
    this.settle();
    this.studio?.fit(this.view.size.width * MM, this.view.size.height * MM, this.view.round);
    if (opened) this.enter();

    const change = this.viewScale / before.scale;
    if (!opened && Math.abs(change - 1) > 0.02) {
      const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(change);
      this.glideTo(this.centre().add(offset), 0.5);
    }
  }

  /** How much further back the camera stands so the machine fits between the panels. */
  private fit(): number {
    const { clientWidth: width, clientHeight: height } = this.options.clear;
    if (width === 0 || height === 0) return 1;
    return (this.host.clientHeight / height) * Math.max(1, FULL_ASPECT / (width / height));
  }

  /** What the camera looks at. Moves forward as the layers separate. */
  private centre(): Vector3 {
    const middle = FLOOR_Y + (this.view.size.height / 2 + 20) * MM;
    return new Vector3(0, middle - 0.14 * this.viewScale, this.view.middle(this.explode));
  }

  private presetPosition(preset: CameraPreset): Vector3 {
    // Step back on narrow windows, so the whole machine still fits.
    const spread = 1 + 0.22 * useStore.getState().explode;
    const distance = VIEW_DISTANCE * this.viewScale * spread * this.fit();
    const direction = preset === 'overview' && this.machine.clock ? CLOCK_OVERVIEW : VIEWS[preset];
    return direction.clone().normalize().multiplyScalar(distance).add(this.centre());
  }

  private flyTo(preset: CameraPreset) {
    this.glideTo(this.presetPosition(preset), 1.1);
  }

  /** Moves in on a part, or back out to the whole machine, without turning around it. */
  private focusOn(part: string | null) {
    const heading = this.camera.position.clone().sub(this.controls.target).normalize();
    if (!part) {
      const distance = this.presetPosition('overview').distanceTo(this.centre());
      this.glideTo(this.centre().addScaledVector(heading, distance), 1);
      return;
    }
    const middle = new Vector3();
    const radius = this.view.focus(part, middle);
    const distance = Math.max(this.controls.minDistance * 1.3, (radius * 2.1 + 1.1) * 2.05 * this.fit());
    this.glideTo(middle.clone().addScaledVector(heading, distance), 1, middle);
  }

  private glideTo(to: Vector3, seconds: number, target = this.centre()) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(to);
      this.controls.target.copy(target);
      return;
    }
    this.flight = {
      from: this.camera.position.clone(),
      to,
      targetFrom: this.controls.target.clone(),
      targetTo: target,
      t: 0,
      seconds,
    };
  }

  /** Shows where a part from the tray would go, and says so. */
  private preview() {
    const { carry, machine, set, mode } = useStore.getState();
    const spot =
      mode === 'design' && carry?.over && carry.item.teeth ? this.gearSpot(carry.item.teeth, carry) : null;
    if (!spot || !carry?.item.teeth) {
      this.ghost?.model.group.removeFromParent();
      this.ghost = null;
    } else {
      const { teeth } = carry.item;
      const key = `${teeth} ${spot.module}`;
      if (this.ghost?.key !== key) {
        this.ghost?.model.group.removeFromParent();
        const shape = {
          teeth,
          module: spot.module,
          pressureAngle: STANDARD_PRESSURE_ANGLE,
          width: 10,
          bore: 3,
        };
        this.ghost = { key, model: new GearModel(shape, finishFor(teeth), new Color('#0f7a83')) };
      }
      const { model } = this.ghost;
      model.group.position.set(spot.x, spot.y, this.view.layerDepth(spot.layer, this.explode) / MM);
      model.group.rotation.z = this.meshAngle(spot, teeth);
      this.view.root.add(model.group);
      model.update({
        moved: 0,
        selected: true,
        background: 0,
        annotated: true,
        fault: blocked(machine, teeth, spot),
      });
    }
    const label = this.carryHint(spot);
    if (carry && carry.hint !== label) set({ carry: { ...carry, hint: label } });
  }

  /** Turns the previewed gear so that its teeth fall into the gaps of the gear it would mesh with. */
  private meshAngle(spot: Spot, teeth: number): number {
    if (spot.on !== 'mesh') return 0;
    const mate = this.machine.gears.find((g) => g.id === spot.gearId);
    if (!mate) return 0;
    const node = this.train.shaft(mate.shaftId);
    const turned = this.clockwork ? this.clockwork.turned : this.angle;
    const direction = Math.atan2(spot.y - node.spec.y, spot.x - node.spec.x);
    return meshPhase(mate, node.phase + turned * node.ratio, { ...mate, teeth }, direction);
  }

  private carryHint(spot: Spot | null): string {
    const { carry, machine } = useStore.getState();
    if (!carry) return '';
    const nameOf = (id: string) => partsOf(machine).find((p) => p.id === id)?.label ?? id;
    if (!carry.over) return 'Drop it on the model';
    if (!carry.item.teeth) {
      const gear = this.gearUnder(carry);
      return gear ? `Goes on the shaft of ${gear.label}` : 'Hold it over a gear';
    }
    if (!spot) return '';
    if (spot.on === 'mesh')
      return `${blocked(machine, carry.item.teeth, spot) ? 'Tight here, but meshes' : 'Meshes'} with ${nameOf(spot.gearId)}`;
    if (spot.on === 'shaft') {
      const on = machine.gears.find((g) => g.shaftId === spot.shaftId);
      return `On the same shaft as ${on ? on.label : 'this one'}`;
    }
    return 'Stands on its own';
  }

  /** The ray through a point of the window, met with a layer. In machine millimetres. */
  private onLayer(at: { x: number; y: number }, layer: number): { x: number; y: number } {
    const box = this.renderer.domElement.getBoundingClientRect();
    const pointer = new Vector2(
      ((at.x - box.left) / box.width) * 2 - 1,
      1 - ((at.y - box.top) / box.height) * 2,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const plane = new Plane(new Vector3(0, 0, 1), -this.view.layerDepth(layer, this.explode));
    const hit = this.raycaster.ray.intersectPlane(plane, new Vector3());
    return hit ? this.view.root.worldToLocal(hit) : { x: 0, y: 0 };
  }

  private gearSpot(teeth: number, at: { x: number; y: number }): Spot {
    return spotFor(
      this.machine,
      teeth,
      (layer) => this.onLayer(at, layer),
      SNAP_REACH * 1.5 * this.viewScale,
    );
  }

  /** The gear whose shaft is nearest to a point that lies on or close to it. */
  private gearUnder(at: { x: number; y: number }) {
    const near = this.machine.gears
      .filter((g) => !g.motion)
      .map((gear) => {
        const s = this.train.shaft(gear.shaftId).spec;
        const p = this.onLayer(at, gear.layer);
        return { gear, share: Math.hypot(p.x - s.x, p.y - s.y) / (tipRadius(gear) + 12) };
      })
      .sort((a, b) => a.share - b.share)[0];
    return near && near.share < 1.1 ? near.gear : null;
  }

  /** Puts a part from the tray where it was let go. */
  private drop() {
    const { carry, machine, edit, set } = useStore.getState();
    if (!carry) return;
    const { item, over, moved } = carry;
    set({ carry: null });
    if (!over || !moved) return;
    if (item.teeth) {
      const made = addGearAt(machine, item.teeth, this.gearSpot(item.teeth, carry));
      edit(made.machine, made.id);
      return;
    }
    const gear = this.gearUnder(carry);
    if (gear) placePart(item, gear.shaftId);
  }

  private updateCamera(dt: number) {
    const request = useStore.getState().camera;
    if (request !== this.cameraRequest) {
      this.cameraRequest = request;
      this.flyTo(request.preset);
    }
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const eased = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.camera.position.lerpVectors(f.from, f.to, eased);
      this.controls.target.lerpVectors(f.targetFrom, f.targetTo, eased);
      if (f.t === 1) this.flight = null;
    }
    const { turntable, mode, selected, tour } = useStore.getState();
    // As the layers move apart, what is being looked at moves too.
    const depth = selected && mode === 'run' ? this.view.depthOf(selected) : this.view.middle(this.explode);
    const watched = mode === 'run' ? selected : null;
    if (watched === this.watched.part) {
      const moved = depth - this.watched.depth;
      this.camera.position.z += moved;
      this.controls.target.z += moved;
      if (this.flight)
        for (const v of [this.flight.from, this.flight.to, this.flight.targetFrom, this.flight.targetTo])
          v.z += moved;
    }
    this.watched = { part: watched, depth };
    this.rest = Math.max(0, this.rest - dt);
    this.controls.autoRotate =
      turntable &&
      mode === 'run' &&
      !selected &&
      tour === null &&
      !this.flight &&
      !this.entering &&
      this.rest === 0;
    this.controls.update(dt);
    this.camera.position.y = Math.max(this.camera.position.y, FLOOR_Y + 0.12);
  }

  private frame(now: number) {
    const raw = this.lastTime === 0 ? 1 / 60 : now - this.lastTime;
    this.lastTime = now;
    const dt = Math.min(Math.max(raw, 0), 0.05);
    const state = useStore.getState();
    if (state.machine !== this.machine) this.setMachine(state.machine);
    if (state.look !== this.look) {
      this.look = state.look;
      this.view.setLook(state.look);
    }

    if (state.selected !== this.selected) {
      this.selected = state.selected;
      // While designing, the view stays put so the next click lands where it should.
      if (state.mode === 'run') {
        this.focusOn(state.selected);
        // A part asked for together with a view comes first. Without a part, the view does.
        if (state.selected) this.cameraRequest = state.camera;
      }
    }

    this.physicsDebt += dt;
    let turned = 0;
    const controls = { throttle: state.running ? state.throttle : 0, loadTorque: state.loadTorque };
    while (this.physicsDebt >= PHYSICS_STEP) {
      turned += this.train.step(PHYSICS_STEP, controls);
      this.physicsDebt -= PHYSICS_STEP;
    }
    // While designing, the gears hold still so they can be handled. The physics carries on.
    const delta = state.mode === 'design' ? 0 : turned / state.slowdown;
    this.angle += delta;
    const drawn = this.clockwork ? this.runClock(this.clockwork, dt) : delta;
    this.explode += (state.explode - this.explode) * (1 - Math.exp(-dt * (this.entering ? 2.6 : 9)));
    if (Math.abs(state.explode - this.explode) < 0.004) this.entering = false;
    this.section(state.slice);

    this.view.update({
      angle: this.angle,
      delta: drawn,
      explode: this.explode,
      annotations: state.annotations,
      selected: state.selected,
      faults: this.faults,
      building: state.mode === 'design',
      drag: this.drag?.active ? this.drag : null,
    });
    this.preview();
    this.updateCamera(dt);
    // Nothing of the model shows behind the start screen. A few frames are drawn all the same, so that the
    // materials are ready and the first machine opens without a wait.
    if (!state.start || this.warmth < WARM_UP) this.pipeline?.render();
    this.warmth++;
    this.placeMarkers();

    this.sinceTelemetry += dt;
    if (this.sinceTelemetry >= TELEMETRY_INTERVAL) {
      this.sinceTelemetry = 0;
      const shafts = Object.fromEntries([...this.train.readings].map(([id, r]) => [id, { ...r }]));
      state.set({
        telemetry: { shafts, stalled: this.train.stalled, clock: this.clockwork?.read() ?? null },
      });
    }
    this.adaptQuality(raw);
  }

  /** Advances a clock and returns how far its first wheel turned. */
  private runClock(clock: Clockwork, dt: number): number {
    const state = useStore.getState();
    if (state.windUp !== this.windUp) {
      this.windUp = state.windUp;
      if (state.windUp) clock.wind(state.windUp.turns);
    }
    if (state.setHands !== this.setHands) {
      this.setHands = state.setHands;
      if (state.setHands)
        clock.setTime(state.setHands.seconds === 'now' ? localTime() : state.setHands.seconds);
    }
    const before = clock.turned;
    if (state.running && state.mode === 'run' && !state.start) clock.step(dt * state.pace, state);
    const beat = Math.floor(clock.released + 0.5);
    if (beat !== this.released) {
      this.released = beat;
      if (state.sound && state.pace <= 1) tick(this.machine.clock?.style === 'wall', beat % 2 === 0);
    }
    return clock.turned - before;
  }

  /** Cuts away the front of the machine, layer by layer. */
  private section(share: number) {
    const on = share > 0.001;
    setSectioned(on);
    this.cutter.enabled = on;
    if (!on) return;
    const { back, front } = this.view.reach(this.explode);
    this.cut.constant = front + (back - front) * share;
  }

  private placeMarkers() {
    const { clientWidth: width, clientHeight: height } = this.host;
    const front = this.cutter.enabled ? this.cut.constant : Number.POSITIVE_INFINITY;
    for (const marker of this.options.markers.children) {
      if (!(marker instanceof HTMLElement) || !marker.dataset.part) continue;
      const p = this.view.anchor(marker.dataset.part, this.anchorPoint).project(this.camera);
      // What has been cut away has no dot either.
      marker.style.visibility = this.view.depthOf(marker.dataset.part) > front ? 'hidden' : '';
      marker.style.transform = `translate(${((p.x + 1) / 2) * width}px, ${((1 - p.y) / 2) * height}px)`;
    }
  }

  /** Lowers the resolution on slow machines instead of dropping frames. */
  private adaptQuality(frameTime: number) {
    if (frameTime > 0.5) return; // The tab was in the background.
    this.frameTime += (frameTime - this.frameTime) * 0.05;
    this.sinceQualityCheck += frameTime;
    if (this.sinceQualityCheck < 2) return;
    this.sinceQualityCheck = 0;
    if (this.frameTime > 1 / 42 && this.pixelRatio > MIN_PIXEL_RATIO) {
      this.pixelRatio = Math.max(MIN_PIXEL_RATIO, this.pixelRatio * 0.8);
      this.resize();
    }
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.aimAtClear(1);
    const fit = this.fit();
    if (this.fitted === 0) this.camera.position.copy(this.presetPosition('overview'));
    else if (Math.abs(fit - this.fitted) > 0.01 && !this.flight) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      this.camera.position.copy(this.controls.target).addScaledVector(offset, fit / this.fitted);
    }
    this.fitted = fit;
  }

  /** Shifts the picture so that what the camera looks at lies in the middle of the clear area. */
  private aimAtClear(share: number) {
    const { clientWidth: width, clientHeight: height } = this.host;
    const stage = this.host.getBoundingClientRect();
    const clear = this.options.clear.getBoundingClientRect();
    const x = width / 2 - (clear.left - stage.left + clear.width / 2);
    const y = height / 2 - (clear.top - stage.top + clear.height / 2);
    this.shift.lerp(new Vector2(x, y), share);
    this.camera.setViewOffset(width, height, this.shift.x, this.shift.y, width, height);
  }

  private listen() {
    const canvas = this.renderer.domElement;
    const { signal } = this.cleanup;
    const { raycaster } = this;
    const pointer = new Vector2();
    let pressed = { x: 0, y: 0 };

    const aim = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
      raycaster.setFromCamera(pointer, this.camera);
    };
    const partAt = (e: PointerEvent) => {
      aim(e);
      return this.view.pick(raycaster);
    };
    /** Where the pointer meets the plane a part turns in, in machine millimetres. */
    const onPlane = (e: PointerEvent, part: string): Vector3 | null => {
      aim(e);
      const plane = new Plane(new Vector3(0, 0, 1), -this.view.depthOf(part));
      const hit = raycaster.ray.intersectPlane(plane, new Vector3());
      return hit && this.view.root.worldToLocal(hit);
    };

    /** Takes hold of a gear, with everything it drives. */
    const grab = (e: PointerEvent, part: string | null) => {
      pressed = { x: e.clientX, y: e.clientY };
      const { mode, machine } = useStore.getState();
      if (mode !== 'design' || e.button !== 0 || !part) return;
      const gear = machine.gears.find((g) => g.id === part);
      const shaftId = gear?.shaftId ?? machine.planetaries.find((p) => p.id === part)?.sunShaftId;
      const from = onPlane(e, part);
      if (!shaftId || gear?.motion || !from) return;
      this.controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
      this.drag = { part, shaftId, shafts: dragGroup(machine, shaftId), from, dx: 0, dy: 0, active: false };
    };
    canvas.addEventListener('pointerdown', (e) => grab(e, partAt(e)), { signal, capture: true });
    // The dots lie on the gears, so they are handles as well.
    this.options.markers.addEventListener(
      'pointerdown',
      (e) => {
        const dot = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-part]') : null;
        grab(e, dot?.dataset.part ?? null);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const { drag } = this;
        const { machine, set } = useStore.getState();
        if (!drag) {
          if (e.buttons !== 0) return;
          const hovered = partAt(e);
          canvas.style.cursor = hovered ? 'pointer' : 'grab';
          if (hovered !== useStore.getState().hovered) set({ hovered });
          return;
        }
        if (!drag.active && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) <= 5) return;
        const at = onPlane(e, drag.part);
        const shaft = machine.shafts.find((s) => s.id === drag.shaftId);
        if (!at || !shaft) return;
        drag.active = true;
        canvas.style.cursor = 'grabbing';
        const x = shaft.x + at.x - drag.from.x;
        const y = shaft.y + at.y - drag.from.y;
        const spot = snap(machine, drag.shaftId, drag.shafts, x, y, SNAP_REACH * this.viewScale);
        drag.dx = spot.x - shaft.x;
        drag.dy = spot.y - shaft.y;
        set({ drag: { part: drag.part, partners: spot.partners } });
      },
      { signal },
    );
    const release = (e: PointerEvent) => {
      const { drag } = this;
      this.drag = null;
      this.controls.enabled = true;
      canvas.style.cursor = 'grab';
      const { machine, set, edit, select } = useStore.getState();
      if (drag?.active) {
        set({ drag: null });
        if (e.type === 'pointerup') edit(moveShafts(machine, drag.shafts, drag.dx, drag.dy), drag.part);
      } else if (e.type === 'pointerup' && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) <= 5) {
        select(drag?.part ?? partAt(e));
      }
    };
    canvas.addEventListener('pointerleave', () => useStore.getState().set({ hovered: null }), { signal });
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });

    // Parts from the tray are carried over the whole window, whatever they pass on the way.
    window.addEventListener(
      'pointermove',
      (e) => {
        const { carry, set } = useStore.getState();
        if (!carry) return;
        const moved = carry.moved || Math.hypot(e.clientX - carry.x, e.clientY - carry.y) > 5;
        if (!moved) return;
        const over =
          e.target === canvas || document.elementFromPoint(e.clientX, e.clientY)?.closest('.stage') !== null;
        set({ carry: { ...carry, x: e.clientX, y: e.clientY, moved, over } });
      },
      { signal },
    );
    window.addEventListener('pointerup', () => this.drop(), { signal });
    window.addEventListener('pointercancel', () => useStore.getState().set({ carry: null }), { signal });
  }
}

/** Seconds since twelve on the clock of this computer. */
function localTime() {
  const now = new Date();
  return (
    ((now.getHours() % 12) * 60 + now.getMinutes()) * 60 + now.getSeconds() + now.getMilliseconds() / 1000
  );
}
