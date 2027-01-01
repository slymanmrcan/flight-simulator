import { FIXED_STEP_DT } from '@/core/SimulationLoop';
import {
  createDefaultControls,
  FLAT_CALM_ENVIRONMENT,
  type EnvironmentQuery,
  type FlightInitState,
} from '@/physics/FlightDynamics';
import type { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { clamp, MPS_TO_KT } from '@/utils/math';

/** Smallest signed turn from `b` to `a`. */
export const angleBetween = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Flies the raw model with simple, steady hands. None of the game's assistance is involved. */
export class TestPilot {
  readonly controls = createDefaultControls();
  readonly state;
  env: EnvironmentQuery = FLAT_CALM_ENVIRONMENT;
  private attitude = 0;

  constructor(readonly fdm: JsbsimFlightDynamics) {
    this.state = fdm.getState();
  }

  start(init: FlightInitState, env = FLAT_CALM_ENVIRONMENT) {
    this.env = env;
    Object.assign(this.controls, createDefaultControls(), {
      throttle: init.throttle ?? 0,
      flaps: init.flaps ?? 0,
      pitchTrim: init.pitchTrim ?? 0,
      engineRunning: init.engineRunning ?? true,
    });
    // The model samples ground and wind from the environment of its last step.
    this.fdm.step(FIXED_STEP_DT, this.controls, env);
    this.fdm.reset(init);
    this.attitude = this.state.pitch;
  }

  /** Call `act` before every physics step. Return true from it to stop early. */
  fly(seconds: number, act: () => boolean | void = () => {}) {
    for (let i = 0; i < seconds * 120; i++) {
      if (act()) return true;
      this.fdm.step(FIXED_STEP_DT, this.controls, this.env);
    }
    return false;
  }

  bank(target = 0) {
    const { state: s } = this;
    this.controls.roll = clamp((target - s.roll) * 1.8 + s.angularVelocity.z * 0.2, -0.5, 0.5);
  }

  pitch(target: number, limit = 0.6) {
    const { state: s } = this;
    this.controls.pitch = clamp(
      (target - s.pitch) * 2.6 - s.angularVelocity.x * 0.65,
      -limit,
      limit,
    );
  }

  /** Hold an airspeed with pitch, slowly enough not to excite the phugoid. */
  speed(kt: number) {
    const error = this.state.ias * MPS_TO_KT - kt;
    this.attitude = clamp(this.attitude + (error * 0.0012) / 120, -0.35, 0.4);
    this.pitch(this.attitude + clamp(error * 0.006, -0.12, 0.12));
  }

  /** Hold a vertical speed, trimming off the remaining stick force. */
  climb(mps = 0) {
    const { state: s, controls } = this;
    const error = mps - s.verticalSpeed;
    controls.pitchTrim = clamp(controls.pitchTrim + error * 0.0006, -0.6, 0.6);
    controls.pitch = clamp(error * 0.05 - s.angularVelocity.x * 0.4, -0.5, 0.5);
  }

  /** Keep a ground heading with the pedals, as on a runway. */
  steer(heading: number, offsetM = 0) {
    const s = this.state;
    const error = angleBetween(heading, s.heading) - clamp(offsetM * 0.03, -0.2, 0.2);
    this.controls.yaw = clamp(error * 3 + s.angularVelocity.y * 0.8, -1, 1);
  }
}
