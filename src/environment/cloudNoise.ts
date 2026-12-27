// Periodic fields, generated once in the terrain worker. The weather map spans
// several cloud banks. The much smaller Worley volume shapes individual lobes.
export const WEATHER_SIZE = 256;
export const VOLUME_SIZE = 64;

export function cloudNoise(seed: number) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const weather = new Float32Array(WEATHER_SIZE ** 2).fill(0.5);
  for (let cells = 8, weight = 0.69; cells <= 128; cells *= 2, weight *= 0.46) {
    const angles = Array.from({ length: cells * cells }, () => random() * Math.PI * 2);
    const dx = angles.map(Math.cos);
    const dy = angles.map(Math.sin);
    for (let i = 0; i < weather.length; i++) {
      const x = ((i % WEATHER_SIZE) * cells) / WEATHER_SIZE;
      const y = (Math.floor(i / WEATHER_SIZE) * cells) / WEATHER_SIZE;
      const u = x % 1,
        v = y % 1;
      const sx = u * u * (3 - 2 * u),
        sy = v * v * (3 - 2 * v);
      const a = Math.floor(x),
        b = (a + 1) % cells;
      const row = Math.floor(y) * cells,
        next = (row + cells) % (cells * cells);
      const north =
        (dx[row + a] * u + dy[row + a] * v) * (1 - sx) +
        (dx[row + b] * (u - 1) + dy[row + b] * v) * sx;
      const south =
        (dx[next + a] * u + dy[next + a] * (v - 1)) * (1 - sx) +
        (dx[next + b] * (u - 1) + dy[next + b] * (v - 1)) * sx;
      weather[i] += weight * (north * (1 - sy) + south * sy);
    }
  }

  const volume = new Float32Array(VOLUME_SIZE ** 3);
  const distance = new Float32Array(volume.length);
  const mask = VOLUME_SIZE - 1;
  // Scatter each seed into nearby voxels, wrapping all three axes. No search
  // over neighbouring cells in the ray marcher.
  for (const [cells, weight] of [
    [4, 0.6],
    [8, 0.28],
    [16, 0.12],
  ]) {
    const r = VOLUME_SIZE / cells;
    distance.fill(r * r);
    for (let cell = 0; cell < cells ** 3; cell++) {
      const x = ((cell % cells) + random()) * r;
      const y = ((Math.floor(cell / cells) % cells) + random()) * r;
      const z = (Math.floor(cell / (cells * cells)) + random()) * r;
      for (let k = Math.ceil(z - r); k < z + r; k++) {
        for (let j = Math.ceil(y - r); j < y + r; j++) {
          const offset = ((k & mask) * VOLUME_SIZE + (j & mask)) * VOLUME_SIZE;
          const d = (k - z) ** 2 + (j - y) ** 2;
          if (d >= r * r) continue;
          for (let i = Math.ceil(x - r); i < x + r; i++) {
            const index = offset + (i & mask);
            distance[index] = Math.min(distance[index], d + (i - x) ** 2);
          }
        }
      }
    }
    for (let i = 0; i < volume.length; i++) volume[i] += weight * (1 - Math.sqrt(distance[i]) / r);
  }
  return {
    weather: pack(weather),
    volume: pack(volume),
  };
}

function pack(values: Float32Array) {
  const result = new Uint8ClampedArray(values.length);
  for (let i = 0; i < values.length; i++) result[i] = 255 * values[i];
  return new Uint8Array(result.buffer);
}
