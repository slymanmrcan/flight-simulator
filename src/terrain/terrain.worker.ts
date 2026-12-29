import { cloudNoise } from '@/environment/cloudNoise';
import { generateTerrain } from '@/terrain/generateTerrain';
import { paintTerrain } from '@/terrain/paintTerrain';

self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const timings: Record<string, number> = {};
  const data = generateTerrain(seed, timings);
  self.postMessage('biomes');
  const start = performance.now();
  const paint = paintTerrain(data);
  timings.biomes = performance.now() - start;
  self.postMessage('clouds');
  const noiseStart = performance.now();
  const clouds = cloudNoise(seed);
  timings.clouds = performance.now() - noiseStart;
  const fields = { ...data, ...paint, ...clouds };
  self.postMessage(
    { ...fields, timings },
    { transfer: Object.values(fields).map((field) => field.buffer) },
  );
};
