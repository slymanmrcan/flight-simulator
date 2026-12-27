import { generateTerrain } from '@/terrain/generateTerrain';
import { paintTerrain } from '@/terrain/paintTerrain';

self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const timings: Record<string, number> = {};
  const data = generateTerrain(seed, timings);
  const start = performance.now();
  const paint = paintTerrain(data);
  timings.biomes = performance.now() - start;
  const fields = { ...data, ...paint };
  self.postMessage(
    { ...fields, timings },
    { transfer: Object.values(fields).map((field) => field.buffer) },
  );
};
