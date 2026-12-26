import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXED_STEP_DT } from '@/core/SimulationLoop';
import {
  createDefaultControls,
  FLAT_CALM_ENVIRONMENT,
  type EnvironmentQuery,
} from '@/physics/FlightDynamics';
import {
  enuToGeocentric,
  geocentricToEnu,
  jsbsimEulerToQuat,
  quatToJsbsimEuler,
} from '@/physics/jsbsim/coords';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import {
  clamp,
  DEG2RAD,
  KT_TO_MPS,
  M_TO_FT,
  MPS_TO_FPM,
  MPS_TO_KT,
  RAD2DEG,
  type Quat,
  type Vec3,
} from '@/utils/math';

function signedAngleDiff(a: number, b: number): number {
  const twoPi = Math.PI * 2;
  let d = (((a - b) % twoPi) + twoPi) % twoPi;
  if (d > Math.PI) d -= twoPi;
  return d;
}

describe('JSBSim coordinate & attitude conversions', () => {
  it('round-trips Euler (psi, theta, phi) <-> Three.js ENU quaternion', () => {
    const out: Quat = { x: 0, y: 0, z: 0, w: 1 };
    const samples = [
      { psi: 0, theta: 0, phi: 0 },
      { psi: 90 * DEG2RAD, theta: 12 * DEG2RAD, phi: -25 * DEG2RAD },
      { psi: 215 * DEG2RAD, theta: -18 * DEG2RAD, phi: 38 * DEG2RAD },
      { psi: 355 * DEG2RAD, theta: 8 * DEG2RAD, phi: 5 * DEG2RAD },
    ];

    for (const s of samples) {
      jsbsimEulerToQuat(s.psi, s.theta, s.phi, out);
      const back = quatToJsbsimEuler(out);
      expect(signedAngleDiff(back.psi, s.psi)).toBeCloseTo(0, 6);
      expect(back.theta).toBeCloseTo(s.theta, 6);
      expect(back.phi).toBeCloseTo(s.phi, 6);
    }
  });

  it('round-trips ENU meters <-> geocentric radians across a 40x40 km world', () => {
    const radius = 6378137.0;
    const out: Vec3 = { x: 0, y: 0, z: 0 };
    const coords = [
      { x: 0, y: 0, z: 0 },
      { x: 19500, y: 2400, z: -18200 },
      { x: -16400, y: 125, z: 17800 },
    ];

    for (const c of coords) {
      const geo = enuToGeocentric(c, radius);
      geocentricToEnu(geo.latRad, geo.lonRad, geo.altM, radius, out);
      expect(out.x).toBeCloseTo(c.x, 3);
      expect(out.y).toBeCloseTo(c.y, 6);
      expect(out.z).toBeCloseTo(c.z, 3);
    }
  });
});

