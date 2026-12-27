import { expect, it } from 'vitest';
import { cloudNoise, VOLUME_SIZE, WEATHER_SIZE } from '@/environment/cloudNoise';
import { CLOUD_SPAN, createClouds } from '@/environment/Clouds';
import { createDaylight } from '@/environment/Daylight';

it('bakes repeatable weather and three-dimensional detail with gaps and dense regions', () => {
  const data = cloudNoise(172);
  const repeat = cloudNoise(172);
  const other = cloudNoise(173);
  expect(data.weather).toHaveLength(WEATHER_SIZE ** 2);
  expect(data.volume).toHaveLength(VOLUME_SIZE ** 3);
  for (const k of ['weather', 'volume'] as const) {
    const field = data[k];
    expect(field.every((v, i) => v === repeat[k][i])).toBe(true);
    expect(field.some((v, i) => v !== other[k][i])).toBe(true);
    expect(field.some((v) => v < 70)).toBe(true);
    expect(field.some((v) => v > 190)).toBe(true);
  }
});

it('advects the field in flight time, independent of the solar clock and frame rate', () => {
  const time = createDaylight();
  const clouds = createClouds(time.uniforms, cloudNoise(172));
  const offset = clouds.uniforms.cloudOffset.value;
  const start = offset.clone();
  time.rate = 600;
  time.update(2);
  clouds.update(0);
  expect(offset).toEqual(start);
  for (let i = 0; i < 60; i++) clouds.update(1 / 60);
  expect(offset.x).toBeCloseTo(start.x - 8);
  expect(offset.y).toBeCloseTo(start.y + 3);
  clouds.update(CLOUD_SPAN);
  expect(Math.abs(offset.x)).toBeLessThan(CLOUD_SPAN);
  expect(Math.abs(offset.y)).toBeLessThan(CLOUD_SPAN);
});
