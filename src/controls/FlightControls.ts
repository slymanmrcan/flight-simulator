import { fleet, type AircraftId } from '@/aircraft/fleet';
import {
  createDefaultControls,
  type ControlInputs,
  type FlightInitState,
  type FlightState,
} from '@/physics/FlightDynamics';
import { clamp, damp, DEG2RAD, MPS_TO_KT, RAD2DEG } from '@/utils/math';

const HOLD_SECONDS = 0.3;

type Maneuver = 'loop' | 'rollLeft' | 'rollRight';

/** Entry conditions only. Airspeed naturally decreases at the top of a loop. */
function maneuverLimit(s: Readonly<FlightState>) {
  if (s.onGround || s.altitudeAGL < 100) return 'height';
  if (s.flaps > 0.01) return 'flaps';
  if (!s.engineRunning || s.throttle < 0.7) return 'power';
  if (s.ias * MPS_TO_KT < 115) return 'speed';
  // The wings can pass through level while still rolling rapidly on recovery.
  if (
    Math.abs(s.roll) > 12 * DEG2RAD ||
    Math.abs(s.angularVelocity.z) > 25 * DEG2RAD ||
    Math.abs(s.verticalSpeed) > 8
  )
    return 'level';
  return null;
}

const KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyA',
  'KeyD',
  'KeyW',
  'KeyS',
  'KeyF',
  'KeyV',
  'KeyI',
  'KeyB',
  'BracketLeft',
  'BracketRight',
  'Comma',
  'Period',
]);

// On a Turkish keyboard the printed punctuation may occupy different physical keys.
function flightKey(event: KeyboardEvent): string {
  if (event.key === ',') return 'Comma';
  if (event.key === '.') return 'Period';
  return event.code;
}

// A key is all-or-nothing. Move the control at a measured rate while held
// and return through centre quickly when the pilot lets go or reverses.
function manualKey(value: number, direction: number, rate: number, dt: number, neutral = 0) {
  if (!direction) return damp(value, neutral, 7, dt);
  const centering = clamp(((neutral - value) * direction) / 4, 0, dt);
  const step = 4 * centering + rate * (dt - centering);
  return clamp(value + direction * step, -1, 1);
}

/** Keyboard, touch and gamepad all drive the same control surfaces. */
export class FlightControls {
  allowManeuvers = true;
  private readonly held = new Map<string, string>();
  private readonly inputs = createDefaultControls();
  private assisted = true;
  private rotateKt = 55;
  private bankDeg: number = fleet.c172.bankDeg;
  private torqueTrim = 0.071;
  private aerobatic = false;
  private heldAxis: Maneuver | null = null;
  private holdTime: number | null = null;

