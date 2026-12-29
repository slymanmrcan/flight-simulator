import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ChaseCamera } from '@/camera/ChaseCamera';
import { createEmptyFlightState } from '@/physics/FlightDynamics';
import { jsbsimEulerToQuat } from '@/physics/jsbsim/coords';
import { DEG2RAD } from '@/utils/math';

function makeCamera() {
  const camera = new PerspectiveCamera(46, 16 / 9);
  const chase = new ChaseCamera(camera, new EventTarget() as HTMLCanvasElement);
  const state = createEmptyFlightState();
  state.position.y = 1.38;
  chase.update(state, 0);
  return { camera, chase, state };
}

describe('ChaseCamera', () => {
  it('frames the horizon near the centre while keeping the primary instruments in view', () => {
    const { camera, chase, state } = makeCamera();
    chase.cycle();
    chase.update(state, 0);
    camera.updateMatrixWorld();
    const horizon = new Vector3(0, state.position.y, -1000).project(camera);
    expect(horizon.y).toBeGreaterThan(0);
    expect(horizon.y).toBeLessThan(0.25);
    // Lower edge of the top instrument row, in aircraft coordinates.
    const panel = new Vector3(-0.24, 0.15, -0.49).add(state.position).project(camera);
    expect(panel.y).toBeGreaterThan(-1);
    expect(panel.y).toBeLessThan(-0.55);
  });

  it('holds the pilot seat through a roll and restores both chase views', () => {
    const { camera, chase, state } = makeCamera();
    const { near, fov } = camera;
    state.onGround = false;
    state.position.y = 1250;
    chase.cycle();
    chase.update(state, 0);
    expect(chase.cockpit).toBe(true);
    expect(camera.near).toBeLessThan(0.25);
    const seat = camera.position.clone().sub(state.position);
    const gaze = camera.quaternion.clone();
    state.roll = Math.PI;
    state.heading = Math.PI / 2;
    jsbsimEulerToQuat(state.heading, 0, state.roll, state.orientation);
    const body = new Quaternion().copy(state.orientation);
    chase.update(state, 1 / 60);
    expect(camera.position.distanceTo(seat.applyQuaternion(body).add(state.position))).toBeLessThan(
      1e-6,
    );
    expect(camera.quaternion.angleTo(gaze.premultiply(body))).toBeLessThan(1e-6);
    expect(camera.up.y).toBeCloseTo(-1);
    chase.reset();
    expect(chase.cockpit).toBe(true);
    chase.cycle();
    chase.update(state, 0);
    expect(chase.cockpit).toBe(false);
    expect(camera.near).toBe(near);
    expect(camera.fov).toBe(fov);
    const close = camera.position.distanceTo(state.position);
    chase.cycle();
    chase.update(state, 0);
    expect(chase.cockpit).toBe(false);
    expect(camera.position.distanceTo(state.position)).toBeGreaterThan(close);
  });

  it('limits engine vibration to the pilot eye and stops it with the engine', () => {
    const { camera, chase, state } = makeCamera();
    chase.cycle();
    chase.update(state, 0);
    const eye = camera.position.clone();
    const orientation = camera.quaternion.clone();
    state.rpm = 850;
    chase.update(state, 1 / 60);
    expect(camera.position.distanceTo(eye)).toBeGreaterThan(0);
    expect(camera.position.distanceTo(eye)).toBeLessThan(0.001);
    expect(camera.quaternion.angleTo(orientation)).toBeLessThan(1e-6);
    state.rpm = 0;
    chase.update(state, 1 / 60);
    expect(camera.position.distanceTo(eye)).toBe(0);
  });

  it('uses ground speed for runway vibration and respects reduced motion', () => {
    const motion = { matches: false };
    vi.stubGlobal('matchMedia', () => motion);
    try {
      const { camera, chase, state } = makeCamera();
      chase.cycle();
      chase.update(state, 0);
      const eye = camera.position.clone();
      state.tas = 12;
      chase.update(state, 1 / 60);
      expect(camera.position.distanceTo(eye)).toBe(0);
      state.velocity.z = -12;
      chase.update(state, 1 / 60);
      expect(camera.position.distanceTo(eye)).toBeGreaterThan(0);
      state.onGround = false;
      chase.update(state, 1 / 60);
      expect(camera.position.distanceTo(eye)).toBe(0);
      chase.update(state, 1 / 60, false, 1);
      expect(camera.position.distanceTo(eye)).toBeGreaterThan(0);
      expect(camera.position.distanceTo(eye)).toBeLessThan(0.005);
      state.rpm = 850;
      motion.matches = true;
      chase.update(state, 1 / 60, false, 1);
      expect(camera.position.distanceTo(eye)).toBe(0);
      state.onGround = true;
      chase.update(state, 1 / 60);
      expect(camera.position.distanceTo(eye)).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('tracks a full loop through both verticals and returns to a level horizon', () => {
    const { camera, chase, state } = makeCamera();
    state.position.y = 640;
    state.onGround = false;
    state.tas = 72;
    chase.reset();
    chase.update(state, 0);
    const before = camera.quaternion.clone();
    for (let i = 1; i <= 420; i++) {
      const pitch = Math.min(i, 360) * DEG2RAD;
      state.heading = state.roll = Math.cos(pitch) < 0 ? Math.PI : 0;
      state.pitch = Math.asin(Math.sin(pitch));
      jsbsimEulerToQuat(state.heading, state.pitch, state.roll, state.orientation);
      chase.update(state, 1 / 60, i < 360);
      expect(before.angleTo(camera.quaternion)).toBeLessThan(3 * DEG2RAD);
      if (i === 180) expect(camera.up.y).toBeLessThan(-0.9);
      before.copy(camera.quaternion);
    }
    expect(camera.up.y).toBe(1);
    expect(camera.position.z).toBeGreaterThan(15);
  });

  it('follows the same damped takeoff transition at different render rates', () => {
    const positionAt = (fps: number) => {
      const { camera, chase, state } = makeCamera();
      state.throttle = 1;
      state.tas = 27;
      for (let i = 0; i < fps / 2; i++) chase.update(state, 1 / fps);
      return camera.position;
    };
    expect(positionAt(30).distanceTo(positionAt(144))).toBeLessThan(1e-6);
  });

  it('avoids snapping the horizon when the pilot lets go while inverted', () => {
    const { camera, chase, state } = makeCamera();
    state.onGround = false;
    state.position.y = 640;
    state.roll = Math.PI;
    jsbsimEulerToQuat(0, 0, state.roll, state.orientation);
    chase.reset();
    chase.update(state, 0, true);
    expect(camera.up.y).toBeLessThan(-0.9);
    const previous = camera.quaternion.clone();
    for (let i = 1; i <= 180; i++) {
      state.roll = Math.max(0, 180 - 2 * i) * DEG2RAD;
      jsbsimEulerToQuat(0, 0, state.roll, state.orientation);
      chase.update(state, 1 / 60);
      expect(previous.angleTo(camera.quaternion)).toBeLessThan(3 * DEG2RAD);
      previous.copy(camera.quaternion);
    }
    expect(camera.up.y).toBe(1);
  });

  it('takes the short arc across north, avoids the ground and snaps back on reset', () => {
    const { camera, chase, state } = makeCamera();
    const initial = camera.position.clone();
    state.throttle = 1;
    state.heading = 359 * DEG2RAD;
    state.pitch = 40 * DEG2RAD;
    for (let i = 0; i < 120; i++) chase.update(state, 1 / 60);
    state.heading = DEG2RAD;
    for (let i = 0; i < 60; i++) {
      chase.update(state, 1 / 60);
      expect(Math.abs(camera.position.x)).toBeLessThan(0.35);
      expect(camera.position.y).toBeGreaterThan(0);
    }
    chase.reset();
    state.heading = state.pitch = state.throttle = 0;
    chase.update(state, 0);
    expect(camera.position.distanceTo(initial)).toBeLessThan(1e-6);
  });
});
