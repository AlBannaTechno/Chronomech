import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import {
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  RenderPipeline,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { Design } from '../engine/design';
import { analyse } from '../state/analysis';
import { press } from '../state/press';
import { type Angle, useStore } from '../state/store';
import { DesignView } from './DesignView';
import { buildStudio, FLOOR_Y, type Studio } from './studio';

/** Where the camera looks from, for something that lies on the table and for something that stands. */
const VIEWS: Record<'flat' | 'upright', Record<Angle, Vector3>> = {
  flat: {
    free: new Vector3(-0.42, 0.95, 0.85),
    top: new Vector3(0, 1, 0.0001),
    front: new Vector3(0, 0.06, 1),
    side: new Vector3(1, 0.06, 0),
  },
  upright: {
    free: new Vector3(-0.5, 0.18, 1),
    top: new Vector3(0, 1, 0.0001),
    front: new Vector3(0, 0.02, 1),
    side: new Vector3(1, 0.04, 0),
  },
};
/** Where something tall is looked at from. */
const FROM_GROUND = new Vector3(-0.85, 0.3, 0.75);
const FIELD = 28;
const WARM_UP = 3;
const MIN_PIXEL_RATIO = 0.75;

export interface ViewportOptions {
  forceWebGL: boolean;
  onDeviceLost: () => void;
}

/** Owns the canvas: shows the design as a solid model and handles the camera. */
export class Viewport {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD, 1, 0.05, 80);
  private readonly controls: OrbitControls;
  private pipeline: RenderPipeline | null = null;
  private view: DesignView | null = null;
  private design: Design | null = null;
  private flipped = false;
  private studio: Studio | null = null;
  private readonly resizer = new ResizeObserver(() => {
    this.resized = true;
  });
  private readonly cleanup = new AbortController();

  private lastTime = 0;
  private explode = 0;
  private warmth = 0;
  private request = useStore.getState().angle;
  private fitted = useStore.getState().fitted;
  private flight: { from: Vector3; to: Vector3; aimFrom: Vector3; aimTo: Vector3; t: number } | null = null;
  private pixelRatio = Math.min(window.devicePixelRatio, 2);
  private frameTime = 1 / 60;
  private sinceCheck = 0;
  /** A new size empties the canvas, so it waits for the next frame, which fills it again at once. */
  private resized = false;
  private asked: ((picture: Blob | null) => void) | null = null;

  constructor(
    private readonly host: HTMLElement,
    options: ViewportOptions,
  ) {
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
    this.controls.dampingFactor = 0.08;
    this.controls.addEventListener('start', () => {
      this.flight = null;
    });
  }

  /** Resolves once the first frame is on screen. */
  async start(): Promise<void> {
    await this.renderer.init();
    if (this.cleanup.signal.aborted) return;
    this.host.appendChild(this.renderer.domElement);
    this.studio = buildStudio(this.scene, this.renderer);
    this.show();
    this.camera.position.copy(this.station(this.request.to));
    this.controls.target.copy(this.aim());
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

  /** The view as it is now, as a PNG with twice the dots. It is taken with the next frame. */
  picture(): Promise<Blob | null> {
    return new Promise((resolve) => {
      this.asked = resolve;
    });
  }

  private expose(resolve: (picture: Blob | null) => void) {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return resolve(null);
    const fine = 2 * Math.max(1, window.devicePixelRatio);
    this.renderer.setPixelRatio(Math.min(fine, 4096 / Math.max(width, height)));
    this.renderer.setSize(width, height);
    this.pipeline?.render();
    // The canvas has to be read before the browser shows it, so there is no waiting in between.
    this.renderer.domElement.toBlob(resolve, 'image/png');
    this.resized = true;
  }

  dispose() {
    this.cleanup.abort();
    this.asked?.(null);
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
    shade.radius.value = 0.2;
    const image = pass(this.scene, this.camera, { samples: 4 });
    image.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = image;
    return pipeline;
  }

  /** Builds the model of the design as it is now. */
  private show() {
    const { design, flipped } = useStore.getState();
    this.design = design;
    this.flipped = flipped;
    this.view?.dispose();
    this.view = new DesignView(design, analyse(design), flipped);
    this.scene.add(this.view.root);
    this.studio?.fit(this.view.size.radius);
  }

  /** The middle of the model. */
  private aim(): Vector3 {
    const { height, upright, tall } = (this.view as DesignView).size;
    return new Vector3(0, FLOOR_Y + height * (upright || tall ? 0.5 : 0.35), 0);
  }

  private station(angle: Angle): Vector3 {
    const { radius, height, upright, tall: high } = (this.view as DesignView).size;
    const { clientWidth: w, clientHeight: h } = this.host;
    const aspect = h > 0 ? w / h : 1.4;
    // Far enough for the model to fit the width and the height.
    const tan = Math.tan((FIELD * Math.PI) / 360);
    const tall =
      upright || (high && angle !== 'top')
        ? height * (high ? 0.58 : 0.6)
        : angle === 'free'
          ? radius * 0.86
          : radius * 1.04;
    const spread = 1 + this.explode * 0.5;
    const distance = Math.max(tall / tan, (radius * 1.06) / (tan * aspect)) * 1.04 * spread;
    const from = high && angle === 'free' ? FROM_GROUND : VIEWS[upright ? 'upright' : 'flat'][angle];
    return from.clone().normalize().multiplyScalar(distance).add(this.aim());
  }

  private flyTo(angle: Angle) {
    const [to, aimTo] = [this.station(angle), this.aim()];
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(to);
      this.controls.target.copy(aimTo);
      return;
    }
    this.flight = {
      ...{ from: this.camera.position.clone(), to, t: 0 },
      ...{ aimFrom: this.controls.target.clone(), aimTo },
    };
  }

  private frame(now: number) {
    const raw = this.lastTime === 0 ? 1 / 60 : now - this.lastTime;
    this.lastTime = now;
    const dt = Math.min(Math.max(raw, 0), 0.05);
    const s = useStore.getState();
    // Behind the start screen nothing is drawn, once the materials are ready.
    const wanted = !s.start || this.warmth < WARM_UP;
    if (!wanted || !this.view) return;
    if (s.design !== this.design || s.flipped !== this.flipped) {
      const before = this.view.size;
      this.show();
      const { size } = this.view;
      // A design that has grown is seen from further away.
      const grown = Math.abs(size.radius / before.radius - 1) > 0.05 || size.upright !== before.upright;
      if (s.fitted !== this.fitted || s.angle !== this.request || grown) {
        this.request = s.angle;
        this.fitted = s.fitted;
        this.flyTo(s.angle.to);
      }
    }
    if (s.angle !== this.request) {
      this.request = s.angle;
      this.flyTo(s.angle.to);
    }
    this.explode += (s.explode - this.explode) * (1 - Math.exp(-dt * 9));
    if (Math.abs(s.explode - this.explode) < 0.002) this.explode = s.explode;
    this.view.update({
      ...{ explode: this.explode, cover: s.cover, selection: s.selection, hidden: s.design.hidden },
      faults: analyse(s.design).faults,
    });
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / 0.9);
      const eased = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.camera.position.lerpVectors(f.from, f.to, eased);
      this.controls.target.lerpVectors(f.aimFrom, f.aimTo, eased);
      if (f.t === 1) this.flight = null;
    }
    if (this.resized) this.resize();
    this.controls.update(dt);
    this.camera.position.y = Math.max(this.camera.position.y, FLOOR_Y + 0.1);
    if (this.asked) {
      this.expose(this.asked);
      this.asked = null;
    } else this.pipeline?.render();
    this.warmth++;
    this.adaptQuality(raw);
  }

  /** Lowers the resolution on slow machines instead of dropping frames. */
  private adaptQuality(frameTime: number) {
    if (frameTime > 0.5) return; // The tab was in the background.
    this.frameTime += (frameTime - this.frameTime) * 0.05;
    this.sinceCheck += frameTime;
    if (this.sinceCheck < 2) return;
    this.sinceCheck = 0;
    if (this.frameTime > 1 / 42 && this.pixelRatio > MIN_PIXEL_RATIO) {
      this.pixelRatio = Math.max(MIN_PIXEL_RATIO, this.pixelRatio * 0.8);
      this.resized = true;
    }
  }

  private resize() {
    this.resized = false;
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    const before = this.camera.aspect;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (Math.abs(before / this.camera.aspect - 1) > 0.05) this.flyTo(this.request.to);
  }

  private listen() {
    const canvas = this.renderer.domElement;
    const { signal } = this.cleanup;
    const raycaster = new Raycaster();
    let pressed = { x: 0, y: 0 };
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        pressed = { x: e.clientX, y: e.clientY };
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 4 || e.button !== 0) return;
        const box = canvas.getBoundingClientRect();
        const at = new Vector2(
          ((e.clientX - box.left) / box.width) * 2 - 1,
          1 - ((e.clientY - box.top) / box.height) * 2,
        );
        raycaster.setFromCamera(at, this.camera);
        const { select, set } = useStore.getState();
        set({ tool: 'select' });
        const id = this.view?.pick(raycaster) ?? null;
        if (e.shiftKey || !press(id)) select(id, e.shiftKey);
      },
      { signal },
    );
  }
}
