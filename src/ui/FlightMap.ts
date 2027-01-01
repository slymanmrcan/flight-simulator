import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { gates, type Slalom } from '@/environment/Slalom';
import type { FlightState } from '@/physics/FlightDynamics';
import { DEEP_SEA } from '@/terrain/paintChart';
import { PLACES, describePlace, distanceAndBearing } from '@/terrain/places';
import type { Road } from '@/terrain/Settlements';
import { HALF, STEP, STRIDE } from '@/terrain/terrainData';
import { clamp } from '@/utils/math';

const MINI_RADIUS_M = 4000;
const MINI_INTERVAL_S = 1 / 15;
const OPEN_SPAN_M = 16000;
const MAX_SCALE = 0.16;
const ACCENT = '#ff8a1f';
const INK = '#102338';
const SEA = `rgb(${DEEP_SEA.join()})`;

const airfields = WORLD_RUNWAYS.map((runway) => ({
  ...runway.center,
  name: runway.name.split(' — ')[0],
  strip: `${runway.primaryDesignator}/${runway.reciprocalDesignator}`,
  runway,
}));

type Pose = Pick<FlightState, 'position' | 'heading'>;

/** World metres to canvas pixels: `scale` px/m about a centre, turned so `up` points upwards. */
export interface Projection {
  x: number;
  z: number;
  scale: number;
  up: number;
  width: number;
  height: number;
}

export function toCanvas(view: Projection, x: number, z: number): [number, number] {
  const dx = (x - view.x) * view.scale;
  const dz = (z - view.z) * view.scale;
  const cos = Math.cos(view.up);
  const sin = Math.sin(view.up);
  return [view.width / 2 + dx * cos + dz * sin, view.height / 2 + dz * cos - dx * sin];
}

/** Scale that shows the whole world, and a centre that never leaves it. */
export function fitView(view: Projection) {
  const smallest = Math.min(view.width, view.height) / (2 * HALF);
  view.scale = clamp(view.scale, smallest, Math.max(smallest, MAX_SCALE));
  const limit = (size: number) => Math.max(0, HALF - size / 2 / view.scale);
  view.x = clamp(view.x, -limit(view.width), limit(view.width));
  view.z = clamp(view.z, -limit(view.height), limit(view.height));
}

/** Zoom while the ground under the pointer stays put. */
export function zoomAt(view: Projection, factor: number, px: number, py: number) {
  const before = view.scale;
  view.scale *= factor;
  fitView(view);
  const shift = 1 / before - 1 / view.scale;
  view.x += (px - view.width / 2) * shift;
  view.z += (py - view.height / 2) * shift;
  fitView(view);
}