  private runwayHeading: number | null = null;
  private pitchStick = 0;
  private rollStick = 0;
  private pedals = 0;
  private touchX = 0;
  private touchY = 0;
  private braking = false;
  private rudder = 0;
  private lever = 0;
  private trimWheel = 0;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseKeys);
  }

  setAircraft(id: AircraftId) {
    this.aerobatic = id === 'simsek';
    this.heldAxis = this.holdTime = null;
    const { spanFt, areaFt2, rotateKt, bankDeg, aileronPower } = fleet[id];
    this.rotateKt = rotateKt;
    this.bankDeg = bankDeg;
    // Compensate for different wing dimensions and aileron effectiveness.
    const base = fleet.c172;
    this.torqueTrim =
      ((0.071 * (base.areaFt2 * base.spanFt)) / (areaFt2 * spanFt)) *
      (base.aileronPower / aileronPower);
  }

  get mode() {
    return this.assisted ? 'ASSISTED' : 'REALISTIC';
  }

  get maneuver() {
    return this.holdTime !== null && this.holdTime >= HOLD_SECONDS ? this.heldAxis : null;
  }

  maneuverStatus(s: Readonly<FlightState>) {
    if (!this.allowManeuvers || !this.aerobatic || !this.assisted || s.onGround) return null;
    if (this.holdTime !== null) return this.maneuver ?? 'ready';
    return maneuverLimit(s) ?? (this.heldAxis ? 'release' : 'ready');
  }

  private trackStick(dt: number, s: Readonly<FlightState>, pitch: number, roll: number) {
    // Reserve taps for small corrections and diagonals for coordinated turns.
    let axis: Maneuver | null = null;
    if (pitch > 0.8 && Math.abs(roll) < 0.3) axis = 'loop';
    if (Math.abs(roll) > 0.8 && Math.abs(pitch) < 0.3) axis = roll < 0 ? 'rollLeft' : 'rollRight';
    if (axis !== this.heldAxis) {
      const reversingRoll = axis && axis !== 'loop' && this.maneuver && this.maneuver !== 'loop';
      // Check once on press so a held takeoff input never turns into a loop.
      if (!reversingRoll)
        this.holdTime = axis && this.allowManeuvers && !maneuverLimit(s) ? 0 : null;
      this.heldAxis = axis;
    }
    if (s.onGround) this.holdTime = null;
    if (this.holdTime !== null) this.holdTime += dt;
  }

  get throttle() {
    return this.inputs.throttle;
  }
  get flapTarget() {
    return this.inputs.flaps;
  }
  get pitchTrim() {
    return this.inputs.pitchTrim;
  }
  get engineRunning() {
    return this.inputs.engineRunning;
  }

  toggleMode(): void {
    this.heldAxis = this.holdTime = null;
    this.assisted = !this.assisted;
    this.pitchStick = this.rollStick = this.pedals = 0;
    this.runwayHeading = null;
  }

  setStick(x: number, y: number) {
    this.touchX = clamp(x, -1, 1);
    this.touchY = clamp(y, -1, 1);
  }

  setThrottle(value: number) {
    this.inputs.throttle = clamp(value, 0, 1);
  }

  /** Gamepad pedals in `[-1, 1]`. */
  setRudder(value: number) {
    this.rudder = clamp(value, -1, 1);
  }

  /** Move the throttle lever while held, at up to the rate of the keys. */
  setLever(rate: number) {
    this.lever = clamp(rate, -1, 1);
  }

  setTrim(rate: number) {
    this.trimWheel = clamp(rate, -1, 1);
  }

  setBrake(held: boolean) {
    this.braking = held;
  }

  stepFlaps(direction: number) {
    this.inputs.flaps = clamp(Math.round(this.inputs.flaps * 3) + direction, 0, 3) / 3;
  }

  toggleEngine() {
    this.inputs.engineRunning = !this.inputs.engineRunning;
  }

  reset(init: FlightInitState): void {
    this.releaseKeys();
    this.pitchStick = this.rollStick = this.pedals = 0;
    this.runwayHeading = null;
    Object.assign(this.inputs, createDefaultControls(), {
      throttle: clamp(init.throttle ?? 0, 0, 1),
      flaps: clamp(init.flaps ?? 0, 0, 1),
      pitchTrim: clamp(init.pitchTrim ?? 0, -1, 1),
      engineRunning: init.engineRunning ?? true,
    });
  }

  releaseKeys = (): void => {
    this.held.clear();
    this.heldAxis = this.holdTime = null;
    this.touchX = this.touchY = 0;
    this.rudder = this.lever = this.trimWheel = 0;
    this.braking = false;
  };

  dispose(): void {
    this.releaseKeys();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseKeys);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const code = flightKey(event);
    if (event.ctrlKey || event.metaKey || event.altKey || !KEYS.has(code)) return;
    event.preventDefault();
    if (event.repeat || this.held.has(code)) return;
    this.held.set(code, event.code);

    if (code === 'KeyI') this.toggleEngine();
    if (code === 'KeyF' || code === 'KeyV') this.stepFlaps(code === 'KeyF' ? 1 : -1);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    // Shift may change the printed character between keydown and keyup.
    for (const [command, code] of this.held) {
      if (code === event.code) this.held.delete(command);
    }
  };

  private axis(positive: string, negative: string): number {
    return Number(this.held.has(positive)) - Number(this.held.has(negative));
  }

  /** Called once per physics tick. The returned object is reused. */
  readonly update = (dt: number, state: Readonly<FlightState>): Readonly<ControlInputs> => {
    const c = this.inputs;
    c.throttle = clamp(c.throttle + ((this.axis('KeyW', 'KeyS') || this.lever) * dt) / 3, 0, 1);
    c.brakes = damp(c.brakes, Number(this.braking || this.held.has('KeyB')), 12, dt);
    const pitch = this.touchY || this.axis('ArrowDown', 'ArrowUp');
    const lateral = this.axis('ArrowRight', 'ArrowLeft');
    let roll = state.onGround ? 0 : this.touchX;
    const steer = state.onGround ? this.touchX : 0;
    const yaw = this.axis('KeyD', 'KeyA') || this.rudder || steer;
    if (!this.assisted) {
      // Start at the actual surface commands, never the previous climb/bank requests.
      // Offset most of the prop torque without sensing bank, heading or altitude.
      const bias = state.onGround ? 0 : this.propellerTrim(state);
      c.pitch = this.touchY ? damp(c.pitch, pitch, 4, dt) : manualKey(c.pitch, pitch, 0.4, dt);
      c.roll = roll
        ? damp(c.roll, roll + bias * (1 - Math.abs(roll)), 4, dt)
        : manualKey(c.roll, lateral, 1.25, dt, bias);
      c.yaw = state.onGround ? damp(c.yaw, yaw, 5, dt) : manualKey(c.yaw, yaw, 1, dt);
      const trim =
        this.axis('Period', 'Comma') || this.axis('BracketRight', 'BracketLeft') || this.trimWheel;
      c.pitchTrim = clamp(c.pitchTrim + trim * dt * 0.12, -1, 1);
      return c;
    }

    this.pitchStick = damp(this.pitchStick, pitch, state.onGround ? 4 : 2, dt);
    if (this.aerobatic) this.trackStick(dt, state, pitch, this.touchX || lateral);
    // The circular touch pad otherwise loses bank as the thumb pulls diagonally.
    if (this.touchY > 0) roll = clamp(roll * (1 + this.touchY ** 2), -1, 1);
    const rollTarget = roll || lateral;
    let rollResponse = 4;
    // Ease into a roll, but drop the bank request promptly on release.
    if (this.aerobatic && !state.onGround) rollResponse = rollTarget ? 2.3 : 7;
    this.rollStick = damp(this.rollStick, rollTarget, rollResponse, dt);
    this.pedals = damp(this.pedals, yaw, 5, dt);

    if (state.onGround) {
      this.assistGround(dt, state);
    } else {
      this.assistFlight(dt, state);
    }

    return c;
  };

  private assistGround(dt: number, s: Readonly<FlightState>): void {
    const c = this.inputs;
    const knots = s.ias * MPS_TO_KT;
    // Counter propeller yaw on the takeoff roll. Manual pedals release the heading hold.
    if (this.runwayHeading === null || Math.abs(this.pedals) > 0.01) this.runwayHeading = s.heading;
    const error = this.runwayHeading - s.heading;
    const correction = 4 * Math.atan2(Math.sin(error), Math.cos(error)) + 0.5 * s.angularVelocity.y;
    c.yaw = clamp(this.pedals + correction, -1, 1);
    c.roll = clamp(-s.roll * 1.8, -0.4, 0.4);

    // Ease into rotation at the selected aircraft’s rotation speed. No elevator kick on touchdown from residual trim.
    const rotate = clamp((knots - this.rotateKt + 8) / 8, 0, 1);
    const target = 13 * DEG2RAD * this.pitchStick * rotate;
    c.pitchTrim = damp(c.pitchTrim, 0, 3, dt);
    c.pitch = clamp(
      (target - s.pitch) * 2.6 - s.angularVelocity.x * 0.65 - c.pitchTrim,
      -0.35,
      0.45,
    );
  }

  private propellerTrim(s: Readonly<FlightState>) {
    const c = this.inputs;
    if (!c.engineRunning || s.fuel <= 0 || s.rpm <= 0) return 0;
    // In manual flight, use true speed to allow for the loss of engine power
    // in thinner air. The assisted controller also corrects for measured bank.
    const knots = (this.assisted ? s.ias : s.tas) * MPS_TO_KT;
    const scale = clamp((62 / Math.max(1, knots)) ** 2, this.assisted ? 0.25 : 0, 1.2);
    return c.throttle * this.torqueTrim * scale;
  }

  private assistFlight(dt: number, s: Readonly<FlightState>): void {
    this.runwayHeading = null;
    const c = this.inputs;
    const knots = s.ias * MPS_TO_KT;
    const power = c.engineRunning && s.fuel > 0 ? c.throttle : 0;
    const torque = this.propellerTrim(s);
    const maneuver = this.maneuver;
    if (maneuver) {
      const v = s.angularVelocity;
      if (maneuver === 'loop') {
        // Ease in as the stick travels aft. Holding continues the pull through vertical.
        const pull = clamp((this.pitchStick - 0.44) * 2, 0, 1);
        c.pitch = clamp(this.elevatorLimit(s, knots) - c.pitchTrim, -1, pull);
        c.roll = clamp(torque + v.z * 0.95, -1, 1);
        c.yaw = clamp(s.sideslip * 3 + v.y * 0.7, -1, 1);
      } else {
        // Lead the bank slightly so lift reverses with the wings during sustained rolls.
        const lift =
          clamp(0.27 - s.verticalSpeed * 0.03, -0.2, 0.4) * (135 / Math.max(115, knots)) ** 2;
        c.pitch = clamp(
          -0.17 + lift * Math.cos(s.roll - v.z * 0.12) - v.x * 0.15 - c.pitchTrim,
          -1,
          1,
        );
        c.roll = clamp(this.rollStick * 0.84 + v.z * 0.025, -1, 1);
        c.yaw = clamp(s.sideslip * 2 + v.y * 0.45 + c.roll * 0.24, -1, 1);
      }
      return;
    }
    // Steeper turns need more lift. Reserve them for clean, fast flight clear of the ground.
    const speedFactor = clamp((knots - this.rotateKt - 10) / 26, 0, 1);
    const clearance = clamp((s.altitudeAGL - 20) / 60, 0, 1);
    const turnAssist =
      (this.aerobatic ? clamp((knots - 70) / 45, 0, 1) : speedFactor) * clearance * (1 - s.flaps);
    const pull = Math.max(0, this.pitchStick);
    const extraBank = (this.bankDeg - 32) * turnAssist * (0.62 + 0.38 * pull);
    const bank = this.rollStick * DEG2RAD * (clamp(4 + s.altitudeAGL * 1.8, 5, 32) + extraBank);
    c.roll = clamp((bank - s.roll) * 1.8 + s.angularVelocity.z * 0.3 + torque, -0.65, 0.65);
    const turnRate = (9.81 * Math.sin(s.roll)) / Math.max(18, s.tas);
    c.yaw = clamp(
      this.pedals * 0.5 + s.sideslip * 2 + (turnRate + s.angularVelocity.y) * 0.5 + c.roll * 0.2,
      -1,
      1,
    );

    // Neutral at cruise, sustained climb at full power. Let the trainer accelerate
    // toward 74 kt instead of holding it nose-high just above rotation speed.
    const cruise =
      Math.max(0, power - 0.78) * (this.aerobatic ? 8 : 16) + Math.min(0, power - 0.7) * 5;
    const speedMargin = knots - (this.rotateKt + 7 - s.flaps * 8);
    let climbLimit = power * 6 - 3.5 + speedMargin * 0.33;
    if (!this.aerobatic) {
      const excess = speedMargin - 12;
      climbLimit = Math.min(climbLimit, 3.5 + excess * (excess < 0 ? 0.15 : 0.45));
    }
    const upright = Math.max(this.aerobatic ? 0.3 : 0.45, Math.cos(s.roll));
    const push = Math.max(0, -this.pitchStick);
    // Keep taps small. A sustained push commands a steeper descent even at full
    // power, easing off as airspeed builds and as the ground comes up.
    const dive = push ** 3 * clamp((160 - knots) / 30, 0, 1) * Math.min(18, s.tas * 0.32);
    let climb = Math.min(cruise + (this.pitchStick * 7 - dive) * upright ** 2, climbLimit);
    climb = Math.max(climb, -0.9 - Math.max(0, s.altitudeAGL - 2) * 0.25);
    // Limit the initial push and pullout, especially at high dynamic pressure.
    const delta = climb - s.verticalSpeed;
    const response = clamp((100 / Math.max(1, knots)) ** 2, 0.35, 1);
    const error = this.aerobatic ? delta : clamp(delta, -4 * response, 8 * response);
    // Rolling out of a partial roll needs less lift than holding the same bank in a turn.
    const support = this.aerobatic ? Math.abs(this.rollStick) : 1;
    const turnPitch = (turnRate * Math.sin(s.roll) * support) / upright;
    const turnLift =
      0.22 * (1 / upright - 1) * (100 / Math.max(75, knots)) ** 2 * turnAssist * support;
    // Keep large, transient climb rates from leaving the aircraft trimmed nose-down.
    if (Math.abs(delta) <= 5) {
      c.pitchTrim = clamp(c.pitchTrim + error * dt * (0.038 - 0.016 * speedFactor), -0.3, 0.3);
    }
    const climbGain = 0.082 - (this.aerobatic ? 0.047 : 0.028) * speedFactor;
    c.pitch = clamp(
      turnLift + error * climbGain - (s.angularVelocity.x - turnPitch) * 0.6,
      -0.5,
      0.5,
    );
    if (!this.aerobatic) {
      // Asking for height the wing cannot give would hold it in the stall. Lower
      // the nose first, including when the pilot hands over an aircraft already stalled.
      c.pitch = clamp(Math.min(c.pitch, this.elevatorLimit(s, knots) - c.pitchTrim), -1, 1);
    } else {
      // Limit the push back toward level at speed as well as the pullout.
      const push = -0.42 + 0.14 * turnAssist;
      const limit = Math.min(this.elevatorLimit(s, knots), 0.18 + 0.5 * Math.cos(s.roll));
      c.pitch = clamp(c.pitch, push - c.pitchTrim, Math.max(push, limit) - c.pitchTrim);
    }
  }

  private elevatorLimit(s: Readonly<FlightState>, knots: number) {
    const alpha = Math.min(12.6, 9.6 * (135 / Math.max(1, knots)) ** 2);
    return 0.034 * alpha - 0.08 + (alpha - s.aoa * RAD2DEG) * 0.047 - s.angularVelocity.x * 0.045;
  }
}
