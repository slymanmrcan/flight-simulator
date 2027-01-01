import type { cloudNoise } from '@/environment/cloudNoise';
import type { BakedTerrain } from '@/terrain/terrainData';

export type WorldData = BakedTerrain &
  ReturnType<typeof cloudNoise> & {
    /** sRGB map image, one pixel per terrain vertex. */
    chart: Uint8ClampedArray;
  };

type TerrainStage = 'biomes' | 'clouds';

export function bakeTerrain(
  seed: number,
  onStage: (stage: TerrainStage) => void,
): Promise<WorldData> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage(seed);
    worker.onmessage = (event: MessageEvent<WorldData | TerrainStage>) => {
      if (typeof event.data === 'string') {
        onStage(event.data);
        return;
      }
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
  });
}
