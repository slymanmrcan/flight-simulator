import {
  ACESFilmicToneMapping,
  LinearSRGBColorSpace,
  PCFShadowMap,
  PerspectiveCamera,
  RGBFormat,
  Scene,
  SRGBColorSpace,
  Timer,
  UnsignedInt101111Type,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { createFlightOutput } from './FlightOutput';
import { QUALITY, type Quality } from './quality';

export interface FrameContext {
  /** Seconds to simulate, clamped after stalls. */
  dt: number;
  /** Unclamped render interval for the F3 performance counters. */
  frameDt: number;
  /** Seconds since engine start (excluding pauses). */
  elapsed: number;
  /** Frame rate limit in force for this frame. */
  targetFps: number;
}

export type UpdateFn = (ctx: FrameContext) => void;

/** Upper bound for a single frame's dt to avoid spiral-of-death after tab switches. */
const MAX_FRAME_DT = 0.1;

/** Limit only the WebGL drawing buffer. The overlay retains native text resolution. */
export function renderPixelRatio(width: number, height: number, dpr: number, pixels: number) {
  return Math.min(dpr, 2, Math.sqrt(pixels / (width * height)));
}

/**
 * Owns the WebGL renderer, the main scene/camera and the render loop.
 * Systems register update callbacks; rendering happens after all updates.
 */
export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;

  private readonly timer = new Timer();
  private readonly hdr?: WebGLRenderTarget;
  private readonly output?: ReturnType<typeof createFlightOutput>;
  private readonly updates: UpdateFn[] = [];
  private readonly postRender: UpdateFn[] = [];
  private elapsed = 0;
  private running = false;
  private quality: Quality = QUALITY.medium;
  private scale = 1;
  private saving = false;
  private nextFrame = 0;
  private activeUntil = 0;
  parked = false;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      logarithmicDepthBuffer: false,
    });
    if (!this.renderer.capabilities.isWebGL2) {
      throw new Error('WebGL 2 desteklenmiyor.');
    }
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // The canvas is opaque. Packed HDR keeps highlights above 1 at four bytes per pixel.
    if (this.renderer.extensions.has('EXT_color_buffer_float')) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const samples = (format: number): Int32Array =>
        gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
      const color = samples(gl.R11F_G11F_B10F);
      const depth = samples(gl.DEPTH_COMPONENT24);
      this.hdr = new WebGLRenderTarget(1, 1, {
        format: RGBFormat,
        type: UnsignedInt101111Type,
        colorSpace: LinearSRGBColorSpace,
        samples: [4, 2].find((n) => color.includes(n) && depth.includes(n)) ?? 0,
        resolveDepthBuffer: false,
        storeMultisampledColorBuffer: false,
        storeMultisampledDepthBuffer: false,
      });
      this.output = createFlightOutput(this.hdr);
    }
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    // We reset render info manually so stats cover the whole frame.
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    // Wide near/far range: cockpit (0.1 m) to horizon (~60 km).
    this.camera = new PerspectiveCamera(60, 1, 0.1, 60000);

    this.timer.connect(document);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onInteraction);
    container.addEventListener('pointermove', this.onInteraction);
    container.addEventListener('wheel', this.onInteraction, { passive: true });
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
    this.nextFrame = 0;
    this.timer.reset();
    this.running = true;
    this.renderer.setAnimationLoop(this.frame);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onInteraction);
    this.container.removeEventListener('pointermove', this.onInteraction);
    this.container.removeEventListener('wheel', this.onInteraction);
    this.timer.dispose();
    this.hdr?.dispose();
    this.output?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Power saving also halves the frame rate. The caller redraws a paused picture. */
  setQuality(quality: Quality, scale: number, saving: boolean): void {
    if (this.saving !== saving) this.nextFrame = 0;
    this.saving = saving;
    if (this.quality === quality && this.scale === scale) return;
    this.quality = quality;
    this.scale = scale;
    this.resize();
  }

  get outputReady(): Promise<void> | undefined {
    return this.output?.ready;
  }

  get hdrActive(): boolean {
    return !!this.hdr && this.quality.rich;
  }

  get effects(): string {
    if (!this.hdr || !this.quality.rich) return 'Doğrudan';
    const aa = this.hdr.samples ? `MSAA ${this.hdr.samples}×` : 'SMAA';
    return `${aa} · Bloom · Renk`;
  }

  private readonly onInteraction = (event: Event): void => {
    if (event instanceof PointerEvent && !event.buttons) return;
    this.activeUntil = performance.now() + 1000;
  };

  private readonly frame = (time: number): void => {
    // Keep the cadence anchored to the previous deadline on 90/120/144 Hz displays.
    // Skipped refreshes must still count towards the next simulation delta.
    if (time + 0.5 < this.nextFrame) return;
    const targetFps = this.saving || (this.parked && time >= this.activeUntil) ? 30 : 60;
    const interval = 1000 / targetFps;
    // If a refresh arrived within the early tolerance, follow it. Otherwise
    // sub-ms clock drift can alternate 50 ms and 16 ms frames at the 30 FPS cap.
    if (time < this.nextFrame || time - this.nextFrame >= interval) this.nextFrame = time;
    this.nextFrame += interval;
    this.timer.update(time);
    const frameDt = Math.max(0, this.timer.getDelta());
    const dt = Math.min(frameDt, MAX_FRAME_DT);
    this.elapsed += dt;
    const ctx: FrameContext = { dt, frameDt, elapsed: this.elapsed, targetFps };

    for (const fn of this.updates) fn(ctx);

    this.draw();

    for (const fn of this.postRender) fn(ctx);
  };

  draw(): void {
    const { renderer, hdr, output } = this;
    renderer.info.reset();
    if (hdr && output && this.quality.rich) {
      renderer.setRenderTarget(hdr);
      renderer.render(this.scene, this.camera);
      output.render(renderer);
    } else {
      renderer.render(this.scene, this.camera);
    }
  }

  private readonly onResize = (): void => {
    this.resize();
    // A buffer resize clears the canvas, even while the animation loop is stopped.
    if (!this.running && !document.hidden && this.elapsed > 0) this.draw();
  };

  private resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const ratio = renderPixelRatio(w, h, window.devicePixelRatio, this.quality.pixels);
    this.renderer.setDrawingBufferSize(w, h, ratio * this.scale);
    const { width, height } = this.renderer.domElement;
    // setSize disposes the old storage. Do not keep full-size buffers for direct drawing.
    const { rich } = this.quality;
    this.hdr?.setSize(rich ? width : 1, rich ? height : 1);
    this.output?.resize();
  }
}
