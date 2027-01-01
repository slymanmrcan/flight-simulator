import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { GRID, HALF, STEP, STRIDE, type TerrainData } from '@/terrain/terrainData';
import { clamp, lerp } from '@/utils/math';

function smooth(t: number): number {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

// Populate once per bake. Lattice lookup is much cheaper than hashing every octave.
export function makeNoise(random: () => number) {
  const lattice = new Float32Array(256 * 256);
  for (let i = 0; i < lattice.length; i++) lattice[i] = 2 * random() - 1;
  return (x: number, z: number) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const u = smooth(x - ix);
    const v = smooth(z - iz);
    const a = ix & 255;
    const b = (ix + 1) & 255;
    const c = (iz & 255) << 8;
    const d = ((iz + 1) & 255) << 8;
    return lerp(
      lerp(lattice[c + a], lattice[c + b], u),
      lerp(lattice[d + a], lattice[d + b], u),
      v,
    );
  };
}

type Noise = ReturnType<typeof makeNoise>;

// Signed distances near the coast in metres (positive inland). Several intersecting
// shelves make the mainland, the runway headland, and a chain of offshore islands.
function shelf(dx: number, dz: number, rx: number, rz: number): number {
  const x = dx / rx;
  const z = dz / rz;
  return (1 - x * x - z * z) * Math.min(rx, rz) * 0.5;
}

function coast(x: number, z: number): number {
  return Math.max(
    shelf(x - 9000, z, 8650, 15900),
    shelf(x - 6500, z - 7500, 8500, 9400),
    shelf(x - 11200, z + 10100, 6100, 7100),
    shelf(x - 4300, z + 7000, 2900, 5250),
    shelf(x + 2500, z + 6400, 1750, 1900),
    shelf(x + 5400, z + 11800, 3750, 3080),
    shelf(x + 400, z + 14700, 2500, 2350),
    shelf(x + 10500, z - 8100, 4800, 4580),
    shelf(x + 7700, z - 11500, 3400, 3900),
    shelf(x + 14400, z + 3000, 3060, 5600),
    shelf(x + 2800, z - 15100, 1370, 1650),
    shelf(x + 7200, z + 900, 760, 1090),
    shelf(x + 1800, z + 3440, 370, 380),
  );
}

// Compact mountain ranges. The warped coordinates and rotated octaves break up
// symmetry while keeping the high passes and valleys in the same areas for each seed.
function peak(dx: number, dz: number, rx: number, rz: number): number {
  const x = dx / rx;
  const z = dz / rz;
  return Math.max(0, 1 - x * x - z * z);
}

function relief(x: number, z: number): number {
  return Math.max(
    1790 * peak(x - 4450 + (z + 7950) * 0.31, z + 7950, 4400, 6050) ** 1.65,
    2280 * peak(x - 10400, z + 10900, 6800, 5500),
    1480 * peak(x - 14700, z + 5100, 3400, 5900),
    900 * peak(x - 7200, z + 1400, 3100, 4450),
    1720 * peak(x - 12100, z - 7400, 4850, 8200),
    800 * peak(x - 5400, z - 11900, 5400, 3700),
    880 * peak(x + 2450, z + 6700, 1710, 1900),
    1250 * peak(x + 5900, z + 12000, 3800, 3150),
    970 * peak(x + 650, z + 14800, 2650, 2550),
    1020 * peak(x + 14500, z + 3700, 3280, 5450),
    790 * peak(x + 8200, z - 11600, 4000, 3500),
    450 * peak(x + 12900, z - 6150, 2400, 2250),
  );
}

