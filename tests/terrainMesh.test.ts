import { Matrix4, type Mesh, PerspectiveCamera, Raycaster, Texture, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { QUALITY } from '@/core/quality';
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
const { uniforms } = createDaylight();
const clouds = createClouds(uniforms, cloudNoise(172)).uniforms;

it('culls unseen tiles, keeps near triangles at native scale and reuses instance uploads', () => {
  const camera = new PerspectiveCamera(46, 1.6, 0.8, 60000);
  camera.position.set(10, 420, 20);
  camera.lookAt(0, 0, -1200);
  const { mesh, update } = createTerrainMesh(
    data,
    new Texture(),
    new Texture(),
    uniforms.sun,
    clouds,
  );
  update(camera, QUALITY.medium);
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
  update(camera, QUALITY.medium);
  expect(mesh.instanceMatrix.version).toBe(version);
  update(camera, QUALITY.low);
  expect(mesh.count).toBeLessThan(count);
  camera.position.z = -HALF - 100;
  update(camera, QUALITY.medium);
  expect(mesh.count).toBe(0);
});

it('anchors the ocean grid to whole cells and reuses the flat mesh at altitude or at low quality', () => {
  const { root, update } = createWater(data, new Texture(), uniforms, clouds);
  const ocean = root.getObjectByName('Ocean') as Mesh;
  const camera = new Vector3(0, 20, 0);
  update(camera, 0, QUALITY.medium);
  const grid = ocean.geometry;
  const triangles = grid.index!.count / 3;
  expect(triangles).toBeLessThan(20000);
  update(camera.set(1, 20, -1), 0.1, QUALITY.medium);
  expect(ocean.position.lengthSq()).toBe(0);
  update(camera.set(2, 20, -2), 0.1, QUALITY.medium);
  expect(ocean.position.toArray()).toEqual([3, 0, -3]);
  expect(ocean.geometry).toBe(grid);
  update(camera, 0, QUALITY.low);
  const flat = ocean.geometry;
  expect(flat.index!.count / 3).toBe(512);
  expect(triangles).toBeGreaterThan(flat.index!.count / 3);
  update(camera.setY(500), 0, QUALITY.medium);
  expect(ocean.geometry).toBe(flat);
  update(camera.setY(20), 0, QUALITY.medium);
  expect(ocean.geometry).toBe(grid);
});

it('preserves the river level across merged water quads and shoreline transitions', () => {
  const base = (STRIDE + 1) * (HALF / STEP);
  for (let z = 0; z <= 10; z++) {
    data.water[base + z * STRIDE] = 20;
    data.water[base + z * STRIDE + 1] = 21;
  }
  const { root } = createWater(data, new Texture(), uniforms, clouds);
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
