import {
  copyQuat,
  copyVec3,
  lerp,
  lerpAngle,
  lerpVec3,
  quatFromHeading,
  slerpQuat,
  type Quat,
  type Vec3,
} from '@/utils/math';

/**
 * Coordinate & unit conventions (all SI):
 * - World frame (Three.js right-handed ENU):
 *     +X = East (m), +Y = Altitude MSL / Up (m), -Z = North (m), +Z = South (m).
 * - Aircraft local frame (at identity orientation):
 *     +X = right wing, +Y = dorsal/up, -Z = nose/forward.
 * - Compass heading: 0 rad = North (-Z), π/2 = East (+X), π = South (+Z), 3π/2 = West (-X).
 */

export interface ControlInputs {
  /** Elevator input in `[-1, 1]`; positive = pull back (nose up). */
  pitch: number;
  /** Aileron input in `[-1, 1]`; positive = right wing down. */
  roll: number;
  /** Rudder input in `[-1, 1]`; positive = nose right. */
  yaw: number;
  /** Throttle lever in `[0, 1]`. */
  throttle: number;
  /** Normalized flap setting in `[0, 1]`. */
  flaps: number;
  /** Wheel brake intensity in `[0, 1]`. */
  brakes: number;
  /** Elevator pitch trim in `[-1, 1]`; positive = nose-up trim. */
  pitchTrim: number;
  /** Magneto / engine run state. */
  engineRunning: boolean;
}

export type SurfaceType = 'asphalt' | 'grass' | 'dirt' | 'rock' | 'water';

export interface GroundSample {
  /** Terrain / runway surface elevation MSL (m). */
  height: number;
  /** Unit surface normal in world space. */
  normal: Vec3;
  /** Surface category for rolling resistance, braking friction and crash detection. */
  surface: SurfaceType;
}

/**
 * Shared environment query passed into the FDM so terrain rendering, landing gear
 * and crash detection all consult the exact same ground & wind source.
 */
export interface EnvironmentQuery {
  groundAt(x: number, z: number): GroundSample;
  /** World-space air mass velocity (wind + turbulence) at `position` in m/s. */
  windAt(position: Readonly<Vec3>): Vec3;
  /** True when a wing spanning `left` to `right` touches a tree, a building or a hillside. */
  wingStrike?(left: Readonly<Vec3>, right: Readonly<Vec3>): boolean;
}

export type CrashReason = 'ground' | 'water' | 'obstacle' | 'overload' | 'overspeed';

const FLAT_GROUND_SAMPLE: GroundSample = {
  height: 0,
  normal: { x: 0, y: 1, z: 0 },
  surface: 'asphalt',
};

const ZERO_WIND: Vec3 = { x: 0, y: 0, z: 0 };

/** Default flat sea-level ground with calm air, used until terrain/weather systems attach. */
export const FLAT_CALM_ENVIRONMENT: EnvironmentQuery = {
  groundAt: () => FLAT_GROUND_SAMPLE,
  windAt: () => ZERO_WIND,
};

export interface AerodynamicForces {
  lift: number;
  drag: number;
  thrust: number;
  weight: number;
}

export interface FlightState {
  /** World position in meters (`y` = altitude MSL). */
  position: Vec3;
  /** Local-to-world unit quaternion (`+X` right, `+Y` up, `-Z` nose). */
  orientation: Quat;
  /** World-space linear velocity (m/s). */
  velocity: Vec3;
  /** Local-frame angular velocity (rad/s) around local X, Y, Z axes. */
  angularVelocity: Vec3;

  /** Indicated airspeed (m/s). */
  ias: number;
  /** True airspeed (m/s). */
  tas: number;
  /** Vertical speed `vy` (m/s). */
  verticalSpeed: number;
  /** Altitude above mean sea level (m). */
  altitudeMSL: number;
  /** Altitude above ground level (m). */
  altitudeAGL: number;

  /** Compass heading in `[0, 2π)` rad (`0` = North `-Z`). */
  heading: number;
  /** Pitch attitude in rad; positive = nose up. */
  pitch: number;
  /** Bank angle in rad; positive = right wing down. */
  roll: number;
  /** Angle of attack `α` in rad. */
  aoa: number;
  /** Sideslip angle `β` in rad; positive = relative wind from right. */
  sideslip: number;
  /** Normal load factor `Nz` in g's (`1.0` in unaccelerated level flight). */
  gLoad: number;

