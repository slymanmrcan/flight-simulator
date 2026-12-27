import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { C172_CLEANROOM_MODEL } from '@/aircraft/c172/c172Model';
import { FlatRunwayEnvironment } from '@/airports/FlatRunwayEnvironment';
import {
  getRunwayThresholdSpawn,
  MAIN_RUNWAY,
  type RunwayDefinition,
} from '@/airports/MainAirport';
import { FIXED_STEP_DT } from '@/core/SimulationLoop';
import { createDefaultControls } from '@/physics/FlightDynamics';
import { jsbsimEulerToQuat } from '@/physics/jsbsim/coords';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { clamp, DEG2RAD, KT_TO_MPS, RAD2DEG } from '@/utils/math';

function signedHeadingErr(heading: number): number {
  const twoPi = Math.PI * 2;
  let d = ((heading % twoPi) + twoPi) % twoPi;
  if (d > Math.PI) d -= twoPi;
  return d;
}

describe('MainAirport & FlatRunwayEnvironment', () => {
  it('maps the 1500 m x 30 m runway to asphalt, shoulders/overruns to dirt, and airfield to grass', () => {
    const env = new FlatRunwayEnvironment([MAIN_RUNWAY]);

    // Inside paved 1500 m x 30 m strip (z in [-1500, 0], x in [-15, 15]).
    expect(env.groundAt(0, -25).surface).toBe('asphalt');
    expect(env.groundAt(-14.9, -750).surface).toBe('asphalt');
    expect(env.groundAt(14.9, -1495).surface).toBe('asphalt');

    // Lateral shoulder & longitudinal blast overrun.
    expect(env.groundAt(16.5, -750).surface).toBe('dirt');
    expect(env.groundAt(0, 15).surface).toBe('dirt');
    expect(env.groundAt(0, -1520).surface).toBe('dirt');

    // Surrounding flat meadow.
    expect(env.groundAt(45, -750).surface).toBe('grass');
    expect(env.groundAt(0, 60).surface).toBe('grass');

    const rwy36 = getRunwayThresholdSpawn(MAIN_RUNWAY, 1.38, 25, false);
    expect(rwy36.position).toEqual({ x: 0, y: 1.38, z: -25 });
    expect(rwy36.heading).toBe(0);

    const rwy18 = getRunwayThresholdSpawn(MAIN_RUNWAY, 1.38, 25, true);
    expect(rwy18.position).toEqual({ x: 0, y: 1.38, z: -1475 });
    expect(rwy18.heading).toBeCloseTo(Math.PI, 6);
  });

  it('supports angled elevated runways cleanly', () => {
    const angledStrip: RunwayDefinition = {
      id: 'ridge-strip',
      name: 'Dağ Pisti',
      center: { x: 2000, y: 350, z: -3000 },
      headingRad: 60 * DEG2RAD,
      lengthM: 600,
      widthM: 20,
      shoulderM: 2,
      overrunM: 15,
      primaryDesignator: '06',
      reciprocalDesignator: '24',
    };
    const env = new FlatRunwayEnvironment([MAIN_RUNWAY, angledStrip]);
    const centerSample = env.groundAt(2000, -3000);
    expect(centerSample.surface).toBe('asphalt');
    expect(centerSample.height).toBe(350);
  });
});

