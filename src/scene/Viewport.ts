import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import {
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
import { Drivetrain } from '../engine/drivetrain';
import { dragGroup, moveShafts, snap } from '../engine/edit';
import { BRAKE, type Machine, MOTOR } from '../engine/machine';
import { type CameraPreset, type Look, useStore } from '../state/store';
import { analyse } from '../state/useTrain';
import { MachineView, MM, PartsBin } from './MachineView';
import { buildStudio, FLOOR_Y, type Studio } from './studio';

const PHYSICS_STEP = 1 / 240;
const TELEMETRY_INTERVAL = 0.1;
const VIEWS: Record<CameraPreset, Vector3> = {
  overview: new Vector3(-0.46, 0.2, 1),
  front: new Vector3(0, 0.03, 1),
  side: new Vector3(-1, 0.16, 0.22),
};
/** Camera distance for a machine of `VIEW_SIZE`; others scale from it. */
const VIEW_DISTANCE = 8.2;
const VIEW_SIZE = { width: 450, height: 270 };
/** How close a dragged gear has to come before it snaps into mesh, in mm at the default distance. */
const SNAP_REACH = 16;
const MIN_PIXEL_RATIO = 0.75;
/** Space the side panels cover, matching the wide layout in app.css. */
const PANELS = { width: 560, from: 1100 };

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
}