function generateHeight(x: number, z: number, noise: Noise): number {
  // Warp at three scales for peninsulas, inlets and small rocky bays.
  const wx = x + noise(x / 2550, z / 2550) * 1170 + noise(x / 770, z / 770) * 420;
  const wz = z + noise(z / 2390, 83 + x / 2390) * 1210 + noise(z / 750, 57 + x / 750) * 490;
  const mask = coast(wx, wz);
  const nearHarbour = x > -1500 && x < 2100 && z > -4200 && z < 2400;
  // Fine detail shifts a shoreline by at most 187 m. Skip both octaves in deep water.
  if (mask < -800 && !nearHarbour) return -90;
  const fine = noise(x / 265, z / 265) * 145 + noise(z / 105, x / 105) * 42;
  let inland = mask + fine;

  // Keep the western seawall and the sheltered bay off RWY 36 independent of
  // the larger headlands, which can move by more than a kilometre between seeds.
  if (nearHarbour) {
    const local =
      smooth((1800 - Math.abs(x - 300)) / 1000) * smooth((3300 - Math.abs(z + 900)) / 1200);
    const west = x + 350 + 52 * noise(z / 480, 12);
    const north = z + 2350 + 174 * noise(x / 610, 18);
    const harbour = Math.min(west, north) + fine * 0.55;
    inland = lerp(inland, harbour, local);
  }

  if (inland < -600) return -90;
  if (inland < 0) return 0.15 * inland;

  // Ridged multifractal: successive octaves add more detail on exposed crests.
  const mx = lerp(x, wx, 0.36);
  const mz = lerp(z, wz, 0.36);
  let u = (mx * 0.56 + mz * 0.83) / 1930;
  let v = (mz * 0.56 - mx * 0.83) / 1930;
  let weight = 0.56;
  let ridge = 0;
  for (let oct = 0; oct < 5; oct++) {
    const r = 1 - Math.abs(noise(u, v));
    ridge += r * r * weight;
    weight *= 0.36 + 0.115 * r;
    const next = 1.64 * u - 1.27 * v;
    v = 1.27 * u + 1.64 * v + 47;
    u = next;
  }
  // Push spurs and side valleys out of the smooth outline of each range, then
  // ease its foot into the plain instead of meeting it along a crease.
  const massif = relief(
    mx + noise(x / 1710, 31 + z / 1710) * 620 + noise(x / 640, 9 + z / 640) * 210,
    mz + noise(z / 1630, 67 + x / 1630) * 620 + noise(z / 610, 41 + x / 610) * 210,
  );
  const mountains = massif * smooth((massif + 70) / 330);
  const rolling = noise(wx / 1320, wz / 1320);
  const lowlands = 15 + Math.min(4300, inland) * 0.025 + rolling * 12 + ridge * 15;
  const highlands = mountains * (0.33 + 0.74 * ridge + 0.12 * rolling);
  const cliffs = smooth((mountains - 100) / 300);
  const edge = smooth(inland / lerp(640, 1040, cliffs));
  const height = edge * (lowlands + highlands);
  // Round off exceptional peaks without introducing flat-topped mesas.
  return height > 2300 ? 2300 + 196 * Math.tanh((height - 2300) / 196) : height;
}

// Droplets follow the bilinear slope with inertia. Transport capacity depends
// on the fall per step and remaining water, with sediment settling on flatter ground.
function erode(heights: Float32Array, random: () => number) {
  for (let drop = 0; drop < 65000; drop++) {
    let x = random() * GRID;
    let z = random() * GRID;
    let dx = 0;
    let dz = 0;
    let sediment = 0;
    let water = 1;
    for (let step = 0; step < 32; step++) {
      const i = Math.floor(x) + Math.floor(z) * STRIDE;
      if (heights[i] < 2) break;
      const u = x - Math.floor(x);
      const v = z - Math.floor(z);
      const a = heights[i];
      const b = heights[i + 1];
      const c = heights[i + STRIDE];
      const d = heights[i + STRIDE + 1];
      const gx = lerp(b - a, d - c, v);
      const gz = lerp(c - a, d - b, u);
      dx = 0.3 * dx - gx;
      dz = 0.3 * dz - gz;
      const speed = Math.sqrt(dx * dx + dz * dz);
      if (speed < 0.001) break;
      dx /= speed;
      dz /= speed;
      x += dx;
      z += dz;
      if (x < 0 || z < 0 || x >= GRID || z >= GRID) break;
      const j = Math.floor(x) + Math.floor(z) * STRIDE;
      const w = x - Math.floor(x);
      const next = lerp(
        lerp(heights[j], heights[j + 1], w),
        lerp(heights[j + STRIDE], heights[j + STRIDE + 1], w),
        z - Math.floor(z),
      );
      const fall = lerp(a, b, u) + gz * v - next;
      const capacity = Math.max(0, fall) * water;
      const delta = clamp((sediment - capacity) * 0.28, -4, 4);
      heights[i] += delta * (1 - u) * (1 - v);
      heights[i + 1] += delta * u * (1 - v);
      heights[i + STRIDE] += delta * (1 - u) * v;
      heights[i + STRIDE + 1] += delta * u * v;
      sediment -= delta;
      water *= 0.92;
      if (fall <= 0) break;
    }
  }
}

