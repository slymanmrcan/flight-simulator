import { Color, FogExp2, HemisphereLight, Vector3 } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { QUALITY, type Quality } from '@/core/quality';
import { clamp, DEG2RAD, lerp } from '@/utils/math';
import { WEATHER, type WeatherId } from './Weather';

export const START_MINUTE = 17 * 60 + 30;
export const SHADOW_ONLY_LAYER = 1;
const latitude = 39 * DEG2RAD;
const declination = 21 * DEG2RAD;

/** A summer day in local solar time. East is +X and south is +Z. */
export function sunDirection(minutes: number, out: Vector3) {
  const hourAngle = ((minutes / 60 - 12) * Math.PI) / 12;
  const equatorial = Math.cos(declination) * Math.cos(hourAngle);
  return out.set(
    -Math.cos(declination) * Math.sin(hourAngle),
    Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * equatorial,
    Math.sin(latitude) * equatorial - Math.cos(latitude) * Math.sin(declination),
  );
}

function fade(low: number, high: number, v: number) {
  const t = clamp((v - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createDaylight() {
  const sun = new SunLight();
  sun.castShadow = true;
  sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
  // SunLight fits two overlapping, texel-snapped frusta in a single atlas.
  // Keep both local to the aircraft instead of spanning the 60 km far plane.
  sun.shadow.normalBias = 0.067;
  function setShadowQuality({ shadowSize, shadowRange, rich }: Quality) {
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    // In texels, about the same width on the ground at every level. At grazing
    // angles a wider filter starts sampling the wing's own surface.
    sun.shadow.radius = rich ? 1.3 : 0.82;
    sun.shadow.camera.far = shadowRange;
    sun.shadow.bias = rich ? -0.00007 : -0.00012;
  }
  setShadowQuality(QUALITY.medium);
  const ambient = new HemisphereLight();
  const fog = new FogExp2(0x82a6c8);
  const uniforms = {
    sun: { value: new Vector3() },
    sunTint: { value: new Color() },
    skylight: { value: new Color() },
    horizonTint: { value: fog.color },
    daylight: { value: 0 },
    twilight: { value: 0 },
    overcast: { value: 0 },
  };
  const blue = new Color(0x82a9ca);
  const dusk = new Color(0xe08c5f);
  const shadeColor = new Color(0xb8d6ff);
  const eveningShade = new Color(0x9c9ecc);
  const night = new Color(0x182846);
  const midday = new Color(0xfff4e3);
  const gold = new Color(0xffb365);
  const red = new Color(0xff6334);
  const grey = new Color(0x9cabb5);
  let preset: WeatherId = 'scattered';
  let layer = 1;
  let minutes = START_MINUTE;

  // Compute the shared light and haze once, without traversing materials or
  // regenerating lookup textures when the user scrubs the time.
  function setTime(value: number) {
    minutes = ((value % 1440) + 1440) % 1440;
    const direction = sunDirection(minutes, uniforms.sun.value);
    const h = direction.y;
    const day = fade(-0.14, 0.16, h);
    const { shade: cloud, haze } = WEATHER[preset];
    const shade = cloud * layer;
    uniforms.overcast.value = shade;
    const sunset = fade(-0.19, -0.02, h) * (1 - fade(0, 0.4, h)) * (1 - shade);
    uniforms.daylight.value = day;
    uniforms.twilight.value = sunset;
    uniforms.sunTint.value
      .copy(red)
      .lerp(gold, fade(0, 0.19, h))
      .lerp(midday, fade(0.12, 0.62, h))
      .lerp(shadeColor, shade);
    uniforms.skylight.value
      .setRGB(0.045 + 0.955 * day, 0.075 + 0.925 * day, 0.16 + 0.84 * day)
      .lerp(uniforms.sunTint.value, day * sunset * 0.38)
      .multiplyScalar(1 - shade * 0.52);
    fog.color
      .copy(night)
      .lerp(blue, day)
      .lerp(grey, shade * day)
      .lerp(dusk, sunset * 0.75);
    fog.density = (lerp(0.000118, 0.000084, day) + sunset * 0.000016) * lerp(1, haze, layer);
    // Keep skylight on shaded slopes cool as the direct sun warms up.
    ambient.color.copy(shadeColor).lerp(eveningShade, sunset);
    ambient.groundColor.setHex(0x978468);
    // The bright dusk sky still fills the ground once the sun is too low to reach it.
    ambient.intensity = 0.21 + day * (1.1 + shade * 0.42) + sunset * 0.8;
    sun.color.copy(uniforms.sunTint.value);
    sun.intensity = 4.5 * fade(0, 0.18, h);
    // At night the same light and shadow map serve as moonlight.
    if (h < 0) {
      sun.color.setHex(0x94bbff);
      sun.intensity = 0.46 * fade(0, 0.18, -h);
    }
    sun.intensity *= 1 - shade;
    sun.position.copy(direction).multiplyScalar(h < 0 ? -1 : 1);
  }
  setTime(START_MINUTE);

  return {
    sun,
    ambient,
    fog,
    uniforms,
    setTime,
    setShadowQuality,
    get minutes() {
      return minutes;
    },
    rate: 1,
    update(dt: number, id = preset, altitude = 0) {
      // Leave the rain and reduced visibility behind when climbing above the deck.
      const below = 1 - fade(1840, 3050, altitude);
      if (id === preset && layer === below && !(dt && this.rate)) return;
      preset = id;
      layer = below;
      setTime(minutes + (dt * this.rate) / 60);
    },
  };
}

export type SkyUniforms = ReturnType<typeof createDaylight>['uniforms'];
