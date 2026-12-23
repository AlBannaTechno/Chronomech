import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { float, length, pass, screenUV, vec4 } from 'three/tsl';
import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  RenderPipeline,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import { Drivetrain } from '../engine/drivetrain';
import type { Machine } from '../engine/machine';
import { type CameraPreset, useStore } from '../state/store';
import { MachineView } from './MachineView';
import { falloff } from './shaderMath';
import { buildStudio, FLOOR_Y } from './studio';

const PHYSICS_STEP = 1 / 240;
const TELEMETRY_INTERVAL = 0.1;
const VIEWS: Record<CameraPreset, Vector3> = {
  overview: new Vector3(-0.46, 0.2, 1),
  front: new Vector3(0, 0.03, 1),
  side: new Vector3(-1, 0.16, 0.22),
};
const VIEW_DISTANCE = 8.4;
const MIN_PIXEL_RATIO = 0.75;
/** Cap for the glow, so one mirror-like glint cannot flood the picture. */
const BRIGHTEST = 3;

/** Owns the canvas: runs the simulation clock, draws the machine and handles the camera. */
export class Viewport {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 60);
  private readonly controls: OrbitControls;
  private pipeline: RenderPipeline | null = null;
  private readonly train: Drivetrain;
  private readonly view: MachineView;
  private readonly resizer = new ResizeObserver(() => this.resize());
  private readonly cleanup = new AbortController();

  private lastTime = 0;
  private angle = 0;
  private physicsDebt = 0;
  private sinceTelemetry = 0;
  private explode = 0;
  private flight: { from: Vector3; to: Vector3; targetFrom: Vector3; targetTo: Vector3; t: number } | null =
    null;
  private cameraRequest = useStore.getState().camera;

  private pixelRatio = Math.min(window.devicePixelRatio, 2);
  private frameTime = 1 / 60;
  private sinceQualityCheck = 0;

  constructor(
    private readonly host: HTMLElement,
    machine: Machine,
    options: { forceWebGL: boolean; onDeviceLost: () => void },
  ) {
    this.train = new Drivetrain(machine);
    this.view = new MachineView(this.train);
    this.renderer = new WebGPURenderer({
      antialias: true,
      powerPreference: 'high-performance',
      forceWebGL: options.forceWebGL,
    });
    this.renderer.onDeviceLost = () => {
      if (!this.cleanup.signal.aborted) options.onDeviceLost();
    };
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 16;
    this.controls.target.copy(this.centre());
    this.camera.position.copy(this.presetPosition('overview'));
  }

  /** Resolves once the first frame is on screen. */
  async start(): Promise<void> {
    await this.renderer.init();
    if (this.cleanup.signal.aborted) return;
    this.host.appendChild(this.renderer.domElement);
    buildStudio(this.scene, this.renderer);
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
    const scenePass = pass(this.scene, this.camera, { samples: 4 });
    const image = scenePass.getTextureNode();
    // Only light brighter than the display can show spills over, so metal stays crisp.
    const spill = bloom(image.min(BRIGHTEST), 0.42, 0.55, 1);
    const vignette = float(1).sub(
      falloff(0.25, 0.85, length(screenUV.sub(0.5)))
        .oneMinus()
        .mul(0.55),
    );
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = vec4(image.rgb.add(spill.rgb).mul(vignette), 1);
    return pipeline;
  }

  /** What the camera looks at. Moves forward as the layers separate. */
  private centre(): Vector3 {
    return new Vector3(-0.2, -0.12, this.view.middle(useStore.getState().explode));
  }

  private presetPosition(preset: CameraPreset): Vector3 {
    // Step back on narrow windows, so the whole machine still fits.
    const spread = 1 + 0.22 * useStore.getState().explode;
    const distance = VIEW_DISTANCE * spread * Math.max(1, 1.62 / this.camera.aspect);
    return VIEWS[preset].clone().normalize().multiplyScalar(distance).add(this.centre());
  }

  private flyTo(preset: CameraPreset) {
    const to = this.presetPosition(preset);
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
      f.t = Math.min(1, f.t + dt / 1.1);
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

    this.physicsDebt += dt;
    let turned = 0;
    const controls = { throttle: state.running ? state.throttle : 0, loadTorque: state.loadTorque };
    while (this.physicsDebt >= PHYSICS_STEP) {
      turned += this.train.step(PHYSICS_STEP, controls);
      this.physicsDebt -= PHYSICS_STEP;
    }
    const delta = turned / state.slowdown;
    this.angle += delta;
    this.explode += (state.explode - this.explode) * (1 - Math.exp(-dt * 9));

    this.view.update({
      angle: this.angle,
      delta,
      explode: this.explode,
      look: state.look,
      overlay: state.overlay,
      selected: state.selectedGear,
    });
    this.updateCamera(dt);
    this.pipeline?.render();

    this.sinceTelemetry += dt;
    if (this.sinceTelemetry >= TELEMETRY_INTERVAL) {
      this.sinceTelemetry = 0;
      const shafts = Object.fromEntries([...this.train.readings].map(([id, r]) => [id, { ...r }]));
      state.set({ telemetry: { shafts, stalled: this.train.stalled } });
    }
    this.adaptQuality(raw);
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
    const before = this.camera.aspect;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height);
    if (Math.abs(before - this.camera.aspect) > 0.01 && !this.flight) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const change = Math.max(1, 1.62 / this.camera.aspect) / Math.max(1, 1.62 / before);
      this.camera.position.copy(this.controls.target).addScaledVector(offset, change);
    }
  }

  private listen() {
    const canvas = this.renderer.domElement;
    const { signal } = this.cleanup;
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    let pressed = { x: 0, y: 0 };
    const gearAt = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
      raycaster.setFromCamera(pointer, this.camera);
      return this.view.pick(raycaster);
    };
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        pressed = { x: e.clientX, y: e.clientY };
        this.flight = null;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 5) return; // It was a drag.
        useStore.getState().set({ selectedGear: gearAt(e) });
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.buttons === 0) canvas.style.cursor = gearAt(e) ? 'pointer' : 'grab';
      },
      { signal },
    );
  }
}
