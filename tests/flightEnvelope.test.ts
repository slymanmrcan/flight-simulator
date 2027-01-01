import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aircraftModel } from '@/aircraft/c172/c172Model';
import { fleet, type AircraftId } from '@/aircraft/fleet';
import type { EnvironmentQuery } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { clamp, DEG2RAD, KT_TO_MPS, MPS_TO_FPM, MPS_TO_KT, RAD2DEG } from '@/utils/math';
import { angleBetween, TestPilot } from './testPilot';

const G = 9.80665;
const FT2_TO_M2 = 0.09290304;
const SEA_LEVEL_DENSITY = 1.225;

const windy = (x: number, z: number): EnvironmentQuery => ({
  groundAt: () => ({ height: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt' }),
  windAt: () => ({ x, y: 0, z }),
});

describe.each(Object.keys(fleet) as AircraftId[])('%s flight envelope', (id) => {
  const model = aircraftModel(id);
  const spec = fleet[id];
  let fdm: JsbsimFlightDynamics;
  let pilot: TestPilot;
  const airborne = (altitude: number, kt: number, throttle: number, engineRunning = true) =>
    pilot.start({
      position: { x: 0, y: altitude, z: 0 },
      airspeed: kt * KT_TO_MPS,
      throttle,
      engineRunning,
      onGround: false,
    });
  const parked = (env?: EnvironmentQuery) =>
    pilot.start({ position: { x: 0, y: model.staticGroundCgHeightM, z: 0 }, onGround: true }, env);

  beforeAll(async () => {
    fdm = await JsbsimFlightDynamics.create(undefined, { model });
    pilot = new TestPilot(fdm);
  });
  afterAll(() => fdm.dispose());

  /** Full-power run and climb to 50 ft along -Z, staying on the centreline. */
  const takeOff = () => {
    const s = pilot.state;
    let liftoff = 0;
    let offset = 0;
    const climbed = pilot.fly(70, () => {
      const kt = s.ias * MPS_TO_KT;
      pilot.controls.throttle = 1;
      if (s.onGround) {
        pilot.steer(0, s.position.x);
        offset = Math.max(offset, Math.abs(s.position.x));
      } else {
        liftoff ||= -s.position.z;
        pilot.controls.yaw = 0;
      }
      pilot.bank();
      if (kt >= spec.rotateKt) pilot.pitch(8 * DEG2RAD);
      return s.altitudeAGL > 15 + model.staticGroundCgHeightM;
    });
    return { climbed, liftoff, offset, distance: -s.position.z };
  };

  it('balances lift, drag, thrust and weight in every steady phase', () => {
    const s = pilot.state;
    // Power minus drag must appear as height or speed, never as free energy.
    const energy = () => s.altitudeMSL + s.tas ** 2 / (2 * G);
    const phases: [string, number, number, () => void][] = [
      ['full power climb', 90, 1, () => pilot.speed(90)],
      ['cruise', 105, 0.75, () => pilot.climb()],
      ['idle descent', 80, 0, () => pilot.speed(80)],
      ['dive', 100, 0.4, () => pilot.pitch(-12 * DEG2RAD)],
      ['zoom climb', 120, 0.4, () => pilot.pitch(14 * DEG2RAD)],
    ];
    for (const [name, kt, throttle, hold] of phases) {
      airborne(1500, kt, throttle);
      const act = () => {
        pilot.bank();
        hold();
      };
      pilot.fly(3, act);
      const before = energy();
      let expected = 0;
      pilot.fly(8, () => {
        act();
        const { thrust, drag, weight } = s.forces;
        expected += ((thrust * Math.cos(s.aoa) - drag) * s.tas) / weight / 120;
      });
      expect(Math.abs(energy() - before - expected), name).toBeLessThan(
        1.5 + Math.abs(expected) * 0.03,
      );
    }
    airborne(1000, 100, 0.72);
    pilot.fly(150, () => {
      pilot.bank();
      pilot.climb();
    });
    expect(Math.abs(s.verticalSpeed)).toBeLessThan(0.3);
    expect(s.forces.lift / s.forces.weight).toBeCloseTo(1, 1);
    expect(s.forces.thrust / s.forces.drag).toBeCloseTo(1, 1);
    expect(s.gLoad).toBeCloseTo(1, 1);
  });

  it('stalls at the speed its weight and wing area predict, later with flaps', () => {
    const s = pilot.state;
    const stallKt = (flaps: number) => {
      pilot.start({
        position: { x: 0, y: 1500, z: 0 },
        airspeed: 65 * KT_TO_MPS,
        flaps,
        engineRunning: false,
        onGround: false,
      });
      const stalled = pilot.fly(40, () => {
        pilot.bank();
        // Hold altitude by pulling more and more as the speed decays.
        pilot.controls.pitch = clamp(-s.verticalSpeed * 0.14 - s.angularVelocity.x * 0.35, -0.4, 1);
        return s.stalling;
      });
      expect(stalled, `flaps ${flaps}`).toBe(true);
      return s.ias * MPS_TO_KT;
    };
    const clean = stallKt(0);
    // Lift coefficient 1.63 at the warning angle, less the download of the raised elevator.
    const theory =
      Math.sqrt((2 * s.forces.weight) / (SEA_LEVEL_DENSITY * spec.areaFt2 * FT2_TO_M2 * 1.63)) *
      MPS_TO_KT;
    expect(clean / theory).toBeGreaterThan(0.95);
    expect(clean / theory).toBeLessThan(1.1);
    expect(clean).toBeLessThan(spec.rotateKt);
    const half = stallKt(0.5);
    const full = stallKt(1);
    expect(half).toBeLessThan(clean - 2);
    expect(full).toBeLessThan(half - 2);
  });

  it('turns at the rate and load factor of its bank angle', () => {
    const s = pilot.state;
    const bank = 45 * DEG2RAD;
    for (const side of [-1, 1]) {
      airborne(1000, 105, 1);
      pilot.fly(12, () => {
        pilot.bank(bank * side);
        pilot.climb();
        pilot.controls.yaw = clamp(s.sideslip * 3, -0.5, 0.5);
      });
      const from = s.heading;
      let load = 0;
      let rate = 0;
      pilot.fly(4, () => {
        pilot.bank(bank * side);
        pilot.climb();
        pilot.controls.yaw = clamp(s.sideslip * 3, -0.5, 0.5);
        load += s.gLoad / 480;
        rate += (G * Math.tan(s.roll)) / s.tas / 480;
      });
      expect(load).toBeGreaterThan(1.3);
      expect(load).toBeLessThan(1.5);
      const turned = angleBetween(s.heading, from) / 4;
      expect(turned / rate, side < 0 ? 'left' : 'right').toBeGreaterThan(0.93);
      expect(turned / rate, side < 0 ? 'left' : 'right').toBeLessThan(1.07);
    }
  });

  it('returns to level flight by itself after a bump, a kick and a nudge', () => {
    const s = pilot.state;
    const settle = () => {
      airborne(1500, 100, 0.7);
      pilot.fly(40, () => {
        pilot.bank();
        pilot.climb();
      });
      pilot.controls.pitch = pilot.controls.roll = pilot.controls.yaw = 0;
    };
    const release = () => {
      pilot.controls.pitch = pilot.controls.yaw = 0;
    };

    // Short period: the angle of attack returns within seconds.
    settle();
    const aoa = s.aoa;
    pilot.controls.pitch = 0.3;
    pilot.fly(0.4);
    release();
    expect(s.aoa - aoa).toBeGreaterThan(1 * DEG2RAD);
    pilot.fly(3, () => pilot.bank());
    expect(Math.abs(s.aoa - aoa)).toBeLessThan(0.7 * DEG2RAD);

    // Phugoid: the slow exchange of height and speed fades instead of growing.
    const swing = (seconds: number) => {
      let low = Infinity;
      let high = 0;
      pilot.fly(seconds, () => {
        pilot.bank();
        low = Math.min(low, s.tas);
        high = Math.max(high, s.tas);
      });
      return high - low;
    };
    const first = swing(40);
    swing(40);
    expect(swing(40)).toBeLessThan(first * 0.8);

    // Dutch roll: the tail swings back into the wind.
    settle();
    pilot.controls.yaw = 0.6;
    pilot.fly(1);
    release();
    expect(Math.abs(s.sideslip)).toBeGreaterThan(2 * DEG2RAD);
    pilot.fly(8);
    expect(Math.abs(s.sideslip)).toBeLessThan(1 * DEG2RAD);
  });

  it('answers each control in the right direction and about equally to both sides', () => {
    const s = pilot.state;
    const response = (axis: 'pitch' | 'roll' | 'yaw', value: number) => {
      airborne(1200, 100, 0, false);
      pilot.fly(4, () => pilot.bank());
      pilot.controls.roll = 0;
      pilot.controls[axis] = value;
      pilot.fly(0.6);
      // Local X pitches the nose up, +Y turns it left and +Z rolls left.
      return { pitch: s.angularVelocity.x, roll: -s.angularVelocity.z, yaw: -s.angularVelocity.y }[
        axis
      ];
    };
    for (const axis of ['roll', 'yaw'] as const) {
      const right = response(axis, 0.5);
      const left = response(axis, -0.5);
      expect(right, axis).toBeGreaterThan(2 * DEG2RAD);
      expect(left, axis).toBeLessThan(-2 * DEG2RAD);
      expect(-left / right, axis).toBeGreaterThan(0.7);
      expect(-left / right, axis).toBeLessThan(1.4);
    }
    expect(response('pitch', 0.4)).toBeGreaterThan(3 * DEG2RAD);
    expect(response('pitch', -0.4)).toBeLessThan(-3 * DEG2RAD);
  });

  it('takes off shorter into the wind and holds the centreline in a 12 kt crosswind', () => {
    parked();
    const calm = takeOff();
    expect(calm.climbed).toBe(true);
    expect(calm.offset).toBeLessThan(4);
    expect(calm.liftoff).toBeGreaterThan(180);
    expect(calm.liftoff).toBeLessThan(480);

    parked(windy(0, 10 * KT_TO_MPS));
    const headwind = takeOff();
    expect(headwind.climbed).toBe(true);
    expect(headwind.distance).toBeLessThan(calm.distance * 0.85);

    for (const side of [-1, 1]) {
      parked(windy(side * 12 * KT_TO_MPS, 0));
      const cross = takeOff();
      expect(cross.climbed).toBe(true);
      expect(cross.offset, side < 0 ? 'from the right' : 'from the left').toBeLessThan(9);
    }
  });

  it('lands from a 3.5 degree approach and stops, in calm air and in a crosswind', () => {
    const s = pilot.state;
    for (const wind of [0, 8 * KT_TO_MPS]) {
      const height = 45;
      const approachKt = spec.rotateKt + 8;
      // The threshold is at z = 0. Aim a little beyond it.
      pilot.start(
        {
          position: { x: 0, y: height, z: height / Math.tan(3.5 * DEG2RAD) - 60 },
          airspeed: approachKt * KT_TO_MPS,
          throttle: 0.3,
          flaps: 1,
          onGround: false,
        },
        windy(wind, 0),
      );
      const stopped = pilot.fly(90, () => {
        const wheels = s.altitudeAGL - model.staticGroundCgHeightM;
        const c = pilot.controls;
        if (s.onGround) {
          c.throttle = 0;
          c.brakes = 0.8;
          c.pitch = 0;
          c.flaps = 0;
          pilot.bank();
          pilot.steer(0, s.position.x);
          return s.tas < wind + 0.5 && Math.hypot(s.velocity.x, s.velocity.z) < 0.3;
        }
        // Crab into the wind, then point the nose down the runway for touchdown.
        const track = -s.position.x * 0.012 - s.velocity.x * 0.08;
        pilot.bank(clamp(track, -0.2, 0.2));
        c.yaw = wheels < 4 ? clamp(angleBetween(0, s.heading) * 2, -0.6, 0.6) : 0;
        const glide = -s.tas * Math.sin(3.5 * DEG2RAD);
        const sink = wheels > 7 ? glide : Math.min(-0.5, glide * (wheels / 7));
        c.throttle = wheels > 6 ? clamp(0.3 + (approachKt - s.ias * MPS_TO_KT) * 0.05, 0, 1) : 0;
        pilot.climb(sink);
      });
      const where = `${(wind * MPS_TO_KT).toFixed()} kt crosswind`;
      expect(s.crashReason, where).toBeNull();
      expect(s.hardLanding, where).toBe(false);
      expect(stopped, where).toBe(true);
      expect(Math.abs(s.position.x), where).toBeLessThan(12);
      // The shortest strip in the world is 650 m.
      expect(-s.position.z, where).toBeLessThan(650);
      expect(-s.position.z, where).toBeGreaterThan(0);
    }
  });

  it('climbs more slowly in thin air, where true airspeed exceeds indicated', () => {
    const s = pilot.state;
    const climbFpm = (altitude: number) => {
      airborne(altitude, 85, 1);
      pilot.fly(40, () => {
        pilot.bank();
        pilot.speed(85);
      });
      let sum = 0;
      pilot.fly(20, () => {
        pilot.bank();
        pilot.speed(85);
        sum += s.verticalSpeed;
      });
      return (sum / 2400) * MPS_TO_FPM;
    };
    const low = climbFpm(100);
    const high = climbFpm(2400);
    expect(low).toBeGreaterThan(450);
    expect(high).toBeLessThan(low * 0.8);
    expect(high).toBeGreaterThan(0);
    // Density near 2600 m is about 77% of sea level.
    expect(s.tas / s.ias).toBeGreaterThan(1.1);
    expect(s.tas / s.ias).toBeLessThan(1.2);
  });

  it('climbs above the cloud tops with the engine running all the way', () => {
    const s = pilot.state;
    // Clouds end at 3200 m. From 2300 m the slowest aircraft needs a quarter of an hour.
    airborne(2300, 85, 1);
    let rpm = Infinity;
    const above = pilot.fly(15 * 60, () => {
      pilot.bank();
      pilot.speed(75);
      rpm = Math.min(rpm, s.rpm);
      return s.altitudeMSL > 3350;
    });
    expect(above).toBe(true);
    expect(rpm).toBeGreaterThan(2000);
    // The engine also starts up there, and back at sea level it has its full power again.
    airborne(3400, 90, 1);
    pilot.fly(5, () => pilot.bank());
    const thin = s.forces.thrust;
    expect(s.rpm).toBeGreaterThan(2000);
    airborne(100, 75, 1);
    pilot.fly(5, () => pilot.bank());
    expect(s.forces.thrust).toBeGreaterThan(thin * 1.15);
  });

  it('sinks less close to the ground than at height for the same attitude', () => {
    const s = pilot.state;
    const drag = (altitude: number) => {
      airborne(altitude, 65, 0.5);
      pilot.fly(0.1);
      return { lift: s.forces.lift, ratio: s.forces.lift / s.forces.drag };
    };
    const near = drag(model.staticGroundCgHeightM + 1);
    const far = drag(200);
    expect(near.lift).toBeGreaterThan(far.lift * 1.03);
    expect(near.ratio).toBeGreaterThan(far.ratio * 1.05);
  });

  it('burns fuel with power, grows lighter and glides once the tanks are dry', () => {
    const s = pilot.state;
    const burn = (throttle: number) => {
      airborne(900, 100, throttle);
      const level = () => {
        pilot.bank();
        pilot.climb();
      };
      pilot.fly(5, level);
      const { fuel } = s;
      const { weight } = s.forces;
      pilot.fly(60, level);
      expect(s.forces.weight).toBeLessThan(weight);
      return (fuel - s.fuel) * 60;
    };
    const cruise = burn(0.75);
    const full = burn(1);
    expect(full).toBeGreaterThan(cruise * 1.1);
    // A full tank lasts about four to six hours in the cruise.
    expect(1 / cruise).toBeGreaterThan(4);
    expect(1 / cruise).toBeLessThan(6);

    airborne(900, 100, 0.75);
    for (const tank of ['propulsion/tank/contents-lbs', 'propulsion/tank[1]/contents-lbs'])
      fdm['sdk'].setPropertyValue(tank, 0.02);
    const glide = () => {
      pilot.bank();
      pilot.speed(75);
    };
    pilot.fly(30, glide);
    expect(s.fuel).toBeLessThan(0.001);
    expect(s.engineRunning).toBe(false);
    expect(s.forces.thrust).toBeLessThan(50);
    expect(s.verticalSpeed).toBeLessThan(-1);
    expect(s.crashed).toBe(false);
    // Starting over fills the tanks again.
    airborne(900, 100, 0.75);
    expect(s.fuel).toBeGreaterThan(0.7);
    pilot.fly(3, glide);
    expect(s.engineRunning).toBe(true);
    expect(s.forces.thrust).toBeGreaterThan(300);
  });

  it('restarts a stopped engine in flight', () => {
    const s = pilot.state;
    airborne(1500, 90, 0.7);
    const glide = () => {
      pilot.bank();
      pilot.speed(85);
    };
    pilot.controls.engineRunning = false;
    pilot.fly(12, glide);
    expect(s.engineRunning).toBe(false);
    expect(s.forces.thrust).toBeLessThan(50);
    pilot.controls.engineRunning = true;
    pilot.fly(6, glide);
    expect(s.engineRunning).toBe(true);
    expect(s.rpm).toBeGreaterThan(1800);
    expect(s.forces.thrust).toBeGreaterThan(300);
  });

  it('flies the same in every direction and in every corner of the world', () => {
    const s = pilot.state;
    const run = (x: number, z: number, heading: number) => {
      pilot.start({
        position: { x, y: 1200, z },
        heading,
        airspeed: 52,
        throttle: 0.8,
        onGround: false,
      });
      let px = x;
      let pz = z;
      pilot.fly(15, () => {
        pilot.bank(0.5);
        pilot.controls.pitch = 0.08;
        px += s.velocity.x / 120;
        pz += s.velocity.z / 120;
      });
      // The reported position follows the reported velocity.
      expect(Math.hypot(s.position.x - px, s.position.z - pz)).toBeLessThan(1);
      const dx = s.position.x - x;
      const dz = s.position.z - z;
      return {
        ahead: dx * Math.sin(heading) - dz * Math.cos(heading),
        aside: dx * Math.cos(heading) + dz * Math.sin(heading),
        up: s.position.y,
        turned: angleBetween(s.heading, heading),
      };
    };
    const home = run(0, 0, 0);
    for (const [x, z, heading] of [
      [0, 0, Math.PI / 2],
      [19000, 19000, Math.PI],
      [-19000, 19000, 4.2],
      [19000, -19000, 1],
    ]) {
      const other = run(x, z, heading);
      const where = `${x},${z} @${heading.toFixed(1)}`;
      expect(Math.abs(other.ahead - home.ahead), where).toBeLessThan(2);
      expect(Math.abs(other.aside - home.aside), where).toBeLessThan(2);
      expect(Math.abs(other.up - home.up), where).toBeLessThan(1);
      expect(Math.abs(other.turned - home.turned) * RAD2DEG, where).toBeLessThan(0.5);
    }
  });

  it('drifts with the air mass and keeps its airspeed', () => {
    const s = pilot.state;
    const fly = (x: number, z: number) => {
      pilot.start(
        { position: { x: 0, y: 900, z: 0 }, airspeed: 52, throttle: 0.7, onGround: false },
        windy(x, z),
      );
      expect(s.tas).toBeCloseTo(52, 0);
      expect(Math.abs(s.sideslip)).toBeLessThan(0.5 * DEG2RAD);
      pilot.fly(30, () => {
        pilot.bank();
        pilot.climb();
      });
      return { x: s.position.x, z: s.position.z, tas: s.tas };
    };
    const calm = fly(0, 0);
    const wind = fly(7, 4);
    expect(wind.x - calm.x).toBeGreaterThan(30 * 7 - 6);
    expect(wind.x - calm.x).toBeLessThan(30 * 7 + 6);
    expect(wind.z - calm.z).toBeGreaterThan(30 * 4 - 6);
    expect(wind.z - calm.z).toBeLessThan(30 * 4 + 6);
    expect(wind.tas).toBeCloseTo(calm.tas, 0);
  });

  it('stays finite under wild inputs and always ends in a named crash or in flight', () => {
    const s = pilot.state;
    // A small fixed-seed generator keeps failures repeatable.
    let seed = 20270102;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    for (let flight = 0; flight < 12; flight++) {
      airborne(300 + random() * 2500, 40 + random() * 110, random());
      let hold = 0;
      pilot.fly(60, () => {
        if (hold-- <= 0) {
          hold = 20 + random() * 200;
          for (const axis of ['pitch', 'roll', 'yaw'] as const)
            pilot.controls[axis] = random() < 0.5 ? Math.sign(random() - 0.5) : 0;
          pilot.controls.throttle = random();
          pilot.controls.flaps = Math.floor(random() * 4) / 3;
          pilot.controls.engineRunning = random() > 0.15;
        }
        return s.crashed;
      });
      const { x, y, z, w } = s.orientation;
      expect(Math.hypot(x, y, z, w)).toBeCloseTo(1, 5);
      for (const value of [
        ...Object.values(s.position),
        ...Object.values(s.velocity),
        ...Object.values(s.angularVelocity),
        ...Object.values(s.forces),
        s.ias,
        s.rpm,
        s.gLoad,
        s.fuel,
      ])
        expect(Number.isFinite(value)).toBe(true);
      expect(s.crashed).toBe(s.crashReason !== null);
      if (s.crashed) {
        // Nothing moves after a crash, and the next flight starts clean.
        const at = { ...s.position };
        pilot.fly(1);
        expect(s.position).toEqual(at);
      }
    }
    airborne(1000, 100, 0.7);
    expect(s.crashed).toBe(false);
    pilot.fly(5, () => {
      pilot.bank();
      pilot.climb();
    });
    expect(s.crashed).toBe(false);
  });
});
