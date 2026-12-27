import type { BakedTerrain } from '@/terrain/terrainData';

export function bakeTerrain(seed: number): Promise<BakedTerrain> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage(seed);
    worker.onmessage = (event: MessageEvent<BakedTerrain>) => {
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
  });
}
