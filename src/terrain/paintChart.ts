import { STEP, STRIDE, type TerrainData } from '@/terrain/terrainData';
import { clamp } from '@/utils/math';

type Rgb = readonly [number, number, number];
const WOODS: Rgb = [104, 133, 84];
const FARMLAND: Rgb = [189, 180, 120];
const ROCK: Rgb = [154, 145, 134];
const SAND: Rgb = [232, 214, 165];
const SNOW: Rgb = [245, 248, 250];
const SHALLOWS: Rgb = [122, 190, 204];
export const DEEP_SEA: Rgb = [48, 104, 146];
const RIVER: Rgb = [74, 142, 178];

/** Paint the map, one sRGB pixel per terrain vertex, with relief lit from the north-west. */
export function paintChart({ heights, water }: TerrainData, colors: Uint8Array) {
  const chart = new Uint8ClampedArray(heights.length * 4);
  const last = STRIDE - 1;
  for (let z = 0; z <= last; z++) {
    for (let x = 0; x <= last; x++) {
      const i = z * STRIDE + x;
      const k = i * 4;
      chart[k + 3] = 255;
      const depth = water[i] - heights[i];
      if (depth > 0) {
        const deep = clamp(depth / 45, 0, 1);
        const fresh = water[i] > 0;
        for (let c = 0; c < 3; c++) {
          chart[k + c] = fresh ? RIVER[c] : SHALLOWS[c] + (DEEP_SEA[c] - SHALLOWS[c]) * deep;
        }
        continue;
      }
      const west = heights[i - Number(x > 0)];
      const east = heights[i + Number(x < last)];
      const north = heights[i - (z > 0 ? STRIDE : 0)];
      const south = heights[i + (z < last ? STRIDE : 0)];
      // Exaggerate slopes so that low hills still read at this scale.
      const nx = (west - east) * 1.5;
      const nz = (north - south) * 1.5;
      const up = 2 * STEP;
      const light = (up - 0.7 * (nx + nz)) / Math.sqrt(nx * nx + up * up + nz * nz);
      const shade = clamp(0.3 + 0.7 * light, 0.5, 1.22);
      const rock = colors[k] / 255;
      // The muddy river edge is narrower than a pixel and would break up into dots.
      const sand = water[i] > 0 ? 0 : clamp((128 - colors[k + 2]) / 128, 0, 1);
      const snow = clamp((colors[k + 2] - 128) / 127, 0, 1);
      const field = colors[k + 3] / 255;
      for (let c = 0; c < 3; c++) {
        let tone = WOODS[c] + (FARMLAND[c] - WOODS[c]) * field;
        tone += (ROCK[c] - tone) * rock;
        tone += (SAND[c] - tone) * sand;
        tone += (SNOW[c] - tone) * snow;
        chart[k + c] = tone * shade;
      }
    }
  }
  return chart;
}
