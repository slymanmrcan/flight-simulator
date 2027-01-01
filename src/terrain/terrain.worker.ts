import { cloudNoise } from '@/environment/cloudNoise';
import { generateTerrain } from '@/terrain/generateTerrain';
import { paintChart } from '@/terrain/paintChart';
import { paintTerrain } from '@/terrain/paintTerrain';

self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const timings: Record<string, number> = {};
  const data = generateTerrain(seed, timings);
  self.postMessage('biomes');
  const start = performance.now();
  const paint = paintTerrain(data);
  timings.biomes = performance.now() - start;
  const chartStart = performance.now();
  const chart = paintChart(data, paint.colors);
  timings.chart = performance.now() - chartStart;
  self.postMessage('clouds');
  const noiseStart = performance.now();
  const clouds = cloudNoise(seed);
  timings.clouds = performance.now() - noiseStart;
  const fields = { ...data, ...paint, ...clouds, chart };
  self.postMessage(
    { ...fields, timings },
    { transfer: Object.values(fields).map((field) => field.buffer) },
  );
};
