import { ResetToInitialConditionsMode, type JSBSimSdk } from '@0x62/jsbsim-wasm';
import { C172_CLEANROOM_MODEL, type JsbsimModelPackage } from '@/aircraft/c172/c172Model';
import { FIXED_STEP_DT } from '@/core/SimulationLoop';
import {
  createDefaultControls,
  createEmptyFlightState,
  FLAT_CALM_ENVIRONMENT,
  type ControlInputs,
  type CrashReason,
  type EnvironmentQuery,
  type FlightDynamics,
  type FlightInitState,
  type FlightState,
  type SurfaceType,
} from '@/physics/FlightDynamics';
import {
  enuToGeocentric,
  geocentricToEnu,
  jsbsimEulerToQuat,
  LBF_TO_N,
  normalizeHeadingRad,
  quatToJsbsimEuler,
} from '@/physics/jsbsim/coords';
import { createJsbsimSdk, type CreateJsbsimOptions } from '@/physics/jsbsim/loadJsbsim';
import { clamp, DEG2RAD, FT_TO_M, KT_TO_MPS, M_TO_FT } from '@/utils/math';

const DEFAULT_SEA_RADIUS_M = 6378137.0;
const CRASH_MAX_G = 9.0;
const CRASH_MAX_SINK_MPS = 8.5;
const HARD_LANDING_SINK_MPS = 3.0;
const CRASH_MIN_CG_CLEARANCE_M = 0.45;
const CRASH_MAX_GROUND_BANK_RAD = 72 * DEG2RAD;
const CRASH_MAX_GROUND_PITCH_RAD = 55 * DEG2RAD;

// Nothing on the map stands taller than this above the ground beneath the aircraft.
const OBSTACLE_MAX_AGL_M = 110;
// Brushing a hedge while taxiing is not a crash.
const STRIKE_MIN_SPEED_MPS = 12;

// Full rich up to about 1000 m, then leaned in step with the air pressure. There is no
// mixture lever in the game, and a fixed full-rich setting drowns the engine near 2500 m.
const FULL_RICH_PRESSURE_RATIO = 0.887;

const BASE_ROLLING_FRICTION = 0.024;
const BASE_STATIC_FRICTION = 0.8;
const BASE_DYNAMIC_FRICTION = 0.55;

const SURFACE_FRICTION: Record<SurfaceType, { rolling: number; braking: number }> = {
  asphalt: { rolling: 1.0, braking: 1.0 },
  dirt: { rolling: 1.8, braking: 0.78 },
  grass: { rolling: 2.5, braking: 0.62 },
  rock: { rolling: 3.5, braking: 0.7 },
  water: { rolling: 6.0, braking: 0.2 },
};

export interface JsbsimFlightDynamicsOptions extends CreateJsbsimOptions {
  model?: JsbsimModelPackage;
  environment?: EnvironmentQuery;
}

/**
 * Authoritative JSBSim WASM Flight Dynamics Model implementation (Decision D1).
 *
 * Bridges ALTITUDE's SI ENU world (`+X` East, `+Y` Up, `-Z` North) and normalized
 * pilot controls to a clean-room JSBSim aircraft configuration running at 120 Hz.
 */
export class JsbsimFlightDynamics implements FlightDynamics {
  readonly name = 'jsbsim-wasm';

  private readonly sdk: JSBSimSdk;
  private readonly model: JsbsimModelPackage;
  private readonly state: FlightState = createEmptyFlightState();
  private readonly lastControls: ControlInputs = createDefaultControls();
  private readonly initialTanks: Array<{ prop: string; lbs: number }> = [];
  private totalFuelCapacityLbs = 318.0;

  private env: EnvironmentQuery;
  private seaRadiusM = DEFAULT_SEA_RADIUS_M;
  private currentDt = FIXED_STEP_DT;
  private engineRunningCmd = true;
  private lastSurface: SurfaceType = 'asphalt';
  private initializedOnce = false;
  private readonly leftTip = { x: 0, y: 0, z: 0 };
  private readonly rightTip = { x: 0, y: 0, z: 0 };

