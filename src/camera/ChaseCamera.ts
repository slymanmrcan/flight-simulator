import { Euler, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { EnvironmentQuery, FlightState } from '@/physics/FlightDynamics';
import { clamp, damp } from '@/utils/math';

const COCKPIT_FOV = 74;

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
  private following = false;
  private snap = true;
  private parked = true;
  private orbit = 0;
  private tilt = 0;
  private zoom = 1;
  private view: 'chase' | 'cockpit' | 'close' = 'chase';
  private bank = 0;

  constructor(
    private readonly camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
    private readonly environment?: EnvironmentQuery,
  ) {
    camera.fov = 46;
    // The chase boom leaves room for a longer near plane, preserving depth
    // precision where distant shorelines and paved strips meet the ground.
    camera.near = 0.8;
    camera.updateProjectionMatrix();

    canvas.addEventListener('dblclick', () => {
      if (this.cockpit) this.reset();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      this.orbit += e.movementX * 0.006;
      if (this.cockpit) this.orbit = clamp(this.orbit, -1.32, 1.32);
      this.tilt = clamp(
        this.tilt + e.movementY * 0.005,
        this.cockpit ? -0.51 : -1,
        this.cockpit ? 0.55 : 1.12,
      );
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom = clamp(
          this.zoom * Math.exp(e.deltaY * 0.001),
          this.cockpit ? 0.53 : 0.68,
          this.cockpit ? 1.12 : 2.2,
        );
      },
      { passive: false },
    );
  }

  reset() {
    this.following = false;
    this.parked = true;
    if (!this.cockpit) this.view = 'chase';
    this.orbit = this.tilt = this.bank = 0;
    this.zoom = 1;
    this.snap = true;
  }

  get cockpit() {
    return this.view === 'cockpit';
  }

  cycle() {
    // Follow → pilot seat → close follow. Reset the boom before leaving the seat.
    const previous = this.view;
    this.reset();
    this.parked = false;
    this.view = previous === 'chase' ? 'cockpit' : previous === 'cockpit' ? 'close' : 'chase';
    this.camera.near = this.cockpit ? 0.155 : 0.8;
    this.camera.fov = this.cockpit ? COCKPIT_FOV : 46;
    this.camera.updateProjectionMatrix();
  }

  update(s: Readonly<FlightState>, dt: number, followBody = false) {
    if (this.cockpit) {
      const { x, y, z, w } = s.orientation;
      const camera = this.camera;
      camera.quaternion.set(x, y, z, w);
      camera.position.set(-0.184, 0.46, 0.005).applyQuaternion(camera.quaternion).add(s.position);
      camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      this.orbitAngles.set(-0.251 - this.tilt, -this.orbit, 0);
      camera.quaternion.multiply(this.offset.setFromEuler(this.orbitAngles));
      const fov = COCKPIT_FOV * this.zoom;
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      return;
    }
    // Keep translation locked to the CG. Lagging world position stretches the boom at speed.
    if (this.parked && (s.throttle > 0.05 || s.ias > 1 || !s.onGround)) {
      // Automatically line up behind the aircraft even after an inspection on the apron.
      this.parked = false;
      this.tilt = this.orbit = 0;
    }
    const desired = s.heading + this.orbit + (this.parked ? 0.53 : 0);
    const current = this.heading.value;
    const shortest = current + Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
    const yaw = this.heading.step(shortest, 7, dt, this.snap);
    const climb = clamp(s.pitch, -0.65, 0.65);
    const pitch = this.elevation.step(
      clamp((this.parked ? 0.19 : 0.245) + this.tilt - climb * 0.78, -1.4, 1.4),
      7,
      dt,
      this.snap,
    );
    const size = Math.max(1, 1.48 / this.camera.aspect);
    const radius = this.distance.step(
      (this.parked ? 12.8 : this.view === 'close' ? 10.8 : 14.6 + Math.min(2.5, s.tas * 0.04)) *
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
    this.target.addScaledVector(this.camera.up, radius * 0.047);
    this.camera.lookAt(this.target);
    this.bank = damp(this.bank, followBody ? 0 : Math.sin(s.roll) * 0.18, 4, dt);
    this.camera.rotateZ(-this.bank);
  }
}