describe('Landing gear spring-damper, braking, and nosewheel steering (Step 1.5)', () => {
  let fdm: JsbsimFlightDynamics;
  const airfieldEnv = new FlatRunwayEnvironment([MAIN_RUNWAY]);

  beforeAll(async () => {
    fdm = await JsbsimFlightDynamics.create(undefined, { environment: airfieldEnv });
  });

  afterAll(() => {
    fdm.dispose();
  });

  it('absorbs touchdown via spring-damper without bouncing airborne and classifies normal vs hard vs crash', () => {
    const controls = createDefaultControls();

    // 1. Normal flare drop from ~1.85 m MSL (~0.45 m above wheel contact) at 52 kt.
    fdm.reset({
      position: { x: 0, y: 1.85, z: -100 },
      heading: 0,
      airspeed: 52 * KT_TO_MPS,
      throttle: 0,
      engineRunning: true,
      onGround: false,
    });

    let touchedDown = false;
    let bouncedAfterSettle = false;
    let peakMainCompression = 0;

    for (let i = 0; i < 120 * 4; i++) {
      fdm.step(FIXED_STEP_DT, controls, airfieldEnv);
      const s = fdm.getState();
      peakMainCompression = Math.max(peakMainCompression, s.gearCompression[1]);
      if (s.onGround) touchedDown = true;
      if (touchedDown && i > 120 * 2 && !s.onGround) {
        bouncedAfterSettle = true;
      }
    }

    const normalState = fdm.getState();
    expect(touchedDown).toBe(true);
    expect(bouncedAfterSettle).toBe(false);
    expect(peakMainCompression).toBeGreaterThan(0.18);
    expect(normalState.hardLanding).toBe(false);
    expect(normalState.crashed).toBe(false);

    // 2. Hard landing: descending from ~3.2 m MSL with steep downward pitch so sink exceeds 3.0 m/s.
    fdm.reset({
      position: { x: 0, y: 4.5, z: -100 },
      heading: 0,
      airspeed: 55 * KT_TO_MPS,
      throttle: 0,
      engineRunning: true,
      onGround: false,
    });
    const diveControls = createDefaultControls();
    for (let i = 0; i < 120 * 3; i++) {
      const s = fdm.getState();
      diveControls.pitch = s.altitudeAGL > 2.2 ? -0.45 : 0.05;
      fdm.step(FIXED_STEP_DT, diveControls, airfieldEnv);
      if (fdm.getState().onGround) break;
    }
    expect(fdm.getState().onGround).toBe(true);
    expect(fdm.getState().hardLanding).toBe(true);
    expect(fdm.getState().crashed).toBe(false);
  });

  it.each([-30, 30])('detects a wingtip strike before wheel contact at %i° bank', (bank) => {
    fdm.reset({
      position: { x: 0, y: 2.4, z: -100 },
      orientation: jsbsimEulerToQuat(0, 0, bank * DEG2RAD, { x: 0, y: 0, z: 0, w: 1 }),
      airspeed: 30,
      onGround: false,
    });
    const controls = createDefaultControls();
    // The low wing touches within 0.25 s while both main wheels are still clear.
    for (let i = 0; i < 30; i++) fdm.step(FIXED_STEP_DT, controls, airfieldEnv);

    const state = fdm.getState();
    expect(state.onGround).toBe(false);
    expect(state.altitudeAGL).toBeGreaterThan(2);
    expect(state.crashed).toBe(true);
  });

  it('transfers weight onto nose strut under braking and reflects asphalt vs grass friction', () => {
    const controls = createDefaultControls();

    // Measure braking distance from 50 kt on paved runway (asphalt, x = 0) vs meadow (grass, x = 80).
    const measureBrakingRun = (xPos: number, applyBrakes: boolean) => {
      fdm.reset({
        position: { x: xPos, y: C172_CLEANROOM_MODEL.staticGroundCgHeightM, z: -50 },
        heading: 0,
        airspeed: 50 * KT_TO_MPS,
        throttle: 0,
        engineRunning: true,
        onGround: true,
      });

      let peakNoseComp = 0;
      const startZ = fdm.getState().position.z;
      for (let i = 0; i < 120 * 10; i++) {
        const s = fdm.getState();
        controls.throttle = 0;
        controls.brakes = applyBrakes ? 1.0 : 0.0;
        controls.yaw = clamp(-signedHeadingErr(s.heading) * 1.5, -0.3, 0.3);
        fdm.step(FIXED_STEP_DT, controls, airfieldEnv);
        peakNoseComp = Math.max(peakNoseComp, fdm.getState().gearCompression[0]);
        if (applyBrakes && fdm.getState().ias < 0.25) break;
      }
      const end = fdm.getState();
      return {
        distM: startZ - end.position.z,
        endIasMps: end.ias,
        peakNoseComp,
        surface: end.groundSurface,
      };
    };

    const coastAsphalt = measureBrakingRun(0, false);
    const coastGrass = measureBrakingRun(80, false);
    expect(coastAsphalt.surface).toBe('asphalt');
    expect(coastGrass.surface).toBe('grass');
    // Unbraked rolling resistance slows aircraft faster on grass than smooth asphalt.
    expect(coastGrass.endIasMps).toBeLessThan(coastAsphalt.endIasMps - 2.0);

    const brakeAsphalt = measureBrakingRun(0, true);
    const brakeGrass = measureBrakingRun(80, true);
    // Forward weight transfer compresses nose strut during heavy braking without nosing over.
    expect(brakeAsphalt.peakNoseComp).toBeGreaterThan(coastAsphalt.peakNoseComp + 0.06);
    // Dry asphalt provides stronger peak braking traction than grass turf.
    expect(brakeAsphalt.distM).toBeLessThan(brakeGrass.distM);
  });

  it('provides tight ±22° bungee nosewheel steering at taxi speed and softens steering at high speed', () => {
    const controls = createDefaultControls();

    // 1. Low-speed taxi turn (~8-12 kt) on runway: full right pedal turns sharply right (+X).
    fdm.reset({
      position: { x: -10, y: C172_CLEANROOM_MODEL.staticGroundCgHeightM, z: -100 },
      heading: 0,
      airspeed: 8 * KT_TO_MPS,
      throttle: 0.25,
      engineRunning: true,
      onGround: true,
    });

    controls.throttle = 0.22;
    controls.yaw = 1.0; // full right pedal
    for (let i = 0; i < 120 * 4; i++) {
      fdm.step(FIXED_STEP_DT, controls, airfieldEnv);
    }
    const taxiState = fdm.getState();
    const lowSpeedSteerDeg = taxiState.noseSteerRad * RAD2DEG;
    expect(lowSpeedSteerDeg).toBeGreaterThan(15);
    expect(taxiState.position.x).toBeGreaterThan(-4); // turned right from x=-10
    expect(taxiState.heading).toBeGreaterThan(45 * DEG2RAD);

    // 2. High-speed roll (55 kt): bungee schedule limits nosewheel steering angle below 7°.
    fdm.reset({
      position: { x: 0, y: C172_CLEANROOM_MODEL.staticGroundCgHeightM, z: -100 },
      heading: 0,
      airspeed: 55 * KT_TO_MPS,
      throttle: 0.5,
      engineRunning: true,
      onGround: true,
    });
    controls.throttle = 0.5;
    controls.yaw = 1.0;
    fdm.step(FIXED_STEP_DT, controls, airfieldEnv);
    const highSpeedSteerDeg = fdm.getState().noseSteerRad * RAD2DEG;
    expect(highSpeedSteerDeg).toBeGreaterThan(2.5);
    expect(highSpeedSteerDeg).toBeLessThan(7.0);
  });
});
