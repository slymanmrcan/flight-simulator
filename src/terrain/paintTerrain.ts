import { Biome, GRID, STEP, STRIDE, type TerrainData } from '@/terrain/terrainData';
import { clamp } from '@/utils/math';

/** Bake linear material weights and relief once, off the render thread. */
export function paintTerrain({ heights, water }: TerrainData) {
  const colors = new Uint8Array(heights.length * 4);
  const biomes = new Uint8Array(heights.length);
  const depth = new Uint8Array(heights.length);
  let seed = 8873;
  for (let x = GRID; x >= 0; x--) {
    for (let z = GRID; z >= 0; z--) {
      const i = z * STRIDE + x;
      const h = heights[i];
      const shore = h - water[i];
      depth[i] = clamp((2 - shore) * 8, 0, 255);
      if (shore < -6 || !x || !z || x === GRID || z === GRID) {
        biomes[i] = Biome.Sand;
        colors[i * 4 + 1] = 128;
        continue;
      }
      const dx = heights[i + 1] - heights[i - 1];
      const dz = heights[i + STRIDE] - heights[i - STRIDE];
      const slope = Math.sqrt(dx * dx + dz * dz) / (2 * STEP);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const variation = seed / 4294967296 - 0.5;
      const cover =
        Math.sin(x * 0.29 + Math.sin(z * 0.14) * 2) * Math.cos(z * 0.23 - x * 0.11) +
        variation * 0.54;
      const sand = clamp((6 - shore) / 4, 0, 1) * clamp((0.44 - slope) * 4, 0, 1);
      const farmland = clamp((165 - h + cover * 77) / 92, 0, 1) * clamp((0.23 - slope) * 7, 0, 1);
      const rock = clamp(Math.max((slope - 0.42) * 2.25, (h - 1150) / 450) + cover * 0.23, 0, 1);
      const snow = clamp((h - 1430 - slope * 140 + cover * 180 - dz * 0.65) / 220, 0, 1);
      const field = farmland * (1 - sand);
      const crest =
        h - (heights[i + 1] + heights[i - 1] + heights[i + STRIDE] + heights[i - STRIDE]) * 0.25;
      // Keep the baked occlusion independent of the sun's azimuth.
      const span = Math.min(6, x, z, GRID - x, GRID - z);
      const basin =
        (heights[i - span] +
          heights[i + span] +
          heights[i - span * STRIDE] +
          heights[i + span * STRIDE]) *
          0.25 -
        h;
      const light =
        (1 - clamp(basin / 270, 0, 0.22)) *
        (1 + variation * 0.22 + cover * 0.1 + clamp(crest * 0.015, -0.22, 0.18));
      biomes[i] =
        snow > 0.5
          ? Biome.Snow
          : rock > 0.5
            ? Biome.Rock
            : sand > 0.5
              ? Biome.Sand
              : field > 0.5
                ? Biome.Field
                : Biome.Forest;
      // Sand and snow never overlap. Store both in B, with 128 for bare ground.
      const k = i * 4;
      colors[k] = rock * 255;
      colors[k + 1] = light * 128;
      colors[k + 2] = 128 + Math.round(snow * 127 - sand * 128);
      colors[k + 3] = field * 255;
    }
  }
  return { colors, biomes, depth };
}
