import type { cloudNoise } from '@/environment/cloudNoise';
import type { BakedTerrain } from '@/terrain/terrainData';

export type WorldData = BakedTerrain & ReturnType<typeof cloudNoise>;

export function bakeTerrain(seed: number): Promise<WorldData> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage(seed);
    worker.onmessage = (event: MessageEvent<WorldData>) => {
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
  });
}