  /** Engine/propeller speed (RPM). */
  rpm: number;
  /** Effective throttle state in `[0, 1]`. */
  throttle: number;
  /** Remaining fuel fraction in `[0, 1]`. */
  fuel: number;
  engineRunning: boolean;

  /** Normalized surface deflections for visual binding (`[-1, 1]` or `[0, 1]`). */
  aileron: number;
  elevator: number;
  rudder: number;
  flaps: number;
  brakes: number;

  onGround: boolean;
  /** Strut compression `[nose, left, right]` in `[0, 1]`. */
  gearCompression: [number, number, number];
  /** Actual nosewheel steering angle in rad (`+` = steer right). */
  noseSteerRad: number;
  /** Ground surface category currently beneath the aircraft. */
  groundSurface: SurfaceType;
  /** Latched when touchdown vertical sink exceeds normal threshold (~600 fpm) without crashing. */
  hardLanding: boolean;
  stalling: boolean;
  crashed: boolean;
  /** What ended the flight, or `null` while it continues. */
  crashReason: CrashReason | null;

  /** Force magnitudes in Newtons (for F3 diagnostics and physics verification). */
  forces: AerodynamicForces;
}

export interface FlightInitState {
  position: Vec3;
  /** Explicit orientation; if omitted, built from `heading` (default `0` = North). */
  orientation?: Quat;
  /** Initial compass heading in rad (`0` = North `-Z`) when `orientation` is omitted. */
  heading?: number;
  /** Initial forward airspeed along aircraft nose (m/s). Default `0`. */
  airspeed?: number;
  /** Initial throttle `[0, 1]`. Default `0`. */
  throttle?: number;
  /** Initial normalized flap setting `[0, 1]`. Default `0`. */
  flaps?: number;
  /** Initial elevator pitch trim `[-1, 1]`. Default `0`. */
  pitchTrim?: number;
  /** Whether the engine starts running. Default `true`. */
  engineRunning?: boolean;
  /** Whether the aircraft starts resting on its landing gear. Default `true` if airspeed === 0. */
  onGround?: boolean;
}

/**
 * Pluggable Flight Dynamics Model contract (JSBSim WASM or custom 6-DOF).
 * Stepped strictly at fixed `dt` (120 Hz) by `SimulationLoop`, independent of render FPS.
 */
export interface FlightDynamics {
  /** Short identifier shown in the F3 developer overlay (e.g. `jsbsim-wasm`, `sixdof-c172`). */
  readonly name: string;
  reset(init: FlightInitState): void;
  step(dt: number, controls: Readonly<ControlInputs>, env: EnvironmentQuery): void;
  getState(): Readonly<FlightState>;
  dispose?(): void;
}

export function createDefaultControls(): ControlInputs {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: 0,
    flaps: 0,
    brakes: 0,
    pitchTrim: 0,
    engineRunning: true,
  };
}