  constructor(sdk: JSBSimSdk, options: JsbsimFlightDynamicsOptions = {}, init?: FlightInitState) {
    this.sdk = sdk;
    this.model = options.model ?? C172_CLEANROOM_MODEL;
    this.env = options.environment ?? FLAT_CALM_ENVIRONMENT;

    this.model.install(this.sdk);
    this.sdk.setDt(this.currentDt);
    const loaded = this.sdk.loadModel(this.model.modelName);
    if (!loaded) {
      throw new Error(`JSBSim modeli yüklenemedi: ${this.model.modelName}`);
    }

    this.captureInitialTanks();

    if (init) {
      this.reset(init);
    } else {
      this.reset({
        position: { x: 0, y: this.model.staticGroundCgHeightM, z: 0 },
        heading: 0,
        airspeed: 0,
        throttle: 0,
        engineRunning: true,
        onGround: true,
      });
    }
  }

  static async create(
    init?: FlightInitState,
    options: JsbsimFlightDynamicsOptions = {},
  ): Promise<JsbsimFlightDynamics> {
    const sdk = await createJsbsimSdk(options);
    return new JsbsimFlightDynamics(sdk, options, init);
  }

  reset(init: FlightInitState): void {
    const airspeed = Math.max(0, init.airspeed ?? 0);
    const onGround = init.onGround ?? airspeed === 0;
    const throttle = clamp(init.throttle ?? 0, 0, 1);
    const flaps = clamp(init.flaps ?? 0, 0, 1);
    const pitchTrim = clamp(init.pitchTrim ?? 0, -1, 1);
    const engineRunning = init.engineRunning ?? true;

    const euler = init.orientation
      ? quatToJsbsimEuler(init.orientation)
      : { psi: normalizeHeadingRad(init.heading ?? 0), theta: 0, phi: 0 };

    const ground = this.env.groundAt(init.position.x, init.position.z);
    const terrainHeightM = onGround || ground.height < init.position.y - 2.0 ? ground.height : 0;
    const spawnAltM = onGround
      ? Math.max(init.position.y, terrainHeightM + this.model.staticGroundCgHeightM)
      : init.position.y;

    const geo = enuToGeocentric(
      { x: init.position.x, y: spawnAltM, z: init.position.z },
      this.seaRadiusM,
    );

    const sdk = this.sdk;
    sdk.setSimTime(0);
    if (this.initializedOnce) {
      sdk.resetToInitialConditions(
        ResetToInitialConditionsMode.START_NEW_OUTPUT |
          ResetToInitialConditionsMode.DONT_EXECUTE_RUN_IC,
      );
    }

    this.restoreInitialTanks();
    this.applySurfaceFriction(ground.surface, true);

    const wind = this.env.windAt(init.position);

    sdk.setPropertyValue('ic/lat-gc-rad', geo.latRad);
    sdk.setPropertyValue('ic/long-gc-rad', geo.lonRad);
    sdk.setPropertyValue('ic/terrain-elevation-ft', terrainHeightM * M_TO_FT);
    sdk.setPropertyValue('ic/h-sl-ft', spawnAltM * M_TO_FT);

    sdk.setPropertyValue('ic/psi-true-rad', euler.psi);
    sdk.setPropertyValue('ic/theta-rad', euler.theta);
    sdk.setPropertyValue('ic/phi-rad', euler.phi);

    // Express `airspeed` (m/s along nose relative to air mass) as inertial NED velocity
    // so `tas === airspeed` at t=0 even when spawning into non-zero ambient wind.
    const cosTheta = Math.cos(euler.theta);
    const airNorthMps = airspeed * cosTheta * Math.cos(euler.psi);
    const airEastMps = airspeed * cosTheta * Math.sin(euler.psi);
    const airDownMps = -airspeed * Math.sin(euler.theta);

    const vNorthMps = onGround ? airNorthMps : airNorthMps - wind.z;
    const vEastMps = onGround ? airEastMps : airEastMps + wind.x;
    const vDownMps = onGround ? airDownMps : airDownMps - wind.y;

    sdk.setPropertyValue('ic/vn-fps', vNorthMps * M_TO_FT);
    sdk.setPropertyValue('ic/ve-fps', vEastMps * M_TO_FT);
    sdk.setPropertyValue('ic/vd-fps', vDownMps * M_TO_FT);
    sdk.setPropertyValue('ic/p-rad_sec', 0);
    sdk.setPropertyValue('ic/q-rad_sec', 0);
    sdk.setPropertyValue('ic/r-rad_sec', 0);

    this.lastControls.pitch = 0;
    this.lastControls.roll = 0;
    this.lastControls.yaw = 0;
    this.lastControls.throttle = throttle;
    this.lastControls.flaps = flaps;
    this.lastControls.brakes = 0;
    this.lastControls.pitchTrim = pitchTrim;
    this.lastControls.engineRunning = engineRunning;

    this.writeControlProperties(this.lastControls, true);
    this.setEngineState(engineRunning, true);
    sdk.setPropertyValue('position/terrain-elevation-asl-ft', terrainHeightM * M_TO_FT);

    sdk.runIc();

    if (!this.initializedOnce) {
      this.measureSeaRadius();
      if (Math.abs(init.position.x) > 0.01 || Math.abs(init.position.z) > 0.01) {
        const refined = enuToGeocentric(
          { x: init.position.x, y: spawnAltM, z: init.position.z },
          this.seaRadiusM,
        );
        sdk.setPropertyValue('ic/lat-gc-rad', refined.latRad);
        sdk.setPropertyValue('ic/long-gc-rad', refined.lonRad);
        sdk.runIc();
      }
      this.initializedOnce = true;
    }

    this.applyWind(wind);
    this.applySurfaceFriction(ground.surface, true);
    this.writeControlProperties(this.lastControls, true);
    this.setEngineState(engineRunning, true);

    // JSBSim's `set-running` spins the prop up near ~1300 RPM initially; when spawning
    // stationary on the ground at idle, settle gear & engine with wheel brakes held so the
    // aircraft starts calmly at idle RPM without creeping forward from the startup surge.
    if (onGround && airspeed === 0 && engineRunning && throttle === 0) {
      sdk.setPropertyValue('fcs/left-brake-cmd-norm', 1.0);
      sdk.setPropertyValue('fcs/right-brake-cmd-norm', 1.0);
      for (let i = 0; i < 150; i++) {
        sdk.setPropertyValue('position/terrain-elevation-asl-ft', terrainHeightM * M_TO_FT);
        sdk.run();
      }
      sdk.setPropertyValue('fcs/left-brake-cmd-norm', 0.0);
      sdk.setPropertyValue('fcs/right-brake-cmd-norm', 0.0);
      this.restoreInitialTanks();
      sdk.setSimTime(0);
    }

    this.state.crashed = false;
    this.state.crashReason = null;
    this.state.hardLanding = false;
    this.syncStateFromSdk(terrainHeightM, ground.surface, false);
    if (!onGround) {
      // The wind only reaches JSBSim's airdata on the next step. Report the requested start.
      const { tas } = this.state;
      if (tas > 0) this.state.ias *= airspeed / tas;
      this.state.tas = airspeed;
      this.state.aoa = this.state.sideslip = 0;
    }
  }

