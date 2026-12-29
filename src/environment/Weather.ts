import type { FlightState } from '@/physics/FlightDynamics';
import { clamp, type Vec3 } from '@/utils/math';

// Wind components point downwind in world m/s. Keep the original fair-weather
// flight and cloud density as the default for lessons and the coastal course.
export const WEATHER = {
  clear: { label: 'Açık', east: 0, south: 0, gust: 0, cover: -1, shade: 0, haze: 0.75 },
  scattered: { label: 'Parçalı bulutlu', east: 0, south: 0, gust: 0, cover: 0, shade: 0, haze: 1 },
  overcast: {
    label: 'Kapalı',
    east: -1.6,
    south: 2.8,
    gust: 0.22,
    cover: 0.37,
    shade: 0.77,
    haze: 2.2,
  },
  rain: {
    label: 'Hafif yağmur',
    east: 2.6,
    south: 4.5,
    gust: 0.49,
    cover: 0.48,
    shade: 0.95,
    haze: 3.35,
  },
  mountain: {
    label: 'Rüzgârlı dağ',
    east: 7.1,
    south: 3.4,
    gust: 1,
    cover: 0.1,
    shade: 0.18,
    haze: 1.18,
  },
} as const;

export type WeatherId = keyof typeof WEATHER;

export class Weather {
  preset: WeatherId = 'scattered';
  readonly wind: Vec3 = { x: 0, y: 0, z: 0 };
  turbulence = 0;
  rain = 0;

  select(id: WeatherId, grounded = false) {
    this.preset = id;
    this.wind.x = WEATHER[id].east * (grounded ? 0.3 : 1);
    this.wind.z = WEATHER[id].south * (grounded ? 0.3 : 1);
    this.wind.y = this.turbulence = 0;
    this.rain = id === 'rain' ? 1 : 0;
  }

  // Sample at the fixed physics tick. Spatial waves advect over the terrain,
  // independent of render FPS, the solar clock and how long the game was paused.
  update(seconds: number, s: Readonly<FlightState>) {
    const { east, south, gust } = WEATHER[this.preset];
    if (!gust) return;
    const { x, y, z } = s.position;
    if (this.preset === 'rain') this.rain = clamp((2450 - y) / 600, 0, 1);
    // The wheels still experience crosswind, but no vertical gust at touchdown.
    const free = s.onGround ? 0 : clamp((s.altitudeAGL - 2) / 40, 0, 1);
    const ridge = clamp((y - 650) / 1050, 0, 1);
    const strength = gust * (0.66 + 0.34 * ridge);
    const a = 1.39 * seconds + x * 0.015 - z * 0.009;
    const b = 3.71 * seconds - z * 0.036 - x * 0.012;
    const c = 7.83 * seconds + x * 0.06 + y * 0.03;
    const pulse = 0.66 + 0.34 * Math.sin(0.74 * seconds + z * 0.005);
    const gusting = strength * pulse * clamp(seconds, 0, 1);
    // A slower boundary layer keeps the taxi and takeoff roll controllable.
    const shear = 0.3 + 0.7 * free;
    this.wind.x = shear * (east + gusting * (1.55 * Math.sin(a) + 0.8 * Math.cos(b)));
    this.wind.z = shear * (south + gusting * (1.1 * Math.cos(a * 0.6) + 0.68 * Math.sin(c)));
    this.wind.y =
      free * gusting * (1.24 * Math.sin(b) + 0.74 * Math.sin(c) + 0.38 * Math.cos(2.3 * c));
    this.turbulence = free * gusting * (0.56 + 0.44 * Math.abs(Math.sin(b)));
  }
}
