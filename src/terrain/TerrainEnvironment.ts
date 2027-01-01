import { FlatRunwayEnvironment } from '@/airports/FlatRunwayEnvironment';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import type { GroundSample } from '@/physics/FlightDynamics';
import {
  Biome,
  HALF,
  STEP,
  STRIDE,
  sample,
  type BakedTerrain,
  type Obstacle,
} from '@/terrain/terrainData';
import { clamp, type Vec3 } from '@/utils/math';

const BLOCK = 128;
const blockKey = (x: number, z: number) => x + z * 1024;
// Ignore a tip skimming the grass on uneven ground.
const TIP_MARGIN_M = 0.3;

type WingStrike = (left: Readonly<Vec3>, right: Readonly<Vec3>) => boolean;

/** Height of the wing above `(x, z)` when it passes within `radius` of that point, else `null`. */
export function wingHeightNear(
  left: Readonly<Vec3>,
  right: Readonly<Vec3>,
  x: number,
  z: number,
  radius: number,
): number | null {
  const dx = right.x - left.x;
  const dz = right.z - left.z;
  const length2 = dx * dx + dz * dz;
  // A knife-edge wing projects to a point.
  const t = length2 && clamp(((x - left.x) * dx + (z - left.z) * dz) / length2, 0, 1);
  const px = left.x + t * dx - x;
  const pz = left.z + t * dz - z;
  return px * px + pz * pz <= radius * radius ? left.y + t * (right.y - left.y) : null;
}

export class TerrainEnvironment extends FlatRunwayEnvironment {
  private readonly blocks = new Map<number, Obstacle[]>();
  /** Set by the scene, which knows the trees that are actually drawn. */
  treeStrike: WingStrike = () => false;

  constructor(
    private readonly data: BakedTerrain,
    obstacles: readonly Obstacle[] = [],
    private readonly isApron: (x: number, z: number) => boolean = () => false,
  ) {
    super(WORLD_RUNWAYS);
    // A ground query needs only the buildings in the current city block.
    for (const o of obstacles) {
      for (
        let i = Math.floor((o.x - o.radius) / BLOCK);
        i <= Math.floor((o.x + o.radius) / BLOCK);
        i++
      ) {
        for (
          let j = Math.floor((o.z - o.radius) / BLOCK);
          j <= Math.floor((o.z + o.radius) / BLOCK);
          j++
        ) {
          const key = blockKey(i, j);
          const bucket = this.blocks.get(key) ?? [];
          bucket.push(o);
          this.blocks.set(key, bucket);
        }
      }
    }
  }

  wingStrike(left: Readonly<Vec3>, right: Readonly<Vec3>): boolean {
    const { heights } = this.data;
    for (const tip of [left, right]) {
      if (tip.y < sample(heights, tip.x, tip.z, -90) - TIP_MARGIN_M) return true;
      const key = blockKey(Math.floor(tip.x / BLOCK), Math.floor(tip.z / BLOCK));
      for (const o of this.blocks.get(key) ?? []) {
        const y = wingHeightNear(left, right, o.x, o.z, o.radius);
        if (y !== null && y < o.top) return true;
      }
    }
    return this.treeStrike(left, right);
  }

  override groundAt(x: number, z: number): GroundSample {
    const runway = super.groundAt(x, z);
    if (runway.surface === 'asphalt') return runway;
    const { heights, water, biomes } = this.data;
    const normal = { x: 0, y: 1, z: 0 };
    const height = sample(heights, x, z, -90, normal);
    const level = sample(water, x, z);
    const buildings = this.blocks.get(blockKey(Math.floor(x / BLOCK), Math.floor(z / BLOCK)));
    if (buildings) {
      let top = Math.max(level, height);
      for (const o of buildings) {
        if ((o.x - x) ** 2 + (o.z - z) ** 2 <= o.radius * o.radius) top = Math.max(top, o.top);
      }
      if (top > Math.max(level, height))
        return { height: top, normal: runway.normal, surface: 'rock' };
    }
    if (height <= level) return { height: level, normal: runway.normal, surface: 'water' };
    if (this.isApron(x, z)) return { height, normal: runway.normal, surface: 'asphalt' };
    if (runway.surface === 'dirt') return runway;
    const i = Math.round((x + HALF) / STEP) + Math.round((z + HALF) / STEP) * STRIDE;
    const biome = biomes[i];
    const surface =
      biome === Biome.Rock || biome === Biome.Snow
        ? 'rock'
        : biome === Biome.Sand
          ? 'dirt'
          : 'grass';
    return { height, normal, surface };
  }
}
