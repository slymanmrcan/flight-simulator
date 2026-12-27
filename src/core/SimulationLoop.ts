import {
  copyFlightState,
  createDefaultControls,
  createEmptyFlightState,
  FLAT_CALM_ENVIRONMENT,
  interpolateFlightState,
  type ControlInputs,
  type EnvironmentQuery,
  type FlightDynamics,
  type FlightInitState,
  type FlightState,
} from '@/physics/FlightDynamics';

/** Canonical physics frequency required by SPEC §9. */
export const FIXED_STEP_HZ = 120;
export const FIXED_STEP_DT = 1 / FIXED_STEP_HZ;

/** Cap sub-steps per render frame (~133 ms @ 120 Hz) to prevent spiral-of-death stalls. */
const DEFAULT_MAX_SUBSTEPS = 16;

export interface SimulationLoopOptions {
  hz?: number;
  maxSubSteps?: number;
  environment?: EnvironmentQuery;
}

export interface SimulationStats {
  /** Target fixed step rate (Hz), default 120. */
  readonly hz: number;
  /** Fixed physics delta (s), default `1 / 120`. */
  readonly fixedDt: number;
  /** Total simulated seconds elapsed (excluding paused time). */
  simTime: number;
  /** Number of fixed physics steps executed during the most recent `update()`. */
  stepsLastFrame: number;
  /** Cumulative physics steps executed since start / last `reset()`. */
  stepsTotal: number;
  /** Interpolation fraction in `[0, 1)` between `prevState` and `currState`. */
  alpha: number;
  /** Count of frames where excess accumulator time had to be dropped. */
  droppedFrames: number;
}

/**
 * Decouples 120 Hz flight physics from variable display refresh rates (60/120/144/240 Hz).
 * Accumulates real frame `dt`, steps the active `FlightDynamics` in fixed increments,
 * and produces a zero-allocation interpolated `FlightState` for rendering.
 */
export class SimulationLoop {
  private fdm: FlightDynamics;
  private env: EnvironmentQuery;
  private readonly fixedDt: number;
  private readonly maxSubSteps: number;

  private readonly prevState = createEmptyFlightState();
  private readonly currState = createEmptyFlightState();
  private readonly renderState = createEmptyFlightState();
  private controls: ControlInputs = createDefaultControls();

  private accumulator = 0;
  private paused = false;

  readonly stats: SimulationStats;

  constructor(fdm: FlightDynamics, options: SimulationLoopOptions = {}) {
    const hz = options.hz ?? FIXED_STEP_HZ;
    this.fixedDt = 1 / hz;
    this.maxSubSteps = options.maxSubSteps ?? DEFAULT_MAX_SUBSTEPS;
    this.fdm = fdm;
    this.env = options.environment ?? FLAT_CALM_ENVIRONMENT;

    this.stats = {
      hz,
      fixedDt: this.fixedDt,
      simTime: 0,
      stepsLastFrame: 0,
      stepsTotal: 0,
      alpha: 0,
      droppedFrames: 0,
    };

    this.syncSnapshotsFromFdm();
  }

  get activeFdm(): FlightDynamics {
    return this.fdm;
  }

  /** Hot-swap the active FlightDynamics implementation (e.g. JSBSim ↔ 6-DOF fallback). */
  setFdm(fdm: FlightDynamics, init?: FlightInitState): void {
    this.fdm.dispose?.();
    this.fdm = fdm;
    if (init) {
      this.reset(init);
    } else {
      this.accumulator = 0;
      this.stats.alpha = 0;
      this.syncSnapshotsFromFdm();
    }
  }

  setEnvironment(env: EnvironmentQuery): void {
    this.env = env;
  }

  setControls(controls: Readonly<ControlInputs>): void {
    Object.assign(this.controls, controls);
  }

  getControls(): Readonly<ControlInputs> {
    return this.controls;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  reset(init: FlightInitState): void {
    this.fdm.reset(init);
    this.setControls({
      ...createDefaultControls(),
      throttle: init.throttle ?? 0,
      flaps: init.flaps ?? 0,
      pitchTrim: init.pitchTrim ?? 0,
      engineRunning: init.engineRunning ?? true,
    });
    this.accumulator = 0;
    this.stats.simTime = 0;
    this.stats.stepsLastFrame = 0;
    this.stats.stepsTotal = 0;
    this.stats.alpha = 0;
    this.stats.droppedFrames = 0;
    this.syncSnapshotsFromFdm();
  }

  /**
   * Advance the simulation accumulator by `frameDt` (seconds) and return the
   * interpolated state for the current render instant. When provided, sample
   * controls from the latest physics state before each fixed step.
   */
  update(
    frameDt: number,
    sampleControls?: (dt: number, state: Readonly<FlightState>) => Readonly<ControlInputs>,
  ): Readonly<FlightState> {
    if (this.paused || frameDt <= 0) {
      this.stats.stepsLastFrame = 0;
      return this.renderState;
    }

    this.accumulator += frameDt;
    let steps = 0;

    while (this.accumulator >= this.fixedDt && steps < this.maxSubSteps) {
      // Snapshot previous tick immediately before stepping so 0-step frames
      // (e.g. 240 Hz display vs 120 Hz physics) preserve their interpolation endpoints.
      copyFlightState(this.currState, this.prevState);
      if (sampleControls) this.setControls(sampleControls(this.fixedDt, this.currState));
      this.fdm.step(this.fixedDt, this.controls, this.env);
      copyFlightState(this.fdm.getState(), this.currState);

      this.accumulator -= this.fixedDt;
      this.stats.simTime += this.fixedDt;
      steps++;
      this.stats.stepsTotal++;
    }

    if (this.accumulator >= this.fixedDt) {
      // Exceeded maxSubSteps: discard backlog rather than freezing the main thread.
      this.accumulator %= this.fixedDt;
      this.stats.droppedFrames++;
    }

    const alpha = this.accumulator / this.fixedDt;
    this.stats.stepsLastFrame = steps;
    this.stats.alpha = alpha;

    return interpolateFlightState(this.prevState, this.currState, alpha, this.renderState);
  }

  /** Latest interpolated state for rendering. */
  getInterpolatedState(): Readonly<FlightState> {
    return this.renderState;
  }

  /** Exact un-interpolated state from the most recent 120 Hz physics tick. */
  getPhysicsState(): Readonly<FlightState> {
    return this.currState;
  }

  private syncSnapshotsFromFdm(): void {
    const s = this.fdm.getState();
    copyFlightState(s, this.prevState);
    copyFlightState(s, this.currState);
    copyFlightState(s, this.renderState);
  }
}