  step(dt: number, controls: Readonly<ControlInputs>, env: EnvironmentQuery): void {
    this.env = env;
    if (this.state.crashed || dt <= 0) {
      return;
    }

    if (Math.abs(dt - this.currentDt) > 1e-9) {
      this.currentDt = dt;
      this.sdk.setDt(dt);
    }

    const preGround = env.groundAt(this.state.position.x, this.state.position.z);
    this.sdk.setPropertyValue('position/terrain-elevation-asl-ft', preGround.height * M_TO_FT);
    this.applySurfaceFriction(preGround.surface, false);

    const wind = env.windAt(this.state.position);
    this.applyWind(wind);

    this.copyControls(controls);
    this.writeControlProperties(this.lastControls, false);
    if (this.engineRunningCmd) this.leanMixture();
    if (controls.engineRunning !== this.engineRunningCmd) {
      this.setEngineState(controls.engineRunning, false);
    }

    const prevOnGround = this.state.onGround;
    const prevVerticalSpeed = this.state.verticalSpeed;

    this.sdk.run();

    // Sample ground at the newly integrated horizontal position for exact AGL & crash checks.
    const latRad = this.sdk.getPropertyValue('position/lat-gc-rad');
    const lonRad = this.sdk.getPropertyValue('position/long-gc-rad');
    const altM = this.sdk.getPropertyValue('position/h-sl-meters');
    if (!Number.isFinite(latRad) || !Number.isFinite(lonRad) || !Number.isFinite(altM)) {
      this.crash('overload');
      return;
    }

    geocentricToEnu(latRad, lonRad, altM, this.seaRadiusM, this.state.position);
    const postGround = env.groundAt(this.state.position.x, this.state.position.z);

    this.syncStateFromSdk(postGround.height, postGround.surface, true);

    // JSBSim sees a horizontal plane at the CG. On a hillside the horizontal
    // velocity can drive the aircraft into the slope even at zero sink rate.
    if (this.state.altitudeAGL <= this.model.staticGroundCgHeightM + 0.1) {
      const n = postGround.normal;
      const v = this.state.velocity;
      if (n.y < 0.999 && v.x * n.x + prevVerticalSpeed * n.y + v.z * n.z < -CRASH_MAX_SINK_MPS) {
        this.crash('ground');
      }
    }
    if (this.hitsWing(env)) this.crash('obstacle');

    // Touchdown sink-rate classification when transitioning from airborne to wheel contact.
    if (!prevOnGround && this.state.onGround) {
      if (prevVerticalSpeed < -CRASH_MAX_SINK_MPS) {
        this.crash('ground');
      } else if (prevVerticalSpeed < -HARD_LANDING_SINK_MPS) {
        this.state.hardLanding = true;
      }
    } else if (!this.state.onGround && this.state.altitudeAGL > 5.0) {
      this.state.hardLanding = false;
    }
  }

