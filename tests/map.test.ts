import { beforeAll, describe, expect, it } from 'vitest';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { generateTerrain } from '@/terrain/generateTerrain';
import { paintChart } from '@/terrain/paintChart';
import { paintTerrain } from '@/terrain/paintTerrain';
import { PLACES, distanceAndBearing } from '@/terrain/places';
import { createSettlements, type Road } from '@/terrain/Settlements';
import { HALF, STEP, STRIDE } from '@/terrain/terrainData';
import { fitView, toCanvas, zoomAt, type Projection } from '@/ui/FlightMap';

const view = (values: Partial<Projection> = {}): Projection => ({
  x: 0,
  z: 0,
  scale: 0.05,
  up: 0,
  width: 800,
  height: 600,
  ...values,
});

describe('map projection', () => {
  it('puts north up on the full map and the flight path up on the small one', () => {
    const [x, y] = toCanvas(view(), 1000, -2000);
    expect(x).toBeCloseTo(450);
    expect(y).toBeCloseTo(200);
    // Flying east, a point ahead lies above the centre and north lies to the left.
    const ahead = toCanvas(view({ up: Math.PI / 2 }), 1000, 0);
    expect(ahead[0]).toBeCloseTo(400);
    expect(ahead[1]).toBeCloseTo(250);
    const north = toCanvas(view({ up: Math.PI / 2 }), 0, -1000);
    expect(north[0]).toBeCloseTo(350);
    expect(north[1]).toBeCloseTo(300);
  });

  it('zooms about the pointer', () => {
    const map = view({ x: 1200, z: -900 });
    const before = toCanvas(map, 3000, 1000);
    zoomAt(map, 1.7, ...before);
    const after = toCanvas(map, 3000, 1000);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
    expect(map.scale).toBeCloseTo(0.085);
  });

  it('never leaves the world or shrinks it below the screen', () => {
    const far = view({ x: 90000, z: -90000 });
    fitView(far);
    expect(far.x + far.width / 2 / far.scale).toBeCloseTo(HALF);
    expect(far.z - far.height / 2 / far.scale).toBeCloseTo(-HALF);
    const small = view({ scale: 1e-6, x: 500 });
    fitView(small);
    expect(small.scale * 2 * HALF).toBeCloseTo(600);
    expect(small.x).toBe(0);
  });

  it('names distance and compass point', () => {
    expect(distanceAndBearing(0, -2340)).toBe('2,3 km K');
    expect(distanceAndBearing(3000, 3000)).toBe('4,2 km GD');
    expect(distanceAndBearing(-1000, 0)).toBe('1,0 km B');
  });
});

describe('map contents', () => {
  let chart: Uint8ClampedArray;
  let roads: Road[];
  let vertices: number;
  const pixel = (x: number, z: number) => {
    const i = (Math.round((z + HALF) / STEP) * STRIDE + Math.round((x + HALF) / STEP)) * 4;
    return [...chart.slice(i, i + 4)];
  };
  beforeAll(() => {
    const terrain = generateTerrain(172);
    const paint = paintTerrain(terrain);
    chart = paintChart(terrain, paint.colors);
    roads = createSettlements({ ...terrain, ...paint }).roads;
    vertices = terrain.heights.length;
  });

  it('draws water blue and every runway and village on land', () => {
    expect(chart.length).toBe(vertices * 4);
    const isWater = ([r, , b]: number[]) => b > r + 30;
    expect(isWater(pixel(-3500, 2000))).toBe(true);
    expect(isWater(pixel(9000, 5000))).toBe(true);
    for (const { center } of WORLD_RUNWAYS) expect(isWater(pixel(center.x, center.z))).toBe(false);
    for (const { x, z } of Object.values(PLACES)) expect(isWater(pixel(x, z))).toBe(false);
    for (let i = 3; i < chart.length; i += 4099 * 4) expect(chart[i]).toBe(255);
  });

  it('carries the built roads, with the coast road reaching the harbour town', () => {
    const near = (place: { x: number; z: number }) =>
      roads.some(({ width, line }) =>
        line.some(([x, z]) => width > 6 && Math.hypot(x - place.x, z - place.z) < 250),
      );
    for (const id of ['akcaliman', 'yenikoy', 'koprubasi', 'yayla', 'doganbey'] as const)
      expect(near(PLACES[id]), id).toBe(true);
    expect(roads.every(({ line }) => line.length > 1)).toBe(true);
  });
});