export class FlightMap {
  private readonly chart = document.createElement('canvas');
  private readonly mini = document.createElement('button');
  private readonly miniCanvas = document.createElement('canvas');
  private readonly full = document.createElement('div');
  private readonly canvas: HTMLCanvasElement;
  private readonly main = new Path2D();
  private readonly streets = new Path2D();
  private readonly view: Projection = { x: 0, z: 0, scale: 0, up: 0, width: 0, height: 0 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pose: Pose = { position: { x: 0, y: 0, z: 0 }, heading: 0 };
  private course: Slalom | undefined;
  private nextDraw = 0;
  private drawn = '';

  constructor(
    private readonly root: HTMLElement,
    pixels: Uint8ClampedArray,
    roads: readonly Road[],
    toggle: () => void,
  ) {
    this.chart.width = this.chart.height = STRIDE;
    const image = this.chart.getContext('2d')!;
    const target = image.createImageData(STRIDE, STRIDE);
    target.data.set(pixels);
    image.putImageData(target, 0, 0);
    for (const { width, line } of roads) {
      const path = width > 6 ? this.main : this.streets;
      line.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
    }

    this.mini.id = 'minimap';
    this.mini.title = 'Harita (M)';
    this.mini.setAttribute('aria-label', 'Haritayı aç');
    this.mini.append(this.miniCanvas);
    this.mini.onclick = () => {
      this.mini.blur();
      toggle();
    };
    this.full.id = 'chart';
    this.full.hidden = true;
    this.full.tabIndex = -1;
    this.full.setAttribute('role', 'dialog');
    this.full.setAttribute('aria-modal', 'true');
    this.full.setAttribute('aria-labelledby', 'chart-title');
    this.full.innerHTML = `
      <canvas></canvas>
      <header><h2 id="chart-title">Harita</h2><p id="chart-place"></p><p id="chart-runway"></p></header>
      <button id="chart-close" title="Haritayı kapat (M)">Uçuşa dön</button>
      <div class="chart-tools">
        <button id="chart-in" aria-label="Yakınlaş">+</button>
        <button id="chart-out" aria-label="Uzaklaş">−</button>
        <button id="chart-centre" aria-label="Uçağı ortala" title="Uçağı ortala"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="6"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/></svg></button>
      </div>`;
    root.insertBefore(this.mini, root.querySelector('.veil'));
    root.append(this.full);
    this.canvas = this.full.querySelector('canvas')!;
    const button = (id: string, action: () => void) => {
      this.full.querySelector<HTMLButtonElement>('#' + id)!.onclick = action;
    };
    button('chart-close', toggle);
    button('chart-in', () => this.zoom(1.5));
    button('chart-out', () => this.zoom(1 / 1.5));
    button('chart-centre', () => this.centre());
    this.attachPointers();
    new ResizeObserver(() => this.drawFull()).observe(this.canvas);
    new ResizeObserver(() => (this.drawn = '')).observe(this.miniCanvas);
  }

  private attachPointers() {
    const { canvas, pointers, view } = this;
    const at = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    canvas.onpointerdown = (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, at(e));
    };
    canvas.onpointermove = (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const now = at(e);
      const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        if (before && after) zoomAt(view, after / before, other.x, other.y);
      } else {
        view.x -= (now.x - last.x) / view.scale;
        view.z -= (now.y - last.y) / view.scale;
      }
      pointers.set(e.pointerId, now);
      this.drawFull();
    };
    const release = (e: PointerEvent) => pointers.delete(e.pointerId);
    canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
    canvas.ondblclick = () => this.centre();
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const { x, y } = at(e);
        zoomAt(view, Math.exp(-e.deltaY * 0.0015), x, y);
        this.drawFull();
      },
      { passive: false },
    );
  }

  private zoom(factor: number) {
    zoomAt(this.view, factor, this.view.width / 2, this.view.height / 2);
    this.drawFull();
  }

  /** Pan in screen widths and zoom by e-folds, for a gamepad. */
  steer(right: number, down: number, zoom: number) {
    const span = Math.min(this.view.width, this.view.height) / this.view.scale;
    this.view.x += right * span;
    this.view.z += down * span;
    this.zoom(Math.exp(zoom));
  }

  private centre() {
    this.view.x = this.pose.position.x;
    this.view.z = this.pose.position.z;
    this.drawFull();
  }

  /** Open or close the full map. The flight is paused while it is open. */
  show(open: boolean, pose: Readonly<Pose>, course?: Slalom) {
    this.mini.inert = open;
    if (this.full.hidden === !open) return;
    this.full.hidden = !open;
    this.pointers.clear();
    if (!open) return;
    this.remember(pose, course);
    const { x, z } = pose.position;
    this.full.querySelector('#chart-place')!.textContent = describePlace(x, z);
    const nearest = airfields.reduce((a, b) =>
      Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a,
    );
    this.full.querySelector('#chart-runway')!.textContent =
      `En yakın pist: ${nearest.name} · ${distanceAndBearing(nearest.x - x, nearest.z - z)}`;
    this.view.scale = Math.min(this.canvas.clientWidth, this.canvas.clientHeight) / OPEN_SPAN_M;
    this.centre();
    this.full.focus({ preventScroll: true });
  }

  private remember({ position, heading }: Readonly<Pose>, course?: Slalom) {
    this.pose = { position: { ...position }, heading };
    this.course = course;
  }

  /** Redraw the small map when the aircraft has visibly moved. */
  update(pose: Readonly<Pose>, elapsed: number, course?: Slalom) {
    if (elapsed < this.nextDraw) return;
    this.nextDraw = elapsed + MINI_INTERVAL_S;
    if (this.root.classList.contains('clean')) return;
    const { x, z } = pose.position;
    const key = [x / 4, z / 4, pose.heading * 180, course?.results.length ?? -1]
      .map(Math.round)
      .join();
    if (key === this.drawn) return;
    const size = this.miniCanvas.clientWidth;
    if (!size) return;
    this.drawn = key;
    this.remember(pose, course);
    const view = {
      x,
      z,
      scale: size / 2 / MINI_RADIUS_M,
      up: pose.heading,
      width: size,
      height: size,
    };
    const ctx = this.prepare(this.miniCanvas, view);
    this.drawGround(ctx, view);
    for (const place of Object.values(PLACES)) this.dot(ctx, view, place, 2);
    this.drawCourse(ctx, view);
    this.drawAircraft(ctx, view, 0.8);
    // North stays on the rim while the map turns with the aircraft.
    const rim = size / 2 - 9;
    const north = [
      size / 2 - Math.sin(pose.heading) * rim,
      size / 2 - Math.cos(pose.heading) * rim,
    ] as const;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(...north, 7.5, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'white';
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('K', north[0], north[1] + 0.5);
  }

  private drawFull() {
    const { canvas, view } = this;
    view.width = canvas.clientWidth;
    view.height = canvas.clientHeight;
    if (this.full.hidden || !view.width || !view.height) return;
    fitView(view);
    const ctx = this.prepare(canvas, view);
    this.drawGround(ctx, view);
    this.drawCourse(ctx, view);
    const taken: [number, number, number, number][] = [];
    const label = (text: string, x: number, y: number, size: number) => {
      ctx.font = `650 ${size}px system-ui, sans-serif`;
      const half = ctx.measureText(text).width / 2 + 3;
      const box: (typeof taken)[number] = [x - half, y - size, x + half, y + 3];
      if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]))
        return;
      taken.push(box);
      ctx.strokeStyle = '#ffffffd9';
      ctx.lineWidth = 3.5;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = INK;
      ctx.fillText(text, x, y);
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    const [ax, ay] = toCanvas(view, this.pose.position.x, this.pose.position.z);
    taken.push([ax - 14, ay - 14, ax + 14, ay + 14]);
    // Names under the panels would only be half readable.
    for (const panel of this.full.querySelectorAll('header, #chart-close, .chart-tools')) {
      const { left, top, right, bottom } = panel.getBoundingClientRect();
      taken.push([left, top, right, bottom]);
    }
    for (const place of Object.values(PLACES)) this.dot(ctx, view, place, 3);
    for (const field of airfields) {
      const [x, y] = toCanvas(view, field.x, field.z);
      const reach = (field.runway.lengthM / 2) * view.scale;
      const drop = Math.abs(Math.cos(field.runway.headingRad)) * reach + 18;
      label(`${field.name} · ${field.strip}`, x, y + drop, 13);
    }
    for (const place of Object.values(PLACES)) {
      const [x, y] = toCanvas(view, place.x, place.z);
      label(place.name, x, y - 8, 12);
    }
    this.drawAircraft(ctx, view, 1.25);
    this.drawScale(ctx, view);
  }

  private prepare(canvas: HTMLCanvasElement, view: Projection) {
    const ratio = Math.min(2, window.devicePixelRatio);
    const width = Math.round(view.width * ratio);
    const height = Math.round(view.height * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, view.width, view.height);
    return ctx;
  }

  private drawGround(ctx: CanvasRenderingContext2D, view: Projection) {
    const { scale } = view;
    ctx.save();
    // Draw in world metres. Pixel centres of the chart are terrain vertices.
    ctx.translate(view.width / 2, view.height / 2);
    ctx.rotate(-view.up);
    ctx.scale(scale, scale);
    ctx.translate(-view.x, -view.z);
    ctx.imageSmoothingQuality = 'high';
    const edge = -HALF - STEP / 2;
    ctx.drawImage(this.chart, edge, edge, STRIDE * STEP, STRIDE * STEP);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = '#8d7f70';
    ctx.lineWidth = Math.max(6, 0.8 / scale);
    ctx.stroke(this.streets);
    ctx.strokeStyle = '#6d5f52';
    ctx.lineWidth = Math.max(16, 2.6 / scale);
    ctx.stroke(this.main);
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = Math.max(9, 1.4 / scale);
    ctx.stroke(this.main);
    ctx.lineCap = 'butt';
    for (const { x, z, runway } of airfields) {
      const dx = (Math.sin(runway.headingRad) * runway.lengthM) / 2;
      const dz = (-Math.cos(runway.headingRad) * runway.lengthM) / 2;
      for (const [color, width, grow] of [
        ['white', 6, 1.5 / scale / runway.lengthM],
        [INK, 3.4, 0],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(runway.widthM, width / scale);
        ctx.beginPath();
        ctx.moveTo(x - dx * (1 + grow), z - dz * (1 + grow));
        ctx.lineTo(x + dx * (1 + grow), z + dz * (1 + grow));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private dot(
    ctx: CanvasRenderingContext2D,
    view: Projection,
    place: { x: number; z: number },
    radius: number,
  ) {
    ctx.beginPath();
    ctx.arc(...toCanvas(view, place.x, place.z), radius, 0, 7);
    ctx.fillStyle = 'white';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fill();
  }

  private drawCourse(ctx: CanvasRenderingContext2D, view: Projection) {
    if (!this.course) return;
    const passed = this.course.results.length;
    for (let i = passed; i < gates.length; i++) {
      ctx.beginPath();
      ctx.arc(...toCanvas(view, gates[i].x, gates[i].z), i === passed ? 4 : 2.5, 0, 7);
      ctx.fillStyle = i === passed ? ACCENT : '#38eaff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fill();
    }
  }

  private drawAircraft(ctx: CanvasRenderingContext2D, view: Projection, size: number) {
    ctx.save();
    ctx.translate(...toCanvas(view, this.pose.position.x, this.pose.position.z));
    ctx.rotate(this.pose.heading - view.up);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(9, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    ctx.fill();
    ctx.restore();
  }

  private drawScale(ctx: CanvasRenderingContext2D, view: Projection) {
    const km = [10, 5, 2, 1, 0.5].find((n) => n * 1000 * view.scale < 150) ?? 0.5;
    const length = km * 1000 * view.scale;
    const x = view.width / 2 - length / 2;
    const y = view.height - 18;
    for (const [color, width] of [
      ['white', 5],
      [INK, 2],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x, y);
      ctx.lineTo(x + length, y);
      ctx.lineTo(x + length, y - 6);
      ctx.stroke();
    }
    ctx.font = '650 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#ffffffd9';
    ctx.lineWidth = 3.5;
    const text = km < 1 ? '500 m' : km + ' km';
    ctx.strokeText(text, view.width / 2, y - 8);
    ctx.fillStyle = INK;
    ctx.fillText(text, view.width / 2, y - 8);
  }
}
