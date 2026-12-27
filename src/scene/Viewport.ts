import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { builtinAOContext, mrt, normalView, pass, screenUV } from 'three/tsl';
import {
  ClippingGroup,
  type Matrix4,
  MeshBasicNodeMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  RenderPipeline,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { Design, Point } from '../engine/design';
import type { Vec3 } from '../engine/space';
import { analyse } from '../state/analysis';
import type { Film } from '../state/files';
import { type Paint, paintOf } from '../state/flow';
import { press } from '../state/press';
import { tintOf, useShow } from '../state/show';
import { simulation } from '../state/simulation';
import { type Angle, centreOnSelection, useStore } from '../state/store';
import { onAwake } from './awake';
import { Batch, DRAWN_TOGETHER } from './Batch';
import { DesignView } from './DesignView';
import { openMetals } from './materials';
import { around, distanceFor, turnedAt } from './orbit';
import { Sharpness } from './sharpness';
import { buildStudio, FLOOR_Y, type Studio } from './studio';

/** Where the camera looks from, for something that lies on the table and for something that stands. */
const VIEWS: Record<'flat' | 'upright', Record<Angle, Vector3>> = {
  flat: {
    free: new Vector3(-0.42, 0.95, 0.85),
    top: new Vector3(0, 1, 0.0001),
    front: new Vector3(0, 0.06, 1),
    side: new Vector3(1, 0.06, 0),
    back: new Vector3(0, 0.06, -1),
  },
  upright: {
    free: new Vector3(-0.5, 0.18, 1),
    top: new Vector3(0, 1, 0.0001),
    front: new Vector3(0, 0.02, 1),
    side: new Vector3(1, 0.04, 0),
    back: new Vector3(0.4, 0.14, -1),
  },
};
/** Where something tall is looked at from. */
const FROM_GROUND = new Vector3(-0.85, 0.3, 0.75);
const FIELD = 28;
const stillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const WARM_UP = 3;
/** Frames that are still drawn after the last change, so that soft shade and damping come to rest. */
const LINGER = 4;
/** Room for the buttons over the picture, in pixels: beside it, and above and below it. */
const MARGIN = { x: 26, y: 50 };

/** On show, the model turns by itself at this speed, where 1 is one turn a minute. A touch lets it rest first. */
const TURNTABLE = { speed: 0.45, rest: 6 };
/** Air around the model on show, in pixels. */
const AIR = { x: 20, y: 14 };
/** How far apart the levels are when a design comes on show, before they come together. */
const ENTRANCE = 0.7;

export interface ViewportOptions {
  forceWebGL: boolean;
  onDeviceLost: () => void;
}

/** A design that is on show has the whole window, and panels lie on top of the picture. */
export interface Exhibit {
  /** An element that fills the room between the panels. */
  clear: HTMLElement;
}

/** Owns the canvas: shows the design as a solid model and handles the camera. */
export class Viewport {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD, 1, 0.05, 80);
  private readonly controls: OrbitControls;
  private pipeline: RenderPipeline | null = null;
  private view: DesignView | null = null;
  /** Draws the metal of the view. */
  private batch: Batch | null = null;
  private design: Design | null = null;
  private flipped = false;
  private studio: Studio | null = null;
  private readonly resizer = new ResizeObserver(() => {
    this.measure();
    this.resized = true;
    this.wake();
  });
  /** Room for the picture, in pixels. To ask the page for it lets it work out all of its drawings first. */
  private room = { width: 0, height: 0 };
  /** The part of it that is not under a panel, and how much air the model has there. */
  private zone = { x: 0, y: 0, width: 0, height: 0 };
  /** How far the picture is moved to have its middle there. */
  private readonly shift = new Vector2();
  private exhibit: Exhibit | null = null;
  /** Seconds until the model turns by itself again. */
  private still = 0;
  /** The levels come together when a design comes on show. */
  private entering = false;
  /** Whether a person has come closer, or moved on to another spot. */
  private zoomed = false;
  /** The part that is looked at, and the look that the parts have. */
  private focused: string | null = null;
  private xrayed = false;
  /** Everything that can be cut open. */
  private readonly block = new ClippingGroup();
  private readonly plane = new Plane(new Vector3(0, 0, -1), 0);
  /** How far the model reaches along the direction it is cut in. */
  private reach: [low: number, high: number] = [-1, 1];
  private readonly cleanup = new AbortController();
  private readonly raycaster = new Raycaster();

  private lastTime = 0;
  private explode = 0;
  private warmth = 0;
  private request = useStore.getState().angle;
  private fitted = useStore.getState().fitted;
  private centred = useStore.getState().centred;
  /** The point that a drag turns the view around, when that is not the middle of the picture. */
  private pivot: Vector3 | null = null;
  /** Which way the camera looked in the last frame. */
  private readonly facing = new Quaternion();
  private flight: { from: Vector3; to: Vector3; aimFrom: Vector3; aimTo: Vector3; t: number } | null = null;
  private readonly sharpness = new Sharpness(Math.min(window.devicePixelRatio, 2));
  /** A new size empties the canvas, so it waits for the next frame, which fills it again at once. */
  private resized = false;
  /** Frames left to draw. */
  private left = LINGER;
  private unseen = false;
  private arrived: (() => void) | null = null;
  /** Whether more than the camera has moved since the last picture. */
  private moved = true;
  /** The last picture before a rest is drawn as fine as the screen allows. */
  private fine = false;
  /** Whether a person has moved the camera since it was last placed. */
  private touched = false;
  private painted: Paint = 'metal';
  private pointer: { x: number; y: number } | null = null;
  private asked: ((picture: Blob | null) => void) | null = null;
  /** What a click would place, shown in the model. */
  private guest: { view: DesignView; fresh: ReadonlySet<string>; clash: boolean } | null = null;
  /** The next version of the design was made by hand in this picture, so the camera stays where it is. */
  private kept = false;

  /** Called after each picture, for what is drawn on top of it. */
  drawn: (() => void) | null = null;
  /** Gets a click first. True when that is all there is to it. */
  click: ((e: PointerEvent) => boolean) | null = null;
  /** Gets a click with the right button, and what lies under it. */
  menu: ((e: PointerEvent, id: string | null) => void) | null = null;
  /** Takes the place of the usual cursor, and of marking what is under the pointer. */
  private cursor: string | null = null;
  /** While it is filmed, the picture has the size of the film, and only the film moves anything. */
  private film: { film: Film; seat: (seconds: number) => void; done: (error?: Error) => void } | null = null;

  /** Where it is on the page. Without a place it only gets its materials ready. */
  private host: HTMLElement | null = null;

  constructor(options: ViewportOptions) {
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
    let seen = { far: 1, aim: new Vector3() };
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.addEventListener('start', () => {
      this.flight = null;
      this.touched = true;
      const { around, selection } = useStore.getState();
      this.pivot = around === 'chosen' ? (this.view?.middleOf(selection) ?? null) : null;
      this.still = TURNTABLE.rest;
      seen = {
        far: this.camera.position.distanceTo(this.controls.target),
        aim: this.controls.target.clone(),
      };
    });
    this.controls.addEventListener('end', () => {
      const { target } = this.controls;
      const far = this.camera.position.distanceTo(target);
      if (Math.abs(far / seen.far - 1) > 0.02 || target.distanceTo(seen.aim) > 0.02 * far) this.zoomed = true;
    });
    this.controls.addEventListener('change', () => this.wake(false));
    this.raycaster.layers.enable(DRAWN_TOGETHER);
    // It is done once for each picture, and not again for its shadows and its shade.
    this.scene.matrixWorldAutoUpdate = false;
    this.block.clippingPlanes = [this.plane];
    this.block.clipShadows = true;
    this.block.enabled = false;
    this.scene.add(this.block);
    const { signal } = this.cleanup;
    const wake = () => this.wake();
    for (const stop of [useStore.subscribe(wake), useShow.subscribe(wake), onAwake(wake)])
      signal.addEventListener('abort', stop);
  }

  private measure() {
    this.room = { width: this.host?.clientWidth ?? 0, height: this.host?.clientHeight ?? 0 };
    this.zone = { x: 0, y: 0, ...this.room };
    if (!this.exhibit || !this.host) return;
    const [whole, clear] = [this.host, this.exhibit.clear].map((e) => e.getBoundingClientRect()) as [
      DOMRect,
      DOMRect,
    ];
    if (clear.width < 1 || clear.height < 1) return;
    const { width, height } = clear;
    this.zone = { x: clear.left - whole.left, y: clear.top - whole.top, width, height };
  }

  /** Moves the picture so that its middle lies between the panels. True while it is on its way. */
  private slide(share: number): boolean {
    const { zone, room, shift, camera } = this;
    const to = new Vector2(
      room.width / 2 - (zone.x + zone.width / 2),
      room.height / 2 - (zone.y + zone.height / 2),
    );
    const left = shift.distanceTo(to);
    if (left < 0.5) shift.copy(to);
    else shift.lerp(to, share);
    if (shift.x === 0 && shift.y === 0) camera.clearViewOffset();
    else camera.setViewOffset(room.width, room.height, shift.x, shift.y, room.width, room.height);
    return left >= 0.5;
  }

  /** Set while something else fills the window. Nothing is drawn then, unless a picture or a film is asked for. */
  set covered(covered: boolean) {
    this.unseen = covered;
    if (!covered) this.wake();
  }

  /** Asks for new pictures. Shadows stay as they are when only the camera moves. */
  private wake(moved = true) {
    this.left = LINGER;
    this.moved ||= moved;
  }

  private draw() {
    this.scene.updateMatrixWorld();
    if (this.batch?.sync()) this.moved = true;
    if (this.moved) this.studio?.shade();
    this.moved = false;
    this.pipeline?.render();
  }

  /** Resolves once the first picture is drawn. It shows a sample that nobody sees, for its materials. */
  async start(sample = useStore.getState().design): Promise<void> {
    await this.renderer.init();
    if (this.cleanup.signal.aborted) return;
    this.studio = buildStudio(this.scene, this.renderer);
    this.show(sample);
    this.place(this.request.to);
    this.pipeline = this.buildPipeline();
    this.listen();
    await new Promise<void>((resolve) => {
      this.renderer.setAnimationLoop((time) => {
        this.frame(time / 1000);
        resolve();
      });
    });
  }

  /** Shows the open design in a place on the page. Resolves with the first picture of it. */
  attach(host: HTMLElement, exhibit: Exhibit | null = null): Promise<void> {
    const { design, flipped, angle, fitted, centred } = useStore.getState();
    this.host = host;
    this.exhibit = exhibit;
    this.focused = null;
    this.fits = '';
    this.reached = Number.NaN;
    this.still = 0;
    this.entering = exhibit !== null && !stillness();
    this.explode = this.entering ? ENTRANCE : useStore.getState().explode;
    this.controls.minDistance = exhibit ? 0.7 : 0;
    this.controls.maxDistance = exhibit ? 40 : Number.POSITIVE_INFINITY;
    host.appendChild(this.renderer.domElement);
    this.measure();
    if (design !== this.design || flipped !== this.flipped) this.show();
    Object.assign(this, { request: angle, fitted, centred, flight: null, pivot: null, unseen: false });
    this.camera.aspect = 1;
    this.place(angle.to);
    this.slide(1);
    this.resizer.observe(host);
    if (exhibit) this.resizer.observe(exhibit.clear);
    this.resize(this.sharpness.ratio);
    this.wake();
    return new Promise((resolve) => {
      this.arrived = resolve;
    });
  }

  /** Takes it off the page, unless it is somewhere else already. It stays ready for the next time. */
  detach(host: HTMLElement) {
    if (this.host !== host) return;
    this.release();
    this.propose(null);
    this.hold(false);
    this.point(null);
    this.pointer = null;
    this.renderer.domElement.remove();
    this.host = null;
    if (this.exhibit) {
      this.exhibit = null;
      this.controls.autoRotate = false;
      this.reached = Number.NaN;
    }
    this.measure();
    this.slide(1);
  }

  /** Lets go of those who wait for a picture or a film. */
  private release() {
    this.asked?.(null);
    this.asked = null;
    this.film?.done(new Error('The 3D view was closed'));
    this.resizer.disconnect();
    this.arrived?.();
    this.arrived = null;
  }

  /** The view as it is now, as a PNG with twice the dots. It is taken with the next frame. */
  picture(): Promise<Blob | null> {
    return new Promise((resolve) => {
      this.asked = resolve;
      this.wake();
    });
  }

  // ------------------------------------------------------------ for building in the picture

  /** While something is held, a drag does not turn the view. */
  hold(on: boolean) {
    this.controls.enabled = !on;
  }

  /** Another cursor than the usual one, or null for that. */
  point(cursor: string | null) {
    if (cursor === this.cursor) return;
    this.cursor = cursor;
    this.renderer.domElement.style.cursor = cursor ?? '';
  }

  /** Where the picture is, for events on it. */
  get canvas() {
    return this.renderer.domElement;
  }

  /** The next change of the design does not move the camera. */
  keep() {
    this.kept = true;
  }

  private ray({ clientX: x, clientY: y }: { clientX: number; clientY: number }) {
    const box = this.renderer.domElement.getBoundingClientRect();
    const at = new Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
    this.raycaster.setFromCamera(at, this.camera);
    return this.raycaster;
  }

  /** What is under the pointer and the point of the design where it is met. */
  hit(e: { clientX: number; clientY: number }): { id: string; at: Vec3 } | null {
    const found = this.view?.pick(this.ray(e), this.block.enabled ? this.plane : null);
    return found && this.view ? { id: found.id, at: this.view.toDesign(found.at) } : null;
  }

  /** The point under the pointer at some height. */
  onLevel(e: { clientX: number; clientY: number }, z: number): Point | null {
    return this.view?.onLevel(this.ray(e).ray, z) ?? null;
  }

  /** The height of the pointer beside an upright line. */
  onUpright(e: { clientX: number; clientY: number }, at: Point): number | null {
    return this.view?.onUpright(this.ray(e).ray, at) ?? null;
  }

  /** How far along a line the pointer is, mm from a point on it. */
  onLine(e: { clientX: number; clientY: number }, at: Vec3, way: Vec3): number | null {
    return this.view?.onLine(this.ray(e).ray, at, way) ?? null;
  }

  /** Where a point of the design is in the picture, in pixels. Null when it is behind the camera. */
  project(p: Vec3): Point | null {
    if (!this.view) return null;
    this.camera.updateMatrixWorld();
    const at = this.view.toWorld(p).project(this.camera);
    if (at.z > 1) return null;
    const { width: w, height: h } = this.room;
    return { x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h };
  }

  /**
   * Where a point of a part is in the picture, when the part goes along with a level of the design. Null when it
   * is behind the camera, or cut away. `hidden` says whether a plate stands in front of it.
   */
  spot(p: Vec3, level: number): (Point & { hidden: boolean }) | null {
    if (!this.view) return null;
    const at = this.view.toWorldWith(p, level);
    if (this.block.enabled && this.plane.distanceToPoint(at) < -0.01) return null;
    const hidden = this.view.hides(this.camera.position, at, this.block.enabled ? this.plane : null);
    at.project(this.camera);
    if (at.z > 1) return null;
    const { width: w, height: h } = this.room;
    return { x: ((at.x + 1) / 2) * w, y: ((1 - at.y) / 2) * h, hidden };
  }

  /** The side of the design that one sees: 1 from above, or from the front, and -1 from the other side. */
  get side(): 1 | -1 {
    if (!this.view) return 1;
    const way = this.camera.position.clone().sub(this.controls.target);
    const up = new Vector3().setFromMatrixColumn(this.view.frame(), 2);
    return way.dot(up) < 0 ? -1 : 1;
  }

  /** How large a millimetre is there, in pixels, and how much one looks along the heights, from 0 to 1. */
  scaleAt(p: Vec3): { k: number; along: number } {
    if (!this.view) return { k: 1, along: 0 };
    const at = this.view.toWorld(p);
    const sight = at.clone().sub(this.camera.position);
    const depth = sight.dot(this.camera.getWorldDirection(new Vector3()));
    const tan = Math.tan((FIELD * Math.PI) / 360);
    const up = this.view
      .toWorld([p[0], p[1], p[2] + 1])
      .sub(at)
      .normalize();
    return {
      k: (this.view.millimetre * this.room.height) / (2 * tan * Math.max(1e-6, depth)),
      along: Math.abs(up.dot(sight.normalize())),
    };
  }

  /** Shows something that is not in the design yet: a small design with it, and the ids that are new. */
  propose(design: Design | null, fresh: string[] = [], clash = false) {
    const { guest, view } = this;
    if (!design || !view) {
      if (!guest) return;
      guest.view.dispose();
      this.guest = null;
      return this.wake();
    }
    this.wake();
    const same = guest && fresh.length === guest.fresh.size && fresh.every((id) => guest.fresh.has(id));
    if (same && guest.view.follow(design, analyse(design).staffs)) {
      guest.clash = clash;
      return;
    }
    guest?.view.dispose();
    const ids = new Set(fresh);
    this.guest = {
      ...{ fresh: ids, clash },
      view: new DesignView(design, analyse(design), this.flipped, { view, fresh: ids }),
    };
  }

  // ------------------------------------------------------------

  /** Makes a film, one picture with each frame that the browser gives. Another one that is still going on ends. */
  shoot(film: Film): Promise<void> {
    this.film?.done(new Error('Another film was started'));
    if (!this.view) return Promise.reject(new Error('The 3D view is not running'));
    const { camera, controls } = this;
    const before = { eye: camera.position.clone(), aim: controls.target.clone() };
    const { aspect, fov } = camera;
    this.flight = null;
    return new Promise((resolve, reject) => {
      const done = (error?: Error) => {
        this.film = null;
        camera.position.copy(before.eye);
        controls.target.copy(before.aim);
        Object.assign(camera, { aspect, fov });
        camera.updateProjectionMatrix();
        this.resized = true;
        this.wake();
        if (error) reject(error);
        else resolve();
      };
      this.film = { film, done, seat: this.seats(film) };
    });
  }

  /** Where the camera is at each second of a film. */
  private seats(film: Film): (seconds: number) => void {
    const { camera, controls, touched } = this;
    const aspect = film.width / film.height;
    const tall = Math.tan((FIELD * Math.PI) / 360);
    if (film.turn === 'still' && touched) {
      // As it is now. A narrower picture shows more above and below, so that nothing is lost at the sides.
      camera.fov = (Math.atan(tall * Math.max(1, camera.aspect / aspect)) * 360) / Math.PI;
      return () => undefined;
    }
    const way = touched
      ? camera.position.clone().sub(controls.target).normalize()
      : this.wayOf(useStore.getState().angle.to);
    // Not from straight above, because there the picture would only spin.
    if (film.turn !== 'still') way.setY(Math.min(Math.max(way.y, 0.12), 0.8)).normalize();
    const points = this.silhouette();
    const low = Math.min(...points.map((p) => p.y));
    const high = Math.max(...points.map((p) => p.y));
    const aim = new Vector3(0, (low + high) / 2, 0);
    const far = distanceFor(points, aim, way, film, { wide: tall * aspect, tall });
    return (seconds) => {
      camera.position.copy(aim).addScaledVector(around(way, turnedAt(film, seconds)), far);
      controls.target.copy(aim);
    };
  }

  private shot({ film, seat, done }: NonNullable<Viewport['film']>) {
    const seconds = film.next();
    if (seconds === 'wait') return;
    if (seconds === 'end') return done();
    const { camera, renderer } = this;
    this.update({ selection: [], hovered: null, faults: new Set() });
    this.slice();
    renderer.setPixelRatio(1);
    renderer.setSize(film.width, film.height, false);
    camera.aspect = film.width / film.height;
    seat(seconds);
    camera.position.y = Math.max(camera.position.y, FLOOR_Y + 0.1);
    camera.lookAt(this.controls.target);
    camera.updateProjectionMatrix();
    this.draw();
    film.take(renderer.domElement);
  }

  private expose(resolve: (picture: Blob | null) => void) {
    const { width, height } = this.room;
    if (width === 0 || height === 0) return resolve(null);
    const fine = 2 * Math.max(1, window.devicePixelRatio);
    this.renderer.setPixelRatio(Math.min(fine, 4096 / Math.max(width, height)));
    this.renderer.setSize(width, height);
    this.draw();
    // The canvas has to be read before the browser shows it, so there is no waiting in between.
    this.renderer.domElement.toBlob(resolve, 'image/png');
    this.resized = true;
  }

  dispose() {
    this.cleanup.abort();
    this.release();
    this.controls.dispose();
    this.renderer.domElement.remove();
    this.batch?.dispose();
    if (this.pipeline) {
      this.renderer.setAnimationLoop(null);
      this.pipeline.dispose();
      this.renderer.dispose();
    }
  }

  /** What a cut shows of the backs of walls needs the materials themselves. */
  private readonly bare = new MeshBasicNodeMaterial();
  private shapes: ReturnType<typeof pass> | null = null;

  private buildPipeline() {
    // A first pass finds depth and normals, from which corners and crevices get their soft shade.
    const shapes = pass(this.scene, this.camera);
    shapes.transparent = false;
    shapes.setMRT(mrt({ output: normalView }));
    this.shapes = shapes;
    const shade = ao(shapes.getTextureNode('depth'), shapes.getTextureNode(), this.camera);
    shade.resolutionScale = 0.5;
    shade.radius.value = 0.2;
    const image = pass(this.scene, this.camera, { samples: 4 });
    image.contextNode = builtinAOContext(shade.getTextureNode().sample(screenUV).r);
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = image;
    return pipeline;
  }

  /** Builds the model of the design as it is now, or of a sample. */
  private show(sample?: Design) {
    simulation.catchUp();
    const { design: own, flipped } = useStore.getState();
    const design = sample ?? own;
    this.design = design;
    this.flipped = flipped;
    this.propose(null);
    this.view?.dispose();
    this.batch?.dispose();
    this.view = new DesignView(design, analyse(design), flipped);
    this.batch = new Batch(this.view.root);
    this.block.add(this.view.root, this.batch.group);
    this.studio?.fit(this.view.size.radius);
    this.sharpness.restart();
    this.update();
    this.applyPaint();
    this.measureReach();
    this.xrayed = false;
  }

  /** On show the front is always cut away, whatever that is. */
  private get sideways() {
    return !this.exhibit && this.view?.size.upright === true;
  }

  /** Along the way to the viewer when it lies, and sideways when it stands and shows its face. */
  private measureReach() {
    const axis = this.sideways ? 'x' : 'z';
    const along = this.view?.outline().map((p) => p[axis]) ?? [];
    this.reach = [Math.min(...along), Math.max(...along)];
    this.reached = this.explode;
  }
  /** How far the levels were apart when that was looked up. */
  private reached = 0;

  private update(marks?: Pick<Parameters<DesignView['update']>[0], 'selection' | 'hovered' | 'faults'>) {
    const s = useStore.getState();
    const { explode } = this;
    const { cover, selection, hovered } = s;
    const design = s.draft ?? s.design;
    if (this.guest) {
      const { view, fresh, clash } = this.guest;
      const none = { selection: [], hovered: null, hidden: [] };
      view.update({ explode, cover: 'solid', ...none, faults: clash ? fresh : new Set() });
    }
    return (
      this.view?.update({
        ...{ explode, cover, selection, hovered, hidden: design.hidden },
        faults: analyse(design).faults,
        ...marks,
        ...(this.exhibit ? this.onShow() : {}),
      }) ?? false
    );
  }

  /** On show nothing is marked. What is looked at stays as it is, and the others step back. */
  private onShow(): Partial<Parameters<DesignView['update']>[0]> {
    const { design, selection } = useStore.getState();
    const { xray } = useShow.getState();
    const view = this.view as DesignView;
    if (xray && !this.xrayed) view.tint(tintOf(design));
    this.xrayed = xray;
    const ids = selection.length > 0 ? view.belonging(selection) : null;
    const marks = { hovered: null, faults: new Set<string>(), selection: xray ? selection : [] };
    return { ...marks, xray, focus: ids && { ids, behind: this.side < 0 } };
  }

  private applyPaint() {
    const { design, paint } = useStore.getState();
    this.painted = paint;
    this.view?.paint(paintOf(design, paint));
  }

  /** Cuts the model open where the slider is. */
  private slice() {
    const { cut } = useStore.getState();
    this.block.enabled = cut !== null;
    if (cut !== null) {
      if (Number.isNaN(this.reached) || (this.exhibit && this.reached !== this.explode)) this.measureReach();
      const [low, high] = this.reach;
      const upright = this.sideways;
      const at = upright ? low + (high - low) * cut : high - (high - low) * cut;
      this.plane.normal.set(upright ? 1 : 0, 0, upright ? 0 : -1);
      this.plane.constant = upright ? -at : at;
    }
    openMetals(cut === null ? null : this.plane);
    if (this.shapes) this.shapes.overrideMaterial = cut === null ? this.bare : null;
  }

  /** From the model towards the camera, for each of the usual sides. */
  private wayOf(angle: Angle): Vector3 {
    const view = this.view as DesignView;
    const { flipped, design } = useStore.getState();
    const high = view.size.tall && angle === 'free' && !view.size.upright;
    const way = high ? FROM_GROUND.clone() : VIEWS[view.size.upright ? 'upright' : 'flat'][angle].clone();
    // A dial is read from straight in front.
    const dial = design.parts.find((p) => p.kind === 'hand' && (p.faces === 'down') === flipped);
    if (dial && angle === 'free' && !view.size.upright) way.x = 0;
    return way.normalize();
  }

  /** Points all over the model. What is cut away needs no room. */
  private silhouette(): Vector3[] {
    const points = (this.view as DesignView).outline();
    if (this.block.enabled)
      for (const p of points) {
        const off = this.plane.distanceToPoint(p);
        if (off < 0) p.addScaledVector(this.plane.normal, -off);
      }
    return points;
  }

  /** Where to stand and what to look at, so that the model just fills the window from this side. */
  private station(angle: Angle, way = this.wayOf(angle)): { eye: Vector3; aim: Vector3 } {
    const view = this.view as DesignView;
    const right = new Vector3(0, 1, 0).cross(way).normalize();
    const up = way.clone().cross(right);
    const { width: w, height: h } = this.zone;
    const tan = Math.tan((FIELD * Math.PI) / 360);
    const free = (all: number, margin: number) => Math.max(0.6, 1 - (2 * margin) / Math.max(1, all));
    const margin = this.exhibit ? AIR : MARGIN;
    const whole = this.room.height;
    const wide = tan * (whole > 0 ? w / whole : 1.4) * free(w, margin.x);
    const tall = tan * (whole > 0 ? h / whole : 1) * free(h, margin.y);
    // What is nearer looks larger, so each point asks for room by its depth as well.
    const ends = { right: -1e9, left: -1e9, top: -1e9, bottom: -1e9 };
    for (const p of this.silhouette()) {
      const [x, y, z] = [p.dot(right), p.dot(up), p.dot(way)];
      ends.right = Math.max(ends.right, x + z * wide);
      ends.left = Math.max(ends.left, -x + z * wide);
      ends.top = Math.max(ends.top, y + z * tall);
      ends.bottom = Math.max(ends.bottom, -y + z * tall);
    }
    // On show it turns around its own middle, so it gets as much room on both sides of that.
    if (this.exhibit) ends.right = ends.left = Math.max(ends.right, ends.left);
    const far = Math.max((ends.right + ends.left) / (2 * wide), (ends.top + ends.bottom) / (2 * tall));
    const middle = right
      .multiplyScalar((ends.right - ends.left) / 2)
      .addScaledVector(up, (ends.top - ends.bottom) / 2);
    const eye = middle.clone().addScaledVector(way, far);
    const flat = Math.hypot(way.x, way.z);
    if (this.exhibit && flat > 0.3)
      return { eye, aim: eye.clone().addScaledVector(way, -Math.hypot(eye.x, eye.z) / flat) };
    // The camera turns around the middle of the model, not around a point in front of it.
    const height = FLOOR_Y + view.size.height / 2;
    const depth = Math.min(far * 0.98, Math.max(far * 0.3, eye.distanceTo(new Vector3(0, height, 0))));
    return { eye, aim: eye.clone().addScaledVector(way, -depth) };
  }

  private place(angle: Angle) {
    const { eye, aim } = this.station(angle);
    this.camera.position.copy(eye);
    this.controls.target.copy(aim);
    this.touched = false;
    this.zoomed = false;
    this.wake();
  }

  private flyTo(angle: Angle) {
    if (stillness()) return this.place(angle);
    const { eye, aim } = this.station(angle);
    this.touched = false;
    this.zoomed = false;
    this.glide(eye, aim);
  }

  private glide(to: Vector3, aimTo: Vector3) {
    if (stillness()) {
      this.camera.position.copy(to);
      this.controls.target.copy(aimTo);
      return this.wake(false);
    }
    this.flight = {
      ...{ from: this.camera.position.clone(), to, t: 0 },
      ...{ aimFrom: this.controls.target.clone(), aimTo },
    };
    this.wake(false);
  }

  // ------------------------------------------------------------ on show

  /** Shows all of it again, or what is looked at, from where the camera stands now. */
  private refit(glide = true) {
    const { flight } = this;
    const way = (flight?.to ?? this.camera.position).clone().sub(flight?.aimTo ?? this.controls.target);
    const { eye, aim } = this.focused
      ? this.closeUp(this.focused, way.normalize())
      : this.station('free', way.normalize());
    if (glide) return this.glide(eye, aim);
    this.flight = null;
    this.camera.position.copy(eye);
    this.controls.target.copy(aim);
  }

  /** Where to stand to look at one part. */
  private closeUp(id: string, way: Vector3): { eye: Vector3; aim: Vector3 } {
    const all = this.station('free', way);
    const box = this.view?.boxOf([id]);
    if (!box) return all;
    const aim = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2;
    const share = Math.min(this.zone.width, this.zone.height) / Math.max(1, this.room.height);
    // Something small keeps some of its surroundings, and nothing is seen from further away than all of it.
    const far = (radius * 1.15 + 0.35) / (Math.tan((FIELD * Math.PI) / 360) * Math.max(0.2, share));
    return { eye: aim.clone().addScaledVector(way, Math.min(far, all.eye.distanceTo(all.aim))), aim };
  }

  /** Follows what the page asks for. */
  private present(dt: number) {
    const s = useStore.getState();
    const [id = null] = s.selection;
    if (id !== this.focused) {
      this.focused = id;
      this.zoomed = false;
      this.refit();
    }
    this.still = Math.max(0, this.still - dt);
    const { turntable, tour } = useShow.getState();
    this.controls.autoRotateSpeed = TURNTABLE.speed;
    this.controls.autoRotate =
      turntable && !id && tour === null && !this.flight && !this.entering && this.still === 0;
    if (this.slide(1 - Math.exp(-dt * 8))) this.wake(false);
  }

  /** Moves the camera sideways until what is selected is in the middle, as near and from the same side as now. */
  private centre() {
    const aim = this.view?.middleOf(useStore.getState().selection);
    if (!aim) return;
    const { target } = this.controls;
    const to = this.camera.position.clone().add(aim).sub(target);
    this.touched = true;
    this.glide(to, aim);
  }

  /**
   * The controls turn the camera around the middle of the picture. Moving it along with the point that should
   * have stood still makes that point the one it turns around.
   */
  private turnAround() {
    if (!this.pivot || this.flight) return;
    const turn = this.camera.quaternion.clone().multiply(this.facing.clone().invert());
    const { target } = this.controls;
    const arm = this.pivot.clone().sub(target);
    const shift = arm.clone().sub(arm.applyQuaternion(turn));
    if (shift.lengthSq() < 1e-14) return;
    this.camera.position.add(shift);
    target.add(shift);
  }

  /** Moves the camera with the model, from where that lay before to where it is now. */
  private goAlong(from: Matrix4) {
    if (!this.view) return;
    const move = this.view.frame().multiply(from.invert());
    this.flight = null;
    this.camera.position.applyMatrix4(move);
    this.controls.target.applyMatrix4(move);
  }

  private frame(now: number) {
    const raw = this.lastTime === 0 ? 1 / 60 : now - this.lastTime;
    this.lastTime = now;
    const dt = Math.min(Math.max(raw, 0), 0.05);
    const s = useStore.getState();
    if (!this.view) return;
    // With no place to be shown in nothing is drawn, once the materials are ready.
    if (!this.host || s.start) {
      if (this.warmth++ < WARM_UP) this.draw();
      return;
    }
    if (this.film) {
      const { film } = this;
      try {
        return this.shot(film);
      } catch (error) {
        return film.done(error as Error);
      }
    }
    if (this.unseen && !this.asked && this.warmth >= WARM_UP) return;
    if (s.design !== this.design || s.flipped !== this.flipped) {
      const before = this.view.size;
      const [from, turned] = [this.view.frame(), s.flipped !== this.flipped];
      this.show();
      const { size } = this.view;
      const stood = size.upright !== before.upright;
      // The model is laid in the middle of the table again. Where someone has chosen what to look at, the camera
      // goes along, so that nothing moves in the picture.
      if ((this.kept || this.touched) && !stood && !turned && s.fitted === this.fitted) this.goAlong(from);
      // A design that has grown is seen from further away.
      const grown = !this.kept && (Math.abs(size.radius / before.radius - 1) > 0.05 || stood);
      this.touched ||= this.kept;
      this.kept = false;
      if (s.fitted !== this.fitted || s.angle !== this.request || grown) {
        this.request = s.angle;
        this.fitted = s.fitted;
        this.flyTo(s.angle.to);
      }
    }
    // A drag that is not over yet, here or in a drawing.
    const shown = s.draft ?? s.design;
    if (shown !== this.view.design && this.view.follow(shown, analyse(shown).staffs)) this.wake();
    if (s.angle !== this.request) {
      this.request = s.angle;
      this.flyTo(s.angle.to);
    }
    if (s.centred !== this.centred) {
      this.centred = s.centred;
      if (!this.exhibit) this.centre();
    }
    if (s.paint !== this.painted) this.applyPaint();
    if (s.explode !== this.explode) {
      this.explode += (s.explode - this.explode) * (1 - Math.exp(-dt * (this.entering ? 2.6 : 9)));
      if (Math.abs(s.explode - this.explode) < 0.002) this.explode = s.explode;
      this.wake();
    }
    if (Math.abs(s.explode - this.explode) < 0.004) this.entering = false;
    if (this.exhibit) this.present(dt);
    this.mark();
    this.controls.update(dt);
    this.turnAround();
    if (this.flight) this.wake(false);
    if ((s.running && s.draft === null) || this.warmth < WARM_UP) this.wake();
    if (this.left === 0) return this.rest();
    this.left--;
    if (this.update()) this.wake();
    const opened = this.block.enabled;
    this.slice();
    if (this.exhibit) {
      if (s.explode !== this.explode && !this.entering && !this.zoomed && !this.flight) this.refit(false);
    } else {
      if (opened !== this.block.enabled && !this.touched) this.flyTo(s.angle.to);
      // Pulled apart it needs more room, as long as nobody has chosen another place to look from.
      if (s.explode !== this.explode && !this.touched && !this.flight) this.place(s.angle.to);
    }
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / 0.9);
      const eased = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.camera.position.lerpVectors(f.from, f.to, eased);
      this.controls.target.lerpVectors(f.aimFrom, f.aimTo, eased);
      if (f.t === 1) this.flight = null;
    }
    if (this.fine) this.resized = true;
    this.fine = false;
    if (this.resized) this.resize(this.sharpness.ratio);
    this.camera.position.y = Math.max(this.camera.position.y, FLOOR_Y + 0.1);
    this.camera.lookAt(this.controls.target);
    this.facing.copy(this.camera.quaternion);
    if (this.asked) {
      this.expose(this.asked);
      this.asked = null;
    } else this.draw();
    this.drawn?.();
    this.arrived?.();
    this.arrived = null;
    this.warmth++;
    if (this.sharpness.count(raw)) this.resized = true;
  }

  /** Nothing moves: one last fine picture, and then none until something changes. */
  private rest() {
    const best = Math.min(window.devicePixelRatio, 2);
    if (this.fine || this.sharpness.ratio >= best) return;
    this.fine = true;
    this.resize(best);
    this.draw();
  }

  /** Marks what is under the pointer, as the drawings do. */
  private mark() {
    const { pointer } = this;
    if (!pointer || !this.view) return;
    this.pointer = null;
    const { hovered, set, tool } = useStore.getState();
    if (this.cursor !== null || tool !== 'select') return;
    const id = this.under(pointer);
    this.renderer.domElement.style.cursor = id ? 'pointer' : this.exhibit ? 'grab' : '';
    if (id !== hovered) set({ hovered: id });
  }

  private under({ x, y }: { x: number; y: number }): string | null {
    return this.hit({ clientX: x, clientY: y })?.id ?? null;
  }

  private resize(pixelRatio: number) {
    this.resized = false;
    const { width, height } = this.room;
    if (width === 0 || height === 0) return;
    const before = this.camera.aspect;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.exhibit) {
      const { width: w, height: h } = this.zone;
      const fits = `${Math.round(w)} ${Math.round(h)} ${height}`;
      if (fits !== this.fits && !this.zoomed) this.refit(this.fits !== '');
      this.fits = fits;
    } else if (Math.abs(before / this.camera.aspect - 1) > 0.05) this.flyTo(this.request.to);
  }

  /** The sizes that the model on show was fitted to. */
  private fits = '';

  private listen() {
    const canvas = this.renderer.domElement;
    const { signal } = this.cleanup;
    let pressed = { x: 0, y: 0 };
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        pressed = { x: e.clientX, y: e.clientY };
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.buttons === 0) this.pointer = { x: e.clientX, y: e.clientY };
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerleave',
      () => {
        this.pointer = null;
        useStore.getState().set({ hovered: null });
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        if (Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 4) return;
        if (e.button === 2) this.menu?.(e, this.under({ x: e.clientX, y: e.clientY }));
        if (e.button !== 0) return;
        if (this.click?.(e)) return;
        const { select, set } = useStore.getState();
        set({ tool: 'select' });
        const id = this.under({ x: e.clientX, y: e.clientY });
        if (e.shiftKey || !press(id)) select(id, e.shiftKey);
      },
      { signal },
    );
    canvas.addEventListener(
      'dblclick',
      () => !this.exhibit && useStore.getState().tool === 'select' && centreOnSelection(),
      { signal },
    );
  }
}
