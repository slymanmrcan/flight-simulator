import type { WebGLRenderer } from 'three';
import type { FrameContext } from '@/core/Engine';

/**
 * F3 developer overlay. Starts with render stats; physics/flight fields
 * are added via `setExtra` as those systems come online.
 */
export class DebugOverlay {
  private readonly el: HTMLDivElement;
  private visible = false;
  private accum = 0;
  private frames = 0;
  private fps = 0;
  private frameMs = 0;
  private extra: Record<string, string> = {};

  constructor(private readonly renderer: WebGLRenderer) {
    this.el = document.createElement('div');
    this.el.className = 'debug-overlay';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle(force?: boolean): void {
    this.visible = force ?? !this.visible;
    this.el.hidden = !this.visible;
    this.frames = 0;
    this.accum = 0;
  }

  setExtra(key: string, value: string): void {
    this.extra[key] = value;
  }

  get recentFps() {
    return Math.round(this.fps);
  }

  update(ctx: FrameContext, collectExtras: () => void): void {
    this.accum += ctx.frameDt;
    this.frames++;
    // Keep only the frame counter alive for the pause menu on devices without F3.
    if (this.accum < (this.visible ? 0.25 : 1)) return;
    this.fps = this.frames / this.accum;
    this.frameMs = (this.accum / this.frames) * 1000;
    this.accum = 0;
    this.frames = 0;
    if (!this.visible) return;
    collectExtras();

    const info = this.renderer.info;
    const canvas = this.renderer.domElement;
    const lines = [
      `FPS        ${this.fps.toFixed(0)}`,
      `Frame      ${this.frameMs.toFixed(2)} ms`,
      `Buffer     ${canvas.width} × ${canvas.height}`,
      `Draw calls ${info.render.calls}`,
      `Triangles  ${info.render.triangles.toLocaleString('tr-TR')}`,
      `Geometries ${info.memory.geometries}`,
      `Textures   ${info.memory.textures}`,
    ];
    for (const [k, v] of Object.entries(this.extra)) lines.push(`${k.padEnd(10)} ${v}`);
    this.el.textContent = lines.join('\n');
  }
}
