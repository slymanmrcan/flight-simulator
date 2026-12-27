import { beforeAll, afterAll, it, expect } from 'vitest';
import { C172_CLEANROOM_MODEL } from '@/aircraft/c172/c172Model';
import { getRunwayThresholdSpawn } from '@/airports/MainAirport';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { FIXED_STEP_DT } from '@/core/SimulationLoop';
import { createDefaultControls } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { TerrainEnvironment } from '@/terrain/TerrainEnvironment';
import { HALF, STRIDE, STEP, sample, type BakedTerrain } from '@/terrain/terrainData';

let fdm: JsbsimFlightDynamics;
const heights = new Float32Array(STRIDE * STRIDE).fill(-20);
const data: BakedTerrain = {
  heights,
  water: new Float32Array(heights.length),
  colors: new Uint8Array(),
  biomes: new Uint8Array(heights.length),
  depth: new Uint8Array(),
  timings: {},
};
const env = new TerrainEnvironment(data, [{ x: 390, z: 512, radius: 15, top: 35 }]);
const base = STRIDE * (HALF / STEP) + HALF / STEP;
beforeAll(async () => {
  const a = base + 8;
  heights[a] = 10;
  heights[a + 1] = 50;
  heights[a + STRIDE] = 10;
  heights[a + STRIDE + 1] = 90;
  fdm = await JsbsimFlightDynamics.create(undefined, { environment: env });
});
afterAll(() => fdm.dispose());

it('samples triangle planes and their normals on both sides of the diagonal', () => {
  const lower = env.groundAt(330, 10);
  expect(lower.height).toBe(20);
  expect(lower.normal.x).toBeCloseTo(-Math.SQRT1_2);
  const upper = env.groundAt(350, 30);
  expect(upper.height).toBe(60);
  expect(upper.normal.z).toBeCloseTo(-1 / Math.sqrt(6));
  expect(sample(heights, HALF, HALF)).toBe(-20);
  expect(env.groundAt(HALF + 2, 0).surface).toBe('water');
});

it.each(WORLD_RUNWAYS)('settles gear on $id at its own elevation', (rwy) => {
  const spawn = getRunwayThresholdSpawn(rwy, C172_CLEANROOM_MODEL.staticGroundCgHeightM);
  fdm.reset({ ...spawn, onGround: true });
  const s = fdm.getState();
  expect(s.onGround).toBe(true);
  expect(s.groundSurface).toBe('asphalt');
  expect(s.altitudeMSL - s.altitudeAGL).toBeCloseTo(rwy.center.y, 3);
  expect(s.crashed).toBe(false);
});

it('crashes when crossing an inclined face, building or open water', () => {
  for (const [x, y, z, heading] of [
    [321, 16, 8, Math.PI / 2],
    [361, 20, 512, Math.PI / 2],
    [-3400, 2.5, 600, 0],
  ]) {
    const controls = createDefaultControls();
    fdm.reset({ position: { x, y, z }, heading, airspeed: 31, onGround: false });
    for (let i = 0; i < 240 && !fdm.getState().crashed; i++) fdm.step(FIXED_STEP_DT, controls, env);
    const s = fdm.getState();
    expect(s.crashed, JSON.stringify(s.position)).toBe(true);
    if (x === 321) expect(s.altitudeAGL).toBeGreaterThan(0.45);
    if (x === 361) expect(s.groundSurface).toBe('rock');
    if (x < 0) expect(s.groundSurface).toBe('water');
  }
});