export function createEmptyFlightState(): FlightState {
  return {
    position: { x: 0, y: 0, z: 0 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    ias: 0,
    tas: 0,
    verticalSpeed: 0,
    altitudeMSL: 0,
    altitudeAGL: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    aoa: 0,
    sideslip: 0,
    gLoad: 1,
    rpm: 0,
    throttle: 0,
    fuel: 1,
    engineRunning: true,
    aileron: 0,
    elevator: 0,
    rudder: 0,
    flaps: 0,
    brakes: 0,
    onGround: true,
    gearCompression: [0, 0, 0],
    noseSteerRad: 0,
    groundSurface: 'asphalt',
    hardLanding: false,
    stalling: false,
    crashed: false,
    crashReason: null,
    forces: { lift: 0, drag: 0, thrust: 0, weight: 0 },
  };
}

export function copyFlightState(src: Readonly<FlightState>, out: FlightState): FlightState {
  copyVec3(src.position, out.position);
  copyQuat(src.orientation, out.orientation);
  copyVec3(src.velocity, out.velocity);
  copyVec3(src.angularVelocity, out.angularVelocity);

  out.ias = src.ias;
  out.tas = src.tas;
  out.verticalSpeed = src.verticalSpeed;
  out.altitudeMSL = src.altitudeMSL;
  out.altitudeAGL = src.altitudeAGL;

  out.heading = src.heading;
  out.pitch = src.pitch;
  out.roll = src.roll;
  out.aoa = src.aoa;
  out.sideslip = src.sideslip;
  out.gLoad = src.gLoad;

  out.rpm = src.rpm;
  out.throttle = src.throttle;
  out.fuel = src.fuel;
  out.engineRunning = src.engineRunning;

  out.aileron = src.aileron;
  out.elevator = src.elevator;
  out.rudder = src.rudder;
  out.flaps = src.flaps;
  out.brakes = src.brakes;

  out.onGround = src.onGround;
  out.gearCompression[0] = src.gearCompression[0];
  out.gearCompression[1] = src.gearCompression[1];
  out.gearCompression[2] = src.gearCompression[2];
  out.noseSteerRad = src.noseSteerRad;
  out.groundSurface = src.groundSurface;
  out.hardLanding = src.hardLanding;
  out.stalling = src.stalling;
  out.crashed = src.crashed;
  out.crashReason = src.crashReason;

  out.forces.lift = src.forces.lift;
  out.forces.drag = src.forces.drag;
  out.forces.thrust = src.forces.thrust;
  out.forces.weight = src.forces.weight;

  return out;
}

/**
 * Interpolate between two consecutive 120 Hz physics states for smooth rendering
 * at arbitrary display refresh rates without allocating objects.
 */
export function interpolateFlightState(
  prev: Readonly<FlightState>,
  curr: Readonly<FlightState>,
  alpha: number,
  out: FlightState,
): FlightState {
  lerpVec3(prev.position, curr.position, alpha, out.position);
  slerpQuat(prev.orientation, curr.orientation, alpha, out.orientation);
  lerpVec3(prev.velocity, curr.velocity, alpha, out.velocity);
  lerpVec3(prev.angularVelocity, curr.angularVelocity, alpha, out.angularVelocity);

  out.ias = lerp(prev.ias, curr.ias, alpha);
  out.tas = lerp(prev.tas, curr.tas, alpha);
  out.verticalSpeed = lerp(prev.verticalSpeed, curr.verticalSpeed, alpha);
  out.altitudeMSL = lerp(prev.altitudeMSL, curr.altitudeMSL, alpha);
  out.altitudeAGL = lerp(prev.altitudeAGL, curr.altitudeAGL, alpha);

  out.heading = lerpAngle(prev.heading, curr.heading, alpha);
  out.pitch = lerp(prev.pitch, curr.pitch, alpha);
  out.roll = lerp(prev.roll, curr.roll, alpha);
  out.aoa = lerp(prev.aoa, curr.aoa, alpha);
  out.sideslip = lerp(prev.sideslip, curr.sideslip, alpha);
  out.gLoad = lerp(prev.gLoad, curr.gLoad, alpha);

  out.rpm = lerp(prev.rpm, curr.rpm, alpha);
  out.throttle = lerp(prev.throttle, curr.throttle, alpha);
  out.fuel = lerp(prev.fuel, curr.fuel, alpha);
  out.engineRunning = curr.engineRunning;

  out.aileron = lerp(prev.aileron, curr.aileron, alpha);
  out.elevator = lerp(prev.elevator, curr.elevator, alpha);
  out.rudder = lerp(prev.rudder, curr.rudder, alpha);
  out.flaps = lerp(prev.flaps, curr.flaps, alpha);
  out.brakes = lerp(prev.brakes, curr.brakes, alpha);

  out.onGround = curr.onGround;
  out.gearCompression[0] = lerp(prev.gearCompression[0], curr.gearCompression[0], alpha);
  out.gearCompression[1] = lerp(prev.gearCompression[1], curr.gearCompression[1], alpha);
  out.gearCompression[2] = lerp(prev.gearCompression[2], curr.gearCompression[2], alpha);
  out.noseSteerRad = lerp(prev.noseSteerRad, curr.noseSteerRad, alpha);
  out.groundSurface = curr.groundSurface;
  out.hardLanding = curr.hardLanding;
  out.stalling = curr.stalling;
  out.crashed = curr.crashed;
  out.crashReason = curr.crashReason;

  out.forces.lift = lerp(prev.forces.lift, curr.forces.lift, alpha);
  out.forces.drag = lerp(prev.forces.drag, curr.forces.drag, alpha);
  out.forces.thrust = lerp(prev.forces.thrust, curr.forces.thrust, alpha);
  out.forces.weight = lerp(prev.forces.weight, curr.forces.weight, alpha);

  return out;
}

const C172_MASS_KG = 1043;
const GRAVITY = 9.80665;

/**
 * Minimal idle FDM placeholder used during Step 1.2 before JSBSim (1.3) or
 * the full 6-DOF model (1.4) takes over. Holds initial pose (or coasts at initial
 * constant velocity) while mirroring control inputs and idle engine RPM.
 */
export class IdleFlightDynamics implements FlightDynamics {
  readonly name = 'idle-stub';
  private readonly state = createEmptyFlightState();

  constructor(init?: FlightInitState) {
    if (init) this.reset(init);
  }

  reset(init: FlightInitState): void {
    const s = this.state;
    const heading = init.heading ?? 0;
    const airspeed = init.airspeed ?? 0;

    copyVec3(init.position, s.position);
    if (init.orientation) {
      copyQuat(init.orientation, s.orientation);
    } else {
      quatFromHeading(heading, s.orientation);
    }

    s.velocity.x = Math.sin(heading) * airspeed;
    s.velocity.y = 0;
    s.velocity.z = -Math.cos(heading) * airspeed;
    s.angularVelocity.x = 0;
    s.angularVelocity.y = 0;
    s.angularVelocity.z = 0;

    s.ias = airspeed;
    s.tas = airspeed;
    s.verticalSpeed = 0;
    s.altitudeMSL = init.position.y;
    s.altitudeAGL = Math.max(0, init.position.y);
    s.heading = ((heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    s.pitch = 0;
    s.roll = 0;
    s.aoa = 0;
    s.sideslip = 0;
    s.gLoad = 1;

    s.engineRunning = init.engineRunning ?? true;
    s.throttle = init.throttle ?? 0;
    s.rpm = s.engineRunning ? 650 + s.throttle * 1950 : 0;
    s.fuel = 1;

    s.aileron = 0;
    s.elevator = 0;
    s.rudder = 0;
    s.flaps = 0;
    s.brakes = 0;

    s.onGround = init.onGround ?? airspeed === 0;
    const restCompression = s.onGround ? 0.25 : 0;
    s.gearCompression = [restCompression, restCompression, restCompression];
    s.noseSteerRad = 0;
    s.groundSurface = 'asphalt';
    s.hardLanding = false;
    s.stalling = false;
    s.crashed = false;
    s.crashReason = null;

    const weight = C172_MASS_KG * GRAVITY;
    s.forces.weight = weight;
    s.forces.lift = s.onGround ? 0 : weight;
    s.forces.drag = 0;
    s.forces.thrust = 0;
  }

  step(dt: number, controls: Readonly<ControlInputs>, env: EnvironmentQuery): void {
    const s = this.state;
    s.position.x += s.velocity.x * dt;
    s.position.y += s.velocity.y * dt;
    s.position.z += s.velocity.z * dt;

    const ground = env.groundAt(s.position.x, s.position.z);
    s.altitudeMSL = s.position.y;
    s.altitudeAGL = Math.max(0, s.position.y - ground.height);
    s.groundSurface = ground.surface;
    s.noseSteerRad = controls.yaw * (22 * (Math.PI / 180));

    s.engineRunning = controls.engineRunning;
    s.throttle = controls.throttle;
    s.rpm = s.engineRunning ? 650 + controls.throttle * 1950 : 0;
    s.aileron = controls.roll;
    s.elevator = controls.pitch;
    s.rudder = controls.yaw;
    s.flaps = controls.flaps;
    s.brakes = controls.brakes;
  }

  getState(): Readonly<FlightState> {
    return this.state;
  }
}