  private crash(reason: CrashReason): void {
    this.state.crashed = true;
    this.state.crashReason ??= reason;
  }

  /** The ground query below only covers the CG. Sweep the wing through its surroundings too. */
  private hitsWing(env: EnvironmentQuery): boolean {
    const s = this.state;
    if (!env.wingStrike || s.tas < STRIKE_MIN_SPEED_MPS || s.altitudeAGL > OBSTACLE_MAX_AGL_M)
      return false;
    const { x, y, z, w } = s.orientation;
    const half = this.model.spanM / 2;
    const up = this.model.tipAboveCgM;
    // Right-wing and dorsal axes of the attitude quaternion.
    const rx = half * (1 - 2 * (y * y + z * z));
    const ry = half * 2 * (x * y + w * z);
    const rz = half * 2 * (x * z - w * y);
    const cx = s.position.x + up * 2 * (x * y - w * z);
    const cy = s.position.y + up * (1 - 2 * (x * x + z * z));
    const cz = s.position.z + up * 2 * (y * z + w * x);
    const { leftTip, rightTip } = this;
    leftTip.x = cx - rx;
    leftTip.y = cy - ry;
    leftTip.z = cz - rz;
    rightTip.x = cx + rx;
    rightTip.y = cy + ry;
    rightTip.z = cz + rz;
    return env.wingStrike(leftTip, rightTip);
  }

  getState(): Readonly<FlightState> {
    return this.state;
  }

  dispose(): void {
    this.sdk.destroy();
  }

