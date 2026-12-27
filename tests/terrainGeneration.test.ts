import { beforeAll, describe, expect, it } from 'vitest';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { generateTerrain } from '@/terrain/generateTerrain';
import { HALF, sample, STEP, STRIDE, type TerrainData } from '@/terrain/terrainData';

describe('Archipelago heightmap', () => {
  let terrain: TerrainData;

  beforeAll(() => {
    terrain = generateTerrain(172);
  });

  it('reproduces both fields exactly and varies the landforms with the seed', () => {
    const repeat = generateTerrain(172);
    const other = generateTerrain(173);
    for (const key of ['heights', 'water'] as const) {
      const field = terrain[key];
      expect(field.length).toBe(STRIDE * STRIDE);
      expect(field.every((h, i) => h === repeat[key][i])).toBe(true);
      expect(field.some((h, i) => h !== other[key][i])).toBe(true);
    }
    expect(other.heights.every((h) => Number.isFinite(h) && h <= 2500)).toBe(true);
  });

  it('leaves the entire outer rim under water, with a bay, islands and high ridges near departure', () => {
    const { heights } = terrain;
    let highest = 0;
    for (const h of heights) highest = Math.max(highest, h);
    expect(highest).toBeGreaterThan(2000);
    expect(highest).toBeLessThanOrEqual(2500);
    let edge = -Infinity;
    for (let t = -HALF; t <= HALF; t += STEP) {
      edge = Math.max(
        edge,
        sample(heights, t, -HALF),
        sample(heights, t, HALF),
        sample(heights, -HALF, t),
        sample(heights, HALF, t),
      );
    }
    expect(edge).toBeLessThan(0);
    expect(sample(heights, -500, -1000)).toBeLessThan(0);
    expect(sample(heights, 0, -2600)).toBeLessThan(0);
    expect(sample(heights, -2500, -6400)).toBeGreaterThan(0);
    // Leave sky above the foothills from the parked chase camera.
    expect(sample(heights, 2700, -4400)).toBeLessThan(950);
    expect(sample(heights, 3950, -6842)).toBeGreaterThan(1400);
  });

  it('drains the level lake west through a continuous downhill channel to sea level', () => {
    const { heights, water } = terrain;
    expect(sample(water, 8200, 4400)).toBe(115);
    expect(sample(water, 8800, 4400)).toBe(115);
    expect(sample(heights, 8200, 4400)).toBeLessThan(115);
    let level = 115;
    for (let x = 8200; x >= -2000; x -= STEP) {
      let next = -Infinity;
      for (let z = 3400; z < 6200; z += STEP) {
        const here = sample(water, x, z);
        if (here > sample(heights, x, z) && here > sample(heights, x + STEP, z)) {
          next = Math.max(next, here);
        }
      }
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(level);
      level = next;
    }
    expect(level).toBe(0);
  });

  it.each(WORLD_RUNWAYS)('grades the full $id strip, apron and both approaches', (runway) => {
    const { center, lengthM, headingRad } = runway;
    const sin = Math.sin(headingRad);
    const cos = Math.cos(headingRad);
    function surface(along: number, across: number) {
      const x = center.x + along * sin + across * cos;
      const z = center.z - along * cos + across * sin;
      return Math.max(sample(terrain.heights, x, z), sample(terrain.water, x, z));
    }
    for (const sign of [-1, 1]) {
      for (let d = 0; d <= lengthM / 2 + 180; d += 10) {
        for (const offset of [-120, 0, 120]) expect(surface(sign * d, offset)).toBe(center.y);
      }
      for (let d = 0; d <= 3500; d += 20) {
        const h = surface(sign * (lengthM / 2 + d), 0);
        expect(h).toBeLessThanOrEqual(center.y + d * 0.035);
      }
    }
  });
});
