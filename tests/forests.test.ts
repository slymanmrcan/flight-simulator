import type { InstancedBufferGeometry, Mesh } from 'three';
import { expect, it } from 'vitest';
import { QUALITY } from '@/core/quality';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { createDaylight } from '@/environment/Daylight';
import { createForests } from '@/terrain/Forests';
import { Biome, GRID, HALF, sample, STRIDE } from '@/terrain/terrainData';

it('streams deterministic groves, keeps approaches clear and reduces instances at low quality', () => {
  const heights = new Float32Array(STRIDE * STRIDE).fill(20);
  const water = new Float32Array(heights.length);
  const biomes = new Uint8Array(heights.length).fill(Biome.Field);
  // Flood a strip of woodland and reserve the east side of the main airport.
  for (let j = 0; j < STRIDE; j++) {
    const center = j * STRIDE + GRID / 2;
    biomes.fill(Biome.Forest, center + 15, center + 30);
    water.fill(30, center + 16, center + 29);
  }
  const built = (x: number) => x > 100 && x < 500;
  const { root, update } = createForests(
    { heights, water },
    biomes,
    built,
    createDaylight().uniforms,
  );
  const tiles = root.children as Mesh<InstancedBufferGeometry>[];
  const stems = () =>
    tiles
      .filter((m) => m.visible)
      .flatMap(({ geometry }) => {
        const tree = geometry.getAttribute('tree');
        return Array.from({ length: geometry.instanceCount }, (_, i) => [
          tree.getX(i),
          tree.getY(i),
          tree.getZ(i),
          tree.getW(i),
        ]);
      });

  const home = WORLD_RUNWAYS[0].center;
  update(home, QUALITY.medium);
  const first = stems();
  expect(first.length).toBeGreaterThan(100);
  expect(first.every(([x, y, z]) => y === 20 && !built(x) && y > sample(water, x, z))).toBe(true);
  const lod = new Set(tiles.filter((m) => m.visible).map((m) => m.geometry.drawRange.count));
  expect(lod.size).toBeGreaterThan(1);
  // At this altitude the single base card still casts a ground shadow.
  update({ ...home, y: 550 }, QUALITY.medium);
  const overhead = tiles.filter((m) => m.visible && m.geometry.drawRange.count === 24);
  expect(overhead.length).toBeGreaterThan(0);
  expect(overhead.every((m) => m.geometry.groups[0].count === 6)).toBe(true);
  update(home, QUALITY.low);
  expect(tiles.every((m) => !m.visible || m.geometry.drawRange.count <= 18)).toBe(true);
  expect(stems().length).toBeLessThan(first.length);
  for (const { center, headingRad, lengthM } of WORLD_RUNWAYS) {
    update(center, QUALITY.medium);
    const c = Math.cos(headingRad);
    const s = Math.sin(headingRad);
    const local = stems();
    expect(local.length).toBeGreaterThan(100);
    expect(
      local.some(([x, , z]) => {
        const dx = x - center.x,
          dz = z - center.z;
        return Math.abs(dx * c + dz * s) < 80 && Math.abs(dx * s - dz * c) < lengthM / 2 + 800;
      }),
    ).toBe(false);
  }
  update({ x: HALF + 4000, y: 20, z: 0 }, QUALITY.medium);
  expect(stems()).toHaveLength(0);
  update(home, QUALITY.medium);
  expect(stems()).toEqual(first);
});