  private captureInitialTanks(): void {
    this.initialTanks.length = 0;
    let totalCap = 0;
    const catalog = this.sdk.getPropertyCatalog();
    for (const entry of catalog) {
      const match = /^(propulsion\/tank(?:\[\d+\])?)\/contents-lbs\b/.exec(entry);
      if (!match) continue;
      const prefix = match[1]!;
      const prop = `${prefix}/contents-lbs`;
      const lbs = this.sdk.getPropertyValue(prop);
      const pct = this.sdk.getPropertyValue(`${prefix}/pct-full`);
      this.initialTanks.push({ prop, lbs });
      totalCap += pct > 0.01 ? lbs / (pct * 0.01) : lbs;
    }
    if (totalCap > 0) {
      this.totalFuelCapacityLbs = totalCap;
    }
  }

  private restoreInitialTanks(): void {
    for (const tank of this.initialTanks) {
      this.sdk.setPropertyValue(tank.prop, tank.lbs);
    }
  }

  private measureSeaRadius(): void {
    const rVehicleFt = this.sdk.getPropertyValue('position/radius-to-vehicle-ft');
    const hSlFt = this.sdk.getPropertyValue('position/h-sl-ft');
    const measuredM = (rVehicleFt - hSlFt) * FT_TO_M;
    if (Number.isFinite(measuredM) && measuredM > 6_000_000) {
      this.seaRadiusM = measuredM;
    }
  }

  private applySurfaceFriction(surface: SurfaceType, force: boolean): void {
    if (!force && surface === this.lastSurface) return;
    this.lastSurface = surface;
    const { rolling, braking } = SURFACE_FRICTION[surface];
    const sdk = this.sdk;
    for (const unit of ['gear/unit', 'gear/unit[1]', 'gear/unit[2]']) {
      sdk.setPropertyValue(`${unit}/rolling_friction_coeff`, BASE_ROLLING_FRICTION * rolling);
      sdk.setPropertyValue(`${unit}/static_friction_coeff`, BASE_STATIC_FRICTION * braking);
      sdk.setPropertyValue(`${unit}/dynamic_friction_coeff`, BASE_DYNAMIC_FRICTION * braking);
    }
  }

  private applyWind(windEnuMps: Readonly<{ x: number; y: number; z: number }>): void {
    this.sdk.setPropertyValue('atmosphere/wind-north-fps', -windEnuMps.z * M_TO_FT);
    this.sdk.setPropertyValue('atmosphere/wind-east-fps', windEnuMps.x * M_TO_FT);
    this.sdk.setPropertyValue('atmosphere/wind-down-fps', -windEnuMps.y * M_TO_FT);
  }

  private copyControls(src: Readonly<ControlInputs>): void {
    this.lastControls.pitch = clamp(src.pitch, -1, 1);
    this.lastControls.roll = clamp(src.roll, -1, 1);
    this.lastControls.yaw = clamp(src.yaw, -1, 1);
    this.lastControls.throttle = clamp(src.throttle, 0, 1);
    this.lastControls.flaps = clamp(src.flaps, 0, 1);
    this.lastControls.brakes = clamp(src.brakes, 0, 1);
    this.lastControls.pitchTrim = clamp(src.pitchTrim, -1, 1);
    this.lastControls.engineRunning = src.engineRunning;
  }

  private writeControlProperties(c: Readonly<ControlInputs>, instantActuators: boolean): void {
    const sdk = this.sdk;
    // Positive `c.pitch` = pull back (nose up) -> negative aerospace elevator deflection (trailing edge up).
    sdk.setPropertyValue('fcs/elevator-cmd-norm', -c.pitch);
    sdk.setPropertyValue('fcs/pitch-trim-cmd-norm', -c.pitchTrim);
    sdk.setPropertyValue('fcs/aileron-cmd-norm', c.roll);
    sdk.setPropertyValue('fcs/rudder-cmd-norm', c.yaw);
    sdk.setPropertyValue('fcs/throttle-cmd-norm', c.throttle);
    sdk.setPropertyValue('fcs/flap-cmd-norm', c.flaps);
    sdk.setPropertyValue('fcs/left-brake-cmd-norm', c.brakes);
    sdk.setPropertyValue('fcs/right-brake-cmd-norm', c.brakes);

    if (instantActuators) {
      sdk.setPropertyValue('fcs/flap-pos-deg', c.flaps * 30.0);
      sdk.setPropertyValue('fcs/flap-pos-norm', c.flaps);
    }
  }

