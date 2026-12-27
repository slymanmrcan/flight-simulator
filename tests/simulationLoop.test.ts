import { describe, expect, it } from 'vitest';
import { FIXED_STEP_DT, FIXED_STEP_HZ, SimulationLoop } from '@/core/SimulationLoop';
import {
  createDefaultControls,
  createEmptyFlightState,
  IdleFlightDynamics,
  type ControlInputs,
  type EnvironmentQuery,
  type FlightDynamics,
  type FlightInitState,
  type FlightState,
} from '@/physics/FlightDynamics';
import { DEG2RAD, quatFromHeading } from '@/utils/math';

/** Deterministic test FDM advancing north (-Z) at 50 m/s and yawing 90 deg/s. */
class LinearTestFdm implements FlightDynamics {
  readonly name = 'linear-test';
  private readonly state = createEmptyFlightState();
  private heading = 0;

  reset(init: FlightInitState): void {
    this.state.position = { ...init.position };
    this.heading = init.heading ?? 0;
    quatFromHeading(this.heading, this.state.orientation);
    this.state.heading = this.heading;
  }

  step(dt: number, _controls: Readonly<ControlInputs>, _env: EnvironmentQuery): void {
    this.state.position.z -= 50 * dt;
    this.heading += 90 * DEG2RAD * dt;
    this.state.heading = this.heading;
    quatFromHeading(this.heading, this.state.orientation);
  }

  getState(): Readonly<FlightState> {
    return this.state;
  }
}

describe('SimulationLoop (120 Hz fixed-step)', () => {
  it('defaults to 120 Hz and executes exact step counts over 1 second regardless of frame FPS', () => {
    const fdm30 = new LinearTestFdm();
    const sim30 = new SimulationLoop(fdm30);
    sim30.reset({ position: { x: 0, y: 100, z: 0 } });

    const fdm144 = new LinearTestFdm();
    const sim144 = new SimulationLoop(fdm144);
    sim144.reset({ position: { x: 0, y: 100, z: 0 } });

    expect(sim30.stats.hz).toBe(FIXED_STEP_HZ);

    // 30 FPS for 1 second -> 30 frames * 4 sub-steps = 120 steps.
    for (let i = 0; i < 30; i++) sim30.update(1 / 30);
    // 240 FPS for 1 second -> 240 frames * 0.5 sub-steps = 120 steps.
    for (let i = 0; i < 240; i++) sim144.update(1 / 240);

    expect(sim30.stats.stepsTotal).toBe(120);
    expect(sim144.stats.stepsTotal).toBe(120);
    expect(sim30.getPhysicsState().position.z).toBeCloseTo(-50, 8);
    expect(sim144.getPhysicsState().position.z).toBeCloseTo(-50, 8);
  });

  it('interpolates smoothly across 0-step frames on high-refresh-rate displays (e.g. 240 Hz)', () => {
    const fdm = new LinearTestFdm();
    const sim = new SimulationLoop(fdm);
    sim.reset({ position: { x: 0, y: 0, z: 0 } });

    // First advance 1.25 ticks -> 1 physics step (z = -50/120), alpha = 0.25.
    // Wait: between z=0 (prev) and z=-50/120 (curr) at alpha=0.25 -> z = -0.25 * 50/120.
    // Let's verify exact interpolation across a subsequent 0-step frame (+0.5 tick -> alpha=0.75).
    const stepDist = 50 * FIXED_STEP_DT;
    const s1 = sim.update(1.25 * FIXED_STEP_DT);
    expect(sim.stats.stepsLastFrame).toBe(1);
    expect(sim.stats.alpha).toBeCloseTo(0.25, 8);
    expect(s1.position.z).toBeCloseTo(-0.25 * stepDist, 8);

    // Next frame adds only 0.5 * fixedDt -> accumulator is 0.75 * fixedDt (0 steps executed!).
    // prevState MUST still be 0 and currState MUST still be -stepDist.
    const s2 = sim.update(0.5 * FIXED_STEP_DT);
    expect(sim.stats.stepsLastFrame).toBe(0);
    expect(sim.stats.alpha).toBeCloseTo(0.75, 8);
    expect(s2.position.z).toBeCloseTo(-0.75 * stepDist, 8);
  });

  it('clears stale controls on reset and retains the requested settings on the next tick', () => {
    const sim = new SimulationLoop(new IdleFlightDynamics());
    const position = { x: 0, y: 1.38, z: -25 };
    sim.setControls({
      ...createDefaultControls(),
      throttle: 1,
      roll: 1,
      pitch: 1,
      yaw: 1,
      brakes: 1,
    });
    sim.update(FIXED_STEP_DT);
    sim.reset({ position, throttle: 0 });
    sim.update(FIXED_STEP_DT);
    expect(sim.getControls()).toEqual(createDefaultControls());
    expect(sim.getPhysicsState().throttle).toBe(0);

    const settings = { throttle: 0.2, flaps: 0.5, pitchTrim: -0.1, engineRunning: false };
    sim.reset({ position, ...settings });
    sim.update(FIXED_STEP_DT);
    expect(sim.getControls()).toEqual({ ...createDefaultControls(), ...settings });
    expect(sim.getPhysicsState().engineRunning).toBe(false);
  });

  it('samples controls once per physics tick using the latest state', () => {
    const sim = new SimulationLoop(new IdleFlightDynamics());
    const controls = createDefaultControls();
    const samples: number[] = [];
    const sample = (dt: number, state: Readonly<FlightState>) => {
      expect(dt).toBe(FIXED_STEP_DT);
      samples.push(state.throttle);
      controls.throttle = state.throttle + 0.25;
      return controls;
    };

    sim.update(FIXED_STEP_DT * 0.5, sample);
    expect(samples).toHaveLength(0);
    sim.update(FIXED_STEP_DT * 1.5, sample);
    expect(samples).toEqual([0, 0.25]);
    expect(sim.getPhysicsState().throttle).toBe(0.5);
    controls.throttle = 1;
    expect(sim.getControls().throttle).toBe(0.5);
  });

  it('caps sub-steps on huge frame stalls to prevent spiral-of-death', () => {
    const sim = new SimulationLoop(new IdleFlightDynamics(), { maxSubSteps: 8 });
    sim.reset({ position: { x: 0, y: 1.35, z: -20 } });

    sim.update(0.5); // 60 ticks requested, capped at 8.
    expect(sim.stats.stepsLastFrame).toBe(8);
    expect(sim.stats.droppedFrames).toBe(1);
    expect(sim.stats.alpha).toBeGreaterThanOrEqual(0);
    expect(sim.stats.alpha).toBeLessThan(1);
  });

  it('freezes time and physics steps while paused', () => {
    const sim = new SimulationLoop(new LinearTestFdm());
    sim.reset({ position: { x: 0, y: 10, z: 0 } });
    sim.setPaused(true);

    const state = sim.update(0.1);
    expect(sim.stats.stepsTotal).toBe(0);
    expect(state.position.z).toBe(0);

    sim.setPaused(false);
    sim.update(FIXED_STEP_DT * 2);
    expect(sim.stats.stepsTotal).toBe(2);
  });
});