describe('JsbsimFlightDynamics — clean-room C172 flight envelope (TEST_PLAN §A)', () => {
  let fdm: JsbsimFlightDynamics;

  beforeAll(async () => {
    fdm = await JsbsimFlightDynamics.create();
  });

  afterAll(() => {
    fdm.dispose();
  });

  it('settles on elevated terrain with resting suspension compression and idle RPM', () => {
    const mountainEnv: EnvironmentQuery = {
      groundAt: () => ({
        height: 420,
        normal: { x: 0, y: 1, z: 0 },
        surface: 'asphalt',
      }),
      windAt: () => ({ x: 0, y: 0, z: 0 }),
    };

    const controls = createDefaultControls();
    // Prime environment and reset onto the 420 m MSL runway.
    fdm.step(FIXED_STEP_DT, controls, mountainEnv);
    fdm.reset({
      position: { x: 250, y: 421.4, z: -800 },
      heading: Math.PI * 0.5, // East (+X)
      airspeed: 0,
      throttle: 0,
      engineRunning: true,
      onGround: true,
    });

    for (let i = 0; i < 180; i++) {
      fdm.step(FIXED_STEP_DT, controls, mountainEnv);
    }

    const s = fdm.getState();
    expect(s.onGround).toBe(true);
    expect(s.crashed).toBe(false);
    expect(s.altitudeMSL).toBeGreaterThan(421.1);
    expect(s.altitudeMSL).toBeLessThan(421.8);
    expect(s.altitudeAGL).toBeGreaterThan(1.1);
    expect(s.gearCompression[0]).toBeGreaterThan(0.05);
    expect(s.gearCompression[1]).toBeGreaterThan(0.05);
    expect(s.rpm).toBeGreaterThan(550);
    expect(s.rpm).toBeLessThan(900);
  });

  it('accelerates on runway to 55 KIAS within 300–450 m, stays grounded <45 kt, and rotates cleanly', () => {
    fdm.step(FIXED_STEP_DT, createDefaultControls(), FLAT_CALM_ENVIRONMENT);
    fdm.reset({
      position: { x: 0, y: 1.38, z: 0 },
      heading: 0, // North (-Z)
      airspeed: 0,
      throttle: 0,
      engineRunning: true,
      onGround: true,
    });

    const controls = createDefaultControls();
    for (let i = 0; i < 90; i++) {
      fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);
    }

    const startZ = fdm.getState().position.z;
    controls.throttle = 1.0;

    let onGroundBelow45Kt = true;
    let rollDistTo55KtM: number | null = null;
    let liftoffKias: number | null = null;

    for (let i = 0; i < 120 * 35; i++) {
      const s = fdm.getState();
      const kias = s.ias * MPS_TO_KT;
      const headingErr = signedAngleDiff(s.heading, 0);

      // Hold runway centerline and rotate smoothly once reaching 55 KIAS.
      controls.yaw = clamp(-headingErr * 2.0, -0.5, 0.5);
      controls.roll = clamp(-s.roll * 1.5, -0.4, 0.4);
      if (kias >= 55) {
        const targetPitch = 9.0 * DEG2RAD;
        controls.pitch = clamp((targetPitch - s.pitch) * 2.4 - s.angularVelocity.x * 0.6, 0, 0.45);
      } else {
        controls.pitch = 0;
      }

      fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);

      const next = fdm.getState();
      const nextKias = next.ias * MPS_TO_KT;
      const distNorthM = startZ - next.position.z;

      if (nextKias < 45 && !next.onGround) {
        onGroundBelow45Kt = false;
      }
      if (rollDistTo55KtM === null && nextKias >= 55) {
        rollDistTo55KtM = distNorthM;
      }
      if (liftoffKias === null && !next.onGround && i > 120) {
        liftoffKias = nextKias;
      }
    }

    const finalState = fdm.getState();
    expect(onGroundBelow45Kt).toBe(true);
    expect(rollDistTo55KtM).not.toBeNull();
    expect(rollDistTo55KtM!).toBeGreaterThanOrEqual(300);
    expect(rollDistTo55KtM!).toBeLessThanOrEqual(450);
    expect(liftoffKias).not.toBeNull();
    expect(liftoffKias!).toBeGreaterThanOrEqual(52);
    expect(finalState.onGround).toBe(false);
    expect(finalState.altitudeAGL).toBeGreaterThan(12);
    expect(finalState.crashed).toBe(false);
  });

  it('cruises level at ~2400 RPM around 100–115 KTAS with |VS| <= 100 fpm', () => {
    fdm.reset({
      position: { x: 0, y: 600, z: 0 },
      heading: 0,
      airspeed: 107 * KT_TO_MPS,
      throttle: 0.76,
      engineRunning: true,
      onGround: false,
    });

    const controls = createDefaultControls();
    controls.throttle = 0.76;

    // Simple altitude/VS hold loop simulating pilot trimming for level flight.
    let trim = 0;
    for (let i = 0; i < 120 * 40; i++) {
      const s = fdm.getState();
      const vsFpm = s.verticalSpeed * MPS_TO_FPM;
      trim = clamp(trim - vsFpm * 0.000003, -0.35, 0.35);
      controls.pitchTrim = trim;
      controls.pitch = clamp(-vsFpm * 0.00025 - s.angularVelocity.x * 0.4, -0.4, 0.4);
      controls.roll = clamp(-s.roll * 1.8 - -s.angularVelocity.z * 0.3, -0.4, 0.4);
      fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);
    }

    const s = fdm.getState();
    const ktas = s.tas * MPS_TO_KT;
    const vsFpm = s.verticalSpeed * MPS_TO_FPM;

    expect(s.rpm).toBeGreaterThan(2280);
    expect(s.rpm).toBeLessThan(2540);
    expect(ktas).toBeGreaterThanOrEqual(100);
    expect(ktas).toBeLessThanOrEqual(115);
    expect(Math.abs(vsFpm)).toBeLessThanOrEqual(100);
  });

  it('climbs at ~600–750 fpm near sea level when holding Vy (~74 KIAS) at full throttle', () => {
    fdm.reset({
      position: { x: 0, y: 120, z: 0 },
      heading: 0,
      airspeed: 74 * KT_TO_MPS,
      throttle: 1.0,
      engineRunning: true,
      onGround: false,
    });

    const controls = createDefaultControls();
    controls.throttle = 1.0;

    // Cascaded speed-via-pitch hold (damps phugoid mode cleanly just like a real pilot).
    let targetPitchRad = 9.5 * DEG2RAD;
    for (let i = 0; i < 120 * 35; i++) {
      const s = fdm.getState();
      const kias = s.ias * MPS_TO_KT;
      const speedErr = kias - 74; // positive = too fast -> raise target pitch
      targetPitchRad = clamp(
        targetPitchRad + speedErr * FIXED_STEP_DT * 0.0035,
        2 * DEG2RAD,
        16 * DEG2RAD,
      );
      const desiredPitch = targetPitchRad + speedErr * 0.004;
      controls.pitch = clamp(
        (desiredPitch - s.pitch) * 2.6 - s.angularVelocity.x * 0.65,
        -0.5,
        0.6,
      );
      controls.roll = clamp(-s.roll * 1.8, -0.4, 0.4);
      fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);
    }

    const s = fdm.getState();
    const kias = s.ias * MPS_TO_KT;
    const vsFpm = s.verticalSpeed * MPS_TO_FPM;

    expect(kias).toBeGreaterThan(71);
    expect(kias).toBeLessThan(77);
    expect(vsFpm).toBeGreaterThanOrEqual(600);
    expect(vsFpm).toBeLessThanOrEqual(760);
  });

  it('glides power-off at ~68 KIAS with an aerodynamic glide ratio around ~9:1', () => {
    fdm.reset({
      position: { x: 0, y: 1100, z: 0 },
      heading: 0,
      airspeed: 68 * KT_TO_MPS,
      throttle: 0,
      engineRunning: false,
      onGround: false,
    });

    const controls = createDefaultControls();
    controls.throttle = 0;
    controls.engineRunning = false;

    let targetPitchRad = -2.0 * DEG2RAD;
    const stepGlide = () => {
      const s = fdm.getState();
      const kias = s.ias * MPS_TO_KT;
      const err = kias - 68;
      targetPitchRad = clamp(
        targetPitchRad + err * FIXED_STEP_DT * 0.0035,
        -10 * DEG2RAD,
        6 * DEG2RAD,
      );
      const desiredPitch = targetPitchRad + err * 0.004;
      controls.pitch = clamp(
        (desiredPitch - s.pitch) * 2.6 - s.angularVelocity.x * 0.65,
        -0.5,
        0.5,
      );
      controls.roll = clamp(-s.roll * 1.8, -0.4, 0.4);
      fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);
    };

    // Stabilize speed at 68 KIAS for 15 s, then measure 20 s steady glide.
    for (let i = 0; i < 120 * 15; i++) stepGlide();
    const startAltM = fdm.getState().altitudeMSL;
    const startX = fdm.getState().position.x;
    const startZ = fdm.getState().position.z;

    for (let i = 0; i < 120 * 20; i++) stepGlide();
    const end = fdm.getState();

    const altLostM = startAltM - end.altitudeMSL;
    const horizDistM = Math.hypot(end.position.x - startX, end.position.z - startZ);
    const glideRatio = horizDistM / altLostM;

    expect(end.ias * MPS_TO_KT).toBeGreaterThan(66);
    expect(end.ias * MPS_TO_KT).toBeLessThan(70);
    expect(altLostM).toBeGreaterThan(40);
    expect(glideRatio).toBeGreaterThanOrEqual(8.0);
    expect(glideRatio).toBeLessThanOrEqual(10.2);
  });

  it('stalls near ~48 KIAS clean and ~40 KIAS full-flap, then recovers within <300 ft', () => {
    const measureStallSpeed = (flaps: number): { stallKias: number; stallAltM: number } => {
      fdm.reset({
        position: { x: 0, y: 1200, z: 0 },
        heading: 0,
        airspeed: 62 * KT_TO_MPS,
        throttle: 0,
        flaps,
        engineRunning: false,
        onGround: false,
      });

      const controls = createDefaultControls();
      controls.throttle = 0;
      controls.flaps = flaps;
      controls.engineRunning = false;

      for (let i = 0; i < 120 * 25; i++) {
        const s = fdm.getState();
        // Pull back progressively to hold altitude until AoA exceeds stall onset.
        controls.pitch = clamp(-s.verticalSpeed * 0.14 - s.angularVelocity.x * 0.35, -0.4, 1.0);
        controls.roll = clamp(-s.roll * 1.8, -0.4, 0.4);
        fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);

        const next = fdm.getState();
        if (next.stalling && next.aoa * RAD2DEG >= 16.0) {
          return { stallKias: next.ias * MPS_TO_KT, stallAltM: next.altitudeMSL };
        }
      }
      throw new Error(`Stall tetiklenmedi (flaps=${flaps})`);
    };

    const clean = measureStallSpeed(0);
    expect(clean.stallKias).toBeGreaterThanOrEqual(45);
    expect(clean.stallKias).toBeLessThanOrEqual(51);

    // Recover from the clean stall right after stall break: nose down + full power.
    let minAltM = clean.stallAltM;
    const recoveryControls = createDefaultControls();
    recoveryControls.engineRunning = true;
    recoveryControls.throttle = 1.0;

    for (let i = 0; i < 120 * 8; i++) {
      const s = fdm.getState();
      minAltM = Math.min(minAltM, s.altitudeMSL);
      const kias = s.ias * MPS_TO_KT;
      // Unload AoA below 60 kt, then gently pull out into a climb.
      recoveryControls.pitch =
        kias < 58
          ? -0.18
          : clamp(0.16 - s.verticalSpeed * 0.04 - s.angularVelocity.x * 0.4, -0.2, 0.35);
      recoveryControls.roll = clamp(-s.roll * 1.8, -0.4, 0.4);
      fdm.step(FIXED_STEP_DT, recoveryControls, FLAT_CALM_ENVIRONMENT);
    }

    const recovered = fdm.getState();
    const altLossFt = (clean.stallAltM - minAltM) * M_TO_FT;
    expect(recovered.stalling).toBe(false);
    expect(recovered.verticalSpeed).toBeGreaterThan(0);
    expect(altLossFt).toBeLessThan(300);

    const fullFlap = measureStallSpeed(1);
    expect(fullFlap.stallKias).toBeGreaterThanOrEqual(38);
    expect(fullFlap.stallKias).toBeLessThanOrEqual(43.5);
    expect(fullFlap.stallKias).toBeLessThan(clean.stallKias - 5);
  });

  it('loses altitude in an uncoordinated 30° banked turn with fixed elevator and brakes to a full stop', () => {
    // 1. Uncoordinated 30° bank from trimmed level flight with elevator fixed -> loses altitude.
    fdm.reset({
      position: { x: 0, y: 800, z: 0 },
      heading: 0,
      airspeed: 100 * KT_TO_MPS,
      throttle: 0.72,
      engineRunning: true,
      onGround: false,
    });

    const turnControls = createDefaultControls();
    turnControls.throttle = 0.72;
    let levelTrim = 0;
    for (let i = 0; i < 120 * 12; i++) {
      const s = fdm.getState();
      const vsFpm = s.verticalSpeed * MPS_TO_FPM;
      levelTrim = clamp(levelTrim - vsFpm * 0.000004, -0.35, 0.35);
      turnControls.pitchTrim = levelTrim;
      turnControls.pitch = clamp(-vsFpm * 0.00025 - s.angularVelocity.x * 0.4, -0.3, 0.3);
      turnControls.roll = clamp(-s.roll * 1.8, -0.4, 0.4);
      fdm.step(FIXED_STEP_DT, turnControls, FLAT_CALM_ENVIRONMENT);
    }

    const levelAltM = fdm.getState().altitudeMSL;
    // Lock elevator & trim, then roll into an uncoordinated 30° bank (no rudder, no back-elevator).
    turnControls.pitch = 0;
    turnControls.yaw = 0;
    const targetBank = 30 * DEG2RAD;
    for (let i = 0; i < 120 * 12; i++) {
      const s = fdm.getState();
      turnControls.roll = clamp((targetBank - s.roll) * 1.6, -0.5, 0.5);
      fdm.step(FIXED_STEP_DT, turnControls, FLAT_CALM_ENVIRONMENT);
    }
    const banked = fdm.getState();
    expect(banked.altitudeMSL).toBeLessThan(levelAltM - 15);
    expect(banked.verticalSpeed).toBeLessThan(-1.5);
    expect(banked.heading).toBeGreaterThan(25 * DEG2RAD);

    // 2. Wheel braking from 60 KIAS on runway to a straight full stop.
    fdm.reset({
      position: { x: 0, y: 1.38, z: 0 },
      heading: 0,
      airspeed: 60 * KT_TO_MPS,
      throttle: 0,
      engineRunning: true,
      onGround: true,
    });

    const brakeControls = createDefaultControls();
    brakeControls.throttle = 0;
    brakeControls.brakes = 1.0;

    for (let i = 0; i < 120 * 14; i++) {
      const s = fdm.getState();
      const headingErr = signedAngleDiff(s.heading, 0);
      brakeControls.yaw = clamp(-headingErr * 2.0, -0.5, 0.5);
      fdm.step(FIXED_STEP_DT, brakeControls, FLAT_CALM_ENVIRONMENT);
      if (fdm.getState().ias < 0.2) break;
    }

    const stopped = fdm.getState();
    expect(stopped.ias * MPS_TO_KT).toBeLessThan(1.0);
    expect(stopped.onGround).toBe(true);
    expect(Math.abs(stopped.position.x)).toBeLessThan(5);
    expect(-stopped.position.z).toBeLessThan(350);
  });

  it('is strictly deterministic across resets and responds physically to headwind', () => {
    const runSequence = (windNorthSouthMps: number) => {
      const env: EnvironmentQuery = {
        groundAt: FLAT_CALM_ENVIRONMENT.groundAt,
        // Positive +Z in ENU is air moving South = North headwind when flying North (-Z).
        windAt: () => ({ x: 0, y: 0, z: windNorthSouthMps }),
      };

      fdm.step(FIXED_STEP_DT, createDefaultControls(), env);
      fdm.reset({
        position: { x: 100, y: 500, z: -200 },
        heading: 0,
        airspeed: 45,
        throttle: 0.8,
        engineRunning: true,
        onGround: false,
      });

      const c = createDefaultControls();
      for (let i = 0; i < 360; i++) {
        c.throttle = 0.8;
        c.pitch = Math.sin(i * 0.03) * 0.15;
        c.roll = Math.cos(i * 0.02) * 0.2;
        c.yaw = 0.05;
        fdm.step(FIXED_STEP_DT, c, env);
      }
      return structuredClone(fdm.getState());
    };

    const runA = runSequence(0);
    const runB = runSequence(0);
    expect(runB.position).toEqual(runA.position);
    expect(runB.orientation).toEqual(runA.orientation);
    expect(runB.ias).toBe(runA.ias);
    expect(runB.rpm).toBe(runA.rpm);
    expect(runB.fuel).toBe(runA.fuel);

    // 10 m/s headwind: ground distance North over 3 s is reduced compared to calm air.
    const headwindRun = runSequence(10);
    const calmNorthTravel = -200 - runA.position.z;
    const headwindNorthTravel = -200 - headwindRun.position.z;
    expect(headwindNorthTravel).toBeLessThan(calmNorthTravel - 15);
  });
});
