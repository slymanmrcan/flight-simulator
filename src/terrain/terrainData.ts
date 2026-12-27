import type { Vec3 } from '@/utils/math';

// Grid vertices are in world metres. X points east and Z south.
export const GRID = 1024;
export const STEP = 40;
export const STRIDE = GRID + 1;
export const HALF = (GRID * STEP) / 2;

export interface TerrainData {
  heights: Float32Array;
  water: Float32Array;
}

export enum Biome {
  Forest,
  Field,
  Sand,
  Rock,
  Snow,
}

export interface Obstacle {
  x: number;
  z: number;
  radius: number;
  /** Roof elevation above mean sea level, in metres. */
  top: number;
}

/** Same two triangles per cell as the finest visible terrain. */
export function sample(
  field: Float32Array,
  x: number,
  z: number,
  outside = 0,
  normal?: Vec3,
): number {
  const u = (x + HALF) / STEP;
  const v = (z + HALF) / STEP;
  if (u < 0 || v < 0 || u > GRID || v > GRID) return outside;
  const i = Math.min(GRID - 1, Math.floor(u));
  const j = Math.min(GRID - 1, Math.floor(v));
  const a = i + j * STRIDE;
  const b = a + STRIDE + 1;
  const dx = u - i;
  const dz = v - j;
  if (normal) {
    const left = dx + dz <= 1 ? a : b - 1;
    const north = dx + dz <= 1 ? a : b - STRIDE;
    const nx = field[left] - field[left + 1];
    const nz = field[north] - field[north + STRIDE];
    const scale = 1 / Math.sqrt(nx * nx + STEP * STEP + nz * nz);
    normal.x = nx * scale;
    normal.y = STEP * scale;
    normal.z = nz * scale;
  }
  if (dx + dz <= 1) {
    return field[a] + dx * (field[a + 1] - field[a]) + dz * (field[a + STRIDE] - field[a]);
  }
  return (
    field[b] + (1 - dx) * (field[b - 1] - field[b]) + (1 - dz) * (field[b - STRIDE] - field[b])
  );
}

export interface BakedTerrain extends TerrainData {
  /** Linear RGBA weights: rock, relief shade, sand to snow, farmland. */
  colors: Uint8Array;
  biomes: Uint8Array;
  depth: Uint8Array;
  timings: Record<string, number>;
}
