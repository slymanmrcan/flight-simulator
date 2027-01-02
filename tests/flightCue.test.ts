import { beforeAll, describe, expect, it } from 'vitest';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { createEmptyFlightState, type FlightState } from '@/physics/FlightDynamics';
import { generateTerrain } from '@/terrain/generateTerrain';
import { groundProximity } from '@/terrain/groundProximity';
import { paintTerrain } from '@/terrain/paintTerrain';
import { TerrainEnvironment } from '@/terrain/TerrainEnvironment';
import { flightCue, type CueContext } from '@/ui/flightCue';
import { parsePreferences } from '@/ui/preferences';
import { DEG2RAD, KT_TO_MPS } from '@/utils/math';

const context: CueContext = {
  device: 'keys',
  invertPad: false,
  rotateKt: 55,
  vneKt: 163,
  flew: true,
  terrain: false,
  racing: false,
  maneuver: null,
};
const cruise = (values: Partial<FlightState> = {}): FlightState => ({
  ...createEmptyFlightState(),
  onGround: false,
  engineRunning: true,
  throttle: 0.75,
  ias: 100 * KT_TO_MPS,
  fuel: 0.8,
  ...values,
});

describe('flight messages', () => {
  it('stays quiet in normal flight and ranks the most urgent warning first', () => {
    expect(flightCue(cruise(), context)).toBeNull();
    const worst = cruise({ stalling: true, ias: 200 * KT_TO_MPS, engineRunning: false, fuel: 0 });
    expect(flightCue(worst, { ...context, terrain: true })!.html).toContain('STALL');
    worst.stalling = false;
    expect(flightCue(worst, { ...context, terrain: true })!.html).toContain('DÜŞÜK İRTİFA');
    expect(flightCue(worst, context)).toMatchObject({ level: 'danger' });
    expect(flightCue(worst, context)!.html).toContain('AŞIRI HIZ');
    worst.ias = 90 * KT_TO_MPS;
    expect(flightCue(worst, context)!.html).toContain('YAKIT BİTTİ');
    worst.fuel = 0.05;
    expect(flightCue(worst, context)!.html).toContain('MOTOR DURDU');
    worst.engineRunning = true;
    expect(flightCue(worst, context)).toMatchObject({ level: 'caution' });
  });

  it('marks a hard landing and names the brake of the device in use', () => {
    const landed = cruise({ onGround: true, throttle: 0, hardLanding: true });
    landed.velocity.z = -20;
    expect(flightCue(landed, context)).toMatchObject({ level: 'caution' });
    expect(flightCue(landed, context)!.html).toMatch(/SERT İNİŞ.*<kbd>B<\/kbd>/);
    expect(flightCue(landed, { ...context, device: 'pad' })!.html).toContain('<kbd>A</kbd>');
    expect(flightCue(landed, { ...context, device: 'touch' })!.html).toContain('Frenle');
  });

  it('teaches the takeoff as a hint that can be hidden', () => {
    const parked = cruise({ onGround: true, throttle: 0, ias: 0 });
    const first = { ...context, flew: false };
    expect(flightCue(parked, first)).toMatchObject({ level: 'hint' });
    parked.ias = 60 * KT_TO_MPS;
    parked.throttle = 1;
    expect(flightCue(parked, { ...first, device: 'pad' })!.html).toBe('Sol kolu aşağı çek');
    expect(flightCue(parked, { ...first, device: 'pad', invertPad: true })!.html).toBe(
      'Sol kolu yukarı it',
    );
  });
});

describe('ground proximity', () => {
  let env: TerrainEnvironment;
  beforeAll(() => {
    const terrain = generateTerrain(172);
    env = new TerrainEnvironment({ ...terrain, ...paintTerrain(terrain), timings: {} });
  });
  const flying = (x: number, y: number, z: number, vx: number, vy: number, vz: number) => {
    const s = cruise({
      position: { x, y, z },
      velocity: { x: vx, y: vy, z: vz },
      verticalSpeed: vy,
    });
    s.altitudeAGL = y - env.groundAt(x, z).height;
    return s;
  };

  it('accepts a 3.5 degree approach to both ends of every runway', () => {
    for (const { center, headingRad, lengthM } of WORLD_RUNWAYS) {
      for (const heading of [headingRad, headingRad + Math.PI]) {
        const dx = Math.sin(heading);
        const dz = -Math.cos(heading);
        for (let out = 900; out >= 0; out -= 20) {
          const back = lengthM / 2 + out;
          const s = flying(
            center.x - dx * back,
            center.y + 3 + out * Math.tan(3.5 * DEG2RAD),
            center.z - dz * back,
            dx * 33,
            -2,
            dz * 33,
          );
          if (s.altitudeAGL > 1) expect(groundProximity(s, env), `${out} m`).toBe(false);
        }
      }
    }
  });

  it('warns seconds before hitting a hillside or diving into the sea, not while skimming it', () => {
    // East across the eastern range, below its peaks.
    let hit = 0;
    while (env.groundAt(7000 + hit, 9000).height < 600) hit += 10;
    const seconds = (gap: number) =>
      groundProximity(flying(7000 + hit - gap, 600, 9000, 50, 0, 0), env);
    expect(seconds(250)).toBe(true);
    expect(seconds(1500)).toBe(false);
    expect(groundProximity(flying(-3500, 80, 2000, 0, -15, -40), env)).toBe(true);
    expect(groundProximity(flying(-3500, 9, 2000, 0, 0, -45), env)).toBe(false);
    expect(groundProximity(flying(-3500, 300, 2000, 0, -4, -45), env)).toBe(false);
  });
});

describe('preferences', () => {
  it('keeps valid choices and ignores damaged or unknown ones', () => {
    const fresh = parsePreferences(null);
    expect(fresh).toMatchObject({ volume: 65, powerSaving: null, quality: 'auto', fov: 46 });
    expect(parsePreferences('{broken')).toEqual(fresh);
    expect(parsePreferences('7')).toEqual(fresh);
    const odd = { aircraft: 'toString', volume: 900, fov: 'wide', minimap: 0, quality: 'best' };
    expect(parsePreferences(JSON.stringify(odd))).toEqual(fresh);
    const chosen = {
      ...fresh,
      aircraft: 'toros',
      volume: 0,
      fov: 60,
      quality: 'high',
      hints: false,
    };
    expect(parsePreferences(JSON.stringify(chosen))).toEqual(chosen);
  });
});