  private setEngineState(running: boolean, isReset: boolean): void {
    this.engineRunningCmd = running;
    const sdk = this.sdk;
    if (running) {
      sdk.setPropertyValue('propulsion/magneto_cmd', 3);
      this.leanMixture();
      sdk.setPropertyValue('propulsion/set-running', -1);
    } else {
      sdk.setPropertyValue('propulsion/magneto_cmd', 0);
      sdk.setPropertyValue('fcs/mixture-cmd-norm', 0.0);
      sdk.setPropertyValue('fcs/mixture-pos-norm', 0.0);
      if (isReset) {
        sdk.setPropertyValue('propulsion/engine/set-running', 0);
      }
    }
  }

  private leanMixture(): void {
    const pressureRatio = this.sdk.getPropertyValue('atmosphere/delta');
    const mixture = clamp(pressureRatio / FULL_RICH_PRESSURE_RATIO, 0.1, 1);
    this.sdk.setPropertyValue('fcs/mixture-cmd-norm', mixture);
    this.sdk.setPropertyValue('fcs/mixture-pos-norm', mixture);
  }

  private syncStateFromSdk(
    groundHeightM: number,
    surface: SurfaceType,
    evaluateCrash: boolean,
  ): void {
    const sdk = this.sdk;
    const s = this.state;

    const latRad = sdk.getPropertyValue('position/lat-gc-rad');
    const lonRad = sdk.getPropertyValue('position/long-gc-rad');
    const altM = sdk.getPropertyValue('position/h-sl-meters');
    geocentricToEnu(latRad, lonRad, altM, this.seaRadiusM, s.position);

    const psi = normalizeHeadingRad(sdk.getPropertyValue('attitude/psi-rad'));
    const theta = sdk.getPropertyValue('attitude/theta-rad');
    const phi = sdk.getPropertyValue('attitude/phi-rad');
    jsbsimEulerToQuat(psi, theta, phi, s.orientation);

    const vNorthFps = sdk.getPropertyValue('velocities/v-north-fps');
    const vEastFps = sdk.getPropertyValue('velocities/v-east-fps');
    const vDownFps = sdk.getPropertyValue('velocities/v-down-fps');
    s.velocity.x = vEastFps * FT_TO_M;
    s.velocity.y = -vDownFps * FT_TO_M;
    s.velocity.z = -vNorthFps * FT_TO_M;

    // Body rates (p = roll right, q = pitch up, r = yaw right) -> Three.js local (+X right, +Y up, +Z aft)
    const p = sdk.getPropertyValue('velocities/p-rad_sec');
    const q = sdk.getPropertyValue('velocities/q-rad_sec');
    const r = sdk.getPropertyValue('velocities/r-rad_sec');
    s.angularVelocity.x = q;
    s.angularVelocity.y = -r;
    s.angularVelocity.z = -p;

    s.ias = Math.max(0, sdk.getPropertyValue('velocities/vc-kts') * KT_TO_MPS);
    s.tas = Math.max(0, sdk.getPropertyValue('velocities/vtrue-fps') * FT_TO_M);
    s.verticalSpeed = sdk.getPropertyValue('velocities/h-dot-fps') * FT_TO_M;
    s.altitudeMSL = altM;
    s.altitudeAGL = Math.max(0, altM - groundHeightM);

    s.heading = psi;
    s.pitch = theta;
    s.roll = phi;
    s.aoa = sdk.getPropertyValue('aero/alpha-rad');
    s.sideslip = sdk.getPropertyValue('aero/beta-rad');

    const wheelWow =
      sdk.getPropertyValue('gear/unit/WOW') > 0.5 ||
      sdk.getPropertyValue('gear/unit[1]/WOW') > 0.5 ||
      sdk.getPropertyValue('gear/unit[2]/WOW') > 0.5;
    s.onGround = wheelWow;
    s.groundSurface = surface;
    s.noseSteerRad = sdk.getPropertyValue('fcs/steer-pos-deg') * DEG2RAD;

    const nz = sdk.getPropertyValue('accelerations/Nz');
    s.gLoad = wheelWow && s.ias < 2.0 && Math.abs(nz) < 0.05 ? 1.0 : nz;

    s.rpm = Math.max(0, sdk.getPropertyValue('propulsion/engine/engine-rpm'));
    s.throttle = this.lastControls.throttle;

    const totalFuelLbs = sdk.getPropertyValue('propulsion/total-fuel-lbs');
    s.fuel = clamp(totalFuelLbs / this.totalFuelCapacityLbs, 0, 1);
    s.engineRunning = this.engineRunningCmd && s.fuel > 0.001;

    s.aileron = clamp(sdk.getPropertyValue('fcs/left-aileron-pos-norm'), -1, 1);
    s.elevator = clamp(-sdk.getPropertyValue('fcs/elevator-pos-norm'), -1, 1);
    s.rudder = clamp(-sdk.getPropertyValue('fcs/rudder-pos-norm'), -1, 1);
    s.flaps = clamp(sdk.getPropertyValue('fcs/flap-pos-norm'), 0, 1);
    s.brakes = this.lastControls.brakes;

    const invMaxStrut = 1 / this.model.maxStrutTravelFt;
    s.gearCompression[0] = clamp(
      sdk.getPropertyValue('gear/unit/compression-ft') * invMaxStrut,
      0,
      1,
    );
    s.gearCompression[1] = clamp(
      sdk.getPropertyValue('gear/unit[1]/compression-ft') * invMaxStrut,
      0,
      1,
    );
    s.gearCompression[2] = clamp(
      sdk.getPropertyValue('gear/unit[2]/compression-ft') * invMaxStrut,
      0,
      1,
    );

    s.forces.lift = sdk.getPropertyValue('forces/fwz-aero-lbs') * LBF_TO_N;
    s.forces.drag = sdk.getPropertyValue('forces/fwx-aero-lbs') * LBF_TO_N;
    s.forces.thrust = sdk.getPropertyValue('propulsion/engine/thrust-lbs') * LBF_TO_N;
    s.forces.weight = sdk.getPropertyValue('inertia/weight-lbs') * LBF_TO_N;

    s.stalling = !wheelWow && s.ias > 8.0 && s.aoa >= this.model.stallAoaRad;

    if (evaluateCrash && !s.crashed) {
      const hitTerrain = altM < groundHeightM + CRASH_MIN_CG_CLEARANCE_M;
      const hitWater = surface === 'water' && (wheelWow || altM < groundHeightM + 1.1);
      const structuralOverload = !wheelWow && Math.abs(s.gLoad) > CRASH_MAX_G;
      const invertedGroundImpact =
        s.altitudeAGL < 1.8 &&
        (Math.abs(phi) > CRASH_MAX_GROUND_BANK_RAD || Math.abs(theta) > CRASH_MAX_GROUND_PITCH_RAD);
      const highSpeedWingtipStrike =
        s.tas > 12.0 &&
        (sdk.getPropertyValue('contact/unit[4]/WOW') > 0.5 ||
          sdk.getPropertyValue('contact/unit[5]/WOW') > 0.5);

      if (hitWater) this.crash('water');
      else if (hitTerrain || invertedGroundImpact || highSpeedWingtipStrike) this.crash('ground');
      else if (structuralOverload) this.crash('overload');
      else if (s.ias > this.model.breakupIasMps) this.crash('overspeed');
    }
  }
}
