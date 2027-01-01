import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { GRID, HALF, STEP, STRIDE, type TerrainData } from '@/terrain/terrainData';

export type Site = readonly [x: number, z: number];

const CELL = 2; // Terrain cells per routing cell.
const SIZE = GRID / CELL + 1;
const CELL_M = CELL * STEP;
const MARGIN = Math.ceil(3200 / CELL_M);
// A climb of 6% doubles the cost of a metre, so steep slopes are taken in bends.
const EASY_GRADE = 0.06;
const RIVER_COST = 7;
const SHARED_ROAD = 0.55;

/** Keep new roads and buildings off the pavement and out of both approaches. */
export function nearRunway(x: number, z: number, side: number, end: number): boolean {
  return WORLD_RUNWAYS.some(({ center, headingRad, lengthM }) => {
    const sin = Math.sin(headingRad);
    const cos = Math.cos(headingRad);
    const dx = x - center.x;
    const dz = z - center.z;
    return (
      Math.abs(dx * cos + dz * sin) < side && Math.abs(dx * sin - dz * cos) < lengthM / 2 + end
    );
  });
}

/** Least-effort routes over the heightmap. Later routes join the ones already built. */
export function createRouter({ heights, water }: TerrainData) {
  const cost = new Float32Array(SIZE * SIZE);
  const from = new Int32Array(SIZE * SIZE);
  const built = new Uint8Array(SIZE * SIZE);
  const vertex = (i: number) => (i % SIZE) * CELL + Math.floor(i / SIZE) * CELL * STRIDE;
  const cell = ([x, z]: Site) =>
    Math.round((x + HALF) / CELL_M) + Math.round((z + HALF) / CELL_M) * SIZE;

  return function route(start: Site, end: Site): Site[] {
    const a = cell(start);
    const b = cell(end);
    const ax = a % SIZE;
    const az = Math.floor(a / SIZE);
    const bx = b % SIZE;
    const bz = Math.floor(b / SIZE);
    const x0 = Math.max(1, Math.min(ax, bx) - MARGIN);
    const x1 = Math.min(SIZE - 2, Math.max(ax, bx) + MARGIN);
    const z0 = Math.max(1, Math.min(az, bz) - MARGIN);
    const z1 = Math.min(SIZE - 2, Math.max(az, bz) + MARGIN);
    cost.fill(Infinity);
    cost[a] = 0;
    from[a] = -1;
    const heap: number[] = [a];
    const rank: number[] = [0];

    function push(node: number, priority: number) {
      let i = heap.length;
      while (i) {
        const parent = (i - 1) >> 1;
        if (rank[parent] <= priority) break;
        heap[i] = heap[parent];
        rank[i] = rank[parent];
        i = parent;
      }
      heap[i] = node;
      rank[i] = priority;
    }
    function pop(): number {
      const top = heap[0];
      const node = heap.pop()!;
      const priority = rank.pop()!;
      const n = heap.length;
      if (!n) return top;
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && rank[child + 1] < rank[child]) child++;
        if (rank[child] >= priority) break;
        heap[i] = heap[child];
        rank[i] = rank[child];
        i = child;
      }
      heap[i] = node;
      rank[i] = priority;
      return top;
    }

    const closed = new Uint8Array(SIZE * SIZE);
    while (heap.length) {
      const here = pop();
      if (here === b) break;
      if (closed[here]) continue;
      closed[here] = 1;
      const x = here % SIZE;
      const z = Math.floor(here / SIZE);
      const h = Math.max(heights[vertex(here)], water[vertex(here)]);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const nz = z + dz;
          const next = nz * SIZE + nx;
          if (nx < x0 || nx > x1 || nz < z0 || nz > z1 || closed[next]) continue;
          const v = vertex(next);
          const river = water[v] > 0 && heights[v] < water[v] + 1;
          if (!river && heights[v] < 2.5) continue;
          if (nearRunway(nx * CELL_M - HALF, nz * CELL_M - HALF, 190, 160)) continue;
          const d = CELL_M * (dx && dz ? Math.SQRT2 : 1);
          const grade = (Math.max(heights[v], water[v]) - h) / d / EASY_GRADE;
          const effort = built[next] ? SHARED_ROAD : river ? RIVER_COST : 1 + grade * grade;
          const total = cost[here] + d * effort;
          if (total >= cost[next]) continue;
          cost[next] = total;
          from[next] = here;
          push(next, total + SHARED_ROAD * CELL_M * Math.hypot(nx - bx, nz - bz));
        }
      }
    }
    if (!Number.isFinite(cost[b])) return [];

    let points: Site[] = [end];
    for (let i = from[b]; i !== a && i >= 0; i = from[i]) {
      points.push([(i % SIZE) * CELL_M - HALF, Math.floor(i / SIZE) * CELL_M - HALF]);
      built[i] = 1;
    }
    built[b] = 1;
    points.push(start);
    points.reverse();
    // Relax the eight-way staircase, then round the remaining corners.
    for (let pass = 0; pass < 3; pass++) {
      points = points.map(([x, z], i) => {
        if (!i || i === points.length - 1) return [x, z];
        const [px, pz] = points[i - 1];
        const [nx, nz] = points[i + 1];
        return [(px + 2 * x + nx) / 4, (pz + 2 * z + nz) / 4];
      });
    }
    for (let pass = 0; pass < 3; pass++) {
      const round: Site[] = [points[0]];
      for (let i = 1; i < points.length; i++) {
        const [px, pz] = points[i - 1];
        const [x, z] = points[i];
        round.push([px * 0.75 + x * 0.25, pz * 0.75 + z * 0.25]);
        round.push([px * 0.25 + x * 0.75, pz * 0.25 + z * 0.75]);
      }
      round.push(points[points.length - 1]);
      points = round;
    }
    return points;
  };
}
