import { Euler, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { EnvironmentQuery, FlightState } from '@/physics/FlightDynamics';
import { clamp, damp } from '@/utils/math';

/** Views in the order the camera key steps through them. */
export const VIEWS = {
  chase: { label: 'Takip', fov: 46, zoom: [0.68, 2.2] },
  cockpit: { label: 'Kokpit', fov: 68, zoom: [0.53, 1.3] },
  close: { label: 'Yakın takip', fov: 46, zoom: [0.68, 2.2] },
  wing: { label: 'Kanat', fov: 60, zoom: [0.4, 1.3] },
  orbit: { label: 'Serbest', fov: 46, zoom: [0.62, 8] },
} as const;
export type CameraView = keyof typeof VIEWS;
const ORDER = Object.keys(VIEWS) as CameraView[];

/** Vertical field of view of the outside cameras (degrees). */
export const FOV = { min: 36, max: 66, initial: 46 };
const ORBIT_START = 0.65;

/** Critically damped spring with an exact step for a constant target. */
class Spring {
  private rate = 0;
  value = 0;

  step(target: number, stiffness: number, dt: number, snap: boolean) {
    if (snap) {
      this.rate = 0;
      this.value = target;
    } else {
      const offset = this.value - target;
      const v = this.rate + stiffness * offset;
      const decay = Math.exp(-stiffness * dt);
      this.value = target + (offset + v * dt) * decay;
      this.rate = (this.rate - v * stiffness * dt) * decay;
    }
    return this.value;
  }
}

export class ChaseCamera {
  private readonly target = new Vector3();
  private readonly boom = new Quaternion();
  private readonly desiredBoom = new Quaternion();
  private readonly orbitAngles = new Euler(0, 0, 0, 'YXZ');
  private readonly offset = new Quaternion();
  private readonly heading = new Spring();
  private readonly elevation = new Spring();
  private readonly distance = new Spring();
  private readonly framing = new Spring();
  private following = false;
  private snap = true;
  private parked = true;
  private orbit = 0;
  private tilt = 0;
  private zoom = 1;
  private current: CameraView = 'chase';
  private fov = FOV.initial;
  /** World bearing the free camera is measured from, or null to take it from the aircraft. */
  private anchor: number | null = null;
  private readonly wingMount = new Vector3(-4.8, 1.3, 1.9);
  private readonly pointers = new Map<number, { x: number; y: number }>();
  /** Held zoom keys: -1 moves in, 1 moves out. */
  zoomInput = 0;
  private bank = 0;
  private vibration = 0;
  private readonly reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

  constructor(
    private readonly camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
    private readonly environment?: EnvironmentQuery,
  ) {
    this.applyLens();

    canvas.addEventListener('dblclick', () => this.recentre());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = this.pointers.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      const before = this.pinch();
      last.x = e.clientX;
      last.y = e.clientY;
      if (this.pointers.size > 1) {
        const after = this.pinch();
        if (before && after) this.zoomBy(before / after);
      } else this.look(dx * 0.006, dy * 0.005);
    });
    const release = (e: PointerEvent) => this.pointers.delete(e.pointerId);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('lostpointercapture', release);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(e.deltaY * 0.001));
      },
      { passive: false },
    );
  }

  /** Distance between the first two fingers. */
  private pinch() {
    const [a, b] = this.pointers.values();
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** Turn the view by radians, as a drag or a gamepad stick does. */
  look(yaw: number, tilt: number) {
    this.orbit += yaw;
    if (this.cockpit) this.orbit = clamp(this.orbit, -1.32, 1.32);
    const [low, high] = this.cockpit
      ? [-0.51, 0.76]
      : this.current === 'wing'
        ? [-0.9, 0.8]
        : this.current === 'orbit'
          ? [-1.3, 1.15]
          : [-1, 1.12];
    this.tilt = clamp(this.tilt + tilt, low, high);
  }

  private zoomBy(factor: number) {
    const [near, far] = VIEWS[this.current].zoom;
    this.zoom = clamp(this.zoom * factor, near, far);
  }

  recentre() {
    this.orbit = this.tilt = 0;
    this.zoom = 1;
    this.anchor = null;
  }

  reset() {
    this.recentre();
    this.vibration = this.bank = 0;
    this.following = false;
    this.parked = true;
    this.snap = true;
  }

  get cockpit() {
    return this.current === 'cockpit';
  }

  get view() {
    return this.current;
  }

  /** Fix the wing camera to the current airframe, just inboard of the left tip. */
  mountWing(spanM: number, tipAboveCgM: number) {
    this.wingMount.set(0.35 - spanM / 2, tipAboveCgM + 0.75, 1.9);
  }

  setView(view: CameraView) {
    // Reset the boom before leaving a seat.
    this.reset();
    this.parked = false;
    this.current = view;
    this.applyLens();
  }

  cycle(step = 1) {
    const next = ORDER.indexOf(this.current) + step;
    this.setView(ORDER[(next + ORDER.length) % ORDER.length]);
  }

  setFov(degrees: number) {
    this.fov = clamp(degrees, FOV.min, FOV.max);
    this.applyLens();
  }

  /** Drift slowly around the parked aircraft, with room for the menu on its left. */
  showcase(s: Readonly<FlightState>, seconds: number) {
    const { camera } = this;
    const wide = camera.aspect > 1.3;
    const yaw = s.heading + 0.72 + 0.26 * Math.sin(seconds * 0.07);
    const radius = (wide ? 14.5 : 17) + 1.4 * Math.sin(seconds * 0.05);
    const height = 1.9 + 0.7 * Math.sin(seconds * 0.043 + 1);
    camera.near = 0.8;
    camera.fov = 36;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.position.set(
      s.position.x + Math.sin(yaw) * radius,
      s.position.y + height,
      s.position.z - Math.cos(yaw) * radius,
    );
    const shift = wide ? 0.5 * radius * Math.tan((18 * Math.PI) / 180) * camera.aspect : 0;
    this.target.set(
      s.position.x + Math.cos(yaw) * shift,
      s.position.y + 1.1,
      s.position.z + Math.sin(yaw) * shift,
    );
    camera.lookAt(this.target);
  }

  private get mounted() {
    return this.cockpit || this.current === 'wing';
  }

  private applyLens() {
    const { camera, mounted } = this;
    // The chase boom leaves room for a longer near plane, preserving depth
    // precision where distant shorelines and paved strips meet the ground.
    const near = mounted ? 0.155 : 0.8;
    // Cameras fixed to the airframe already see wider, so they take half the
    // change and zoom with the lens. The others move along their boom.
    const change = this.fov - FOV.initial;
    const fov = VIEWS[this.current].fov + change * (mounted ? 0.5 : 1);
    const lens = mounted ? fov * this.zoom : fov;
    if (camera.fov === lens && camera.near === near) return;
    camera.fov = lens;
    camera.near = near;
    camera.updateProjectionMatrix();
  }

  update(s: Readonly<FlightState>, dt: number, followBody = false, turbulence = 0) {
    if (this.zoomInput) this.zoomBy(Math.exp(this.zoomInput * 1.1 * dt));
    this.applyLens();
    if (this.current === 'wing') {
      const { camera } = this;
      const { x, y, z, w } = s.orientation;
      camera.quaternion.set(x, y, z, w);
      camera.position.copy(this.wingMount).applyQuaternion(camera.quaternion).add(s.position);
      camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      this.orbitAngles.set(-0.2 - this.tilt, -0.62 - this.orbit, 0);
      camera.quaternion.multiply(this.offset.setFromEuler(this.orbitAngles));
      return;
    }
    if (this.cockpit) {
      const { x, y, z, w } = s.orientation;
      const camera = this.camera;
      camera.quaternion.set(x, y, z, w);
      camera.position.set(-0.184, 0.505, -0.012);
      // Small, band-limited mount vibration. Only the pilot eye moves. Keep
      // high RPM below the 30 Hz render mode's Nyquist frequency.
      if (!this.reducedMotion?.matches) {
        const rpm = clamp(s.rpm / 2700, 0, 1);
        this.vibration = (this.vibration + dt * (6 + 5 * rpm)) % 1;
        const phase = this.vibration * 2 * Math.PI;
        const engine = Math.min(1, s.rpm / 600) * (0.00052 - 0.00022 * rpm);
        const runway = s.onGround
          ? Math.min(1, Math.hypot(s.velocity.x, s.velocity.z) / 26) *
            (s.groundSurface === 'asphalt' ? 0.00053 : 0.0014)
          : 0;
        camera.position.y += Math.sin(phase) * (engine + runway);
        camera.position.x += Math.cos(phase) * engine * 0.55;
        if (!s.onGround && turbulence) {
          camera.position.y += Math.sin(phase) * turbulence * 0.0045;
          camera.position.x += Math.cos(phase) * turbulence * 0.002;
        }
      }
      camera.position.applyQuaternion(camera.quaternion).add(s.position);
      camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      this.orbitAngles.set(-0.11 - this.tilt, -this.orbit, 0);
      camera.quaternion.multiply(this.offset.setFromEuler(this.orbitAngles));
      return;
    }
    const free = this.current === 'orbit';
    if (free) {
      // The free camera holds its bearing while the aircraft turns underneath it.
      this.parked = followBody = this.following = false;
      this.anchor ??= s.heading + ORBIT_START;
    }
    // Keep translation locked to the CG. Lagging world position stretches the boom at speed.
    if (
      this.parked &&
      (s.throttle > 0.05 || Math.hypot(s.velocity.x, s.velocity.z) > 1 || !s.onGround)
    ) {
      // Automatically line up behind the aircraft even after an inspection on the apron.
      this.parked = false;
      this.tilt = this.orbit = 0;
    }
    const desired = (this.anchor ?? s.heading) + this.orbit + (this.parked ? 0.53 : 0);
    const current = this.heading.value;
    const shortest = current + Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
    const yaw = this.heading.step(shortest, 7, dt, this.snap);
    const climb = free ? 0 : clamp(s.pitch, -0.65, 0.65);
    const pitch = this.elevation.step(
      clamp((this.parked ? 0.14 : 0.245) + this.tilt - climb * 0.78, -1.4, 1.4),
      7,
      dt,
      this.snap,
    );
    const size = Math.max(1, 1.48 / this.camera.aspect);
    const radius = this.distance.step(
      (this.parked
        ? 12.8
        : this.current === 'close'
          ? 10.8
          : 14.6 + (free ? 0 : Math.min(2.5, s.tas * 0.04))) *
        size *
        this.zoom,
      9,
      dt,
      this.snap,
    );
    const { x, y, z } = s.position;
    // In a loop Euler heading reverses at the vertical. Carry the boom and its
    // up vector through both poles in aircraft space, then ease back to level.
    // Keep tracking during a mid-loop release until the horizon is close again.
    if (this.following && !s.onGround && (Math.abs(s.pitch) > 0.45 || Math.abs(s.roll) > 0.5)) {
      followBody = true;
    }
    if (followBody) {
      const q = s.orientation;
      this.orbitAngles.set(-0.245 - this.tilt, -this.orbit, 0);
      this.desiredBoom.set(q.x, q.y, q.z, q.w).multiply(this.offset.setFromEuler(this.orbitAngles));
    } else {
      this.desiredBoom.setFromEuler(this.orbitAngles.set(-pitch, -yaw, 0));
    }
    this.following = followBody || (this.following && this.boom.angleTo(this.desiredBoom) > 0.003);
    if (!this.snap && this.following) {
      if (followBody) this.boom.slerp(this.desiredBoom, 1 - Math.exp(-10 * dt));
      else this.boom.rotateTowards(this.desiredBoom, 2 * dt);
    } else {
      this.boom.copy(this.desiredBoom);
    }
    // Leave the gear clear of the departure buttons, then ease into the chase view.
    const framing = this.framing.step(this.parked || free ? 0 : 0.047, 7, dt, this.snap);
    this.snap = false;
    this.target.set(x, y, z);
    this.camera.position.set(0, 0, radius).applyQuaternion(this.boom).add(this.target);
    this.camera.position.y = Math.max(0.75, this.camera.position.y);
    if (this.environment) {
      const eye = this.camera.position;
      eye.y = Math.max(eye.y, this.environment.groundAt(eye.x, eye.z).height + 0.75);
    }
    this.camera.up.set(0, 1, 0);
    if (this.following) this.camera.up.applyQuaternion(this.boom);
    this.target.addScaledVector(this.camera.up, radius * framing);
    this.camera.lookAt(this.target);
    this.bank = damp(this.bank, followBody || free ? 0 : Math.sin(s.roll) * 0.18, 4, dt);
    this.camera.rotateZ(-this.bank);
  }
}
