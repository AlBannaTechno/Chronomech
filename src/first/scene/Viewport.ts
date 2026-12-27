import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import {
  ClippingGroup,
  Material,
  Mesh,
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
import { Sharpness } from '../../scene/sharpness';
import { tick } from '../../scene/sound';
import { Clockwork } from '../engine/clockwork';
import { Drivetrain } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';
import { type CameraPreset, type Look, useStore } from '../store';
import { ClockView } from './ClockView';
import { forgetShapes } from './GearModel';
import { MachineView } from './MachineView';
import { forgetMetals, setSectioned } from './materials';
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
/** A clock is read from the front, so its first view is turned less. */
const CLOCK_OVERVIEW = new Vector3(-0.42, 0.1, 1);
/** Turntable speed, in OrbitControls units: 1 is one turn a minute. */
const TURNTABLE_SPEED = 0.45;
/** Stillness after a touch before the turntable starts again, seconds. */
const TURNTABLE_REST = 6;
/** How far apart the parts of a newly opened machine start before they come together. */
const ENTRANCE = 1.15;
/** Width over height that a machine needs at the default distance. */
const FULL_ASPECT = 1.3;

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
  private readonly machine: Machine = useStore.getState().machine;
  private readonly train = new Drivetrain(this.machine);
  private readonly clockwork = this.machine.clock ? new Clockwork(this.train) : null;
  private readonly view: View;
  private look: Look;
  private studio: Studio | null = null;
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

  private odd = false;
  private readonly sharpness = new Sharpness(Math.min(window.devicePixelRatio, 2));

  constructor(
    private readonly host: HTMLElement,
    private readonly options: ViewportOptions,
  ) {
    this.look = useStore.getState().look;
    this.clockwork?.setTime(localTime());
    this.view = this.clockwork
      ? new ClockView(this.train, this.clockwork, this.look)
      : new MachineView(this.train, this.look);
    this.renderer = new WebGPURenderer({
      // The picture is made smooth in a pass of its own, and only copied to the canvas.
      antialias: false,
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

    // It is done once for each picture, and not again for its shadows and its shade.
    this.scene.matrixWorldAutoUpdate = false;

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
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) if (m instanceof Material) m.dispose();
    });
    this.scene.environment?.dispose();
    forgetShapes();
    forgetMetals();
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

  /** Works out the viewing distance, and puts the machine on its plinth. */
  private settle() {
    // What stands on a round plinth is seen alone, and may fill more of the picture.
    const closer = this.view.round ? 0.72 : 0.92;
    const width = this.view.size.width * closer;
    const height = this.view.size.height * closer;
    const size = Math.max(width / VIEW_SIZE.width, height / VIEW_SIZE.height);
    // Small machines are about as deep as large ones, so the camera closes in on them less.
    this.viewScale = Math.max(size, 0.3 + 0.7 * size);
    this.controls.minDistance = 1.6 * Math.min(1, this.viewScale);
    this.controls.maxDistance = 16 * Math.max(1, this.viewScale);
    this.view.root.position.set(this.view.home.x, this.view.home.y, 0);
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
    const { turntable, selected, tour } = useStore.getState();
    // As the layers move apart, what is being looked at moves too.
    const depth = selected ? this.view.depthOf(selected) : this.view.middle(this.explode);
    if (selected === this.watched.part) {
      const moved = depth - this.watched.depth;
      this.camera.position.z += moved;
      this.controls.target.z += moved;
      if (this.flight)
        for (const v of [this.flight.from, this.flight.to, this.flight.targetFrom, this.flight.targetTo])
          v.z += moved;
    }
    this.watched = { part: selected, depth };
    this.rest = Math.max(0, this.rest - dt);
    this.controls.autoRotate =
      turntable && !selected && tour === null && !this.flight && !this.entering && this.rest === 0;
    this.controls.update(dt);
    this.camera.position.y = Math.max(this.camera.position.y, FLOOR_Y + 0.12);
  }

  private frame(now: number) {
    const raw = this.lastTime === 0 ? 1 / 60 : now - this.lastTime;
    this.lastTime = now;
    const dt = Math.min(Math.max(raw, 0), 0.05);
    const state = useStore.getState();
    if (state.look !== this.look) {
      this.look = state.look;
      this.view.setLook(state.look);
    }

    if (state.selected !== this.selected) {
      this.selected = state.selected;
      this.focusOn(state.selected);
      // A part asked for together with a view comes first. Without a part, the view does.
      if (state.selected) this.cameraRequest = state.camera;
    }

    this.physicsDebt += dt;
    let turned = 0;
    const controls = { throttle: state.running ? state.throttle : 0, loadTorque: state.loadTorque };
    while (this.physicsDebt >= PHYSICS_STEP) {
      turned += this.train.step(PHYSICS_STEP, controls);
      this.physicsDebt -= PHYSICS_STEP;
    }
    const delta = turned / state.slowdown;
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
    });
    this.updateCamera(dt);
    this.scene.updateMatrixWorld();
    // Shadows follow with every other picture, which nobody sees. A picture takes about a seventh less time so.
    this.odd = !this.odd;
    if (this.odd) this.studio?.shade();
    this.pipeline?.render();
    this.placeMarkers();

    this.sinceTelemetry += dt;
    if (this.sinceTelemetry >= TELEMETRY_INTERVAL) {
      this.sinceTelemetry = 0;
      const shafts = Object.fromEntries([...this.train.readings].map(([id, r]) => [id, { ...r }]));
      state.set({
        telemetry: { shafts, stalled: this.train.stalled, clock: this.clockwork?.read() ?? null },
      });
    }
    if (this.sharpness.count(raw)) this.resize();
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
    if (state.running) clock.step(dt * state.pace, state);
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

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(this.sharpness.ratio);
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
    canvas.addEventListener('pointerdown', (e) => (pressed = { x: e.clientX, y: e.clientY }), {
      signal,
      capture: true,
    });
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.buttons !== 0) return;
        const hovered = partAt(e);
        canvas.style.cursor = hovered ? 'pointer' : 'grab';
        if (hovered !== useStore.getState().hovered) useStore.getState().set({ hovered });
      },
      { signal },
    );
    canvas.addEventListener('pointerleave', () => useStore.getState().set({ hovered: null }), { signal });
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) <= 5)
          useStore.getState().select(partAt(e));
      },
      { signal },
    );
  }
}

/** Seconds since twelve on the clock of this computer. */
function localTime() {
  const now = new Date();
  return (
    ((now.getHours() % 12) * 60 + now.getMinutes()) * 60 + now.getSeconds() + now.getMilliseconds() / 1000
  );
}
