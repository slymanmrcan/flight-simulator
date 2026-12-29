import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fleet } from '@/aircraft/fleet';
import { aircraftModel, C172_CLEANROOM_MODEL } from '@/aircraft/c172/c172Model';
import { FlatRunwayEnvironment } from '@/airports/FlatRunwayEnvironment';
import { getRunwayThresholdSpawn, MAIN_RUNWAY } from '@/airports/MainAirport';
import { FlightControls } from '@/controls/FlightControls';
import { FIXED_STEP_DT, SimulationLoop } from '@/core/SimulationLoop';
import { createEmptyFlightState } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { DEG2RAD, MPS_TO_KT } from '@/utils/math';

function key(code: string, down = true, repeat = false): void {
  const event = new Event(down ? 'keydown' : 'keyup');
  window.dispatchEvent(Object.assign(event, { code, repeat }));
}

describe('FlightControls', () => {
  let controls: FlightControls;
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    controls = new FlightControls();
  });

  afterEach(() => {
    controls.dispose();
    vi.unstubAllGlobals();
  });

  it('moves flaps one detent per press and ignores OS key repeats for toggles', () => {
    expect(controls.mode).toBe('ASSISTED');
    key('KeyF');
    key('KeyF', true, true);
    expect(controls.flapTarget).toBeCloseTo(1 / 3);
    key('KeyV');
    expect(controls.flapTarget).toBe(0);
    key('KeyI');
    key('KeyI', true, true);
    expect(controls.engineRunning).toBe(false);
    key('KeyI', false);
    key('KeyI');
    expect(controls.engineRunning).toBe(true);
  });

  it('smooths manual controls, trims and releases held keys on blur and reset', () => {
    const s = createEmptyFlightState();
    controls.toggleMode();
    expect(controls.mode).toBe('REALISTIC');
    for (const code of ['KeyW', 'KeyB', 'ArrowDown', 'ArrowLeft', 'KeyD', 'Period']) key(code);
    const first = controls.update(FIXED_STEP_DT, s);
    expect(first.pitch).toBeGreaterThan(0);
    expect(first.pitch).toBeLessThan(0.1);
    expect(first.roll).toBeLessThan(0);
    expect(first.yaw).toBeGreaterThan(0);
    for (let i = 1; i < 120; i++) controls.update(FIXED_STEP_DT, s);
    expect(controls.throttle).toBeCloseTo(1 / 3);
    expect(controls.pitchTrim).toBeCloseTo(0.12);
    window.dispatchEvent(new Event('blur'));
    const neutral = controls.update(2, s);
    expect(neutral.pitch).toBeCloseTo(0);
    expect(neutral.brakes).toBeCloseTo(0);
    expect(neutral.throttle).toBeCloseTo(1 / 3);
    key('KeyW');
    controls.reset({ position: s.position, flaps: 2 / 3, engineRunning: false });
    const fresh = controls.update(FIXED_STEP_DT, s);
    expect(fresh.throttle).toBe(0);
    expect(fresh.pitchTrim).toBe(0);
    expect(fresh.flaps).toBeCloseTo(2 / 3);
    expect(fresh.engineRunning).toBe(false);
  });

  it('eases into manual keyboard pitch in flight but retains full elevator travel', () => {
    const state = createEmptyFlightState();
    state.onGround = false;
    controls.toggleMode();
    key('ArrowDown');
    expect(controls.update(0.15, state).pitch).toBeLessThan(0.25);
    expect(controls.update(3, state).pitch).toBeGreaterThan(0.98);
    key('ArrowDown', false);
    expect(controls.update(1, state).pitch).toBeLessThan(0.03);
  });

  it('takes over from the actual surfaces when switching modes with keys held', () => {
    const s = createEmptyFlightState();
    s.onGround = false;
    s.altitudeAGL = 640;
    s.ias = s.tas = 51;
    controls.setThrottle(0.75);
    key('ArrowDown');
    key('ArrowRight');
    const before = { ...controls.update(2, s) };
    controls.toggleMode();
    const after = controls.update(FIXED_STEP_DT, s);
    expect(Math.abs(after.pitch - before.pitch)).toBeLessThan(0.01);
    expect(Math.abs(after.roll - before.roll)).toBeLessThan(0.02);
    expect(after.pitchTrim).toBe(before.pitchTrim);
    expect(controls.update(1, s).roll).toBe(1);
    key('ArrowRight', false);
    key('ArrowLeft');
    expect(controls.update(0.3, s).roll).toBeLessThan(0);
    expect(controls.update(1, s).roll).toBe(-1);
  });

  it('keeps the C172 steady on manual takeover after takeoff, with pitch trim fixed', async () => {
    const environment = new FlatRunwayEnvironment();
    const init = getRunwayThresholdSpawn(MAIN_RUNWAY, C172_CLEANROOM_MODEL.staticGroundCgHeightM);
    const fdm = await JsbsimFlightDynamics.create(init, { environment });
    const sim = new SimulationLoop(fdm, { environment });
    const s = sim.getPhysicsState();
    const advance = (seconds: number) => {
      for (let i = 0; i < seconds * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
    };
    try {
      controls.reset(init);
      key('KeyW');
      advance(24);
      key('KeyW', false);
      key('ArrowDown');
      advance(3);
      key('ArrowDown', false);
      advance(5);
      expect(s.onGround).toBe(false);
      const trim = controls.pitchTrim;
      controls.toggleMode();
      advance(10);
      expect(Math.abs(s.roll)).toBeLessThan(3 * DEG2RAD);
      expect(s.verticalSpeed).toBeGreaterThan(1);
      expect(controls.pitchTrim).toBe(trim);
    } finally {
      fdm.dispose();
    }
  });

  it('allows fine manual pitch and roll corrections without levelling the wings on release', async () => {
    const init = {
      position: { x: 0, y: 640, z: 0 },
      airspeed: 51,
      throttle: 0.75,
      pitchTrim: -0.058,
    };
    const fdm = await JsbsimFlightDynamics.create(init);
    const sim = new SimulationLoop(fdm);
    const s = sim.getPhysicsState();
    try {
      controls.reset(init);
      for (let i = 0; i < 8 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
      controls.toggleMode();
      const trim = controls.pitchTrim;
      for (let i = 0; i < 10 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
      expect(Math.abs(s.roll)).toBeLessThan(DEG2RAD);
      const pitch = s.pitch;
      key('ArrowDown');
      key('ArrowRight');
      let peakLoad = 0;
      for (let i = 0; i < 3 * 120; i++) {
        if (i === 18) controls.releaseKeys();
        sim.update(FIXED_STEP_DT, controls.update);
        peakLoad = Math.max(peakLoad, s.gLoad);
      }
      expect(peakLoad).toBeGreaterThan(1.05);
      expect(peakLoad).toBeLessThan(1.2);
      expect(s.pitch - pitch).toBeGreaterThan(0.2 * DEG2RAD);
      expect(s.roll).toBeGreaterThan(DEG2RAD);
      expect(s.roll).toBeLessThan(3 * DEG2RAD);
      expect(controls.pitchTrim).toBe(trim);
    } finally {
      fdm.dispose();
    }
  });

  it('steers on the ground, banks in flight and releases touch inputs without cutting power', () => {
    controls.toggleMode();
    const state = createEmptyFlightState();
    state.onGround = true;
    controls.setThrottle(0.75);
    controls.setStick(-0.6, 0.4);
    controls.setBrake(true);
    const ground = controls.update(2, state);
    expect(ground.yaw).toBeCloseTo(-0.6);
    expect(ground.roll).toBe(0);
    expect(ground.brakes).toBeCloseTo(1);
    state.onGround = false;
    const flight = controls.update(2, state);
    expect(flight.roll).toBeCloseTo(-0.6);
    expect(flight.pitch).toBeCloseTo(0.4);
    expect(flight.yaw).toBeCloseTo(0);
    controls.releaseKeys();
    const released = controls.update(2, state);
    expect(released.pitch).toBeCloseTo(0);
    expect(released.roll).toBeCloseTo(0);
    expect(released.brakes).toBeCloseTo(0);
    expect(released.throttle).toBe(0.75);
  });

  it('trims at the printed punctuation keys on a Turkish keyboard', () => {
    controls.toggleMode();
    const state = createEmptyFlightState();
    const dot = { code: 'Slash', key: '.' };
    window.dispatchEvent(Object.assign(new Event('keydown'), dot));
    controls.update(1, state);
    expect(controls.pitchTrim).toBeCloseTo(0.12);
    window.dispatchEvent(Object.assign(new Event('keyup'), { ...dot, key: ':' }));
    controls.update(1, state);
    expect(controls.pitchTrim).toBeCloseTo(0.12);
  });

  it('rotates past 55 kt, climbs, lands and brakes on the same runway using keyboard inputs only', async () => {
    const environment = new FlatRunwayEnvironment();
    const init = getRunwayThresholdSpawn(MAIN_RUNWAY, C172_CLEANROOM_MODEL.staticGroundCgHeightM);
    const fdm = await JsbsimFlightDynamics.create(init, { environment });
    const sim = new SimulationLoop(fdm, { environment });
    const advance = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) sim.update(1 / 60, controls.update);
      return sim.getPhysicsState();
    };

    try {
      key('KeyW');
      advance(4);
      key('KeyW', false);
      const takeoffRoll = advance(20);
      expect(takeoffRoll.onGround).toBe(true);
      expect(takeoffRoll.ias * MPS_TO_KT).toBeGreaterThan(55);
      key('ArrowDown');
      advance(3);
      key('ArrowDown', false);
      const climb = advance(9);
      expect(climb.onGround).toBe(false);
      expect(climb.altitudeAGL).toBeGreaterThan(14);
      expect(climb.verticalSpeed).toBeGreaterThan(1);
      key('KeyS');
      const touchdown = advance(12);
      key('KeyS', false);
      expect(touchdown.onGround).toBe(true);
      expect(touchdown.hardLanding).toBe(false);
      expect(touchdown.ias * MPS_TO_KT).toBeGreaterThan(40);
      key('KeyB');
      const stopped = advance(12);
      expect(stopped.ias * MPS_TO_KT).toBeLessThan(1);
      expect(stopped.groundSurface).toBe('asphalt');
      expect(stopped.crashed).toBe(false);
      expect(Math.abs(stopped.position.x)).toBeLessThan(MAIN_RUNWAY.widthM / 2);
      expect(-stopped.position.z).toBeLessThan(MAIN_RUNWAY.lengthM);
    } finally {
      fdm.dispose();
    }
  });

  it('continues a full-power C172 climb after releasing the takeoff key', async () => {
    const init = getRunwayThresholdSpawn(MAIN_RUNWAY, C172_CLEANROOM_MODEL.staticGroundCgHeightM);
    const fdm = await JsbsimFlightDynamics.create(init);
    const sim = new SimulationLoop(fdm);
    const s = sim.getPhysicsState();
    try {
      key('KeyW');
      let rotated = false;
      let released = false;
      for (let i = 0; i < 80 * 60; i++) {
        sim.update(1 / 60, controls.update);
        if (!rotated && s.ias * MPS_TO_KT >= 55) {
          key('KeyW', false);
          key('ArrowDown');
          rotated = true;
        }
        if (!released && s.altitudeAGL > 3.5) {
          key('ArrowDown', false);
          released = true;
        }
        if (released && (s.stalling || s.onGround || s.verticalSpeed <= 0)) {
          throw new Error('Lost the initial climb');
        }
      }
      expect(released).toBe(true);
      expect(s.crashed).toBe(false);
      expect(s.ias * MPS_TO_KT).toBeGreaterThan(68);
      expect(s.altitudeAGL).toBeGreaterThan(135);
      expect(s.verticalSpeed).toBeGreaterThan(2.9);
      expect(s.verticalSpeed).toBeLessThan(3.8);
    } finally {
      fdm.dispose();
    }
  });

  it('dives on sustained forward input, gains speed and recovers gently on release', async () => {
    const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 51, throttle: 0.75 };
    const fdm = await JsbsimFlightDynamics.create(init);
    const sim = new SimulationLoop(fdm);
    const s = sim.getPhysicsState();
    controls.reset(init);
    try {
      for (let i = 0; i < 8 * 60; i++) sim.update(1 / 60, controls.update);
      const { altitudeMSL, ias } = s;
      key('ArrowUp');
      let minLoad = 1;
      let maxLoad = 1;
      for (let i = 0; i < 15 * 120; i++) {
        if (i === 10 * 120) {
          expect(altitudeMSL - s.altitudeMSL).toBeGreaterThan(150);
          expect(s.ias).toBeGreaterThan(ias);
          expect(s.pitch).toBeLessThan(-10 * DEG2RAD);
          key('ArrowUp', false);
        }
        sim.update(FIXED_STEP_DT, controls.update);
        minLoad = Math.min(minLoad, s.gLoad);
        maxLoad = Math.max(maxLoad, s.gLoad);
      }
      expect(minLoad).toBeGreaterThan(0);
      expect(maxLoad).toBeLessThan(3);
      expect(Math.abs(s.verticalSpeed)).toBeLessThan(0.5);
      expect(s.crashed).toBe(false);
    } finally {
      fdm.dispose();
    }
  });

  it.each(['poyraz', 'toros', 'simsek'] as const)(
    '%s takes off at the indicated speed and lands on the runway',
    async (id) => {
      const environment = new FlatRunwayEnvironment();
      const model = aircraftModel(id);
      const init = getRunwayThresholdSpawn(MAIN_RUNWAY, model.staticGroundCgHeightM);
      const fdm = await JsbsimFlightDynamics.create(init, { environment, model });
      const sim = new SimulationLoop(fdm, { environment });
      controls.setAircraft(id);
      const until = (condition: () => boolean) => {
        for (let i = 0; i < 60 * 40; i++) {
          sim.update(1 / 60, controls.update);
          if (condition()) return;
        }
        throw new Error('Flight milestone timed out');
      };
      const state = sim.getPhysicsState();
      try {
        key('KeyW');
        until(() => state.ias * MPS_TO_KT >= fleet[id].rotateKt);
        key('KeyW', false);
        expect(state.onGround).toBe(true);
        expect(-state.position.z).toBeLessThan(330);
        key('ArrowDown');
        until(() => state.altitudeAGL > 3.5);
        key('ArrowDown', false);
        until(() => state.altitudeAGL >= 17);
        expect(state.verticalSpeed).toBeGreaterThan(0);
        key('KeyS');
        until(() => state.onGround);
        key('KeyS', false);
        expect(state.hardLanding).toBe(false);
        key('KeyB');
        until(() => state.ias * MPS_TO_KT < 1);
        expect(state.crashed).toBe(false);
        expect(state.groundSurface).toBe('asphalt');
        expect(-state.position.z).toBeLessThan(MAIN_RUNWAY.lengthM);
      } finally {
        fdm.dispose();
      }
    },
  );

  it('limits assisted aerobatics to a clean, fast, level Şimşek with clearance', () => {
    const state = {
      ...createEmptyFlightState(),
      onGround: false,
      altitudeAGL: 210,
      ias: 70,
      throttle: 1,
      engineRunning: true,
    };
    key('ArrowDown');
    controls.update(0.5, state);
    expect(controls.maneuver).toBeNull();
    controls.setAircraft('simsek');
    for (const condition of [
      { onGround: true },
      { altitudeAGL: 99 },
      { ias: 50 },
      { flaps: 1 / 3 },
      { throttle: 0.5 },
      { engineRunning: false },
      { roll: 0.5 },
      { angularVelocity: { x: 0, y: 0, z: -1 } },
      { verticalSpeed: -10 },
    ]) {
      controls.update(0.5, { ...state, ...condition });
      controls.update(1, state);
      expect(controls.maneuver).toBeNull();
      key('ArrowDown', false);
      controls.update(FIXED_STEP_DT, state);
      key('ArrowDown');
    }
    controls.update(0.15, state);
    expect(controls.maneuver).toBeNull();
    key('ArrowDown', true, true);
    controls.update(0.2, state);
    expect(controls.maneuver).toBe('loop');
    controls.toggleMode();
    controls.update(0.5, state);
    expect(controls.maneuver).toBeNull();
    controls.toggleMode();
    controls.releaseKeys();
    controls.setStick(1, 0);
    controls.update(0.4, state);
    expect(controls.maneuver).toBe('rollRight');
    controls.setStick(-1, 0);
    const reversed = controls.update(0.5, { ...state, roll: 1 });
    expect(controls.maneuver).toBe('rollLeft');
    expect(reversed.roll).toBeLessThan(0);
    window.dispatchEvent(new Event('blur'));
    expect(controls.maneuver).toBeNull();
    controls.setStick(0, 1);
    controls.update(0.4, state);
    expect(controls.maneuver).toBe('loop');
    controls.reset({ position: state.position });
    expect(controls.maneuver).toBeNull();
  });

  it.each([
    ['ArrowDown', 640, 360],
    ['ArrowDown', 1930, 360],
    ['ArrowDown', 640, 720],
    ['ArrowLeft', 640, -360],
    ['ArrowRight', 680, 720],
  ] as const)(
    'holds %s at %i m through %i degrees, then recovers on release',
    async (code, y, target) => {
      const init = { position: { x: 0, y, z: 0 }, airspeed: 72, throttle: 1 };
      const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel('simsek') });
      const sim = new SimulationLoop(fdm);
      const s = sim.getPhysicsState();
      try {
        controls.setAircraft('simsek');
        controls.reset(init);
        key(code);
        let rotation = 0;
        let inverted = false;
        let stalled = false;
        let peak = 0;
        const step = () => {
          sim.update(FIXED_STEP_DT, controls.update);
          const q = s.orientation;
          inverted ||= 1 - 2 * (q.x ** 2 + q.z ** 2) < -0.95;
          const rate = code === 'ArrowDown' ? s.angularVelocity.x : -s.angularVelocity.z;
          rotation += rate * FIXED_STEP_DT;
          stalled ||= s.stalling;
          peak = Math.max(peak, Math.abs(s.gLoad));
        };
        for (let i = 0; i < 30 * 120 && Math.abs(rotation) < Math.abs(target) * DEG2RAD; i++)
          step();
        expect(controls.maneuver).not.toBeNull();
        expect(Math.abs(rotation / DEG2RAD - target)).toBeLessThan(2);
        key(code, false);
        step();
        expect(controls.maneuver).toBeNull();
        for (let i = 0; i < 6 * 120; i++) step();
        expect(Math.abs(rotation / DEG2RAD - target)).toBeLessThan(10);
        expect(inverted).toBe(true);
        expect(Math.abs(s.roll)).toBeLessThan(DEG2RAD);
        expect(Math.abs(s.verticalSpeed)).toBeLessThan(3);
        expect(peak).toBeLessThan(7);
        expect(stalled).toBe(false);
        expect(s.crashed).toBe(false);
      } finally {
        fdm.dispose();
      }
    },
  );

  it.each(['ArrowDown', 'ArrowLeft', 'ArrowRight'])(
    'stops a partial %s input without committing to a full revolution',
    async (code) => {
      const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 72, throttle: 1 };
      const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel('simsek') });
      const sim = new SimulationLoop(fdm);
      const s = sim.getPhysicsState();
      try {
        controls.setAircraft('simsek');
        controls.reset(init);
        key(code);
        let inverted = false;
        for (let i = 0; i < 9 * 120; i++) {
          if (i === 96) {
            expect(controls.maneuver).not.toBeNull();
            expect(Math.max(Math.abs(s.roll), Math.abs(s.pitch))).toBeGreaterThan(15 * DEG2RAD);
            key(code, false);
          }
          sim.update(FIXED_STEP_DT, controls.update);
          const q = s.orientation;
          inverted ||= q.x ** 2 + q.z ** 2 > 0.5;
        }
        expect(inverted).toBe(false);
        expect(Math.abs(s.roll)).toBeLessThan(DEG2RAD);
        expect(Math.abs(s.verticalSpeed)).toBeLessThan(3);
        expect(s.crashed).toBe(false);
      } finally {
        fdm.dispose();
      }
    },
  );

  it.each(['ArrowDown', 'ArrowLeft', 'ArrowRight'])(
    'avoids a sharp counter-maneuver after releasing %s at cruise',
    async (code) => {
      const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 72, throttle: 1 };
      const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel('simsek') });
      const sim = new SimulationLoop(fdm);
      const s = sim.getPhysicsState();
      try {
        controls.setAircraft('simsek');
        controls.reset(init);
        for (let i = 0; i < 4 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
        key(code);
        for (let i = 0; i < 120; i++) sim.update(FIXED_STEP_DT, controls.update);
        expect(controls.maneuver).not.toBeNull();
        key(code, false);
        const heading = s.heading;
        let maxDrift = 0;
        let minPitch = s.pitch;
        for (let i = 0; i < 5 * 120; i++) {
          sim.update(FIXED_STEP_DT, controls.update);
          const delta = s.heading - heading;
          maxDrift = Math.max(maxDrift, Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))));
          minPitch = Math.min(minPitch, s.pitch);
        }
        if (code === 'ArrowDown') expect(minPitch).toBeGreaterThan(-2 * DEG2RAD);
        else expect(maxDrift).toBeLessThan(15 * DEG2RAD);
        expect(Math.abs(s.roll)).toBeLessThan(DEG2RAD);
        expect(Math.abs(s.verticalSpeed)).toBeLessThan(3);
      } finally {
        fdm.dispose();
      }
    },
  );

  it('reverses course in about eight seconds with the Şimşek and levels on release', async () => {
    const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 72, throttle: 1 };
    const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel('simsek') });
    const sim = new SimulationLoop(fdm);
    const s = sim.getPhysicsState();
    try {
      controls.setAircraft('simsek');
      controls.reset(init);
      key('ArrowRight');
      for (let i = 0; i < 12; i++) sim.update(FIXED_STEP_DT, controls.update);
      key('ArrowDown');
      for (let i = 0; i < 8 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
      expect(controls.maneuver).toBeNull();
      expect(s.roll).toBeGreaterThan(70 * DEG2RAD);
      expect(Math.abs(s.heading - Math.PI)).toBeLessThan(20 * DEG2RAD);
      expect(s.altitudeMSL).toBeGreaterThan(620);
      expect(s.gLoad).toBeLessThan(4);
      controls.releaseKeys();
      for (let i = 0; i < 5 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
      expect(Math.abs(s.roll)).toBeLessThan(DEG2RAD);
      expect(s.crashed).toBe(false);
    } finally {
      fdm.dispose();
    }
  });

  it('reaches distinct cruise speeds with the same assisted inputs', async () => {
    const cruise = async (id: keyof typeof fleet) => {
      const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 51, throttle: 0.75 };
      const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel(id) });
      try {
        controls.setAircraft(id);
        controls.reset(init);
        const sim = new SimulationLoop(fdm);
        for (let i = 0; i < 60 * 60; i++) sim.update(1 / 60, controls.update);
        const state = sim.getPhysicsState();
        expect(state.crashed).toBe(false);
        expect(Math.abs(state.verticalSpeed)).toBeLessThan(0.25);
        return state.ias * MPS_TO_KT;
      } finally {
        fdm.dispose();
      }
    };
    const trainer = await cruise('c172');
    const sport = await cruise('poyraz');
    expect(sport).toBeGreaterThan(trainer + 5);
    expect(await cruise('simsek')).toBeGreaterThan(sport + 5);
    expect(await cruise('toros')).toBeLessThan(trainer - 5);
  });

  it('banks, coordinates rudder, then returns to level flight on release', async () => {
    const init = { position: { x: 0, y: 400, z: 0 }, airspeed: 50, throttle: 0.75 };
    const fdm = await JsbsimFlightDynamics.create(init);
    const sim = new SimulationLoop(fdm);
    try {
      controls.reset(init);
      key('ArrowRight');
      for (let i = 0; i < 60 * 8; i++) sim.update(1 / 60, controls.update);
      expect(sim.getPhysicsState().roll).toBeGreaterThan(25 * DEG2RAD);
      expect(sim.getPhysicsState().heading).toBeGreaterThan(25 * DEG2RAD);
      expect(Math.abs(sim.getPhysicsState().sideslip)).toBeLessThan(3 * DEG2RAD);
      key('ArrowRight', false);
      for (let i = 0; i < 60 * 10; i++) sim.update(1 / 60, controls.update);
      expect(Math.abs(sim.getPhysicsState().roll)).toBeLessThan(DEG2RAD);
      expect(Math.abs(sim.getPhysicsState().verticalSpeed)).toBeLessThan(0.25);
      expect(controls.pitchTrim).not.toBe(0);
    } finally {
      fdm.dispose();
    }
  });

  it.each(['ArrowDown', 'ArrowUp'])(
    'keeps a 150 ms %s correction gentle at cruise',
    async (code) => {
      const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 51, throttle: 0.75 };
      const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel('poyraz') });
      const sim = new SimulationLoop(fdm);
      try {
        controls.setAircraft('poyraz');
        controls.reset(init);
        const state = sim.getPhysicsState();
        for (let i = 0; i < 8 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
        const initial = state.pitch;
        const direction = code === 'ArrowDown' ? 1 : -1;
        key(code);
        let peak = 0;
        for (let i = 0; i < 3 * 120; i++) {
          if (i === 18) key(code, false);
          sim.update(FIXED_STEP_DT, controls.update);
          peak = Math.max(peak, direction * (state.pitch - initial));
          expect(Math.abs(state.angularVelocity.x)).toBeLessThan(6 * DEG2RAD);
        }
        expect(peak).toBeGreaterThan(0.5 * DEG2RAD);
        expect(peak).toBeLessThan(2 * DEG2RAD);
        expect(Math.abs(state.pitch - initial)).toBeLessThan(0.5 * DEG2RAD);
      } finally {
        fdm.dispose();
      }
    },
  );

  it.each([
    { input: 'bank', min: 75, max: 110 },
    { input: 'bank and pull', min: 130, max: 175 },
    { input: 'diagonal touch', min: 110, max: 155 },
  ])(
    'turns the Poyraz with $input and rolls out without a large climb',
    async ({ input, min, max }) => {
      const init = { position: { x: 0, y: 640, z: 0 }, airspeed: 51, throttle: 0.75 };
      const fdm = await JsbsimFlightDynamics.create(init, { model: aircraftModel('poyraz') });
      const sim = new SimulationLoop(fdm);
      controls.setAircraft('poyraz');
      const state = sim.getPhysicsState();
      try {
        controls.reset(init);
        for (let i = 0; i < 8 * 120; i++) sim.update(FIXED_STEP_DT, controls.update);
        if (input === 'diagonal touch') {
          controls.setStick(-0.68, 0.68);
        } else {
          key('ArrowRight');
          if (input === 'bank and pull') key('ArrowDown');
        }
        let peakLoad = 0;
        let stalled = false;
        for (let i = 0; i < 8 * 120; i++) {
          sim.update(FIXED_STEP_DT, controls.update);
          peakLoad = Math.max(peakLoad, state.gLoad);
          stalled ||= state.stalling;
        }
        const headingChange =
          input === 'diagonal touch' ? 2 * Math.PI - state.heading : state.heading;
        expect(headingChange).toBeGreaterThan(min * DEG2RAD);
        expect(headingChange).toBeLessThan(max * DEG2RAD);
        expect(stalled).toBe(false);
        expect(Math.abs(state.sideslip)).toBeLessThan(2 * DEG2RAD);
        expect(peakLoad).toBeLessThan(3);
        controls.releaseKeys();
        let peakClimb = 0;
        for (let i = 0; i < 8 * 120; i++) {
          sim.update(FIXED_STEP_DT, controls.update);
          peakClimb = Math.max(peakClimb, state.verticalSpeed);
        }
        expect(peakClimb).toBeLessThan(3);
        expect(Math.abs(state.roll)).toBeLessThan(DEG2RAD);
        expect(Math.abs(state.verticalSpeed)).toBeLessThan(0.3);
        expect(state.crashed).toBe(false);
      } finally {
        fdm.dispose();
      }
    },
  );

  it('backs out of steep turns near the ground, at low speed or with full flaps', () => {
    controls.setAircraft('poyraz');
    const s = createEmptyFlightState();
    s.onGround = false;
    s.roll = 45 * DEG2RAD;
    s.altitudeAGL = 100;
    s.ias = 100 / MPS_TO_KT;
    controls.setStick(1, 0);
    expect(controls.update(2, s).roll).toBeGreaterThan(0);
    s.altitudeAGL = 15;
    expect(controls.update(2, s).roll).toBeLessThan(0);
    s.altitudeAGL = 100;
    s.ias = 60 / MPS_TO_KT;
    expect(controls.update(2, s).roll).toBeLessThan(0);
    s.ias = 100 / MPS_TO_KT;
    s.flaps = 1;
    expect(controls.update(2, s).roll).toBeLessThan(0);
  });
});
