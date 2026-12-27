import { Matrix4, PerspectiveCamera, Raycaster, Texture, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createClouds } from '@/environment/Clouds';
import { cloudNoise } from '@/environment/cloudNoise';
import { createDaylight } from '@/environment/Daylight';
import { createTerrainMesh } from '@/terrain/TerrainMesh';
import { createWater } from '@/terrain/Water';
import { HALF, STRIDE, STEP, sample, type BakedTerrain } from '@/terrain/terrainData';

const data: BakedTerrain = {
  heights: new Float32Array(STRIDE * STRIDE).fill(100),
  water: new Float32Array(STRIDE * STRIDE),
  colors: new Uint8Array(),
  depth: new Uint8Array(),
  biomes: new Uint8Array(),
  timings: {},
};

it('culls unseen tiles, keeps near triangles at native scale and reuses instance uploads', () => {
  const camera = new PerspectiveCamera(46, 1.6, 0.8, 60000);
  camera.position.set(10, 420, 20);
  camera.lookAt(0, 0, -1200);
  const { uniforms } = createDaylight();
  const { mesh, update } = createTerrainMesh(
    data,
    new Texture(),
    new Texture(),
    uniforms.sun,
    createClouds(uniforms, cloudNoise(172)).uniforms,
  );
  update(camera, false);
  const count = mesh.count;
  const matrix = new Matrix4();
  const sizes = new Set<number>();
  for (let i = 0; i < count; i++) {
    mesh.getMatrixAt(i, matrix);
    sizes.add(matrix.elements[0]);
    expect(matrix.elements[14]).toBeLessThan(camera.position.z);
  }
  expect(sizes.size).toBeGreaterThan(1);
  expect(Math.min(...sizes) / mesh.geometry.parameters.widthSegments).toBe(STEP);
  const version = mesh.instanceMatrix.version;
  update(camera, false);
  expect(mesh.instanceMatrix.version).toBe(version);
  update(camera, true);
  expect(mesh.count).toBeLessThan(count);
  camera.position.z = -HALF - 100;
  update(camera, false);
  expect(mesh.count).toBe(0);
});

it('preserves the river level across merged water quads and shoreline transitions', () => {
  const base = (STRIDE + 1) * (HALF / STEP);
  for (let z = 0; z <= 10; z++) {
    data.water[base + z * STRIDE] = 20;
    data.water[base + z * STRIDE + 1] = 21;
  }
  const { root } = createWater(data, new Texture(), createDaylight().uniforms);
  for (const [x, z] of [
    [8, 200],
    [36, 114],
    [12, 413],
    [58, 378],
  ]) {
    const ray = new Raycaster(new Vector3(x, 100, z), new Vector3(0, -1, 0));
    const hit = ray.intersectObject(root)[0];
    expect(hit.point.y).toBeCloseTo(sample(data.water, x, z), 4);
  }
});
