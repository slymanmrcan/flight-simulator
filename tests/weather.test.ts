import { expect, it } from 'vitest';
import { createDaylight } from '@/environment/Daylight';
import { Weather } from '@/environment/Weather';
import { createEmptyFlightState } from '@/physics/FlightDynamics';

it('keeps gusts repeatable in simulation time, fades them at the surface and clears them in calm air', () => {
  const weather = new Weather();
  const state = createEmptyFlightState();
  weather.select('mountain', true);
  weather.update(2, state);
  expect(weather.turbulence).toBe(0);
  expect(Math.abs(weather.wind.y)).toBe(0);
  const groundWind = Math.hypot(weather.wind.x, weather.wind.z);
  state.onGround = false;
  state.position.y = 1930;
  state.altitudeAGL = 420;
  weather.update(2, state);
  const first = { ...weather.wind };
  expect(weather.turbulence).toBeGreaterThan(0.1);
  expect(Math.hypot(first.x, first.z)).toBeGreaterThan(groundWind * 2);
  const vertical = [];
  for (let i = 0; i < 1200; i++) {
    weather.update(i / 120, state);
    vertical.push(weather.wind.y);
  }
  expect(Math.max(...vertical)).toBeGreaterThan(0.5);
  expect(Math.min(...vertical)).toBeLessThan(-0.5);
  weather.update(2, state);
  expect(weather.wind).toEqual(first);
  weather.select('clear');
  weather.update(3, state);
  expect(weather.wind).toEqual({ x: 0, y: 0, z: 0 });
  expect(weather.turbulence).toBe(0);
});

it('leaves the showers and dim light below the aircraft above the cloud deck, even with frozen sun', () => {
  const time = createDaylight();
  time.rate = 0;
  const weather = new Weather();
  weather.select('rain');
  const s = createEmptyFlightState();
  s.onGround = false;
  function climb(y: number) {
    s.position.y = s.altitudeAGL = y;
    weather.update(1, s);
    time.update(1, weather.preset, y);
    return weather.rain;
  }
  const sun = time.sun.intensity;
  const density = time.fog.density;
  expect(climb(640)).toBe(1);
  expect(time.fog.density).toBeGreaterThan(density * 2);
  expect(time.sun.intensity).toBeLessThan(sun * 0.2);
  expect(climb(2150)).toBeCloseTo(0.5);
  expect(climb(3250)).toBe(0);
  expect(time.sun.intensity).toBeCloseTo(sun);
  expect(time.fog.density).toBeCloseTo(density, 7);
  expect(climb(1100)).toBe(1);
  time.update(0, 'clear', 1100);
  expect(time.fog.density).toBeLessThan(density);
});