/** Owns the canvas: runs the simulation clock, draws the machine and handles the camera. */
export class Viewport {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 60);
  private readonly controls: OrbitControls;
  private pipeline: RenderPipeline | null = null;
  private readonly bin = new PartsBin();
  private train: Drivetrain;
  private view: MachineView;
  private machine: Machine;
  private look: Look;
  private studio: Studio | null = null;
  private faults: ReadonlySet<string> = new Set();
  private drag: Drag | null = null;
  private viewScale = 1;
  private readonly resizer = new ResizeObserver(() => this.resize());
  private readonly cleanup = new AbortController();

  private lastTime = 0;
  private angle = 0;
  private physicsDebt = 0;
  private sinceTelemetry = 0;
  private explode = 0;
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
    this.view = new MachineView(this.train, this.bin, this.look);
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
    this.camera.position.copy(this.presetPosition('overview'));
  }

  /** Resolves once the first frame is on screen. */
  async start(): Promise<void> {
    await this.renderer.init();
    if (this.cleanup.signal.aborted) return;
    this.host.appendChild(this.renderer.domElement);
    this.studio = buildStudio(this.scene, this.renderer);
    this.studio.fit(this.view.size.width * MM, this.view.size.height * MM);
    this.scene.add(this.view.root);
    this.pipeline = this.buildPipeline();
    this.resizer.observe(this.host);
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
    const { width, height } = this.view.size;
    const size = Math.max(width / VIEW_SIZE.width, height / VIEW_SIZE.height);
    // Small machines are about as deep as large ones, so the camera closes in on them less.
    this.viewScale = Math.max(size, 0.3 + 0.7 * size);
    this.controls.minDistance = 1.6 * Math.min(1, this.viewScale);
    this.controls.maxDistance = 16 * Math.max(1, this.viewScale);
    this.view.root.position.set(this.view.home.x, this.view.home.y, 0);
  }

  private setMachine(machine: Machine) {
    const before = { speed: this.train.speed, scale: this.viewScale };
    this.machine = machine;
    this.train = new Drivetrain(machine);
    this.train.speed = before.speed;
    this.view.dispose();
    this.view = new MachineView(this.train, this.bin, this.look);
    this.scene.add(this.view.root);
    this.settle();
    this.studio?.fit(this.view.size.width * MM, this.view.size.height * MM);

    const change = this.viewScale / before.scale;
    if (Math.abs(change - 1) > 0.02) {
      const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(change);
      this.glideTo(this.centre().add(offset), 0.5);
    }
  }

  /** How much further back the camera stands so the machine fits between the panels. */
  private fit(): number {
    const { clientWidth: width, clientHeight: height } = this.host;
    const free = width >= PANELS.from ? width - PANELS.width : width;
    return Math.max(1, 1.36 / (free / Math.max(1, height)));
  }

  /** What the camera looks at. Moves forward as the layers separate. */
  private centre(): Vector3 {
    const middle = FLOOR_Y + (this.view.size.height / 2 + 20) * MM;
    return new Vector3(0, middle - 0.14 * this.viewScale, this.view.middle(useStore.getState().explode));
  }

  private presetPosition(preset: CameraPreset): Vector3 {
    // Step back on narrow windows, so the whole machine still fits.
    const spread = 1 + 0.22 * useStore.getState().explode;
    const distance = VIEW_DISTANCE * this.viewScale * spread * this.fit();
    return VIEWS[preset].clone().normalize().multiplyScalar(distance).add(this.centre());
  }

  private flyTo(preset: CameraPreset) {
    this.glideTo(this.presetPosition(preset), 1.1);
  }

  private glideTo(to: Vector3, seconds: number) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(to);
      this.controls.target.copy(this.centre());
      return;
    }
    this.flight = {
      from: this.camera.position.clone(),
      to,
      targetFrom: this.controls.target.clone(),
      targetTo: this.centre(),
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
    this.controls.update();
    this.camera.position.y = Math.max(this.camera.position.y, FLOOR_Y + 0.12);
  }

  private frame(now: number) {
    const raw = this.lastTime === 0 ? 1 / 60 : now - this.lastTime;
    this.lastTime = now;
    const dt = Math.min(raw, 0.05);
    const state = useStore.getState();
    if (state.machine !== this.machine) this.setMachine(state.machine);
    if (state.look !== this.look) {
      this.look = state.look;
      this.view.setLook(state.look);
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
    this.explode += (state.explode - this.explode) * (1 - Math.exp(-dt * 9));

    this.view.update({
      angle: this.angle,
      delta,
      explode: this.explode,
      annotations: state.annotations,
      selected: state.selected,
      faults: this.faults,
      drag: this.drag?.active ? this.drag : null,
    });
    this.updateCamera(dt);
    this.pipeline?.render();
    this.placeMarkers();

    this.sinceTelemetry += dt;
    if (this.sinceTelemetry >= TELEMETRY_INTERVAL) {
      this.sinceTelemetry = 0;
      const shafts = Object.fromEntries([...this.train.readings].map(([id, r]) => [id, { ...r }]));
      state.set({ telemetry: { shafts, stalled: this.train.stalled } });
    }
    this.adaptQuality(raw);
  }

  private placeMarkers() {
    const { clientWidth: width, clientHeight: height } = this.host;
    for (const marker of this.options.markers.children) {
      if (!(marker instanceof HTMLElement) || !marker.dataset.part) continue;
      const p = this.view.anchor(marker.dataset.part, this.anchorPoint).project(this.camera);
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
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height);
    const fit = this.fit();
    if (this.fitted === 0) this.camera.position.copy(this.presetPosition('overview'));
    else if (Math.abs(fit - this.fitted) > 0.01 && !this.flight) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      this.camera.position.copy(this.controls.target).addScaledVector(offset, fit / this.fitted);
    }
    this.fitted = fit;
  }

  private listen() {
    const canvas = this.renderer.domElement;
    const { signal } = this.cleanup;
    const raycaster = new Raycaster();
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

    canvas.addEventListener(
      'pointerdown',
      (e) => {
        pressed = { x: e.clientX, y: e.clientY };
        this.flight = null;
        const { mode, machine } = useStore.getState();
        const part = mode === 'design' && e.button === 0 ? partAt(e) : null;
        const shaftId =
          machine.gears.find((g) => g.id === part)?.shaftId ??
          machine.planetaries.find((p) => p.id === part)?.sunShaftId;
        if (!part || !shaftId || part === MOTOR || part === BRAKE) return;
        const from = onPlane(e, part);
        if (!from) return;
        this.controls.enabled = false;
        canvas.setPointerCapture(e.pointerId);
        this.drag = { part, shaftId, shafts: dragGroup(machine, shaftId), from, dx: 0, dy: 0, active: false };
      },
      { signal, capture: true },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const { drag } = this;
        const { machine, set } = useStore.getState();
        if (!drag) {
          if (e.buttons === 0) canvas.style.cursor = partAt(e) ? 'pointer' : 'grab';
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
      const { machine, set, edit } = useStore.getState();
      if (drag?.active) {
        set({ drag: null });
        if (e.type === 'pointerup') edit(moveShafts(machine, drag.shafts, drag.dx, drag.dy), drag.part);
      } else if (e.type === 'pointerup' && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) <= 5) {
        set({ selected: partAt(e) });
      }
    };
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });
  }
}