function carveWater({ heights, water }: TerrainData, noise: Noise) {
  // Trace the river upstream so every cross section has the same water level.
  // The lake and river intersect on the 115 m contour. Blend their banks into
  // the uplands and keep the surface under the first few dry cells on each bank.
  for (let x = -3000; x <= 12000; x += STEP) {
    const level = 115 * clamp((x + 2000) / 8400, 0, 1);
    const riverZ = 4800 + 550 * Math.sin(x / 1250) + 180 * noise(x / 510, 22);
    const width = 60 + noise(x / 720, 13) * 13;
    for (let z = 1000; z <= 8000; z += STEP) {
      const index = (x + HALF) / STEP + ((z + HALF) / STEP) * STRIDE;
      const river = Math.max(Math.abs(z - riverZ) - width, x - 8200);
      const lake =
        -shelf(x - 8200, z - 4400, 1460, 1160) +
        noise(x / 560, z / 560) * 190 +
        noise(x / 190, z / 190) * 55;
      const bank = Math.min(lake, river);
      if (bank > 1100) continue;
      const bed = level + clamp(bank * 0.09, -42, 45);
      const influence = smooth((1100 - bank) / 900) * smooth((x + 3000) / 980);
      heights[index] = lerp(heights[index], bed, influence);
      if (bank < 130) water[index] = level;
    }
  }
}

function gradeAirfields(heights: Float32Array) {
  for (const runway of WORLD_RUNWAYS) {
    const { center, headingRad, lengthM } = runway;
    const sin = Math.sin(headingRad);
    const cos = Math.cos(headingRad);
    const main = runway === WORLD_RUNWAYS[0];
    const blend = main ? 300 : center.y > 100 ? 2050 : 830;
    const minX = Math.floor(center.x / STEP) * STEP - 6200;
    const minZ = Math.floor(center.z / STEP) * STEP - 6200;
    for (let z = minZ; z <= minZ + 12400; z += STEP) {
      for (let x = minX; x <= minX + 12400; x += STEP) {
        const index = (x + HALF) / STEP + ((z + HALF) / STEP) * STRIDE;
        const along = Math.abs((x - center.x) * sin - (z - center.z) * cos) - lengthM * 0.5;
        const across = (x - center.x) * cos + (z - center.z) * sin;
        const side = Math.max(0, Math.abs(across) - (main && across > 0 ? 350 : 220));
        const end = Math.max(0, along - 250);
        if ((side > blend && side > 940 + 0.09 * end) || end > 4900) continue;
        const dist = Math.sqrt(side * side + end * end);
        // Keep the main apron clear without filling in the harbour to its west.
        const transition = main && across < 0 ? 110 : blend;
        let h = lerp(center.y, heights[index], smooth(dist / transition));

        // Clear a widening approach from either threshold, tapering into the
        // landscape beyond 3.5 km. Never raise the ocean or a valley floor.
        const margin = Math.max(0, side - 0.09 * end);
        const limit = center.y + 0.035 * end;
        const fade = Math.max(smooth(margin / 940), smooth((end - 3500) / 1400));
        if (h > limit) h = lerp(limit, h, fade);
        heights[index] = h;
      }
    }
  }
}

export function generateTerrain(seed: number, timings?: Record<string, number>): TerrainData {
  let start = performance.now();
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const noise = makeNoise(random);
  const heights = new Float32Array(STRIDE * STRIDE);
  const data = { heights, water: new Float32Array(heights.length) };
  let i = 0;
  for (let z = -HALF; z <= HALF; z += STEP) {
    for (let x = -HALF; x <= HALF; x += STEP) {
      heights[i++] = generateHeight(x, z, noise);
    }
  }
  if (timings) timings.noise = performance.now() - start;
  start = performance.now();
  erode(heights, random);
  if (timings) timings.erosion = performance.now() - start;
  start = performance.now();
  carveWater(data, noise);
  if (timings) timings.water = performance.now() - start;
  start = performance.now();
  gradeAirfields(heights);
  if (timings) timings.runways = performance.now() - start;
  return data;
}
