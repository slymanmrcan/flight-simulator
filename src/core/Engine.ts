import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Timer,
  WebGLRenderer,
} from 'three';

export interface FrameContext {
  /** Real (wall-clock) seconds since last frame, clamped. */
  dt: number;
  /** Seconds since engine start (excluding pauses). */
  elapsed: number;
}

export type UpdateFn = (ctx: FrameContext) => void;

/** Upper bound for a single frame's dt to avoid spiral-of-death after tab switches. */
const MAX_FRAME_DT = 0.1;

/**
 * Owns the WebGL renderer, the main scene/camera and the render loop.
 * Systems register update callbacks; rendering happens after all updates.
 */
export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;

  private readonly timer = new Timer();
  private readonly updates: UpdateFn[] = [];
  private readonly postRender: UpdateFn[] = [];
  private elapsed = 0;
  private running = false;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: false,
    });
    if (!this.renderer.capabilities.isWebGL2) {
      throw new Error('WebGL 2 desteklenmiyor.');
    }
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // We reset render info manually so stats cover the whole frame.
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    // Wide near/far range: cockpit (0.1 m) to horizon (~60 km).
    this.camera = new PerspectiveCamera(60, 1, 0.1, 60000);

    this.timer.connect(document);
    window.addEventListener('resize', this.onResize);
    this.onResize();
  }

  onUpdate(fn: UpdateFn): void {
    this.updates.push(fn);
  }

  onPostRender(fn: UpdateFn): void {
    this.postRender.push(fn);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.renderer.setAnimationLoop(this.frame);
  }

  stop(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.onResize);
    this.timer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private readonly frame = (time: number): void => {
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), MAX_FRAME_DT);
    this.elapsed += dt;
    const ctx: FrameContext = { dt, elapsed: this.elapsed };

    for (const fn of this.updates) fn(ctx);

    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);

    for (const fn of this.postRender) fn(ctx);
  };

  private readonly onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };
}
